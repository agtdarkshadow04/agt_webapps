/** What every app's public pages get from `GET /api/settings/public` (CFG-10), next to what the app adds. */
import { MAX_IMAGE_BYTES } from './uploads';

export interface CorePublicSettings {
  siteTitle: string;
  supportUrl: string;
  /** The address visitors use (`site.publicUrl`, config file only), or null when unset. */
  publicUrl: string | null;
}

/** Of an app with members (MEM-11): whether they may stay signed in on a device, and for how many days. */
export interface MemberPublicSettings { rememberMe: { enabled: boolean; days: number } }

/** Of an app with images (UPL-5): whether members manage their own, and the largest one they may upload. */
export interface ImagePublicSettings { uploads: { membersManage: boolean; maxImageBytes: number } }

/** Used until the server has answered, and if it does not: the defaults of the settings. */
export const defaultPublicSettings = (siteTitle: string): CorePublicSettings & MemberPublicSettings & ImagePublicSettings => ({
  siteTitle,
  supportUrl: 'https://www.nms-agt.com/support',
  publicUrl: null,
  rememberMe: { enabled: false, days: 30 },
  uploads: { membersManage: true, maxImageBytes: MAX_IMAGE_BYTES },
});
