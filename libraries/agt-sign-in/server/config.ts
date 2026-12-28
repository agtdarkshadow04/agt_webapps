/** AGT sign-in's part of an app's `config.yaml` and dashboard settings (IAM-1, IAM-2, CFG-3). */
import { Type } from '@sinclair/typebox';
import { ConfigError, envName, isLoopbackHost, section } from '@agt/core/server/config';
import type { CoreConfig } from '@agt/core/server/config';
import type { CoreContext } from '@agt/core/server/context';
import type { MemberRole } from '@agt/core/lib/members';

/** The `iam` section of `config.yaml`, for the app's roles. */
export function iamSection(roles: readonly MemberRole[]) {
  // The roles are known only when the app is built, so TypeBox cannot infer their type.
  const role = Type.Unsafe<MemberRole>(Type.Union(roles.map((name) => Type.Literal(name))));
  return section({
    enabled: Type.Optional(Type.Boolean()),
    baseUrl: Type.Optional(Type.String({ minLength: 1, maxLength: 2000 })),
    appId: Type.Optional(Type.String({ minLength: 1, maxLength: 200 })),
    timeoutSeconds: Type.Optional(Type.Integer({ minimum: 1, maximum: 60 })),
    defaultRole: Type.Optional(role),
    roleMap: Type.Optional(Type.Record(Type.String({ minLength: 1, maxLength: 200 }), role)),
  });
}

/** The app's variable with the API key of its App ID (IAM-1, SEC-8). */
export const apiKeyVariable = (app: string): string => envName(app, 'IAM_API_KEY');

/** The switch in the dashboard's Settings tab. `app` is the app's package name. */
export const iamSettings = (app: string) => ({
  'iam.enabled': {
    schema: Type.Boolean(), default: false,
    description: `AGT sign-in: members sign in with their AGT account through AGT IAM. Needs iam.baseUrl, iam.appId and ${apiKeyVariable(app)}.`,
  },
});

/** The resolved `iam` section; `iam.enabled` is a dashboard setting. */
export interface IamConfig {
  baseUrl: string | null;
  appId: string | null;
  timeoutSeconds: number;
  /** The role of a tier that `roleMap` does not name (IAM-7). */
  defaultRole: MemberRole;
  roleMap: Record<string, MemberRole>;
}

/** What AGT sign-in needs in an app's context. */
export interface AgtSignInContext extends CoreContext {
  config: CoreConfig & { iam: IamConfig };
  /** The API key of the App ID (IAM-1, SEC-8), or null. Sent only to `iam.baseUrl`; never logged, stored or returned. */
  iamApiKey: string | null;
}

/** For the app's `ownContext`. */
export const readIamApiKey = (app: string, env: NodeJS.ProcessEnv): string | null => env[apiKeyVariable(app)]?.trim() || null;

/** `iam.baseUrl` (IAM-2, CFG-3): `https://`, or `http://` to a loopback host; no credentials, query or fragment. */
function checkBaseUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ConfigError('Invalid config.yaml: iam.baseUrl is not a URL.');
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLoopbackHost(url.hostname))) {
    throw new ConfigError('Invalid config.yaml: iam.baseUrl must use https:// (http:// only for a loopback host).');
  }
  if (url.username || url.password || url.search || url.hash || value.includes('?') || value.includes('#')) {
    throw new ConfigError('Invalid config.yaml: iam.baseUrl must not contain credentials, a query or a fragment.');
  }
  return value;
}

/** The section with its defaults. `defaultRole` is the app's role for a tier the operator has not mapped. */
export const resolveIam = (file: Partial<IamConfig> | undefined, defaultRole: MemberRole): IamConfig => ({
  baseUrl: file?.baseUrl ? checkBaseUrl(file.baseUrl) : null,
  appId: file?.appId ?? null,
  timeoutSeconds: file?.timeoutSeconds ?? 10,
  defaultRole: file?.defaultRole ?? defaultRole,
  roleMap: file?.roleMap ?? {},
});
