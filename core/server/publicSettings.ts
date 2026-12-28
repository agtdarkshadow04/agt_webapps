/** The settings the public pages need (CFG-10): the core's, then what the app adds. */
import { Type } from '@sinclair/typebox';
import type { TProperties } from '@sinclair/typebox';
import type { CorePublicSettings, ImagePublicSettings, MemberPublicSettings } from '../lib/publicSettings';
import type { CoreContext } from './context';
import { route } from './route';
import type { RouteDefinition } from './route';
import type { AppSettings } from './settings';

/** What an app adds, under names the core does not use. */
export interface PublicSettingsDefinition<Context extends CoreContext = CoreContext> {
  schema: TProperties;
  values: (context: Context) => Record<string, unknown>;
}

interface PublicSettingsApp<Context extends CoreContext> {
  settings: AppSettings;
  members?: unknown;
  images?: unknown;
  publicSettings?: PublicSettingsDefinition<Context>;
}

const SiteSchema = {
  siteTitle: Type.String(),
  supportUrl: Type.String(),
  publicUrl: Type.Union([Type.String(), Type.Null()], { description: 'The address visitors use (`site.publicUrl`, config file only), or null when unset (CFG-10).' }),
};
const MembersSchema = {
  rememberMe: Type.Object({
    enabled: Type.Boolean({ description: 'Whether the sign-in page offers Keep me signed in on this device (MEM-11).' }),
    days: Type.Integer({ description: '`session.rememberMeDays`.' }),
  }),
};
const ImagesSchema = {
  uploads: Type.Object({
    membersManage: Type.Boolean({ description: 'Whether members manage their own images (`uploads.membersManage`, UPL-5).' }),
    maxImageBytes: Type.Integer({ description: 'The largest image a member may upload (`uploads.maxImageBytes`).' }),
  }),
};

export function publicSettingsRoute<Context extends CoreContext>(app: PublicSettingsApp<Context>, context: Context): RouteDefinition {
  const schema: TProperties = { ...SiteSchema, ...(app.members ? MembersSchema : {}), ...(app.images ? ImagesSchema : {}) };
  const taken = Object.keys(app.publicSettings?.schema ?? {}).find((name) => name in schema);
  if (taken) throw new Error(`The app's public setting ${taken} is one of the core's.`);
  return route({
    method: 'GET', url: '/api/settings/public', auth: 'none', writesData: false,
    operationId: 'getPublicSettings', tag: 'public', summary: 'Returns the settings the public pages need.',
    schema: { response: { 200: Type.Object({ ...schema, ...app.publicSettings?.schema }) } },
    handler: async () => {
      const values = new Map<string, unknown>(app.settings.settingStates(context).map((state) => [state.key, state.value]));
      const value = <T>(key: string) => values.get(key) as T;
      const site: CorePublicSettings = {
        siteTitle: value('site.title'), supportUrl: value('site.supportUrl'), publicUrl: context.config.publicUrl,
      };
      const members: MemberPublicSettings | null = app.members
        ? { rememberMe: { enabled: value('session.rememberMe'), days: value('session.rememberMeDays') } } : null;
      const images: ImagePublicSettings | null = app.images
        ? { uploads: { membersManage: value('uploads.membersManage'), maxImageBytes: value('uploads.maxImageBytes') } } : null;
      return { ...site, ...members, ...images, ...app.publicSettings?.values(context) };
    },
  });
}
