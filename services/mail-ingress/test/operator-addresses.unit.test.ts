import assert from 'node:assert/strict';
import test from 'node:test';
import { parseRecipient } from '../src/queue.ts';

test('reserved temply.top operator mailboxes are accepted recipients', () => {
  assert.deepEqual(parseRecipient('ABUSE@TEMPLY.TOP'), {
    localPart: 'abuse', hostname: 'temply.top', operatorMailbox: 'abuse',
  });
  assert.deepEqual(parseRecipient('postmaster@temply.top'), {
    localPart: 'postmaster', hostname: 'temply.top', operatorMailbox: 'postmaster',
  });
});

test('unknown temply.top recipients stay ordinary addresses for SMTP 550 rejection', () => {
  assert.deepEqual(parseRecipient('unknown@temply.top'), { localPart: 'unknown', hostname: 'temply.top' });
});
