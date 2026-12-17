import { SMTPServer } from 'smtp-server';
import type { SMTPServerDataStream, SMTPServerSession } from 'smtp-server';
import type { Socket } from 'node:net';
import type { Pool } from 'pg';
import type { QueuePolicy } from './queue.ts';
import { enqueueMail, isActiveRecipient, parseRecipient, SmtpFailure } from './queue.ts';
import { instrumentSmtpResponses } from './response-metrics.ts';
import { logSmtpSocketClose, type SmtpSessionPhase } from './smtp-errors.ts';

type IngressPolicy = QueuePolicy & { maxMessageBytes: number; maxRecipients: number; maxConnections: number };
export type Transport = { name: string; key: Buffer; cert: Buffer };
export const localPolicy: IngressPolicy = {
  maxMessageBytes: 1024 * 1024, maxRecipients: 5, maxConnections: 12,
  maxJobs: 100, maxBytes: 32 * 1024 * 1024,
};

async function receiveData(stream: SMTPServerDataStream, maxBytes: number) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of stream) {
    if (!Buffer.isBuffer(chunk)) throw new SmtpFailure(451, 'Unexpected message stream');
    size += chunk.length;
    if (size <= maxBytes) chunks.push(chunk);
  }
  if (stream.sizeExceeded || size > maxBytes) throw new SmtpFailure(552, 'Message exceeds size limit');
  if (!size) throw new SmtpFailure(554, 'Empty message data');
  return Buffer.concat(chunks, size);
}

function envelopeSender(session: SMTPServerSession) {
  const sender = session.envelope.mailFrom;
  return sender && sender.address ? sender.address : null;
}

function replyFailure(error: unknown) {
  return error instanceof SmtpFailure ? error : new SmtpFailure(451, 'Temporary local processing failure');
}

export function createIngress(pool: Pool, policy = localPolicy, transport?: Transport) {
  const sessionPhases = new WeakMap<SMTPServerSession, SmtpSessionPhase>();
  const server = new SMTPServer({
    name: transport?.name ?? 'temply.local',
    ...(transport ? { key: transport.key, cert: transport.cert } : {}),
    authOptional: true,
    disabledCommands: transport ? ['AUTH', 'VRFY'] : ['AUTH', 'STARTTLS', 'VRFY'],
    hideSTARTTLS: !transport,
    hideSMTPUTF8: true,
    disableReverseLookup: true,
    size: policy.maxMessageBytes,
    maxClients: policy.maxConnections,
    socketTimeout: 30_000,
    closeTimeout: 2_000,
    logger: false,
    onMailFrom(address, _session, callback) {
      if (address.address.length > 320) callback(new SmtpFailure(553, 'Invalid envelope sender'));
      else {
        sessionPhases.set(_session, 'mail_from');
        callback();
      }
    },
    onRcptTo(address, session, callback) {
      const recipient = parseRecipient(address.address);
      if (!recipient) return callback(new SmtpFailure(550, 'Recipient unavailable'));
      if (session.envelope.rcptTo.length >= policy.maxRecipients) {
        return callback(new SmtpFailure(452, 'Too many recipients'));
      }
      void isActiveRecipient(pool, recipient).then(
        (active) => {
          const error = active ? undefined : new SmtpFailure(550, 'Recipient unavailable');
          if (!error) sessionPhases.set(session, 'recipient');
          callback(error);
        },
        (error: unknown) => callback(replyFailure(error)),
      );
    },
    onData(stream, session, callback) {
      sessionPhases.set(session, 'data');
      const addresses = session.envelope.rcptTo.map(({ address }) => parseRecipient(address));
      const recipients = addresses.filter((recipient) => recipient !== undefined);
      void receiveData(stream, policy.maxMessageBytes).then(async (mime) => {
        if (recipients.length !== addresses.length || !recipients.length) {
          throw new SmtpFailure(451, 'Recipients changed; please retry');
        }
        const operatorMailboxes = await enqueueMail(pool, recipients, envelopeSender(session), mime, policy);
        if (operatorMailboxes.length) {
          for (const mailbox of operatorMailboxes) console.info('Operator alert: reserved mailbox mail received', { mailbox });
        }
      }).then(() => callback(null, 'Message durably queued'),
        (error: unknown) => callback(replyFailure(error)));
    },
    onSecure(socket, session, callback) {
      sessionPhases.set(session, 'accepted');
      if (process.env.TEMPLY_SMTP_LOG_CONNECTION_CLOSES === 'true') {
        socket.once('close', (hadError: boolean) => {
          logSmtpSocketClose(hadError, socket.remoteAddress, sessionPhases.get(session) ?? 'accepted');
        });
      }
      callback();
    },
  });
  if (process.env.TEMPLY_SMTP_LOG_CONNECTION_CLOSES === 'true') {
    server.server.prependListener('connection', (socket: Socket) => {
      socket.once('close', (hadError: boolean) => {
        const connection = [...server.connections].find((candidate) => candidate._socket === socket);
        const smtpPhase = connection?._dataStream
          ? 'data'
          : connection && sessionPhases.get(connection.session)
            ? sessionPhases.get(connection.session)!
            : 'accepted';
        logSmtpSocketClose(hadError, socket.remoteAddress, smtpPhase);
      });
    });
  }
  instrumentSmtpResponses(server, pool);
  return server;
}
