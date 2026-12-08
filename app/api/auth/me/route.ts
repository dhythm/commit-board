import type { NextRequest } from 'next/server';
import { respond } from '../../../../lib/api';
import { currentUser } from '../../../../lib/auth';

export function GET(request: NextRequest) {
  return respond(async () => ({ user: await currentUser(request) }));
}
