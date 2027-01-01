/** What the API document (`/api/openapi.json`) says about the app. The core builds it from the routes' entries. */
import type { ApiDescription } from '@agt/core/server/openapi';

export const API_DESCRIPTION: ApiDescription = {
  title: 'AGT Galactic Trivia API',
  description: 'REST API of the self-hosted AGT Galactic Trivia. Admin routes need the session cookie set by /api/admin/login, '
    + 'member routes the member session cookie set by /api/member/login or /api/member/iam/login.',
  tags: [
    { name: 'public', description: 'Anonymous reads.' },
    { name: 'quiz', description: 'The categories, drawing a quiz, and checking an answer.' },
    { name: 'daily', description: 'The Daily Challenge.' },
    { name: 'ranked', description: 'Ranked mode: timed runs, the board of each season, and the Hall of Fame.' },
    { name: 'results', description: 'A member\'s own score history.' },
    { name: 'questions', description: 'Writing questions, and their review by Moderators.' },
    { name: 'reports', description: 'Reports of questions in the game, by any member, for the Moderators.' },
    { name: 'categories', description: 'Managing the categories, for Moderators.' },
    { name: 'images', description: 'Uploaded images: the Admin\'s Images tab and members\' own images.' },
    { name: 'auth', description: 'First-run setup, admin sign-in, and members\' sign-in, session and password.' },
    { name: 'members', description: 'The Admin\'s Members tab: member accounts and AGT sign-in\'s status.' },
    { name: 'admin', description: 'Admin account and dashboard settings.' },
    { name: 'backup', description: 'Backup and restore.' },
    { name: 'logs', description: 'Server log and audit log. Audit entries can be read and exported, never changed.' },
  ],
};
