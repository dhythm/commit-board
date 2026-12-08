import { randomUUID } from 'node:crypto';
import { generateSeed } from './seed.js';

const dayMs = 86400000;
export const TAGS = Object.freeze(['運動', '学習', '仕事', '生活', '健康', '創作', '家族', 'その他']);
const limits = new Map([['daily', 105], ['weekly', 16], ['monthly', 12]]);
const maxTargets = { daily: 3, weekly: 7, monthly: 30 };
const defaultGoals = { daily: 30, weekly: 12, monthly: 6 };
const milestones = { daily: [[100, 30, 7], '日'], weekly: [[26, 12, 4], '週'], monthly: [[12, 6, 3], 'か月'] };
const state = globalThis.__commitBoard ??= { offsetDays: 0, declarations: undefined, activity: undefined };
export class InvalidInput extends Error {}

function periodStart(date, cadence, step = 0) {
  const start = new Date(date);
  start.setUTCHours(0, 0, 0, 0);
  if (cadence === 'monthly') start.setUTCMonth(start.getUTCMonth() + step, 1);
  else {
    const delta = cadence === 'weekly' ? step * 7 - (start.getUTCDay() + 6) % 7 : step;
    start.setUTCDate(start.getUTCDate() + delta);
  }
  return start;
}

function periodKey(date, cadence) {
  if (cadence !== 'weekly') return date.toISOString().slice(0, cadence === 'monthly' ? 7 : 10);
  const thursday = periodStart(date, 'weekly');
  thursday.setUTCDate(thursday.getUTCDate() + 3);
  const year = thursday.getUTCFullYear();
  const week = Math.ceil(((thursday - Date.UTC(year, 0, 1)) / dayMs + 1) / 7);
  return `${year}-W${String(week).padStart(2, '0')}`;
}

export function getClock() {
  return new Date(Date.now() + state.offsetDays * dayMs).toISOString().slice(0, 10);
}

function describe(record, now, includeFullHistory = false) {
  const { pledges, goal, ...summary } = record;
  const { cadence, target } = summary;
  const start = periodStart(record.createdAt, cadence);
  const counts = new Map();
  for (const key of record.checkins) counts.set(key, (counts.get(key) ?? 0) + 1);
  const current = periodStart(now, cadence);
  const currentPeriodKey = periodKey(current, cadence);
  const currentPeriodCount = counts.get(currentPeriodKey) ?? 0;
  const currentPeriodDone = currentPeriodCount >= target;
  const recentStart = periodStart(current, cadence, 1 - limits.get(cadence));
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
  const fullHistory = includeFullHistory ? [] : undefined;
  for (let date = start; date <= current; date = periodStart(date, cadence, 1)) {
    const key = periodKey(date, cadence);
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
    if (!goalAchievedAt && (goal.type === 'streak' ? streak : runningTotal) >= goal.value) goalAchievedAt = key;
    if (includeFullHistory || date >= recentStart) {
      const cell = { key, count, partial: count > 0 && !done, done, isCurrent };
      fullHistory?.push(cell);
      if (date >= recentStart) history.push(cell);
    }
  }
  const total = record.checkins.length;
  const achievementRate = periods ? Math.round(achieved / periods * 1000) / 10 : 100;
  const badges = [];
  const [thresholds, unit] = milestones[cadence];
  const run = thresholds.find(value => streak >= value);
  const count = [100, 50, 10].find(value => achieved >= value);
  if (run) badges.push({ id: `streak-${run}`, label: `${run}${unit}連続` });
  if (count) badges.push({ id: `total-${count}`, label: target === 1 ? `累計${count}回` : `累計${count}周期達成` });
  if (perfect) badges.push({ id: 'perfect-last-month', label: '先月パーフェクト' });
  const goalProgress = goal.type === 'streak' ? longestStreak : total;
  const goalAchieved = goalProgress >= goal.value;
  return { ...summary, tags: [...record.tags], goal: { ...goal }, goalProgress, goalAchieved, goalAchievedAt, rewardState: goalAchieved ? 'received' : 'escrow',
    pledgeTotal: pledges.reduce((sum, pledge) => sum + pledge.amount, 0), pledgeCount: pledges.length,
    supporterCount: new Set(pledges.map(pledge => pledge.supporter)).size,
    checkins: [...counts.keys()], currentPeriodKey, currentPeriodCount, currentPeriodDone, streak, total, history,
    longestStreak, achievementRate, badges, ...(includeFullHistory && { fullHistory, pledges: pledges.map(pledge => ({ ...pledge })).reverse() }) };
}

