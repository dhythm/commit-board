import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, inArray, isNull, lte, ne, or } from 'drizzle-orm';
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import { getDb } from './db/client';
import { InvalidInput } from './errors';
import {
  addTeamMember,
  insertTeam,
  insertPause,
  updatePause,
  readTeams,
  deleteDraftRecord,
  publishDraftRecord,
  readActivity,
  readLineage,
  recordPublication,
  recordApproval,
  readRecords,
  readReviewEvents,
  readUnanswered,
  readWitnessComments,
  insertRecord,
  nextRelayLeg,
  insertReservation,
  updateDeadline,
  updatePledgeGoal,
  seedDatabase,
} from './db/records';
import {
  activity,
  checkins,
  declarations,
  meta,
  pledges,
  questions,
  reports,
  reportComments,
  users,
  watches,
} from './db/schema';
import {
  activityEntry,
  dayMs,
  describe,
  periodStart,
  periodKey,
  weeklyPeriodStart,
  pauseDays,
} from './domain';
import {
  TAGS,
  pauseLimits,
  type Badge,
  type CreateDeclarationInput,
  type DeclarationList,
  type DeclarationRecord,
  type MonthlyReview,
  type Pledge,
  type PledgeInput,
  type Stats,
  type SessionUser,
  type Tag,
  type TeamDetail,
  type TeamSummary,
  type UserProfile,
  type WitnessInput,
} from './types';
export { TAGS, InvalidInput };
type Raw<Input> = { [Key in keyof Input]?: unknown };
const maxTargets = { daily: 3, weekly: 7, monthly: 30 };
const defaultGoals = { daily: 30, weekly: 12, monthly: 6 };
const published = eq(declarations.draft, false);
const isPublic = and(published, eq(declarations.visibility, 'public'))!;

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

export function getMonthlyReview(
  userId: string,
  month: string | null,
  now?: string,
): Promise<MonthlyReview> {
  return transaction(async (db) => {
    const current = (now ?? (await readClock(db))).slice(0, 7);
    const selected = month ?? current;
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(selected) || selected > current)
      throw new InvalidInput('対象月は今月以前の YYYY-MM で指定してください。');
    const start = `${selected}-01`;
    const next = periodStart(start, 'monthly', 1);
    const end = periodStart(next, 'daily', -1).toISOString().slice(0, 10);
    const eligible = and(
      published,
      eq(declarations.userId, userId),
      lte(declarations.createdAt, end),
    )!;
    const records = await readRecords(db, eligible);
    const events = await readReviewEvents(
      db,
      eligible,
      start,
      next.toISOString().slice(0, 10),
      periodStart(end, 'weekly', 1).toISOString().slice(0, 10),
    );
    const weeklyDates = new Map<string, string[]>();
    const achieved: MonthlyReview['achieved'] = [];
    const confirmedIds = new Set<string>();
    for (const { id, text, at, type } of events) {
      if (type === 'checkin') {
        const key = `${id}:${periodKey(new Date(at), 'weekly')}`;
        const dates = weeklyDates.get(key) ?? [];
        dates.push(at.slice(0, 10));
        weeklyDates.set(key, dates);
      } else if (!confirmedIds.has(id)) {
        achieved.push({ id, text, at });
        confirmedIds.add(id);
      }
    }
    let ongoingAtMonthEnd = 0;
    let totalCheckins = 0;
    const perDeclaration: MonthlyReview['perDeclaration'] = [];
    for (const record of records) {
      let count = 0;
      const checkins = record.checkins.filter((key) => {
        const date =
          record.cadence === 'weekly'
            ? (weeklyDates.get(`${record.id}:${key}`)?.pop() ??
              weeklyPeriodStart(key).toISOString().slice(0, 10))
            : record.cadence === 'monthly'
              ? `${key}-01`
              : key;
        if (date >= start && date <= end) count++;
        return date <= end;
      });
      if (describe({ ...record, checkins }, end).streak > 0)
        ongoingAtMonthEnd++;
      totalCheckins += count;
      perDeclaration.push({ id: record.id, text: record.text, count });
    }
    perDeclaration.sort((first, second) => second.count - first.count);
    return {
      month: selected,
      totalCheckins,
      activeDeclarations: perDeclaration.filter(({ count }) => count > 0)
        .length,
      achieved,
      perDeclaration,
      ongoingAtMonthEnd,
    };
  });
}

