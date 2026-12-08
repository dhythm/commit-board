const examples = [
  ['ユウタ', '朝のランニング', 'daily', 108, 46, true, 7, 39],
  ['サクラ', '読書を20分', 'daily', 80, 24, false, 5, 32],
  ['ケンジ', '英会話レッスン', 'weekly', 22, 18, false, 5, 23],
  ['アイ', '朝6時に起きる', 'daily', 48, 2, true, 4, 12],
  ['リョウ', '週に一度の筋トレ', 'weekly', 14, 7, true, 4, 8],
  ['ミホ', 'noteに記事を投稿する', 'monthly', 10, 10, false, 4, 11],
  ['タクミ', '体重を測る', 'daily', 65, 9, true, 5, 21],
  ['ナナ', '週次レビューを書く', 'weekly', 15, 0, false, 3, 2],
  ['ショウ', '積立投資の確認', 'monthly', 14, 5, true, 3, 7],
  ['エリ', '子どもと絵本を読む', 'daily', 34, 12, false, 6, 17]
];

export function generateSeed(today, periodStart, periodKey) {
  return examples.map(([author, text, cadence, age, run, done, gap, cheers], index) => {
    const breakAt = run + (done ? 0 : 1);
    const checkins = [];
    for (let offset = age; offset >= 0; offset--) {
      if ((!offset && !done) || offset === breakAt || (offset > breakAt && (offset + index) % gap === 0)) continue;
      checkins.push(periodKey(periodStart(today, cadence, -offset), cadence));
    }
    return { id: `seed-${index + 1}`, author, text, cadence, createdAt: periodStart(today, cadence, -age).toISOString().slice(0, 10), checkins, cheers };
  });
}
