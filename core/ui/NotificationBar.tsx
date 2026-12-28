import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { FocusEvent, ReactNode } from 'react';
import { currentNotices, dismissNotice, subscribeNotices } from '../lib/notices';
import type { Notice, NoticeKind } from '../lib/notices';
import type { CoreTranslations } from '../lib/translations';
import { AlertIcon, CheckIcon, InfoIcon, XIcon } from './Icons';
import { QuietButton } from './QuietButton';

/** How long a confirmation stays, unless the pointer or the focus is on it. */
const CONFIRMATION_MS = 6000;

const ICONS: Record<NoticeKind, ReactNode> = {
  info: <InfoIcon />, success: <CheckIcon />, warning: <AlertIcon />, error: <AlertIcon />,
};

function Row({ notice, t }: { notice: Notice; t: CoreTranslations }) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const cameFrom = useRef<HTMLElement | null>(null);
  const { id, kind, text } = notice;
  const held = hovered || focused;
  useEffect(() => {
    if (kind !== 'success' || held) return undefined;
    const timer = setTimeout(() => dismissNotice(id), CONFIRMATION_MS);
    return () => clearTimeout(timer);
  }, [id, kind, held]);
  return (
    <div className={`notification is-${kind}`}
      onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}
      onFocus={(event: FocusEvent) => { cameFrom.current = event.relatedTarget as HTMLElement | null; setFocused(true); }}
      onBlur={() => setFocused(false)}>
      {ICONS[kind]}
      <p className="notification-text" role={kind === 'error' ? 'alert' : undefined}>{text}</p>
      <QuietButton icon={<XIcon />} label={t.dismissMessage}
        onClick={() => {
          dismissNotice(id);
          if (cameFrom.current?.isConnected) cameFrom.current.focus();
        }} />
    </div>
  );
}

/**
 * The messages of the page, a row each, directly below the header: confirmations go by themselves, the others stay
 * until they are closed or the page clears them. The region is there before the first message, so that a screen reader
 * announces it.
 */
export function NotificationBar({ t }: { t: CoreTranslations }) {
  const notices = useSyncExternalStore(subscribeNotices, currentNotices);
  const rows = (errors: boolean) => notices.filter((notice) => (notice.kind === 'error') === errors)
    .map((notice) => <Row key={notice.id} notice={notice} t={t} />);
  return (
    <div className="notification-bar">
      {rows(true)}
      <div role="status" aria-atomic="false">{rows(false)}</div>
    </div>
  );
}
