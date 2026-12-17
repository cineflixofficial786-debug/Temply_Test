import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import { join } from 'node:path';
import { InboxFailure, ownedInbox } from './store.ts';
import type { InboxContext } from './store.ts';

type Summary = {
  id: string;
  senderAddress: string | null;
  senderName: string | null;
  subject: string;
  receivedAt: Date;
  readAt: Date | null;
  attachmentCount: number;
};
type Attachment = { id: string; filename: string; mediaType: string; byteLength: number };
type Cursor = { time: string; id: string };
type Detail = Omit<Summary, 'attachmentCount'> & { bodyText: string; html: string | null };

const cursorFormat = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
const idFormat = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const columns = `m.id, m.sender_address AS "senderAddress", m.sender_name AS "senderName",
  m.subject, m.received_at AS "receivedAt", m.read_at AS "readAt"`;
const attachmentColumns = `a.id, a.filename, a.media_type AS "mediaType", a.byte_length AS "byteLength"`;

function readCursor(encoded: string | undefined): Cursor | null {
  if (!encoded) return null;
  try {
    if (encoded.length > 160 || /[^a-zA-Z0-9_-]/.test(encoded)) throw new Error();
    const cursor = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<Cursor>;
    if (typeof cursor.time !== 'string' || cursor.time.length !== 27 || !cursorFormat.test(cursor.time) ||
        typeof cursor.id !== 'string' || cursor.id.length !== 36 || !idFormat.test(cursor.id)) throw new Error();
    const milliseconds = cursor.time.slice(0, 23) + 'Z';
    if (new Date(milliseconds).toISOString() !== milliseconds || cursor.time.startsWith('0000')) throw new Error();
    return { time: cursor.time, id: cursor.id };
  } catch {
    throw new InboxFailure(400, 'INVALID_CURSOR');
  }
}

export function detectOtp(subject: string, text: string) {
  const context = subject + '\n' + text.slice(0, 4096);
  const match = /\b(?:verification|one[- ]time|security|sign[- ]?in|login|authentication|confirmation)(?:[ -]+(?:code|pin|password|passcode))\s*(?:is\b\s*)?[:–—-]?\s*(\d{3}[ -]\d{3}|\d{4,8})(?![a-z0-9])|\b(?:otp|passcode)\s*(?:is\b\s*)?[:–—-]?\s*(\d{3}[ -]\d{3}|\d{4,8})(?![a-z0-9])/giu;
  const candidates = new Set([...context.matchAll(match)].map(([, first, second]) => (first ?? second).replace(/\D/g, '')));
  return candidates.size === 1 ? [...candidates][0] : undefined;
}

export async function listMessages(
  context: InboxContext, inboxId: string, limit: number, encodedCursor: string | undefined,
) {
  const cursor = readCursor(encodedCursor);
  await ownedInbox(context, inboxId);
  const { rows } = await context.client.query<Summary & { pageTime: string }>(`
    SELECT ${columns},
      (SELECT count(*)::int FROM attachments a WHERE a.message_id = m.id) AS "attachmentCount",
      to_char(m.received_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "pageTime"
    FROM messages m
    WHERE m.inbox_id = $1 AND m.deleted_at IS NULL
      AND ($2::timestamptz IS NULL OR (m.received_at, m.id) < ($2::timestamptz, $3::uuid))
    ORDER BY m.received_at DESC, m.id DESC LIMIT $4
  `, [inboxId, cursor?.time ?? null, cursor?.id ?? null, limit + 1]);
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  const nextCursor = rows.length > limit && last
    ? Buffer.from(JSON.stringify({ id: last.id, time: last.pageTime })).toString('base64url') : null;
  return {
    messages: page.map(({ id, senderAddress, senderName, subject, receivedAt, readAt, attachmentCount }) =>
      ({ id, senderAddress, senderName, subject, receivedAt, readAt, attachmentCount })),
    nextCursor,
  };
}

