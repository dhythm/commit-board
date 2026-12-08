import { randomUUID } from 'node:crypto';
import { generateSeed } from './seed.js';

const dayMs = 86400000;
const limits = new Map([['daily', 105], ['weekly', 16], ['monthly', 12]]);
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

function describe(record, now) {
  const { cadence } = record;
  const start = periodStart(record.createdAt, cadence);
  const checked = new Set(record.checkins);
  const keyAt = step => periodKey(periodStart(now, cadence, step), cadence);
  const currentPeriodKey = keyAt(0);
  const currentPeriodDone = checked.has(currentPeriodKey);
  let streak = 0;
  for (let step = currentPeriodDone ? 0 : -1; periodStart(now, cadence, step) >= start && checked.has(keyAt(step)); step--) streak++;
  const history = [];
  for (let step = 1 - limits.get(cadence); step <= 0; step++) {
    if (periodStart(now, cadence, step) < start) continue;
    const key = keyAt(step);
    history.push({ key, done: checked.has(key), isCurrent: step === 0 });
  }
  return { ...record, checkins: [...checked], currentPeriodKey, currentPeriodDone, streak, total: checked.size, history };
}

export function listDeclarations() {
  const now = getClock();
  return { now, declarations: declarations.map(record => describe(record, now)) };
}

export function createDeclaration(input) {
  const { author, text, cadence } = input ?? {};
  if (typeof author !== 'string' || !author.trim() || typeof text !== 'string' || !text.trim() || !limits.has(cadence)) {
    throw new InvalidInput('宣言文、名前、頻度を確認してください。');
  }
  const now = getClock();
  const record = { id: randomUUID(), author: author.trim(), text: text.trim(), cadence, createdAt: now, checkins: [] };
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
