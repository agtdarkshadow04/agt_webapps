import type { AdminDefinition } from '@agt/core/ui/admin/context';
import { agtAccountsAdmin, agtSignInSettingNotes } from '@agt/agt-sign-in/ui/agtSignInAdmin';
import { discordTab } from '@agt/discord/ui/discordTab';
import { MEMBER_ROLES } from '../lib/api';
import { imageUseLabel } from '../lib/imageUses';
import { settingsStore } from '../lib/settings';
import type { AppSettings } from '../lib/settings';
import { getTranslations } from '../translations';
import type { Translations } from '../translations';
import { ArticlesPanel } from './ArticlesPanel';
import { CivilizationsPanel } from './CivilizationsPanel';
import { getAdminTranslations } from './i18n';
import type { AdminTranslations } from './i18n';

/** Dispatch's Admin dashboard: its own tabs and what the core's need to know about it. */
export const DASHBOARD: AdminDefinition<AdminTranslations, Translations, AppSettings> = {
  slug: 'agt-dispatch',
  productName: (pt) => pt.productName,
  setupPasswordVariable: 'AGT_DISPATCH_SETUP_PASSWORD',
  settingsStore,
  strings: getAdminTranslations,
  publicStrings: getTranslations,
  tabs: [
    { id: 'articles', label: (t) => t.tabArticles, Panel: ArticlesPanel },
    { id: 'civilizations', label: (t) => t.tabCivilizations, Panel: CivilizationsPanel },
    discordTab((t) => ({
      webhooks: {
        announce: { label: t.discordAnnounce, intro: t.discordAnnounceIntro },
        staff: { label: t.discordStaff, intro: t.discordStaffIntro },
      },
      events: {
        published: t.discordEventPublished, submitted: t.discordEventSubmitted, revision: t.discordEventRevision, deletion_request: t.discordEventDeletionRequest,
      },
      subject: t.discordArticle,
    })),
  ],
  images: { useLabel: (use, pt) => imageUseLabel(use, pt) },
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
  ],
  logSources: ['articles', 'discord', 'fetch'],
  settingNotes: agtSignInSettingNotes,
};
