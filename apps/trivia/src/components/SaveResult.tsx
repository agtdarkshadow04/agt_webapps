import { useEffect, useState } from 'react';
import { errorText } from '@agt/core/lib/errors';
import type { MemberSession } from '@agt/core/lib/members';
import { formatTranslation } from '@agt/core/lib/translations';
import { formatNumber } from '../lib/format';
import { saveResult } from '../lib/quizApi';
import type { LockedAnswer } from '../lib/quizSession';
import type { Translations } from '../translations';

interface SaveResultProps {
  t: Translations;
  locale: string;
  member: MemberSession | null | undefined;
  attemptToken: string;
  answers: readonly LockedAnswer[];
  onSignIn: () => void;
}

/** Keeps a member's finished quiz, and says so. The server keeps each quiz once, however often it is sent. */
export function SaveResult({ t, locale, member, attemptToken, answers, onSignIn }: SaveResultProps) {
  const [skipped, setSkipped] = useState<number | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [tries, setTries] = useState(0);
  const memberId = member?.id;
  useEffect(() => {
    if (!memberId) return undefined;
    let current = true;
    setFailure(null);
    saveResult(attemptToken, answers.map(({ questionId, answer }) => ({ questionId, answer })))
      .then((saved) => { if (current) setSkipped(saved.skipped); })
      .catch((error: unknown) => { if (current) setFailure(error); });
    return () => { current = false; };
  }, [memberId, attemptToken, answers, tries]);

  if (member === undefined) return null;
  if (member === null) {
    return (
      <div className="form-actions">
        <span>{t.signInForScores}</span>
        <button className="button button-secondary" type="button" onClick={onSignIn}>{t.signIn}</button>
      </div>
    );
  }
  return (
    <div role="status">
      {failure === null && skipped === null && <p>{t.savingResult}</p>}
      {failure === null && skipped !== null && (
        <p className="success-note">{skipped ? formatTranslation(t.resultSavedSkipped, { count: formatNumber(skipped, locale) }) : t.resultSaved}</p>
      )}
      {failure !== null && (
        <>
          <p className="error-note">{formatTranslation(t.resultNotSaved, { reason: errorText(failure, t) })}</p>
          <button className="button button-secondary" type="button" onClick={() => setTries((count) => count + 1)}>{t.tryAgain}</button>
        </>
      )}
    </div>
  );
}
