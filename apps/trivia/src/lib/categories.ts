/** A category as the Moderators manage it, and what it may hold. The server and the browser both check with it. */
import { coreFieldError } from '@agt/core/lib/errors';
import type { CORE_FIELD_CODES, ErrorParams } from '@agt/core/lib/errors';
import { IMAGE_ALT_MAX } from '@agt/core/lib/uploads';
import { errorsOf, lengthOf } from '@agt/core/lib/validation';
import type { FieldError } from './errors';
import type { QuestionStatus } from './questionRules';

/** Counted in characters. */
export const CATEGORY_LIMITS = { shortName: 16, name: 100, description: 300, priority: { min: 0, max: 100 } } as const;
/** Of a new category: between those that go first and those that go last. */
export const DEFAULT_PRIORITY = 50;

export interface CategoryInput {
  /** In the address of its page: letters, digits and `-`. */
  shortName: string;
  name: string;
  description: string;
  /** Lower comes first, then by name. */
  priority: number;
  coverImageId: string | null;
  /** What the cover shows; empty without one. */
  coverAlt: string;
}

export interface ManagedCategory extends CategoryInput {
  id: string;
  version: number;
  coverUrl: string | null;
  /** A Moderator put it on the home page. */
  featured: boolean;
  questions: Record<QuestionStatus, number>;
}

/** What draws from a category, as the Admin chooses it. */
export interface CategoryUse {
  id: string;
  name: string;
  daily: boolean;
  ranked: boolean;
  /** Approved questions that each could draw. */
  dailyQuestions: number;
  rankedQuestions: number;
}

export const questionsIn = ({ questions }: Pick<ManagedCategory, 'questions'>): number => Object.values(questions).reduce((sum, count) => sum + count, 0);

const LABELS: Record<keyof CategoryInput | 'targetCategoryId', string> = {
  shortName: 'The short name', name: 'The name', description: 'The description', priority: 'The priority', coverImageId: 'The cover image',
  coverAlt: 'The image description', targetCategoryId: 'The other category',
};
export const categoryError = (field: keyof typeof LABELS, code: (typeof CORE_FIELD_CODES)[number], params?: ErrorParams): FieldError =>
  coreFieldError(field, code, LABELS[field], params);

const textError = (field: keyof CategoryInput, text: string, max: number): FieldError | null => {
  if (!text) return categoryError(field, 'required');
  return lengthOf(text) > max ? categoryError(field, 'too_long', { max }) : null;
};

/** The category as it is stored, and what is wrong with it. Whether its names are taken and its image exists, the server adds. */
export function checkCategory(raw: CategoryInput): { category: CategoryInput; errors: FieldError[] } {
  const category: CategoryInput = {
    shortName: raw.shortName.trim(), name: raw.name.trim(), description: raw.description.trim(), priority: raw.priority,
    coverImageId: raw.coverImageId && raw.coverImageId.toLowerCase(), coverAlt: raw.coverImageId ? raw.coverAlt.trim() : '',
  };
  const { min, max } = CATEGORY_LIMITS.priority;
  const { shortName, priority } = category;
  return {
    category,
    errors: errorsOf(
      textError('shortName', shortName, CATEGORY_LIMITS.shortName) ?? (/^[A-Za-z0-9-]+$/.test(shortName) ? null : categoryError('shortName', 'invalid_format')),
      textError('name', category.name, CATEGORY_LIMITS.name),
      textError('description', category.description, CATEGORY_LIMITS.description),
      Number.isInteger(priority) && priority >= min && priority <= max ? null : categoryError('priority', 'out_of_range', { min, max }),
      category.coverImageId ? textError('coverAlt', category.coverAlt, IMAGE_ALT_MAX) : null,
    ),
  };
}

const FIELDS = ['shortName', 'name', 'description', 'priority', 'coverImageId', 'coverAlt'] as const satisfies readonly (keyof CategoryInput)[];
/** The names of the fields that differ. */
export const changedCategoryFields = (before: CategoryInput, after: CategoryInput): string[] => FIELDS.filter((field) => before[field] !== after[field]);
