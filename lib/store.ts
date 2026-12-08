import { randomUUID } from 'node:crypto';
import { and, desc, eq, getTableColumns, or } from 'drizzle-orm';
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import { getDb } from './db/client';
import { InvalidInput } from './errors';
import { readRecords, insertRecord, seedDatabase } from './db/records';
import {
  activity,
  checkins,
  declarations,
  meta,
  pledges,
  reports,
  reportComments,
  users,
} from './db/schema';
import { activityEntry, dayMs, describe, periodStart } from './domain';
import {
  TAGS,
  type ActivityEntry,
  type Badge,
  type CreateDeclarationInput,
  type DeclarationList,
  type DeclarationRecord,
  type Pledge,
  type PledgeInput,
  type Stats,
  type SessionUser,
  type Tag,
  type UserProfile,
  type WitnessInput,
} from './types';
export { TAGS, InvalidInput };
type Raw<Input> = { [Key in keyof Input]?: unknown };
const maxTargets = { daily: 3, weekly: 7, monthly: 30 };
const defaultGoals = { daily: 30, weekly: 12, monthly: 6 };
const isPublic = eq(declarations.visibility, 'public');

async function transaction<Result>(
  operation: (db: PgliteDatabase) => Promise<Result>,
) {
  return (await getDb()).transaction(operation);
}
async function offsetDays(db: PgliteDatabase) {
  const [row] = await db.select().from(meta).where(eq(meta.key, 'offsetDays'));
  return Number(row.value);
}
function timestampAt(offset: number) {
  return new Date(Date.now() + offset * dayMs).toISOString();
}
function clockAt(offset: number) {
  return timestampAt(offset).slice(0, 10);
}
async function readClock(db: PgliteDatabase) {
  return clockAt(await offsetDays(db));
}
export async function getClock() {
  return readClock(await getDb());
}

async function withRecord<Result>(
  id: string,
  operation: (
    db: PgliteDatabase,
    record: DeclarationRecord,
    now: string,
    timestamp: string,
  ) => Promise<Result> | Result,
) {
  return transaction(async (db) => {
    const [record] = await readRecords(db, eq(declarations.id, id));
    if (!record) return null;
    const timestamp = timestampAt(await offsetDays(db));
    return operation(db, record, timestamp.slice(0, 10), timestamp);
  });
}
export async function getDeclaration(id: string, viewerUserId?: string) {
  return withRecord(id, (db, record, now) =>
    record.visibility === 'private' &&
    (!viewerUserId || record.userId !== viewerUserId)
      ? null
      : describe(record, now, true),
  );
}
export async function listDeclarations(
  viewerUserId?: string,
): Promise<DeclarationList> {
  return transaction(async (db) => {
    const now = await readClock(db);
    const records = await readRecords(
      db,
      (viewerUserId && or(isPublic, eq(declarations.userId, viewerUserId))) ||
        isPublic,
    );
    return {
      now,
      availableTags: TAGS,
      declarations: records.map((record) => describe(record, now)),
    };
  });
}
export async function getProfile(userId: string): Promise<UserProfile | null> {
  return transaction(async (db) => {
    const [user] = await db
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(eq(users.id, userId));
    if (!user) return null;

    const now = await readClock(db);
    const records = await readRecords(
      db,
      and(eq(declarations.userId, userId), isPublic)!,
    );
    const summaries = records.map((record) => describe(record, now));
    const badges = new Map<string, Badge>();
    const profile: UserProfile = {
      user,
      declarationCount: summaries.length,
      achievedCount: 0,
      activeCount: 0,
      longestStreak: 0,
      totalPledged: 0,
      badges: [],
      declarations: summaries,
    };
    for (const summary of summaries) {
      if (summary.goalAchieved) profile.achievedCount++;
      if (summary.streak > 0) profile.activeCount++;
      profile.longestStreak = Math.max(
        profile.longestStreak,
        summary.longestStreak,
      );
      profile.totalPledged += summary.pledgeTotal;
      for (const badge of summary.badges) badges.set(badge.label, badge);
    }
    profile.badges = [...badges.values()];
    return profile;
  });
}
export async function getActivity(limit: number | string = 30) {
  const size = Math.trunc(Number(limit));
  const count = Number.isNaN(size) ? 30 : Math.min(100, Math.max(1, size));
  return transaction(async (db) => {
    const now = await readClock(db);
    const rows = await db
      .select(getTableColumns(activity))
      .from(activity)
      .innerJoin(declarations, eq(activity.declarationId, declarations.id))
      .where(isPublic)
      .orderBy(desc(activity.seq))
      .limit(count);
    return {
      now,
      activity: rows.map(
        ({
          type,
          completed,
          body,
          witness,
          supporter,
          amount,
          ...entry
        }): ActivityEntry => {
          switch (type) {
            case 'report':
              return { ...entry, type, body: body! };
            case 'checkin':
              return { ...entry, type, completed: completed! };
            case 'witness':
              return { ...entry, type, witness: witness! };
            case 'pledge':
              return { ...entry, type, supporter: supporter!, amount: amount! };
            default:
              return { ...entry, type };
          }
        },
      ),
    };
  });
}
export async function getStats() {
  const { now, records } = await transaction(async (db) => {
    const now = await readClock(db);
    const records = (await readRecords(db, isPublic)).map((record) =>
      describe(record, now),
    );
    return { now, records };
  });
  const today = new Date(now);
  const daysThisWeek =
    (today.getTime() - periodStart(today, 'weekly').getTime()) / dayMs + 1;
  const daysThisMonth = today.getUTCDate();
  const totalDeclarations = records.length;
  const stats: Stats = {
    now,
    totalDeclarations,
    currentPeriodDone: 0,
    currentPeriodRate: 0,
    activeStreaks: 0,
    topStreak: null,
    totalCheckins: 0,
    totalCheers: 0,
    totalPledged: 0,
    achievedCount: 0,
    streakDistribution: ['0', '1〜3', '4〜9', '10以上'].map((label) => ({
      label,
      count: 0,
    })),
    perfectThisWeek: 0,
    perfectThisMonth: 0,
  };
  for (const {
    author,
    text,
    cadence,
    currentPeriodDone,
    streak,
    total,
    cheers,
    pledgeTotal,
    goalAchieved,
  } of records) {
    stats.totalPledged += pledgeTotal;
    if (goalAchieved) stats.achievedCount++;
    if (currentPeriodDone) stats.currentPeriodDone++;
    if (streak > 0) stats.activeStreaks++;
    if (!stats.topStreak || streak > stats.topStreak.streak)
      stats.topStreak = { author, text, streak, cadence };
    stats.totalCheckins += total;
    stats.totalCheers += cheers;
    stats.streakDistribution[
      streak === 0 ? 0 : streak <= 3 ? 1 : streak <= 9 ? 2 : 3
    ].count++;
    if (cadence === 'daily' && currentPeriodDone) {
      if (streak >= daysThisWeek) stats.perfectThisWeek++;
      if (streak >= daysThisMonth) stats.perfectThisMonth++;
    }
  }
  if (totalDeclarations)
    stats.currentPeriodRate =
      Math.round((stats.currentPeriodDone / totalDeclarations) * 1000) / 10;
  return stats;
}

