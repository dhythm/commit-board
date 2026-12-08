'use client';

import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Header } from './board-sections';
import type { Act } from './declaration';
import { LoginDialog } from './login-dialog';

import type {
  ActivityEntry,
  CreateDeclarationInput,
  DeclarationDetail,
  DeclarationList,
  Stats,
  SessionUser,
  TeamSummary,
  TeamDetail,
  MockUser,
  UserProfile,
} from '../lib/types';
type Board = DeclarationList & {
  teams: TeamSummary[];
  myTeams: TeamSummary[];
  user: SessionUser | null;
  stats: Stats;
  entries: ActivityEntry[];
};

class SessionExpired extends Error {}

async function api<Result = unknown>(
  path: string,
  data?: unknown,
  signal?: AbortSignal,
): Promise<Result> {
  const options =
    data === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        };
  const response = await fetch(`/api/${path}`, {
    ...options,
    signal,
    cache: 'no-store',
  });
  if (!response.ok) {
    if (response.status === 401)
      throw new SessionExpired('ログインしてください。');
    const body: unknown = await response.json();
    throw new Error(
      (typeof body === 'object' &&
        body !== null &&
        'error' in body &&
        typeof body.error === 'string' &&
        body.error) ||
        '通信に失敗しました。',
    );
  }
  return response.json();
}

export function fetchDetail(id: string, signal?: AbortSignal) {
  return api<DeclarationDetail>(
    `declarations/${encodeURIComponent(id)}`,
    undefined,
    signal,
  );
}

export function fetchProfile(id: string, signal: AbortSignal) {
  return api<UserProfile>(`users/${encodeURIComponent(id)}`, undefined, signal);
}

export function fetchTeam(id: string, signal: AbortSignal) {
  return api<TeamDetail>(`teams/${encodeURIComponent(id)}`, undefined, signal);
}

async function fetchBoard(signal?: AbortSignal): Promise<Board> {
  const [data, stats, feed, { user }, teams] = await Promise.all([
    api<DeclarationList>('declarations', undefined, signal),
    api<Stats>('stats', undefined, signal),
    api<{ activity: ActivityEntry[] }>('activity', undefined, signal),
    api<{ user: SessionUser | null }>('auth/me', undefined, signal),
    api<Pick<Board, 'teams' | 'myTeams'>>('teams', undefined, signal),
  ]);
  return { ...data, ...teams, user, stats, entries: feed.activity };
}

function useBoardState() {
  const [board, setBoard] = useState<Board | null>(null);
  const [sessionVersion, setSessionVersion] = useState(0);
  const [failed, setFailed] = useState(false);
  const [mutating, setMutating] = useState(false);
  const locked = useRef(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [resetVersion, setResetVersion] = useState(0);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const [choices, setChoices] = useState<MockUser[] | null>(null);
  const busy = mutating || (!failed && !board);
  const [stamped, setStamped] = useState<{ id: string; at: number } | null>(
    null,
  );

  const notify = useCallback((message: string) => {
    clearTimeout(noticeTimer.current);
    setNotice(message);
    noticeTimer.current = setTimeout(() => setNotice(null), 4500);
  }, []);

  const applyBoard = useCallback((data: Board) => {
    setBoard(data);
    setFailed(false);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchBoard(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) applyBoard(data);
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setFailed(true);
          notify(
            error instanceof Error ? error.message : '通信に失敗しました。',
          );
        }
      });
    return () => {
      controller.abort();
    };
  }, [applyBoard, notify, sessionVersion]);

  useEffect(() => () => clearTimeout(noticeTimer.current), []);

  async function load() {
    applyBoard(await fetchBoard());
  }

  async function mutate(operation: () => Promise<void>) {
    if (busy || locked.current) return false;
    locked.current = true;
    setMutating(true);
    try {
      await operation();
      return true;
    } catch (error) {
      if (error instanceof SessionExpired) refreshIdentity();
      notify(error instanceof Error ? error.message : '通信に失敗しました。');
      return false;
    } finally {
      locked.current = false;
      setMutating(false);
    }
  }

  const act: Act = (id, ...[action, data, message]) => {
    if (!board?.user) {
      notify('ログインしてください。');
      return Promise.resolve(false);
    }
    return mutate(async () => {
      await api(`declarations/${id}/${action}`, data);
      await load();
      if (action === 'checkin') setStamped({ id, at: Date.now() });
      if (message) notify(message);
    });
  };

  function create(input: CreateDeclarationInput) {
    return mutate(async () => {
      await api('declarations', input);
      await load();
      notify(
        input.draft
          ? '下書きを保存しました'
          : input.visibility === 'public'
            ? '新しい宣言を公開しました。'
            : '新しい宣言を保存しました。',
      );
    });
  }

  function createTeam(name: string) {
    return mutate(async () => {
      await api('teams', { name });
      await load();
      notify('チームを作成しました。');
    });
  }

  function joinTeam(id: string) {
    return mutate(async () => {
      await api(`teams/${encodeURIComponent(id)}/join`, {});
      await load();
      notify('チームに参加しました。');
    });
  }

  function advance(days: number) {
    mutate(async () => {
      await api('demo/advance', { days });
      await load();
      notify(`デモ時計を${days}日進めました。`);
    });
  }

  function reset() {
    if (
      !window.confirm(
        '追加した宣言・記録・アカウントを消去し、全員をログアウトしてデモを初期状態に戻しますか？',
      )
    )
      return;
    mutate(async () => {
      await api('demo/reset', {});
      setResetVersion((previous) => previous + 1);
      refreshIdentity();
      notify('デモを初期状態に戻しました。');
    });
  }
  const stampOf = (id?: string) =>
    stamped && id && stamped.id === id ? stamped.at : null;

  function openLogin() {
    void mutate(async () =>
      setChoices(await api<MockUser[]>('auth/mock-users')),
    );
  }

  function refreshIdentity() {
    setBoard(null);
    setChoices(null);
    setFailed(false);
    setSessionVersion((previous) => previous + 1);
  }

  function logout() {
    return mutate(async () => {
      await api('auth/logout', {});
      refreshIdentity();
    });
  }
  return {
    value: {
      board,
      busy,
      failed,
      notify,
      mutate,
      act,
      create,
      createTeam,
      joinTeam,
      advance,
      reset,
      openLogin,
      logout,
      refreshIdentity,
      stamped,
      stampOf,
      sessionVersion,
      resetVersion,
    },
    choices,
    setChoices,
    notice,
  };
}
const BoardContext = createContext<
  ReturnType<typeof useBoardState>['value'] | null
>(null);
export function useBoard() {
  const value = useContext(BoardContext);
  if (!value) throw new Error('BoardProvider is required');
  return value;
}
export function BoardProvider({ children }: { children: React.ReactNode }) {
  const { value, choices, setChoices, notice } = useBoardState();
  const { board, advance, reset, openLogin, logout, refreshIdentity } = value;
  return (
    <BoardContext.Provider value={value}>
      <Header
        today={board?.now}
        advance={advance}
        reset={reset}
        name={board?.user?.name}
        login={openLogin}
        logout={logout}
      />
      {choices && (
        <LoginDialog
          users={choices}
          close={() => setChoices(null)}
          login={async (selection) => {
            await api('auth/mock-login', selection);
            refreshIdentity();
          }}
        />
      )}
      {children}
      <footer className="wrap">
        <span>公言ボード</span>
        <span>宣言と、日々のハンコ。</span>
      </footer>
      <div id="notice" role="status">
        {notice}
      </div>
    </BoardContext.Provider>
  );
}
