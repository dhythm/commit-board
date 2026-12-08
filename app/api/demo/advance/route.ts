import { readBody, respond } from '../../../../lib/api';
import { advanceClock } from '../../../../lib/store';

export const dynamic = 'force-dynamic';

export function POST(request: Request) {
  return respond(async () => advanceClock((await readBody(request))?.days));
}
