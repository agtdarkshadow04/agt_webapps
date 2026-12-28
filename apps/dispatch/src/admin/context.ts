import { useAdmin as useCoreAdmin } from '@agt/core/ui/admin/context';
import type { AdminContextValue } from '@agt/core/ui/admin/context';
import type { Translations } from '../translations';
import type { AdminTranslations } from './i18n';

export { errorMessage, fieldMessage } from '@agt/core/ui/admin/context';

/** The dashboard's language, time zone and strings, Dispatch's own among them. */
export const useAdmin = (): AdminContextValue<AdminTranslations, Translations> => useCoreAdmin<AdminTranslations, Translations>();
