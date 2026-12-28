/** The dashboard's Discord tab (DSC-5). */
import { useCallback, useEffect, useState } from 'react';
import type { CoreAdminTranslations } from '@agt/core/lib/adminTranslations';
import { formatTranslation } from '@agt/core/lib/translations';
import { errorMessage, useAdmin } from '@agt/core/ui/admin/context';
import type { AdminTab } from '@agt/core/ui/admin/context';
import { LogTime, TimesShownIn } from '@agt/core/ui/admin/LogShared';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import type { DiscordAdminTranslations } from '../lib/adminTranslations';
import { discordMissingName, discordOverview, discordReason, sendDiscordTest } from '../lib/discord';
import type { DiscordOverview } from '../lib/discord';

/** What an app calls its webhooks and its messages. */
export interface DiscordTexts {
  /** Every webhook by name: its title, and what it posts and when. */
  webhooks: Record<string, { label: string; intro: string }>;
  /** What each event is called in the list of messages given up. */
  events: Record<string, string>;
  /** The heading of what a message is about, such as "Article". */
  subject: string;
}

function reasonText(t: DiscordAdminTranslations, code: string): string {
  const reason = discordReason(code);
  switch (reason.key) {
    case 'timeout': return t.discordReasonTimeout;
    case 'network': return t.discordReasonNetwork;
    case 'rate_limited': return t.discordReasonRateLimited;
    case 'http': return formatTranslation(t.discordReasonHttp, { status: reason.status ?? '' });
    case 'restored': return t.discordReasonRestored;
    case 'unavailable': return t.discordReasonUnavailable;
    default: return formatTranslation(t.discordReasonOther, { code });
  }
}

type Strings = CoreAdminTranslations & DiscordAdminTranslations;

/**
 * For the `tabs` of an app's `AdminDefinition`: each webhook's state, what it is missing and its message counts, a test
 * message, and the latest messages given up with their reasons. The switches stay in the Settings tab; the webhook URLs
 * are never shown.
 */
export function discordTab<T extends Strings>(textsOf: (t: T) => DiscordTexts): AdminTab<T> {
  function DiscordPanel() {
    const admin = useAdmin<T>();
    const { t, definition } = admin;
    const texts = textsOf(t);
    const labelOf = (webhook: string) => texts.webhooks[webhook]?.label ?? webhook;
    const [overview, setOverview] = useState<DiscordOverview | null>(null);
    const [loadFailed, setLoadFailed] = useState(false);
    const loading = usePageNotices();
    const notices = usePageNotices();
    const [testing, setTesting] = useState<string | null>(null);

    const load = useCallback(async () => {
      try {
        setOverview(await discordOverview());
        setLoadFailed(false);
        loading.clear();
      } catch (caught) {
        setLoadFailed(true);
        loading.show('error', errorMessage(caught, admin));
      }
    }, [admin]);

    useEffect(() => { void load(); }, [load]);

    async function test(webhook: string) {
      setTesting(webhook);
      notices.clear();
      try {
        const answer = await sendDiscordTest(webhook);
        if (answer.sent) notices.show('success', formatTranslation(t.discordTestSent, { webhook: labelOf(webhook) }));
        else notices.show('error', formatTranslation(t.discordTestFailed, { reason: reasonText(t, answer.error ?? '') }));
      } catch (caught) {
        notices.show('error', errorMessage(caught, admin));
      } finally {
        setTesting(null);
        void load();
      }
    }

    return (
      <div className="admin-stack">
        <section className="admin-panel" aria-labelledby="discord-title">
          <h2 id="discord-title">{t.tabDiscord}</h2>
          <p>{t.discordIntro}</p>
          {!overview && !loadFailed && <p className="loading-note" role="status">{t.loading}</p>}
          <div className="form-actions">
            <button className="button button-secondary" type="button" onClick={() => void load()}>{t.discordRefresh}</button>
          </div>
        </section>
        {overview?.webhooks.map((webhook) => {
          const missing = webhook.missing.map((item) => discordMissingName(definition.slug, webhook.name, item)).join(', ');
          const state = webhook.available ? t.discordAvailable
            : webhook.enabled ? formatTranslation(t.discordMissing, { missing })
              : missing ? formatTranslation(t.discordOffMissing, { missing }) : t.discordOff;
          const titleId = `discord-${webhook.name}-title`;
          return (
            <section key={webhook.name} className="admin-panel" aria-labelledby={titleId}>
              <h3 id={titleId}>{labelOf(webhook.name)}</h3>
              <p>{texts.webhooks[webhook.name]?.intro}</p>
              <p className={webhook.enabled && !webhook.available ? 'admin-notice danger' : 'admin-notice'}>{state}</p>
              <p>{formatTranslation(t.discordCounts, webhook.counts)}</p>
              <div className="form-actions">
                <button className="button button-secondary" type="button" disabled={!webhook.available || testing !== null}
                  onClick={() => void test(webhook.name)}>
                  {t.discordSendTest}
                </button>
              </div>
            </section>
          );
        })}
        {overview && (
          <section className="admin-panel" aria-labelledby="discord-failed-title">
            <h3 id="discord-failed-title">{t.discordFailedTitle}</h3>
            <p>{t.discordFailedIntro}</p>
            {overview.failed.length === 0 ? <p>{t.discordNoFailed}</p> : (
              <>
                <TimesShownIn />
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th scope="col">{t.logTime}</th>
                        <th scope="col">{t.discordWebhook}</th>
                        <th scope="col">{t.discordMessage}</th>
                        <th scope="col">{texts.subject}</th>
                        <th scope="col">{t.discordAttempts}</th>
                        <th scope="col">{t.discordReason}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overview.failed.map((row) => (
                        <tr key={row.id}>
                          <td><LogTime value={row.updatedAt} /></td>
                          <td>{labelOf(row.webhook)}</td>
                          <td>{texts.events[row.event] ?? row.event}</td>
                          <td>{row.subjectTitle}</td>
                          <td>{row.attempts}</td>
                          <td>{reasonText(t, row.error)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        )}
      </div>
    );
  }
  return { id: 'discord', label: (t) => t.tabDiscord, Panel: DiscordPanel };
}
