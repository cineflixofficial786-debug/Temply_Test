import assert from 'node:assert/strict';
import test from 'node:test';
import { findCodeCandidates } from '../src/code-extraction.ts';

test('ranks detected OTP first, removes duplicates, and only copies a selected candidate', () => {
  const result = findCodeCandidates('Your verification code is 482 913. Reference 482913.', '482913');
  assert.deepEqual(result.map(({ value }) => value), ['482913']);
  assert.match(result[0].reason, /detected/i);
});

test('extracts other 4–8 digit candidates with plain reasons', () => {
  const result = findCodeCandidates('Enter 1357 or 246810 to continue.', null);
  assert.deepEqual(result.map(({ value }) => value), ['1357', '246810']);
  assert.ok(result.every(({ reason }) => reason.length > 0));
});
