import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeDb, getDb } from './db/client';
import { declarations, sessions } from './db/schema';
import { getSessionUser, listMockUsers, logout, mockLogin } from './auth';
import {
  addCheckin,
  addCheer,
  addPledge,
  addReport,
  addReportComment,
  addWitnessCheer,
  advanceClock,
  answerQuestion,
  approve,
  askQuestion,
  createDeclaration,
  createTeam,
  getTeam,
  joinTeam,
  listMyTeams,
  listTeams,
  deleteDraft,
  getActivity,
  getClock,
  getDeclaration,
  getMonthlyReview,
  getProfile,
  getStats,
  getWatchFeed,
  InvalidInput,
  listDeclarations,
  listDrafts,
  listUnanswered,
  listWatched,
  publishDraft,
  reserveMessage,
  requestPause,
  decidePause,
  cancelPause,
  endPause,
  resetAll,
  setDeadline,
  setPledgeGoal,
  setVisibility,
  setWitness,
  TAGS,
  toggleWatch,
} from './store';
import type { CreateDeclarationInput } from './types';

const owner = { id: 'seed-user-1', name: 'ユウタ' };
const create = (options: Partial<CreateDeclarationInput> = {}, user = owner) =>
  createDeclaration(
    {
      text: '読書する',
      cadence: 'daily',
      ...options,
    },
    user,
  );

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2021-01-01T12:34:56Z'));
  await resetAll();
});
afterEach(() => vi.useRealTimers());

describe('月次の振り返り', () => {
  it('自分の公開済み宣言だけを実施月で集計し、到達と検収の確定日を区別する', async () => {
    await (
      await getDb()
    )
      .delete(declarations)
      .where(eq(declarations.userId, owner.id));
    vi.setSystemTime(new Date('2021-03-30T12:00:00Z'));
    const weekly = await create({
      text: '歩く',
      visibility: 'private',
      cadence: 'weekly',
      target: 3,
      goalType: 'total',
      goalValue: 2,
    });
    const approval = await create({
      text: '作品を仕上げる',
      visibility: 'limited',
      witness: '証人',
      requiresApproval: true,
      goalValue: 1,
    });
    await create({ draft: true });
    const other = await create(
      { goalValue: 1 },
      { id: 'seed-user-2', name: '別人' },
    );
    await addCheckin(other.id);
    await addCheckin(weekly.id);
    await advanceClock(1);
    await addCheckin(weekly.id);
    await addCheckin(approval.id);
    await advanceClock(1);
    await addCheckin(weekly.id);
    await approve(approval.id);
    const later = await create({ cadence: 'monthly' });
    await addCheckin(later.id);

    expect(await getMonthlyReview(owner.id, '2021-03', '2021-04-01')).toEqual({
      month: '2021-03',
      totalCheckins: 3,
      activeDeclarations: 2,
      ongoingAtMonthEnd: 1,
      achieved: [{ id: weekly.id, text: weekly.text, at: '2021-03-31' }],
      perDeclaration: [
        { id: weekly.id, text: weekly.text, count: 2 },
        { id: approval.id, text: approval.text, count: 1 },
      ],
    });
    const april = await getMonthlyReview(owner.id, null);
    expect(april).toMatchObject({
      month: '2021-04',
      totalCheckins: 2,
      activeDeclarations: 2,
      ongoingAtMonthEnd: 1,
      achieved: [{ id: approval.id, text: approval.text, at: '2021-04-01' }],
    });
    expect(april.perDeclaration).toContainEqual({
      id: approval.id,
      text: approval.text,
      count: 0,
    });
  });
  it('不正な月とデモ時計より未来の月を拒否する', async () => {
    for (const month of ['', '2021-1', '2020-13', '2021-02'])
      await expect(getMonthlyReview(owner.id, month)).rejects.toThrow(
        InvalidInput,
      );
  });
});

