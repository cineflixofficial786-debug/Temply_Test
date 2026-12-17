import assert from 'node:assert/strict';

const origin = new URL(process.env.TEMPLY_STAGE_API_ORIGIN ?? 'http://127.0.0.1:18080');
assert.equal(origin.protocol, 'http:', 'use the loopback-only stage web proxy');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname), 'stage API origin must be loopback');
const api = new URL('/api/v1', origin);

async function request(path, { credential, method = 'GET', body } = {}) {
  const response = await fetch(new URL(api.pathname + path, origin), {
    method,
    headers: {
      ...(credential ? { authorization: 'Bearer ' + credential } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  let value;
  try { value = text ? JSON.parse(text) : undefined; } catch { value = undefined; }
  if (!response.ok) {
    const error = new Error('Stage API returned HTTP ' + response.status + (value?.code ? ' (' + value.code + ')' : ''));
    error.status = response.status;
    error.code = value?.code;
    throw error;
  }
  return { status: response.status, value };
}

function duration(inbox) {
  return Date.parse(inbox.expiresAt) - Date.parse(inbox.serverNow);
}

function assertFriendlyAddress(inbox) {
  assert.match(inbox.address, /^[a-z]+-[a-z]+-\d{3}@temply\.test$/,
    'native allocation without localPart should return a friendly server-generated address');
}

async function expectDuration(credential, inboxId, seconds, initial) {
  const { status, value } = initial
    ? await request('/inboxes', { credential, method: 'POST', body: {} })
    : await request('/inboxes/' + inboxId, { credential, method: 'PATCH', body: { lifetimeSeconds: seconds } });
  assert.equal(status, initial ? 201 : 200);
  assert.ok(Math.abs(duration(value) - seconds * 1000) <= 1500,
    'selected ' + seconds + ' second lifetime should match server expiry');
  return value;
}

let credential;
let sessionCreated = false;
let inboxId;
try {
  const guest = await request('/sessions/guest', { method: 'POST', body: { client: 'native' } });
  assert.equal(guest.status, 201);
  credential = guest.value.credential;
  assert.equal(typeof credential, 'string');
  sessionCreated = true;

  let inbox = await expectDuration(credential, undefined, 3600, true);
  assertFriendlyAddress(inbox);
  inboxId = inbox.id;
  console.log('default_3600s=PASS');
  for (const seconds of [600, 1800, 3600, 7200]) {
    inbox = await expectDuration(credential, inboxId, seconds, false);
    inboxId = inbox.id;
    console.log('selected_' + seconds + 's=PASS');
  }

  const before = Date.parse(inbox.expiresAt);
  const extended = await request('/inboxes/' + inboxId + '/extend', { credential, method: 'POST' });
  assert.equal(extended.status, 200);
  assert.equal(Date.parse(extended.value.expiresAt) - before, 600_000,
    'one extension must add exactly 600 seconds');
  console.log('extension_600s=PASS');
} finally {
  if (credential && inboxId) {
    try { await request('/inboxes/' + inboxId, { credential, method: 'DELETE' }); } catch { /* best-effort test cleanup */ }
  }
  if (credential && sessionCreated) {
    try { await request('/session', { credential, method: 'DELETE' }); } catch { /* best-effort test cleanup */ }
  }
}
