import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import { localPartPatternSource } from '@temply/validation';
import type { GuestConfig } from '../guest/config.ts';
import { readCredential } from '../guest/sessions.ts';
import type { InboxConfig } from './config.ts';
import { readAttachmentRoot } from './config.ts';
import type { AddressChoice, InboxContext } from './store.ts';
import {
  changeInbox, createInbox, deleteInbox, extendInbox, InboxFailure,
  listDomains, listInboxes, readInbox, withInboxContext,
} from './store.ts';
import { deleteMessage, disposition, downloadAttachment, listMessages, markMessage, readMessage } from './messages.ts';
import { registerEvents } from './events.ts';
import { registerDevices } from './devices.ts';

export type InboxOptions = { pool: Pool; config: InboxConfig; guestConfig: GuestConfig; attachmentRoot?: string };

const uuid = { type: 'string', maxLength: 36, pattern: '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' };
const idParams = {
  type: 'object', required: ['id'], additionalProperties: false, properties: { id: uuid },
};
const addressBody = {
  type: 'object', additionalProperties: false,
  properties: {
    domainId: uuid,
    localPart: { type: 'string', pattern: localPartPatternSource },
    lifetimeSeconds: { type: 'integer', enum: [600, 1800, 3600, 7200] },
  },
};
const messageParams = {
  type: 'object', required: ['id', 'messageId'], additionalProperties: false, properties: { id: uuid, messageId: uuid },
};

export async function registerInboxRoutes(app: FastifyInstance, { pool, config, guestConfig, attachmentRoot }: InboxOptions) {
  const privateRoot = attachmentRoot ?? readAttachmentRoot();
  registerEvents(app, pool, guestConfig);
  registerDevices(app, { pool, config, guestConfig });
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'private, no-store');
  });

  function handler(action: (context: InboxContext, request: FastifyRequest, reply: FastifyReply) => Promise<unknown>, success = 200) {
    return async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const credential = readCredential(request, guestConfig);
        if (!credential) throw new InboxFailure(401, 'SESSION_REQUIRED');
        if (request.method !== 'GET' && request.method !== 'HEAD' &&
            credential.channel === 'web' && request.headers.origin !== guestConfig.webOrigin) {
          throw new InboxFailure(403, 'ORIGIN_REJECTED');
        }
        const value = await withInboxContext(pool, config, credential, (context) => action(context, request, reply));
        return reply.code(success).send(value);
      } catch (error) {
        if (!(error instanceof InboxFailure)) throw error;
        return reply.code(error.status).send({ code: error.code, requestId: request.id });
      }
    };
  }

  const id = (request: FastifyRequest) => (request.params as { id: string }).id;
  const messageId = (request: FastifyRequest) => (request.params as { messageId: string }).messageId;
  const choice = (request: FastifyRequest): AddressChoice => {
    const { domainId, localPart, lifetimeSeconds } = request.body as AddressChoice;
    return { domainId: domainId?.toLowerCase(), localPart, lifetimeSeconds };
  };

  app.get('/domains', handler(listDomains));
  app.get('/inboxes', handler(listInboxes));
  app.post('/inboxes', { schema: { body: addressBody } },
    handler((context, request) => createInbox(context, choice(request)), 201));
  app.get('/inboxes/:id', { schema: { params: idParams } },
    handler((context, request) => readInbox(context, id(request))));
  app.patch('/inboxes/:id', { schema: { params: idParams, body: addressBody } },
    handler((context, request) => changeInbox(context, id(request), choice(request))));
  app.delete('/inboxes/:id', { schema: { params: idParams } },
    handler((context, request) => deleteInbox(context, id(request)), 204));
  app.post('/inboxes/:id/extend', { schema: { params: idParams } },
    handler((context, request) => extendInbox(context, id(request))));

  app.get('/inboxes/:id/messages', { schema: {
    params: idParams,
    querystring: {
      type: 'object', additionalProperties: false,
      properties: { cursor: { type: 'string', minLength: 1, maxLength: 160 },
        limit: { type: 'string', maxLength: 2, pattern: '^(?:[1-9]|[1-4][0-9]|50)$' } },
    },
  } }, handler((context, request) => {
    const query = request.query as { limit?: string; cursor?: string };
    return listMessages(context, id(request), Number(query.limit ?? 20), query.cursor);
  }));
  app.get('/inboxes/:id/messages/:messageId', { schema: { params: messageParams } },
    handler((context, request) => readMessage(context, id(request), messageId(request))));
  app.patch('/inboxes/:id/messages/:messageId', { schema: {
    params: messageParams,
    body: { type: 'object', required: ['isRead'], additionalProperties: false, properties: { isRead: { type: 'boolean' } } },
  } }, handler((context, request) =>
    markMessage(context, id(request), messageId(request), (request.body as { isRead: boolean }).isRead)));
  app.delete('/inboxes/:id/messages/:messageId', { schema: { params: messageParams } },
    handler((context, request) => deleteMessage(context, id(request), messageId(request)), 204));

  app.get('/attachments/:id', { schema: { params: idParams } }, handler(async (context, request, reply) => {
    const attachment = await downloadAttachment(context, privateRoot, id(request));
    reply.type('application/octet-stream')
      .header('Content-Disposition', disposition(attachment.filename))
      .header('X-Content-Type-Options', 'nosniff')
      .header('Content-Security-Policy', "default-src 'none'; sandbox")
      .header('Referrer-Policy', 'no-referrer');
    return attachment.bytes;
  }));
}
