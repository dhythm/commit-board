import { NextRequest } from 'next/server';
import { expect, it } from 'vitest';
import { POST as login } from '../app/api/auth/mock-login/route';
import { POST as logout } from '../app/api/auth/logout/route';
import { GET as me } from '../app/api/auth/me/route';
import { GET as list, POST as create } from '../app/api/declarations/route';
import { GET as detail } from '../app/api/declarations/[id]/route';
import { POST as act } from '../app/api/declarations/[id]/[action]/route';
import { POST as comment } from '../app/api/declarations/[id]/reports/[reportId]/comments/route';
import { POST as answer } from '../app/api/declarations/[id]/questions/[questionId]/answer/route';
import { GET as unanswered } from '../app/api/questions/unanswered/route';
import { GET as drafts } from '../app/api/drafts/route';
import { GET as review } from '../app/api/review/route';
import { sessionCookie } from './auth';

function request(path: string, body?: unknown, cookie = '') {
  return new NextRequest(`http://localhost/api/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

it('Cookie のみで閲覧者と作成者を決定し、未ログインの書き込みを拒否する', async () => {
  const userId = 'seed-user-1';
  const input = {
    author: '別人',
    userId: 'seed-user-2',
    text: '読む',
    cadence: 'daily',
    visibility: 'private',
  };
  expect((await create(request('declarations', input))).status).toBe(401);
  for (const action of [
    'checkin',
    'cheer',
    'pledge',
    'witness',
    'witness-cheer',
    'approve',
    'visibility',
    'report',
    'question',
    'publish',
    'delete',
  ]) {
    expect(
      (
        await act(request('declarations/seed-1/' + action, {}), {
          params: Promise.resolve({ id: 'seed-1', action }),
        })
      ).status,
    ).toBe(401);
  }
  const result = await login(
    request('auth/mock-login', { provider: 'line', userId }),
  );
  const session = result.cookies.get(sessionCookie);
  expect(session).toMatchObject({
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    expires: expect.any(Date),
  });
  const cookie = `${sessionCookie}=${session!.value}`;
  const response = await create(request('declarations', input, cookie));
  expect(response.status).toBe(201);
  const record = await response.json();
  expect(record).toMatchObject({ author: 'ユウタ', userId });
  const reportPath = `declarations/${record.id}/report`;
  const report = await act(request(reportPath, { body: '途中経過' }, cookie), {
    params: Promise.resolve({ id: record.id, action: 'report' }),
  });
  expect(report.status).toBe(200);
  const reportId = String((await report.json()).reports[0].id);
  const commentPath = `declarations/${record.id}/reports/${reportId}/comments`;
  const context = { params: Promise.resolve({ id: record.id, reportId }) };
  expect(
    (await comment(request(commentPath, { body: '応援' }), context)).status,
  ).toBe(401);
  const reader = await login(
    request('auth/mock-login', { provider: 'line', userId: 'seed-user-2' }),
  );
  const readerCookie = `${sessionCookie}=${reader.cookies.get(sessionCookie)!.value}`;
  const draftPath = `drafts?userId=${userId}`;
  const reviewPath = `review?userId=${userId}`;
  expect((await review(request(reviewPath))).status).toBe(401);
  const monthly = await (
    await review(request(reviewPath, undefined, readerCookie))
  ).json();
  expect(monthly.perDeclaration).not.toContainEqual(
    expect.objectContaining({ id: record.id }),
  );
  expect(
    (await review(request('review?month=invalid', undefined, cookie))).status,
  ).toBe(400);
  expect((await drafts(request(draftPath))).status).toBe(401);
  expect(
    await (await drafts(request(draftPath, undefined, readerCookie))).json(),
  ).toEqual([]);
  expect(
    await (await drafts(request(draftPath, undefined, cookie))).json(),
  ).toContainEqual(
    expect.objectContaining({ id: 'seed-draft-1', draft: true }),
  );
  const questionContext = {
    params: Promise.resolve({ id: record.id, questionId: '1' }),
  };
  const answerPath = `declarations/${record.id}/questions/1/answer`;
  expect((await unanswered(request('questions/unanswered'))).status).toBe(401);
  expect(
    (await answer(request(answerPath, { body: '回答' }), questionContext))
      .status,
  ).toBe(401);
  expect(
    (
      await answer(
        request(answerPath, { body: '回答' }, readerCookie),
        questionContext,
      )
    ).status,
  ).toBe(404);
  expect(
    (
      await act(
        request(
          `declarations/${record.id}/question`,
          { body: '質問' },
          readerCookie,
        ),
        { params: Promise.resolve({ id: record.id, action: 'question' }) },
      )
    ).status,
  ).toBe(404);
  expect(
    (
      await comment(
        request(commentPath, { body: '応援' }, readerCookie),
        context,
      )
    ).status,
  ).toBe(404);
  const path = `declarations/${record.id}?viewer=${userId}`;
  const params = Promise.resolve({ id: record.id });
  expect((await detail(request(path), { params })).status).toBe(404);
  expect(
    (await detail(request(path, undefined, cookie), { params })).status,
  ).toBe(200);
  expect(
    (await (await list(request(`declarations?viewer=${userId}`))).json())
      .declarations,
  ).not.toContainEqual(expect.objectContaining({ id: record.id }));
  expect(
    await (await me(request('auth/me', undefined, cookie))).json(),
  ).toMatchObject({ user: { id: userId } });
  expect(
    (await logout(request('auth/logout', {}, cookie))).cookies.get(
      sessionCookie,
    )?.value,
  ).toBe('');
  expect(
    await (await me(request('auth/me', undefined, cookie))).json(),
  ).toEqual({ user: null });
});
