const examples = [
  ['ユウタ', '朝のランニング', 'daily', 1, 108, 46, 1, 7, 39, 'streak', 30, 'ハル', 3],
  ['サクラ', '読書を20分', 'daily', 1, 80, 24, 0, 5, 32, 'total', 100],
  ['ケンジ', '英会話レッスン', 'weekly', 2, 22, 18, 1, 5, 23, 'streak', 26, 'アヤ'],
  ['アイ', '朝6時に起きる', 'daily', 1, 48, 2, 1, 4, 12, 'streak', 7],
  ['リョウ', '筋トレ', 'weekly', 3, 14, 7, 2, 4, 8, 'streak', 12],
  ['ミホ', 'noteに記事を投稿する', 'monthly', 1, 10, 10, 0, 4, 11, 'total', 10, 'ソラ', 2],
  ['タクミ', '体重を測る', 'daily', 1, 65, 9, 1, 5, 21, 'total', 100],
  ['ナナ', '週次レビューを書く', 'weekly', 1, 15, 0, 0, 3, 2, 'streak', 4],
  ['ショウ', '積立投資の確認', 'monthly', 1, 14, 5, 1, 3, 7, 'streak', 6],
  ['エリ', '子どもと絵本を読む', 'daily', 1, 34, 12, 0, 6, 17, 'total', 50, 'ユイ']
];

export function generateSeed(today, periodStart, periodKey) {
  const names = ['ハル', 'アヤ', 'ソラ', 'ユイ'];
  const amounts = [100, 500, 1000];
  return examples.map(([author, text, cadence, target, age, run, currentCount, gap, cheers, type, value, witness = null, witnessCheers = 0], index) => {
    const breakAt = run + (currentCount >= target ? 0 : 1);
    const checkins = [];
    for (let offset = age; offset >= 0; offset--) {
      let count = target;
      if (offset === 0) count = currentCount;
      else if (offset === breakAt) count = target - 1;
      else if (offset > breakAt && (offset + index) % gap === 0) count = 0;
      const key = periodKey(periodStart(today, cadence, -offset), cadence);
      for (let entry = 0; entry < count; entry++) checkins.push(key);
    }
    const createdAt = periodStart(today, cadence, -age).toISOString().slice(0, 10);
    const pledges = Array.from({ length: 2 + index % 4 }, (_, entry) => ({ supporter: names[(index + entry) % names.length],
      amount: amounts[(index + entry) % amounts.length], at: periodStart(createdAt, 'daily', entry).toISOString().slice(0, 10) }));
    return { id: `seed-${index + 1}`, author, text, cadence, target, createdAt, checkins, cheers, witness, witnessCheers, goal: { type, value }, pledges };
  });
}
