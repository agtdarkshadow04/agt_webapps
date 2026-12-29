import type { AdminDefinition } from '@agt/core/ui/admin/context';
import { agtAccountsAdmin, agtSignInSettingNotes } from '@agt/agt-sign-in/ui/agtSignInAdmin';
import { discordTab } from '@agt/discord/ui/discordTab';
import { BRAND } from '../brand';
import { MEMBER_ROLES } from '../lib/api';
import { settingsStore } from '../lib/settings';
import type { AppSettings } from '../lib/settings';
import { getTranslations } from '../translations';
import type { Translations } from '../translations';
import { getAdminTranslations } from './i18n';
import type { AdminTranslations } from './i18n';
import { LogsPanel } from './LogsPanel';

/** What the core's Admin dashboard has to know about the app. A tab of the app's own goes in `tabs`. */
export const DASHBOARD: AdminDefinition<AdminTranslations, Translations, AppSettings> = {
  slug: 'agt-htf-operations-log',
  productName: (pt) => pt.productName,
  brand: BRAND,
  setupPasswordVariable: 'AGT_HTF_OPERATIONS_LOG_SETUP_PASSWORD',
  settingsStore,
  strings: getAdminTranslations,
  publicStrings: getTranslations,
  tabs: [
    { id: 'logs', label: (t) => t.tabLogs, Panel: LogsPanel },
    discordTab((t) => ({
      webhooks: { announce: { label: t.discordAnnounce, intro: t.discordAnnounceIntro } },
      events: { published: t.discordEventPublished },
      subject: t.discordLog,
    })),
  ],
  images: { useLabel: (_use, pt) => pt.imageUse },
  members: {
    roles: MEMBER_ROLES,
    roleName: (role, pt) => pt[`role.${role}`],
    securityLevels: false,
    texts: (t) => ({ intro: t.membersIntro, displayNameHelp: t.memberDisplayNameHelp, confirmDelete: t.confirmDeleteMember }),
    otherAccounts: agtAccountsAdmin,
  },
  backupCounts: [
    { key: 'members', label: (t) => t.tabMembers },
    { key: 'logs', label: (t) => t.tabLogs },
  ],
  logSources: ['discord'],
  settingNotes: agtSignInSettingNotes,
};
