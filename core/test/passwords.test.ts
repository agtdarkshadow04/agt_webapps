import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hashPassword, parseStoredHash, secretsEqual, verifyPassword } from '../server/passwords';

const PASSWORD = 'correct horse battery staple';
const SALT = Buffer.alloc(16, 1).toString('base64');
const KEY = Buffer.alloc(64, 2).toString('base64');

describe('password hashes (AUTH-2)', () => {
  it('hashes with the fixed profile and verifies', async () => {
    const hash = await hashPassword(PASSWORD);
    assert.match(hash, /^scrypt\$32768\$8\$1\$[A-Za-z0-9+/]{22}==\$[A-Za-z0-9+/]{86}==$/);
    assert.equal(await verifyPassword(PASSWORD, hash), 'match');
    assert.equal(await verifyPassword('wrong password!', hash), 'mismatch');
  });

  it('rejects hostile and malformed stored hashes without calling scrypt', async () => {
    const hostile = [
      '',
      'not a hash',
      `bcrypt$32768$8$1$${SALT}$${KEY}`,
      `scrypt$32768$8$1$${SALT}`,
      `scrypt$32768$8$1$${SALT}$${KEY}$extra`,
      // Parameters that would take minutes, gigabytes, or throw if passed to scrypt.
      `scrypt$1099511627776$8$1$${SALT}$${KEY}`,
      `scrypt$32768$1024$1$${SALT}$${KEY}`,
      `scrypt$32768$8$64$${SALT}$${KEY}`,
      `scrypt$16384$8$1$${SALT}$${KEY}`,
      // Not plain decimal.
      `scrypt$032768$8$1$${SALT}$${KEY}`,
      `scrypt$+32768$8$1$${SALT}$${KEY}`,
      `scrypt$32768.0$8$1$${SALT}$${KEY}`,
      `scrypt$0x8000$8$1$${SALT}$${KEY}`,
      `scrypt$32768$08$1$${SALT}$${KEY}`,
      // Wrong salt or key length, or not standard base64.
      `scrypt$32768$8$1$${Buffer.alloc(8).toString('base64')}$${KEY}`,
      `scrypt$32768$8$1$${SALT}$${Buffer.alloc(1024).toString('base64')}`,
      `scrypt$32768$8$1$${SALT}$${Buffer.alloc(0).toString('base64')}`,
      `scrypt$32768$8$1$${Buffer.alloc(16, 255).toString('base64url')}$${KEY}`,
      `scrypt$32768$8$1$${SALT.replace(/=+$/, '')}$${KEY}`,
      `scrypt$32768$8$1$${SALT}$${KEY.slice(0, -4)}!!!!`,
    ];
    for (const stored of hostile) {
      assert.equal(parseStoredHash(stored), null, stored);
      const started = performance.now();
      assert.equal(await verifyPassword(PASSWORD, stored), 'unsupported', stored);
      // scrypt with the supported profile alone takes tens of milliseconds.
      assert.ok(performance.now() - started < 20, `${stored} was rejected without scrypt`);
    }
    assert.notEqual(parseStoredHash(`scrypt$32768$8$1$${SALT}$${KEY}`), null);
  });
});

describe('secretsEqual (AUTH-3)', () => {
  it('compares secrets of any length', () => {
    assert.equal(secretsEqual('same', 'same'), true);
    assert.equal(secretsEqual('same', 'Same'), false);
    assert.equal(secretsEqual('same', 'same\0'), false, 'padding never makes two secrets equal');
    assert.equal(secretsEqual('', ''), true);
  });
});
