/** What the API document (`/api/openapi.json`) says about the app. The core builds it from the routes' entries. */
import type { ApiDescription } from '@agt/core/server/openapi';

export const API_DESCRIPTION: ApiDescription = {
  title: 'AGT Knowledge Base API',
  description: 'REST API of the self-hosted AGT Knowledge Base. Admin routes need the session cookie set by /api/admin/login, '
    + 'member routes the member session cookie set by /api/member/login or /api/member/iam/login.',
  tags: [
    { name: 'public', description: 'What the public pages need before anyone signs in.' },
    { name: 'articles', description: 'Reading articles, writing them (Editors), and pinning, protecting, verifying, restoring and deleting them (Moderators).' },
    { name: 'tags', description: 'The tags of the articles. Moderators change them.' },
    { name: 'feedback', description: 'What members answer to "Was this helpful?", and how many.' },
    { name: 'drafts', description: 'What an Editor is writing and has not saved yet. Nobody else sees it.' },
    { name: 'images', description: 'Uploaded images: the Admin\'s Images tab and members\' own images.' },
    { name: 'auth', description: 'First-run setup, admin sign-in, and members\' sign-in, session and password.' },
    { name: 'members', description: 'The Admin\'s Members tab: member accounts and AGT sign-in\'s status.' },
    { name: 'admin', description: 'Admin account and dashboard settings.' },
    { name: 'backup', description: 'Backup and restore.' },
    { name: 'logs', description: 'Server log and audit log. Audit entries can be read and exported, never changed.' },
  ],
};
