import type { NextRequest } from 'next/server';
import { respond } from '../../../lib/api';
import { requireUser } from '../../../lib/auth';
import { listDrafts } from '../../../lib/store';

export function GET(request: NextRequest) {
  return respond(async () => listDrafts((await requireUser(request)).id));
}
