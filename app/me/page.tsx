'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type {
  ActivityEntry,
  DeclarationSummary,
  UnansweredQuestion,
} from '../../lib/types';
import { useBoard } from '../board-context';
import { modes } from '../board-format';
import { BoardList } from '../board-list';
import { Activity, MyBoard } from '../board-sections';
import { Card } from '../declaration';
import { TeamList } from '../team-list';

function Drafts() {
  const { board, act, busy } = useBoard();
  const [drafts, setDrafts] = useState<DeclarationSummary[] | null>();
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const result = await fetch('/api/drafts', {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!result.ok) throw new Error();
      const data: DeclarationSummary[] = await result.json();
      if (!controller.signal.aborted) setDrafts(data);
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setDrafts(null);
    });
    return () => controller.abort();
  }, [board]);

  if (drafts === null)
    return <p role="status">下書きを読み込めませんでした。</p>;
  if (!drafts?.length) return null;
  return (
    <section className="watch-section" aria-labelledby="drafts-title">
      <h2 id="drafts-title">下書き（{drafts.length}件）</h2>
      <ul>
        {drafts.map((draft) => (
          <li key={draft.id}>
            <p>{draft.text}</p>
            <p>
              {modes[draft.cadence].label} · 作成日：
              <time dateTime={draft.createdAt}>{draft.createdAt}</time>
            </p>
            <button
              disabled={busy}
              onClick={() =>
                act(draft.id, 'publish', {}, '下書きを公開しました。')
              }
            >
              公開する
            </button>{' '}
            <button
              disabled={busy}
              onClick={() =>
                act(draft.id, 'delete', {}, '下書きを削除しました。')
              }
            >
              削除
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function UnansweredQuestions() {
  const { board } = useBoard();
  const [questions, setQuestions] = useState<UnansweredQuestion[] | null>();
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const result = await fetch('/api/questions/unanswered', {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!result.ok) throw new Error();
      const data: UnansweredQuestion[] = await result.json();
      if (!controller.signal.aborted) setQuestions(data);
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setQuestions(null);
    });
    return () => controller.abort();
  }, [board]);

  if (questions === null)
    return <p role="status">未回答の質問を読み込めませんでした。</p>;
  if (!questions?.length) return null;
  return (
    <section className="watch-section" aria-labelledby="unanswered-title">
      <h2 id="unanswered-title">未回答の質問（{questions.length}件）</h2>
      <ul>
        {questions.map((question) => {
          const characters = Array.from(question.body);
          return (
            <li key={question.id}>
              <Link
                href={`/declarations/${encodeURIComponent(question.declarationId)}`}
              >
                {question.declarationText}
              </Link>
              <p>
                {question.asker}さん：{characters.slice(0, 80).join('')}
                {characters.length > 80 && '…'}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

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
          board && (
            <>
              {board.user && <Drafts key={`drafts-${board.user.id}`} />}
              {board.myTeams.length > 0 && (
                <section className="watch-section">
                  <h2>参加中のチーム</h2>
                  <TeamList teams={board.myTeams} />
                </section>
              )}
              {board.user && (
                <UnansweredQuestions key={`questions-${board.user.id}`} />
              )}
              <WatchedDeclarations key={board.user?.id ?? 'guest'} />
            </>
          )
        }
        empty={board?.user ? '自分の宣言はまだありません。' : ''}
      >
        <MyBoard loggedIn={Boolean(board?.user)} mine={mine} />
        <Link href="/review">月次の振り返りを見る</Link>
      </BoardList>
    </main>
  );
}
