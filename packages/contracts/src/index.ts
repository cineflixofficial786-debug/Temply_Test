import { z } from 'zod';
import { isLocalPart } from '@temply/validation';

const date = z.iso.datetime();
const id = z.uuid();
const cursor = z.string().regex(/^[a-zA-Z0-9_-]{1,160}$/);
const received = { receivedAt: date, readAt: date.nullable() };

export const credentialSchema = z.string().length(64).regex(/^[a-f0-9]+$/);
export const sessionSchema = z.object({ id, expiresAt: date });
export const nativeSessionSchema = sessionSchema.extend({ credential: credentialSchema });

export const addressChoiceSchema = z.strictObject({
  domainId: id.optional(),
  localPart: z.string().refine(isLocalPart).optional(),
  lifetimeSeconds: z.union([z.literal(600), z.literal(1800), z.literal(3600), z.literal(7200)]).optional(),
});
export const domainSchema = z.object({ id, hostname: z.string().min(1).max(253) });
export const domainListSchema = z.object({ domains: z.array(domainSchema).max(100), serverNow: date });

export const inboxSchema = z.object({
  id, domainId: id, address: z.string().min(3).max(318), createdAt: date, expiresAt: date, serverNow: date,
});
export const inboxListSchema = z.object({ inboxes: z.array(inboxSchema).max(10), serverNow: date });

const messageMetadata = {
  id, senderName: z.string().nullable(), senderAddress: z.string().nullable(), subject: z.string(), ...received,
};
export const messageSummarySchema = z.object({ ...messageMetadata, attachmentCount: z.number().int().nonnegative() });
export const attachmentSchema = z.object({
  id, filename: z.string().max(255), mediaType: z.string().max(127), byteLength: z.number().int().positive().max(768 * 1024),
});
export const messageDetailSchema = z.object({
  ...messageMetadata, bodyText: z.string(), html: z.string().nullable(),
  otp: z.string().regex(/^\d{4,8}$/).nullable(), attachments: z.array(attachmentSchema).max(8),
});
export const messageListSchema = z.object({ messages: z.array(messageSummarySchema).max(50), nextCursor: cursor.nullable() });
export const markReadSchema = z.object({ id, readAt: date.nullable() });
export const errorSchema = z.object({ code: z.string().min(1).max(64), requestId: z.string().max(128).optional() });

export const eventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ready'), inboxId: id, resync: z.literal(true) }),
  z.object({ type: z.enum(['message.received', 'message.updated', 'message.deleted']), inboxId: id, messageId: id, createdAt: date }),
  z.object({ type: z.literal('inbox.expiring'), inboxId: id, expiresAt: date }),
  z.object({ type: z.enum(['inbox.expired', 'inbox.deleted']), inboxId: id }),
]);

export const messageQuerySchema = z.strictObject({ limit: z.number().int().min(1).max(50).optional(), cursor: cursor.optional() });
export const idSchema = id;
export const deviceSchema = z.object({ id, platform: z.enum(['android', 'ios']), enabled: z.boolean() });
export const deviceRegistrationSchema = z.strictObject({
  token: z.string().max(220).regex(/^Expo(?:nent)?PushToken\[[A-Za-z0-9_-]{10,200}\](?![\s\S])/),
  platform: z.enum(['android', 'ios']),
});

export type AddressChoice = z.infer<typeof addressChoiceSchema>;
export type Session = z.infer<typeof sessionSchema>;
export type Domain = z.infer<typeof domainSchema>;
export type Inbox = z.infer<typeof inboxSchema>;
export type MessageSummary = z.infer<typeof messageSummarySchema>;
export type MessageDetail = z.infer<typeof messageDetailSchema>;
export type Attachment = z.infer<typeof attachmentSchema>;
export type InboxEvent = z.infer<typeof eventSchema>;
export type MessageQuery = z.infer<typeof messageQuerySchema>;
