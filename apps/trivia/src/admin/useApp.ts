import { useAdmin } from '@agt/core/ui/admin/context';
import type { Translations } from '../translations';
import type { AdminTranslations } from './i18n';

/** The dashboard's language and strings, with the app's own. */
export const useApp = () => useAdmin<AdminTranslations, Translations>();
