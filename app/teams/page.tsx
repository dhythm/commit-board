'use client';

import { useBoard } from '../board-context';
import { TeamList } from '../team-list';

export default function TeamsPage() {
  const { board, busy, failed, createTeam } = useBoard();
  return (
    <main className="wrap">
      <section className="sheet profile">
        <h1>チーム</h1>
        <p>同じテーマに取り組む仲間を見つけて、チームに参加しましょう。</p>
        {board?.user && (
          <form
            className="team-form"
            onSubmit={async (event) => {
              event.preventDefault();
              const form = event.currentTarget;
              if (await createTeam(String(new FormData(form).get('name'))))
                form.reset();
            }}
          >
            <label className="field">
              チーム名
              <input name="name" required />
            </label>
            <button disabled={busy}>チームを作成</button>
          </form>
        )}
        <h2>チーム一覧</h2>
        {!board ? (
          <p role="status">
            {failed ? 'チームを読み込めませんでした。' : '読み込んでいます…'}
          </p>
        ) : board.teams.length ? (
          <TeamList teams={board.teams} />
        ) : (
          <p>チームはまだありません。</p>
        )}
      </section>
    </main>
  );
}
