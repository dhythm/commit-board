import { randomBytes, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { NextRequest } from 'next/server';
import { getDb } from './db/client';
import { accounts, sessions, users } from './db/schema';
import { InvalidInput, LoginRequired } from './errors';
import type { MockUser } from './types';

export const sessionCookie = 'commit_board_session';
const publicUser = { id: users.id, name: users.name, email: users.email };

export async function listMockUsers() {
  const db = await getDb();
  const rows = await db
    .select({ id: users.id, name: users.name, provider: accounts.providerId })
    .from(users)
    .leftJoin(accounts, eq(users.id, accounts.userId))
    .orderBy(users.createdAt, users.id, accounts.providerId);
  const choices = new Map<string, MockUser>();
  for (const { id, name, provider } of rows) {
    const choice = choices.get(id) ?? { id, name, providers: [] };
    if (provider) choice.providers.push(provider);
    choices.set(id, choice);
  }
  return [...choices.values()];
}

export async function mockLogin(
  provider: unknown,
  selection: { userId?: unknown; name?: unknown },
) {
  if (provider !== 'line' && provider !== 'google')
    throw new InvalidInput('プロバイダを確認してください。');
  const { userId, name } = selection;
  if ((userId === undefined) === (name === undefined))
    throw new InvalidInput('アカウントを1つ指定してください。');
  const db = await getDb();
  return db.transaction(async (tx) => {
    const now = Date.now();
    const timestamps = {
      createdAt: new Date(now).toISOString(),
      updatedAt: new Date(now).toISOString(),
    };
    let user;
    if (name !== undefined) {
      if (
        typeof name !== 'string' ||
        !name.trim() ||
        Array.from(name.trim()).length > 50
      )
        throw new InvalidInput('名前は1〜50文字で入力してください。');
      const id = randomUUID();
      [user] = await tx
        .insert(users)
        .values({
          id,
          name: name.trim(),
          email: `mock-${id}@example.com`,
          ...timestamps,
        })
        .returning(publicUser);
    } else {
      if (typeof userId !== 'string')
        throw new InvalidInput('アカウントを確認してください。');
      [user] = await tx
        .select(publicUser)
        .from(users)
        .where(eq(users.id, userId));
      if (!user) throw new InvalidInput('アカウントが見つかりません。');
    }
    await tx
      .insert(accounts)
      .values({
        id: randomUUID(),
        userId: user.id,
        providerId: provider,
        accountId: `mock-${provider}-${user.id}`,
        ...timestamps,
      })
      .onConflictDoNothing({
        target: [accounts.providerId, accounts.accountId],
      });
    const session = {
      token: randomBytes(32).toString('hex'),
      expiresAt: new Date(now + 7 * 86400000).toISOString(),
    };
    await tx
      .insert(sessions)
      .values({ id: randomUUID(), userId: user.id, ...session, ...timestamps });
    return { user, session };
  });
}

export async function getSessionUser(token?: string) {
  if (!token) return null;
  const db = await getDb();
  const [row] = await db
    .select({ user: publicUser, expiresAt: sessions.expiresAt })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.token, token));
  if (!row) return null;
  if (Date.parse(row.expiresAt) > Date.now()) return row.user;
  await logout(token);
  return null;
}

export async function logout(token?: string) {
  if (token)
    await (await getDb()).delete(sessions).where(eq(sessions.token, token));
}

export function readSessionToken(request: NextRequest) {
  return request.cookies.get(sessionCookie)?.value;
}

export function currentUser(request: NextRequest) {
  return getSessionUser(readSessionToken(request));
}

export async function requireUser(request: NextRequest) {
  const user = await currentUser(request);
  if (!user) throw new LoginRequired();
  return user;
}
