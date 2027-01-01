/** The Admin's import of the Google Sheet of version 1, from its CSV downloads. The server never fetches the sheet, and keeps no file. */
import { nameKey } from '@agt/core/lib/validation';
import { setAudit } from '@agt/core/server/audit';
import { HttpError } from '@agt/core/server/http';
import { route } from '@agt/core/server/route';
import type { RouteDefinition } from '@agt/core/server/route';
import type { FieldError } from '../src/lib/errors';
import { readSheetCategories, readSheetQuestions, sheetProblem } from '../src/lib/sheetImport';
import type { SheetCategory, SheetQuestion, SheetReport } from '../src/lib/sheetImport';
import type { AppContext } from './context';
import { insertCategory, listCategories } from './repository/categories';
import { insertQuestion, questionPrompts } from './repository/questions';
import { SheetImportSchema, SheetReportSchema } from './schemas';

interface Plan { categories: SheetCategory[]; questions: SheetQuestion[]; skipped: { categories: number; questions: number }; problems: FieldError[] }

/** What the files would add. A category with the name of one that is there is skipped, and so is a question that its category has. */
function planImport({ db }: AppContext, files: { categories: string; questions: string }): Plan {
  const sheetCategories = files.categories ? readSheetCategories(files.categories) : { categories: [], problems: [] };
  const sheetQuestions = files.questions ? readSheetQuestions(files.questions) : { questions: [], problems: [] };
  const existing = listCategories(db);
  const names = new Map(existing.map(({ id, name }) => [nameKey(name), id]));
  const shortNames = new Set(existing.map(({ shortName }) => nameKey(shortName)));
  const problems: FieldError[] = [...sheetCategories.problems];

  const fresh = sheetCategories.categories.filter(({ input }) => !names.has(nameKey(input.name)));
  const categories = fresh.filter(({ input }) => !shortNames.has(nameKey(input.shortName)));
  for (const category of fresh) if (!categories.includes(category)) problems.push(sheetProblem('categories', category.row, 'catNameShort', 'duplicate'));

  const added = new Set(fresh.map(({ input }) => nameKey(input.name)));
  const known = new Set(questionPrompts(db).map(({ categoryId, prompt }) => `${categoryId} ${nameKey(prompt)}`));
  const questions: SheetQuestion[] = [];
  const unplaced = sheetQuestions.questions.filter((item) => {
    const name = nameKey(item.category);
    if (!names.has(name) && !added.has(name)) return true;
    const key = `${names.get(name) ?? name} ${nameKey(item.question.prompt)}`;
    if (!known.has(key)) questions.push(item);
    known.add(key);
    return false;
  });
  const questionProblems = [...sheetQuestions.problems, ...unplaced.map(({ row, category }) => sheetProblem('questions', row, 'category', 'not_allowed', { value: category }))];
  problems.push(...questionProblems.sort((a, b) => Number(a.params?.row) - Number(b.params?.row)));
  return {
    categories, questions, problems,
    skipped: {
      categories: sheetCategories.categories.length - fresh.length,
      questions: sheetQuestions.questions.length - unplaced.length - questions.length,
    },
  };
}

function runImport({ db }: AppContext, { categories, questions }: Plan): void {
  db.transaction(() => {
    for (const { input } of categories) insertCategory(db, input);
    const ids = new Map(listCategories(db).map(({ id, name }) => [nameKey(name), id]));
    for (const { category, approved, note, question } of questions) {
      insertQuestion(db, { ...question, categoryId: ids.get(nameKey(category))!, status: approved ? 'approved' : 'pending', reviewNote: note, createdBy: null });
    }
  })();
}

export const importRoutes = (context: AppContext): RouteDefinition[] => [
  route({
    method: 'POST', url: '/api/admin/import', auth: 'admin', writesData: true,
    operationId: 'importSheet', tag: 'questions', summary: 'Imports the categories and questions of the Google Sheet, or says what it would import.',
    description: 'The texts of the CSV files of its tabs `validCategories` and `pendingQuestions`; either can be empty. With `preview`, or with any entry in `problems`, nothing is written. '
      + 'What is there already is skipped, so importing twice adds nothing.',
    schema: { body: SheetImportSchema, response: { 200: SheetReportSchema } },
    handler: async (request): Promise<SheetReport> => {
      const { preview, ...files } = request.body;
      if (!files.categories && !files.questions) throw new HttpError(400, 'file_required', 'Choose the categories file, the questions file, or both.');
      const plan = planImport(context, files);
      const imported = !preview && plan.problems.length === 0;
      if (imported) runImport(context, plan);
      const approved = plan.questions.filter((question) => question.approved).length;
      const report: SheetReport = {
        imported,
        categories: { added: plan.categories.length, skipped: plan.skipped.categories },
        questions: { added: plan.questions.length, skipped: plan.skipped.questions, approved, pending: plan.questions.length - approved },
        problems: plan.problems,
      };
      setAudit(request, { details: { imported, categories: report.categories.added, questions: report.questions.added, problems: plan.problems.length } });
      return report;
    },
  }),
];
