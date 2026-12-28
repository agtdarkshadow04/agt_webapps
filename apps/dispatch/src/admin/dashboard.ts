import type { AdminDefinition } from '@agt/core/ui/admin/context';
import type { AdminMember } from '@agt/core/lib/members';
import { formatTranslation } from '@agt/core/lib/translations';
import { MEMBER_ROLES } from '../lib/api';
import type { AgtMemberFields } from '../lib/api';
import { settingsStore } from '../lib/settings';
import type { AppSettings } from '../lib/settings';
import { getTranslations } from '../translations';
import type { Translations } from '../translations';
import { ArticlesPanel } from './ArticlesPanel';
import { CivilizationsPanel } from './CivilizationsPanel';
import { DiscordPanel } from './DiscordPanel';
import { IamStatusNote } from './IamStatusNote';
import { ImagesPanel } from './ImagesPanel';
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
    { id: 'images', label: (t) => t.tabImages, Panel: ImagesPanel },
    { id: 'civilizations', label: (t) => t.tabCivilizations, Panel: CivilizationsPanel },
    { id: 'discord', label: (t) => t.tabDiscord, Panel: DiscordPanel },
  ],
  members: {
    roles: MEMBER_ROLES,
    roleName: (role, pt) => pt[`role.${role}`],
    securityLevels: true,
    texts: (t) => ({
      intro: t.membersIntro, displayNameHelp: t.memberDisplayNameHelp, securityLevelHelp: t.memberSecurityLevelHelp, confirmDelete: t.confirmDeleteMember,
    }),
    otherAccounts: {
      agt_iam: {
        label: (t) => t.memberAgt,
        managedNote: (t) => t.memberManagedByIam,
        details: (member, t) => {
          const { agtTravellerId, iamPermission } = member as AdminMember & AgtMemberFields;
          return formatTranslation(t.memberAgtDetails, { id: agtTravellerId ?? '', tier: iamPermission ?? '' });
        },
      },
    },
  },
  backupCounts: [
    { key: 'members', label: (t) => t.tabMembers },
    { key: 'articles', label: (t) => t.backupArticles },
  ],
  logSources: ['articles', 'discord', 'fetch', 'uploads'],
  settingNotes: { 'iam.enabled': IamStatusNote },
};
