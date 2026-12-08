import type { NextRequest } from 'next/server';
import { respond } from '../../../../lib/api';
import { currentUser } from '../../../../lib/auth';
import { getTeam } from '../../../../lib/store';

export const dynamic = 'force-dynamic';

export function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  return respond(async () =>
    getTeam((await params).id, (await currentUser(request))?.id),
  );
}
