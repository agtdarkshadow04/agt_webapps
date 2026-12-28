import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { Type } from '@sinclair/typebox';
import {
  BACKUP_SETTINGS, CORE_SECTIONS, ConfigError, LOG_SETTINGS, parseConfig, readConfigText, resolveCoreConfig, section, siteSettings,
} from '../server/config';
import { asOperationOwner } from '../server/dataWrite';
import { HttpError } from '../server/http';
import { setSetting } from '../server/repository/settings';
import { defineSettings } from '../server/settings';
import { openSqlite } from '../server/sqlite';

const dir = mkdtempSync(path.join(tmpdir(), 'core-config-'));
after(() => rmSync(dir, { recursive: true, force: true }));

// An app with one section of its own.
const Colour = Type.Union([Type.Literal('red'), Type.Literal('teal')]);
const AppSchema = Type.Object({ ...CORE_SECTIONS, theme: section({ colour: Type.Optional(Colour) }) }, { additionalProperties: false });
const defaults = { app: 'agt-example', port: 8099, envHost: undefined, baseDir: '/srv' };

describe('config.yaml (CFG-3)', () => {
  it("accepts the shared sections and the app's own, and names any other key", () => {
    assert.deepEqual(parseConfig(AppSchema, 'server:\n  port: 9000\ntheme:\n  colour: teal\n'), { server: { port: 9000 }, theme: { colour: 'teal' } });
    assert.deepEqual(parseConfig(AppSchema, '# only comments\n'), {});
    for (const [text, message] of [
      ['server:\n  prot: 80\n', /^Invalid config\.yaml: server\.prot: /],
      ['theme:\n  colour: pink\n', /theme\.colour/],
      ['logs:\n  auditRetentionDays: 29\n', /logs\.auditRetentionDays/],
      ['other: {}\n', /other/],
      ['a: [\n', /not valid YAML/],
      ['- 1\n', /mapping/],
    ] as const) {
      assert.throws(() => parseConfig(AppSchema, text), (error: Error) => error instanceof ConfigError && message.test(error.message), text);
    }
  });

  it('reads a missing file as null and reports one it cannot read', () => {
    assert.equal(readConfigText(path.join(dir, 'missing.yaml')), null);
    writeFileSync(path.join(dir, 'config.yaml'), 'server: {}\n');
    assert.equal(readConfigText(path.join(dir, 'config.yaml')), 'server: {}\n');
    assert.throws(() => readConfigText(dir), ConfigError);
  });

  it("resolves the defaults from the app's name and port, and the listen address in order (CFG-2)", () => {
    const config = resolveCoreConfig({}, null, 'config.yaml', defaults);
    assert.equal(config.databaseFile, '/srv/data/agt-example.sqlite');
    assert.equal(config.logDatabaseFile, '/srv/data/logs.sqlite');
    assert.equal(config.port, 8099);
    assert.equal(config.host, '127.0.0.1');
    assert.equal(resolveCoreConfig({}, null, 'config.yaml', { ...defaults, envHost: '0.0.0.0' }).host, '0.0.0.0');
    assert.equal(resolveCoreConfig({ server: { host: '192.0.2.1' } }, null, 'config.yaml', { ...defaults, envHost: '0.0.0.0' }).host, '192.0.2.1');
    assert.equal(resolveCoreConfig({ site: { publicUrl: 'https://example.org/app/' } }, null, 'config.yaml', defaults).publicUrl, 'https://example.org/app');
  });
});

describe('dashboard settings (CFG-6 to CFG-8)', () => {
  const settings = defineSettings({
    ...siteSettings('Example'), ...BACKUP_SETTINGS, ...LOG_SETTINGS, 'theme.colour': { schema: Colour, default: 'red', description: 'The colour.' },
  });
  function context(file: object = {}) {
    const db = openSqlite(':memory:');
    db.exec('CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL) STRICT');
    return { config: { file }, db };
  }
  const store = (target: ReturnType<typeof context>, key: string, value: unknown) => asOperationOwner(() => setSetting(target.db, key, value));

  it('puts the config file first, then the dashboard, then the default', () => {
    const plain = context();
    assert.equal(settings.setting(plain, 'site.title'), 'Example');
    store(plain, 'site.title', 'From the dashboard');
    assert.equal(settings.setting(plain, 'site.title'), 'From the dashboard');
    const locked = context({ site: { title: 'From the file' } });
    store(locked, 'site.title', 'From the dashboard');
    const state = settings.settingStates(locked).find(({ key }) => key === 'site.title')!;
    assert.deepEqual([state.value, state.source, state.locked], ['From the file', 'config', true]);
  });

  it('ignores a stored value that is no longer valid', () => {
    const target = context();
    store(target, 'theme.colour', 'pink');
    assert.equal(settings.setting(target, 'theme.colour'), 'red');
  });

  it('refuses unknown, locked and invalid changes, and accepts a reset', () => {
    const target = context({ site: { title: 'From the file' } });
    const refused = (code: string) => (error: unknown) => error instanceof HttpError && error.code === code;
    assert.throws(() => settings.checkSettingChanges(target, { 'no.such': 1 }), refused('unknown_setting'));
    assert.throws(() => settings.checkSettingChanges(target, { toString: 1 }), refused('unknown_setting'));
    assert.throws(() => settings.checkSettingChanges(target, { 'theme.colour': 'teal', 'site.title': 'New' }), refused('defined_in_config'));
    assert.throws(() => settings.checkSettingChanges(target, { 'site.title': null }), refused('defined_in_config'));
    assert.throws(() => settings.checkSettingChanges(target, { 'theme.colour': 'pink' }), refused('invalid_setting'));
    settings.checkSettingChanges(target, { 'theme.colour': null, 'backup.maxEntries': 5 });
  });

  it('still answers from the file or the default when the database is closed (BAK-11)', () => {
    const target = context({ backup: { maxEntries: 7 } });
    target.db.close();
    assert.equal(settings.settingOrDefault(target, 'backup.maxEntries'), 7);
    assert.equal(settings.settingOrDefault(target, 'theme.colour'), 'red');
    assert.throws(() => settings.setting(target, 'theme.colour'));
  });

  it('reads the log limits', () => {
    const target = context({ logs: { serverRetentionDays: 5 } });
    assert.deepEqual(settings.retentionLimits(target), {
      serverRetentionDays: 5, serverMaxEntries: 100_000, auditRetentionDays: 365, auditMaxEntries: 1_000_000,
    });
  });
});
