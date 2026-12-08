import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeDb, getDb } from './db/client';
import { declarations } from './db/schema';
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
  setVisibility,
  setWitness,
  TAGS,
} from './store';
import type { CreateDeclarationInput } from './types';

const create = (options: Partial<CreateDeclarationInput> = {}) =>
  createDeclaration({
    author: 'ユウ',
    text: '読書する',
    cadence: 'daily',
    ...options,
  });

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2021-01-01T12:34:56Z'));
  await resetAll();
});
afterEach(() => vi.useRealTimers());

it('実DBの作成・取得・更新と、Drizzleでの削除がstoreに反映される', async () => {
  const { id } = await create({ tags: [TAGS[0]] });
  expect(await getDeclaration(id)).toMatchObject({ id, tags: [TAGS[0]] });
  await addCheer(id);
  await setWitness(id, { witness: 'アヤ' });
  await addWitnessCheer(id);
  const db = await getDb();
  expect(
    await db.select().from(declarations).where(eq(declarations.id, id)),
  ).toMatchObject([{ cheers: 1, witness: 'アヤ', witnessCheers: 1 }]);
  await db.delete(declarations).where(eq(declarations.id, id));
  expect(await getDeclaration(id)).toBeNull();
});

it('接続を閉じて開き直しても宣言・履歴・プレッジ・時計・フィードが残る', async () => {
  const { id } = await create();
  await advanceClock(2);
  await addCheckin(id);
  await addPledge(id, { supporter: 'ソラ', amount: 500 });
  await setVisibility(id, { visibility: 'limited' });
  const record = await getDeclaration(id);
  expect(record?.visibility).toBe('limited');
  const feed = await getActivity();
  await closeDb();
  expect(await getClock()).toBe('2021-01-03');
  expect(await getDeclaration(id)).toEqual(record);
  expect(await getActivity()).toEqual(feed);
});

it('同時チェックインでも目標を超えず、ゴールは一度だけ記録する', async () => {
  const { id } = await create({ target: 2, goalType: 'total', goalValue: 2 });
  await Promise.all(Array.from({ length: 5 }, () => addCheckin(id)));
  expect(await getDeclaration(id)).toMatchObject({ currentPeriodCount: 2 });
  expect(
    (await getActivity()).activity
      .filter((entry) => entry.declarationId === id)
      .map((entry) => entry.type),
  ).toEqual(['goal', 'checkin', 'checkin', 'created']);
});

describe('宣言の公開範囲', () => {
  it('旧スキーマで保存した宣言と履歴を全員に公開として引き継ぐ', async () => {
    const { id } = await create();
    await addCheckin(id);
    const original = await getDeclaration(id);
    await (
      await getDb()
    ).$client.exec('ALTER TABLE declarations DROP COLUMN visibility');
    await closeDb();
    expect(await getDeclaration(id)).toEqual(original);
  });

  it('一覧は公開分と本人の宣言だけを返し、宣言者名は全員分を出現順に返す', async () => {
    const initial = await listDeclarations();
    const shared = await create({ author: '公開の人' });
    expect(shared.visibility).toBe('public');
    const limited = await create({ visibility: 'limited' });
    const hidden = await create({ visibility: 'private' });
    const other = await create({ visibility: 'private', author: '別の人' });
    const db = await getDb();
    for (const record of [shared, limited, hidden]) {
      expect(
        await db
          .select()
          .from(declarations)
          .where(eq(declarations.id, record.id)),
      ).toMatchObject([{ visibility: record.visibility }]);
    }
    const everyone = [shared, ...initial.declarations];
    for (const viewer of [undefined, '', '公開の人']) {
      const list = await listDeclarations(viewer);
      expect(list.declarations).toEqual(everyone);
      expect(list.authors).toEqual([
        '別の人',
        'ユウ',
        '公開の人',
        ...initial.authors,
      ]);
      expect(await getDeclaration(hidden.id, viewer)).toBeNull();
      expect((await getDeclaration(limited.id, viewer))?.visibility).toBe(
        'limited',
      );
    }
    expect((await listDeclarations('ユウ')).declarations).toEqual([
      hidden,
      limited,
      ...everyone,
    ]);
    expect((await getDeclaration(hidden.id, 'ユウ'))?.visibility).toBe(
      'private',
    );
    expect(await getDeclaration(other.id, 'ユウ')).toBeNull();
  });

  it('公開範囲だけを変更し、統計と過去のフィードも現在の公開範囲で絞る', async () => {
    const stats = await getStats();
    const feed = await getActivity(5);
    const { id } = await create({ witness: 'ハル', goalValue: 1 });
    await addCheckin(id);
    await addCheer(id);
    await addWitnessCheer(id);
    await addPledge(id, { supporter: 'ソラ', amount: 500 });
    const original = await getDeclaration(id);
    const publicFeed = await getActivity(5);
    const publicStats = await getStats();
    expect(publicStats.totalDeclarations).toBe(stats.totalDeclarations + 1);
    expect(publicFeed.activity[0].declarationId).toBe(id);
    for (const visibility of ['limited', 'private'] as const) {
      expect((await setVisibility(id, { visibility }))?.visibility).toBe(
        visibility,
      );
      expect(await getDeclaration(id, 'ユウ')).toEqual({
        ...original,
        visibility,
      });
      expect(await getStats()).toEqual(stats);
      expect(await getActivity(5)).toEqual(feed);
    }
    await setVisibility(id, { visibility: 'public' });
    expect(await getStats()).toEqual(publicStats);
    expect(await getActivity(5)).toEqual(publicFeed);
    for (const visibility of ['unknown', null]) {
      await expect(
        createDeclaration({
          author: 'ユウ',
          text: '読む',
          cadence: 'daily',
          visibility,
        }),
      ).rejects.toThrow(InvalidInput);
      await expect(setVisibility(id, { visibility })).rejects.toThrow(
        InvalidInput,
      );
    }
    await expect(setVisibility(id, {})).rejects.toThrow(InvalidInput);
    expect(await getDeclaration(id)).toEqual(original);
    expect(
      await setVisibility('missing', { visibility: 'private' }),
    ).toBeNull();
  });
});

