'use client';

import { useEffect, useState } from 'react';
import type { ActivityEntry, DeclarationSummary } from '../../lib/types';
import { useBoard } from '../board-context';
import { BoardList } from '../board-list';
import { Activity, MyBoard } from '../board-sections';
import { Card } from '../declaration';

function WatchedDeclarations() {
  const { board, act, stampOf } = useBoard();
  const [data, setData] = useState<{
    declarations: DeclarationSummary[];
    activity: ActivityEntry[];
  } | null>();

  useEffect(() => {
    if (!board?.user) return;
    const controller = new AbortController();
    async function load() {
      const result = await fetch('/api/watches', {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!result.ok) throw new Error();
      const watches = await result.json();
      if (!controller.signal.aborted) setData(watches);
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setData(null);
    });
    return () => controller.abort();
  }, [board]);

  return (
    <section className="watch-section" aria-labelledby="watched-title">
      <h2 id="watched-title">ウォッチ中の宣言</h2>
      {!board?.user ? (
        <p>ログインすると、宣言ウォッチで気になる宣言の動きを追えます。</p>
      ) : (
        <>
          <p>
            宣言ウォッチでは、宣言者ではなく、選んだ宣言の動きだけを追えます。
          </p>
          {!data ? (
            <p role="status">
              {data === null
                ? '宣言ウォッチを読み込めませんでした。'
                : '宣言ウォッチを読み込んでいます…'}
            </p>
          ) : (
            <>
              <div className="watch-cards">
                {data.declarations.length ? (
                  data.declarations.map((record) => (
                    <Card
                      key={record.id}
                      record={record}
                      gallery={false}
                      act={act}
                      stamped={stampOf(record.id)}
                    />
                  ))
                ) : (
                  <p className="empty">ウォッチ中の宣言はまだありません。</p>
                )}
              </div>
              <Activity
                title="ウォッチ中の動き"
                id="watch-activity"
                entries={data.activity}
                empty="ウォッチ中の宣言に動きはまだありません。"
              />
            </>
          )}
        </>
      )}
    </section>
  );
}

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
        afterList={
          board && <WatchedDeclarations key={board.user?.id ?? 'guest'} />
        }
        empty={board?.user ? '自分の宣言はまだありません。' : ''}
      >
        <MyBoard loggedIn={Boolean(board?.user)} mine={mine} />
      </BoardList>
    </main>
  );
}
