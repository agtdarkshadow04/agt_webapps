/** Backup and restore over the API (BAK-1): the download, the preview and the restore. For the Admin only. */
import { createReadStream, statSync } from 'node:fs';
import path from 'node:path';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from '@sinclair/typebox';
import type { TSchema } from '@sinclair/typebox';
import type { FastifyInstance } from 'fastify';
import { setAudit } from './audit';
import { discardBackup, downloadBackup, previewRestore } from './backup';
import type { BackupDefinition } from './backup';
import type { CoreContext } from './context';
import { HttpError, readMultipart } from './http';
import { SECURITY, binaryResponse } from './openapi';
import { restoreBackup } from './restore';
import { endSession, recoverySessionOf } from './session';

const Nullable = <T extends TSchema>(schema: T) => Type.Union([schema, Type.Null()]);

const RestoreFormSchema = Type.Object({
  backup: Type.String({ format: 'binary', description: 'Backup ZIP downloaded from GET /api/admin/backup.' }),
  action: Type.Optional(Type.Union([Type.Literal('preview'), Type.Literal('restore')], { default: 'preview' })),
});

const RestoreReportSchema = Type.Object({
  createdAt: Type.String({ description: 'ISO 8601 UTC timestamp ending in Z.' }),
  appVersion: Type.String(),
  schemaVersion: Type.Integer(),
  upgradedFromSchemaVersion: Nullable(Type.Integer()),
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

export function registerBackupRoutes(
  fastify: FastifyInstance, context: CoreContext, definition: BackupDefinition,
  /** The error responses every route of the app declares (API-11). */
  { errorResponses }: { errorResponses: { default: TSchema } },
): void {
  const app = fastify.withTypeProvider<TypeBoxTypeProvider>();

  app.get('/api/admin/backup', {
    config: { writesData: false, audit: true },
    schema: {
      operationId: 'downloadBackup', tags: ['backup'],
      summary: 'Downloads a backup ZIP (database, uploads, config.yaml, manifest).',
      security: SECURITY.adminRead,
      response: { 200: binaryResponse('The backup ZIP.', ['application/zip']), ...errorResponses },
    },
  }, async (request, reply) => {
    const backup = await downloadBackup(definition, context);
    const stream = createReadStream(backup.path);
    stream.on('close', () => discardBackup(backup.path));
    setAudit(request, { targetType: 'backup', details: { fileName: backup.fileName, sizeBytes: statSync(backup.path).size } });
    reply.header('Content-Type', 'application/zip');
    reply.header('Content-Disposition', `attachment; filename="${path.basename(backup.fileName)}"`);
    // A stream is sent as is; the response schema only documents it.
    return reply.send(stream as unknown as string);
  });

  app.post('/api/admin/restore', {
    config: { writesData: false, multipartBody: RestoreFormSchema },
    schema: {
      operationId: 'restoreBackup', tags: ['backup'],
      summary: 'Previews or restores a backup. A restore replaces all data and the admin account, and ends every session.',
      security: SECURITY.adminWrite,
      response: { 200: RestoreReportSchema, ...errorResponses },
    },
  }, async (request, reply) => {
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
          upgradedFromSchemaVersion: report.upgradedFromSchemaVersion,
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
  });
}