async function withRecord<Result>(
  id: string,
  operation: (
    db: PgliteDatabase,
    record: DeclarationRecord,
    now: string,
    timestamp: string,
  ) => Promise<Result> | Result,
  condition = published,
) {
  return transaction(async (db) => {
    const [record] = await readRecords(
      db,
      and(eq(declarations.id, id), condition)!,
    );
    if (!record) return null;
    const timestamp = timestampAt(await offsetDays(db));
    return operation(db, record, timestamp.slice(0, 10), timestamp);
  });
}
function canView(record: DeclarationRecord, viewerUserId?: string) {
  return record.visibility !== 'private' || record.userId === viewerUserId;
}
export async function getDeclaration(id: string, viewerUserId?: string) {
  const visible = or(
    and(published, ne(declarations.visibility, 'private')),
    viewerUserId ? eq(declarations.userId, viewerUserId) : undefined,
  )!;
  return withRecord(
    id,
    async (db, record, now) => {
      const declarationWatch = eq(watches.declarationId, id);
      const watcherCount = await db.$count(watches, declarationWatch);
      const watching = Boolean(
        viewerUserId &&
        watcherCount &&
        (await db.$count(
          watches,
          and(declarationWatch, eq(watches.userId, viewerUserId)),
        )),
      );
      const witnessComments = await readWitnessComments(db, id);
      const detail = describe(record, now, true);
      let confirmedDate = null;
      if (detail.confirmed) {
        confirmedDate =
          record.approvedAt ??
          (record.cadence === 'daily' ? detail.goalAchievedAt : null);
        if (!confirmedDate) {
          const [goal] = await db
            .select({ at: activity.at })
            .from(activity)
            .where(
              and(eq(activity.declarationId, id), eq(activity.type, 'goal')),
            )
            .orderBy(asc(activity.at))
            .limit(1);
          confirmedDate = goal?.at.slice(0, 10) ?? null;
        }
      }
      const legs = record.relayId
        ? await readRecords(
            db,
            and(eq(declarations.relayId, record.relayId), visible)!,
            asc(declarations.relayOrder),
          )
        : [];
      return {
        ...detail,
        confirmedDate,
        ...(await readLineage(db, record, visible)),
        relayLegs: legs.map((leg) => ({
          id: leg.id,
          text: leg.text,
          name: leg.author,
          order: leg.relayOrder!,
          confirmed: describe(leg, now).confirmed,
        })),
        watching,
        watcherCount,
        witnessComments,
      };
    },
    visible,
  );
}
export async function toggleWatch(id: string, user: Pick<SessionUser, 'id'>) {
  return withRecord(id, async (db, record, _now, createdAt) => {
    if (!canView(record, user.id)) return null;
    if (record.userId === user.id)
      throw new InvalidInput('自分の宣言はウォッチできません');
    const removed = await db
      .delete(watches)
      .where(and(eq(watches.declarationId, id), eq(watches.userId, user.id)))
      .returning({ id: watches.declarationId });
    if (removed.length) return { watching: false };
    await db
      .insert(watches)
      .values({ declarationId: id, userId: user.id, createdAt });
    return { watching: true };
  });
}
function visibleWatches(db: PgliteDatabase, userId: string) {
  return db
    .select({ id: watches.declarationId })
    .from(watches)
    .innerJoin(declarations, eq(declarations.id, watches.declarationId))
    .where(
      and(
        published,
        eq(watches.userId, userId),
        ne(declarations.visibility, 'private'),
      ),
    );
}
export async function listWatched(userId: string) {
  return transaction(async (db) => {
    const ordered = await visibleWatches(db, userId).orderBy(
      desc(watches.createdAt),
      watches.declarationId,
    );
    if (!ordered.length) return [];
    const records = await readRecords(
      db,
      inArray(
        declarations.id,
        ordered.map(({ id }) => id),
      ),
    );
    const byId = new Map(records.map((record) => [record.id, record]));
    const now = await readClock(db);
    return ordered.map(({ id }) => describe(byId.get(id)!, now));
  });
}
export async function getWatchFeed(userId: string, limit = 30) {
  return transaction((db) =>
    readActivity(
      db,
      inArray(declarations.id, visibleWatches(db, userId)),
      limit,
    ),
  );
}
function visibleOnBoard(viewerUserId?: string) {
  return viewerUserId
    ? or(isPublic, and(published, eq(declarations.userId, viewerUserId)))!
    : isPublic;
}

