'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { fetchDetail, useBoard } from './board-context';
import { BoardList } from './board-list';
import { Card } from './declaration';
import { modes } from './board-format';
import { Intro, Compose } from './board-sections';
import { periodStart } from '../lib/domain';
import type {
  Cadence,
  Tag,
  CreateDeclarationInput,
  DeclarationSummary,
} from '../lib/types';
const orders = {
  streak: 'ストリーク順',
  total: '累計順',
  cheers: '応援順',
  pledgeTotal: '応援総額順',
  new: '新着順',
};

function BoardCompose({
  create,
}: {
  create: (input: CreateDeclarationInput) => Promise<boolean>;
}) {
  const { board, openLogin } = useBoard();
  const params = useSearchParams();
  const router = useRouter();
  const sequelOf = params.get('sequelOf');
  const predecessor = board?.declarations.find(
    (record) =>
      record.id === sequelOf &&
      record.userId === board.user?.id &&
      record.confirmed &&
      !record.draft,
  );
  const relayId = params.get('relayFrom');
  const listed = board?.declarations.find((record) => record.id === relayId);
  const lookup = board?.user && !listed && !predecessor ? relayId : null;
  const viewerId = board?.user?.id;
  const [result, setResult] = useState<{
    record: DeclarationSummary | null;
    id: string;
    viewerId: string;
  }>();
  useEffect(() => {
    if (!lookup || !viewerId) return;
    const controller = new AbortController();
    const receive = (record: DeclarationSummary | null) => {
      if (!controller.signal.aborted)
        setResult({ record, id: lookup, viewerId });
    };
    void fetchDetail(lookup, controller.signal).then(receive, () =>
      receive(null),
    );
    return () => controller.abort();
  }, [lookup, viewerId]);
  const fetched =
    result && result.id === lookup && result.viewerId === viewerId
      ? result
      : undefined;
  const source = listed ?? fetched?.record;
  const relaySource =
    viewerId &&
    !predecessor &&
    source?.confirmed &&
    !source.draft &&
    source.userId !== viewerId &&
    source.visibility !== 'private'
      ? source
      : undefined;
  function clearSource() {
    const nextParams = new URLSearchParams(params);
    nextParams.delete('sequelOf');
    nextParams.delete('relayFrom');
    router.replace(nextParams.size ? `/?${nextParams}` : '/', {
      scroll: false,
    });
  }
  if (lookup && !fetched)
    return <p role="status">リレー元の宣言を読み込んでいます…</p>;
  return (
    <Compose
      key={predecessor ? `sequel:${predecessor.id}` : (relaySource?.id ?? '')}
      predecessor={predecessor}
      relaySource={relaySource}
      clearSource={clearSource}
      today={board?.now}
      name={board?.user?.name}
      login={openLogin}
      availableTags={board?.availableTags ?? []}
      myTeams={board?.myTeams ?? []}
      create={create}
    />
  );
}

export default function Page() {
  const { board, act, stampOf, create, resetVersion } = useBoard();
  const router = useRouter();
  const [filter, setFilter] = useState('all');
  const [keyword, setKeyword] = useState('');
  const [order, setOrder] = useState<keyof typeof orders>('streak');
  const [tagFilter, setTagFilter] = useState<Tag | ''>('');
  const [previousReset, setPreviousReset] = useState(resetVersion);
  if (previousReset !== resetVersion) {
    setPreviousReset(resetVersion);
    clearFilters('streak');
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('d');
    if (id) router.replace(`/declarations/${encodeURIComponent(id)}`);
    if (params.get('sort') === 'new') {
      const frame = requestAnimationFrame(() => setOrder('new'));
      return () => cancelAnimationFrame(frame);
    }
  }, [router]);
  function clearFilters(sort: keyof typeof orders) {
    setFilter('all');
    setKeyword('');
    setTagFilter('');
    setOrder(sort);
  }

  async function submit(input: CreateDeclarationInput) {
    const success = await create(input);
    if (success) clearFilters('new');
    return success;
  }
  const records = board?.declarations ?? [];
  const tags = board?.availableTags ?? [];
  const publicRecords = records.filter(
    (record) => record.visibility === 'public',
  );
  const nearGoal = publicRecords
    .filter((record) => !record.goalAchieved)
    .map((record) => ({
      record,
      remaining: record.goal.value - record.goalProgress,
      progressRatio: record.goalProgress / record.goal.value,
    }))
    .filter(
      ({ record, remaining, progressRatio }) =>
        remaining <= 3 ||
        progressRatio >= 0.8 ||
        (record.deadline !== null &&
          record.daysLeft !== null &&
          record.daysLeft >= 0 &&
          record.daysLeft <= 3),
    )
    .sort(
      (first, second) =>
        second.progressRatio - first.progressRatio ||
        first.remaining - second.remaining,
    )
    .slice(0, 6)
    .map(({ record }) => record);
  const nearGoalIds = new Set(nearGoal.map((record) => record.id));
  const weekStart = board
    ? periodStart(board.now, 'weekly').toISOString().slice(0, 10)
    : null;
  const thisWeek = publicRecords
    .filter(
      (record) =>
        weekStart !== null &&
        record.createdAt >= weekStart &&
        !nearGoalIds.has(record.id),
    )
    .sort(
      (first, second) =>
        second.createdAt.localeCompare(first.createdAt) ||
        first.id.localeCompare(second.id),
    )
    .slice(0, 4);
  const highlights = [
    { id: 'near-goal-title', title: 'あと少しで達成', records: nearGoal },
    { id: 'this-week-title', title: '今週の宣言', records: thisWeek },
  ];
  const usedTags = new Set(publicRecords.flatMap((record) => record.tags));
  if (board && tagFilter && !usedTags.has(tagFilter)) setTagFilter('');
  const query = keyword.trim().toLowerCase();
  const visible = publicRecords.filter(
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
  const empty =
    filter !== 'all' || tagFilter || query
      ? '検索条件に合う宣言がありません。'
      : 'まだ宣言がありません。最初の「やります」を宣言してみましょう。';
  return (
    <main className="wrap">
      <div className="hero">
        <Intro />
        <Suspense fallback={null}>
          <BoardCompose create={submit} />
        </Suspense>
      </div>
      {highlights.map(({ id, title, records }) =>
        records.length > 0 ? (
          <section key={id} className="board-highlight" aria-labelledby={id}>
            <div className="board-heading">
              <h2 id={id}>{title}</h2>
              <span className="board-count">{records.length}件の宣言</span>
            </div>
            <div className="highlight-cards">
              {records.map((record) => (
                <Card
                  key={record.id}
                  record={record}
                  gallery={false}
                  detailLinkId={`featured-detail-${record.id}`}
                  act={act}
                  stamped={stampOf(record.id)}
                />
              ))}
            </div>
          </section>
        ) : null,
      )}
      <BoardList title="みんなの宣言" visible={visible} empty={empty}>
        <div className="toolbar">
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
              {['' as const, ...tags.filter((tag) => usedTags.has(tag))].map(
                (tag) => (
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
                ),
              )}
            </div>
          </div>
        </div>
      </BoardList>
    </main>
  );
}
