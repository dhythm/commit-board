import type { NextRequest } from 'next/server';
import { respond } from '../../../../lib/api';
import { requireUser } from '../../../../lib/auth';
import { listUnanswered } from '../../../../lib/store';

export function GET(request: NextRequest) {
  return respond(async () => listUnanswered((await requireUser(request)).id));
}
