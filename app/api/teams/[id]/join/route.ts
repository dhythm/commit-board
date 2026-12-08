import type { NextRequest } from 'next/server';
import { respond } from '../../../../../lib/api';
import { requireUser } from '../../../../../lib/auth';
import { joinTeam } from '../../../../../lib/store';

export function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  return respond(async () =>
    joinTeam((await params).id, await requireUser(request)),
  );
}
