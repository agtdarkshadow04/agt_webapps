/** What AGT sign-in keeps about its members, whose accounts are the core's (IAM-7), and all of its SQL. */
import { assertDataWrite } from '@agt/core/server/dataWrite';
import type { LibrarySchema } from '@agt/core/server/schema';
import type { Db } from '@agt/core/server/sqlite';
import agtAccounts from './migrations/0001_agt_accounts.sql';

/** Its tables. An app puts it in the `libraries` of its `AppSchema`. Never edit a released migration; add a new one. */
export const AGT_SIGN_IN_SCHEMA: LibrarySchema = {
  owner: 'agt-sign-in',
  migrations: [{ version: 1, name: '0001_agt_accounts', sql: agtAccounts }],
  tables: ['agt_accounts'],
};

/** The member an AGT traveller ID belongs to, or null before their first sign-in. */
export function agtMemberId(db: Db, travellerId: string): string | null {
  const row = db.prepare('SELECT member_id FROM agt_accounts WHERE traveller_id = ?').get(travellerId) as { member_id: string } | undefined;
  return row?.member_id ?? null;
}

export function agtAccount(db: Db, memberId: string): { travellerId: string; permission: string } | null {
  const row = db.prepare('SELECT traveller_id, permission FROM agt_accounts WHERE member_id = ?').get(memberId) as
    { traveller_id: string; permission: string } | undefined;
  return row ? { travellerId: row.traveller_id, permission: row.permission } : null;
}

/** Records a sign-in: the member's AGT traveller ID, and their tier, which may have changed. */
export function saveAgtAccount(db: Db, memberId: string, travellerId: string, permission: string): void {
  assertDataWrite('saveAgtAccount()');
  const at = new Date().toISOString();
  db.prepare(`INSERT INTO agt_accounts (member_id, traveller_id, permission, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (member_id) DO UPDATE SET permission = excluded.permission, updated_at = excluded.updated_at`)
    .run(memberId, travellerId, permission, at, at);
}
