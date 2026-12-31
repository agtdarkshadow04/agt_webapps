/** Submitting an event: by visitors, with an AGT username and a captcha, and by members. */
import { Type } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import type { FieldError } from '@agt/core/lib/errors';
import { setAudit } from '@agt/core/server/audit';
import { HttpError, readMultipart } from '@agt/core/server/http';
import { checkImage, storeUpload } from '@agt/core/server/images';
import { uploadIdsInMarkdown } from '@agt/core/server/markdownUploads';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import { coreFieldError } from '@agt/core/lib/errors';
import type { EventContent } from '../src/lib/events';
import { checkAgtUsername, checkEvent, labelOf } from '../src/lib/eventInput';
import { newCaptcha, useCaptcha } from './captcha';
import { SETTINGS } from './context';
import type { AppContext } from './context';
import { insertPendingEvent } from './repository/submissions';
import { CaptchaSchema, EventContentSchema, SubmissionSchema } from './schemas';

export function requireOpenSubmissions(context: AppContext): void {
  if (!SETTINGS.setting(context, 'submissions.enabled')) throw new HttpError(403, 'submissions_closed', 'Event submissions are closed at the moment.');
}

/** The Admin's limit of submitted events: per address, or per member. */
export const submissionLimit = (context: AppContext) => () => ({
  max: SETTINGS.setting(context, 'submissions.rateLimit.max'), windowMinutes: SETTINGS.setting(context, 'submissions.rateLimit.windowMinutes'),
});

export function refuse(errors: FieldError[]): void {
  if (errors.length > 0) throw new HttpError(400, 'validation_failed', 'The event is not complete or has mistakes.', errors);
}

/** The event that a visitor's form has as JSON. */
function readEvent(text: string | undefined): EventContent {
  let event: unknown = null;
  try {
    event = JSON.parse(text ?? '');
  } catch {
    // Unreadable is wrong too.
  }
  const complete = typeof event === 'object' && event !== null ? { ...event, coverImageId: null } : event;
  if (!Value.Check(EventContentSchema, complete)) throw new HttpError(400, 'invalid_request', 'The field `event` needs an event as JSON.');
  return complete;
}

export function submissionRoutes(context: AppContext): RouteDefinition[] {
  return [
    route({
      method: 'GET', url: '/api/submissions/captcha', auth: 'none', writesData: false,
      rateLimit: { limit: () => ({ max: 60, windowMinutes: 1 }) },
      operationId: 'getCaptcha', tag: 'submissions', summary: 'Gives a visitor a captcha to solve: an ALTCHA challenge, which lets one event in.',
      schema: { response: { 200: CaptchaSchema } },
      handler: async () => {
        requireOpenSubmissions(context);
        return newCaptcha(context);
      },
    }),

    route({
      method: 'POST', url: '/api/submissions', auth: 'none', csrf: true, writesData: true, rateLimit: { limit: submissionLimit(context) },
      operationId: 'submitEvent', tag: 'submissions', summary: 'Submits an event for review without an account. It needs a solved captcha.',
      multipart: Type.Object({
        event: Type.String({ description: 'The event as JSON, with the fields of a member\'s event but `coverImageId`.' }),
        agtUsername: Type.String({ description: 'The visitor\'s AGT username. Only the Admin sees it.' }),
        altcha: Type.String({ description: 'The solved captcha.' }),
        cover: Type.Optional(Type.String({ format: 'binary', description: 'A cover image: PNG, JPEG, WebP or GIF, at most `uploads.maxImageBytes`.' })),
      }),
      schema: { response: { 201: SubmissionSchema } },
      handler: async (request, reply) => {
        requireOpenSubmissions(context);
        const form = await readMultipart(request, { fileFields: ['cover'], maxFileBytes: SETTINGS.setting(context, 'uploads.maxImageBytes') });
        const { username, errors: wrongName } = checkAgtUsername(form.fields.agtUsername ?? '');
        if (wrongName.length === 0) setAudit(request, { actor: username });
        const { event, errors } = checkEvent(readEvent(form.fields.event));
        // An image in the text would be someone else's.
        const images = uploadIdsInMarkdown(event.description).length > 0 ? [coreFieldError('description', 'not_allowed', labelOf('description'))] : [];
        refuse([...wrongName, ...errors, ...images]);
        const file = form.files.get('cover');
        if (file) checkImage(file);
        // Last of all, so that a mistake does not use it up.
        if (!await useCaptcha(context, form.fields.altcha)) throw new HttpError(400, 'captcha_failed', 'The captcha is not solved, has expired or was used before.');
        const cover = file ? storeUpload(context, null, file) : null;
        const id = insertPendingEvent(context.db, { ...event, coverImageId: cover?.id ?? null }, { agtUsername: username });
        setAudit(request, { targetType: 'event', targetId: id, details: { name: event.name, cover: cover !== null } });
        return reply.status(201).send({ id, status: 'pending' as const });
      },
    }),
  ];
}