describe('休止', () => {
  const other = { id: 'seed-user-2', name: '証人役' };
  const input = {
    from: '2021-01-01',
    to: '2021-01-14',
    reason: '旅行のため道具が使えません',
  };
  const witnessed = () => create({ witness: '証人' });
  async function request(id: string, dates = input) {
    const result = await requestPause(id, owner, dates);
    return result!.pauses[0].id;
  }

  it('作成時の証人・本人・理由・実在する未来または今日の1〜14日間を要求する', async () => {
    const plain = await create();
    await expect(request(plain.id)).rejects.toThrow(
      '証人がいない宣言は休止できません',
    );
    await setWitness(plain.id, { witness: '後から登録' });
    await expect(request(plain.id)).rejects.toThrow(InvalidInput);
    const { id } = await witnessed();
    await expect(requestPause(id, other, input)).rejects.toThrow(InvalidInput);
    for (const change of [
      { reason: '　短い　' },
      { reason: '字'.repeat(201) },
      { to: '2021-01-15' },
      { from: '2020-12-31' },
      { from: '2021-01-15' },
      { from: '2021-02-30' },
    ]) {
      await expect(
        requestPause(id, owner, { ...input, ...change }),
      ).rejects.toThrow(InvalidInput);
    }
    await request(id);
    await expect(request(id)).rejects.toThrow('承認待ち');
  });

  it('承認まではチェックインでき、承認中は実績と両取りできず、開始日の終了は消費ゼロ', async () => {
    const { id } = await witnessed();
    const pauseId = await request(id);
    await addCheckin(id);
    await expect(
      decidePause(id, owner, { pauseId, approve: true }),
    ).rejects.toThrow(InvalidInput);
    await expect(cancelPause(id, other, { pauseId })).rejects.toThrow(
      InvalidInput,
    );
    await decidePause(id, other, { pauseId, approve: true });
    expect(await getDeclaration(id)).toMatchObject({
      pauseState: 'active',
      total: 0,
      approvedPauseDays: 14,
      pauses: [
        { decidedBy: other.name, decidedAt: '2021-01-01T12:34:56.000Z' },
      ],
    });
    await expect(addCheckin(id)).rejects.toThrow(
      '休止中はチェックインできません',
    );
    await expect(endPause(id, other, { pauseId })).rejects.toThrow(
      InvalidInput,
    );
    await expect(cancelPause(id, owner, { pauseId })).rejects.toThrow(
      InvalidInput,
    );
    await endPause(id, owner, { pauseId });
    expect(await getDeclaration(id)).toMatchObject({
      pauseState: 'none',
      approvedPauseCount: 0,
      approvedPauseDays: 0,
      total: 1,
      pauses: [{ status: 'cancelled' }],
    });
  });

  it('却下・取り消しは枠を消費せず、途中終了は昨日までを数え、承認2回で打ち止め', async () => {
    const { id } = await witnessed();
    const first = await request(id);
    await decidePause(id, other, { pauseId: first, approve: false });
    await expect(
      decidePause(id, other, { pauseId: first, approve: true }),
    ).rejects.toThrow(InvalidInput);
    await cancelPause(id, owner, { pauseId: await request(id) });
    const pauseId = await request(id);
    await decidePause(id, other, { pauseId, approve: true });
    await advanceClock(3);
    await endPause(id, owner, { pauseId });
    expect(await getDeclaration(id)).toMatchObject({
      approvedPauseDays: 3,
      approvedPauseCount: 1,
      pauses: [
        { to: '2021-01-03', status: 'approved' },
        { status: 'cancelled' },
        { status: 'rejected' },
      ],
    });
    await addCheckin(id);
    const later = { ...input, from: '2021-01-05', to: '2021-01-18' };
    await decidePause(id, other, {
      pauseId: await request(id, later),
      approve: true,
    });
    await expect(request(id, later)).rejects.toThrow('累計2回');
    expect(await getDeclaration(id)).toMatchObject({
      approvedPauseDays: 17,
      pauseState: 'none',
    });
    const feed = (await getActivity()).activity.filter(
      (entry) => entry.declarationId === id,
    );
    expect(feed).toContainEqual(
      expect.objectContaining({ type: 'pause-decided', approved: false }),
    );
    expect(feed).toContainEqual(
      expect.objectContaining({ type: 'pause-decided', approved: true }),
    );
    expect(JSON.stringify(feed)).not.toContain(input.reason);
  });

  it('開始日を過ぎた承認で過去の未達を免除できない', async () => {
    const { id } = await witnessed();
    await addCheckin(id);
    const pauseId = await request(id, { ...input, from: '2021-01-02' });
    await advanceClock(2);
    expect(await getDeclaration(id)).toMatchObject({
      pauseState: 'pending',
      streak: 0,
    });
    await expect(
      decidePause(id, other, { pauseId, approve: true }),
    ).rejects.toThrow('開始日を過ぎた');
  });
});

describe('チーム宣言', () => {
  const other = { id: 'seed-user-2', name: '別のメンバー' };

  it('名前を検証し、作成者を最初のメンバーにする', async () => {
    for (const name of ['   ', '名'.repeat(51), null])
      await expect(createTeam(owner, name)).rejects.toThrow(InvalidInput);
    const team = await createTeam(owner, `  ${'名'.repeat(50)}  `);
    expect(team).toMatchObject({
      name: '名'.repeat(50),
      ownerId: owner.id,
      memberCount: 1,
      members: [owner],
    });
    expect(await listTeams(other.id)).toEqual([team]);
    expect(await listMyTeams(owner.id)).toEqual([team]);
    expect(await listMyTeams(other.id)).toEqual([]);
  });

  it('参加は冪等で、未参加・存在しないチームに宣言を紐づけられない', async () => {
    const team = await createTeam(owner, '読書会');
    for (const teamId of [team.id, 'missing'])
      await expect(create({ teamId }, other)).rejects.toThrow(InvalidInput);
    expect(await joinTeam('missing', other)).toBeNull();
    expect(await getTeam('missing')).toBeNull();
    const joined = await joinTeam(team.id, other);
    expect(joined).toMatchObject({ memberCount: 2, isMember: true });
    expect(await joinTeam(team.id, other)).toEqual(joined);
    expect((await listMyTeams(other.id))[0].members).toHaveLength(2);
    const declaration = await create({ teamId: team.id }, other);
    expect(await getDeclaration(declaration.id)).toMatchObject({
      teamId: team.id,
      teamName: '読書会',
    });
  });

  it('閲覧者に見えるチーム宣言だけを集計し、同一周期のチェックインも個別に数える', async () => {
    const { id: teamId } = await createTeam(owner, '読書会');
    await joinTeam(teamId, other);
    const publicRecord = await create(
      { teamId, target: 2, goalType: 'total', goalValue: 2 },
      other,
    );
    await addCheckin(publicRecord.id);
    await addCheckin(publicRecord.id);
    const privateRecord = await create({
      teamId,
      visibility: 'private',
      goalValue: 1,
    });
    await addCheckin(privateRecord.id);
    const limitedRecord = await create({ teamId, visibility: 'limited' });
    await create({ teamId, draft: true });
    await create();
    for (const viewer of [undefined, other.id]) {
      expect(await getTeam(teamId, viewer)).toMatchObject({
        isMember: Boolean(viewer),
        totalCheckins: 2,
        achievedCount: 1,
        declarations: [{ id: publicRecord.id }],
      });
    }
    expect(await getTeam(teamId, owner.id)).toMatchObject({
      isMember: true,
      totalCheckins: 3,
      achievedCount: 2,
      declarations: [
        { id: limitedRecord.id },
        { id: privateRecord.id },
        { id: publicRecord.id },
      ],
    });
  });
});

