import {
  and,
  desc,
  eq,
  getTableColumns,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  max,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import { activityEntry, seedData } from '../domain';
import { seedUsers } from '../seed';
import type {
  ActivityEntry,
  DeclarationRecord,
  PauseRecord,
  ProgressReport,
  ReservedMessage,
  TeamSummary,
  UnansweredQuestion,
} from '../types';
import {
  activity,
  checkins,
  declarations,
  meta,
  pledges,
  pauses,
  questions,
  reports,
  reportComments,
  reservedMessages,
  teams,
  teamMembers,
  users,
} from './schema';

export async function readTeams(
  db: PgliteDatabase,
  filter: { teamId?: string; userId?: string } = {},
) {
  const rows = await db
    .select({
      id: teams.id,
      name: teams.name,
      ownerId: teams.ownerId,
      member: { id: users.id, name: users.name },
    })
    .from(teams)
    .innerJoin(teamMembers, eq(teamMembers.teamId, teams.id))
    .innerJoin(users, eq(users.id, teamMembers.userId))
    .where(
      and(
        filter.teamId !== undefined ? eq(teams.id, filter.teamId) : undefined,
        filter.userId !== undefined
          ? inArray(
              teams.id,
              db
                .select({ id: teamMembers.teamId })
                .from(teamMembers)
                .where(eq(teamMembers.userId, filter.userId)),
            )
          : undefined,
      ),
    )
    .orderBy(desc(teams.createdAt), teams.id, users.name, users.id);
  const summaries = new Map<string, TeamSummary>();
  for (const { member, ...team } of rows) {
    const summary: TeamSummary = summaries.get(team.id) ?? {
      ...team,
      members: [],
      memberCount: 0,
    };
    summary.memberCount = summary.members.push(member);
    summaries.set(team.id, summary);
  }
  return [...summaries.values()];
}

export async function addTeamMember(
  db: PgliteDatabase,
  teamId: string,
  userId: string,
) {
  await db.insert(teamMembers).values({ teamId, userId }).onConflictDoNothing();
}

export async function insertTeam(
  db: PgliteDatabase,
  team: typeof teams.$inferInsert,
) {
  await db.insert(teams).values(team);
  await addTeamMember(db, team.id, team.ownerId);
}

function ownedDraft(id: string, userId: string) {
  return and(
    eq(declarations.id, id),
    eq(declarations.userId, userId),
    eq(declarations.draft, true),
  );
}

export async function publishDraftRecord(
  db: PgliteDatabase,
  id: string,
  userId: string,
  now: string,
) {
  const [updated] = await db
    .update(declarations)
    .set({ draft: false, createdAt: now })
    .where(ownedDraft(id, userId))
    .returning({ id: declarations.id });
  if (!updated) return null;
  const [record] = await readRecords(db, eq(declarations.id, id));
  await recordPublication(db, record, now);
  return record;
}

export async function deleteDraftRecord(
  db: PgliteDatabase,
  id: string,
  userId: string,
) {
  const [removed] = await db
    .delete(declarations)
    .where(ownedDraft(id, userId))
    .returning({ id: declarations.id });
  return removed ?? null;
}

export async function updatePledgeGoal(
  db: PgliteDatabase,
  id: string,
  pledgeGoal: number | null,
) {
  await db
    .update(declarations)
    .set({ pledgeGoal })
    .where(eq(declarations.id, id));
}

export async function updateDeadline(
  db: PgliteDatabase,
  id: string,
  deadline: string | null,
) {
  await db
    .update(declarations)
    .set({ deadline })
    .where(eq(declarations.id, id));
}

export async function recordApproval(
  db: PgliteDatabase,
  record: DeclarationRecord,
  now: string,
  witness: string,
) {
  await db
    .update(declarations)
    .set({ approvedAt: now })
    .where(eq(declarations.id, record.id));
  await db
    .insert(activity)
    .values(activityEntry(record, now, { type: 'approved', witness }));
}

export async function insertReservation(
  db: PgliteDatabase,
  record: DeclarationRecord,
  now: string,
  message: ReservedMessage,
) {
  await db
    .insert(reservedMessages)
    .values({ declarationId: record.id, ...message });
  await db.insert(activity).values(
    activityEntry(record, now, {
      type: 'reserve',
      supporter: message.supporter,
    }),
  );
}

export async function insertPause(
  db: PgliteDatabase,
  declarationId: string,
  pause: Omit<PauseRecord, 'id'>,
) {
  const [row] = await db
    .insert(pauses)
    .values({ declarationId, ...pause })
    .returning({ id: pauses.id });
  return { ...row, ...pause };
}

export async function updatePause(
  db: PgliteDatabase,
  pause: PauseRecord,
  changes: Partial<
    Pick<PauseRecord, 'status' | 'decidedAt' | 'decidedBy' | 'to'>
  >,
) {
  await db.update(pauses).set(changes).where(eq(pauses.id, pause.id));
  Object.assign(pause, changes);
}

export function recordPublication(
  db: PgliteDatabase,
  record: DeclarationRecord,
  at: string,
) {
  return db.insert(activity).values({
    at,
    declarationId: record.id,
    text: record.text,
    author: record.author,
    type:
      (record.relayOrder ?? 0) > 1
        ? 'relay'
        : record.predecessorId
          ? 'sequel'
          : 'created',
  });
}

export async function readLineage(
  db: PgliteDatabase,
  record: DeclarationRecord,
  visible: SQL,
) {
  const rows = await db
    .select({ id: declarations.id, text: declarations.text })
    .from(declarations)
    .where(
      and(
        visible,
        or(
          record.predecessorId
            ? eq(declarations.id, record.predecessorId)
            : undefined,
          eq(declarations.predecessorId, record.id),
        ),
      ),
    )
    .orderBy(desc(declarations.position));
  return {
    predecessor: rows.find((row) => row.id === record.predecessorId) ?? null,
    sequels: rows.filter((row) => row.id !== record.predecessorId),
  };
}

export async function nextRelayLeg(
  db: PgliteDatabase,
  source: DeclarationRecord,
) {
  const relayId = source.relayId ?? source.id;
  if (!source.relayId) {
    await db
      .update(declarations)
      .set({ relayId, relayOrder: 1 })
      .where(eq(declarations.id, source.id));
  }
  const [chain] = await db
    .select({ last: max(declarations.relayOrder) })
    .from(declarations)
    .where(eq(declarations.relayId, relayId));
  return { relayId, relayOrder: chain.last! + 1 };
}

export async function insertRecord(
  db: PgliteDatabase,
  record: DeclarationRecord,
  relayFromId?: string,
) {
  const {
    checkins: keys,
    pauses: breaks,
    pledges: gifts,
    reservedMessages: reservations,
    reports: updates,
    questions: entries,
    goal,
    ...row
  } = record;
  await db.insert(declarations).values({
    ...row,
    relayFromId,
    goalType: goal.type,
    goalValue: goal.value,
  });
  if (keys.length)
    await db
      .insert(checkins)
      .values(keys.map((periodKey) => ({ declarationId: row.id, periodKey })));
  if (breaks.length)
    await db
      .insert(pauses)
      .values(breaks.map((pause) => ({ ...pause, declarationId: row.id })));
  if (gifts.length)
    await db
      .insert(pledges)
      .values(gifts.map((gift) => ({ declarationId: row.id, ...gift })));
  if (reservations.length)
    await db
      .insert(reservedMessages)
      .values(
        reservations.map((message) => ({ declarationId: row.id, ...message })),
      );
  if (entries.length)
    await db.insert(questions).values(
      entries.map(({ askerUserId, asker, body, at, answer, answeredAt }) => ({
        declarationId: row.id,
        askerUserId,
        asker,
        body,
        at,
        answer,
        answeredAt,
      })),
    );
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
    sql`TRUNCATE teams, team_members, declarations, watches, checkins, pauses, pledges, reserved_messages, reports, report_comments, questions, activity, meta, "user", session, account RESTART IDENTITY`,
  );
  await db.insert(meta).values({ key: 'offsetDays', value: '0' });
  await insertSeedUsers(db);
  const now = new Date(Date.now()).toISOString().slice(0, 10);
  const { records, entries } = seedData(now);
  for (const record of records.reverse()) await insertRecord(db, record);
  await db.insert(activity).values(entries);
  return { now };
}

