import { respond } from '../../../lib/api';
import { getActivity } from '../../../lib/store';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  return respond(() =>
    getActivity(new URL(request.url).searchParams.get('limit') ?? undefined),
  );
}
