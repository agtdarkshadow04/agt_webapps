/** What the API document (`/api/openapi.json`) says about the app. The core builds it from the routes' entries. */
import type { ApiDescription } from '@agt/core/server/openapi';

export const API_DESCRIPTION: ApiDescription = {
  title: 'HTF Operations Log API',
  description: 'REST API of the self-hosted HTF Operations Log. Admin routes need the session cookie set by /api/admin/login, '
    + 'member routes the member session cookie set by /api/member/login or /api/member/iam/login.',
  tags: [
    { name: 'public', description: 'Anonymous reads.' },
    { name: 'operations-logs', description: 'The published operations logs, and their CSV for the AGT History App.' },
    { name: 'writing', description: 'Logs in every status: writing, review, history, and proposed changes of published logs. The Admin\'s Operations logs tab reviews too.' },
    { name: 'drafts', description: 'What a member has changed in a log and not saved yet. Nobody else sees it.' },
    { name: 'discord', description: 'The Admin\'s Discord tab: whether announcements work, and a test message.' },
    { name: 'images', description: 'Uploaded images: the Admin\'s Images tab and members\' own images.' },
    { name: 'auth', description: 'First-run setup, admin sign-in, and members\' sign-in, session and password.' },
    { name: 'members', description: 'The Admin\'s Members tab: member accounts and AGT sign-in\'s status.' },
    { name: 'admin', description: 'Admin account and dashboard settings.' },
    { name: 'backup', description: 'Backup and restore.' },
    { name: 'logs', description: 'Server log and audit log. Audit entries can be read and exported, never changed.' },
  ],
};
