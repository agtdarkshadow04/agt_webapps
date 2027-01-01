import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import Database from 'better-sqlite3';
import { expectedTables, latestVersions, openMigrated, schemaVersions } from '@agt/core/server/schema';
import type { Db } from '@agt/core/server/sqlite';
import { closedAfterTests, makeZip } from '@agt/core/testing/server';
import { MIGRATIONS, SCHEMA } from '../db';
import { CSRF, PNG, createTestServer, multipart, setupAdmin } from './helpers';

const dir = mkdtempSync(path.join(tmpdir(), 'trivia-db-test-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const testServer = closedAfterTests(createTestServer);

const EARLIER = SCHEMA.earlier!.migrations;
const objects = (db: Db) => db.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY type, name').all();
const [created, updated, synced] = ['2026-01-01T00:00:00.000Z', '2026-02-02T00:00:00.000Z', '2026-03-03T00:00:00.000Z'];
const id = (letter: string) => `${letter}0000000-0000-4000-8000-000000000001`;
const [COVER, PICTURE, UNUSED, GONE] = ['a', 'b', 'c', 'd'].map(id);
const [LOCAL, AGT, DELETED, SPACE, PLANETS, STARS, RESULT, RUN, DAY, SEASON] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'f'].map(id);

const add = (db: Db, table: string, row: Record<string, unknown>) =>
  db.prepare(`INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map((column) => `@${column}`).join(', ')})`).run(row);

/** What every version of the schema can hold. A row leaves out the columns, and the function the tables, that came later. */
function fill(db: Db): void {
  const has = (table: string) => db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table) !== undefined;
  const put = (table: string, row: Record<string, unknown>) => {
    if (!has(table)) return;
    const columns = (db.pragma(`table_info(${table})`) as { name: string }[]).map(({ name }) => name);
    add(db, table, Object.fromEntries(Object.entries({ created_at: created, updated_at: updated, ...row }).filter(([column]) => columns.includes(column))));
  };
  put('settings', { key: 'quiz.shortLength', value: '5' });
  put('app_secrets', { name: 'quiz_attempt_key', value: 'a key' });
  put('members', { id: LOCAL, auth_source: 'local', username: 'ana', display_name: 'Ana', password_hash: 'a hash', role: 'Moderator', is_active: 1, last_sign_in_at: synced, leaderboard_opt_in: 1 });
  put('members', { id: AGT, auth_source: 'agt_iam', display_name: 'ana', role: 'Editor', is_active: 1, iam_traveller_id: 'AGT-1001', iam_traveller_name: 'ana', iam_permission: 'SUBADMIN1', iam_synced_at: synced });
  put('member_sessions', { token_hash: 'a token', member_id: LOCAL, expires_at: synced });
  for (const image of [COVER, PICTURE, UNUSED, GONE]) {
    put('images', { id: image, file_name: `${image}.png`, mime_type: 'image/png', size_bytes: PNG.length, sha256: createHash('sha256').update(PNG).digest('hex') });
  }
  put('categories', { id: SPACE, short_name: 'Space', name: 'Space', description: 'All of it.', priority: 3, version: 2, ranked: 0, cover_image_id: COVER, cover_alt: 'A nebula', featured: 1, daily: 0 });
  const question = { category_id: SPACE, status: 'approved', author_credit: 'Ana', review_note: '', version: 4 };
  put('questions', { ...question, id: PLANETS, prompt: 'Largest planet?', created_by: AGT, approved_by: LOCAL, approved_at: updated, modified_by: DELETED, explanation: 'Jupiter.', image_id: PICTURE, image_alt: 'A planet' });
  put('questions', { ...question, id: STARS, prompt: 'Nearest star?', status: 'draft', created_by: DELETED, image_id: GONE, image_alt: 'A star' });
  for (const [position, text] of ['Jupiter', 'Mars'].entries()) put('question_choices', { id: id(String(position)), question_id: PLANETS, position, text, is_correct: position === 0 ? 1 : 0 });
  put('quiz_results', { id: RESULT, member_id: LOCAL, category_id: SPACE, category_name: 'Space', length: 'short', score: 1, total: 1, finished_at: updated });
  put('quiz_result_answers', { result_id: RESULT, position: 0, question_id: PLANETS, correct: 1 });
  put('question_reports', { id: id('0'), question_id: PLANETS, member_id: DELETED, reason: 'typo', note: 'Plannet', status: 'resolved', resolution_note: 'Fixed.', resolved_by: LOCAL, resolved_at: updated, version: 2 });
  put('ranked_runs', { id: RUN, member_id: LOCAL, status: 'finished', question_count: 1, seconds_per_question: 20, score: 120, correct_count: 1, counted_count: 1, answer_ms_total: 900, answered_count: 1, started_at: created, finished_at: updated });
  put('ranked_answers', { run_id: RUN, position: 0, question_id: PLANETS, category_id: SPACE, status: 'answered', served_at: created, answered_at: created, correct: 1, points: 120, limit_ms: 20000 });
  put('daily_attempts', { id: DAY, member_id: AGT, day: '2026-02-02', question_count: 1, correct_count: 1, counted_count: 1, finished_at: updated });
  put('daily_answers', { attempt_id: DAY, position: 0, question_id: PLANETS, status: 'answered', correct: 1, answered_at: updated });
  put('ranked_seasons', { id: SEASON, name: 'First', starts_at: created, ends_at: updated, finalized_at: synced, version: 1 });
  put('ranked_hall_of_fame', { season_id: SEASON, place: 1, member_id: LOCAL, rating: 120, runs: 1, accuracy: 100 });
}

