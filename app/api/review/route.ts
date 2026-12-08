import type { NextRequest } from 'next/server';
import { respond } from '../../../lib/api';
import { requireUser } from '../../../lib/auth';
import { getMonthlyReview } from '../../../lib/store';

export function GET(request: NextRequest) {
  return respond(async () => {
    const user = await requireUser(request);
    return getMonthlyReview(user.id, request.nextUrl.searchParams.get('month'));
  });
}
