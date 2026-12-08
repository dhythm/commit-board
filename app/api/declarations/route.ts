import type { NextRequest } from 'next/server';
import { currentUser, requireUser } from '../../../lib/auth';
import { readBody, respond } from '../../../lib/api';
import { listDeclarations, createDeclaration } from '../../../lib/store';

export const dynamic = 'force-dynamic';

export function GET(request: NextRequest) {
  return respond(async () =>
    listDeclarations((await currentUser(request))?.id),
  );
}

export function POST(request: NextRequest) {
  return respond(async () => {
    const user = await requireUser(request);
    return createDeclaration(await readBody(request), user);
  }, 201);
}