export async function readActivity(
  db: PgliteDatabase,
  condition: SQL,
  limit: number | string,
) {
  const size = Math.trunc(Number(limit));
  const count = Number.isNaN(size) ? 30 : Math.min(100, Math.max(1, size));
  const predecessor = alias(declarations, 'predecessor');
  const relaySource = alias(declarations, 'relay_source');
  const rows = await db
    .select({
      ...getTableColumns(activity),
      predecessorText: predecessor.text,
      fromName: relaySource.author,
      sourceText: relaySource.text,
    })
    .from(activity)
    .innerJoin(declarations, eq(activity.declarationId, declarations.id))
    .leftJoin(
      relaySource,
      and(
        eq(relaySource.id, declarations.relayFromId),
        eq(relaySource.visibility, 'public'),
        eq(relaySource.draft, false),
      ),
    )
    .leftJoin(
      predecessor,
      and(
        eq(predecessor.id, declarations.predecessorId),
        eq(predecessor.visibility, 'public'),
        eq(predecessor.draft, false),
      ),
    )
    .where(condition)
    .orderBy(desc(activity.seq))
    .limit(count);
  return rows.map(
    ({
      type,
      completed,
      approved,
      predecessorText,
      fromName,
      sourceText,
      body,
      witness,
      supporter,
      amount,
      ...entry
    }): ActivityEntry => {
      switch (type) {
        case 'pause-decided':
          return { ...entry, type, approved: approved! };
        case 'relay':
          return {
            ...entry,
            type,
            fromName: fromName ?? '',
            sourceText: sourceText ?? '',
          };
        case 'sequel':
          return { ...entry, type, predecessorText: predecessorText ?? '' };
        case 'reserve':
          return { ...entry, type, supporter: supporter! };
        case 'report':
          return { ...entry, type, body: body! };
        case 'checkin':
          return { ...entry, type, completed: completed! };
        case 'witness':
          return { ...entry, type, witness: witness!, comment: body };
        case 'approved':
          return { ...entry, type, witness: witness! };
        case 'pledge':
          return {
            ...entry,
            type,
            supporter: supporter!,
            amount: amount!,
            comment: body,
          };
        default:
          return { ...entry, type };
      }
    },
  );
}

