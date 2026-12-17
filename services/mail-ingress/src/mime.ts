import { simpleParser } from 'mailparser';
import sanitizeHtml from 'sanitize-html';
import { createHash } from 'node:crypto';

export type SafeAttachment = {
  filename: string;
  mediaType: string;
  bytes: Buffer;
  sha256: Buffer;
};

function trimBytes(value: string, maximum: number) {
  const bytes = Buffer.from(value.replaceAll('\0', ''), 'utf8');
  let end = Math.min(bytes.length, maximum);
  while (end < bytes.length && (bytes[end] & 0xc0) === 0x80) end--;
  return bytes.subarray(0, end).toString('utf8');
}

function header(value: string | undefined, maximum: number) {
  if (!value) return '';
  return Array.from(value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()).slice(0, maximum).join('');
}

function safeHtml(value: string) {
  const sanitized = sanitizeHtml(trimBytes(value, 256 * 1024), {
    allowedTags: ['p', 'br', 'div', 'span', 'b', 'i', 'strong', 'em', 'u', 'strike', 'sub', 'sup',
      'h1', 'h2', 'h3', 'h4', 'blockquote', 'pre', 'code', 'hr', 'ol', 'ul', 'li', 'a',
      'table', 'thead', 'tbody', 'tr', 'th', 'td'],
    allowedAttributes: { a: ['href', 'title', 'rel'] },
    allowedSchemes: ['https', 'http'],
    allowProtocolRelative: false,
    nonTextTags: ['script', 'style', 'textarea', 'option', 'noscript', 'iframe', 'svg', 'math', 'object', 'template'],
    transformTags: {
      a: (_tag, attributes): sanitizeHtml.Tag => {
        try {
          const url = new URL(attributes.href);
          if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && url.href.length <= 2048) {
            return { tagName: 'a', attribs: {
              href: url.href, title: header(attributes.title, 160), rel: 'noreferrer noopener',
            } };
          }
        } catch {
          // Invalid or relative targets are rendered as text.
        }
        return { tagName: 'span', attribs: {} };
      },
    },
  }).trim();
  if (!sanitized || Buffer.byteLength(sanitized) > 512 * 1024) return null;
  return sanitized;
}

const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const jpeg = Buffer.from([255, 216, 255]);

function supportedSuffix(mediaType: string, bytes: Buffer) {
  if (mediaType === 'application/pdf' && bytes.subarray(0, 5).toString('ascii') === '%PDF-') return '.pdf';
  if (mediaType === 'image/png' && bytes.subarray(0, png.length).equals(png)) return '.png';
  if (mediaType === 'image/jpeg' && bytes.subarray(0, jpeg.length).equals(jpeg)) return '.jpg';
  if (mediaType === 'text/plain') {
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      if (!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)) return '.txt';
    } catch {
      return;
    }
  }
}

function attachmentName(value: string | undefined, suffix: string) {
  const filename = (value ?? '').normalize('NFC').split(/[\\/]/).at(-1) ?? '';
  const safe = filename.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[<>:"|?*]/g, '_').replace(/^\.+/, '').trim();
  const base = safe.replace(/\.[a-z0-9]{1,12}$/i, '').trim();
  return (Array.from(base).slice(0, 100).join('') || 'attachment') + suffix;
}

export class InvalidMime extends Error {}

export async function parseMail(raw: Buffer) {
  if (!raw.length || raw.length > 1024 * 1024) throw new InvalidMime('Invalid raw MIME size');
  let mail;
  try {
    mail = await simpleParser(raw, {
      skipImageLinks: true, skipTextToHtml: true, maxHtmlLengthToParse: 256 * 1024,
    });
  } catch {
    throw new InvalidMime('MIME parsing rejected');
  }

  const attachments: SafeAttachment[] = [];
  let remaining = 768 * 1024;
  for (const attachment of mail.attachments.slice(0, 8)) {
    if (attachment.contentDisposition === 'inline' || !attachment.content.length || attachment.content.length > remaining) continue;
    const mediaType = attachment.contentType.toLowerCase();
    const suffix = supportedSuffix(mediaType, attachment.content);
    if (!suffix) continue;
    remaining -= attachment.content.length;
    attachments.push({
      filename: attachmentName(attachment.filename, suffix),
      mediaType, bytes: attachment.content,
      sha256: createHash('sha256').update(attachment.content).digest(),
    });
  }

  const sender = mail.from?.value[0];
  return {
    senderAddress: header(sender?.address, 320) || null,
    senderName: header(sender?.name, 500) || null,
    subject: header(mail.subject, 998),
    text: trimBytes(mail.text ?? '', 512 * 1024),
    html: typeof mail.html === 'string' ? safeHtml(mail.html) : null,
    attachments,
  };
}

export type ParsedMail = Awaited<ReturnType<typeof parseMail>>;
