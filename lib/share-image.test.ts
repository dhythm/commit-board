import { expect, it } from 'vitest';
import { GET } from '../app/api/declarations/[id]/share.svg/route';
import { buildShareSvg } from './share-image';
import {
  addCheckin,
  advanceClock,
  approve,
  createDeclaration,
  setVisibility,
} from './store';

const owner = { id: 'seed-user-1', name: 'ユウタ' };

function image(id: string) {
  return GET(new Request(`http://localhost/api/declarations/${id}/share.svg`), {
    params: Promise.resolve({ id }),
  });
}

it('SVG に達成内容を描き、宣言文と名前を XML としてエスケープする', () => {
  const svg = buildShareSvg({
    text: '<読書> & "運動"',
    author: "A&B's",
    streak: 3,
    streakUnit: '週',
    totalCheckins: 12,
    goalLabel: '累計12回',
    achievedDate: null,
  });
  for (const label of [
    'width="1200" height="630"',
    'commit-board',
    '満願達成！',
    '満願',
    '&lt;読書&gt; &amp; &quot;運動&quot;',
    'A&amp;B&apos;s',
    '累計12回',
    '現在の連続',
    '総チェックイン',
  ])
    expect(svg).toContain(label);
  expect(svg.replace(/<[^>]+>/g, '')).toContain('3週');
  expect(svg.replace(/<[^>]+>/g, '')).toContain('12回');
  expect(svg).not.toContain('達成日');
});

it('未確定は404、検収後は検収日の画像を返し、非公開への変更も反映する', async () => {
  const { id } = await createDeclaration(
    {
      text: '読む',
      cadence: 'daily',
      goalValue: 1,
      witness: 'ハル',
      requiresApproval: true,
    },
    owner,
  );
  expect((await image(id)).status).toBe(404);
  await addCheckin(id);
  expect((await image(id)).status).toBe(404);
  const { now } = await advanceClock(2);
  await approve(id);
  const response = await image(id);
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toMatch(/^image\/svg\+xml/);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(await response.text()).toContain(`達成日：${now}`);
  await setVisibility(id, { visibility: 'limited' });
  expect((await image(id)).status).toBe(200);
  await setVisibility(id, { visibility: 'private' });
  expect((await image(id)).status).toBe(404);
  expect((await image('seed-draft-1')).status).toBe(404);
  expect((await image('missing')).status).toBe(404);
});

it.each(['daily', 'weekly', 'monthly'] as const)(
  '検収なしの %s では根拠のある日付だけを表示する',
  async (cadence) => {
    const { id } = await createDeclaration(
      { text: '歩く', cadence, goalValue: 1 },
      owner,
    );
    const { now } = await advanceClock(1);
    await addCheckin(id);
    const response = await image(id);
    expect(response.status).toBe(200);
    const svg = await response.text();
    expect(svg).toContain(`達成日：${now}`);
  },
);
