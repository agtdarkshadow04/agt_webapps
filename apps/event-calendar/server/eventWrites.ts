/** What every write of an event shares: its checks, its refusals and its audit entry. */
import type { FastifyRequest } from 'fastify';
import { coreFieldError } from '@agt/core/lib/errors';
import type { FieldError } from '@agt/core/lib/errors';
import { setAudit } from '@agt/core/server/audit';
import { HttpError } from '@agt/core/server/http';
import { getUpload } from '@agt/core/server/repository/uploads';
import { checkEvent, labelOf } from '../src/lib/eventInput';
import type { EventAction, EventContent, EventStatus } from '../src/lib/events';
import type { AppContext } from './context';
import { imagesOf } from './repository/submissions';

/** What a decision makes of an event. */
export const STATUS_AFTER = { publish: 'published', reject: 'rejected', unpublish: 'unpublished' } as const satisfies Partial<Record<EventAction, EventStatus>>;

export const eventConflict = () => new HttpError(409, 'conflict', 'The event has changed meanwhile. Load it again.');

export function refuse(errors: FieldError[]): void {
  if (errors.length > 0) throw new HttpError(400, 'validation_failed', 'The event is not complete or has mistakes.', errors);
}

/** The event as it is stored. It shows the images that it has already, and those that `ownImages` picks as the writer's. */
export function checkedEvent(context: AppContext, raw: EventContent, before: EventContent | null, ownImages: (ids: string[]) => Set<string>): EventContent {
  const { event, errors } = checkEvent(raw);
  const present = before ? imagesOf(before) : [];
  const added = imagesOf(event).filter((id) => !present.includes(id));
  const own = ownImages(added);
  const wrong = added.filter((id) => !own.has(id));
  const { coverImageId } = event;
  refuse([
    ...errors,
    ...(coverImageId !== null && wrong.includes(coverImageId) ? [coreFieldError('coverImageId', 'not_allowed', labelOf('coverImageId'))] : []),
    // An image that is gone shows nothing, so a link to it may stay.
    ...(wrong.some((id) => id !== coverImageId && getUpload(context.db, id)) ? [coreFieldError('description', 'not_allowed', labelOf('description'))] : []),
  ]);
  return event;
}

export const auditEvent = (request: FastifyRequest, { id, name }: { id: string; name: string }, details: Record<string, unknown> = {}) =>
  setAudit(request, { targetType: 'event', targetId: id, details: { name, ...details } });
