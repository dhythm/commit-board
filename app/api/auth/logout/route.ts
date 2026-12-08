import { type NextRequest, NextResponse } from 'next/server';
import { respond } from '../../../../lib/api';
import { logout, readSessionToken, sessionCookie } from '../../../../lib/auth';

export function POST(request: NextRequest) {
  return respond(async () => {
    await logout(readSessionToken(request));
    const response = NextResponse.json({ user: null });
    response.cookies.delete(sessionCookie);
    return response;
  });
}