export async function createTeam(user: Pick<SessionUser, 'id'>, name: unknown) {
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    Array.from(name.trim()).length > 50
  )
    throw new InvalidInput('チーム名は1〜50文字で入力してください。');
  return transaction(async (db) => {
    const teamId = randomUUID();
    await insertTeam(db, {
      id: teamId,
      name: name.trim(),
      ownerId: user.id,
      createdAt: timestampAt(await offsetDays(db)),
    });
    const [team] = await readTeams(db, { teamId });
    return team;
  });
}

export const listTeams: (
  viewerUserId?: string,
) => Promise<TeamSummary[]> = async () => readTeams(await getDb());

export async function listMyTeams(userId: string) {
  return readTeams(await getDb(), { userId });
}

async function teamDetail(
  db: PgliteDatabase,
  team: TeamSummary,
  viewerUserId?: string,
): Promise<TeamDetail> {
  const now = await readClock(db);
  const records = await readRecords(
    db,
    and(eq(declarations.teamId, team.id), visibleOnBoard(viewerUserId))!,
  );
  const summaries = records.map((record) => describe(record, now));
  return {
    ...team,
    declarations: summaries,
    totalCheckins: summaries.reduce((total, record) => total + record.total, 0),
    achievedCount: summaries.filter((record) => record.confirmed).length,
    isMember: team.members.some((member) => member.id === viewerUserId),
  };
}

export async function getTeam(teamId: string, viewerUserId?: string) {
  return transaction(async (db) => {
    const [team] = await readTeams(db, { teamId });
    return team ? teamDetail(db, team, viewerUserId) : null;
  });
}

export async function joinTeam(teamId: string, user: Pick<SessionUser, 'id'>) {
  return transaction(async (db) => {
    let [team] = await readTeams(db, { teamId });
    if (!team) return null;
    if (!team.members.some((member) => member.id === user.id)) {
      await addTeamMember(db, teamId, user.id);
      [team] = await readTeams(db, { teamId });
    }
    return teamDetail(db, team, user.id);
  });
}

export async function listDeclarations(
  viewerUserId?: string,
): Promise<DeclarationList> {
  return transaction(async (db) => {
    const now = await readClock(db);
    const records = await readRecords(db, visibleOnBoard(viewerUserId));
    return {
      now,
      availableTags: TAGS,
      declarations: records.map((record) => describe(record, now)),
    };
  });
}
export async function listDrafts(userId: string) {
  return transaction(async (db) => {
    const now = await readClock(db);
    const records = await readRecords(
      db,
      and(eq(declarations.userId, userId), eq(declarations.draft, true))!,
    );
    return records.map((record) => describe(record, now));
  });
}

export async function publishDraft(id: string, user: Pick<SessionUser, 'id'>) {
  return transaction(async (db) => {
    const now = await readClock(db);
    const record = await publishDraftRecord(db, id, user.id, now);
    return record && describe(record, now);
  });
}

export async function deleteDraft(id: string, user: Pick<SessionUser, 'id'>) {
  return transaction((db) => deleteDraftRecord(db, id, user.id));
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
      if (summary.confirmed) profile.achievedCount++;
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
  return transaction(async (db) => ({
    now: await readClock(db),
    activity: await readActivity(db, isPublic, limit),
  }));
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
    confirmed,
  } of records) {
    stats.totalPledged += pledgeTotal;
    if (confirmed) stats.achievedCount++;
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

function validateDate(value: unknown, now: string, label: string) {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(value);
    if (
      Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === value &&
      value >= now
    )
      return value;
  }
  throw new InvalidInput(
    `${label}は今日以降の実在する日付をYYYY-MM-DD形式で指定してください。`,
  );
}

function validateDeadline(value: unknown, now: string) {
  return validateDate(value, now, '締切');
}

export async function setDeadline(
  id: string,
  user: Pick<SessionUser, 'id'>,
  input: { deadline?: unknown },
) {
  return withRecord(id, async (db, record, now) => {
    if (record.userId !== user.id)
      throw new InvalidInput('締切は宣言者本人のみ変更できます。');
    const deadline =
      input?.deadline === null ? null : validateDeadline(input?.deadline, now);
    await updateDeadline(db, id, deadline);
    return describe({ ...record, deadline }, now);
  });
}

