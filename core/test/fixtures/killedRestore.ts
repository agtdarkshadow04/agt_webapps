/** Restores a backup and kills its own process at the given point. Arguments: the app's folder, the ZIP, the point. */
import type { RestoreTestHooks } from '../../server/dataWrite';
import { restoreBackup } from '../../server/restore';
import { NOTES, openNotes } from './notesApp';

const [dir, zip, point] = process.argv.slice(2);
const context = openNotes(dir);
const kill = (): void => { process.kill(process.pid, 'SIGKILL'); };
if (point === 'rollback') context.operation.restoreHooks.afterSwap = () => { throw new Error('The rollback starts'); };
context.operation.restoreHooks[point as keyof RestoreTestHooks] = kill;
await restoreBackup(NOTES, context, zip);
