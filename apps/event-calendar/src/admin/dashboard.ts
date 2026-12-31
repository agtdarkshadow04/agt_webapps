import type { AdminDefinition } from '@agt/core/ui/admin/context';
import { agtAccountsAdmin, agtSignInSettingNotes } from '@agt/agt-sign-in/ui/agtSignInAdmin';
import { MEMBER_ROLES } from '../lib/api';
import { settingsStore } from '../lib/settings';
import type { AppSettings } from '../lib/settings';
import { getTranslations } from '../translations';
import type { Translations } from '../translations';
import { EventsPanel } from './EventsPanel';
import { ChangeLogPanel, HolidaysPanel } from './ListPanels';
import { getAdminTranslations } from './i18n';
import type { AdminTranslations } from './i18n';

/** What the core's Admin dashboard has to know about the app. */
export const DASHBOARD: AdminDefinition<AdminTranslations, Translations, AppSettings> = {
  slug: 'agt-event-calendar',
  productName: (pt) => pt.productName,
  setupPasswordVariable: 'AGT_EVENT_CALENDAR_SETUP_PASSWORD',
  settingsStore,
  strings: getAdminTranslations,
  publicStrings: getTranslations,
  tabs: [
    { id: 'events', label: (t) => t.tabEvents, Panel: EventsPanel },
    { id: 'holidays', label: (t) => t.tabHolidays, Panel: HolidaysPanel },
    { id: 'changeLog', label: (t) => t.tabChangeLog, Panel: ChangeLogPanel },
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
    { key: 'events', label: (t) => t.tabEvents },
    { key: 'holidays', label: (t) => t.tabHolidays },
    { key: 'changelog', label: (t) => t.tabChangeLog },
  ],
  logSources: [],
  settingNotes: agtSignInSettingNotes,
};
