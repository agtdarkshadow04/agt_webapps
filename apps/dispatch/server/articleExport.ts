/**
 * The bulk Markdown export (#33): a ZIP of `.md` files, one per article, in the format of `src/lib/articleMarkdown.ts`.
 * A member gets their own articles (drafts included) and, as an Editor or Chief Editor, every published article they
 * can read; the Admin gets every article but drafts and deleted ones, as the Articles tab lists them. Both go through
 * the visibility rules of `exportArticleRecords()` (never above the exporter's level, never a deleted article). It
 * makes nothing readable that the exporter could not already read; it is audited as a download, with the count only.
 *
 * The article list's Export (#55, docs/PLAN.md §15.4) sends `ids`: the ZIP then holds only those of the articles the
 * member may export, which for every member includes every published article they can read (as Download as Markdown on
 * its page does); `GET /api/member/articles/{id}/export` downloads one of them as `.md`.
 */
import type { FastifyReply, FastifyRequest } from 'fastify';
import { roleAtLeast } from '../src/lib/api';
import { siteBase } from '@agt/core/lib/share';
import { articleFileName, articleToMarkdown, uniqueFileNames } from '../src/lib/articleMarkdown';
import { utcToday } from '../src/lib/articles';
import { isUuidV4 } from '@agt/core/lib/validation';
import { setAudit } from '@agt/core/server/audit';
import type { AppContext } from './context';
import { setting } from './context';
import { HttpError } from '@agt/core/server/http';
import { binaryResponse } from '@agt/core/server/openapi';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import { exportArticleRecords } from './repository';
import type { ArticleRecord } from './repository';
import { ExportQuery, IdParams } from './schemas';
import { zipBuffer } from '@agt/core/server/zip';

/** The ZIP of `records`, with absolute upload links on `base`. */
export async function articlesZip(records: ArticleRecord[], base: string): Promise<Buffer> {
  const names = uniqueFileNames(records.map(articleFileName));
  return zipBuffer(records.map((record, index) => ({
    name: names[index],
    data: articleToMarkdown({ ...record, level: record.securityLevel ?? record.suggestedLevel }, base),
  })));
}

/** `ids`: comma-separated article IDs, at most `max` of them; a malformed list is a `400`, never a partial export. */
function idsOf(text: string, max: number): string[] {
  const ids = [...new Set(text.split(',').map((id) => id.trim().toLowerCase()))];
  if (ids.length > max || ids.some((id) => !isUuidV4(id))) {
    throw new HttpError(400, 'invalid_request', `ids must be at most ${max} article IDs, separated by commas.`);
  }
  return ids;
}

/** Where upload links point: `site.publicUrl`, else the address the request came to (as share links use the page's). */
const baseOf = (context: AppContext, request: FastifyRequest) => siteBase(context.config.publicUrl ?? null, `${request.protocol}://${request.host}`);

async function send(request: FastifyRequest, reply: FastifyReply, records: ArticleRecord[], base: string, prefix: string) {
  const zip = await articlesZip(records, base);
  setAudit(request, { targetType: 'articles', details: { count: records.length } });
  reply.header('Content-Type', 'application/zip');
  reply.header('Content-Disposition', `attachment; filename="${prefix}-${utcToday()}.zip"`);
  return reply.send(zip);
}

export function articleExportRoutes(context: AppContext): RouteDefinition[] {
  return [
    route({
      method: 'GET', url: '/api/member/articles/export', auth: 'member', writesData: false, audit: true,
      operationId: 'exportMyArticles', tag: 'writing',
      summary: 'Downloads a ZIP of Markdown files: the caller\'s own articles, drafts included, and for Editors and Chief Editors every published article they can read; with ids, only those of the caller\'s own and the published articles they can read.',
      schema: {
        querystring: ExportQuery,
        response: { 200: binaryResponse('A ZIP of Markdown files, one per article.', ['application/zip']) },
      },
      handler: async (request, reply) => {
        const member = request.member!;
        const ids = request.query.ids === undefined ? undefined : idsOf(request.query.ids, setting(context, 'news.pageSize') * 4);
        const records = exportArticleRecords(context.db, {
          kind: 'member', authorId: member.id, maxLevel: member.securityLevel, published: ids !== undefined || roleAtLeast(member.role, 'Editor'), ids,
        });
        return send(request, reply, records, baseOf(context, request), 'dispatch-articles');
      },
    }),

    route({
      method: 'GET', url: '/api/member/articles/:id/export', auth: 'member', writesData: false, audit: true,
      operationId: 'exportArticle', tag: 'writing',
      summary: 'Downloads one article as a Markdown file: one of the caller\'s own, drafts included, or a published article they can read; 404 otherwise.',
      schema: { params: IdParams, response: { 200: binaryResponse('The article as a Markdown file.', ['text/markdown']) } },
      handler: async (request, reply) => {
        const member = request.member!;
        const id = request.params.id.toLowerCase();
        const [record] = isUuidV4(id)
          ? exportArticleRecords(context.db, { kind: 'member', authorId: member.id, maxLevel: member.securityLevel, published: true, ids: [id] })
          : [];
        if (!record) throw new HttpError(404, 'not_found', 'Article not found.');
        setAudit(request, { targetType: 'article', targetId: record.id, details: { count: 1 } });
        reply.header('Content-Type', 'text/markdown; charset=utf-8');
        reply.header('Content-Disposition', `attachment; filename="${articleFileName(record)}"`);
        return reply.send(articleToMarkdown({ ...record, level: record.securityLevel ?? record.suggestedLevel }, baseOf(context, request)));
      },
    }),

    route({
      method: 'GET', url: '/api/admin/articles/export', auth: 'admin', writesData: false, audit: true,
      operationId: 'exportAdminArticles', tag: 'writing',
      summary: 'Downloads a ZIP of Markdown files: every article but drafts and deleted ones, at every level.',
      schema: { response: { 200: binaryResponse('A ZIP of Markdown files, one per article.', ['application/zip']) } },
      handler: async (request, reply) => send(request, reply, exportArticleRecords(context.db, { kind: 'admin' }), baseOf(context, request), 'dispatch-all-articles'),
    }),
  ];
}
