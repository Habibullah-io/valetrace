import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanName } from '../functions/_lib/util.js';
import { idemKey } from '../functions/_lib/leadCapture.js';

test('accepts a real name and trims it', () => {
  assert.equal(cleanName('  Jo  '), 'Jo');
  assert.equal(cleanName('Ada Lovelace'), 'Ada Lovelace');
  assert.equal(cleanName('José'), 'José');
  assert.equal(cleanName('李明'), '李明');
});

test('rejects empty, short, symbol, gibberish, and repeated-character names', () => {
  for (const bad of ['', ' ', 'A', 'aa', 'aaaa', 'a a a', 'sdsd', '!!!', '1234', 'Xxxxx']) {
    assert.equal(cleanName(bad), null, bad);
  }
});

test('idempotency keys are optional and must be url-safe', () => {
  assert.equal(idemKey(''), '');
  assert.equal(idemKey('  abcdef12  '), 'abcdef12');
  assert.equal(idemKey('no'), null);
  assert.equal(idemKey('has space!!'), null);
});
