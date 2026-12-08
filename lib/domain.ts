import { generateSeed } from './seed';
import type {
  ActivityEvent,
  Badge,
  Cadence,
  DeclarationDetail,
  DeclarationQuestion,
  DeclarationRecord,
  DeclarationSummary,
  HistoryCell,
  PauseRecord,
} from './types';

export const dayMs = 86400000;

export function pauseDays(from: string, to: string) {
  return (Date.parse(to) - Date.parse(from)) / dayMs + 1;
}

function exemptPeriodKeys(cadence: Cadence, approved: PauseRecord[]) {
  const keys = new Set<string>();
  for (const { from, to } of approved) {
    const first = new Date(from);
    const end = Date.parse(to) + dayMs;
    for (let start = periodStart(first, cadence); start.getTime() < end;) {
      const next = periodStart(start, cadence, 1);
      if (start >= first && next.getTime() <= end)
        keys.add(periodKey(start, cadence));
      start = next;
    }
  }
  return keys;
}

const limits = { daily: 105, weekly: 16, monthly: 12 };
const milestones: Record<Cadence, [number[], string]> = {
  daily: [[100, 30, 7], '日'],
  weekly: [[26, 12, 4], '週'],
  monthly: [[12, 6, 3], 'か月'],
};
export function periodStart(date: Date | string, cadence: Cadence, step = 0) {
  const start = new Date(date);
  start.setUTCHours(0, 0, 0, 0);
  if (cadence === 'monthly') start.setUTCMonth(start.getUTCMonth() + step, 1);
  else {
    const delta =
      cadence === 'weekly' ? step * 7 - ((start.getUTCDay() + 6) % 7) : step;
    start.setUTCDate(start.getUTCDate() + delta);
  }
  return start;
}

export function weeklyPeriodStart(key: string) {
  const [year, week] = key.split('-W');
  return periodStart(`${year}-01-04`, 'weekly', Number(week) - 1);
}

export function periodKey(date: Date, cadence: Cadence) {
  if (cadence !== 'weekly')
    return date.toISOString().slice(0, cadence === 'monthly' ? 7 : 10);
  const thursday = periodStart(date, 'weekly');
  thursday.setUTCDate(thursday.getUTCDate() + 3);
  const year = thursday.getUTCFullYear();
  const week = Math.ceil(
    ((thursday.getTime() - Date.UTC(year, 0, 1)) / dayMs + 1) / 7,
  );
  return `${year}-W${String(week).padStart(2, '0')}`;
}

type DescribedDetail = Omit<
  DeclarationDetail,
  | 'confirmedDate'
  | 'watching'
  | 'watcherCount'
  | 'witnessComments'
  | 'predecessor'
  | 'sequels'
  | 'relayLegs'
>;

