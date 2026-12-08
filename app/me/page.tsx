'use client';

import { useBoard } from '../board-context';
import { BoardList } from '../board-list';
import { MyBoard } from '../board-sections';

export default function MyBoardPage() {
  const { board } = useBoard();
  const mine = (board?.declarations ?? []).filter(
    (record) => record.userId === board?.user?.id,
  );
  return (
    <main className="wrap">
      <BoardList
        title="マイボード"
        visible={mine}
        empty={board?.user ? '自分の宣言はまだありません。' : ''}
      >
        <MyBoard loggedIn={Boolean(board?.user)} mine={mine} />
      </BoardList>
    </main>
  );
}
