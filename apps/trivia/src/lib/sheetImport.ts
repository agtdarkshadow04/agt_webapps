/**
 * Reads the CSV downloads of the Google Sheet of version 1: its tabs `validCategories` and `pendingQuestions`. Every problem names
 * its file (`field`), and in `params` the `row` of the sheet, where the header is row 1, and the `column`.
 */
import { CsvSyntaxError, parseCsv } from '@agt/core/lib/csv';
import type { ErrorParams } from '@agt/core/lib/errors';
import { nameKey } from '@agt/core/lib/validation';
import { checkCategory } from './categories';
import type { CategoryInput } from './categories';
import type { FieldError } from './errors';
import { checkQuestion, noteError, questionError } from './questionInput';
import type { QuestionContent } from './questions';

export const SHEET_FILES = ['categories', 'questions'] as const;
export type SheetFile = (typeof SHEET_FILES)[number];
/** In characters, of each file. */
export const SHEET_FILE_MAX = 900_000;

/** What an import did, or what it would do. */
export interface SheetReport {
  imported: boolean;
  categories: { added: number; skipped: number };
  questions: { added: number; skipped: number; approved: number; pending: number };
  /** With any of these, nothing is imported. */
  problems: FieldError[];
}

const COLUMNS: Record<SheetFile, readonly string[]> = {
  categories: ['catName', 'catNameShort', 'catDesc', 'catPriority'],
  questions: ['category', 'isApproved', 'adminNotes', 'isMultiAnswer', 'question', 'answers', 'correctAnswer', 'author'],
};
/** Google Sheets writes FALSE for the checkbox of every unused row, so these alone do not make a row. */
const CHECKBOXES = ['isApproved', 'isMultiAnswer'];

export interface SheetCategory { row: number; input: CategoryInput }
export interface SheetQuestion {
  row: number;
  /** The name of its category. */
  category: string;
  approved: boolean;
  note: string;
  question: QuestionContent;
}

type Code = Parameters<typeof questionError>[1];
export const sheetProblem = (file: SheetFile, row: number, column: string | null, code: Code, params: ErrorParams = {}): FieldError =>
  ({ ...questionError(file, code, { row, ...(column && { column }), ...params }) });

interface Row { row: number; get: (column: string) => string }

function readRows(file: SheetFile, text: string): { rows: Row[]; problems: FieldError[] } {
  let cells: string[][];
  try {
    cells = parseCsv(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    if (error instanceof CsvSyntaxError) return { rows: [], problems: [sheetProblem(file, error.row, null, 'invalid_format')] };
    throw error;
  }
  const header = (cells[0] ?? []).map((name) => name.trim());
  const missing = COLUMNS[file].filter((column) => !header.includes(column));
  if (missing.length > 0) return { rows: [], problems: missing.map((column) => sheetProblem(file, 1, column, 'required')) };
  const rows = cells.slice(1).map((row, index) => ({ row: index + 2, get: (column: string) => (row[header.indexOf(column)] ?? '').trim() }))
    .filter(({ get }) => header.some((column) => !CHECKBOXES.includes(column) && get(column)));
  return { rows, problems: [] };
}

function readBoolean(value: string): boolean | null {
  const text = value.toLowerCase();
  if (['true', 'yes', '1'].includes(text)) return true;
  return ['false', 'no', '0'].includes(text) ? false : null;
}

const splitAnswers = (value: string): string[] => value.split(',').map((answer) => answer.trim()).filter(Boolean);

const CATEGORY_COLUMNS: Record<string, string> = { shortName: 'catNameShort', name: 'catName', description: 'catDesc', priority: 'catPriority' };

export function readSheetCategories(text: string): { categories: SheetCategory[]; problems: FieldError[] } {
  const { rows, problems } = readRows('categories', text);
  const categories: SheetCategory[] = [];
  for (const { row, get } of rows) {
    const { category: input, errors } = checkCategory({
      name: get('catName'), shortName: get('catNameShort'), description: get('catDesc'), priority: get('catPriority') ? Number(get('catPriority')) : Number.NaN,
      coverImageId: null, coverAlt: '',
    });
    problems.push(...errors.map(({ field, code, params }) => sheetProblem('categories', row, CATEGORY_COLUMNS[field], code as Code, params)));
    if (errors.length > 0) continue;
    const taken = (['name', 'shortName'] as const).find((field) => categories.some((other) => nameKey(other.input[field]) === nameKey(input[field])));
    if (taken) problems.push(sheetProblem('categories', row, CATEGORY_COLUMNS[taken], 'duplicate'));
    else categories.push({ row, input });
  }
  return { categories, problems };
}

const QUESTION_COLUMNS: Record<string, string> = { prompt: 'question', authorCredit: 'author', note: 'adminNotes' };

export function readSheetQuestions(text: string): { questions: SheetQuestion[]; problems: FieldError[] } {
  const { rows, problems } = readRows('questions', text);
  const questions: SheetQuestion[] = [];
  for (const { row, get } of rows) {
    const found: FieldError[] = [];
    const add = (column: string, code: Code, params?: ErrorParams) => found.push(sheetProblem('questions', row, column, code, params));
    const category = get('category');
    if (!category) add('category', 'required');
    const approved = readBoolean(get('isApproved'));
    if (approved === null) add('isApproved', 'invalid_format');
    const answers = splitAnswers(get('answers'));
    const correct = splitAnswers(get('correctAnswer'));
    if (correct.length === 0) add('correctAnswer', 'required');
    const isIn = (list: string[], answer: string) => list.some((other) => nameKey(other) === nameKey(answer));
    for (const value of correct) if (!isIn(answers, value)) add('correctAnswer', 'not_allowed', { value });
    const choices = answers.map((answer) => ({ text: answer, isCorrect: isIn(correct, answer) }));
    const note = get('adminNotes');
    const { question, errors } = checkQuestion({
      // The category is found by its name.
      categoryId: 'sheet', prompt: get('question'), type: 'choice', choices, isTrue: null, numeric: null, acceptedAnswers: [], items: [], pairs: [],
      explanation: '', sourceUrl: '', imageId: null, imageAlt: '', authorCredit: get('author') || null,
    });
    const noteProblem = note ? noteError(note) : null;
    for (const { field, code, params } of [...errors, ...(noteProblem ? [noteProblem] : [])]) {
      // A correct answer that is not there is a problem of its own column already.
      if (code !== 'correct_choice_required') add(QUESTION_COLUMNS[field] ?? 'answers', code as Code, params);
    }
    const multi = get('isMultiAnswer') ? readBoolean(get('isMultiAnswer')) : undefined;
    const count = choices.filter(({ isCorrect }) => isCorrect).length;
    if (multi === null) add('isMultiAnswer', 'invalid_format');
    else if (multi !== undefined && count > 0 && multi !== count > 1) add('isMultiAnswer', 'mismatch');
    if (found.length > 0) problems.push(...found);
    else questions.push({ row, category, approved: approved!, note, question });
  }
  return { questions, problems };
}