/** A database as 2.x or the unreleased 3.0.0 of the old repository left it, at one of its schema versions. */
function oldDatabase(name: string, version = EARLIER.length): string {
  const file = path.join(dir, `${name}.sqlite`);
  const db = new Database(file);
  for (const migration of EARLIER.slice(0, version)) db.exec(migration.sql);
  db.pragma(`user_version = ${version}`);
  fill(db);
  db.close();
  return file;
}

const readUpload = (fileName: string) => (fileName.startsWith(GONE) ? null : PNG);

describe('the database', () => {
  it('has the full schema when it is new', () => {
    const db = openMigrated(path.join(dir, 'empty.sqlite'), SCHEMA);
    try {
      assert.deepEqual(MIGRATIONS.map(({ version }) => version), [23], 'the old repository had 1 to 22');
      assert.deepEqual(schemaVersions(db), latestVersions(SCHEMA));
      const present = (objects(db) as { type: string; name: string }[]).filter(({ type, name }) => type === 'table' && !name.startsWith('sqlite_'));
      assert.deepEqual(present.map(({ name }) => name), [...expectedTables(SCHEMA)].sort(), 'and lists every table');
    } finally {
      db.close();
    }
  });

  for (const [version, release] of [[7, '2.0.0'], [11, '2.1.0'], [12, '2.2'], [21, '3.0.0, unreleased'], [22, '3.0.0 with seasons, unreleased']] as const) {
    it(`of ${release} becomes the same as a new one, with its data`, () => {
      const fresh = openMigrated(':memory:', SCHEMA);
      const db = openMigrated(oldDatabase(`v${version}`, version), SCHEMA, { readUpload });
      const rows = (sql: string) => db.prepare(sql).raw().all();
      const since = <T>(first: number, rowsThen: T[]) => (version >= first ? rowsThen : []);
      try {
        assert.deepEqual(objects(db), objects(fresh));
        assert.deepEqual(schemaVersions(db), latestVersions(SCHEMA));
        assert.deepEqual(db.pragma('foreign_key_check'), []);

        assert.deepEqual(rows('SELECT id, username, display_name, role FROM members ORDER BY id'), [[LOCAL, 'ana', 'Ana (2)', 'Moderator'], [AGT, null, 'ana', 'Editor']]);
        assert.deepEqual(rows('SELECT member_id, traveller_id, permission, updated_at FROM agt_accounts'), [[AGT, 'AGT-1001', 'SUBADMIN1', synced]]);
        assert.deepEqual(rows('SELECT member_id, leaderboard_opt_in FROM member_preferences'), since(11, [[LOCAL, 1]]));
        assert.deepEqual(rows('SELECT member_id, remembered FROM member_sessions'), [[LOCAL, 0]]);
        assert.deepEqual(rows('SELECT key, value FROM settings'), [['quiz.shortLength', '5']]);
        assert.deepEqual(rows('SELECT name, value FROM app_secrets'), since(8, [['quiz_attempt_key', 'a key']]));

        const late = version >= 21;
        assert.deepEqual(rows('SELECT short_name, name, priority, cover_image_id, cover_alt, featured, daily, ranked, version, created_at FROM categories'),
          [['Space', 'Space', 3, late ? COVER : null, late ? 'A nebula' : '', late ? 1 : 0, late ? 0 : 1, version >= 12 ? 0 : 1, 2, created]]);
        assert.deepEqual(rows('SELECT id, type, status, prompt, explanation, image_id, image_alt, created_by, modified_by, approved_by, version, updated_at FROM questions ORDER BY id'), [
          [PLANETS, 'choice', 'approved', 'Largest planet?', late ? 'Jupiter.' : '', late ? PICTURE : null, late ? 'A planet' : '', AGT, null, LOCAL, 4, updated],
          [STARS, 'choice', 'draft', 'Nearest star?', '', null, '', null, null, null, 4, updated],
        ], 'a deleted member and a lost image are gone from them');
        assert.deepEqual(rows('SELECT side, position, text, is_correct FROM question_choices ORDER BY position'), [['main', 0, 'Jupiter', 1], ['main', 1, 'Mars', 0]]);
        assert.deepEqual(rows('SELECT id, uploader_type, uploaded_by, extension, width, unused_since IS NULL FROM uploads ORDER BY id'), since(21, [
          [COVER, 'admin', null, 'png', 1, 1], [PICTURE, 'member', AGT, 'png', 1, 1], [UNUSED, 'admin', null, 'png', 1, 0],
        ]));
        assert.deepEqual(rows('SELECT upload_id, target_type, target_id FROM upload_uses ORDER BY upload_id'), since(21, [[COVER, 'category', SPACE], [PICTURE, 'question', PLANETS]]));

        assert.deepEqual(rows('SELECT member_id, category_id, score, total, finished_at FROM quiz_results'), [[LOCAL, SPACE, 1, 1, updated]]);
        assert.deepEqual(rows('SELECT question_id, correct FROM quiz_result_answers'), [[PLANETS, 1]]);
        assert.deepEqual(rows('SELECT reason, note, member_id, resolved_by FROM question_reports'), since(9, [['typo', 'Plannet', null, LOCAL]]));
        assert.deepEqual(rows('SELECT member_id, status, score FROM ranked_runs'), since(12, [[LOCAL, 'finished', 120]]));
        assert.deepEqual(rows('SELECT question_id, points, limit_ms FROM ranked_answers'), since(12, [[PLANETS, 120, 20000]]));
        assert.deepEqual(rows('SELECT member_id, day, correct_count FROM daily_attempts'), since(21, [[AGT, '2026-02-02', 1]]));
        assert.deepEqual(rows('SELECT question_id, status FROM daily_answers'), since(21, [[PLANETS, 'answered']]));
        assert.deepEqual(rows('SELECT name, place, member_id, rating FROM ranked_seasons JOIN ranked_hall_of_fame ON season_id = id'), since(22, [['First', 1, LOCAL, 120]]));
      } finally {
        db.close();
        fresh.close();
      }
    });
  }

  it('comes from a backup of the old app with its images', async () => {
    const server = await testServer();
    const headers = { cookie: await setupAdmin(server), ...CSRF };
    const file = oldDatabase('backup', 21);
    const old = new Database(file);
    add(old, 'admin', { id: 1, username: 'old-admin', password_hash: `scrypt$32768$8$1$${Buffer.alloc(16).toString('base64')}$${Buffer.alloc(64).toString('base64')}`, created_at: created, updated_at: updated });
    old.exec("UPDATE questions SET image_id = NULL WHERE status = 'draft'; DELETE FROM app_secrets");
    old.prepare('DELETE FROM images WHERE id = ?').run(GONE);
    old.close();
    const files = [
      { name: 'database.sqlite', data: readFileSync(file) },
      ...[COVER, PICTURE, UNUSED].map((image) => ({ name: `uploads/${image}.png`, data: PNG })),
    ];
    const manifest = {
      format: 'agt-trivia-backup', formatVersion: 1, appVersion: '3.0.0', schemaVersion: 21, createdAt: created,
      files: files.map(({ name, data }) => ({ path: name, size: data.length, sha256: createHash('sha256').update(data).digest('hex') })),
    };
    const zip = await makeZip(dir, 'old.zip', [{ name: 'manifest.json', data: JSON.stringify(manifest) }, ...files]);
    const body = multipart({ action: 'restore' }, [{ name: 'backup', fileName: 'backup.zip', contentType: 'application/zip', data: zip }]);
    const restored = await server.app.inject({ method: 'POST', url: '/api/admin/restore', payload: body.payload, headers: { ...headers, ...body.headers } });
    assert.equal(restored.statusCode, 200, restored.body);

    const [category] = (await server.app.inject('/api/categories')).json().items;
    assert.deepEqual([category.id, category.questionCount, category.cover], [SPACE, 1, { url: `/uploads/${COVER}.png`, alt: 'A nebula' }]);
    assert.deepEqual((await server.app.inject(category.cover.url)).rawPayload, PNG);
    const quiz = await server.app.inject(`/api/categories/${SPACE}/quiz?length=all`);
    assert.equal(quiz.statusCode, 200, 'and there is a key to sign quizzes with');
    assert.deepEqual(quiz.json().questions[0].image, { url: `/uploads/${PICTURE}.png`, alt: 'A planet' });
  });
});
