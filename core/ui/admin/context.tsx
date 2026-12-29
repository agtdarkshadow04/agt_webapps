import { createContext, useContext } from 'react';
import type { ComponentType } from 'react';
import type { CoreAdminTranslations } from '../../lib/adminTranslations';
import type { DisplaySettings, SettingsStore } from '../../lib/displaySettings';
import { errorText, fieldErrorText } from '../../lib/errors';
import type { FieldError } from '../../lib/errors';
import type { ImageUse } from '../../lib/imageApi';
import type { AdminMember, MemberRole } from '../../lib/members';
import type { CoreTranslations, Locale } from '../../lib/translations';
import type { Brand } from '../SiteHeader';

/** One of an app's own tabs. */
export interface AdminTab<T extends CoreAdminTranslations> {
  /** Unlike the standard ones: `images`, `members`, `settings`, `serverLog`, `auditLog`, `backup`, `account`. */
  id: string;
  label: (t: T) => string;
  Panel: ComponentType;
}

/** What the Members tab needs from an app that has members (MEM-7). */
export interface MembersAdmin<T extends CoreAdminTranslations, P extends CoreTranslations> {
  /** Least powerful first (MEM-1). */
  roles: readonly MemberRole[];
  roleName: (role: MemberRole, pt: P) => string;
  /** Members have an AGT security level (MEM-2). */
  securityLevels: boolean;
  texts: (t: T) => {
    /** What members may do, by role. */
    intro: string;
    /** Where a display name shows. */
    displayNameHelp: string;
    /** What a level opens. */
    securityLevelHelp?: string;
    /** The question before a member is deleted, with `{{name}}`: what stays of them. */
    confirmDelete: string;
  };
  /** Members whose account the Admin did not create, by `authSource`. */
  otherAccounts?: Record<string, {
    label: (t: T) => string;
    /** Why the Admin cannot change them. */
    managedNote: (t: T) => string;
    /** A line of its own below the member. */
    details?: (member: AdminMember, t: T) => string;
  }>;
}

/** What the Images tab needs from an app with images (UPL-4). */
export interface ImagesAdmin<P extends CoreTranslations> {
  /** What a use is or its state, as My images shows it too. */
  useLabel: (use: ImageUse, pt: P) => string;
}

/** What an app tells the dashboard about itself; the rest is the same in every app. */
export interface AdminDefinition<T extends CoreAdminTranslations = CoreAdminTranslations, P extends CoreTranslations = CoreTranslations,
  S extends DisplaySettings = DisplaySettings> {
  /** The app's package name, such as `agt-example`: its variables and downloaded files are named after it. */
  slug: string;
  productName: (pt: P) => string;
  /** The header's name and logo, as on the public pages. */
  brand?: Brand;
  /** The environment variable of the setup password (AUTH-5). */
  setupPasswordVariable: string;
  /** The display settings, which the public pages share. */
  settingsStore: SettingsStore<S>;
  /** The dashboard's strings: the core's with the app's own. */
  strings: (locale: Locale) => T;
  /** The public pages' strings: names, field labels and error texts. */
  publicStrings: (locale: Locale) => P;
  /** The app's tabs in their order; the standard ones follow, Images and Members first in an app that has them. */
  tabs: AdminTab<T>[];
  images?: ImagesAdmin<P>;
  members?: MembersAdmin<T, P>;
  /** What a backup counts, by its key in the manifest's `counts`. */
  backupCounts: { key: string; label: (t: T) => string }[];
  /** Where the app's own server log entries come from, beside the core's sources (LOG-7). */
  logSources: string[];
  /** Notes below a setting, by its key, such as what it still needs. `revision` changes after each save. */
  settingNotes?: Record<string, ComponentType<{ revision: number }>>;
}

export interface AdminContextValue<T extends CoreAdminTranslations = CoreAdminTranslations, P extends CoreTranslations = CoreTranslations> {
  /** The dashboard's strings. */
  t: T;
  /** The public pages' strings: names, field labels and error texts. */
  pt: P;
  locale: Locale;
  timeZone: string;
  timeZoneOffset: number;
  definition: AdminDefinition;
}

export const AdminContext = createContext<AdminContextValue | null>(null);

/** The dashboard's language, time zone and strings. An app wraps it to get the types of its own strings. */
export function useAdmin<T extends CoreAdminTranslations = CoreAdminTranslations, P extends CoreTranslations = CoreTranslations>(): AdminContextValue<T, P> {
  const value = useContext(AdminContext);
  if (!value) throw new Error('AdminContext is missing');
  return value as AdminContextValue<T, P>;
}

type Strings = Pick<AdminContextValue, 't' | 'pt'>;

/** An error in the dashboard's language (I18N-6): the dashboard's own codes from `t`, every other one from `pt`. */
export const errorMessage = (error: unknown, { t, pt }: Strings): string => errorText(error, { ...pt, ...t });

/** A field error in the dashboard's language, with the translated field label. */
export const fieldMessage = (error: FieldError, label: string, { t, pt }: Strings): string => fieldErrorText(error, label, { ...pt, ...t });
