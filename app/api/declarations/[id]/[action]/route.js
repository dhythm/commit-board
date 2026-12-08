import { readBody, respond } from '../../../../../lib/api.js';
import * as store from '../../../../../lib/store.js';

export const dynamic = 'force-dynamic';

export function POST(request, { params }) {
  return respond(async () => {
    const { id, action } = await params;
    switch (action) {
      case 'checkin': return store.addCheckin(id);
      case 'cheer': return store.addCheer(id);
      case 'pledge': return store.addPledge(id, await readBody(request));
      case 'witness': return store.setWitness(id, await readBody(request));
      case 'witness-cheer': return store.addWitnessCheer(id);
      default: return null;
    }
  });
}
