import type { NextRequest } from 'next/server';
import { currentUser } from '../../../../lib/auth';
import { respond } from '../../../../lib/api';
import { getDeclaration } from '../../../../lib/store';

export const dynamic = 'force-dynamic';

export function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  return respond(async () =>
    getDeclaration((await params).id, (await currentUser(request))?.id),
  );
}
