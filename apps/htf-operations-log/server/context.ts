import type { CoreContext } from '@agt/core/server/context';
import { defineSettings } from '@agt/core/server/settings';
import { EDITABLE_SETTINGS } from './config';
import type { ResolvedConfig } from './config';

/** The core's state of a running app, and what the app adds. */
export interface AppContext extends CoreContext {
  config: ResolvedConfig;
  /** `AGT_HTF_OPERATIONS_LOG_IAM_API_KEY`, for AGT sign-in, or null. Never logged, stored or returned. */
  iamApiKey: string | null;
}

/** Reads a setting: `config.yaml` first, then the dashboard, then the default. */
export const SETTINGS = defineSettings(EDITABLE_SETTINGS);
