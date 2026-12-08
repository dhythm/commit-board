import type { NextRequest } from 'next/server';
import { requireUser } from '../../../../../lib/auth';
import { readBody, respond } from '../../../../../lib/api';
import * as store from '../../../../../lib/store';

export const dynamic = 'force-dynamic';

export function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; action: string }> },
) {
  return respond(async () => {
    const user = await requireUser(request);
    const { id, action } = await params;
    if (action === 'publish') return store.publishDraft(id, user);
    if (action === 'delete') return store.deleteDraft(id, user);
    if (!(await store.getDeclaration(id, user.id))) return null;
    switch (action) {
      case 'pause-request':
        return store.requestPause(id, user, await readBody(request));
      case 'pause-decide':
        return store.decidePause(id, user, await readBody(request));
      case 'pause-cancel':
        return store.cancelPause(id, user, await readBody(request));
      case 'pause-end':
        return store.endPause(id, user, await readBody(request));
      case 'reserve':
        return store.reserveMessage(id, user, await readBody(request));
      case 'deadline':
        return store.setDeadline(id, user, await readBody(request));
      case 'pledge-goal':
        return store.setPledgeGoal(id, user, await readBody(request));
      case 'watch':
        return store.toggleWatch(id, user);
      case 'report':
        return store.addReport(id, user, await readBody(request));
      case 'question':
        return store.askQuestion(id, user, await readBody(request));
      case 'visibility':
        return store.setVisibility(id, await readBody(request));
      case 'checkin':
        return store.addCheckin(id);
      case 'cheer':
        return store.addCheer(id);
      case 'approve':
        return store.approve(id);
      case 'pledge':
        return store.addPledge(id, await readBody(request));
      case 'witness':
        return store.setWitness(id, await readBody(request));
      case 'witness-cheer':
        return store.addWitnessCheer(
          id,
          request.body ? await readBody(request) : {},
        );
      default:
        return null;
    }
  });
}
