/** The SQL of reports. */
import { randomUUID } from 'node:crypto';
import { assertDataWrite } from '@agt/core/server/dataWrite';
import type { Db } from '@agt/core/server/sqlite';
import type { QuestionReport, ReportInput, ReportStatus } from '../../src/lib/reports';

const SELECT = `SELECT question_reports.id, status, reason, note, answer, reporter.display_name AS reportedBy, question_reports.created_at AS createdAt,
  resolution_note AS resolutionNote, moderator.display_name AS resolvedBy, resolved_at AS resolvedAt
  FROM question_reports LEFT JOIN members AS reporter ON reporter.id = member_id LEFT JOIN members AS moderator ON moderator.id = resolved_by`;

/** Of one question: the open ones first, the oldest of them on top, then the last closed. */
export const listReports = (db: Db, questionId: string): QuestionReport[] =>
  db.prepare(`${SELECT} WHERE question_id = ? ORDER BY status <> 'open', resolved_at DESC, question_reports.created_at, question_reports.id`).all(questionId) as QuestionReport[];

export function getReport(db: Db, id: string): (QuestionReport & { questionId: string }) | null {
  return (db.prepare(`${SELECT.replace('SELECT ', 'SELECT question_id AS questionId, ')} WHERE question_reports.id = ?`).get(id) as QuestionReport & { questionId: string } | undefined) ?? null;
}

/** Whether the member has reported the question, and no Moderator has closed it yet. */
export const hasOpenReport = (db: Db, questionId: string, memberId: string): boolean =>
  db.prepare("SELECT 1 FROM question_reports WHERE question_id = ? AND member_id = ? AND status = 'open'").get(questionId, memberId) !== undefined;

export function insertReport(db: Db, questionId: string, memberId: string, { reason, note, answer }: ReportInput): QuestionReport {
  assertDataWrite('insertReport');
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(`INSERT INTO question_reports (id, question_id, member_id, reason, note, answer, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?)`).run(id, questionId, memberId, reason, note, answer, now, now);
  const { questionId: _question, ...report } = getReport(db, id)!;
  return report;
}

/** False when it is closed already. */
export function closeReport(db: Db, id: string, status: Exclude<ReportStatus, 'open'>, memberId: string, note: string): boolean {
  assertDataWrite('closeReport');
  const now = new Date().toISOString();
  return db.prepare(`UPDATE question_reports SET status = ?, resolution_note = ?, resolved_by = ?, resolved_at = ?, version = version + 1, updated_at = ?
    WHERE id = ? AND status = 'open'`).run(status, note, memberId, now, now, id).changes > 0;
}
