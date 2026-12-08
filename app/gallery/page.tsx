'use client';

import { useBoard } from '../board-context';
import { BoardList } from '../board-list';
import { achievedPeriodStart } from '../board-format';

export default function GalleryPage() {
  const { board } = useBoard();
  const visible = (board?.declarations ?? [])
    .filter((record) => record.visibility === 'public' && record.goalAchieved)
    .sort(
      (first, second) =>
        achievedPeriodStart(second) - achievedPeriodStart(first),
    );
  return (
    <main className="wrap">
      <BoardList
        title="達成ギャラリー"
        visible={visible}
        empty="まだゴールを達成した宣言はありません。"
        gallery
      />
    </main>
  );
}
