import assert from 'node:assert/strict';
import test from 'node:test';
import { getSmtpErrorContext, getSmtpSocketCloseContext, isSmtpListenerError, logSmtpSocketClose } from '../src/smtp-errors.ts';

test('SMTP connection errors retain bounded context and are non-fatal', () => {
  const error = Object.assign(new Error('connection reset\r\nignored'), {
    code: 'ECONNRESET', remoteAddress: '203.0.113.12',
  });
  const context = getSmtpErrorContext(error);
  assert.deepEqual(context, {
    code: 'ECONNRESET', message: 'connection reset  ignored', remoteAddress: '203.0.113.12',
  });
  assert.equal(isSmtpListenerError(error, new WeakSet()), false);
});

test('SMTP listener and bind errors have no peer and remain fatal', () => {
  const error = Object.assign(new Error('Address already in use'), { code: 'EADDRINUSE' });
  const context = getSmtpErrorContext(error);
  assert.equal(context.code, 'EADDRINUSE');
  const listenerErrors = new WeakSet<object>();
  listenerErrors.add(error);
  assert.equal(isSmtpListenerError(error, listenerErrors), true);
});

test('per-connection TLS errors without peer metadata are still non-fatal', () => {
  const error = Object.assign(new Error('TLS handshake failed'), { code: 'ERR_SSL_PROTOCOL_ERROR' });
  assert.equal(isSmtpListenerError(error, new WeakSet()), false);
});

test('untrusted error text cannot inject log lines or exceed the limit', () => {
  const error = Object.assign(new Error('x'.repeat(300) + '\nforged'), { code: 'bad\ncode', remoteAddress: 'not-an-ip' });
  const context = getSmtpErrorContext(error);
  assert.equal(context.code, 'UNKNOWN');
  assert.equal(context.message.length, 240);
  assert.equal(context.remoteAddress, undefined);
  assert.equal(isSmtpListenerError(error, new WeakSet()), false);
});

test('socket close logs transport status and SMTP phase when Node emits no Error', () => {
  const context = getSmtpSocketCloseContext(true, '203.0.113.18', 'mail_from');
  assert.deepEqual(context, {
    code: 'SOCKET_CLOSE_ERROR',
    message: 'Socket closed after SMTP phase mail_from; hadError=true and Node supplied no Error object',
    remoteAddress: '203.0.113.18',
    hadError: true,
    smtpPhase: 'mail_from',
  });
  const lines: string[] = [];
  logSmtpSocketClose(true, '203.0.113.18', 'mail_from', (line) => lines.push(line));
  assert.deepEqual(JSON.parse(lines[0]!), {
    event: 'smtp_connection_socket_closed', ...context,
  });
});

test('normal socket close is recorded distinctly from an errorful close', () => {
  assert.deepEqual(getSmtpSocketCloseContext(false, '203.0.113.18', 'greeted'), {
    code: 'SOCKET_CLOSED',
    message: 'Socket closed after SMTP phase greeted; hadError=false',
    remoteAddress: '203.0.113.18',
    hadError: false,
    smtpPhase: 'greeted',
  });
});

test('socket close log omits invalid peer addresses', () => {
  const context = getSmtpSocketCloseContext(true, 'bad\naddress', 'accepted');
  assert.equal('remoteAddress' in context, false);
});