describe('宣言の続編', () => {
  it('存在し、達成が確定した本人の公開済み宣言だけを前作にできる', async () => {
    const parent = await create({
      goalValue: 1,
      witness: '証人',
      requiresApproval: true,
    });
    const sequel = () => create({ predecessorId: parent.id });
    for (const predecessorId of ['', 'missing', 'seed-draft-1'])
      await expect(create({ predecessorId })).rejects.toThrow(InvalidInput);
    await expect(sequel()).rejects.toThrow(InvalidInput);
    await addCheckin(parent.id);
    await expect(sequel()).rejects.toThrow(InvalidInput);
    await approve(parent.id);
    await expect(
      create({ predecessorId: parent.id }, { id: 'seed-user-2', name: '別人' }),
    ).rejects.toThrow(InvalidInput);
    await addCheer(parent.id);
    const child = await sequel();
    expect(child).toMatchObject({
      predecessorId: parent.id,
      confirmed: false,
      checkins: [],
      cheers: 0,
    });
    const events = (await getActivity()).activity.filter(
      (entry) => entry.declarationId === child.id,
    );
    expect(events).toMatchObject([
      { type: 'sequel', predecessorText: parent.text },
    ]);
  });

  it('前作と続編を個別の公開範囲で絞り、下書きは公開時だけフィードに載せる', async () => {
    const parent = await create({ text: '前作', goalValue: 1 });
    await addCheckin(parent.id);
    const child = await create({
      predecessorId: parent.id,
      visibility: 'limited',
    });
    const hidden = await create({
      predecessorId: parent.id,
      visibility: 'private',
    });
    const draft = await create({ predecessorId: parent.id, draft: true });
    const link = ({ id, text }: typeof child) => ({ id, text });
    expect((await getDeclaration(parent.id, owner.id))?.sequels).toEqual(
      [draft, hidden, child].map(link),
    );
    for (const viewer of [undefined, 'seed-user-2'])
      expect((await getDeclaration(parent.id, viewer))?.sequels).toEqual([
        link(child),
      ]);
    expect(
      (await getActivity()).activity.some(
        (entry) => entry.declarationId === draft.id,
      ),
    ).toBe(false);
    await publishDraft(draft.id, owner);
    const events = async () =>
      (await getActivity()).activity.filter(
        (entry) => entry.declarationId === draft.id,
      );
    expect(await events()).toMatchObject([
      { type: 'sequel', predecessorText: parent.text },
    ]);
    await setVisibility(parent.id, { visibility: 'limited' });
    expect((await getDeclaration(child.id))?.predecessor).toEqual(link(parent));
    expect(await events()).toMatchObject([
      { type: 'sequel', predecessorText: '' },
    ]);
    await setVisibility(parent.id, { visibility: 'private' });
    expect((await getDeclaration(child.id))?.predecessor).toBeNull();
    expect((await getDeclaration(child.id, owner.id))?.predecessor).toEqual(
      link(parent),
    );
    expect(await events()).toMatchObject([
      { type: 'sequel', predecessorText: '' },
    ]);
  });
});

describe('宣言のリレー', () => {
  const runner = { id: 'seed-user-2', name: '次の人' };

  it('閲覧できる達成確定済みの他人の宣言だけを引き継げる', async () => {
    const root = await create({
      goalValue: 1,
      witness: '証人',
      requiresApproval: true,
    });
    const relay = () => create({ relayFromId: root.id }, runner);
    for (const relayFromId of ['', 'missing', 'seed-draft-1'])
      await expect(create({ relayFromId }, runner)).rejects.toThrow(
        InvalidInput,
      );
    await expect(relay()).rejects.toThrow(InvalidInput);
    await addCheckin(root.id);
    await expect(relay()).rejects.toThrow(InvalidInput);
    await approve(root.id);
    await expect(create({ relayFromId: root.id })).rejects.toThrow(
      InvalidInput,
    );
    await setVisibility(root.id, { visibility: 'private' });
    await expect(relay()).rejects.toThrow(InvalidInput);
    expect(await getDeclaration(root.id, owner.id)).toMatchObject({
      relayId: null,
      relayOrder: null,
      relayLegs: [],
    });
    await setVisibility(root.id, { visibility: 'limited' });
    expect(await relay()).toMatchObject({ relayId: root.id, relayOrder: 2 });
  });

  it('分岐もチェーン全体で採番し、系譜とイベントは各宣言の公開範囲を守る', async () => {
    const root = await create({ text: '元のテーマ', goalValue: 1 });
    await addCheckin(root.id);
    const pass = (options: Partial<CreateDeclarationInput>) =>
      create({ relayFromId: root.id, ...options }, runner);
    const [second, third] = await Promise.all([
      pass({ text: '編集したテーマ', goalValue: 1 }),
      pass({ visibility: 'private' }),
    ]);
    await addCheckin(second.id);
    const draft = await create({ relayFromId: second.id, draft: true });
    const last = await pass({ visibility: 'limited' });
    const legs = async (viewer?: string) =>
      (await getDeclaration(second.id, viewer))?.relayLegs;
    expect(await legs()).toEqual([
      {
        id: root.id,
        name: owner.name,
        text: root.text,
        order: 1,
        confirmed: true,
      },
      {
        id: second.id,
        name: runner.name,
        text: second.text,
        order: 2,
        confirmed: true,
      },
      {
        id: last.id,
        name: runner.name,
        text: last.text,
        order: 5,
        confirmed: false,
      },
    ]);
    expect((await legs(owner.id))?.map((leg) => leg.id)).toEqual([
      root.id,
      second.id,
      draft.id,
      last.id,
    ]);
    expect((await legs(runner.id))?.map((leg) => leg.id)).toEqual([
      root.id,
      second.id,
      third.id,
      last.id,
    ]);
    const events = async (id: string) =>
      (await getActivity()).activity.filter(
        (entry) => entry.declarationId === id,
      );
    expect(await events(draft.id)).toEqual([]);
    await publishDraft(draft.id, owner);
    expect(await events(draft.id)).toMatchObject([
      { type: 'relay', fromName: runner.name, sourceText: second.text },
    ]);
    await setVisibility(second.id, { visibility: 'limited' });
    expect(await events(draft.id)).toMatchObject([
      { type: 'relay', fromName: '', sourceText: '' },
    ]);
  });
});

