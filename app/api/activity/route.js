import { respond } from '../../../lib/api.js';
import { getActivity } from '../../../lib/store.js';

export const dynamic = 'force-dynamic';

export function GET(request) {
  return respond(() => getActivity(new URL(request.url).searchParams.get('limit') ?? undefined));
}
