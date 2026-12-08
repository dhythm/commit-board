import { readBody, respond } from '../../../../lib/api.js';
import { advanceClock } from '../../../../lib/store.js';

export const dynamic = 'force-dynamic';

export function POST(request) {
  return respond(async () => advanceClock((await readBody(request))?.days));
}
