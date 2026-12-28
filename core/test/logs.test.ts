import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { LogStore, csvCell, exportFileName, normalizeIp } from '../server/logs';
import type { NewAuditEntry } from '../server/logs';

const stores: LogStore[] = [];
after(() => { for (const store of stores) store.close(); });
function openLogs(): LogStore {
  const logs = LogStore.open(':memory:');
  stores.push(logs);
  return logs;
}

function auditEntry(overrides: Partial<NewAuditEntry>): NewAuditEntry {
  return {
    actorType: 'admin', actor: 'admin', ipHash: 'abcdef0123456789', client: 'api', action: 'testAction',
    method: 'POST', route: '/api/test', targetType: null, targetId: null, outcome: 'success', statusCode: 200,
    requestId: null, details: {}, ...overrides,
  };
}

describe('log store helpers', () => {
  it('normalizes addresses before hashing them (LOG-12)', () => {
    assert.equal(normalizeIp('::ffff:203.0.113.7'), '203.0.113.7');
    assert.equal(normalizeIp('2001:0db8:0001:0002:0000:0000:0000:0001'), '2001:db8:1:2::/64');
    assert.equal(normalizeIp('2001:db8:1:2::1'), normalizeIp('2001:db8:1:2:ffff:ffff:ffff:ffff'));
    assert.notEqual(normalizeIp('2001:db8:1:2::1'), normalizeIp('2001:db8:1:3::1'));
    const logs = openLogs();
    assert.equal(logs.ipHash('198.51.100.1'), logs.ipHash('::ffff:198.51.100.1'));
    assert.equal(logs.ipHash(undefined), null);
  });

  it('neutralizes formulas and quotes CSV cells (LOG-22)', () => {
    assert.equal(csvCell('=1+1'), "'=1+1");
    assert.equal(csvCell('+1'), "'+1");
    assert.equal(csvCell('-1'), "'-1");
    assert.equal(csvCell('@SUM(A1)'), "'@SUM(A1)");
    assert.equal(csvCell('\tx'), "'\tx");
    assert.equal(csvCell('\rx'), '"\'\rx"');
    assert.equal(csvCell('a,"b"'), '"a,""b"""');
    assert.equal(csvCell(null), '');
    assert.equal(csvCell({ a: 1 }), '"{""a"":1}"');
  });

  it("puts the app's name in an export's file name", () => {
    assert.equal(
      exportFileName('agt-example', 'audit', 'csv', new Date('2026-01-02T03:04:05.678Z')),
      'agt-example-audit-log-2026-01-02T03-04-05-678Z.csv',
    );
  });
});

describe('log retention (LOG-15)', () => {
  it('deletes above the caps, removing failed audit entries first', () => {
    const logs = openLogs();
    logs.writeServer({ level: 'info', source: 'test', message: 'older' });
    logs.writeServer({ level: 'info', source: 'retention', message: 'newest' });
    for (let index = 1; index <= 3; index += 1) {
      logs.writeAudit(auditEntry({ action: `ok${index}` }));
      logs.writeAudit(auditEntry({ action: `failed${index}`, outcome: 'failure', statusCode: 400 }));
    }
    const limits = { serverRetentionDays: 30, serverMaxEntries: 1, auditRetentionDays: 365, auditMaxEntries: 4 };
    let capped = logs.applyRetention(limits);
    assert.equal(capped.audit.byCap, 2);
    assert.deepEqual(logs.listAudit({}, 10).items.map((entry) => entry.action), ['failed3', 'ok3', 'ok2', 'ok1']);
    assert.equal(logs.listServer({}, 10).items.length, 1);
    assert.equal(logs.listServer({}, 10).items[0].source, 'retention', 'the newest server entries are kept');

    capped = logs.applyRetention({ ...limits, auditMaxEntries: 2 });
    assert.equal(capped.audit.byCap, 2);
    assert.deepEqual(logs.listAudit({}, 10).items.map((entry) => entry.action), ['ok3', 'ok2']);
  });
});