export async function readMessage(context: InboxContext, inboxId: string, messageId: string) {
  await ownedInbox(context, inboxId);
  const { rows: [message] } = await context.client.query<Detail>(`
    SELECT ${columns}, m.body_text AS "bodyText", m.sanitized_html AS html
     FROM messages m WHERE m.inbox_id = $1 AND m.id = $2 AND m.deleted_at IS NULL
  `, [inboxId, messageId]);
  if (!message) throw new InboxFailure(404, 'MESSAGE_NOT_FOUND');
  const { rows: attachments } = await context.client.query<Attachment>(`
    SELECT ${attachmentColumns} FROM attachments a WHERE a.message_id = $1 ORDER BY a.id LIMIT 8
  `, [messageId]);
  return { ...message, otp: detectOtp(message.subject, message.bodyText) ?? null, attachments };
}

export async function markMessage(context: InboxContext, inboxId: string, messageId: string, isRead: boolean) {
  await ownedInbox(context, inboxId);
  const { rows: [message] } = await context.client.query<{ id: string; readAt: Date | null }>(`
    UPDATE messages SET read_at = CASE WHEN $3 THEN COALESCE(read_at, clock_timestamp()) ELSE NULL END
     WHERE inbox_id = $1 AND id = $2 AND deleted_at IS NULL
     RETURNING id, read_at AS "readAt"
  `, [inboxId, messageId, isRead]);
  if (!message) throw new InboxFailure(404, 'MESSAGE_NOT_FOUND');
  return message;
}

export async function deleteMessage(context: InboxContext, inboxId: string, messageId: string) {
  await ownedInbox(context, inboxId);
  const changed = await context.client.query(`
    UPDATE messages SET deleted_at = clock_timestamp()
     WHERE inbox_id = $1 AND id = $2 AND deleted_at IS NULL
  `, [inboxId, messageId]);
  if (!changed.rowCount) throw new InboxFailure(404, 'MESSAGE_NOT_FOUND');
}

type AttachmentKey = Attachment & { storageKey: string; sha256: Buffer; inboxId: string };

async function readPrivateFile(root: string, attachment: AttachmentKey) {
  if (attachment.storageKey.length !== 64 || /[^a-f0-9]/.test(attachment.storageKey) ||
      attachment.byteLength < 1 || attachment.byteLength > 768 * 1024) throw new Error('Invalid attachment metadata');
  const path = join(root, attachment.storageKey);
  if (!(await lstat(path)).isFile()) throw new Error('Invalid attachment file');
  const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size !== attachment.byteLength) throw new Error('Attachment size mismatch');
    const bytes = Buffer.alloc(attachment.byteLength);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) throw new Error('Unexpected end of attachment');
      offset += bytesRead;
    }
    if (!createHash('sha256').update(bytes).digest().equals(attachment.sha256)) throw new Error('Attachment integrity mismatch');
    return bytes;
  } finally {
    await file.close();
  }
}

export async function downloadAttachment(context: InboxContext, root: string, id: string) {
  const { rows: [attachment] } = await context.client.query<AttachmentKey>(`
    SELECT ${attachmentColumns}, a.storage_key AS "storageKey", a.sha256, i.id AS "inboxId"
      FROM attachments a JOIN messages m ON m.id = a.message_id JOIN inboxes i ON i.id = m.inbox_id
     WHERE a.id = $1 AND i.session_id = $2 AND i.revoked_at IS NULL
       AND i.expires_at > clock_timestamp() AND m.deleted_at IS NULL
  `, [id, context.session.id]);
  if (!attachment) throw new InboxFailure(404, 'ATTACHMENT_NOT_FOUND');
  try {
    await ownedInbox(context, attachment.inboxId);
    const bytes = await readPrivateFile(root, attachment);
    await ownedInbox(context, attachment.inboxId);
    return { filename: attachment.filename, bytes };
  } catch (error) {
    if (error instanceof InboxFailure) {
      if (error.status === 401) throw error;
      throw new InboxFailure(404, 'ATTACHMENT_NOT_FOUND');
    }
    throw new InboxFailure(503, 'ATTACHMENT_UNAVAILABLE');
  }
}

export function disposition(filename: string) {
  const safe = filename.replace(/[^a-zA-Z0-9. _-]/g, '_').replace(/^\.+/, '') || 'attachment';
  const encoded = encodeURIComponent(filename).replace(/[!'()*]/g, (character) =>
    '%' + character.charCodeAt(0).toString(16).toUpperCase());
  return 'attachment; filename="' + safe + '"; filename*=UTF-8\'\'' + encoded;
}
