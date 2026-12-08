import { respond } from '../../../../lib/api';
import { getProfile } from '../../../../lib/store';

export const dynamic = 'force-dynamic';

export function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return respond(async () => getProfile((await params).id));
}