describe('宣言の下書き', () => {
  const other = { id: 'seed-user-2' };

  it('下書きは本人の下書き一覧・詳細にだけ表示し、公開集計やフィードを変えない', async () => {
    const beforeStats = await getStats();
    const beforeFeed = await getActivity();
    const beforeProfile = await getProfile(owner.id);
    const ids = [];
    for (const visibility of ['public', 'limited', 'private'] as const) {
      const { id } = await create({ draft: true, visibility });
      ids.unshift(id);
      expect(await getDeclaration(id, owner.id)).toMatchObject({
        draft: true,
        visibility,
      });
      expect(await getDeclaration(id, other.id)).toBeNull();
      expect(await getDeclaration(id)).toBeNull();
      expect(await addCheckin(id)).toBeNull();
      expect(await setVisibility(id, { visibility: 'public' })).toBeNull();
    }
    expect((await listDrafts(owner.id)).map(({ id }) => id)).toEqual([
      ...ids,
      'seed-draft-1',
    ]);
    expect(await listDrafts(other.id)).toEqual([]);
    for (const viewer of [undefined, owner.id, other.id]) {
      expect(
        (await listDeclarations(viewer)).declarations.every(
          (record) => !record.draft,
        ),
      ).toBe(true);
    }
    expect(await getStats()).toEqual(beforeStats);
    expect(await getProfile(owner.id)).toEqual(beforeProfile);
    expect(await getActivity()).toEqual(beforeFeed);
  });

  it('公開日に通常の宣言になり、作成イベントは一度だけ記録される', async () => {
    const { id, createdAt } = await create({ draft: true });
    const { now } = await advanceClock(3);
    expect(now).not.toBe(createdAt);
    expect(await publishDraft(id, other)).toBeNull();
    expect(await publishDraft(id, owner)).toMatchObject({
      id,
      draft: false,
      createdAt: now,
    });
    expect(await publishDraft(id, owner)).toBeNull();
    expect(await deleteDraft(id, owner)).toBeNull();
    expect(
      (await listDrafts(owner.id)).some((record) => record.id === id),
    ).toBe(false);
    expect((await listDeclarations()).declarations).toContainEqual(
      expect.objectContaining({ id, createdAt: now }),
    );
    expect(
      (await getActivity(100)).activity.filter(
        (entry) => entry.declarationId === id,
      ),
    ).toEqual([expect.objectContaining({ type: 'created', at: now })]);
    expect(await addCheckin(id)).toMatchObject({ total: 1 });
  });

  it('下書きを削除できるのは本人だけ', async () => {
    const { id } = await create({ draft: true });
    expect(await deleteDraft(id, other)).toBeNull();
    expect(await deleteDraft(id, owner)).toEqual({ id });
    expect(await getDeclaration(id, owner.id)).toBeNull();
    expect(await publishDraft(id, owner)).toBeNull();
  });
});

describe('応援目標額', () => {
  it('プレッジ総額が目標以上なら、宣言の達成前でも応援目標に到達する', async () => {
    const record = await create({ pledgeGoal: 600 });
    expect(record).toMatchObject({ pledgeGoal: 600, pledgeGoalReached: false });
    const pledge = (amount: number) =>
      addPledge(record.id, { supporter: 'ハル', amount });
    expect(await pledge(100)).toMatchObject({ pledgeGoalReached: false });
    expect(await pledge(500)).toMatchObject({
      pledgeTotal: 600,
      pledgeGoalReached: true,
      goalAchieved: false,
      rewardState: 'escrow',
    });
    expect(await pledge(100)).toMatchObject({ pledgeGoalReached: true });
  });

  it('作成・更新ともに範囲外、小数、文字列を拒否する', async () => {
    const { id } = await create({ pledgeGoal: 100 });
    for (const pledgeGoal of [99, 100001, 100.5, '100']) {
      await expect(
        createDeclaration(
          { text: '読書', cadence: 'daily', pledgeGoal },
          owner,
        ),
      ).rejects.toThrow(InvalidInput);
      await expect(setPledgeGoal(id, owner, { pledgeGoal })).rejects.toThrow(
        InvalidInput,
      );
    }
    await expect(setPledgeGoal(id, owner, {})).rejects.toThrow(InvalidInput);
    expect((await getDeclaration(id))?.pledgeGoal).toBe(100);
  });

  it('未設定からの設定・変更・解除は宣言者本人だけができる', async () => {
    const { id, pledgeGoal } = await create();
    expect(pledgeGoal).toBeNull();
    await addPledge(id, { supporter: 'ハル', amount: 100 });
    const reader = { id: 'seed-user-2' };
    await expect(
      setPledgeGoal(id, reader, { pledgeGoal: 100 }),
    ).rejects.toThrow(InvalidInput);
    expect(await setPledgeGoal(id, owner, { pledgeGoal: 100 })).toMatchObject({
      pledgeGoalReached: true,
    });
    await expect(
      setPledgeGoal(id, reader, { pledgeGoal: null }),
    ).rejects.toThrow(InvalidInput);
    expect(
      await setPledgeGoal(id, owner, { pledgeGoal: 100000 }),
    ).toMatchObject({ pledgeGoalReached: false });
    expect((await getDeclaration(id))?.pledgeGoal).toBe(100000);
    await setPledgeGoal(id, owner, { pledgeGoal: null });
    expect(await getDeclaration(id)).toMatchObject({
      pledgeGoal: null,
      pledgeGoalReached: false,
      pledgeTotal: 100,
    });
  });
});

