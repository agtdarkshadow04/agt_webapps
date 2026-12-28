/** Backup and restore over the API (BAK-1): the download, the preview and the restore. For the Admin only. */
import { createReadStream, statSync } from 'node:fs';
import path from 'node:path';
import { Type } from '@sinclair/typebox';
import { setAudit } from './audit';
import { discardBackup, downloadBackup, previewRestore } from './backup';
import type { BackupDefinition } from './backup';
import type { CoreContext } from './context';
import { HttpError, readMultipart } from './http';
import { binaryResponse } from './openapi';
import { route } from './route';
import type { RouteDefinition } from './route';
import { restoreBackup } from './restore';
import { Nullable } from './schemas';
import { endSession, recoverySessionOf } from './session';

const RestoreFormSchema = Type.Object({
  backup: Type.String({ format: 'binary', description: 'Backup ZIP downloaded from GET /api/admin/backup.' }),
  action: Type.Optional(Type.Union([Type.Literal('preview'), Type.Literal('restore')], { default: 'preview' })),
});

const RestoreReportSchema = Type.Object({
  createdAt: Type.String({ description: 'ISO 8601 UTC timestamp ending in Z.' }),
  appVersion: Type.String(),
  upgraded: Type.Boolean({ description: 'Whether the backup came from an older database schema and was brought up to date.' }),
  counts: Type.Record(Type.String(), Type.Integer(), { description: 'Rows per content table of the backup.' }),
  adminUsername: Nullable(Type.String()),
  ignoredSettings: Type.Array(Type.Object({ key: Type.String(), reason: Type.String() })),
  droppedFiles: Type.Array(Type.String()),
  config: Type.Object({
    included: Type.Boolean(),
    applied: Type.Literal(false, { description: 'config.yaml is never restored.' }),
    text: Nullable(Type.String()),
    identical: Type.Boolean(),
    diff: Type.Array(Type.String()),
  }),
  preRestoreBackup: Nullable(Type.String()),
  warnings: Type.Array(Type.String(), {
    description: 'Restore only: paths that were left behind and must be deleted by hand (BAK-4 step 6).',
  }),
});

export function backupRoutes(context: CoreContext, definition: BackupDefinition): RouteDefinition[] {
  return [
    route({
      method: 'GET', url: '/api/admin/backup', auth: 'admin', writesData: false, audit: true,
      operationId: 'downloadBackup', tag: 'backup',
      summary: 'Downloads a backup ZIP (database, uploads, config.yaml, manifest).',
      schema: { response: { 200: binaryResponse('The backup ZIP.', ['application/zip']) } },
      handler: async (request, reply) => {
        const backup = await downloadBackup(definition, context);
        const stream = createReadStream(backup.path);
        stream.on('close', () => discardBackup(backup.path));
        setAudit(request, { targetType: 'backup', details: { fileName: backup.fileName, sizeBytes: statSync(backup.path).size } });
        reply.header('Content-Type', 'application/zip');
        reply.header('Content-Disposition', `attachment; filename="${path.basename(backup.fileName)}"`);
        // A stream is sent as is; the response schema only documents it.
        return reply.send(stream as unknown as string);
      },
    }),

    route({
      method: 'POST', url: '/api/admin/restore', auth: 'admin', writesData: false,
      multipart: RestoreFormSchema,
      operationId: 'restoreBackup', tag: 'backup',
      summary: 'Previews or restores a backup. A restore replaces all data and the admin account, and ends every session.',
      schema: { response: { 200: RestoreReportSchema } },
      handler: async (request, reply) => {
        const form = await readMultipart(request, {
          fileFields: ['backup'],
          maxFileBytes: definition.settings.backupLimits(context).maxZipBytes,
          toDisk: context.config.backupsDir,
        });
        try {
          const file = form.files.get('backup');
          if (!file?.path) throw new HttpError(400, 'file_required', 'Choose the backup ZIP file to upload.');
          const action = form.fields.action ?? 'preview';
          if (action !== 'preview' && action !== 'restore') throw new HttpError(400, 'invalid_request', 'action must be preview or restore.');
          setAudit(request, { targetType: 'backup', details: { action, fileSizeBytes: statSync(file.path).size } });
          const report = action === 'preview' ? await previewRestore(definition, context, file.path) : await restoreBackup(definition, context, file.path, {
            ownActivity: 1,
            // Recorded when the restore starts; a recovery restore keeps the one already recorded (BAK-11).
            session: context.operation.state === 'restore_failed' ? null : recoverySessionOf(context, request),
            log: request.log,
          });
          setAudit(request, {
            details: {
              backupCreatedAt: report.createdAt,
              backupAppVersion: report.appVersion,
              upgraded: report.upgraded,
              counts: report.counts,
              ignoredSettings: report.ignoredSettings.map((item) => item.key),
              droppedFiles: report.droppedFiles.length,
              configIncluded: report.config.included,
              preRestoreBackup: report.preRestoreBackup,
              warnings: report.warnings.length,
            },
          });
          if (action === 'restore') endSession(context, request, reply);
          return report;
        } finally {
          form.cleanup();
        }
      },
    }),
  ];
}
