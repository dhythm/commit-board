import { desc, eq, getTableColumns, sql, type SQL } from 'drizzle-orm';
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import { seedData } from '../domain';
import { seedUsers } from '../seed';
import type { DeclarationRecord, ProgressReport } from '../types';
import {
  activity,
  checkins,
  declarations,
  meta,
  pledges,
  reports,
  reportComments,
  users,
} from './schema';

export async function insertRecord(
  db: PgliteDatabase,
  record: DeclarationRecord,
) {
  const {
    checkins: keys,
    pledges: gifts,
    reports: updates,
    goal,
    ...row
  } = record;
  await db
    .insert(declarations)
    .values({ ...row, goalType: goal.type, goalValue: goal.value });
  if (keys.length)
    await db
      .insert(checkins)
      .values(keys.map((periodKey) => ({ declarationId: row.id, periodKey })));
  if (gifts.length)
    await db
      .insert(pledges)
      .values(gifts.map((gift) => ({ declarationId: row.id, ...gift })));
  for (const { body, at, comments } of updates) {
    const [report] = await db
      .insert(reports)
      .values({ declarationId: row.id, body, at })
      .returning({ id: reports.id });
    if (comments.length)
      await db.insert(reportComments).values(
        comments.map(({ author, body, at }) => ({
          reportId: report.id,
          author,
          body,
          at,
        })),
      );
  }
}

export async function insertSeedUsers(db: PgliteDatabase) {
  const timestamp = new Date(Date.now()).toISOString();
  await db.insert(users).values(
    seedUsers.map((user) => ({
      ...user,
      createdAt: timestamp,
      updatedAt: timestamp,
    })),
  );
}

export async function seedDatabase(db: PgliteDatabase) {
  await db.execute(
    sql`TRUNCATE declarations, checkins, pledges, reports, report_comments, activity, meta, "user", session, account RESTART IDENTITY`,
  );
  await db.insert(meta).values({ key: 'offsetDays', value: '0' });
  await insertSeedUsers(db);
  const now = new Date(Date.now()).toISOString().slice(0, 10);
  const { records, entries } = seedData(now);
  for (const record of records.reverse()) await insertRecord(db, record);
  await db.insert(activity).values(entries);
  return { now };
}

export async function readRecords(db: PgliteDatabase, condition: SQL) {
  const { position, ...columns } = getTableColumns(declarations);
  const rows = await db
    .select(columns)
    .from(declarations)
    .where(condition)
    .orderBy(desc(position));
  const records = new Map<string, DeclarationRecord>();
  for (const { goalType, goalValue, ...row } of rows) {
    records.set(row.id, {
      ...row,
      goal: { type: goalType, value: goalValue },
      checkins: [],
      pledges: [],
      reports: [],
    });
  }
  if (!records.size) return [];
  const keys = await db
    .select(getTableColumns(checkins))
    .from(checkins)
    .innerJoin(declarations, eq(checkins.declarationId, declarations.id))
    .where(condition)
    .orderBy(checkins.id);
  for (const { declarationId, periodKey } of keys)
    records.get(declarationId)!.checkins.push(periodKey);
  const gifts = await db
    .select(getTableColumns(pledges))
    .from(pledges)
    .innerJoin(declarations, eq(pledges.declarationId, declarations.id))
    .where(condition)
    .orderBy(pledges.id);
  for (const { declarationId, supporter, amount, at } of gifts)
    records.get(declarationId)!.pledges.push({ supporter, amount, at });
  const updates = await db
    .select({ report: reports, comment: reportComments })
    .from(reports)
    .innerJoin(declarations, eq(reports.declarationId, declarations.id))
    .leftJoin(reportComments, eq(reportComments.reportId, reports.id))
    .where(condition)
    .orderBy(
      desc(reports.at),
      desc(reports.id),
      reportComments.at,
      reportComments.id,
    );
  const byId = new Map<number, ProgressReport>();
  for (const {
    report: { declarationId, id, body, at },
    comment,
  } of updates) {
    let report = byId.get(id);
    if (!report) {
      report = { id, body, at, comments: [] };
      byId.set(id, report);
      records.get(declarationId)!.reports.push(report);
    }
    if (comment)
      report.comments.push({
        id: comment.id,
        author: comment.author,
        body: comment.body,
        at: comment.at,
      });
  }
  return [...records.values()];
}
