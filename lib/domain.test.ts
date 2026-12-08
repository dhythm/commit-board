import { describe, expect, it } from 'vitest';
import { describe as evaluate, seedData } from './domain';
import type { DeclarationRecord, PauseRecord } from './types';

const pause: PauseRecord = {
  id: 1,
  from: '2021-01-05',
  to: '2021-01-05',
  status: 'approved',
  reason: '旅行のため道具が使えません',
  requestedAt: '2021-01-04',
  decidedAt: '2021-01-04',
  decidedBy: '証人',
};
const record: DeclarationRecord = {
  ...seedData('2021-01-04').records[0],
  createdAt: '2021-01-04',
  cadence: 'daily',
  target: 1,
  checkins: ['2021-01-04', '2021-01-06'],
  pauses: [pause],
};

describe('休止期間の周期評価', () => {
  it('承認された日だけを分母と実績から除き、連続記録をつなぐ', () => {
    const today = '2021-01-06';
    expect(evaluate(record, today)).toMatchObject({
      streak: 2,
      longestStreak: 2,
      total: 2,
      achievementRate: 100,
    });
    for (const status of ['pending', 'rejected', 'cancelled'] as const) {
      expect(
        evaluate({ ...record, pauses: [{ ...pause, status }] }, today),
      ).toMatchObject({
        streak: 1,
        longestStreak: 1,
        total: 2,
        achievementRate: 66.7,
      });
    }
    expect(
      evaluate(
        { ...record, checkins: ['2021-01-04', '2021-01-05'] },
        '2021-01-05',
      ),
    ).toMatchObject({
      streak: 1,
      longestStreak: 1,
      total: 1,
      currentPeriodCount: 0,
      currentPeriodDone: false,
    });
  });

  it('週は月曜から日曜までが休止期間内のときだけ免除する', () => {
    const weekly: DeclarationRecord = {
      ...record,
      cadence: 'weekly',
      checkins: ['2021-W01', '2021-W03'],
    };
    for (const [from, to, streak] of [
      ['2021-01-11', '2021-01-17', 2],
      ['2021-01-12', '2021-01-17', 1],
      ['2021-01-11', '2021-01-16', 1],
    ] as const) {
      expect(
        evaluate({ ...weekly, pauses: [{ ...pause, from, to }] }, '2021-01-18'),
      ).toMatchObject({ streak, longestStreak: streak, total: 2 });
    }
  });
});
