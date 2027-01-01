import type { ReactNode } from 'react';
import { formatTranslation } from '@agt/core/lib/translations';
import { formatAmount } from '../lib/format';
import { acceptedRange } from '../lib/numberInput';
import type { QuestionContent } from '../lib/questions';
import type { Translations } from '../translations';
import { AnswerState, Prompt } from './AnswerFields';
import { Explanation } from './Explanation';
import { QuestionImage } from './QuestionImage';
import { choiceLetter } from './questionTexts';

interface QuestionPreviewProps {
  t: Translations;
  locale: string;
  question: Pick<QuestionContent, 'prompt' | 'type' | 'choices' | 'isTrue' | 'numeric' | 'acceptedAnswers' | 'items' | 'pairs' | 'explanation' | 'sourceUrl' | 'imageAlt'>;
  imageUrl: string | null;
  /** Below a title that is the prompt already. */
  withoutPrompt?: boolean;
}

/** A question with its correct answer, as players see it once they have answered. It can be unfinished. */
export function QuestionPreview({ t, locale, question, imageUrl, withoutPrompt = false }: QuestionPreviewProps) {
  return (
    <div className="question-preview">
      {!withoutPrompt && <p className="question-preview-prompt" lang="en"><Prompt t={t} prompt={question.prompt} /></p>}
      <QuestionImage image={imageUrl ? { url: imageUrl, alt: question.imageAlt } : null} />
      <CorrectAnswer t={t} locale={locale} question={question} />
      <Explanation t={t} text={question.explanation} sourceUrl={question.sourceUrl} />
    </div>
  );
}

function CorrectAnswer({ t, locale, question }: Pick<QuestionPreviewProps, 't' | 'locale' | 'question'>) {
  const row = (key: number, marker: string | null, text: ReactNode, right: boolean) => (
    <li key={key} className={`answer-item${right ? ' is-right' : ''}`}>
      {marker && <span className="answer-marker" aria-hidden="true">{marker}</span>}
      <span className="answer-text">{text}</span>
      {right && <AnswerState right>{t.answerMissed}</AnswerState>}
    </li>
  );
  switch (question.type) {
    case 'choice': return <ol className="answer-list" lang="en">{question.choices.map(({ text, isCorrect }, index) => row(index, choiceLetter(index), text, isCorrect))}</ol>;
    case 'true_false': return <ol className="answer-list">{[t.answerTrue, t.answerFalse].map((text, index) => row(index, choiceLetter(index), text, question.isTrue === (index === 0)))}</ol>;
    case 'ordering': return (
      <>
        <p>{t.rightOrder}</p>
        <ol className="answer-list" lang="en">{question.items.map((item, index) => row(index, String(index + 1), item, false))}</ol>
      </>
    );
    case 'matching': return (
      <>
        <p>{t.rightPairs}</p>
        <ul className="answer-list" lang="en">{question.pairs.map(({ left, right }, index) => row(index, null, `${left} → ${right}`, false))}</ul>
      </>
    );
    case 'numeric': {
      const { numeric } = question;
      if (!numeric || !Number.isFinite(numeric.answer)) return null;
      const amount = (value: number) => formatAmount(value, numeric.unit, locale);
      const { min, max } = acceptedRange(numeric.answer, numeric.tolerance || 0);
      return (
        <p>
          {numeric.tolerance
            ? formatTranslation(t.correctNumberRange, { answer: amount(numeric.answer), min: amount(min), max: amount(max) })
            : formatTranslation(t.correctAnswer, { answers: amount(numeric.answer) })}
        </p>
      );
    }
    default: {
      const answers = question.acceptedAnswers.filter((answer) => answer.trim());
      return answers.length > 0 && <p>{formatTranslation(answers.length > 1 ? t.acceptedAnswers : t.correctAnswer, { answers: answers.join(', ') })}</p>;
    }
  }
}