export function describe(
  record: DeclarationRecord,
  now: string,
  includeFullHistory: true,
): DescribedDetail;
export function describe(
  record: DeclarationRecord,
  now: string,
): DeclarationSummary;
export function describe(
  record: DeclarationRecord,
  now: string,
  includeFullHistory = false,
): DeclarationSummary | DescribedDetail {
  const {
    pledges,
    reports,
    questions,
    reservedMessages,
    goal,
    pauses,
    ...summary
  } = record;
  const { cadence, target } = summary;
  const approved = pauses.filter((pause) => pause.status === 'approved');
  const exempt = exemptPeriodKeys(cadence, approved);
  const start = periodStart(record.createdAt, cadence);
  const counts = new Map<string, number>();
  for (const key of record.checkins)
    if (!exempt.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
  const current = periodStart(now, cadence);
  const currentPeriodKey = periodKey(current, cadence);
  const currentPeriodCount = counts.get(currentPeriodKey) ?? 0;
  const currentPeriodDone = currentPeriodCount >= target;
  const recentStart = periodStart(current, cadence, 1 - limits[cadence]);
  const month = periodStart(now, 'monthly');
  const lastMonth = periodStart(month, 'monthly', -1);
  let perfect = new Date(record.createdAt) <= lastMonth;
  let streak = 0;
  let longestStreak = 0;
  let periods = 0;
  let achieved = 0;
  let runningTotal = 0;
  let goalAchievedAt = null;
  const history = [];
  const fullHistory: HistoryCell[] = [];
  for (
    let date = start;
    date <= current;
    date = periodStart(date, cadence, 1)
  ) {
    const key = periodKey(date, cadence);
    if (exempt.has(key)) continue;
    const count = counts.get(key) ?? 0;
    const done = count >= target;
    runningTotal += count;
    const isCurrent = key === currentPeriodKey;
    periods++;
    if (done) {
      achieved++;
      streak++;
      longestStreak = Math.max(longestStreak, streak);
    } else {
      if (!isCurrent) streak = 0;
      if (date >= lastMonth && date < month) perfect = false;
    }
    if (
      !goalAchievedAt &&
      (goal.type === 'streak' ? streak : runningTotal) >= goal.value
    )
      goalAchievedAt = key;
    if (includeFullHistory || date >= recentStart) {
      const cell = { key, count, partial: count > 0 && !done, done, isCurrent };
      if (includeFullHistory) fullHistory.push(cell);
      if (date >= recentStart) history.push(cell);
    }
  }
  const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
  const achievementRate = periods
    ? Math.round((achieved / periods) * 1000) / 10
    : 100;
  const badges: Badge[] = [];
  const [thresholds, unit] = milestones[cadence];
  const run = thresholds.find((value) => streak >= value);
  const count = [100, 50, 10].find((value) => achieved >= value);
  if (run) badges.push({ id: `streak-${run}`, label: `${run}${unit}連続` });
  if (count)
    badges.push({
      id: `total-${count}`,
      label: target === 1 ? `累計${count}回` : `累計${count}周期達成`,
    });
  if (perfect)
    badges.push({ id: 'perfect-last-month', label: '先月パーフェクト' });
  const goalProgress = goal.type === 'streak' ? longestStreak : total;
  const goalAchieved = goalProgress >= goal.value;
  const verified = !record.requiresApproval || record.approvedAt !== null;
  const confirmed = goalAchieved && verified;
  const pledgeTotal = pledges.reduce((sum, pledge) => sum + pledge.amount, 0);
  const daysLeft =
    record.deadline === null
      ? null
      : (Date.parse(record.deadline) - Date.parse(now)) / dayMs;
  return {
    ...summary,
    pauseState: approved.some((pause) => pause.from <= now && now <= pause.to)
      ? 'active'
      : pauses.some((pause) => pause.status === 'pending')
        ? 'pending'
        : 'none',
    approvedPauseCount: approved.length,
    approvedPauseDays: approved.reduce(
      (sum, pause) => sum + pauseDays(pause.from, pause.to),
      0,
    ),
    daysLeft,
    deadlinePassed: daysLeft !== null && daysLeft < 0 && !goalAchieved,
    tags: [...record.tags],
    goal: { ...goal },
    goalProgress,
    goalAchieved,
    goalAchievedAt,
    verified,
    confirmed,
    reservedCount: reservedMessages.length,
    rewardState: confirmed ? 'received' : 'escrow',
    pledgeTotal,
    pledgeGoalReached:
      record.pledgeGoal !== null && pledgeTotal >= record.pledgeGoal,
    pledgeCount: pledges.length,
    supporterCount: new Set(pledges.map((pledge) => pledge.supporter)).size,
    checkins: [...counts.keys()],
    currentPeriodKey,
    currentPeriodCount,
    currentPeriodDone,
    streak,
    total,
    history,
    longestStreak,
    achievementRate,
    badges,
    ...(includeFullHistory && {
      fullHistory,
      pauses,
      reservedMessages: confirmed ? reservedMessages : null,
      reports,
      questions: questions.map(
        ({ id, asker, body, at, answer, answeredAt }): DeclarationQuestion => ({
          id,
          asker,
          body,
          at,
          answer,
          answeredAt,
        }),
      ),
      pledges: pledges.map((pledge) => ({ ...pledge })).reverse(),
    }),
  };
}

export function activityEntry(
  { id, author, text }: DeclarationRecord,
  at: string,
  event: ActivityEvent,
) {
  const entry = { at, declarationId: id, author, text };
  if ('comment' in event) {
    const { comment, ...fields } = event;
    return { ...entry, ...fields, body: comment };
  }
  return { ...entry, ...event };
}

export function seedData(now: string) {
  const records = generateSeed(now, periodStart, periodKey);
  const entries = [];
  for (const record of records) {
    if (record.draft) continue;
    entries.push(activityEntry(record, record.createdAt, { type: 'created' }));
    for (const { at, body } of record.reports)
      entries.push(
        activityEntry(record, at.slice(0, 10), { type: 'report', body }),
      );
    for (const pledge of record.pledges)
      entries.push(
        activityEntry(record, pledge.at, { type: 'pledge', ...pledge }),
      );
    const { fullHistory, goalAchievedAt } = describe(record, now, true);
    let recentPeriods = 0;
    for (let index = fullHistory.length - 1; index >= 0; index--) {
      const { key, count, done } = fullHistory[index];
      if (!count || (recentPeriods >= 3 && key !== goalAchievedAt)) continue;
      const at = periodStart(record.createdAt, record.cadence, index)
        .toISOString()
        .slice(0, 10);
      if (recentPeriods < 3) {
        entries.push(
          activityEntry(record, at, { type: 'checkin', completed: done }),
        );
        recentPeriods++;
      }
      if (key === goalAchievedAt)
        entries.push(activityEntry(record, at, { type: 'goal' }));
    }
  }
  return {
    records,
    entries: entries
      .sort((first, second) => first.at.localeCompare(second.at))
      .slice(-40),
  };
}
