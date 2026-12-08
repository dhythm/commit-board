import { respond } from '../../../lib/api.js';
import { getStats } from '../../../lib/store.js';

export const dynamic = 'force-dynamic';

export function GET() {
  return respond(getStats);
}
