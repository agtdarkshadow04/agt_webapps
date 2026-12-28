/** Who may do what. Hiding a button is not access control: the server checks every request. */
import type { FastifyRequest } from 'fastify';
import type { AdminMember } from '@agt/core/lib/members';
import { HttpError } from '@agt/core/server/http';
import { roleAtLeast } from '../src/lib/api';
import { isModerator } from '../src/lib/articles';
import { SETTINGS } from './context';
import type { AppContext } from './context';

/** The level a request reads at. A visitor may be asked to sign in first. */
export function readerLevel(context: AppContext, { viewer }: FastifyRequest): number {
  if (viewer) return viewer.securityLevel;
  if (!SETTINGS.setting(context, 'access.allowPublicBrowsing')) throw new HttpError(403, 'public_browsing_closed', 'Sign in to read the articles.');
  return 0;
}

export function editor({ member }: FastifyRequest): AdminMember {
  if (!member || !roleAtLeast(member.role, 'Editor')) throw new HttpError(403, 'forbidden', 'Only Editors write articles.');
  return member;
}

export function moderator({ member }: FastifyRequest): AdminMember {
  if (!member || !isModerator(member)) throw new HttpError(403, 'forbidden', 'Only Moderators can do this.');
  return member;
}
