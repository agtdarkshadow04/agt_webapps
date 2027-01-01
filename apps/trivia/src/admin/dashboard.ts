import type { AdminDefinition } from '@agt/core/ui/admin/context';
import { agtAccountsAdmin, agtSignInSettingNotes } from '@agt/agt-sign-in/ui/agtSignInAdmin';
import { MEMBER_ROLES } from '../lib/api';
import { settingsStore } from '../lib/settings';
import type { AppSettings } from '../lib/settings';
import { getTranslations } from '../translations';
import type { Translations } from '../translations';
import { GamePanel } from './GamePanel';
import { ImportPanel } from './ImportPanel';
import { getAdminTranslations } from './i18n';
import type { AdminTranslations } from './i18n';

/** What the core's Admin dashboard has to know about the app. A tab of the app's own goes in `tabs`. */
export const DASHBOARD: AdminDefinition<AdminTranslations, Translations, AppSettings> = {
  slug: 'agt-trivia',
  productName: (pt) => pt.productName,
  setupPasswordVariable: 'AGT_TRIVIA_SETUP_PASSWORD',
  settingsStore,
  strings: getAdminTranslations,
  publicStrings: getTranslations,
  tabs: [
    { id: 'game', label: (t) => t.tabGame, Panel: GamePanel },
    { id: 'import', label: (t) => t.tabImport, Panel: ImportPanel },
  ],
  images: { useLabel: ({ targetType }, pt) => (targetType === 'category' ? pt.categoryCover : pt.question) },
  members: {
    roles: MEMBER_ROLES,
    roleName: (role, pt) => pt[`role.${role}`],
    securityLevels: false,
    texts: (t) => ({ intro: t.membersIntro, displayNameHelp: t.memberDisplayNameHelp, confirmDelete: t.confirmDeleteMember }),
    otherAccounts: agtAccountsAdmin,
  },
  backupCounts: [
    { key: 'members', label: (t) => t.tabMembers },
    { key: 'categories', label: (t) => t.categories },
    { key: 'questions', label: (t) => t.questions },
    { key: 'results', label: (t) => t.quizResults },
  ],
  logSources: [],
  settingNotes: agtSignInSettingNotes,
};
