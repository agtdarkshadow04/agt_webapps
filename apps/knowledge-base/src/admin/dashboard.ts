import type { AdminDefinition } from '@agt/core/ui/admin/context';
import { agtAccountsAdmin, agtSignInSettingNotes } from '@agt/agt-sign-in/ui/agtSignInAdmin';
import { MEMBER_ROLES } from '../lib/api';
import { settingsStore } from '../lib/settings';
import type { AppSettings } from '../lib/settings';
import { getTranslations } from '../translations';
import type { Translations } from '../translations';
import { DataPanel } from './DataPanel';
import { getAdminTranslations } from './i18n';
import type { AdminTranslations } from './i18n';

/** What the core's Admin dashboard has to know about the app. A tab of the app's own goes in `tabs`. */
export const DASHBOARD: AdminDefinition<AdminTranslations, Translations, AppSettings> = {
  slug: 'agt-knowledge-base',
  productName: (pt) => pt.productName,
  setupPasswordVariable: 'AGT_KNOWLEDGE_BASE_SETUP_PASSWORD',
  settingsStore,
  strings: getAdminTranslations,
  publicStrings: getTranslations,
  tabs: [{ id: 'data', label: (t) => t.tabData, Panel: DataPanel }],
  images: { useLabel: (use, pt) => (use.status === 'earlier' ? pt.earlierVersion : pt.article) },
  members: {
    roles: MEMBER_ROLES,
    roleName: (role, pt) => pt[`role.${role}`],
    securityLevels: true,
    texts: (t) => ({
      intro: t.membersIntro, displayNameHelp: t.memberDisplayNameHelp, securityLevelHelp: t.memberSecurityLevelHelp, confirmDelete: t.confirmDeleteMember,
    }),
    otherAccounts: agtAccountsAdmin,
  },
  backupCounts: [
    { key: 'members', label: (t) => t.tabMembers },
    { key: 'articles', label: (t) => t.backupArticles },
    { key: 'tags', label: (t) => t.backupTags },
  ],
  logSources: [],
  settingNotes: agtSignInSettingNotes,
};
