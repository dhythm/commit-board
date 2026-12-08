import { expect, test, type BrowserContext, type Page } from '@playwright/test';

async function login(context: BrowserContext, userId: string) {
  const response = await context.request.post('/api/auth/mock-login', {
    data: { provider: 'google', userId },
  });
  await expect(response).toBeOK();
}

function publicBoard(page: Page) {
  return page.getByRole('region', { name: 'みんなの宣言', exact: true });
}

test.beforeEach(async ({ request }) => {
  await expect(await request.post('/api/demo/reset')).toBeOK();
});

test('ホームにシード宣言が表示される', async ({ page }) => {
  await page.goto('/');
  await expect(
    publicBoard(page).getByRole('link', { name: '朝のランニング' }),
  ).toBeVisible();
});

test('宣言を作成し、カードから開いた詳細でチェックインできる', async ({
  context,
  page,
}) => {
  const title = '昼休みに公園を歩く';
  await login(context, 'seed-user-1');
  await page.goto('/');
  await page.getByRole('textbox', { name: '宣言文', exact: true }).fill(title);
  await page.getByRole('button', { name: '宣言する', exact: true }).click();
  await publicBoard(page).getByRole('link', { name: title }).click();

  const detail = page.getByRole('region', { name: title });
  const progress = detail.getByRole('progressbar', { name: /ゴール：連続/ });
  await expect(progress).toHaveJSProperty('value', 0);
  await detail.getByRole('button', { name: '今日やった' }).click();
  await expect(progress).toHaveJSProperty('value', 1);
  await expect(detail.getByRole('button', { name: '済み' })).toBeDisabled();
});

test('他人の宣言をハートとプレッジで応援できる', async ({ context, page }) => {
  await login(context, 'seed-user-1');
  await page.goto('/');
  await publicBoard(page).getByRole('link', { name: '読書を20分' }).click();
  const detail = page.getByRole('region', { name: '読書を20分' });
  await detail.getByRole('button', { name: '応援 32', exact: true }).click();
  await expect(
    detail.getByRole('button', { name: '応援 33', exact: true }),
  ).toBeVisible();
  await detail.getByText('応援する', { exact: true }).click();
  await detail.getByLabel('応援する方の名前').fill('ユウタ');
  await detail.getByLabel('応援金額').selectOption('500');
  await detail.getByRole('button', { name: '応援を約束する' }).click();
  await expect(
    detail.getByRole('listitem').filter({ hasText: 'ユウタさん' }),
  ).toContainText('¥500');
});

test('未ログインの一覧に自分のみの宣言は表示されない', async ({ page }) => {
  await page.goto('/');
  const board = publicBoard(page);
  await expect(
    board.getByRole('link', { name: '朝のランニング' }),
  ).toBeVisible();
  await expect(board.getByRole('link', { name: '体重を測る' })).toHaveCount(0);
});

test('達成ギャラリーに達成済みの宣言が表示される', async ({ page }) => {
  await page.goto('/gallery');
  const gallery = page.getByRole('region', { name: '達成ギャラリー' });
  const card = gallery.getByRole('article').filter({
    has: page.getByRole('link', { name: '朝のランニング' }),
  });
  await expect(card.getByText(/^達成済み/)).toBeVisible();
});

test('詳細でウォッチを付け外しし、質問を投稿できる', async ({
  context,
  page,
}) => {
  await login(context, 'seed-user-2');
  await page.goto('/declarations/seed-1');
  const watch = page.getByRole('region', { name: '宣言ウォッチ' });
  const add = watch.getByRole('button', {
    name: 'ウォッチする',
    pressed: false,
  });
  await add.click();
  await expect(watch.getByText('1人がウォッチ中')).toBeVisible();
  await watch
    .getByRole('button', { name: 'ウォッチ中', pressed: true })
    .click();
  await expect(add).toBeVisible();
  await expect(watch.getByText('0人がウォッチ中')).toBeVisible();

  const questions = page.getByRole('region', { name: '質問と回答' });
  const question = '雨の日はどのコースを走りますか？';
  await questions.getByRole('textbox', { name: /質問の本文/ }).fill(question);
  await questions.getByRole('button', { name: '質問を投稿' }).click();
  await expect(
    questions.getByRole('article').getByText(question),
  ).toBeVisible();
});

test('作成したチームが一覧に追加され、チームページを開ける', async ({
  context,
  page,
}) => {
  const name = '昼休み散歩部';
  await login(context, 'seed-user-1');
  await page.goto('/teams');
  await page.getByRole('textbox', { name: 'チーム名' }).fill(name);
  await page.getByRole('button', { name: 'チームを作成' }).click();
  await page.getByRole('link', { name, exact: true }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'メンバー（1人）' }),
  ).toBeVisible();
});