function validatePledgeGoal(value: unknown) {
  if (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 100 &&
    value <= 100000
  )
    return value;
  throw new InvalidInput(
    '応援目標額は100〜100,000円の整数で指定してください。',
  );
}

export async function setPledgeGoal(
  id: string,
  user: Pick<SessionUser, 'id'>,
  input: { pledgeGoal?: unknown },
) {
  return withRecord(id, async (db, record, now) => {
    if (record.userId !== user.id)
      throw new InvalidInput('応援目標額は宣言者本人のみ変更できます。');
    const pledgeGoal =
      input?.pledgeGoal === null ? null : validatePledgeGoal(input?.pledgeGoal);
    await updatePledgeGoal(db, id, pledgeGoal);
    return describe({ ...record, pledgeGoal }, now);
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
    requiresApproval = false,
    draft = false,
  } = input;
  if (typeof draft !== 'boolean')
    throw new InvalidInput('下書きの指定を確認してください。');
  if (typeof requiresApproval !== 'boolean')
    throw new InvalidInput('検収モードの指定を確認してください。');
  const witness = witnessName(input.witness);
  if (requiresApproval && !witness)
    throw new InvalidInput('検収モードには証人の設定が必要です');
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
    let team: TeamSummary | undefined;
    if (input.teamId !== undefined) {
      if (typeof input.teamId === 'string')
        [team] = await readTeams(db, { teamId: input.teamId, userId: user.id });
      if (!team) throw new InvalidInput('参加中のチームを選んでください。');
    }
    const record: DeclarationRecord = {
      teamId: team?.id ?? null,
      teamName: team?.name ?? null,
      predecessorId: null,
      relayId: null,
      relayOrder: null,
      id: randomUUID(),
      draft,
      visibility: validateVisibility(visibility),
      author: user.name,
      userId: user.id,
      text: text.trim(),
      cadence,
      target,
      createdAt: now,
      pledgeGoal:
        input.pledgeGoal === undefined
          ? null
          : validatePledgeGoal(input.pledgeGoal),
      deadline:
        input.deadline === undefined
          ? null
          : validateDeadline(input.deadline, now),
      checkins: [],
      cheers: 0,
      tags: [...tags],
      witness,
      hadWitnessAtCreation: Boolean(witness),
      pauses: [],
      requiresApproval,
      approvedAt: null,
      witnessCheers: 0,
      goal: { type: goalType, value: goalValue },
      pledges: [],
      reports: [],
      questions: [],
      reservedMessages: [],
    };
    const { relayFromId } = input;
    if (relayFromId !== undefined) {
      if (typeof relayFromId !== 'string' || input.predecessorId !== undefined)
        throw new InvalidInput('リレー元の宣言を確認してください。');
      const [source] = await readRecords(
        db,
        and(
          eq(declarations.id, relayFromId),
          published,
          ne(declarations.visibility, 'private'),
        )!,
      );
      if (
        !source ||
        source.userId === user.id ||
        !describe(source, now).confirmed
      )
        throw new InvalidInput(
          'リレーをつなげるのは達成が確定した他の人の宣言だけです。',
        );
      Object.assign(record, await nextRelayLeg(db, source));
    }
    if (input.predecessorId !== undefined) {
      const [predecessor] =
        typeof input.predecessorId === 'string'
          ? await readRecords(
              db,
              and(
                eq(declarations.id, input.predecessorId),
                eq(declarations.userId, user.id),
                published,
              )!,
            )
          : [];
      if (!predecessor || !describe(predecessor, now).confirmed)
        throw new InvalidInput(
          '続編を宣言できるのは達成が確定した自分の宣言だけです。',
        );
      record.predecessorId = predecessor.id;
    }
    await insertRecord(db, record, relayFromId);
    if (!draft) await recordPublication(db, record, now);
    return describe(record, now);
  });
}
function postBody(input: Raw<{ body: string }>, limit: number) {
  const body = typeof input?.body === 'string' ? input.body.trim() : '';
  if (!body || Array.from(body).length > limit)
    throw new InvalidInput(`本文は1〜${limit}文字で入力してください。`);
  return body;
}

