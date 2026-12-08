import { randomUUID } from 'node:crypto';
import { generateSeed } from './seed.js';

const dayMs = 86400000;
const limits = new Map([['daily', 105], ['weekly', 16], ['monthly', 12]]);
const milestones = { daily: [[100, 30, 7], '日'], weekly: [[26, 12, 4], '週'], monthly: [[12, 6, 3], 'か月'] };
let offsetDays = 0;
let declarations;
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
  return new Date(Date.now() + offsetDays * dayMs).toISOString().slice(0, 10);
}

function describe(record, now, includeFullHistory = false) {
  const { cadence } = record;
  const start = periodStart(record.createdAt, cadence);
  const checked = new Set(record.checkins);
  const current = periodStart(now, cadence);
  const currentPeriodKey = periodKey(current, cadence);
  const currentPeriodDone = checked.has(currentPeriodKey);
  const recentStart = periodStart(current, cadence, 1 - limits.get(cadence));
  const month = periodStart(now, 'monthly');
  const lastMonth = periodStart(month, 'monthly', -1);
  let perfect = new Date(record.createdAt) <= lastMonth;
  let streak = 0;
  let longestStreak = 0;
  let periods = 0;
  let achieved = 0;
  const history = [];
  const fullHistory = includeFullHistory ? [] : undefined;
  for (let date = start; date <= current; date = periodStart(date, cadence, 1)) {
    const key = periodKey(date, cadence);
    const done = checked.has(key);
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
    if (includeFullHistory || date >= recentStart) {
      const cell = { key, done, isCurrent };
      fullHistory?.push(cell);
      if (date >= recentStart) history.push(cell);
    }
  }
  const total = checked.size;
  const achievementRate = periods ? Math.round(achieved / periods * 1000) / 10 : 100;
  const badges = [];
  const [thresholds, unit] = milestones[cadence];
  const run = thresholds.find(value => streak >= value);
  const count = [100, 50, 10].find(value => total >= value);
  if (run) badges.push({ id: `streak-${run}`, label: `${run}${unit}連続` });
  if (count) badges.push({ id: `total-${count}`, label: `累計${count}回` });
  if (perfect) badges.push({ id: 'perfect-last-month', label: '先月パーフェクト' });
  return { ...record, checkins: [...checked], currentPeriodKey, currentPeriodDone, streak, total, history,
    longestStreak, achievementRate, badges, ...(includeFullHistory && { fullHistory }) };
}

export function getDeclaration(id) {
  const record = declarations.find(item => item.id === id);
  return record ? describe(record, getClock(), true) : null;
}

export function listDeclarations() {
  const now = getClock();
  return { now, declarations: declarations.map(record => describe(record, now)) };
}

export function getStats() {
  const { now, declarations: records } = listDeclarations();
  const today = new Date(now);
  const daysThisWeek = (today - periodStart(today, 'weekly')) / dayMs + 1;
  const daysThisMonth = today.getUTCDate();
  const totalDeclarations = records.length;
  const stats = { now, totalDeclarations, currentPeriodDone: 0, currentPeriodRate: 0,
    activeStreaks: 0, topStreak: null, totalCheckins: 0, totalCheers: 0,
    streakDistribution: ['0', '1〜3', '4〜9', '10以上'].map(label => ({ label, count: 0 })),
    perfectThisWeek: 0, perfectThisMonth: 0 };
  for (const { author, text, cadence, currentPeriodDone, streak, total, cheers } of records) {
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

export function createDeclaration(input) {
  const { author, text, cadence } = input ?? {};
  if (typeof author !== 'string' || !author.trim() || typeof text !== 'string' || !text.trim() || !limits.has(cadence)) {
    throw new InvalidInput('宣言文、名前、頻度を確認してください。');
  }
  const now = getClock();
  const record = { id: randomUUID(), author: author.trim(), text: text.trim(), cadence, createdAt: now, checkins: [], cheers: 0 };
  declarations.unshift(record);
  return describe(record, now);
}

export function addCheckin(id) {
  const record = declarations.find(item => item.id === id);
  if (!record) return null;
  const now = getClock();
  const key = periodKey(new Date(now), record.cadence);
  if (!record.checkins.includes(key)) record.checkins.push(key);
  return describe(record, now);
}

export function addCheer(id) {
  const record = declarations.find(item => item.id === id);
  if (!record) return null;
  record.cheers++;
  return describe(record, getClock());
}

export function advanceClock(days) {
  if (!Number.isSafeInteger(days) || days < 0 || Date.now() + (offsetDays + days) * dayMs >= Date.UTC(10000, 0)) {
    throw new InvalidInput('日数は有効な範囲の0以上の整数で指定してください。');
  }
  offsetDays += days;
  return { now: getClock() };
}

export function resetAll() {
  offsetDays = 0;
  const now = getClock();
  declarations = generateSeed(now, periodStart, periodKey);
  return { now };
}

resetAll();
