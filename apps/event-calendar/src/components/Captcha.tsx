/**
 * ALTCHA's widget, loaded only where it is needed. This build has no inline styles and no worker from a `blob:` address,
 * so it works under the app's CSP; the worker that solves the captcha is a file of the app's own.
 */
import 'altcha/external';
import 'altcha/altcha.css';
import 'altcha/types/react';
import 'altcha/i18n/en';
import 'altcha/i18n/fr-fr';
import 'altcha/i18n/de';
import 'altcha/i18n/es-es';
import 'altcha/i18n/pt-br';
import 'altcha/i18n/it';
import 'altcha/i18n/th';
import 'altcha/i18n/zh-cn';
import 'altcha/i18n/hi';
import 'altcha/i18n/ja';
import ShaWorker from 'altcha/workers/sha?worker';
import type { Locale } from '@agt/core/lib/translations';
import { CAPTCHA_URL } from '../lib/submissionApi';

globalThis.$altcha.algorithms.set('SHA-256', () => new ShaWorker());

const LANGUAGES: Record<Locale, string> = {
  en: 'en', fr: 'fr-fr', de: 'de', es: 'es-es', pt: 'pt-br', it: 'it', th: 'th', zh: 'zh-cn', hi: 'hi', ja: 'ja',
};

/** Its solution is the field `altcha` of the form around it. A captcha works once: a new `key` brings the next one. */
export default function Captcha({ locale, onSolved }: { locale: Locale; onSolved: () => void }) {
  // Its types for React leave its events out.
  return <altcha-widget className="captcha" challenge={CAPTCHA_URL} name="altcha" language={LANGUAGES[locale]} auto="onfocus" {...{ onverified: onSolved }} />;
}
