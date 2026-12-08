import { respond } from '../../../../lib/api';
import { getDeclaration } from '../../../../lib/store';

export const dynamic = 'force-dynamic';

export function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const viewer = new URL(request.url).searchParams.get('viewer') ?? undefined;
  return respond(async () => getDeclaration((await params).id, viewer));
}
