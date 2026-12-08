import { NextResponse } from 'next/server';
import { readBody, respond } from '../../../../lib/api';
import { mockLogin, sessionCookie } from '../../../../lib/auth';

export function POST(request: Request) {
  return respond(async () => {
    const { provider, userId, name } = await readBody(request);
    const { user, session } = await mockLogin(provider, { userId, name });
    const response = NextResponse.json({ user });
    response.cookies.set(sessionCookie, session.token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      expires: new Date(session.expiresAt),
      secure: new URL(request.url).protocol === 'https:',
    });
    return response;
  });
}
