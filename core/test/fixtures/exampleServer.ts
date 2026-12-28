/** The example app's entry point. The argument is its folder. */
import { startServer } from '../../server/startup';
import { EXAMPLE } from './exampleApp';

startServer(EXAMPLE, { env: process.env, root: process.argv[2] });
