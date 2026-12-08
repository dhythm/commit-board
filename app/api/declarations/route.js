import { readBody, respond } from '../../../lib/api.js';
import { listDeclarations, createDeclaration } from '../../../lib/store.js';

export const dynamic = 'force-dynamic';

export function GET() {
  return respond(listDeclarations);
}

export function POST(request) {
  return respond(async () => createDeclaration(await readBody(request)), 201);
}