describe('予約応援', () => {
  const supporter = { id: 'seed-user-2', name: 'ハル' };
  const body = '毎日続けたね、おめでとう！';

  it('確定前は投稿者にも本文を返さず、通常モードでは到達時に詳細でのみ公開する', async () => {
    const { id } = await create({ goalValue: 1 });
    const result = await reserveMessage(id, supporter, { body: ` ${body}　` });
    for (const detail of [
      result,
      await getDeclaration(id, supporter.id),
      await getDeclaration(id, owner.id),
      await getDeclaration(id),
    ]) {
      expect(detail).toMatchObject({
        reservedCount: 1,
        reservedMessages: null,
      });
      expect(JSON.stringify(detail)).not.toContain(body);
    }
    const feed = await getActivity(1);
    expect(feed.activity[0]).toMatchObject({
      type: 'reserve',
      declarationId: id,
      supporter: supporter.name,
    });
    expect(feed.activity[0]).not.toHaveProperty('body');
    expect(JSON.stringify(feed)).not.toContain(body);
    await addCheckin(id);
    expect((await getDeclaration(id))?.reservedMessages).toEqual([
      { supporter: supporter.name, body, at: new Date().toISOString() },
    ]);
    const summary = (await listDeclarations()).declarations.find(
      (item) => item.id === id,
    );
    expect(summary).toMatchObject({ reservedCount: 1 });
    expect(summary).not.toHaveProperty('reservedMessages');
    await expect(reserveMessage(id, supporter, { body })).rejects.toThrow(
      '達成確定後は予約できません',
    );
  });

  it('検収モードはゴール到達後も予約でき、検収までは本文を公開しない', async () => {
    const { id } = await create({
      goalValue: 1,
      requiresApproval: true,
      witness: '証人',
    });
    await reserveMessage(id, supporter, { body });
    await addCheckin(id);
    expect((await getDeclaration(id))?.reservedMessages).toBeNull();
    await reserveMessage(id, supporter, { body: 'よく頑張ったね' });
    await approve(id);
    expect(
      (await getDeclaration(id))?.reservedMessages?.map(
        (message) => message.body,
      ),
    ).toEqual([body, 'よく頑張ったね']);
  });

  it('自分の宣言と範囲外の本文を拒否し、trim後300文字まで受け付ける', async () => {
    const { id } = await create();
    await expect(reserveMessage(id, owner, { body })).rejects.toThrow(
      '自分の宣言には予約応援できません',
    );
    for (const invalid of ['　', 'あ'.repeat(301)])
      await expect(
        reserveMessage(id, supporter, { body: invalid }),
      ).rejects.toThrow(InvalidInput);
    expect(
      await reserveMessage(id, supporter, { body: ` ${'🎉'.repeat(300)} ` }),
    ).toMatchObject({ reservedCount: 1 });
  });
});

describe('証人による検収', () => {
  it('検収モードでは証人を省略・解除できない', async () => {
    for (const witness of [undefined, '　'])
      await expect(create({ requiresApproval: true, witness })).rejects.toThrow(
        '検収モードには証人の設定が必要です',
      );
    const { id } = await create({ requiresApproval: true, witness: 'ハル' });
    await expect(setWitness(id, { witness: null })).rejects.toThrow(
      InvalidInput,
    );
  });

  it('ゴール到達では応援を保留し、締切後も一度だけ検収して達成を確定できる', async () => {
    const { id } = await create({
      requiresApproval: true,
      witness: 'ハル',
      goalValue: 1,
      deadline: '2021-01-01',
    });
    await addPledge(id, { supporter: 'アキ', amount: 500 });
    await expect(approve(id)).rejects.toThrow('ゴール到達前');
    const { achievedCount } = await getStats();
    expect(await addCheckin(id)).toMatchObject({
      goalAchieved: true,
      verified: false,
      confirmed: false,
      rewardState: 'escrow',
      approvedAt: null,
    });
    expect((await getStats()).achievedCount).toBe(achievedCount);
    const { now } = await advanceClock(2);
    expect(await getDeclaration(id)).toMatchObject({
      daysLeft: -2,
      confirmed: false,
      rewardState: 'escrow',
    });
    await approve(id);
    await expect(approve(id)).rejects.toThrow('すでに検収済み');
    expect(await getDeclaration(id)).toMatchObject({
      verified: true,
      confirmed: true,
      rewardState: 'received',
      approvedAt: now,
    });
    expect((await getStats()).achievedCount).toBe(achievedCount + 1);
    expect(
      (await getActivity()).activity.filter(
        (event) => event.declarationId === id && event.type === 'approved',
      ),
    ).toMatchObject([{ witness: 'ハル', at: now }]);
  });

  it('通常モードでは検収できず、ゴール到達で達成が確定する', async () => {
    const record = await create({ goalValue: 1 });
    expect(record).toMatchObject({
      requiresApproval: false,
      verified: true,
      confirmed: false,
    });
    expect(await addCheckin(record.id)).toMatchObject({
      confirmed: true,
      rewardState: 'received',
      approvedAt: null,
    });
    await expect(approve(record.id)).rejects.toThrow(
      '検収モードではありません',
    );
  });
});

describe('ゴールの締切', () => {
  it('締切がない宣言は残日数を持たず、シードの1件だけが14日後に締切を迎える', async () => {
    expect(await create()).toMatchObject({
      deadline: null,
      daysLeft: null,
      deadlinePassed: false,
    });
    const { declarations } = await listDeclarations();
    expect(
      declarations.filter((record) => record.deadline !== null),
    ).toMatchObject([{ deadline: '2021-01-15', daysLeft: 14 }]);
  });

  it('デモ時計で残日数が減り、締切の翌日から期限切れになるが、その後も達成できる', async () => {
    const record = await create({ deadline: '2021-01-02', goalValue: 1 });
    expect(record).toMatchObject({
      deadline: '2021-01-02',
      daysLeft: 1,
      deadlinePassed: false,
    });
    await advanceClock(1);
    expect(await getDeclaration(record.id)).toMatchObject({
      daysLeft: 0,
      deadlinePassed: false,
    });
    await advanceClock(1);
    expect(await getDeclaration(record.id)).toMatchObject({
      daysLeft: -1,
      deadlinePassed: true,
      goalAchieved: false,
    });
    await addCheckin(record.id);
    expect(await getDeclaration(record.id)).toMatchObject({
      daysLeft: -1,
      deadlinePassed: false,
      goalAchieved: true,
    });
  });

  it('過去日、不正な形式、存在しない日を拒否する', async () => {
    for (const deadline of [
      '2020-12-31',
      '2021-2-01',
      '2021-02-29',
      '2021-13-01',
      '',
    ])
      await expect(create({ deadline })).rejects.toThrow(InvalidInput);
  });

  it('本人だけが現在のデモ日以降へ変更でき、nullで解除できる', async () => {
    const { id } = await create({ deadline: '2021-01-01' });
    await advanceClock(3);
    const reader = { id: 'seed-user-2' };
    for (const deadline of ['2021-01-04', null])
      await expect(setDeadline(id, reader, { deadline })).rejects.toThrow(
        InvalidInput,
      );
    await expect(
      setDeadline(id, owner, { deadline: '2021-01-03' }),
    ).rejects.toThrow(InvalidInput);
    await expect(setDeadline(id, owner, {})).rejects.toThrow(InvalidInput);
    expect(
      await setDeadline(id, owner, { deadline: '2021-01-04' }),
    ).toMatchObject({ daysLeft: 0, deadlinePassed: false });
    expect((await getDeclaration(id))?.deadline).toBe('2021-01-04');
    await setDeadline(id, owner, { deadline: null });
    expect(await getDeclaration(id)).toMatchObject({
      deadline: null,
      daysLeft: null,
      deadlinePassed: false,
    });
  });
});

