import { respond } from '../../../../lib/api';
import { getDeclaration } from '../../../../lib/store';

export const dynamic = 'force-dynamic';

export function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return respond(async () => getDeclaration((await params).id));
}
