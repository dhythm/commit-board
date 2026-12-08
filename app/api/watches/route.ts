import type { NextRequest } from 'next/server';
import { respond } from '../../../lib/api';
import { requireUser } from '../../../lib/auth';
import { getWatchFeed, listWatched } from '../../../lib/store';

export const dynamic = 'force-dynamic';

export function GET(request: NextRequest) {
  return respond(async () => {
    const user = await requireUser(request);
    const [declarations, activity] = await Promise.all([
      listWatched(user.id),
      getWatchFeed(user.id),
    ]);
    return { declarations, activity };
  });
}
