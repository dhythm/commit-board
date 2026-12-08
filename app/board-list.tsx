import { useBoard } from './board-context';
import { Activity, Overview } from './board-sections';
import { Card } from './declaration';
import type { DeclarationSummary } from '../lib/types';

export function BoardList({
  title,
  visible,
  empty,
  gallery = false,
  children,
  afterList,
}: {
  title: string;
  visible: DeclarationSummary[];
  empty: string;
  gallery?: boolean;
  children?: React.ReactNode;
  afterList?: React.ReactNode;
}) {
  const { board, failed, busy, act, stampOf } = useBoard();
  if (!board)
    empty = failed
      ? '宣言を読み込めませんでした。ページを再読み込みしてください。'
      : '宣言を読み込んでいます…';
  return (
    <div className="layout">
      <section className="board-area" aria-labelledby="board-title">
        <div className="board-heading">
          <h2 id="board-title">{title}</h2>
          <span id="count" aria-live="polite">
            {board && `${visible.length}件の宣言`}
          </span>
        </div>
        {children}
        <div id="board" aria-busy={busy}>
          {visible.length
            ? visible.map((record) => (
                <Card
                  key={record.id}
                  record={record}
                  gallery={gallery}
                  act={act}
                  stamped={stampOf(record.id)}
                />
              ))
            : empty && <p className="empty">{empty}</p>}
        </div>
        {afterList}
      </section>
      <aside className="side">
        <Overview stats={board?.stats} />
        <Activity entries={board?.entries} />
      </aside>
    </div>
  );
}