function witnessName(value: unknown) {
  if (value == null) return null;
  if (typeof value !== 'string' || Array.from(value.trim()).length > 50) {
    throw new InvalidInput('証人の名前は1〜50文字で入力してください。');
  }
  return value.trim() || null;
}

function validateVisibility(value: unknown) {
  if (value !== 'public' && value !== 'limited' && value !== 'private')
    throw new InvalidInput('公開範囲を確認してください。');
  return value;
}

export async function setVisibility(
  id: string,
  input: { visibility?: unknown },
) {
  return withRecord(id, async (db, record, now) => {
    const visibility = validateVisibility(input?.visibility);
    await db
      .update(declarations)
      .set({ visibility })
      .where(eq(declarations.id, id));
    return describe({ ...record, visibility }, now);
  });
}

export async function createDeclaration(
  input: Raw<CreateDeclarationInput>,
  user: Pick<SessionUser, 'id' | 'name'>,
) {
  const { text, cadence } = input ?? {};
  if (
    typeof text !== 'string' ||
    !text.trim() ||
    (cadence !== 'daily' && cadence !== 'weekly' && cadence !== 'monthly')
  ) {
    throw new InvalidInput('宣言文と頻度を確認してください。');
  }
  const {
    target = 1,
    goalType = 'streak',
    goalValue = defaultGoals[cadence],
    tags = [],
    visibility = 'public',
  } = input;
  if (
    !Array.isArray(tags) ||
    tags.length > 3 ||
    new Set(tags).size !== tags.length ||
    !Array.from<unknown>(tags).every((tag): tag is Tag =>
      TAGS.some((candidate) => candidate === tag),
    )
  ) {
    throw new InvalidInput('タグは候補から重複なく3つまで選んでください。');
  }
  if (
    typeof target !== 'number' ||
    !Number.isInteger(target) ||
    target < 1 ||
    target > maxTargets[cadence]
  ) {
    throw new InvalidInput(
      `1周期の目標回数は1〜${maxTargets[cadence]}の整数で指定してください。`,
    );
  }
  if (goalType !== 'streak' && goalType !== 'total')
    throw new InvalidInput('ゴールの種類を確認してください。');
  const max = goalType === 'streak' ? 1000 : 10000;
  if (
    typeof goalValue !== 'number' ||
    !Number.isInteger(goalValue) ||
    goalValue < 1 ||
    goalValue > max
  )
    throw new InvalidInput(`目標値は1〜${max}の整数で指定してください。`);
  return transaction(async (db) => {
    const now = await readClock(db);
    const record: DeclarationRecord = {
      id: randomUUID(),
      visibility: validateVisibility(visibility),
      author: user.name,
      userId: user.id,
      text: text.trim(),
      cadence,
      target,
      createdAt: now,
      checkins: [],
      cheers: 0,
      tags: [...tags],
      witness: witnessName(input.witness),
      witnessCheers: 0,
      goal: { type: goalType, value: goalValue },
      pledges: [],
      reports: [],
    };
    await insertRecord(db, record);
    await db
      .insert(activity)
      .values(activityEntry(record, now, { type: 'created' }));
    return describe(record, now);
  });
}
function postBody(input: Raw<{ body: string }>, limit: number) {
  const body = typeof input?.body === 'string' ? input.body.trim() : '';
  if (!body || Array.from(body).length > limit)
    throw new InvalidInput(`本文は1〜${limit}文字で入力してください。`);
  return body;
}

