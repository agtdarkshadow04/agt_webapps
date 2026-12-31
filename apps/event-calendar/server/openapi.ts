/** What the API document (`/api/openapi.json`) says about the app. The core builds it from the routes' entries. */
import type { ApiDescription } from '@agt/core/server/openapi';

export const API_DESCRIPTION: ApiDescription = {
  title: 'AGT Event Calendar API',
  description: 'REST API of the self-hosted AGT Event Calendar. Admin routes need the session cookie set by /api/admin/login, '
    + 'member routes the member session cookie set by /api/member/login or /api/member/iam/login.',
  tags: [
    { name: 'public', description: 'Anonymous reads.' },
    { name: 'events', description: 'The published events, national holidays and change log, and the Admin\'s tabs for the last two.' },
    { name: 'submissions', description: 'Submitting events, members\' own ones, the review by Moderators, and the Admin\'s Events tab.' },
    { name: 'images', description: 'Uploaded images: the Admin\'s Images tab and members\' own images.' },
    { name: 'auth', description: 'First-run setup, admin sign-in, and members\' sign-in, session and password.' },
    { name: 'members', description: 'The Admin\'s Members tab: member accounts and AGT sign-in\'s status.' },
    { name: 'admin', description: 'Admin account and dashboard settings.' },
    { name: 'backup', description: 'Backup and restore.' },
    { name: 'logs', description: 'Server log and audit log. Audit entries can be read and exported, never changed.' },
  ],
};
