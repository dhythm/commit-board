import type { NextRequest } from 'next/server';
import { readBody, respond } from '../../../lib/api';
import { currentUser, requireUser } from '../../../lib/auth';
import { createTeam, listMyTeams, listTeams } from '../../../lib/store';

export const dynamic = 'force-dynamic';

export function GET(request: NextRequest) {
  return respond(async () => {
    const user = await currentUser(request);
    const [teams, myTeams] = await Promise.all([
      listTeams(user?.id),
      user ? listMyTeams(user.id) : [],
    ]);
    return { teams, myTeams };
  });
}

export function POST(request: NextRequest) {
  return respond(
    async () =>
      createTeam(await requireUser(request), (await readBody(request)).name),
    201,
  );
}
