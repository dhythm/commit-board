import { respond } from '../../../../lib/api.js';
import { resetAll } from '../../../../lib/store.js';

export const dynamic = 'force-dynamic';

export function POST() {
  return respond(resetAll);
}
