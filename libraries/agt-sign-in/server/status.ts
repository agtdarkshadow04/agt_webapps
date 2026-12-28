/** Whether AGT sign-in is on and configured (IAM-1). */
import { Type } from '@sinclair/typebox';
import { defineSettings } from '@agt/core/server/settings';
import type { IamStatus, PublicAgtSignIn } from '../lib/agtSignIn';
import { apiKeyVariable, iamSettings } from './config';
import type { AgtSignInContext } from './config';

export const IamStatusSchema = Type.Object({
  enabled: Type.Boolean({ description: 'The effective `iam.enabled` setting.' }),
  available: Type.Boolean({ description: 'Enabled and configured: members can sign in with their AGT account.' }),
  missing: Type.Array(Type.Union([Type.Literal('baseUrl'), Type.Literal('appId'), Type.Literal('apiKey')])),
}, { description: 'AGT sign-in\'s status (IAM-1).' });

export function iamStatus(context: AgtSignInContext): IamStatus {
  const { app, iam } = context.config;
  const missing: IamStatus['missing'] = [];
  if (!iam.baseUrl) missing.push('baseUrl');
  if (!iam.appId) missing.push('appId');
  if (!context.iamApiKey) missing.push('apiKey');
  const enabled = defineSettings(iamSettings(app)).setting(context, 'iam.enabled');
  return { enabled, available: enabled && missing.length === 0, missing };
}

/** Where the operator sets a missing item (IAM-1). */
export const iamMissingName = (app: string, missing: IamStatus['missing'][number]): string =>
  missing === 'apiKey' ? apiKeyVariable(app) : `iam.${missing}`;

/** For the app's public settings, as `iam`. */
export const PublicAgtSignInSchema = Type.Object({
  signIn: Type.Boolean({ description: 'True while AGT sign-in is on and configured (IAM-1).' }),
  url: Type.Optional(Type.String({ description: 'AGT IAM\'s address (`iam.baseUrl`), only while `signIn` is true (IAM-10).' })),
});

export function publicAgtSignIn(context: AgtSignInContext): PublicAgtSignIn {
  const { baseUrl } = context.config.iam;
  return baseUrl && iamStatus(context).available ? { signIn: true, url: baseUrl } : { signIn: false };
}
