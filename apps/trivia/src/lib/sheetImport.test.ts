import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { readSheetCategories, readSheetQuestions } from './sheetImport';

const sheet = (name: string) => readFileSync(`tests/fixtures/sheet/${name}.csv`, 'utf8');
const HEADER = 'category,isApproved,adminNotes,isMultiAnswer,question,answers,correctAnswer,author\n';
const problemsOf = (rows: string) => readSheetQuestions(HEADER + rows).problems.map(({ code, params }) => `${params?.row} ${params?.column} ${code}`);

describe('the Google Sheet', () => {
  it('gives its categories and questions, without the unused rows', () => {
    const { categories, problems } = readSheetCategories(`\uFEFF${sheet('validCategories')}`);
    assert.deepEqual(problems, []);
    assert.deepEqual(categories.map(({ row, input }) => [row, input.shortName, input.description, input.priority]),
      [[2, 'deep', 'Stars, holes, and what is between.', 5], [3, 'old-ships', 'Ships that few remember.', 10]]);
    const read = readSheetQuestions(sheet('pendingQuestions'));
    assert.deepEqual(read.problems, []);
    assert.deepEqual(read.questions.map(({ category, approved, note, question }) => [category, approved, note, question.authorCredit, question.choices.filter(({ isCorrect }) => isCorrect).map(({ text }) => text)]),
      [['Deep Space', true, '', 'Ana', ['Sun']], ['deep space', true, '', 'Ana', ['Mars', 'Venus']], ['Old Ships', false, 'Check the year.', null, ['3']]]);
  });

  it('names the row and the column of each problem', () => {
    assert.deepEqual(problemsOf('A,TRUE,,FALSE,Q?,"a,b",a,\n'), []);
    assert.deepEqual(problemsOf(',maybe,,x,,"a,a",c,\n'),
      ['2 category required', '2 isApproved invalid_format', '2 correctAnswer not_allowed', '2 question required', '2 answers duplicate', '2 isMultiAnswer invalid_format']);
    assert.deepEqual(problemsOf('A,TRUE,,TRUE,Q?,"a,b",a,\nA,TRUE,,,Q?,a,a,\nA,TRUE,,,Q?,"a,b",,\n'), ['2 isMultiAnswer mismatch', '3 answers too_few', '4 correctAnswer required']);
    assert.deepEqual(problemsOf('A,"TRUE\n'), ['2 undefined invalid_format']);
    assert.deepEqual(readSheetQuestions('category,question\n').problems.map(({ params }) => params?.column), ['isApproved', 'adminNotes', 'isMultiAnswer', 'answers', 'correctAnswer', 'author']);
    const { problems } = readSheetCategories('catName,catNameShort,catDesc,catPriority\nA,a,Text,1\na,b,Text,1\nC,c c,Text,x\n');
    assert.deepEqual(problems.map(({ code, params }) => `${params?.row} ${params?.column} ${code}`), ['3 catName duplicate', '4 catNameShort invalid_format', '4 catPriority out_of_range']);
  });
});