describe('周期と達成履歴', () => {
  it('UTC の日・月と ISO 週年を使う', async () => {
    expect((await create()).currentPeriodKey).toBe('2021-01-01');
    expect((await create({ cadence: 'monthly' })).currentPeriodKey).toBe(
      '2021-01',
    );
    const weekly = await create({ cadence: 'weekly' });
    expect(weekly.currentPeriodKey).toBe('2020-W53');
    await advanceClock(3);
    expect((await getDeclaration(weekly.id))?.currentPeriodKey).toBe(
      '2021-W01',
    );
  });
  it.each(['streak', 'total'] as const)(
    '%s ゴールの達成日はストリークが途切れても残る',
    async (goalType) => {
      const { id } = await create({ goalType, goalValue: 2 });
      expect(await addCheckin(id)).toMatchObject({
        streak: 1,
        goalAchieved: false,
      });
      await advanceClock(1);
      expect((await getDeclaration(id))?.streak).toBe(1);
      expect(await addCheckin(id)).toMatchObject({
        streak: 2,
        goalAchieved: true,
        rewardState: 'received',
      });
      await advanceClock(2);
      expect(await getDeclaration(id)).toMatchObject({
        streak: 0,
        longestStreak: 2,
        goalAchieved: true,
        goalAchievedAt: '2021-01-02',
        rewardState: 'received',
      });
      expect(
        (await getActivity()).activity.filter(
          (entry) => entry.declarationId === id && entry.type === 'goal',
        ),
      ).toHaveLength(1);
    },
  );
  it('周期完了後はチェックインもフィードも増えない', async () => {
    const { id } = await create({ target: 3, goalType: 'total', goalValue: 2 });
    await addCheckin(id);
    expect(await addCheckin(id)).toMatchObject({
      currentPeriodCount: 2,
      currentPeriodDone: false,
      goalAchieved: true,
    });
    expect((await getDeclaration(id))?.fullHistory[0]).toMatchObject({
      partial: true,
      done: false,
    });
    const third = await addCheckin(id);
    expect(third).toMatchObject({
      currentPeriodDone: true,
      total: 3,
      checkins: ['2021-01-01'],
    });
    const feed = await getActivity();
    expect(await addCheckin(id)).toEqual(third);
    expect(await getActivity()).toEqual(feed);
  });
});

