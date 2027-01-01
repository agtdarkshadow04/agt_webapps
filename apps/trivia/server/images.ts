/** What the core has to know about the categories and questions that show images. The core does the rest. */
import type { ImagesDefinition } from '@agt/core/server/images';
import { categoryHref, questionHref } from '../src/lib/pages';
import { canSeeQuestion } from '../src/lib/questionAccess';
import { BACKUP } from './backup';
import type { AppContext } from './context';
import { getCategory } from './repository/categories';
import { CATEGORY } from './repository/images';
import { getQuestion } from './repository/questions';

export const IMAGES: ImagesDefinition<AppContext> = {
  ...BACKUP.images!,
  uploadRole: 'Editor',
  content: ({ db }, { targetId, targetType }) => {
    if (targetType === CATEGORY) {
      const category = getCategory(db, targetId);
      return category && { title: category.name, status: 'published', creatorId: null, url: categoryHref(category.shortName) };
    }
    const question = getQuestion(db, targetId);
    return question && { title: question.prompt, status: question.status, creatorId: question.createdBy, url: questionHref(question.id) };
  },
  // Everyone sees a cover and the image of an approved question. Any other question's, only its writer and Moderators.
  readable: ({ db }, { targetId, targetType }, viewer) => {
    if (targetType === CATEGORY) {
      const category = getCategory(db, targetId);
      return category && { url: categoryHref(category.shortName) };
    }
    const question = getQuestion(db, targetId);
    if (!question) return null;
    // Only those have a page for it.
    if (viewer && canSeeQuestion(viewer, { createdById: question.createdBy })) return { url: questionHref(question.id) };
    return question.status === 'approved' ? { url: null } : null;
  },
};
