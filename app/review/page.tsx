'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { periodStart } from '../../lib/domain';
import type { MonthlyReview } from '../../lib/types';
import { useBoard } from '../board-context';

function ReviewResults({ month }: { month: string }) {
  const { board } = useBoard();
  const [review, setReview] = useState<MonthlyReview | null>();
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const response = await fetch(`/api/review?month=${month}`, {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!response.ok) throw new Error();
      const data: MonthlyReview = await response.json();
      if (!controller.signal.aborted) setReview(data);
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setReview(null);
    });
    return () => controller.abort();
  }, [board, month]);
  if (!review)
    return (
      <p role="status">
        {review === null ? '振り返りを読み込めませんでした。' : '読み込み中…'}
      </p>
    );
  return (
    <>
      <dl className="overview-tiles">
        <div>
          <dt>チェックイン総数</dt>
          <dd>{review.totalCheckins}回</dd>
        </div>
        <div>
          <dt>活動した宣言</dt>
          <dd>{review.activeDeclarations}件</dd>
        </div>
        <div>
          <dt>月末時点で継続中</dt>
          <dd>{review.ongoingAtMonthEnd}件</dd>
          {month === board?.now.slice(0, 7) && (
            <small>今月は現在の記録で月末を試算</small>
          )}
        </div>
      </dl>
      <section>
        <h2>達成が確定した宣言</h2>
        {review.achieved.length ? (
          <ul>
            {review.achieved.map(({ id, text, at }) => (
              <li key={id}>
                <Link href={`/declarations/${encodeURIComponent(id)}`}>
                  {text}
                </Link>{' '}
                · 確定日：<time dateTime={at}>{at.slice(0, 10)}</time>
              </li>
            ))}
          </ul>
        ) : (
          <p>この月に達成が確定した宣言はありません。</p>
        )}
      </section>
      <section>
        <h2>宣言ごとのチェックイン数</h2>
        {review.perDeclaration.length ? (
          <ul>
            {review.perDeclaration.map(({ id, text, count }) => (
              <li key={id}>
                <Link href={`/declarations/${encodeURIComponent(id)}`}>
                  {text}
                </Link>{' '}
                · {count}回
              </li>
            ))}
          </ul>
        ) : (
          <p>この月の対象となる宣言はありません。</p>
        )}
      </section>
    </>
  );
}

function ReviewMonths({ current }: { current: string }) {
  const [selected, setSelected] = useState<string | null>(null);
  const month = selected && selected < current ? selected : current;
  function move(step: number) {
    const next = periodStart(`${month}-01`, 'monthly', step)
      .toISOString()
      .slice(0, 7);
    setSelected(next === current ? null : next);
  }
  return (
    <>
      <div className="review-month" role="group" aria-label="対象月">
        <button onClick={() => move(-1)} disabled={month === '0000-01'}>
          前月
        </button>
        <h2>
          <time dateTime={month}>
            {Number(month.slice(0, 4))}年{Number(month.slice(5))}月
          </time>
        </h2>
        <button onClick={() => move(1)} disabled={month === current}>
          翌月
        </button>
      </div>
      <ReviewResults key={month} month={month} />
    </>
  );
}

export default function ReviewPage() {
  const { board, failed, openLogin } = useBoard();
  return (
    <main className="wrap">
      <div className="sheet profile review">
        <h1>月次の振り返り</h1>
        {!board ? (
          <p role="status">
            {failed ? '読み込めませんでした。' : '読み込み中…'}
          </p>
        ) : board.user ? (
          <ReviewMonths key={board.user.id} current={board.now.slice(0, 7)} />
        ) : (
          <div>
            <p>ログインすると、自分の宣言の振り返りが見られます。</p>
            <button className="primary" onClick={openLogin}>
              ログインする
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
