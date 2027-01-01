/** The database: the game's tables, next to the core's and the libraries', and how a database from before the suite becomes one of these. */
import { AGT_SIGN_IN_SCHEMA } from '@agt/agt-sign-in/server/accounts';
import type { AppSchema } from '@agt/core/server/schema';
import type { Migration } from '@agt/core/server/sqlite';
import settings from './migrations/0001_settings.sql';
import adminSessions from './migrations/0002_admin_sessions.sql';
import categoriesQuestions from './migrations/0003_categories_questions.sql';
import members from './migrations/0004_members.sql';
import agtIamMembers from './migrations/0005_agt_iam_members.sql';
import questionAuthoring from './migrations/0006_question_authoring.sql';
import quizResults from './migrations/0007_quiz_results.sql';
import quizAttempts from './migrations/0008_quiz_attempts.sql';
import questionReports from './migrations/0009_question_reports.sql';
import memberLastSignIn from './migrations/0010_member_last_sign_in.sql';
import leaderboardOptIn from './migrations/0011_leaderboard_opt_in.sql';
import ranked from './migrations/0012_ranked.sql';
import removeLeaderboards from './migrations/0013_remove_leaderboards.sql';
import questionTypes from './migrations/0014_question_types.sql';
import reportAnswers from './migrations/0015_report_answers.sql';
import rankedAnswerLimits from './migrations/0016_ranked_answer_limits.sql';
import questionExplanations from './migrations/0017_question_explanations.sql';
import images from './migrations/0018_images.sql';
import questionImages from './migrations/0019_question_images.sql';
import featuredCategory from './migrations/0020_featured_category.sql';
import dailyChallenge from './migrations/0021_daily_challenge.sql';
import rankedSeasons from './migrations/0022_ranked_seasons.sql';
import trivia from './migrations/0023_trivia.sql';
import { moveToCore } from './repository/moveToCore';

/** The one list for everything from before the suite. Never edit it: the backups of then depend on it. */
const BEFORE_THE_CORE: Migration[] = [
  { version: 1, name: '0001_settings', sql: settings },
  { version: 2, name: '0002_admin_sessions', sql: adminSessions },
  { version: 3, name: '0003_categories_questions', sql: categoriesQuestions },
  { version: 4, name: '0004_members', sql: members },
  { version: 5, name: '0005_agt_iam_members', sql: agtIamMembers },
  { version: 6, name: '0006_question_authoring', sql: questionAuthoring },
  { version: 7, name: '0007_quiz_results', sql: quizResults },
  { version: 8, name: '0008_quiz_attempts', sql: quizAttempts },
  { version: 9, name: '0009_question_reports', sql: questionReports },
  { version: 10, name: '0010_member_last_sign_in', sql: memberLastSignIn },
  { version: 11, name: '0011_leaderboard_opt_in', sql: leaderboardOptIn },
  { version: 12, name: '0012_ranked', sql: ranked },
  { version: 13, name: '0013_remove_leaderboards', sql: removeLeaderboards },
  { version: 14, name: '0014_question_types', sql: questionTypes },
  { version: 15, name: '0015_report_answers', sql: reportAnswers },
  { version: 16, name: '0016_ranked_answer_limits', sql: rankedAnswerLimits },
  { version: 17, name: '0017_question_explanations', sql: questionExplanations },
  { version: 18, name: '0018_images', sql: images },
  { version: 19, name: '0019_question_images', sql: questionImages },
  { version: 20, name: '0020_featured_category', sql: featuredCategory },
  { version: 21, name: '0021_daily_challenge', sql: dailyChallenge },
  { version: 22, name: '0022_ranked_seasons', sql: rankedSeasons },
];

/** The app's own migrations. Never edit a released one; add a new one at the end. */
export const MIGRATIONS: Migration[] = [
  { version: 23, name: '0023_trivia', sql: trivia },
];

export const SCHEMA: AppSchema = {
  migrations: MIGRATIONS,
  tables: [
    'categories', 'questions', 'question_choices', 'question_events', 'question_reports', 'member_preferences', 'quiz_results', 'quiz_result_answers',
    'daily_attempts', 'daily_answers', 'ranked_runs', 'ranked_answers', 'ranked_seasons', 'ranked_hall_of_fame',
  ],
  libraries: [AGT_SIGN_IN_SCHEMA],
  earlier: { migrations: BEFORE_THE_CORE, versions: { core: 3, [AGT_SIGN_IN_SCHEMA.owner]: 1, app: 23 }, reshape: moveToCore(trivia) },
};