export async function reserveMessage(
  id: string,
  user: Pick<SessionUser, 'id' | 'name'>,
  input: Raw<{ body: string }>,
) {
  return withRecord(id, async (db, record, now, at) => {
    if (!canView(record, user.id)) return null;
    if (record.userId === user.id)
      throw new InvalidInput('自分の宣言には予約応援できません');
    if (describe(record, now).confirmed)
      throw new InvalidInput('達成確定後は予約できません');
    const message = { supporter: user.name, body: postBody(input, 300), at };
    await insertReservation(db, record, now, message);
    record.reservedMessages.push(message);
    return describe(record, now, true);
  });
}

export async function listUnanswered(userId: string) {
  return transaction((db) => readUnanswered(db, userId));
}

export async function askQuestion(
  id: string,
  user: Pick<SessionUser, 'id' | 'name'>,
  input: Raw<{ body: string }>,
) {
  return withRecord(id, async (db, record, now, at) => {
    if (!canView(record, user.id)) return null;
    if (record.userId === user.id)
      throw new InvalidInput('自分の宣言には質問できません');
    const [question] = await db
      .insert(questions)
      .values({
        declarationId: id,
        askerUserId: user.id,
        asker: user.name,
        body: postBody(input, 300),
        at,
      })
      .returning();
    record.questions.push(question);
    return describe(record, now, true);
  });
}

