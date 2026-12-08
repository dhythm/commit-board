import { respond } from '../../../../lib/api';
import { resetAll } from '../../../../lib/store';

export const dynamic = 'force-dynamic';

export function POST() {
  return respond(resetAll);
}
