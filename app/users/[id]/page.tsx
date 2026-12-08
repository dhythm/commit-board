'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { UserProfile } from '../../../lib/types';
import { fetchProfile, useBoard } from '../../board-context';
import { yen } from '../../board-format';
import { BoardList } from '../../board-list';
import { Seal } from '../../declaration';

function Profile({ id }: { id: string }) {
  const { board } = useBoard();
  const [profile, setProfile] = useState<UserProfile | null>();

  useEffect(() => {
    const controller = new AbortController();
    fetchProfile(id, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setProfile(result);
      },
      () => {
        if (!controller.signal.aborted) setProfile(null);
      },
    );
    return () => controller.abort();
  }, [id, board]);

  if (profile === undefined)
    return <p role="status">プロフィールを読み込んでいます…</p>;
  if (profile === null)
    return (
      <>
        <p role="status">プロフィールを開けませんでした</p>
        <Link href="/">一覧に戻る</Link>
      </>
    );

  const tiles = [
    ['公開宣言数', `${profile.declarationCount}件`],
    ['ゴール達成', `${profile.achievedCount}件`],
    ['継続中', `${profile.activeCount}件`],
    ['最長ストリーク', `${profile.longestStreak}周期`],
    ['受けた応援総額', yen(profile.totalPledged)],
  ];
  return (
    <>
      <section className="sheet profile" aria-labelledby="profile-title">
        <h1 id="profile-title">
          <Seal name={profile.user.name} />
          {profile.user.name}さんのプロフィール
        </h1>
        <dl className="stats overview-tiles">
          {tiles.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {profile.badges.length > 0 && (
          <div>
            <h2>獲得バッジ</h2>
            <div className="badges">
              {profile.badges.map((badge) => (
                <span key={badge.label}>{badge.label}</span>
              ))}
            </div>
          </div>
        )}
      </section>
      <BoardList
        title="公開宣言"
        visible={profile.declarations}
        empty="公開されている宣言はまだありません"
        gallery={false}
      />
    </>
  );
}

export default function ProfilePage() {
  const { id } = useParams<{ id: string }>();
  return (
    <main className="wrap">
      <Profile key={id} id={id} />
    </main>
  );
}
