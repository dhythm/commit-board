import { readBody, respond } from '../../../lib/api';
import { listDeclarations, createDeclaration } from '../../../lib/store';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  const viewer = new URL(request.url).searchParams.get('viewer') ?? undefined;
  return respond(() => listDeclarations(viewer));
}

export function POST(request: Request) {
  return respond(async () => createDeclaration(await readBody(request)), 201);
}
