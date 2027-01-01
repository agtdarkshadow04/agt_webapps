import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

/** Categories and questions for the browser tests, written straight into the server's database. */

interface Content {
  type?: string;
  /** With a star in front of what is correct. */
  choices?: string[];
  /** Each item and its match. */
  pairs?: [string, string][];
  number?: [answer: number, tolerance: number, unit: string];
  explanation?: string;
  sourceUrl?: string;
  credit?: string;
  image?: string;
}

/** Every type of question, by its prompt. */
const TYPES: Record<string, Content> = {
  'Which of these are gas giants?': { choices: ['*Jupiter', 'Mars', '*Saturn', 'Venus'], explanation: '**Both** are mostly hydrogen. <script>alert(1)</script>', sourceUrl: 'https://example.org/giants' },
  'The Atlas is red.': { type: 'true_false', choices: ['*True', 'False'] },
  'How fast does a dropped stone gain speed?': { type: 'numeric', number: [9.8, 0.1, 'm/s²'] },
  'Who guides the Travellers?': { type: 'short_answer', choices: ['*Atlas', '*The Atlas Interface'] },
  'The ___ warp drive reaches red stars.': { type: 'fill_blank', choices: ['*Cadmium'] },
  'From the smallest to the largest': { type: 'ordering', choices: ['*Moon', '*Planet', '*Star', '*Galaxy'] },
  'Who does what?': { type: 'matching', pairs: [['Gek', 'Traders'], ['Korvax', 'Scientists'], ['Vy’keen', 'Warriors']] },
};

export function seedQuestions(): void {
  const data = path.join(process.env.AGT_E2E_DIR ?? '', 'data');
  const db = new Database(path.join(data, 'agt-trivia.sqlite'));
  const now = new Date().toISOString();
  const add = (table: string, row: Record<string, unknown>) => {
    const columns = ['id', ...Object.keys(row), 'created_at', 'updated_at'];
    const id = randomUUID();
    db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run({ ...row, id, created_at: now, updated_at: now });
    return id;
  };
  const use = (upload: string, type: string, id: string) =>
    db.prepare('INSERT INTO upload_uses (upload_id, target_type, target_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(upload, type, id, now, now);
  const addQuestion = (category_id: string, prompt: string, { type = 'choice', choices = [], pairs = [], number, explanation = '', sourceUrl = '', credit, image }: Content) => {
    const question_id = add('questions', {
      category_id, prompt, type, status: 'approved', approved_at: now, explanation, source_url: sourceUrl, author_credit: credit ?? null,
      numeric_answer: number?.[0] ?? null, numeric_tolerance: number?.[1] ?? null, numeric_unit: number?.[2] ?? null,
      image_id: image ?? null, image_alt: image ? 'The emblem of the Alliance' : '',
    });
    choices.forEach((text, position) => add('question_choices', { question_id, side: 'main', position, text: text.replace('*', ''), is_correct: text.startsWith('*') ? 1 : 0, pair_key: null }));
    pairs.forEach((pair, position) => pair.forEach((text, index) => add('question_choices', { question_id, side: index ? 'match' : 'main', position, text, is_correct: 1, pair_key: position })));
    if (image) use(image, 'question', question_id);
  };
  try {
    db.pragma('busy_timeout = 5000');
    db.pragma('foreign_keys = ON');
    db.transaction(() => {
      // Each test file seeds again, and so does the rest of one after a failed test.
      for (const table of ['quiz_results', 'daily_attempts', 'questions', 'categories', 'uploads']) db.prepare(`DELETE FROM ${table}`).run();
      const file = readFileSync('../../core/public/AgtOfficialLogo.webp');
      const image = add('uploads', {
        uploader_type: 'admin', uploaded_by: null, mime_type: 'image/webp', extension: 'webp', size_bytes: file.length, width: 512, height: 512,
        sha256: createHash('sha256').update(file).digest('hex'), unused_since: null,
      });
      mkdirSync(path.join(data, 'uploads'), { recursive: true });
      writeFileSync(path.join(data, 'uploads', `${image}.webp`), file);

      const category = (short_name: string, name: string, description: string, priority: number, cover: string | null = null) => {
        const id = add('categories', { short_name, name, description, priority, cover_image_id: cover, cover_alt: cover ? 'The emblem' : '', daily: short_name === 'Space' ? 1 : 0 });
        if (cover) use(cover, 'category', id);
        return id;
      };
      const space = category('Space', 'Space', 'Planets, moons and what lies between them.', 1, image);
      for (let index = 1; index <= 12; index += 1) addQuestion(space, `Space question ${index}`, { choices: ['*Right', 'Wrong', 'Not right'], credit: 'Ana' });
      const types = category('types', 'Every type', 'One question of each type.', 2);
      for (const [prompt, content] of Object.entries(TYPES)) addQuestion(types, prompt, content);
      addQuestion(category('emblems', 'Écussons', 'Pictures to recognise.', 3), 'Whose emblem is this?', { choices: ['*AGT', 'HTF'], image });
      category('soon', 'Coming soon', 'Nobody has written a question yet.', 4);
    })();
  } finally {
    db.close();
  }
}
