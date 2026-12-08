'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchDetail, useBoard } from '../../board-context';
import { DetailView, Lineage, RelayLineage, type Act } from '../../declaration';
import type { DeclarationDetail } from '../../../lib/types';

function Declaration({ id }: { id: string }) {
  const { board, act, notify, stampOf } = useBoard();
  const [record, setRecord] = useState<DeclarationDetail | null>();
  const request = useRef<AbortController | null>(null);
  const today = board?.now;

  const reload = useCallback(() => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    return fetchDetail(id, controller.signal).then(
      (detail) => {
        if (controller.signal.aborted) return false;
        setRecord(detail);
        return true;
      },
      () => {
        if (!controller.signal.aborted) setRecord(null);
        return false;
      },
    );
  }, [id]);

  useEffect(() => {
    void reload();
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [reload, today]);

  const detailAct: Act = async (recordId, ...args) => {
    if (!(await act(recordId, ...args)) || !request.current) return false;
    return reload();
  };

  if (record === undefined) return <p role="status">宣言を読み込んでいます…</p>;
  if (record === null)
    return (
      <>
        <p role="status">宣言を開けませんでした</p>
        <Link href="/">一覧に戻る</Link>
      </>
    );
  if (record.draft)
    return (
      <section>
        <h2>下書き</h2>
        <p>{record.text}</p>
        <Lineage record={record} />
        <RelayLineage record={record} />
        <Link href="/me">マイボードで公開・削除する</Link>
      </section>
    );
  return (
    <section
      id="detail"
      className={`detail-page${record.currentPeriodDone ? ' complete' : ''}${record.confirmed ? ' achieved' : ''}`}
      data-id={id}
      data-cadence={record.cadence}
      aria-labelledby="detail-title"
    >
      <DetailView
        today={today}
        record={record}
        userId={board?.user?.id}
        act={detailAct}
        notify={notify}
        stamped={stampOf(id)}
      />
    </section>
  );
}

export default function DetailPage() {
  const { id } = useParams<{ id: string }>();
  const { sessionVersion } = useBoard();
  return (
    <main className="wrap">
      <Declaration key={`${sessionVersion}:${id}`} id={id} />
    </main>
  );
}
