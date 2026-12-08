import { respond } from '../../../lib/api';
import { getStats } from '../../../lib/store';

export const dynamic = 'force-dynamic';

export function GET() {
  return respond(getStats);
}
