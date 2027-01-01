import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ApiError } from '../lib/client';
import { discardDraft, saveDraft } from '../lib/drafts';
import type { Draft, DraftContent, DraftRef, DraftTarget } from '../lib/drafts';
import type { CoreTranslations } from '../lib/translations';
import { ConfirmDialog } from './Dialog';
import { useUnsavedWork } from './useUnsavedWork';

const AUTOSAVE_MS = 2500;

/** The same for the same content, whatever the order of its fields. */
const keyOf = (content: DraftContent) => JSON.stringify(Object.entries(content).sort(([a], [b]) => (a < b ? -1 : 1)));

interface DraftOptions {
  t: CoreTranslations;
  /** The form as it is now. */
  content: DraftContent;
  /** What it changes, and the version of that which the writer began with; null for something new. */
  target: DraftTarget | null;
  /** Whether the form differs from what it changes, or from an empty one. */
  differs: boolean;
  /** The writer may not change it (now). */
  locked: boolean;
  /** Shows why the draft could not be saved. */
  onError: (error: unknown) => void;
  /** A draft was created, with its ID, or is gone: for the address of the page, and for the number in the header. */
  onDraft: (id: string | null) => void;
}

/**
 * Keeps what a member writes as a draft that only they see: it saves itself as they type, and on the way out of the page. The
 * page hands it the draft that it has loaded (`begin`), saves through `publish`, and shows `status` and `dialog`.
 */
export function useDraft({ t, content, target, differs, locked, onError, onDraft }: DraftOptions) {
  const [draft, setDraft] = useState<(DraftRef & { targetVersion: number | null }) | null>(null);
  /** What is in the draft. */
  const [kept, setKept] = useState<string | null>(null);
  /** Another window has saved the draft since: this one no longer may. */
  const [overtaken, setOvertaken] = useState(false);
  const [asking, setAsking] = useState(false);
  const key = keyOf(content);
  const unsaved = !locked && (differs ? draft === null || key !== kept || draft.targetVersion !== (target?.version ?? null) : draft !== null);

  // The steps run one after another, each with what is true when it starts, not when it was asked for.
  const latest = useRef({ key, content, target, unsaved, differs, draft, kept, overtaken, onError, onDraft });
  latest.current = { key, content, target, unsaved, differs, draft, kept, overtaken, onError, onDraft };
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const inTurn = <Result,>(step: () => Promise<Result>): Promise<Result> => {
    const next = queue.current.then(step);
    queue.current = next.catch(() => undefined);
    return next;
  };
  /** `next` has `sent`. Also for a step that starts before the page has rendered this: the writer may have gone on meanwhile. */
  const keep = (next: typeof draft, sent: string) => {
    const before = latest.current.draft;
    Object.assign(latest.current, { draft: next, kept: sent, overtaken: false, unsaved: latest.current.key !== sent });
    setDraft(next);
    setKept(sent);
    setOvertaken(false);
    if (before?.id !== next?.id) latest.current.onDraft(next?.id ?? null);
  };

  /** False if something is still unsaved. */
  const save = (): Promise<boolean> => inTurn(async () => {
    const { key: sent, content: written, target: of, differs: isWorthIt, unsaved: isNeeded, draft: before, overtaken: isOvertaken } = latest.current;
    if (!isNeeded) return true;
    if (isOvertaken) return false;
    try {
      if (!isWorthIt) {
        // The writer has taken everything back.
        if (before) await discardDraft(before.id).catch(unlessGone);
        keep(null, sent);
      } else {
        const saved = await saveDraft(before, written, of).catch((error: unknown) => {
          unlessGone(error);
          if (!before) throw error;
          // Discarded in another window, while the writer goes on here.
          return saveDraft(null, written, of);
        });
        keep({ id: saved.id, version: saved.version, targetVersion: of?.version ?? null }, sent);
      }
      return latest.current.key === sent;
    } catch (error) {
      if (error instanceof ApiError && error.code === 'draft_changed') setOvertaken(true);
      latest.current.onError(error);
      return false;
    }
  });

  useEffect(() => {
    if (!unsaved || overtaken) return undefined;
    const timer = setTimeout(() => void save(), AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [unsaved, overtaken, key, target?.version]);

  const work = useUnsavedWork({ t, dirty: unsaved, save: overtaken ? null : save });

  return {
    /** With the draft that the page found, before its form shows what is in it. */
    begin: (found: Draft) => {
      setDraft({ id: found.id, version: found.version, targetVersion: found.target?.version ?? null });
      setKept(keyOf(found.content));
    },
    /**
     * Saves for everybody: `send` gets the draft that the server ends with it, and returns what the page now changes. What was
     * typed meanwhile becomes a new draft.
     */
    publish: (send: (draft: DraftRef | undefined) => Promise<DraftTarget>): Promise<void> => inTurn(async () => {
      const { key: sent, draft: before } = latest.current;
      const now = await send(before ? { id: before.id, version: before.version } : undefined);
      latest.current.target = now;
      keep(null, sent);
    }),
    /** Asks, and then throws the draft away. `onDiscarded` puts the form back. */
    discard: () => setAsking(true),
    /** Goes on to what comes after the work, without asking. */
    finish: work.finish,
    exists: draft !== null,
    status: <span className="write-saved" role="status">{draft && !unsaved ? t.draftKept : ''}</span>,
    dialog: (onDiscarded: () => void): ReactNode => (
      <>
        {work.dialog}
        {asking && (
          <ConfirmDialog title={t.discardDraft} text={t.discardDraftText} confirmLabel={t.discardDraft} cancelLabel={t.keepEditing} onCancel={() => setAsking(false)}
            onConfirm={() => {
              setAsking(false);
              void inTurn(async () => {
                const { draft: before, key: shown } = latest.current;
                if (before) await discardDraft(before.id).catch(unlessGone);
                keep(null, shown);
                onDiscarded();
              }).catch((error: unknown) => latest.current.onError(error));
            }} />
        )}
      </>
    ),
  };
}

function unlessGone(error: unknown): void {
  if (!(error instanceof ApiError && error.status === 404)) throw error;
}
