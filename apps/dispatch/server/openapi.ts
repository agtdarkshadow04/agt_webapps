/** What the API document (`/api/openapi.json`, API-10) says about Dispatch. The core builds it from the route schemas. */
import type { ApiDescription } from '@agt/core/server/openapi';
import { ErrorBodySchema } from './schemas';

/** The `default` response every operation declares: the shared error body. */
export const errorResponses = { default: ErrorBodySchema };

export const API_DESCRIPTION: ApiDescription = {
  title: 'AGT Dispatch API',
  description: 'REST API of the self-hosted AGT Dispatch. Admin routes need the session cookie set by /api/admin/login, '
    + 'member routes the member session cookie set by /api/member/login or /api/member/iam/login.',
  tags: [
    { name: 'public', description: 'Anonymous reads.' },
    { name: 'articles', description: 'Reading articles, each at or below the reader\'s security level, and categories.' },
    { name: 'writing', description: 'Writing and review: drafts, the review queue, approval, proposed edits, deletion (members and the Admin).' },
    { name: 'images', description: 'Uploaded images: the Admin\'s Images tab and members\' own images (spec §7.4).' },
    { name: 'auth', description: 'First-run setup, admin sign-in, and members\' sign-in, session and password.' },
    { name: 'discord', description: 'Discord announcements and staff messages: the Admin\'s Discord tab (spec §10.9).' },
    { name: 'civilizations', description: 'The civilization list: the Admin\'s Civilizations tab and the directory sync (spec §10.10).' },
    { name: 'members', description: 'The Admin\'s Members tab: member accounts and AGT sign-in\'s status.' },
    { name: 'admin', description: 'Admin account and dashboard settings.' },
    { name: 'backup', description: 'Backup and restore.' },
    { name: 'logs', description: 'Server log and audit log. Audit entries can be read and exported, never changed.' },
  ],
};