export function getDeclaration(id) {
  const record = state.declarations.find(item => item.id === id);
  return record ? describe(record, getClock(), true) : null;
}

export function listDeclarations() {
  const now = getClock();
  return { now, availableTags: TAGS, declarations: state.declarations.map(record => describe(record, now)) };
}

function activityEntry({ id, author, text }, type, at, fields) {
  return { at, type, declarationId: id, author, text, ...fields };
}

function logActivity(entry) {
  state.activity.push({ seq: (state.activity.at(-1)?.seq ?? 0) + 1, ...entry });
}

export function getActivity(limit = 30) {
  const size = Math.trunc(Number(limit));
  const count = Number.isNaN(size) ? 30 : Math.min(100, Math.max(1, size));
  return { now: getClock(), activity: state.activity.slice(-count).reverse().map(entry => ({ ...entry })) };
}

export function getStats() {
  const { now, declarations: records } = listDeclarations();
  const today = new Date(now);
  const daysThisWeek = (today - periodStart(today, 'weekly')) / dayMs + 1;
  const daysThisMonth = today.getUTCDate();
  const totalDeclarations = records.length;
  const stats = { now, totalDeclarations, currentPeriodDone: 0, currentPeriodRate: 0,
    activeStreaks: 0, topStreak: null, totalCheckins: 0, totalCheers: 0, totalPledged: 0, achievedCount: 0,
    streakDistribution: ['0', '1〜3', '4〜9', '10以上'].map(label => ({ label, count: 0 })),
    perfectThisWeek: 0, perfectThisMonth: 0 };
  for (const { author, text, cadence, currentPeriodDone, streak, total, cheers, pledgeTotal, goalAchieved } of records) {
    stats.totalPledged += pledgeTotal;
    if (goalAchieved) stats.achievedCount++;
    if (currentPeriodDone) stats.currentPeriodDone++;
    if (streak > 0) stats.activeStreaks++;
    if (!stats.topStreak || streak > stats.topStreak.streak) stats.topStreak = { author, text, streak, cadence };
    stats.totalCheckins += total;
    stats.totalCheers += cheers;
    stats.streakDistribution[streak === 0 ? 0 : streak <= 3 ? 1 : streak <= 9 ? 2 : 3].count++;
    if (cadence === 'daily' && currentPeriodDone) {
      if (streak >= daysThisWeek) stats.perfectThisWeek++;
      if (streak >= daysThisMonth) stats.perfectThisMonth++;
    }
  }
  if (totalDeclarations) stats.currentPeriodRate = Math.round(stats.currentPeriodDone / totalDeclarations * 1000) / 10;
  return stats;
}

function witnessName(value) {
  if (value == null) return null;
  if (typeof value !== 'string' || Array.from(value.trim()).length > 50) {
    throw new InvalidInput('証人の名前は1〜50文字で入力してください。');
  }
  return value.trim() || null;
}

export function createDeclaration(input) {
  const { author, text, cadence } = input ?? {};
  if (typeof author !== 'string' || !author.trim() || typeof text !== 'string' || !text.trim() || !limits.has(cadence)) {
    throw new InvalidInput('宣言文、名前、頻度を確認してください。');
  }
  const { target = 1, goalType = 'streak', goalValue = defaultGoals[cadence], tags = [] } = input;
  if (!Array.isArray(tags) || tags.length > 3 || new Set(tags).size !== tags.length || !Array.from(tags).every(tag => TAGS.includes(tag))) {
    throw new InvalidInput('タグは候補から重複なく3つまで選んでください。');
  }
  if (!Number.isInteger(target) || target < 1 || target > maxTargets[cadence]) {
    throw new InvalidInput(`1周期の目標回数は1〜${maxTargets[cadence]}の整数で指定してください。`);
  }
  if (!['streak', 'total'].includes(goalType)) throw new InvalidInput('ゴールの種類を確認してください。');
  const max = goalType === 'streak' ? 1000 : 10000;
  if (!Number.isInteger(goalValue) || goalValue < 1 || goalValue > max) throw new InvalidInput(`目標値は1〜${max}の整数で指定してください。`);
  const now = getClock();
  const record = { id: randomUUID(), author: author.trim(), text: text.trim(), cadence, target, createdAt: now, checkins: [], cheers: 0,
    tags: [...tags], witness: witnessName(input.witness), witnessCheers: 0, goal: { type: goalType, value: goalValue }, pledges: [] };
  state.declarations.unshift(record);
  logActivity(activityEntry(record, 'created', now));
  return describe(record, now);
}

