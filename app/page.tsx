'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { achievedPeriodStart, modes } from './board-format';
import {
  Header,
  Intro,
  Compose,
  Overview,
  MyBoard,
  Activity,
} from './board-sections';
import { Card, Detail, type Act } from './declaration';

import type {
  ActivityEntry,
  Cadence,
  CreateDeclarationInput,
  DeclarationDetail,
  DeclarationList,
  Stats,
  Tag,
} from '../lib/types';
type Board = DeclarationList & { stats: Stats; entries: ActivityEntry[] };
const views = {
  all: 'みんなの宣言',
  gallery: '達成ギャラリー',
  mine: 'マイボード',
};
const orders = {
  streak: 'ストリーク順',
  total: '累計順',
  cheers: '応援順',
  pledgeTotal: '応援総額順',
  new: '新着順',
};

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

async function fetchBoard(signal?: AbortSignal): Promise<Board> {
  const [data, stats, feed] = await Promise.all([
    api<DeclarationList>('declarations', undefined, signal),
    api<Stats>('stats', undefined, signal),
    api<{ activity: ActivityEntry[] }>('activity', undefined, signal),
  ]);
  return { ...data, stats, entries: feed.activity };
}

export default function Page() {
  const [board, setBoard] = useState<Board | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(true);
  const locked = useRef(true);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [detail, setDetail] = useState<DeclarationDetail | null>(null);
  const [notice, setNotice] = useState<{
    message: string;
    detail: boolean;
  } | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const [view, setView] = useState<keyof typeof views>('all');
  const [author, setAuthor] = useState('');
  const [filter, setFilter] = useState('all');
  const [keyword, setKeyword] = useState('');
  const [order, setOrder] = useState<keyof typeof orders>('streak');
  const [tagFilter, setTagFilter] = useState<Tag | ''>('');
  const [stamped, setStamped] = useState<{ id: string; at: number } | null>(
    null,
  );

  const notify = useCallback((message: string) => {
    clearTimeout(noticeTimer.current);
    setNotice({ message, detail: Boolean(dialog.current?.open) });
    noticeTimer.current = setTimeout(() => setNotice(null), 4500);
  }, []);

  const applyBoard = useCallback((data: Board) => {
    setBoard(data);
    setFailed(false);
    setAuthor((previous) =>
      data.declarations.some((record) => record.author === previous)
        ? previous
        : (data.declarations[0]?.author ?? ''),
    );
    setTagFilter((previous) =>
      previous &&
      data.declarations.some((record) => record.tags.includes(previous))
        ? previous
        : '',
    );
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
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          locked.current = false;
          setBusy(false);
        }
      });
    return () => {
      controller.abort();
      clearTimeout(noticeTimer.current);
    };
  }, [applyBoard, notify]);

  async function load() {
    applyBoard(await fetchBoard());
  }

  async function mutate(operation: () => Promise<void>) {
    if (locked.current) return false;
    locked.current = true;
    setBusy(true);
    try {
      await operation();
      return true;
    } catch (error) {
      notify(error instanceof Error ? error.message : '通信に失敗しました。');
      return false;
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  const act: Act = (id, ...[action, data, message]) => {
    return mutate(async () => {
      await api(`declarations/${id}/${action}`, data);
      await load();
      if (action === 'checkin') setStamped({ id, at: Date.now() });
      if (dialog.current?.open) {
        const updated = await api<DeclarationDetail>(`declarations/${id}`);
        if (dialog.current?.open) setDetail(updated);
      }
      if (message) notify(message);
    });
  };

  function open(id: string, button: HTMLButtonElement | null) {
    mutate(async () => {
      const record = await api<DeclarationDetail>(`declarations/${id}`);
      trigger.current = button;
      setNotice((previous) => (previous?.detail ? null : previous));
      setDetail(record);
    });
  }

  function clearFilters(sort: keyof typeof orders) {
    setFilter('all');
    setKeyword('');
    setTagFilter('');
    setOrder(sort);
  }

  function create(input: CreateDeclarationInput) {
    return mutate(async () => {
      await api('declarations', input);
      clearFilters('new');
      await load();
      notify('新しい宣言を公開しました。');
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
        '追加した宣言・チェックイン・応援を消去し、デモを初期状態に戻しますか？',
      )
    )
      return;
    mutate(async () => {
      await api('demo/reset', {});
      clearFilters('streak');
      await load();
      notify('デモを初期状態に戻しました。');
    });
  }

  const records = board?.declarations ?? [];
  const tags = board?.availableTags ?? [];
  const authors = [...new Set(records.map((record) => record.author))];
  const mine = records.filter((record) => record.author === author);
  const usedTags = new Set(records.flatMap((record) => record.tags));
  let visible, empty;
  if (view === 'gallery') {
    visible = records
      .filter((record) => record.goalAchieved)
      .sort(
        (first, second) =>
          achievedPeriodStart(second) - achievedPeriodStart(first),
      );
    empty = 'まだゴールを達成した宣言はありません。';
  } else if (view === 'mine') {
    visible = mine;
    empty = 'この宣言者の宣言はまだありません。';
  } else {
    const query = keyword.trim().toLowerCase();
    visible = records.filter(
      (record) =>
        (filter === 'all' || record.cadence === filter) &&
        (!tagFilter || record.tags.includes(tagFilter)) &&
        (!query ||
          [record.text, record.author, record.witness, ...record.tags].some(
            (value) => value?.toLowerCase().includes(query),
          )),
    );
    visible.sort((first, second) =>
      order === 'new'
        ? second.createdAt.localeCompare(first.createdAt)
        : second[order] - first[order],
    );
    empty =
      filter !== 'all' || tagFilter || query
        ? '検索条件に合う宣言がありません。'
        : 'まだ宣言がありません。最初の「やります」を宣言してみましょう。';
  }
  if (!board)
    empty = failed
      ? '宣言を読み込めませんでした。ページを再読み込みしてください。'
      : '宣言を読み込んでいます…';

  const stampOf = (id?: string) =>
    stamped && id && stamped.id === id ? stamped.at : null;

  return (
    <>
      <Header today={board?.now} advance={advance} reset={reset} />
      <main className="wrap">
        <div className="hero">
          <Intro />
          <Compose availableTags={tags} create={create} />
        </div>
        <div className="layout">
          <section className="board-area" aria-labelledby="board-title">
            <div className="board-heading">
              <h2 id="board-title">{views[view]}</h2>
              <span id="count" aria-live="polite">
                {board && `${visible.length}件の宣言`}
              </span>
            </div>
            <div
              className="filters board-views"
              role="group"
              aria-label="ボードの表示切り替え"
            >
              {Object.entries(views).map(([value, label]) => (
                <button
                  key={value}
                  data-view={value}
                  aria-pressed={view === value}
                  onClick={() => setView(value as keyof typeof views)}
                >
                  {label}
                </button>
              ))}
            </div>
            <MyBoard
              authors={authors}
              author={author}
              selectAuthor={setAuthor}
              mine={mine}
              hidden={view !== 'mine'}
            />
            <div className="toolbar" hidden={view !== 'all'}>
              <div
                className="filters cadence-filters"
                role="group"
                aria-label="頻度で絞り込み"
              >
                {['all', ...Object.keys(modes)].map((value) => (
                  <button
                    key={value}
                    data-filter={value}
                    aria-pressed={filter === value}
                    onClick={() => setFilter(value)}
                  >
                    {value === 'all' ? 'すべて' : modes[value as Cadence].label}
                  </button>
                ))}
              </div>
              <label className="search">
                <svg aria-hidden="true">
                  <use href="#search" />
                </svg>
                <input
                  id="keyword"
                  type="search"
                  aria-label="キーワード検索"
                  placeholder="宣言文・名前・証人名・タグで検索"
                  value={keyword}
                  onChange={(event) => setKeyword(event.target.value)}
                />
              </label>
              <select
                id="sort"
                aria-label="並び替え"
                value={order}
                onChange={(event) =>
                  setOrder(event.target.value as keyof typeof orders)
                }
              >
                {Object.entries(orders).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <div className="tag-row">
                <span>タグ</span>
                <div
                  id="tag-filters"
                  className="filters"
                  role="group"
                  aria-label="タグで絞り込み"
                >
                  {[
                    '' as const,
                    ...tags.filter((tag) => usedTags.has(tag)),
                  ].map((tag) => (
                    <button
                      key={tag}
                      data-tag={tag}
                      aria-pressed={tag === tagFilter}
                      onClick={() => setTagFilter(tag)}
                    >
                      {tag ? (
                        <>
                          <span aria-hidden="true">#</span>
                          {tag}
                        </>
                      ) : (
                        'すべて'
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div id="board" aria-busy={busy}>
              {visible.length ? (
                visible.map((record) => (
                  <Card
                    key={record.id}
                    record={record}
                    gallery={view === 'gallery'}
                    open={open}
                    act={act}
                    stamped={stampOf(record.id)}
                  />
                ))
              ) : (
                <p className="empty">{empty}</p>
              )}
            </div>
          </section>
          <aside className="side">
            <Overview stats={board?.stats} />
            <Activity entries={board?.entries} />
          </aside>
        </div>
      </main>
      <footer className="wrap">
        <span>公言ボード</span>
        <span>宣言と、日々のハンコ。</span>
      </footer>
      <div id="notice" role="status">
        {!notice?.detail && notice?.message}
      </div>
      <Detail
        record={detail}
        dialog={dialog}
        act={act}
        stamped={stampOf(detail?.id)}
        notice={notice?.detail && notice.message}
        onClose={() => {
          setDetail(null);
          trigger.current?.focus();
        }}
      />
    </>
  );
}
