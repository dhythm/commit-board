import type { DeclarationSummary, Visibility } from '../lib/types';
export const visibilityLabels = {
  public: '全員に公開',
  limited: '限定公開',
  private: '自分のみ',
} satisfies Record<Visibility, string>;
export const modes = {
  daily: {
    label: '毎日',
    unit: '日',
    period: '日',
    maxTarget: 3,
    button: '今日やった',
    accent: 'blue',
    ink: 'success',
    size: 105,
  },
  weekly: {
    label: '毎週',
    unit: '週',
    period: '週',
    maxTarget: 7,
    button: '今週やった',
    accent: 'green',
    ink: 'green',
    size: 16,
  },
  monthly: {
    label: '毎月',
    unit: 'か月',
    period: '月',
    maxTarget: 30,
    button: '今月やった',
    accent: 'purple',
    ink: 'purple',
    size: 12,
  },
};
export const defaultGoals = { daily: 30, weekly: 12, monthly: 6 };
export const yen = (amount: number) => `¥${amount.toLocaleString('ja-JP')}`;

export function achievedPeriodStart(record: DeclarationSummary) {
  if (record.approvedAt) return Date.parse(record.approvedAt);
  const key = record.goalAchievedAt;
  if (!key) return NaN;
  if (record.cadence !== 'weekly')
    return Date.parse(record.cadence === 'monthly' ? `${key}-01` : key);
  const [year, week] = key.split('-W');
  const januaryFourth = new Date(`${year}-01-04T00:00:00Z`);
  return januaryFourth.setUTCDate(
    4 - ((januaryFourth.getUTCDay() + 6) % 7) + (Number(week) - 1) * 7,
  );
}
