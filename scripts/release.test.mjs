import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { notes, plan, releaseOf } from './release.mjs';

describe('the releases that are ready', () => {
  const suite = mkdtempSync(path.join(tmpdir(), 'release-'));
  after(() => rmSync(suite, { recursive: true, force: true }));
  const app = (name, version, heading, readme = '') => {
    const folder = path.join(suite, 'apps', name);
    mkdirSync(folder, { recursive: true });
    writeFileSync(path.join(folder, 'package.json'), JSON.stringify({ version }));
    writeFileSync(path.join(folder, 'README.md'), `# AGT ${name}\n${readme}`);
    writeFileSync(path.join(folder, 'CHANGELOG.md'), `# Changelog\n\n${heading}\n\n### Added\n\n- New in ${version}.\n\n## [0.1.0] - 2026-01-01\n\n- Old.\n`);
  };
  app('beta', '2.0.0-beta.2', '## [2.0.0-beta.2] - 2027-01-02', '\n### A trial beside the live site\n');
  app('final', '1.3.0', '## [1.3.0] - 2027-01-02');
  app('waiting', '1.1.0', '## [1.1.0] - Unreleased');

  it('are the apps with a dated version that has no tag', () => {
    assert.deepEqual(plan([], suite).map(({ tag }) => tag), ['beta-v2.0.0-beta.2', 'final-v1.3.0']);
    assert.deepEqual(plan(['final-v1.3.0', 'beta-v2.0.0-beta.1'], suite), [
      { app: 'beta', version: '2.0.0-beta.2', tag: 'beta-v2.0.0-beta.2', title: 'AGT beta 2.0.0-beta.2', prerelease: true },
    ]);
  });

  it('have the entries of their version as notes, and a beta says how to test it', () => {
    assert.equal(notes('final', suite), '### Added\n\n- New in 1.3.0.\n');
    const beta = notes('beta', suite);
    assert.match(beta, /^\*\*This is a beta for testing\..*\/blob\/beta-v2\.0\.0-beta\.2\/apps\/beta\/README\.md#a-trial-beside-the-live-site\)/);
    assert.match(beta, /\n\n### Added\n\n- New in 2\.0\.0-beta\.2\.\n$/);
    assert.throws(() => notes('waiting', suite), /nothing to release/);
  });

  it('stop when the changelog and the package disagree', () => {
    app('mixed', '1.0.1', '## [1.0.0] - 2027-01-02');
    assert.throws(() => releaseOf('mixed', suite), /package\.json has 1\.0\.1/);
  });
});
