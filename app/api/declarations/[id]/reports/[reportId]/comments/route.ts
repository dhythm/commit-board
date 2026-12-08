import type { NextRequest } from 'next/server';
import { readBody, respond } from '../../../../../../../lib/api';
import { requireUser } from '../../../../../../../lib/auth';
import {
  addReportComment,
  getDeclaration,
} from '../../../../../../../lib/store';

export function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; reportId: string }> },
) {
  return respond(async () => {
    const user = await requireUser(request);
    const { id, reportId } = await params;
    if (!/^[1-9]\d*$/.test(reportId) || !(await getDeclaration(id, user.id)))
      return null;
    return addReportComment(
      id,
      Number(reportId),
      user,
      await readBody(request),
    );
  });
}
