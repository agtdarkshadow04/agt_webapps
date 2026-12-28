import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import Fastify from 'fastify';
import { OperationLock, asOperationOwner, assertDataWrite, registerOperationLock } from '../server/dataWrite';
import { HttpError, isLoopbackAddress } from '../server/http';

function gate() {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => { open = resolve; });
  return { promise, open };
}

const refused = (statusCode: number, code: string) => (error: unknown) =>
  error instanceof HttpError && error.statusCode === statusCode && error.code === code;

describe('operation lock (BAK-8)', () => {
  it('allows data writes only inside withDataWrite() or for the operation owner', async () => {
    const lock = new OperationLock();
    assert.throws(() => assertDataWrite('save()'), /save\(\) writes data outside withDataWrite\(\)/);
    await lock.withDataWrite(() => assertDataWrite('save()'));
    asOperationOwner(() => assertDataWrite('save()'));
  });

  it('waits for a write in progress, holds later ones, and runs one operation at a time', async () => {
    const lock = new OperationLock();
    const order: string[] = [];
    const [first, snapshot] = [gate(), gate()];
    const before = lock.withDataWrite(async () => { await first.promise; order.push('first write'); });
    const backup = lock.run('backup', async () => { await snapshot.promise; order.push('backup'); });
    await assert.rejects(lock.run('restore', async () => undefined), refused(409, 'conflict'));
    const after = lock.withDataWrite(() => { order.push('second write'); });
    first.open();
    await before;
    snapshot.open();
    await Promise.all([backup, after]);
    assert.deepEqual(order, ['first write', 'backup', 'second write']);
    assert.equal(lock.state, 'idle');
  });

  it('refuses writes during a restore, and stays failed when its rollback failed', async () => {
    const lock = new OperationLock();
    await assert.rejects(lock.run('restore', async () => {
      await assert.rejects(lock.withDataWrite(() => undefined), refused(503, 'maintenance'));
      lock.markFailed();
      throw new Error('the rollback failed');
    }, { session: { tokenHash: 'hash', username: 'admin', expiresAt: Date.now() + 60_000 } }), /the rollback failed/);
    assert.equal(lock.state, 'restore_failed');
    assert.equal(lock.isRecoverySession('hash'), true);
    assert.equal(lock.isRecoverySession('other'), false);
    await lock.run('restore', async () => undefined, { recovery: true });
    assert.equal(lock.state, 'idle');
  });

  it('pauses jobs during a restore and runs them otherwise', async () => {
    const lock = new OperationLock();
    let runs = 0;
    await lock.runJob({ name: 'test', writesData: true }, () => asOperationOwner(() => { runs += 1; }));
    lock.state = 'restore';
    assert.equal(await lock.runJob({ name: 'test', writesData: false }, () => { runs += 1; }), undefined);
    assert.equal(runs, 1);
  });

  it('requires every /api/ route to declare writesData, and runs those that write as data writes', async () => {
    const app = Fastify();
    const lock = new OperationLock();
    registerOperationLock(app, lock);
    assert.throws(() => app.get('/api/undeclared', async () => ({})), /must declare config\.writesData/);
    app.post('/api/write', { config: { writesData: true } }, async () => { assertDataWrite('the handler'); return { ok: true }; });
    app.get('/api/read', { config: { writesData: false } }, async () => ({ activity: lock.activityInProgress }));
    try {
      assert.deepEqual((await app.inject({ method: 'POST', url: '/api/write' })).json(), { ok: true });
      assert.deepEqual((await app.inject({ method: 'GET', url: '/api/read' })).json(), { activity: 1 });
      lock.state = 'restore';
      assert.equal((await app.inject({ method: 'GET', url: '/api/read' })).statusCode, 503);
    } finally {
      await app.close();
    }
  });
});

describe('loopback addresses (SEC-4)', () => {
  it('recognizes loopback addresses', () => {
    for (const ip of ['127.0.0.1', '127.8.9.10', '::1', '::ffff:127.0.0.1', '0:0:0:0:0:0:0:1']) assert.ok(isLoopbackAddress(ip), ip);
    for (const ip of ['203.0.113.5', '::ffff:203.0.113.5', '10.0.0.1', '::', 'fe80::1', '']) assert.equal(isLoopbackAddress(ip), false, ip);
  });
});