describe('宣言ウォッチ', () => {
  const reader = { id: 'seed-user-2' };

  it('宣言単位で登録・解除し、登録順の一覧と最新の動きを返す', async () => {
    const limited = await create({ visibility: 'limited' });
    const shared = await create();
    await create();
    expect(await toggleWatch(shared.id, reader)).toEqual({ watching: true });
    await advanceClock(1);
    await toggleWatch(limited.id, reader);
    await addReport(limited.id, owner, { body: '途中経過' });
    expect((await listWatched(reader.id)).map((record) => record.id)).toEqual([
      limited.id,
      shared.id,
    ]);
    expect(await getWatchFeed(reader.id, 2)).toMatchObject([
      { declarationId: limited.id, type: 'report', body: '途中経過' },
      { declarationId: shared.id, type: 'created' },
    ]);
    expect(await getDeclaration(limited.id, reader.id)).toMatchObject({
      watching: true,
      watcherCount: 1,
    });
    expect(await getDeclaration(limited.id)).toMatchObject({
      watching: false,
      watcherCount: 1,
    });
    expect(await listWatched(owner.id)).toEqual([]);
    expect(await getWatchFeed(owner.id)).toEqual([]);
    expect(await toggleWatch(shared.id, reader)).toEqual({ watching: false });
    expect(await getDeclaration(shared.id, reader.id)).toMatchObject({
      watching: false,
      watcherCount: 0,
    });
    expect((await listWatched(reader.id)).map((record) => record.id)).toEqual([
      limited.id,
    ]);
    expect(
      (await getWatchFeed(reader.id)).map((entry) => entry.declarationId),
    ).toEqual([limited.id, limited.id]);
  });

  it('自分の宣言は拒否し、非公開化された宣言は取得・操作できない', async () => {
    const { id } = await create();
    await expect(toggleWatch(id, owner)).rejects.toThrow(
      '自分の宣言はウォッチできません',
    );
    await toggleWatch(id, reader);
    await setVisibility(id, { visibility: 'private' });
    expect(await toggleWatch(id, reader)).toBeNull();
    expect(await getDeclaration(id, reader.id)).toBeNull();
    expect(await listWatched(reader.id)).toEqual([]);
    expect(await getWatchFeed(reader.id)).toEqual([]);
    expect(await toggleWatch(id, { id: 'seed-user-3' })).toBeNull();
    expect(await getDeclaration(id, owner.id)).toMatchObject({
      watching: false,
      watcherCount: 1,
    });
  });
});

describe('宣言者への質問', () => {
  const reader = { id: 'seed-user-2', name: 'サクラ' };

  it('他人の限定公開宣言には質問でき、自分の宣言と非公開宣言には質問できない', async () => {
    const { id } = await create({ visibility: 'limited' });
    await expect(askQuestion(id, owner, { body: '質問' })).rejects.toThrow(
      InvalidInput,
    );
    for (const body of [' ', '字'.repeat(301)])
      await expect(askQuestion(id, reader, { body })).rejects.toThrow(
        InvalidInput,
      );
    const body = '🌱'.repeat(300);
    const result = await askQuestion(id, reader, { body: ` ${body} ` });
    expect(result?.questions).toMatchObject([
      { asker: reader.name, body, answer: null, answeredAt: null },
    ]);
    expect(result?.questions[0]).not.toHaveProperty('askerUserId');
    expect(
      (await listDeclarations(owner.id)).declarations.find(
        (record) => record.id === id,
      ),
    ).not.toHaveProperty('questions');
    await setVisibility(id, { visibility: 'private' });
    expect(await askQuestion(id, reader, { body: '質問' })).toBeNull();
  });

  it('未回答は宣言者別に新しい順、詳細は古い順で、回答は本人が一度だけ投稿できる', async () => {
    const { id, text } = await create();
    const other = await create({}, reader);
    const first = (await askQuestion(id, reader, { body: '最初' }))!
      .questions[0];
    const second = (await askQuestion(id, reader, { body: '次' }))!
      .questions[1];
    await askQuestion(other.id, owner, { body: '別の宣言' });
    expect(await listUnanswered(owner.id)).toEqual(
      [second, first].map((question) => ({
        ...question,
        declarationId: id,
        declarationText: text,
      })),
    );
    expect(
      await answerQuestion(other.id, first.id, reader, { body: '回答' }),
    ).toBeNull();
    await expect(
      answerQuestion(id, first.id, reader, { body: '回答' }),
    ).rejects.toThrow(InvalidInput);
    for (const body of [' ', '字'.repeat(1001)])
      await expect(
        answerQuestion(id, first.id, owner, { body }),
      ).rejects.toThrow(InvalidInput);
    const answer = '🌱'.repeat(1000);
    await advanceClock(1);
    await answerQuestion(id, first.id, owner, { body: ` ${answer} ` });
    await expect(
      answerQuestion(id, first.id, owner, { body: '変更' }),
    ).rejects.toThrow(InvalidInput);
    expect(await getDeclaration(id)).toMatchObject({
      questions: [
        { ...first, answer, answeredAt: '2021-01-02T12:34:56.000Z' },
        second,
      ],
      reports: [],
    });
    expect(await listUnanswered(owner.id)).toMatchObject([{ id: second.id }]);
  });
});