export function addCheckin(id) {
  const record = state.declarations.find(item => item.id === id);
  if (!record) return null;
  const now = getClock();
  const before = describe(record, now);
  if (before.currentPeriodDone) return before;
  record.checkins.push(before.currentPeriodKey);
  const after = describe(record, now);
  logActivity(activityEntry(record, 'checkin', now, { completed: after.currentPeriodDone }));
  if (!before.goalAchieved && after.goalAchieved) logActivity(activityEntry(record, 'goal', now));
  return after;
}

export function addCheer(id) {
  const record = state.declarations.find(item => item.id === id);
  if (!record) return null;
  record.cheers++;
  return describe(record, getClock());
}

export function setWitness(id, input) {
  const record = state.declarations.find(item => item.id === id);
  if (!record) return null;
  record.witness = witnessName(input?.witness);
  return describe(record, getClock());
}

export function addWitnessCheer(id) {
  const record = state.declarations.find(item => item.id === id);
  if (!record) return null;
  if (!record.witness) throw new InvalidInput('証人が設定されていません');
  const now = getClock();
  record.witnessCheers++;
  logActivity(activityEntry(record, 'witness', now, { witness: record.witness }));
  return describe(record, now);
}

export function addPledge(id, input) {
  const record = state.declarations.find(item => item.id === id);
  if (!record) return null;
  const { supporter, amount } = input ?? {};
  if (typeof supporter !== 'string' || !supporter.trim() || Array.from(supporter.trim()).length > 50) {
    throw new InvalidInput('応援する方の名前は1〜50文字で入力してください。');
  }
  if (![100, 500, 1000].includes(amount)) throw new InvalidInput('応援金額は100円・500円・1,000円から選んでください。');
  const now = getClock();
  const pledge = { supporter: supporter.trim(), amount, at: now };
  record.pledges.push(pledge);
  logActivity(activityEntry(record, 'pledge', now, pledge));
  return describe(record, now);
}

export function advanceClock(days) {
  if (!Number.isSafeInteger(days) || days < 0 || Date.now() + (state.offsetDays + days) * dayMs >= Date.UTC(10000, 0)) {
    throw new InvalidInput('日数は有効な範囲の0以上の整数で指定してください。');
  }
  state.offsetDays += days;
  return { now: getClock() };
}

export function resetAll() {
  state.offsetDays = 0;
  const now = getClock();
  state.declarations = generateSeed(now, periodStart, periodKey);
  const entries = [];
  for (const record of state.declarations) {
    entries.push(activityEntry(record, 'created', record.createdAt));
    for (const pledge of record.pledges) entries.push(activityEntry(record, 'pledge', pledge.at, pledge));
    const { fullHistory, goalAchievedAt } = describe(record, now, true);
    let recentPeriods = 0;
    for (let index = fullHistory.length - 1; index >= 0; index--) {
      const { key, count, done } = fullHistory[index];
      if (!count || (recentPeriods >= 3 && key !== goalAchievedAt)) continue;
      const at = periodStart(record.createdAt, record.cadence, index).toISOString().slice(0, 10);
      if (recentPeriods < 3) {
        entries.push(activityEntry(record, 'checkin', at, { completed: done }));
        recentPeriods++;
      }
      if (key === goalAchievedAt) entries.push(activityEntry(record, 'goal', at));
    }
  }
  state.activity = [];
  entries.sort((first, second) => first.at.localeCompare(second.at)).slice(-40).forEach(logActivity);
  return { now };
}

if (state.declarations === undefined) resetAll();