export async function addReport(
  id: string,
  user: Pick<SessionUser, 'id' | 'name'>,
  input: Raw<{ body: string }>,
) {
  return withRecord(id, async (db, record, now, at) => {
    if (record.userId !== user.id)
      throw new InvalidInput('中間報告は宣言者本人のみ投稿できます');
    const body = postBody(input, 500);
    const [report] = await db
      .insert(reports)
      .values({ declarationId: id, body, at })
      .returning({ id: reports.id });
    record.reports.unshift({ ...report, body, at, comments: [] });
    await db
      .insert(activity)
      .values(activityEntry(record, now, { type: 'report', body }));
    return describe(record, now, true);
  });
}

export async function addReportComment(
  id: string,
  reportId: number,
  user: Pick<SessionUser, 'id' | 'name'>,
  input: Raw<{ body: string }>,
) {
  return withRecord(id, async (db, record, now, at) => {
    const report = record.reports.find((entry) => entry.id === reportId);
    if (!report) return null;
    const comment = { author: user.name, body: postBody(input, 200), at };
    const [row] = await db
      .insert(reportComments)
      .values({ reportId, ...comment })
      .returning({ id: reportComments.id });
    report.comments.push({ ...row, ...comment });
    return describe(record, now, true);
  });
}

export async function addCheckin(id: string) {
  return withRecord(id, async (db, record, now) => {
    const before = describe(record, now);
    if (before.currentPeriodDone) return before;
    await db
      .insert(checkins)
      .values({ declarationId: id, periodKey: before.currentPeriodKey });
    record.checkins.push(before.currentPeriodKey);
    const after = describe(record, now);
    await db.insert(activity).values(
      activityEntry(record, now, {
        type: 'checkin',
        completed: after.currentPeriodDone,
      }),
    );
    if (!before.goalAchieved && after.goalAchieved)
      await db
        .insert(activity)
        .values(activityEntry(record, now, { type: 'goal' }));
    return after;
  });
}
export async function addCheer(id: string) {
  return withRecord(id, async (db, record, now) => {
    record.cheers++;
    await db
      .update(declarations)
      .set({ cheers: record.cheers })
      .where(eq(declarations.id, id));
    return describe(record, now);
  });
}
export async function setWitness(id: string, input: Raw<WitnessInput>) {
  return withRecord(id, async (db, record, now) => {
    record.witness = witnessName(input?.witness);
    await db
      .update(declarations)
      .set({ witness: record.witness })
      .where(eq(declarations.id, id));
    return describe(record, now);
  });
}
export async function addWitnessCheer(id: string) {
  return withRecord(id, async (db, record, now) => {
    if (!record.witness) throw new InvalidInput('証人が設定されていません');
    record.witnessCheers++;
    await db
      .update(declarations)
      .set({ witnessCheers: record.witnessCheers })
      .where(eq(declarations.id, id));
    await db.insert(activity).values(
      activityEntry(record, now, {
        type: 'witness',
        witness: record.witness,
      }),
    );
    return describe(record, now);
  });
}
export async function addPledge(id: string, input: Raw<PledgeInput>) {
  return withRecord(id, async (db, record, now) => {
    const { supporter, amount } = input ?? {};
    if (
      typeof supporter !== 'string' ||
      !supporter.trim() ||
      Array.from(supporter.trim()).length > 50
    ) {
      throw new InvalidInput('応援する方の名前は1〜50文字で入力してください。');
    }
    if (typeof amount !== 'number' || ![100, 500, 1000].includes(amount))
      throw new InvalidInput(
        '応援金額は100円・500円・1,000円から選んでください。',
      );
    const pledge: Pledge = { supporter: supporter.trim(), amount, at: now };
    await db.insert(pledges).values({ declarationId: id, ...pledge });
    record.pledges.push(pledge);
    await db
      .insert(activity)
      .values(activityEntry(record, now, { type: 'pledge', ...pledge }));
    return describe(record, now);
  });
}
export async function advanceClock(days: unknown) {
  return transaction(async (db) => {
    const offset = await offsetDays(db);
    if (
      typeof days !== 'number' ||
      !Number.isSafeInteger(days) ||
      days < 0 ||
      Date.now() + (offset + days) * dayMs >= Date.UTC(10000, 0)
    ) {
      throw new InvalidInput(
        '日数は有効な範囲の0以上の整数で指定してください。',
      );
    }
    await db
      .update(meta)
      .set({ value: String(offset + days) })
      .where(eq(meta.key, 'offsetDays'));
    return { now: clockAt(offset + days) };
  });
}
export async function resetAll() {
  return transaction(seedDatabase);
}
