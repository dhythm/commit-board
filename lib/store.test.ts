import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addCheckin,
  addCheer,
  addPledge,
  addWitnessCheer,
  advanceClock,
  createDeclaration,
  getActivity,
  getClock,
  getDeclaration,
  getStats,
  InvalidInput,
  listDeclarations,
  resetAll,
  setWitness,
} from './store';
import type { CreateDeclarationInput } from './types';

const create = (options: Partial<CreateDeclarationInput> = {}) =>
  createDeclaration({
    author: 'ユウ',
    text: '読書する',
    cadence: 'daily',
    ...options,
  });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2021-01-01T12:34:56Z'));
  resetAll();
});
afterEach(() => vi.useRealTimers());

describe('周期と達成履歴', () => {
  it('UTC の日・月と ISO 週年を使う', () => {
    expect(create().currentPeriodKey).toBe('2021-01-01');
    expect(create({ cadence: 'monthly' }).currentPeriodKey).toBe('2021-01');
    const weekly = create({ cadence: 'weekly' });
    expect(weekly.currentPeriodKey).toBe('2020-W53');
    advanceClock(3);
    expect(getDeclaration(weekly.id)?.currentPeriodKey).toBe('2021-W01');
  });
  it.each(['streak', 'total'] as const)(
    '%s ゴールの達成日はストリークが途切れても残る',
    (goalType) => {
      const { id } = create({ goalType, goalValue: 2 });
      expect(addCheckin(id)).toMatchObject({ streak: 1, goalAchieved: false });
      advanceClock(1);
      expect(getDeclaration(id)?.streak).toBe(1);
      expect(addCheckin(id)).toMatchObject({
        streak: 2,
        goalAchieved: true,
        rewardState: 'received',
      });
      advanceClock(2);
      expect(getDeclaration(id)).toMatchObject({
        streak: 0,
        longestStreak: 2,
        goalAchieved: true,
        goalAchievedAt: '2021-01-02',
        rewardState: 'received',
      });
      expect(
        getActivity().activity.filter(
          (entry) => entry.declarationId === id && entry.type === 'goal',
        ),
      ).toHaveLength(1);
    },
  );
  it('周期完了後はチェックインもフィードも増えない', () => {
    const { id } = create({ target: 3, goalType: 'total', goalValue: 2 });
    addCheckin(id);
    expect(addCheckin(id)).toMatchObject({
      currentPeriodCount: 2,
      currentPeriodDone: false,
      goalAchieved: true,
    });
    expect(getDeclaration(id)?.fullHistory[0]).toMatchObject({
      partial: true,
      done: false,
    });
    const third = addCheckin(id);
    expect(third).toMatchObject({
      currentPeriodDone: true,
      total: 3,
      checkins: ['2021-01-01'],
    });
    const feed = getActivity();
    expect(addCheckin(id)).toEqual(third);
    expect(getActivity()).toEqual(feed);
  });
});

describe('応援・証人・フィード', () => {
  it('フィードは新着順で件数を1〜100件に制限する', () => {
    const { id } = create({ witness: 'アヤ' });
    for (let index = 0; index < 101; index++) addWitnessCheer(id);
    const entries = getActivity('200').activity;
    expect(entries).toHaveLength(100);
    expect(
      entries.every((entry, index) => entry.seq === entries[0].seq - index),
    ).toBe(true);
    expect(getActivity('0').activity).toEqual(entries.slice(0, 1));
    expect(getActivity('invalid').activity).toEqual(entries.slice(0, 30));
  });

  it('存在しない宣言への操作は null で、集計を変えない', () => {
    const before = getStats();
    const missing = 'missing';
    expect(getDeclaration(missing)).toBeNull();
    expect(addCheckin(missing)).toBeNull();
    expect(addCheer(missing)).toBeNull();
    expect(addPledge(missing, { supporter: 'ソラ', amount: 100 })).toBeNull();
    expect(setWitness(missing, { witness: 'アヤ' })).toBeNull();
    expect(addWitnessCheer(missing)).toBeNull();
    expect(getStats()).toEqual(before);
  });

  it('プレッジの人数は重複を除き、金額と件数は加算する', () => {
    const { id } = create({ goalValue: 1 });
    const before = getStats();
    addPledge(id, { supporter: ' ハル ', amount: 100 });
    addPledge(id, { supporter: 'ハル', amount: 500 });
    addPledge(id, { supporter: 'ソラ', amount: 1000 });
    expect(getDeclaration(id)).toMatchObject({
      pledgeTotal: 1600,
      pledgeCount: 3,
      supporterCount: 2,
      rewardState: 'escrow',
      pledges: [
        { amount: 1000 },
        { amount: 500 },
        { supporter: 'ハル', amount: 100 },
      ],
    });
    expect(addCheckin(id)?.rewardState).toBe('received');
    addCheer(id);
    expect(getStats()).toMatchObject({
      totalPledged: before.totalPledged + 1600,
      totalCheckins: before.totalCheckins + 1,
      totalCheers: before.totalCheers + 1,
      achievedCount: before.achievedCount + 1,
    });
    expect(getActivity(3).activity.map((entry) => entry.type)).toEqual([
      'goal',
      'checkin',
      'pledge',
    ]);
  });
  it('証人の応援は証人の設定が必要で、通常の応援と別に記録する', () => {
    const { id } = create();
    expect(() => addWitnessCheer(id)).toThrow(InvalidInput);
    expect(setWitness(id, { witness: ' アヤ ' })?.witness).toBe('アヤ');
    expect(addWitnessCheer(id)).toMatchObject({ witnessCheers: 1, cheers: 0 });
    expect(getActivity(1).activity[0]).toMatchObject({
      type: 'witness',
      witness: 'アヤ',
      declarationId: id,
    });
    expect(setWitness(id, { witness: '  ' })?.witness).toBeNull();
  });
  it('不正な入力でレコードやフィードを変更しない', () => {
    const { id } = create();
    const before = getActivity();
    for (const input of [
      { cadence: 'yearly' },
      { author: '' },
      { text: ' ' },
      { tags: ['生活', '生活'] },
      { tags: ['未知'] },
      { target: 4 },
      { goalType: 'other' },
      { goalValue: 0 },
    ]) {
      expect(() =>
        createDeclaration({
          author: 'A',
          text: 'B',
          cadence: 'daily',
          ...input,
        }),
      ).toThrow(InvalidInput);
    }
    expect(() => addPledge(id, { supporter: 'ハル', amount: 200 })).toThrow(
      InvalidInput,
    );
    expect(() => addPledge(id, { supporter: ' ', amount: 100 })).toThrow(
      InvalidInput,
    );
    expect(() => setWitness(id, { witness: 'あ'.repeat(51) })).toThrow(
      InvalidInput,
    );
    expect(getActivity()).toEqual(before);
    expect(getDeclaration(id)).toMatchObject({ pledges: [], witness: null });
  });
});

it('一覧には詳細履歴を含めず、リセットは時計とシードとフィードを復元する', () => {
  const initial = listDeclarations();
  const feed = getActivity();
  const { id } = create();
  const summary = listDeclarations().declarations[0];
  expect(summary.id).toBe(id);
  expect(summary).not.toHaveProperty('fullHistory');
  expect(summary).not.toHaveProperty('pledges');
  expect(() => advanceClock(-1)).toThrow(InvalidInput);
  advanceClock(7);
  expect(getClock()).toBe('2021-01-08');
  resetAll();
  expect(getDeclaration(id)).toBeNull();
  expect(getClock()).toBe(initial.now);
  expect(listDeclarations()).toEqual(initial);
  expect(getActivity()).toEqual(feed);
});
