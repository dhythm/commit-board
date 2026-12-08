'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { TeamDetail } from '../../../lib/types';
import { fetchTeam, useBoard } from '../../board-context';
import { BoardList } from '../../board-list';

function Team({ id }: { id: string }) {
  const { board, busy, joinTeam } = useBoard();
  const [team, setTeam] = useState<TeamDetail | null>();
  useEffect(() => {
    const controller = new AbortController();
    fetchTeam(id, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setTeam(result);
      },
      () => {
        if (!controller.signal.aborted) setTeam(null);
      },
    );
    return () => controller.abort();
  }, [id, board]);
  if (!team)
    return (
      <p role="status">
        {team === null
          ? 'チームを開けませんでした。'
          : 'チームを読み込んでいます…'}
      </p>
    );
  return (
    <>
      <section className="sheet profile">
        <Link href="/teams">チーム一覧に戻る</Link>
        <h1>{team.name}</h1>
        <h2>メンバー（{team.memberCount}人）</h2>
        <ul>
          {team.members.map((member) => (
            <li key={member.id}>
              <Link href={`/users/${encodeURIComponent(member.id)}`}>
                {member.name}
              </Link>
            </li>
          ))}
        </ul>
        {board?.user && !team.isMember && (
          <div>
            <button disabled={busy} onClick={() => joinTeam(id)}>
              このチームに参加
            </button>
          </div>
        )}
        <h2>チームの進捗</h2>
        <dl className="stats overview-tiles">
          <div>
            <dt>宣言数</dt>
            <dd>{team.declarations.length}件</dd>
          </div>
          <div>
            <dt>チェックイン総数</dt>
            <dd>{team.totalCheckins}回</dd>
          </div>
          <div>
            <dt>達成数</dt>
            <dd>{team.achievedCount}件</dd>
          </div>
        </dl>
      </section>
      <BoardList
        title="チーム宣言"
        visible={team.declarations}
        empty="表示できるチーム宣言はまだありません。"
      />
    </>
  );
}

export default function TeamPage() {
  const { id } = useParams<{ id: string }>();
  const { board, sessionVersion, failed } = useBoard();
  return (
    <main className="wrap">
      {board ? (
        <Team key={`${id}:${sessionVersion}`} id={id} />
      ) : (
        <p role="status">
          {failed ? 'チームを読み込めませんでした。' : '読み込んでいます…'}
        </p>
      )}
    </main>
  );
}
