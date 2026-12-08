import type {
  Cadence,
  DeclarationRecord,
  Tag,
  Goal,
  Visibility,
} from './types';
type Example = [
  author: string,
  text: string,
  tags: Tag[],
  cadence: Cadence,
  target: number,
  age: number,
  run: number,
  currentCount: number,
  gap: number,
  cheers: number,
  type: Goal['type'],
  value: Goal['value'],
  witness?: string,
  witnessCheers?: number,
  visibility?: Visibility,
];
const examples: Example[] = [
  [
    'ユウタ',
    '朝のランニング',
    ['運動', '健康'],
    'daily',
    1,
    108,
    46,
    1,
    7,
    39,
    'streak',
    30,
    'ハル',
    3,
  ],
  [
    'サクラ',
    '読書を20分',
    ['学習'],
    'daily',
    1,
    80,
    24,
    0,
    5,
    32,
    'total',
    100,
  ],
  [
    'ケンジ',
    '英会話レッスン',
    ['学習'],
    'weekly',
    2,
    22,
    18,
    1,
    5,
    23,
    'streak',
    26,
    'アヤ',
  ],
  ['アイ', '朝6時に起きる', ['生活'], 'daily', 1, 48, 2, 1, 4, 12, 'streak', 7],
  [
    'リョウ',
    '筋トレ',
    ['運動', '健康'],
    'weekly',
    3,
    14,
    7,
    2,
    4,
    8,
    'streak',
    12,
  ],
  [
    'ミホ',
    'noteに記事を投稿する',
    ['創作', '仕事'],
    'monthly',
    1,
    10,
    10,
    0,
    4,
    11,
    'total',
    10,
    'ソラ',
    2,
  ],
  [
    'タクミ',
    '体重を測る',
    ['健康'],
    'daily',
    1,
    65,
    9,
    1,
    5,
    21,
    'total',
    100,
    undefined,
    undefined,
    'private',
  ],
  [
    'ナナ',
    '週次レビューを書く',
    ['仕事'],
    'weekly',
    1,
    15,
    0,
    0,
    3,
    2,
    'streak',
    4,
    undefined,
    undefined,
    'limited',
  ],
  [
    'ショウ',
    '積立投資の確認',
    ['生活', '仕事'],
    'monthly',
    1,
    14,
    5,
    1,
    3,
    7,
    'streak',
    6,
    undefined,
    undefined,
    'limited',
  ],
  [
    'エリ',
    '子どもと絵本を読む',
    ['家族', '生活'],
    'daily',
    1,
    34,
    12,
    0,
    6,
    17,
    'total',
    50,
    'ユイ',
  ],
];

export const seedUsers = examples.map(([name], index) => ({
  id: `seed-user-${index + 1}`,
  name,
  email: `seed-${index + 1}@example.com`,
}));

export function generateSeed(
  today: string,
  periodStart: (date: string, cadence: Cadence, step: number) => Date,
  periodKey: (date: Date, cadence: Cadence) => string,
): DeclarationRecord[] {
  const names = ['ハル', 'アヤ', 'ソラ', 'ユイ'];
  const amounts = [100, 500, 1000];
  const records = examples.map<DeclarationRecord>(
    (
      [
        author,
        text,
        tags,
        cadence,
        target,
        age,
        run,
        currentCount,
        gap,
        cheers,
        type,
        value,
        witness = null,
        witnessCheers = 0,
        visibility = 'public',
      ],
      index,
    ) => {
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
      const createdAt = periodStart(today, cadence, -age)
        .toISOString()
        .slice(0, 10);
      const pledges = Array.from({ length: 2 + (index % 4) }, (_, entry) => ({
        supporter: names[(index + entry) % names.length],
        amount: amounts[(index + entry) % amounts.length],
        comment: index === 0 && entry === 0 ? '朝ラン、応援しているよ！' : null,
        at: periodStart(createdAt, 'daily', entry).toISOString().slice(0, 10),
      }));
      return {
        id: `seed-${index + 1}`,
        draft: false,
        teamId: null,
        teamName: null,
        predecessorId: null,
        relayId: null,
        relayOrder: null,
        userId: seedUsers[index].id,
        visibility,
        author,
        text,
        tags: [...tags],
        cadence,
        target,
        createdAt,
        deadline:
          index === 1
            ? periodKey(periodStart(today, 'daily', 14), 'daily')
            : null,
        checkins,
        cheers,
        witness,
        hadWitnessAtCreation: Boolean(witness),
        pauses: [],
        requiresApproval: false,
        approvedAt: null,
        witnessCheers,
        goal: { type, value },
        pledgeGoal: index === 0 ? 1000 : null,
        pledges,
        questions: [],
        reservedMessages: [],
        reports:
          index < 2
            ? [
                {
                  id: index + 1,
                  body:
                    index === 0
                      ? '今週は坂道も歩かずに走れました。'
                      : '毎晩少しずつ読み進めて、一冊読み終えました。',
                  at: `${today}T00:00:00.000Z`,
                  comments:
                    index === 0
                      ? [
                          {
                            id: 1,
                            author: seedUsers[1].name,
                            body: '坂道完走おめでとう！',
                            at: `${today}T00:00:00.000Z`,
                          },
                        ]
                      : [],
                },
              ]
            : [],
      };
    },
  );
  records.push({
    id: 'seed-draft-1',
    userId: seedUsers[0].id,
    author: seedUsers[0].name,
    text: '毎朝の英単語',
    draft: true,
    teamId: null,
    teamName: null,
    predecessorId: null,
    relayId: null,
    relayOrder: null,
    visibility: 'public',
    cadence: 'daily',
    target: 1,
    createdAt: today,
    deadline: null,
    pledgeGoal: null,
    checkins: [],
    cheers: 0,
    tags: ['学習'],
    witness: null,
    hadWitnessAtCreation: false,
    pauses: [],
    requiresApproval: false,
    approvedAt: null,
    witnessCheers: 0,
    goal: { type: 'streak', value: 30 },
    pledges: [],
    reports: [],
    reservedMessages: [],
    questions: [],
  });
  return records;
}
