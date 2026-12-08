import { NextResponse } from 'next/server';
import { modes } from '../../../../board-format';
import { respond } from '../../../../../lib/api';
import { buildShareSvg } from '../../../../../lib/share-image';
import { getDeclaration } from '../../../../../lib/store';

export const dynamic = 'force-dynamic';

export function GET(
  _: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return respond(async () => {
    const record = await getDeclaration((await params).id);
    if (!record?.confirmed || record.draft || record.visibility === 'private')
      return null;
    const unit = modes[record.cadence].unit;
    const svg = buildShareSvg({
      text: record.text,
      author: record.author,
      streak: record.streak,
      streakUnit: unit,
      totalCheckins: record.total,
      goalLabel:
        record.goal.type === 'streak'
          ? `連続${record.goal.value}${unit}`
          : `累計${record.goal.value}回`,
      achievedDate: record.confirmedDate,
    });
    return new NextResponse(svg, {
      headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' },
    });
  });
}