export async function answerQuestion(
  id: string,
  questionId: number,
  user: Pick<SessionUser, 'id'>,
  input: Raw<{ body: string }>,
) {
  return withRecord(id, async (db, record, now, at) => {
    if (!canView(record, user.id)) return null;
    const question = record.questions.find((entry) => entry.id === questionId);
    if (!question) return null;
    if (record.userId !== user.id)
      throw new InvalidInput('回答は宣言者本人のみ投稿できます');
    const answer = postBody(input, 1000);
    const updated = await db
      .update(questions)
      .set({ answer, answeredAt: at })
      .where(and(eq(questions.id, questionId), isNull(questions.answer)))
      .returning({ id: questions.id });
    if (!updated.length) throw new InvalidInput('回答済みの質問です');
    question.answer = answer;
    question.answeredAt = at;
    return describe(record, now, true);
  });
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

type PauseUser = Pick<SessionUser, 'id' | 'name'>;

function requirePauseOwner(record: DeclarationRecord, user: PauseUser) {
  if (record.userId !== user.id)
    throw new InvalidInput('宣言者本人のみ操作できます');
}

function requirePauseWitness(record: DeclarationRecord) {
  if (!record.witness || !record.hadWitnessAtCreation)
    throw new InvalidInput('証人がいない宣言は休止できません');
}

function pendingPause(record: DeclarationRecord, pauseId: unknown) {
  const pause = record.pauses.find(
    (entry) => entry.id === pauseId && entry.status === 'pending',
  );
  if (!pause) throw new InvalidInput('承認待ちの申請がありません');
  return pause;
}

export function requestPause(
  id: string,
  user: PauseUser,
  input: Raw<{ from: string; to: string; reason: string }>,
) {
  return withRecord(id, async (db, record, now, at) => {
    requirePauseOwner(record, user);
    requirePauseWitness(record);
    const reason = typeof input?.reason === 'string' ? input.reason.trim() : '';
    if ([...reason].length < 10 || [...reason].length > 200)
      throw new InvalidInput('休止理由は10〜200文字で入力してください');
    const from = validateDate(input.from, now, '開始日');
    const to = validateDate(input.to, now, '終了日');
    const days = pauseDays(from, to);
    if (days < 1 || days > pauseLimits.duration)
      throw new InvalidInput('休止期間は開始日を含め1〜14日で指定してください');
    if (record.pauses.some((pause) => pause.status === 'pending'))
      throw new InvalidInput('承認待ちの申請があります');
    const { approvedPauseCount, approvedPauseDays } = describe(record, now);
    if (
      approvedPauseCount >= pauseLimits.count ||
      approvedPauseDays + days > pauseLimits.days
    )
      throw new InvalidInput('休止は累計2回、合計30日までです');
    if (
      record.pauses.some(
        (pause) =>
          pause.status === 'approved' && from <= pause.to && pause.from <= to,
      )
    )
      throw new InvalidInput('承認済みの休止期間と重なっています');
    record.pauses.unshift(
      await insertPause(db, id, {
        from,
        to,
        reason,
        status: 'pending',
        requestedAt: at,
        decidedAt: null,
        decidedBy: null,
      }),
    );
    await db
      .insert(activity)
      .values(activityEntry(record, now, { type: 'pause-requested' }));
    return describe(record, now, true);
  });
}

export function decidePause(
  id: string,
  user: PauseUser,
  input: Raw<{ pauseId: number; approve: boolean }>,
) {
  return withRecord(id, async (db, record, now, at) => {
    if (record.userId === user.id)
      throw new InvalidInput(
        '休止の判断は宣言者本人以外の証人が行ってください',
      );
    const pause = pendingPause(record, input?.pauseId);
    const approve = input.approve;
    if (typeof approve !== 'boolean')
      throw new InvalidInput('承認または却下を指定してください');
    if (approve) {
      requirePauseWitness(record);
      if (pause.from < now)
        throw new InvalidInput('開始日を過ぎた休止は承認できません');
    }
    await updatePause(db, pause, {
      status: approve ? 'approved' : 'rejected',
      decidedAt: at,
      decidedBy: user.name,
    });
    await db.insert(activity).values(
      activityEntry(record, now, {
        type: 'pause-decided',
        approved: approve,
      }),
    );
    return describe(record, now, true);
  });
}

export function cancelPause(
  id: string,
  user: PauseUser,
  input: Raw<{ pauseId: number }>,
) {
  return withRecord(id, async (db, record, now, at) => {
    requirePauseOwner(record, user);
    await updatePause(db, pendingPause(record, input?.pauseId), {
      status: 'cancelled',
      decidedAt: at,
      decidedBy: user.name,
    });
    return describe(record, now, true);
  });
}

export function endPause(
  id: string,
  user: PauseUser,
  input: Raw<{ pauseId: number }>,
) {
  return withRecord(id, async (db, record, now) => {
    requirePauseOwner(record, user);
    const pause = record.pauses.find(
      (entry) =>
        entry.id === input?.pauseId &&
        entry.status === 'approved' &&
        entry.from <= now &&
        now <= entry.to,
    );
    if (!pause) throw new InvalidInput('進行中の休止がありません');
    await updatePause(
      db,
      pause,
      pause.from === now
        ? { status: 'cancelled' }
        : { to: periodStart(now, 'daily', -1).toISOString().slice(0, 10) },
    );
    return describe(record, now, true);
  });
}

export async function addCheckin(id: string) {
  return withRecord(id, async (db, record, now) => {
    const before = describe(record, now);
    if (before.pauseState === 'active')
      throw new InvalidInput('休止中はチェックインできません');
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
    if (record.requiresApproval && !record.witness)
      throw new InvalidInput('検収モードには証人の設定が必要です');
    await db
      .update(declarations)
      .set({ witness: record.witness })
      .where(eq(declarations.id, id));
    return describe(record, now);
  });
}
export async function approve(id: string) {
  return withRecord(id, async (db, record, now) => {
    if (!record.requiresApproval)
      throw new InvalidInput('この宣言は検収モードではありません');
    if (record.approvedAt !== null)
      throw new InvalidInput('すでに検収済みです');
    if (!describe(record, now).goalAchieved)
      throw new InvalidInput('ゴール到達前は検収できません');
    if (!record.witness) throw new InvalidInput('証人が設定されていません');
    await recordApproval(db, record, now, record.witness);
    return describe({ ...record, approvedAt: now }, now);
  });
}
function supportComment(value: unknown) {
  if (value === undefined) return null;
  if (typeof value !== 'string' || Array.from(value.trim()).length > 100)
    throw new InvalidInput('一言コメントは100文字以内で入力してください。');
  return value.trim() || null;
}
export async function addWitnessCheer(
  id: string,
  input: { comment?: unknown } = {},
) {
  return withRecord(id, async (db, record, now) => {
    if (!record.witness) throw new InvalidInput('証人が設定されていません');
    const comment = supportComment(input.comment);
    record.witnessCheers++;
    await db
      .update(declarations)
      .set({ witnessCheers: record.witnessCheers })
      .where(eq(declarations.id, id));
    await db.insert(activity).values(
      activityEntry(record, now, {
        type: 'witness',
        witness: record.witness,
        comment,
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
    const pledge: Pledge = {
      supporter: supporter.trim(),
      amount,
      comment: supportComment(input.comment),
      at: now,
    };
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