describe('中間報告', () => {
  const reader = { id: 'seed-user-2', name: 'サクラ' };

  it('同じ名前でも本人以外は投稿できない', async () => {
    const { id } = await create();
    await expect(
      addReport(id, { ...reader, name: owner.name }, { body: '進捗' }),
    ).rejects.toThrow('中間報告は宣言者本人のみ投稿できます');
    expect((await getDeclaration(id))?.reports).toEqual([]);
    expect((await getActivity(1)).activity[0].type).toBe('created');
  });

  it('本文をtrimして保存し、詳細では新しい順、フィードでは本文付きで返す', async () => {
    const { id } = await create();
    for (const body of ['  ', '本'.repeat(501)])
      await expect(addReport(id, owner, { body })).rejects.toThrow(
        InvalidInput,
      );
    const body = '📖'.repeat(500);
    await addReport(id, owner, { body: ` ${body} ` });
    const result = await addReport(id, owner, { body: '続' });
    expect(result?.reports.map((report) => report.body)).toEqual(['続', body]);
    expect((await getDeclaration(id))?.reports).toEqual(result?.reports);
    expect(
      (await listDeclarations()).declarations.find(
        (record) => record.id === id,
      ),
    ).not.toHaveProperty('reports');
    expect((await getActivity(2)).activity).toMatchObject([
      { type: 'report', declarationId: id, body: '続' },
      { type: 'report', declarationId: id, body },
    ]);
  });

  it('本人も他者も応援でき、コメントは古い順で対象の報告だけに付く', async () => {
    const { id } = await create();
    const result = await addReport(id, owner, { body: '読了' });
    const reportId = result!.reports[0].id;
    expect(
      await addReportComment('seed-1', reportId, reader, { body: '別の宣言' }),
    ).toBeNull();
    for (const body of [' ', '本'.repeat(201)])
      await expect(
        addReportComment(id, reportId, reader, { body }),
      ).rejects.toThrow(InvalidInput);
    const body = '👏'.repeat(200);
    await addReportComment(id, reportId, reader, { body: ` ${body} ` });
    const detail = await addReportComment(id, reportId, owner, {
      body: 'ありがとう',
    });
    expect(detail?.reports[0].comments).toMatchObject([
      { author: reader.name, body },
      { author: owner.name, body: 'ありがとう' },
    ]);
    expect((await getDeclaration(id))?.reports).toEqual(detail?.reports);
  });
});

describe('宣言者のプロフィール', () => {
  const takumi = { id: 'seed-user-7', name: 'タクミ' };

  it('存在しないユーザーは null、非公開宣言しかないユーザーは空のプロフィールを返す', async () => {
    expect(await getProfile('missing')).toBeNull();
    expect(await getDeclaration('seed-7', takumi.id)).toMatchObject({
      visibility: 'private',
      userId: takumi.id,
      pledgeTotal: expect.any(Number),
    });
    expect(await getProfile(takumi.id)).toEqual({
      user: takumi,
      declarationCount: 0,
      achievedCount: 0,
      activeCount: 0,
      longestStreak: 0,
      totalPledged: 0,
      badges: [],
      declarations: [],
    });
  });

  it('本人の公開宣言だけを一覧・集計の対象とし、同じバッジを一度だけ返す', async () => {
    const first = await create({ goalValue: 7 }, takumi);
    const second = await create({}, takumi);
    const limited = await create(
      { visibility: 'limited', goalValue: 1 },
      takumi,
    );
    await addPledge(limited.id, { supporter: 'アヤ', amount: 1000 });
    await addPledge(first.id, { supporter: 'アヤ', amount: 500 });
    await addPledge(second.id, { supporter: 'アヤ', amount: 100 });
    for (let day = 0; day < 7; day++) {
      if (day > 0) await advanceClock(1);
      await addCheckin(first.id);
      await addCheckin(second.id);
    }
    await addCheckin(limited.id);
    const profile = await getProfile(takumi.id);
    expect(profile).toMatchObject({
      user: takumi,
      declarationCount: 2,
      achievedCount: 1,
      activeCount: 2,
      longestStreak: 7,
      totalPledged: 600,
      badges: [{ id: 'streak-7', label: '7日連続' }],
    });
    expect(profile?.declarations.map(({ id }) => id).sort()).toEqual(
      [first.id, second.id].sort(),
    );
  });
});

