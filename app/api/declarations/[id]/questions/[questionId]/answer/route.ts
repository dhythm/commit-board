import type { NextRequest } from 'next/server';
import { readBody, respond } from '../../../../../../../lib/api';
import { requireUser } from '../../../../../../../lib/auth';
import { answerQuestion, getDeclaration } from '../../../../../../../lib/store';

export function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; questionId: string }> },
) {
  return respond(async () => {
    const user = await requireUser(request);
    const { id, questionId } = await params;
    if (!/^[1-9]\d*$/.test(questionId) || !(await getDeclaration(id, user.id)))
      return null;
    return answerQuestion(
      id,
      Number(questionId),
      user,
      await readBody(request),
    );
  });
}
