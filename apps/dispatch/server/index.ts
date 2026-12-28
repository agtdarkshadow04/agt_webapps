/** The entry point, and the only file that reads `process.env` (SRV-1). */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '@agt/core/server/startup';
import { DISPATCH } from './app';

// Built to dist-server/index.mjs, next to package.json and dist/.
startServer(DISPATCH, { env: process.env, root: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..') });