describe('モックログイン', () => {
  it('既存ユーザーの連携は重複せず、ログアウトは該当セッションだけを削除する', async () => {
    const first = await mockLogin('line', { userId: owner.id });
    const second = await mockLogin('line', { userId: owner.id });
    await mockLogin('google', { userId: owner.id });
    expect(
      (await listMockUsers()).find((user) => user.id === owner.id)?.providers,
    ).toEqual(['google', 'line']);
    expect(second.session.token).not.toBe(first.session.token);
    await logout(first.session.token);
    expect(await getSessionUser(first.session.token)).toBeNull();
    expect(await getSessionUser(second.session.token)).toEqual(second.user);
  });
  it('新規ユーザー・連携・セッションを永続化し、リセットでシードに戻す', async () => {
    const initial = await listMockUsers();
    expect(initial).toHaveLength(10);
    const { user, session } = await mockLogin('google', { name: ' テスト ' });
    await closeDb();
    expect(await getSessionUser(session.token)).toEqual(user);
    expect(await listMockUsers()).toContainEqual({
      id: user.id,
      name: 'テスト',
      providers: ['google'],
    });
    await resetAll();
    expect(await listMockUsers()).toEqual(initial);
    expect(await getSessionUser(session.token)).toBeNull();
  });
  it('期限ちょうどでセッションを削除し、不明なトークンも受け付けない', async () => {
    const { session } = await mockLogin('line', { userId: owner.id });
    expect(session.expiresAt).toBe('2021-01-08T12:34:56.000Z');
    vi.setSystemTime(new Date(session.expiresAt));
    expect(await getSessionUser(session.token)).toBeNull();
    expect(await (await getDb()).select().from(sessions)).toEqual([]);
    expect(await getSessionUser('unknown')).toBeNull();
  });
  it('不正なプロバイダ・名前・ユーザー指定を拒否する', async () => {
    await expect(mockLogin('other', { userId: owner.id })).rejects.toThrow(
      InvalidInput,
    );
    for (const selection of [
      { name: '' },
      { name: '  ' },
      { name: '字'.repeat(51) },
      { userId: 'unknown' },
      {},
      { name: '名前', userId: owner.id },
    ]) {
      await expect(mockLogin('line', selection)).rejects.toThrow(InvalidInput);
    }
  });
});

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
  expect(record).toMatchObject({ visibility: 'limited', userId: owner.id });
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
  it('旧DBではシードだけに所有者を補い、同じ名前の追加宣言は引き取らない', async () => {
    const { id } = await create();
    await (
      await getDb()
    ).$client.exec(
      'ALTER TABLE declarations DROP COLUMN user_id, DROP COLUMN team_id; DROP TABLE questions, watches, team_members, teams, session, account, "user"',
    );
    await closeDb();
    expect(await listMockUsers()).toHaveLength(10);
    expect(await getDeclaration('seed-1')).toMatchObject({ userId: owner.id });
    expect(await getDeclaration(id)).toMatchObject({
      userId: null,
      teamId: null,
      teamName: null,
    });
    await setVisibility(id, { visibility: 'private' });
    expect(await getDeclaration(id)).toBeNull();
    expect(await getDeclaration(id, owner.id)).toBeNull();
  });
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

  it('一覧は公開分と本人の宣言だけを返し、同名の他人には公開しない', async () => {
    const initial = await listDeclarations();
    const shared = await create();
    expect(shared.visibility).toBe('public');
    const limited = await create({ visibility: 'limited' });
    const hidden = await create({ visibility: 'private' });
    const { user } = await mockLogin('google', { name: owner.name });
    const other = await create({ visibility: 'private' }, user);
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
    for (const viewer of [undefined, '', owner.name]) {
      const list = await listDeclarations(viewer);
      expect(list.declarations).toEqual(everyone);
      expect(await getDeclaration(hidden.id, viewer)).toBeNull();
      expect((await getDeclaration(limited.id, viewer))?.visibility).toBe(
        'limited',
      );
    }
    expect((await listDeclarations(owner.id)).declarations).toEqual([
      hidden,
      limited,
      ...everyone,
    ]);
    expect((await getDeclaration(hidden.id, owner.id))?.visibility).toBe(
      'private',
    );
    expect(await getDeclaration(other.id, owner.id)).toBeNull();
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
      expect(await getDeclaration(id, owner.id)).toEqual({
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
        createDeclaration(
          {
            text: '読む',
            cadence: 'daily',
            visibility,
          },
          owner,
        ),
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
  it('プレッジと証人のコメントを区別して履歴とフィードに残す', async () => {
    const { id } = await create({ witness: 'アヤ' });
    const pledge = { supporter: 'ハル', amount: 100 };
    const comment = '🌸'.repeat(100);
    await addPledge(id, { ...pledge, comment: ` ${comment} ` });
    await addWitnessCheer(id, { comment: ' 見守っています ' });
    await addPledge(id, { ...pledge, comment: '　' });
    await addWitnessCheer(id);
    expect(await getDeclaration(id)).toMatchObject({
      pledges: [
        { ...pledge, comment: null },
        { ...pledge, comment },
      ],
      witnessComments: [
        { witness: 'アヤ', comment: '見守っています', at: '2021-01-01' },
      ],
    });
    expect((await getActivity(4)).activity).toMatchObject([
      { type: 'witness', comment: null },
      { type: 'pledge', comment: null },
      { type: 'witness', witness: 'アヤ', comment: '見守っています' },
      { type: 'pledge', ...pledge, comment },
    ]);
  });
  it('証人コメントは宣言ごとに新しい順で10件まで返す', async () => {
    const { id } = await create({ witness: 'アヤ' });
    for (let index = 0; index < 11; index++)
      await addWitnessCheer(id, { comment: String(index) });
    await addWitnessCheer(id, { comment: ' ' });
    const other = await create({ witness: 'ソラ' });
    await addWitnessCheer(other.id, { comment: '別の宣言' });
    expect(
      (await getDeclaration(id))?.witnessComments.map(({ comment }) => comment),
    ).toEqual(Array.from({ length: 10 }, (_, index) => String(10 - index)));
  });
  it('100文字超や文字列以外のコメントではどちらの応援も記録しない', async () => {
    const { id } = await create({ witness: 'アヤ' });
    const feed = await getActivity();
    for (const comment of ['あ'.repeat(101), 123, null]) {
      await expect(
        addPledge(id, { supporter: 'ハル', amount: 100, comment }),
      ).rejects.toThrow(InvalidInput);
      await expect(addWitnessCheer(id, { comment })).rejects.toThrow(
        InvalidInput,
      );
    }
    expect(await getDeclaration(id)).toMatchObject({
      pledges: [],
      witnessCheers: 0,
      witnessComments: [],
    });
    expect(await getActivity()).toEqual(feed);
  });
  it('不正な入力でレコードやフィードを変更しない', async () => {
    const { id } = await create();
    const before = await getActivity();
    for (const input of [
      { cadence: 'yearly' },
      { text: ' ' },
      { tags: ['生活', '生活'] },
      { tags: ['未知'] },
      { target: 4 },
      { goalType: 'other' },
      { goalValue: 0 },
    ]) {
      await expect(
        createDeclaration(
          {
            text: 'B',
            cadence: 'daily',
            ...input,
          },
          owner,
        ),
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