describe('応援・証人・フィード', () => {
  it('フィードは新着順で件数を1〜100件に制限する', async () => {
    const { id } = await create({ witness: 'アヤ' });
    for (let index = 0; index < 101; index++) await addWitnessCheer(id);
    const entries = (await getActivity('200')).activity;
    expect(entries).toHaveLength(100);
    expect(
      entries.every((entry, index) => entry.seq === entries[0].seq - index),
    ).toBe(true);
    expect((await getActivity('0')).activity).toEqual(entries.slice(0, 1));
    expect((await getActivity('invalid')).activity).toEqual(
      entries.slice(0, 30),
    );
  });

  it('存在しない宣言への操作は null で、集計を変えない', async () => {
    const before = await getStats();
    const missing = 'missing';
    expect(await getDeclaration(missing)).toBeNull();
    expect(await addCheckin(missing)).toBeNull();
    expect(await addCheer(missing)).toBeNull();
    expect(
      await addPledge(missing, { supporter: 'ソラ', amount: 100 }),
    ).toBeNull();
    expect(await setWitness(missing, { witness: 'アヤ' })).toBeNull();
    expect(await addWitnessCheer(missing)).toBeNull();
    expect(await getStats()).toEqual(before);
  });

  it('プレッジの人数は重複を除き、金額と件数は加算する', async () => {
    const { id } = await create({ goalValue: 1 });
    const before = await getStats();
    await addPledge(id, { supporter: ' ハル ', amount: 100 });
    await addPledge(id, { supporter: 'ハル', amount: 500 });
    await addPledge(id, { supporter: 'ソラ', amount: 1000 });
    expect(await getDeclaration(id)).toMatchObject({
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
    expect((await addCheckin(id))?.rewardState).toBe('received');
    await addCheer(id);
    expect(await getStats()).toMatchObject({
      totalPledged: before.totalPledged + 1600,
      totalCheckins: before.totalCheckins + 1,
      totalCheers: before.totalCheers + 1,
      achievedCount: before.achievedCount + 1,
    });
    expect((await getActivity(3)).activity.map((entry) => entry.type)).toEqual([
      'goal',
      'checkin',
      'pledge',
    ]);
  });
  it('証人の応援は証人の設定が必要で、通常の応援と別に記録する', async () => {
    const { id } = await create();
    await expect(addWitnessCheer(id)).rejects.toThrow(InvalidInput);
    expect((await setWitness(id, { witness: ' アヤ ' }))?.witness).toBe('アヤ');
    expect(await addWitnessCheer(id)).toMatchObject({
      witnessCheers: 1,
      cheers: 0,
    });
    expect((await getActivity(1)).activity[0]).toMatchObject({
      type: 'witness',
      witness: 'アヤ',
      declarationId: id,
    });
    expect((await setWitness(id, { witness: '  ' }))?.witness).toBeNull();
  });
  it('不正な入力でレコードやフィードを変更しない', async () => {
    const { id } = await create();
    const before = await getActivity();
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
      await expect(
        createDeclaration({
          author: 'A',
          text: 'B',
          cadence: 'daily',
          ...input,
        }),
      ).rejects.toThrow(InvalidInput);
    }
    await expect(
      addPledge(id, { supporter: 'ハル', amount: 200 }),
    ).rejects.toThrow(InvalidInput);
    await expect(
      addPledge(id, { supporter: ' ', amount: 100 }),
    ).rejects.toThrow(InvalidInput);
    await expect(setWitness(id, { witness: 'あ'.repeat(51) })).rejects.toThrow(
      InvalidInput,
    );
    expect(await getActivity()).toEqual(before);
    expect(await getDeclaration(id)).toMatchObject({
      pledges: [],
      witness: null,
    });
  });
});

it('一覧には詳細履歴を含めず、リセットは時計とシードとフィードを復元する', async () => {
  const initial = await listDeclarations();
  const feed = await getActivity();
  const { id } = await create();
  const summary = (await listDeclarations()).declarations[0];
  expect(summary.id).toBe(id);
  expect(summary).not.toHaveProperty('fullHistory');
  expect(summary).not.toHaveProperty('pledges');
  await expect(advanceClock(-1)).rejects.toThrow(InvalidInput);
  await advanceClock(7);
  expect(await getClock()).toBe('2021-01-08');
  await resetAll();
  expect(await getDeclaration(id)).toBeNull();
  expect(await getClock()).toBe(initial.now);
  expect(await listDeclarations()).toEqual(initial);
  expect(await getActivity()).toEqual(feed);
});
