/** The Playwright configuration of an app's browser tests (TEST-6): the built server on a fresh data directory. */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import type { PlaywrightTestConfig } from '@playwright/test';
import { E2E_SETUP_PASSWORD } from './browser';

/** A fake of another service, started next to the app. */
export interface FakeService { command: string; port: number; env: Record<string, string> }

export interface BrowserTests {
  /** The start of the app's environment variables, such as `AGT_EXAMPLE`. */
  envPrefix: string;
  /** The app's port in the tests; another one than any other app's, so the suite's apps can be tested at once. */
  port: number;
  /** Lines of the test `config.yaml` after the server, the storage and the rate limits. */
  config?: string[];
  /** The app's secrets. */
  env?: Record<string, string>;
  services?: FakeService[];
}

/**
 * Every run starts from first run: a new data directory, whose path the tests find in `AGT_E2E_DIR`, a test
 * `config.yaml` and a setup password. `setup.e2e.ts` runs first, then every `*.spec.ts`.
 */
export function browserTests({ envPrefix, port, config = [], env = {}, services = [] }: BrowserTests): PlaywrightTestConfig {
  // The configuration is also loaded by the worker processes; they inherit the directory made by the main process.
  process.env.AGT_E2E_DIR ??= mkdtempSync(path.join(tmpdir(), 'agt-e2e-'));
  const configFile = path.join(process.env.AGT_E2E_DIR, 'config.yaml');
  writeFileSync(configFile, [
    'server:',
    `  port: ${port}`,
    'storage:',
    `  dataDir: ${path.join(process.env.AGT_E2E_DIR, 'data')}`,
    // Generous limits: the tests sign in more often than a person would.
    'rateLimits:',
    '  login: { max: 1000 }',
    '  setup: { max: 1000 }',
    ...config,
    '',
  ].join('\n'));

  return defineConfig({
    testDir: 'tests/e2e',
    // One server and one data directory, changed by the tests (first-run setup, created content).
    workers: 1,
    fullyParallel: false,
    forbidOnly: !!process.env.CI,
    retries: 0,
    reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
    use: {
      baseURL: `http://127.0.0.1:${port}`,
      trace: 'retain-on-failure',
      // Only for a machine whose Chromium does not match this Playwright version (not needed in CI).
      launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {},
    },
    projects: [
      { name: 'setup', testMatch: /setup\.e2e\.ts$/, use: { ...devices['Desktop Chrome'] } },
      { name: 'chromium', testMatch: /\.spec\.ts$/, dependencies: ['setup'], use: { ...devices['Desktop Chrome'] } },
    ],
    webServer: [
      ...services.map((service) => ({
        command: service.command,
        url: `http://127.0.0.1:${service.port}/health`,
        reuseExistingServer: false,
        env: { ...service.env, PATH: process.env.PATH ?? '' },
        stdout: 'ignore' as const,
        stderr: 'pipe' as const,
      })),
      {
        command: 'node dist-server/index.mjs',
        url: `http://127.0.0.1:${port}/api/health`,
        reuseExistingServer: false,
        timeout: 60_000,
        env: { [`${envPrefix}_CONFIG_FILE`]: configFile, [`${envPrefix}_SETUP_PASSWORD`]: E2E_SETUP_PASSWORD, ...env, NODE_ENV: 'production' },
      },
    ],
  });
}
