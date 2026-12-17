import assert from 'node:assert/strict';
import test from 'node:test';
import { detectOtp, disposition } from '../src/inbox/messages.ts';

test('only recognizes one context-specific numeric verification code', () => {
  assert.equal(detectOtp('Login', 'Your verification code is 482 913.'), '482913');
  assert.equal(detectOtp('Login', 'Your one-time password: 7554.'), '7554');
  assert.equal(detectOtp('Order 100384', 'Reference 938374.'), undefined);
  assert.equal(detectOtp('Security code 1357', 'Your OTP is 5791.'), undefined);
  assert.equal(detectOtp('Authentication', 'Your verification code is 132456A.'), undefined);
});

test('attachment disposition forces download and encodes Unicode and separators', () => {
  assert.equal(disposition('Résumé \'May.txt'),
    'attachment; filename="R_sum_ _May.txt"; filename*=UTF-8\'\'R%C3%A9sum%C3%A9%20%27May.txt');
});
