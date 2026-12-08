import { respond } from '../../../../lib/api.js';
import { getDeclaration } from '../../../../lib/store.js';

export const dynamic = 'force-dynamic';

export function GET(request, { params }) {
  return respond(async () => getDeclaration((await params).id));
}
