import { readBody, respond } from '../../../lib/api';
import { listDeclarations, createDeclaration } from '../../../lib/store';

export const dynamic = 'force-dynamic';

export function GET() {
  return respond(listDeclarations);
}

export function POST(request: Request) {
  return respond(async () => createDeclaration(await readBody(request)), 201);
}
