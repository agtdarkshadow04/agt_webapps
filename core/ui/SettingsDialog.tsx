import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AUTO_TIME_ZONE, FONT_SCALES, TIME_ZONES } from '../lib/displaySettings';
import type { DisplaySettings, FontScale, SettingsStore } from '../lib/displaySettings';
import { LOCALES } from '../lib/translations';
import type { CoreTranslations, Locale } from '../lib/translations';
import { Dialog } from './Dialog';
import { SettingsIcon } from './Icons';

interface SettingsDialogProps<Settings extends DisplaySettings> {
  t: CoreTranslations;
  productName: string;
  store: SettingsStore<Settings>;
  settings: Settings;
  onChange: (settings: Settings) => void;
  onClose: () => void;
}

/** The Settings dialog of every AGT app: text size, language and time zone, with export, import and reset. */
export function SettingsDialog<Settings extends DisplaySettings>({ t, productName, store, settings, onChange, onClose }: SettingsDialogProps<Settings>) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean }>({ text: '', error: false });

  const update = (change: Partial<DisplaySettings>) => {
    onChange({ ...settings, ...change });
    setMessage({ text: '', error: false });
  };

  const exportSettings = () => {
    let url: string | null = null;
    try {
      url = URL.createObjectURL(new Blob([JSON.stringify(settings, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `${productName} Settings - ${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setMessage({ text: t.settingsExported, error: false });
    } catch (error: unknown) {
      console.error('Unable to export the display settings', error);
      setMessage({ text: t.settingsExportError, error: true });
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
  };

  const importSettings = async (file: File) => {
    try {
      onChange(store.parse(await file.text(), settings.locale));
      setMessage({ text: t.settingsImported, error: false });
    } catch (error: unknown) {
      setMessage({ text: error instanceof Error ? error.message : t.settingsImportError, error: true });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const field = (label: string, help: string, control: ReactNode) => (
    <label className="settings-field">
      <span>{label}</span>
      {control}
      <small>{help}</small>
    </label>
  );

  return (
    <Dialog t={t} id="settings-dialog" title={t.settings} eyebrow={t.displayPreferences} icon={<SettingsIcon />} onClose={onClose} footer={(
      <>
        <div className={message.error ? 'settings-message error-note' : 'settings-message success-note'}
          role={message.error ? 'alert' : 'status'} aria-live="polite">{message.text}</div>
        {/* Opened by the Import button below; it has a name for assistive technology but no tab stop of its own. */}
        <input ref={fileInputRef} className="sr-only" type="file" tabIndex={-1} aria-label={t.import} accept="application/json,.json"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void importSettings(file);
          }} />
        <button className="button button-secondary" type="button" onClick={() => {
          onChange(store.defaults());
          setMessage({ text: t.settingsReset, error: false });
        }}>{t.reset}</button>
        <button className="button button-secondary" type="button" onClick={() => fileInputRef.current?.click()}>{t.import}</button>
        <button className="button button-primary" type="button" onClick={exportSettings}>{t.export}</button>
      </>
    )}>
      <div className="settings-grid">
        {field(t.fontScale, t.fontScaleHelp, (
          <select value={settings.fontScale} onChange={(event) => update({ fontScale: event.target.value as FontScale })}>
            {FONT_SCALES.map((scale) => <option key={scale} value={scale}>{scale === '1x' ? `1x (${t.defaultLabel})` : scale}</option>)}
          </select>
        ))}
        {field(t.locale, t.localeHelp, (
          <select className="locale-select" value={settings.locale} onChange={(event) => update({ locale: event.target.value as Locale })}>
            {LOCALES.map((locale) => <option key={locale.value} value={locale.value}>{locale.flag} {locale.label}</option>)}
          </select>
        ))}
        {field(t.localTimezone, t.timeZoneHelp, (
          <select value={settings.timeZone} onChange={(event) => update({ timeZone: event.target.value })}>
            {TIME_ZONES.map((zone) => <option key={zone} value={zone}>{zone === AUTO_TIME_ZONE ? t.autoTimeZone : zone}</option>)}
          </select>
        ))}
      </div>
    </Dialog>
  );
}
