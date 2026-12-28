import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import Fastify from 'fastify';
import { registerAudit, setAudit, shouldAudit } from '../server/audit';
import { LogStore } from '../server/logs';

describe('audit hook (LOG-11)', () => {
  it('asks the app who the Admin is, but never for a member route (MEM-5)', async () => {
    const logs = LogStore.open(':memory:');
    const app = Fastify();
    const asked: string[] = [];
    registerAudit(app, { logs, adminName: (request) => { asked.push(request.url); return 'admin'; } });
    app.post('/api/admin/things', async (request) => { setAudit(request, { targetType: 'thing', targetId: '1' }); return {}; });
    app.post('/api/member/things', async () => ({}));
    app.get('/api/things', async () => ({}));
    try {
      await app.inject({ method: 'POST', url: '/api/admin/things' });
      await app.inject({ method: 'POST', url: '/api/member/things' });
      await app.inject({ method: 'GET', url: '/api/things' });
      assert.deepEqual(asked, ['/api/admin/things', '/api/things']);
      const [member, admin, ...rest] = logs.listAudit({}, 10).items;
      assert.equal(rest.length, 0, 'an ordinary read is not audited');
      assert.deepEqual([admin.actorType, admin.actor, admin.targetType, admin.targetId], ['admin', 'admin', 'thing', '1']);
      assert.deepEqual([member.actorType, member.actor], ['anonymous', null]);
    } finally {
      await app.close();
      logs.close();
    }
  });

  it('still answers and audits when the app cannot say who the Admin is', async () => {
    const logs = LogStore.open(':memory:');
    const app = Fastify();
    registerAudit(app, { logs, adminName: () => { throw new Error('the database is closed'); } });
    app.post('/api/admin/things', async () => ({}));
    try {
      assert.equal((await app.inject({ method: 'POST', url: '/api/admin/things' })).statusCode, 200);
      assert.equal(logs.listAudit({}, 10).items[0].actorType, 'anonymous');
    } finally {
      await app.close();
      logs.close();
    }
  });

  it('decides by route, method and status', () => {
    assert.equal(shouldAudit('GET', '/api/things', 200, false), false);
    assert.equal(shouldAudit('GET', '/api/things', 200, true), true);
    assert.equal(shouldAudit('GET', '/api/things', 429, false), true);
    assert.equal(shouldAudit('GET', '/api/admin/things', 401, false), true);
    assert.equal(shouldAudit('POST', undefined, 404, false), false);
  });
});