export function readReviewEvents(
  db: PgliteDatabase,
  condition: SQL,
  start: string,
  nextMonth: string,
  weekCutoff: string,
) {
  return db
    .select({
      id: declarations.id,
      text: declarations.text,
      at: activity.at,
      type: activity.type,
    })
    .from(activity)
    .innerJoin(declarations, eq(declarations.id, activity.declarationId))
    .where(
      and(
        condition,
        gte(activity.at, start),
        or(
          and(
            lt(activity.at, nextMonth),
            or(
              eq(activity.type, 'approved'),
              and(
                eq(activity.type, 'goal'),
                eq(declarations.requiresApproval, false),
              ),
            ),
          ),
          and(
            lt(activity.at, weekCutoff),
            eq(activity.type, 'checkin'),
            eq(declarations.cadence, 'weekly'),
          ),
        ),
      ),
    )
    .orderBy(desc(activity.at), desc(activity.seq));
}

export async function readWitnessComments(db: PgliteDatabase, id: string) {
  const rows = await db
    .select({
      witness: activity.witness,
      comment: activity.body,
      at: activity.at,
    })
    .from(activity)
    .where(
      and(
        eq(activity.declarationId, id),
        eq(activity.type, 'witness'),
        isNotNull(activity.body),
      ),
    )
    .orderBy(desc(activity.seq))
    .limit(10);
  return rows.map(({ witness, comment, at }) => ({
    witness: witness!,
    comment: comment!,
    at,
  }));
}

export function readUnanswered(
  db: PgliteDatabase,
  userId: string,
): Promise<UnansweredQuestion[]> {
  return db
    .select({
      id: questions.id,
      asker: questions.asker,
      body: questions.body,
      at: questions.at,
      answer: questions.answer,
      answeredAt: questions.answeredAt,
      declarationId: declarations.id,
      declarationText: declarations.text,
    })
    .from(questions)
    .innerJoin(declarations, eq(questions.declarationId, declarations.id))
    .where(and(eq(declarations.userId, userId), isNull(questions.answer)))
    .orderBy(desc(questions.at), desc(questions.id));
}

function omitColumns<Columns, Key extends keyof Columns>(
  columns: Columns,
  ...keys: Key[]
): Omit<Columns, Key> {
  const selected = { ...columns };
  for (const key of keys) delete selected[key];
  return selected;
}

export async function readRecords(
  db: PgliteDatabase,
  condition: SQL,
  orderBy = desc(declarations.position),
) {
  const columns = omitColumns(
    getTableColumns(declarations),
    'position',
    'relayFromId',
  );
  const rows = await db
    .select({ ...columns, teamName: teams.name })
    .from(declarations)
    .leftJoin(teams, eq(declarations.teamId, teams.id))
    .where(condition)
    .orderBy(orderBy);
  const records = new Map<string, DeclarationRecord>();
  for (const { goalType, goalValue, ...row } of rows) {
    records.set(row.id, {
      ...row,
      goal: { type: goalType, value: goalValue },
      checkins: [],
      pauses: [],
      pledges: [],
      reservedMessages: [],
      reports: [],
      questions: [],
    });
  }
  if (!records.size) return [];
  const pauseRows = await db
    .select(getTableColumns(pauses))
    .from(pauses)
    .innerJoin(declarations, eq(pauses.declarationId, declarations.id))
    .where(condition)
    .orderBy(desc(pauses.id));
  for (const { declarationId, ...pause } of pauseRows)
    records.get(declarationId)!.pauses.push(pause);
  const reservations = await db
    .select(getTableColumns(reservedMessages))
    .from(reservedMessages)
    .innerJoin(
      declarations,
      eq(reservedMessages.declarationId, declarations.id),
    )
    .where(condition)
    .orderBy(reservedMessages.id);
  for (const { declarationId, supporter, body, at } of reservations)
    records.get(declarationId)!.reservedMessages.push({ supporter, body, at });
  const entries = await db
    .select(getTableColumns(questions))
    .from(questions)
    .innerJoin(declarations, eq(questions.declarationId, declarations.id))
    .where(condition)
    .orderBy(questions.at, questions.id);
  for (const { declarationId, ...question } of entries)
    records.get(declarationId)!.questions.push(question);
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
  for (const { declarationId, supporter, amount, comment, at } of gifts)
    records
      .get(declarationId)!
      .pledges.push({ supporter, amount, comment, at });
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
