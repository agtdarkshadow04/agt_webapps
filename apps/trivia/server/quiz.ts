/** Drawing a quiz and checking an answer. What leaves the server never has the answer before the player has given theirs. */
import { isUuidV4 } from '@agt/core/lib/validation';
import { HttpError } from '@agt/core/server/http';
import type { AnswerCheck, PublicCategory, PublicQuestion, PublicQuiz, QuizLength } from '../src/lib/api';
import { correctAnswer, gradeAnswer, isMultiAnswer } from '../src/lib/grading';
import { playerAnswerError } from '../src/lib/questionRules';
import type { PlayerAnswer } from '../src/lib/questionTypes';
import { questionsForQuiz, shuffle } from '../src/lib/quiz';
import { issueAttempt, verifyAttempt } from './attempts';
import { SETTINGS } from './context';
import type { AppContext } from './context';
import { getCategory } from './repository/categories';
import type { Category } from './repository/categories';
import { approvedQuestions, getQuestion } from './repository/questions';
import type { Question } from './repository/questions';

export function publicCategory({ id, shortName, name, description, priority, questionCount, cover }: Category): PublicCategory {
  return { id, shortName, name, description, priority, questionCount, cover };
}

/**
 * What a player sees of a question, whatever its type, shuffled anew
 * each time: never its answer key. Answer choices and a Matching
 * question's two sides are shuffled; True and False keep their order; items
 * to order are shuffled until they are not already in the right order; typed
 * answers show no choices at all. Shared by the quiz and ranked runs.
 */
export function playableQuestion(question: Question, random: () => number) {
  const refs = (choices: readonly { id: string; text: string }[]) => choices.map((choice) => ({ id: choice.id, text: choice.text }));
  let choices: { id: string; text: string }[] = [];
  let matches: { id: string; text: string }[] = [];
  switch (question.type) {
    case 'choice':
      choices = refs(shuffle(question.choices, random));
      break;
    case 'true_false':
      choices = refs(question.choices);
      break;
    case 'ordering': {
      choices = refs(shuffle(question.choices, random));
      // Never drawn already in the right order; with 3 or more items a few tries are enough.
      for (let tries = 0; tries < 10 && choices.every((item, index) => item.id === question.choices[index].id); tries += 1) choices = refs(shuffle(question.choices, random));
      if (choices.every((item, index) => item.id === question.choices[index].id)) choices = [...choices.slice(1), choices[0]];
      break;
    }
    case 'matching':
      choices = refs(shuffle(question.choices, random));
      matches = refs(shuffle(question.matches, random));
      break;
    default:
      break;
  }
  return { type: question.type, prompt: question.prompt, choices, matches, unit: question.numeric?.unit ?? '', multiAnswer: isMultiAnswer(question), image: question.image };
}

/** A question as visitors see it in a quiz. The answer is checked by `checkAnswer()` once the player locks it. Shared with the Daily Challenge. */
export function publicQuestion(question: Question, random: () => number): PublicQuestion {
  const { type, prompt, choices, matches, unit, multiAnswer, image } = playableQuestion(question, random);
  return { id: question.id, type, prompt, choices, matches, unit, multiAnswer, image, authorCredit: question.authorCredit };
}

/** A random quiz from a category's approved questions, each with its choices shuffled; `random` is for tests. */
export function publicQuiz(context: AppContext, categoryId: string, length: QuizLength, random: () => number = Math.random): PublicQuiz {
  // A malformed ID is just another unknown category.
  const category = isUuidV4(categoryId) ? getCategory(context.db, categoryId.toLowerCase()) : null;
  if (!category) throw new HttpError(404, 'not_found', 'The category does not exist.');
  const count = length === 'all' ? undefined : SETTINGS.setting(context, length === 'short' ? 'quiz.shortLength' : 'quiz.longLength');
  const questions = questionsForQuiz(approvedQuestions(context.db, category.id), count, random);
  // Signed, not stored; drawing a quiz writes nothing.
  const attempt = issueAttempt(context.db, { categoryId: category.id, length, questionIds: questions.map((question) => question.id) });
  return { category: publicCategory(category), length, questions: questions.map((question) => publicQuestion(question, random)), attempt };
}

/**
 * Checks one practice answer and returns the correct answers. The
 * attempt must be one this server signed and still valid, and the question an
 * approved question of its category: the quiz route signs an attempt for any
 * draw, so binding the check to the exact draw would prove nothing more. A
 * question unapproved, moved or deleted since the draw is `404 not_found`,
 * as a member's result leaves it out. Nothing is stored.
 */
export function checkAnswer(context: AppContext, body: { attemptToken: string; questionId: string; answer: PlayerAnswer }, now = new Date()): AnswerCheck {
  const verified = verifyAttempt(context.db, body.attemptToken, now);
  if ('problem' in verified) {
    throw new HttpError(400, 'attempt_invalid', verified.problem === 'expired'
      ? 'The quiz was drawn more than a day ago; start it again.'
      : 'The attempt token was not issued by this server.', undefined, { reason: verified.problem });
  }
  const questionId = body.questionId.toLowerCase();
  const question = isUuidV4(questionId) ? getQuestion(context.db, questionId) : null;
  if (!question || question.status !== 'approved' || question.categoryId !== verified.claims.categoryId) {
    throw new HttpError(404, 'not_found', 'The question is not part of this quiz any more.');
  }
  assertValidAnswer(question, body.answer);
  return answerCheck(question, body.answer);
}

/** An answer in another type's field, or with a choice the question does not have or twice, is a wrong request. */
export function assertValidAnswer(question: Question, answer: PlayerAnswer) {
  const problem = playerAnswerError(question, answer, false);
  if (problem) throw new HttpError(400, 'validation_failed', 'The answer is not valid.', [{ ...problem, field: `answer.${problem.field}` }]);
}

/**
 * A checked answer with the correct one, shared with the Daily
 * Challenge. The explanation only comes with the check, so it
 * cannot give the answer away early.
 */
export function answerCheck(question: Question, answer: PlayerAnswer): AnswerCheck {
  return { questionId: question.id, correct: gradeAnswer(question, answer), ...correctAnswer(question), explanation: question.explanation, sourceUrl: question.sourceUrl };
}
