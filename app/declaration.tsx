import { useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { modes, visibilityLabels, yen } from './board-format';
import { pauseLimits } from '../lib/types';

import type {
  Cadence,
  DeclarationSummary,
  DeclarationDetail,
  PledgeInput,
  Visibility,
  WitnessInput,
} from '../lib/types';
type PostAction =
  | 'reserve'
  | 'report'
  | `reports/${number}/comments`
  | 'question'
  | `questions/${number}/answer`;
export type Act = (
  id: string,
  ...args:
    | [
        action: 'pause-request',
        data: { from: string; to: string; reason: string },
      ]
    | [action: 'pause-decide', data: { pauseId: number; approve: boolean }]
    | [action: 'pause-end' | 'pause-cancel', data: { pauseId: number }]
    | [action: 'pledge', data: PledgeInput, message?: string]
    | [
        action: 'pledge-goal',
        data: { pledgeGoal: number | null },
        message?: string,
      ]
    | [action: PostAction, data: { body: string }, message?: string]
    | [action: 'visibility', data: { visibility: Visibility }, message?: string]
    | [action: 'deadline', data: { deadline: string | null }, message?: string]
    | [action: 'witness', data: WitnessInput, message?: string]
    | [action: 'witness-cheer', data: { comment?: string }, message?: string]
    | [
        action:
          'cheer' | 'checkin' | 'watch' | 'approve' | 'publish' | 'delete',
        data: Record<string, never>,
        message?: string,
      ]
) => Promise<boolean>;
type RecordProps = { record: DeclarationSummary };
type ActionProps = RecordProps & { act: Act; detail?: boolean };
type Stamp = { stamped: number | null };
const marks = { daily: '日', weekly: '週', monthly: '月' };

function SupportCommentInput() {
  return (
    <label className="support-comment">
      一言コメント（任意）
      <input
        name="comment"
        pattern="\s*.{0,100}\s*"
        placeholder="100文字まで"
        title="100文字以内で入力してください"
      />
    </label>
  );
}

function monthDay(isoDate: string) {
  const [, month, day] = isoDate.split('-').map(Number);
  return `${month}月${day}日`;
}

function Badge({ cadence, target }: { cadence: Cadence; target: number }) {
  const mode = modes[cadence];
  return (
    <span className="badge">
      <span className="cadence-mark" aria-hidden="true">
        {marks[cadence]}
      </span>
      {target > 1 ? `${mode.period}${target}回目標` : mode.label}
    </span>
  );
}

export function Seal({ name }: { name: string }) {
  return (
    <span className="seal" aria-hidden="true">
      {Array.from(name)[0]}
    </span>
  );
}

function Author({ record }: RecordProps) {
  return (
    <span className="author">
      <Seal name={record.author} />
      {record.userId ? (
        <Link
          className="name"
          href={`/users/${encodeURIComponent(record.userId)}`}
        >
          {record.author}
        </Link>
      ) : (
        <span className="name">{record.author}</span>
      )}
    </span>
  );
}

function DeadlineChip({ record, detail }: RecordProps & { detail?: boolean }) {
  const { deadline, daysLeft, deadlinePassed } = record;
  if (!deadline || daysLeft === null) return null;
  const [, month, day] = deadline.split('-').map(Number);
  let label = `締切 ${detail ? deadline : `${month}/${day}`}`;
  if (daysLeft > 0) label += `（あと${daysLeft}日）`;
  else if (daysLeft === 0)
    label = detail ? `締切は今日（${deadline}）` : '締切は今日';
  else if (deadlinePassed) label += '（期限切れ）';
  return (
    <span className={deadlinePassed ? 'deadline-passed' : undefined}>
      <time dateTime={deadline}>{label}</time>
    </span>
  );
}

function Chips({ record, detail }: RecordProps & { detail?: boolean }) {
  return (
    <>
      <div className="tags">
        {record.tags.map((tag) => (
          <span key={tag}>#{tag}</span>
        ))}
      </div>
      <div className="badges">
        {record.teamId && record.teamName && (
          <Link
            className="team-chip"
            href={`/teams/${encodeURIComponent(record.teamId)}`}
          >
            チーム：{record.teamName}
          </Link>
        )}
        <DeadlineChip record={record} detail={detail} />
        {record.pauseState !== 'none' && (
          <span>
            {record.pauseState === 'active' ? '休止中' : '休止の承認待ち'}
          </span>
        )}
        {record.goalAchieved && !record.verified && <span>検収待ち</span>}
        {record.visibility !== 'public' && (
          <span>{visibilityLabels[record.visibility]}</span>
        )}
        {record.badges.slice(0, 3).map((badge) => (
          <span key={badge.label}>{badge.label}</span>
        ))}
        {record.witness && (
          <span className="witness-chip">証人：{record.witness}</span>
        )}
      </div>
    </>
  );
}

function Goal({
  record,
  detail,
  gallery,
  act,
}: ActionProps & { gallery?: boolean }) {
  const box = useRef<HTMLDetailsElement>(null);
  const consecutive = record.goal.type === 'streak';
  const type = consecutive ? '連続' : '累計';
  const unit = consecutive ? modes[record.cadence].unit : '回';
  const target = record.goal.value;
  const received = record.rewardState === 'received';
  let state = `あと${target - record.goalProgress}${unit}でゴール到達`;
  if (record.confirmed) {
    state = '達成済み';
    if (detail || gallery)
      state += `（${record.approvedAt ?? record.goalAchievedAt}）`;
  } else if (record.goalAchieved) state = 'ゴール到達・証人の検収待ち';

  async function pledge(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const message = received
      ? `${record.author}さんへの応援を受け取り済みとして記録しました。`
      : `${record.author}さんの達成時に届く応援を約束しました。`;
    if (
      await act(
        record.id,
        'pledge',
        {
          supporter: String(data.get('supporter')),
          amount: Number(data.get('amount')),
          comment: String(data.get('comment')),
        },
        message,
      )
    ) {
      form.reset();
      if (box.current) {
        box.current.open = false;
        box.current.querySelector('summary')?.focus();
      }
    }
  }

  return (
    <div className={`goal${record.confirmed ? ' achieved' : ''}`}>
      <label className="goal-label" data-reached={record.confirmed}>
        <span className="goal-progress">
          ゴール：{type} {record.goalProgress}/{target}
          {unit}
        </span>
        <progress max={target} value={Math.min(target, record.goalProgress)} />
      </label>
      <strong className="goal-state">{state}</strong>
      <p className="reward">
        {received ? '応援は受け取り済み' : '達成時に届く応援'}{' '}
        <b>{yen(record.pledgeTotal)}</b>（{record.supporterCount}人）
      </p>
      {record.pledgeGoal !== null && (
        <>
          <label className="goal-label" data-reached={record.pledgeGoalReached}>
            応援目標：{yen(record.pledgeGoal)}
            <progress
              max={record.pledgeGoal}
              value={Math.min(record.pledgeTotal, record.pledgeGoal)}
            />
          </label>
          <strong>
            {record.pledgeGoalReached
              ? '🎉 応援目標を達成しました'
              : `あと${yen(record.pledgeGoal - record.pledgeTotal)}で応援目標`}
          </strong>
        </>
      )}
      <details
        ref={box}
        className="pledge-box"
        onClick={(event) => event.stopPropagation()}
      >
        <summary>応援する</summary>
        <form className="pledge-form" onSubmit={pledge}>
          <label>
            応援する方の名前
            <input
              name="supporter"
              required
              maxLength={50}
              autoComplete="nickname"
            />
          </label>
          <label>
            応援金額
            <select name="amount">
              {[100, 500, 1000].map((amount) => (
                <option key={amount} value={amount}>
                  {yen(amount)}
                </option>
              ))}
            </select>
          </label>
          <SupportCommentInput />
          <small>金額は記録のみで、支払いは発生しません。</small>
          <button className="primary" type="submit">
            応援を約束する
          </button>
        </form>
      </details>
    </div>
  );
}

function History({
  record,
  detail,
  stamped,
}: Stamp &
  (
    | (RecordProps & { detail?: false })
    | { record: DeclarationDetail; detail: true }
  )) {
  const periods = detail ? record.fullHistory : record.history;
  const label = `${detail ? '全' : '直近'}${periods.length}${modes[record.cadence].unit}`;
  const done = periods.filter((period) => period.done).length;
  const description =
    record.target === 1
      ? `${label}のうち${done}回実施`
      : `${label}のうち${done}周期達成、${periods.filter((period) => period.partial).length}周期は途中`;
  return (
    <div className="history">
      {detail ? (
        <h3 className="history-title">全チェックイン履歴</h3>
      ) : (
        <div className="history-title">
          <span>チェックイン履歴</span>
          <small>{label}</small>
        </div>
      )}
      <div className="plot" role="img" aria-label={description}>
        {periods.map((period) => {
          const state =
            record.target > 1
              ? `${period.count}/${record.target}回`
              : period.done
                ? '済'
                : 'まだ';
          const fresh =
            stamped && period.isCurrent && (period.done || period.partial);
          return (
            <span
              key={fresh ? `${period.key}-${stamped}` : period.key}
              className={`cell${period.done ? ' done' : period.partial ? ' partial' : ''}${period.isCurrent ? ' current' : ''}${fresh ? ' fresh' : ''}`}
              title={`${period.key}：${state}${period.isCurrent ? '（今周期）' : ''}`}
            />
          );
        })}
      </div>
    </div>
  );
}

function Actions({ record, act, detail }: ActionProps) {
  const {
    id,
    target,
    currentPeriodCount: count,
    currentPeriodDone: done,
  } = record;
  const progress = `${count}/${target}回`;
  async function click(
    event: React.MouseEvent<HTMLButtonElement>,
    action: 'cheer' | 'checkin',
    message?: string,
  ) {
    event.stopPropagation();
    const button = event.currentTarget;
    const keepFocus =
      action === 'cheer' && !detail && document.activeElement === button;
    if ((await act(id, action, {}, message)) && keepFocus) {
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) button.focus();
      });
    }
  }
  return (
    <div className="card-bottom">
      <span className="state" title={`目標${target}回、今周期は${progress}`}>
        今周期：{target > 1 ? progress : done ? '済' : 'まだ'}
      </span>
      {!detail && (
        <span className="witness-count">
          {record.witnessCheers > 0 ? `証人の応援 ${record.witnessCheers}` : ''}
        </span>
      )}
      <span className="card-actions">
        <button className="cheer" onClick={(event) => click(event, 'cheer')}>
          <svg aria-hidden="true">
            <use href="#heart" />
          </svg>
          応援 <span aria-live="polite">{record.cheers}</span>
        </button>
        <button
          className="checkin"
          disabled={done || record.pauseState === 'active'}
          onClick={(event) => click(event, 'checkin', 'チェックインしました。')}
        >
          <span className="checkin-mark" aria-hidden="true">
            {done ? '済' : ''}
          </span>
          <span>
            {record.pauseState === 'active'
              ? '休止中'
              : done
                ? '済み'
                : count
                  ? `あと${target - count}回`
                  : modes[record.cadence].button}
          </span>
        </button>
      </span>
    </div>
  );
}

export function Card({
  record,
  gallery,
  detailLinkId = `detail-${record.id}`,
  act,
  stamped,
}: ActionProps &
  Stamp & {
    gallery: boolean;
    detailLinkId?: string;
  }) {
  const mode = modes[record.cadence];
  const router = useRouter();
  const href = `/declarations/${encodeURIComponent(record.id)}`;
  return (
    <article
      className={`card ${record.cadence}${record.currentPeriodDone ? ' complete' : ''}${record.confirmed ? ' achieved' : ''}`}
      style={{ '--size': mode.size } as React.CSSProperties}
      onClick={(event) => {
        if (
          event.target instanceof Element &&
          !event.target.closest('.checkin, a')
        )
          router.push(href);
      }}
    >
      {record.confirmed && (
        <span className="mangan" aria-hidden="true">
          満願
        </span>
      )}
      <div className="card-top">
        <Badge cadence={record.cadence} target={record.target} />
        <span className="since">{monthDay(record.createdAt)}から</span>
      </div>
      <h3>
        <Link href={href} className="detail-trigger" id={detailLinkId}>
          {record.text}
        </Link>
      </h3>
      <Author record={record} />
      <div className="metrics">
        <div>
          <strong className="streak">{record.streak}</strong>
          <span className="unit">{mode.unit}連続</span>
        </div>
        <div className="total">
          累計 <b>{record.total}</b> 回
        </div>
      </div>
      <Chips record={record} />
      <History record={record} stamped={stamped} />
      <Goal record={record} gallery={gallery} act={act} />
      {record.reservedCount > 0 && (
        <p>予約応援 {record.reservedCount}件が待っています</p>
      )}
      <Actions record={record} act={act} />
    </article>
  );
}

function PostForm({
  id,
  action,
  label,
  limit,
  act,
}: {
  id: string;
  action: PostAction;
  label: string;
  limit: number;
  act: Act;
}) {
  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (
      await act(
        id,
        action,
        { body: String(new FormData(form).get('body')) },
        action === 'reserve'
          ? '予約応援を預けました。'
          : `${label}を投稿しました。`,
      )
    )
      form.reset();
  }
  return (
    <form className="report-form" onSubmit={submit}>
      <label className="field">
        {label}の本文（{limit}文字まで）
        {action.startsWith('reports/') ? (
          <input name="body" required />
        ) : (
          <textarea name="body" rows={3} required />
        )}
      </label>
      <button className="primary">
        {action === 'reserve' ? '達成を信じて預ける' : `${label}を投稿`}
      </button>
    </form>
  );
}

function PostTime({ at }: { at: string }) {
  return (
    <time dateTime={at}>
      {new Date(at).toLocaleString('ja-JP', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })}
    </time>
  );
}

export function Lineage({
  record,
  userId,
}: {
  record: DeclarationDetail;
  userId?: string | null;
}) {
  const canCreateSequel =
    userId && userId === record.userId && !record.draft && record.confirmed;
  if (!record.predecessor && !record.sequels.length && !canCreateSequel)
    return null;
  return (
    <section className="lineage" aria-labelledby="lineage-title">
      <h3 id="lineage-title">宣言の系譜</h3>
      {record.predecessor && (
        <p>
          前作（達成済み）：
          <Link
            href={`/declarations/${encodeURIComponent(record.predecessor.id)}`}
          >
            {record.predecessor.text}
          </Link>
        </p>
      )}
      {record.sequels.length > 0 && (
        <div>
          <h4>続編</h4>
          <ul>
            {record.sequels.map((sequel) => (
              <li key={sequel.id}>
                <Link href={`/declarations/${encodeURIComponent(sequel.id)}`}>
                  {sequel.text}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {canCreateSequel && (
        <Link
          className="sequel-action"
          href={`/?sequelOf=${encodeURIComponent(record.id)}`}
        >
          続編を宣言する
        </Link>
      )}
    </section>
  );
}

export function RelayLineage({
  record,
  userId,
}: {
  record: DeclarationDetail;
  userId?: string | null;
}) {
  const canRelay =
    userId && record.userId !== userId && record.confirmed && !record.draft;
  if (!canRelay && !record.relayLegs.length) return null;
  return (
    <section className="lineage" aria-labelledby="relay-title">
      <h3 id="relay-title">リレーの系譜</h3>
      {record.relayLegs.length > 0 && (
        <ol>
          {record.relayLegs.map((leg) => (
            <li key={leg.id} value={leg.order}>
              {leg.name}さん：
              <Link
                href={`/declarations/${encodeURIComponent(leg.id)}`}
                aria-current={leg.id === record.id ? 'page' : undefined}
              >
                {leg.text}
              </Link>
              （{leg.confirmed ? '達成済み' : '未達成'}）
            </li>
          ))}
        </ol>
      )}
      {canRelay && (
        <Link
          className="sequel-action"
          href={`/?relayFrom=${encodeURIComponent(record.id)}`}
        >
          リレーをつなぐ
        </Link>
      )}
    </section>
  );
}

function PausePanel({
  record,
  act,
  today,
  userId,
}: {
  record: DeclarationDetail;
  act: Act;
  today?: string;
  userId?: string | null;
}) {
  const owner = Boolean(userId && userId === record.userId);
  const eligible = Boolean(record.witness && record.hadWitnessAtCreation);
  const remaining = pauseLimits.count - record.approvedPauseCount;
  const days = pauseLimits.days - record.approvedPauseDays;
  const pending = record.pauses.some((pause) => pause.status === 'pending');
  const labels = {
    pending: '承認待ち',
    approved: '承認済み',
    rejected: '却下',
    cancelled: '取り消し',
  };
  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (
      await act(record.id, 'pause-request', {
        from: String(data.get('from')),
        to: String(data.get('to')),
        reason: String(data.get('reason')),
      })
    )
      form.reset();
  }
  return (
    <section className="witness-panel pause-panel">
      <h3>休止</h3>
      <p>
        休止はあと{remaining}回・合計あと{days}日まで
      </p>
      <p>
        1回につき最長{pauseLimits.duration}
        日。証人が承認した期間はチェックインできません。期間に全日が含まれる周期だけ、実績に数えず連続記録を維持します。
      </p>
      {!eligible ? (
        <p>証人がいない宣言は休止できません（宣言作成時の証人が必要です）。</p>
      ) : (
        owner &&
        !pending &&
        remaining > 0 &&
        days > 0 && (
          <form className="pause-request" onSubmit={submit}>
            <label>
              開始日
              <input
                name="from"
                type="date"
                min={today}
                defaultValue={today}
                required
              />
            </label>
            <label>
              終了日
              <input
                name="to"
                type="date"
                min={today}
                defaultValue={today}
                required
              />
            </label>
            <label>
              休止理由（公開・10〜200文字）
              <textarea name="reason" minLength={10} maxLength={200} required />
            </label>
            <button type="submit">休止を申請する</button>
          </form>
        )
      )}
      <h4>休止の履歴</h4>
      {record.pauses.length === 0 ? (
        <p>休止の申請はまだありません。</p>
      ) : (
        <ul>
          {record.pauses.map((pause) => {
            const active =
              pause.status === 'approved' &&
              today &&
              pause.from <= today &&
              today <= pause.to;
            const pauseId = pause.id;
            return (
              <li key={pause.id}>
                <strong>{active ? '休止中' : labels[pause.status]}</strong>　
                {pause.from} 〜 {pause.to}
                <p>{pause.reason}</p>
                {active && owner && (
                  <button
                    onClick={() => act(record.id, 'pause-end', { pauseId })}
                  >
                    休止を終える
                  </button>
                )}
                {pause.status === 'pending' &&
                  (owner ? (
                    <button
                      onClick={() =>
                        act(record.id, 'pause-cancel', { pauseId })
                      }
                    >
                      申請を取り消す
                    </button>
                  ) : (
                    userId && (
                      <>
                        <button
                          disabled={!eligible || !today || pause.from < today}
                          onClick={() =>
                            act(record.id, 'pause-decide', {
                              pauseId,
                              approve: true,
                            })
                          }
                        >
                          証人として承認する
                        </button>
                        <button
                          onClick={() =>
                            act(record.id, 'pause-decide', {
                              pauseId,
                              approve: false,
                            })
                          }
                        >
                          却下する
                        </button>
                      </>
                    )
                  ))}
                {pause.status === 'pending' && today && pause.from < today && (
                  <p>開始日を過ぎたため承認できません。</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function DetailView({
  today,
  notify,
  record,
  act,
  stamped,
  userId,
}: Stamp & {
  today?: string;
  record: DeclarationDetail;
  userId?: string | null;
  act: Act;
  notify: (message: string) => void;
}) {
  const id = record.id;
  const shareLink = `${window.location.origin}/declarations/${encodeURIComponent(id)}`;
  const shareImage = `/api/declarations/${encodeURIComponent(id)}/share.svg`;
  const witnessCheer = useRef<HTMLButtonElement>(null);

  async function cheerAsWitness(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const comment = String(new FormData(form).get('comment'));
    if (await act(id, 'witness-cheer', { comment })) form.reset();
  }

  async function setWitness(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      await act(id, 'witness', {
        witness: String(new FormData(event.currentTarget).get('witness')),
      })
    ) {
      requestAnimationFrame(() => witnessCheer.current?.focus());
    }
  }
  return (
    <div className="detail-body">
      {record.confirmed && (
        <span className="mangan" aria-hidden="true">
          満願
        </span>
      )}
      <div className="card-top">
        <Badge cadence={record.cadence} target={record.target} />
        <Link href="/" id="detail-close">
          一覧に戻る
        </Link>
      </div>
      <h2 id="detail-title">{record.text}</h2>
      <p className="detail-meta">
        <Author record={record} />
        <span>
          開始日 <time dateTime={record.createdAt}>{record.createdAt}</time>
        </span>
      </p>
      <dl className="stats detail-stats">
        <div>
          <dt>現在の連続</dt>
          <dd className="streak-now">
            {record.streak}
            {modes[record.cadence].unit}
          </dd>
        </div>
        <div>
          <dt>最長連続</dt>
          <dd className="longest">
            {record.longestStreak}
            {modes[record.cadence].unit}
          </dd>
        </div>
        <div>
          <dt>累計</dt>
          <dd className="count">{record.total}回</dd>
        </div>
        <div>
          <dt>達成率</dt>
          <dd className="rate">{record.achievementRate}%</dd>
        </div>
      </dl>
      <Chips record={record} detail />
      {record.confirmed && !record.draft && record.visibility !== 'private' && (
        <section className="share-image" aria-labelledby="share-image-title">
          <h3 id="share-image-title">達成をシェア</h3>
          <Image
            src={shareImage}
            width={1200}
            height={630}
            unoptimized
            alt={`${record.author}さんの「${record.text}」の達成シェア画像`}
          />
          <a href={shareImage} download={`commit-board-${id}.svg`}>
            達成画像をダウンロード（SVG）
          </a>
        </section>
      )}
      <Lineage record={record} userId={userId} />
      <RelayLineage record={record} userId={userId} />
      {userId && userId === record.userId && (
        <form
          className="goal-settings-form"
          onSubmit={(event) => {
            event.preventDefault();
            const deadline = String(
              new FormData(event.currentTarget).get('deadline'),
            );
            void act(id, 'deadline', { deadline }, '締切を設定しました。');
          }}
        >
          <label className="field">
            ゴールの締切
            <input
              key={record.deadline ?? ''}
              name="deadline"
              type="date"
              required
              min={today}
              defaultValue={record.deadline ?? ''}
            />
          </label>
          <button type="submit">設定</button>
          <button
            type="button"
            disabled={!record.deadline}
            onClick={() =>
              act(id, 'deadline', { deadline: null }, '締切を解除しました。')
            }
          >
            解除
          </button>
        </form>
      )}
      <History record={record} detail stamped={stamped} />
      <Actions record={record} act={act} detail />
      <section aria-labelledby="watch-title">
        <h3 id="watch-title">宣言ウォッチ</h3>
        <div className="detail-meta">
          <span aria-live="polite">{record.watcherCount}人がウォッチ中</span>
          {userId && userId !== record.userId && (
            <button
              className="seal-button"
              aria-pressed={record.watching}
              onClick={() => act(id, 'watch', {})}
            >
              {record.watching ? 'ウォッチ中' : 'ウォッチする'}
            </button>
          )}
          {!userId && <span>ログインすると、この宣言をウォッチできます。</span>}
        </div>
      </section>
      <section className="reports" aria-labelledby="reports-title">
        <h3 id="reports-title">中間報告</h3>
        {userId && userId === record.userId && (
          <PostForm
            id={id}
            act={act}
            action="report"
            label="中間報告"
            limit={500}
          />
        )}
        {!record.reports.length && <p>まだ中間報告はありません。</p>}
        {record.reports.map((report) => (
          <article key={report.id} className="report-card">
            <PostTime at={report.at} />
            <p>{report.body}</p>
            <h4>応援コメント（{report.comments.length}件）</h4>
            {report.comments.length > 0 && (
              <ul>
                {report.comments.map((comment) => (
                  <li key={comment.id}>
                    <strong>{comment.author}さん</strong>{' '}
                    <PostTime at={comment.at} />
                    <p>{comment.body}</p>
                  </li>
                ))}
              </ul>
            )}
            {userId && (
              <PostForm
                id={id}
                action={`reports/${report.id}/comments`}
                act={act}
                label="応援コメント"
                limit={200}
              />
            )}
          </article>
        ))}
      </section>
      <section className="reports" aria-labelledby="questions-title">
        <h3 id="questions-title">質問と回答</h3>
        {!record.questions.length && <p>まだ質問はありません。</p>}
        {record.questions.map((question) => (
          <article key={question.id} className="report-card">
            <div>
              <strong>{question.asker}さんの質問</strong>{' '}
              <PostTime at={question.at} />
            </div>
            <p>{question.body}</p>
            {question.answer !== null ? (
              <>
                <h4>宣言者の回答</h4>
                {question.answeredAt && <PostTime at={question.answeredAt} />}
                <p>{question.answer}</p>
              </>
            ) : (
              <>
                <h4>未回答</h4>
                {userId && userId === record.userId && (
                  <PostForm
                    id={id}
                    act={act}
                    action={`questions/${question.id}/answer`}
                    label="回答"
                    limit={1000}
                  />
                )}
              </>
            )}
          </article>
        ))}
        {userId && userId !== record.userId && (
          <PostForm
            id={id}
            act={act}
            action="question"
            label="質問"
            limit={300}
          />
        )}
      </section>
      <Goal record={record} detail act={act} />
      {userId && userId === record.userId && (
        <form
          className="goal-settings-form"
          onSubmit={(event) => {
            event.preventDefault();
            const pledgeGoal = Number(
              new FormData(event.currentTarget).get('pledgeGoal'),
            );
            void act(
              id,
              'pledge-goal',
              { pledgeGoal },
              '応援目標額を設定しました。',
            );
          }}
        >
          <label className="field">
            応援目標額（円）
            <input
              key={record.pledgeGoal ?? ''}
              type="number"
              name="pledgeGoal"
              min={100}
              max={100000}
              step={1}
              required
              defaultValue={record.pledgeGoal ?? ''}
            />
          </label>
          <button type="submit">設定</button>
          <button
            type="button"
            disabled={record.pledgeGoal === null}
            onClick={() =>
              act(
                id,
                'pledge-goal',
                { pledgeGoal: null },
                '応援目標額を解除しました。',
              )
            }
          >
            解除
          </button>
        </form>
      )}
      <section className="reports" aria-labelledby="reserved-title">
        <h3 id="reserved-title">予約応援</h3>
        {record.reservedMessages === null ? (
          <>
            <p>
              {record.reservedCount}
              件の予約応援が待っています。本文は達成が確定するまで誰にも見えません。
            </p>
            {userId && userId !== record.userId && (
              <PostForm
                id={id}
                act={act}
                action="reserve"
                label="予約応援"
                limit={300}
              />
            )}
          </>
        ) : record.reservedMessages.length === 0 ? (
          <p>予約応援はありません。</p>
        ) : (
          record.reservedMessages.map(({ supporter, body, at }, index) => (
            <article className="report-card" key={index}>
              <strong>{supporter}さん</strong> <PostTime at={at} />
              <p>{body}</p>
            </article>
          ))
        )}
      </section>
      <PausePanel record={record} today={today} userId={userId} act={act} />
      <section className="witness-panel visibility-panel">
        <h3>公開範囲</h3>
        <label className="field">
          現在の公開範囲
          <select
            value={record.visibility}
            onChange={(event) =>
              act(
                record.id,
                'visibility',
                { visibility: event.target.value as Visibility },
                '公開範囲を変更しました。',
              )
            }
          >
            {Object.entries(visibilityLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          共有リンク
          <input readOnly value={shareLink} />
        </label>
        {record.visibility === 'limited' && (
          <p>このリンクを知っている人は見られます。</p>
        )}
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(shareLink);
              notify('共有リンクをコピーしました。');
            } catch {
              notify(
                'コピーできませんでした。共有リンク欄からコピーしてください。',
              );
            }
          }}
        >
          共有リンクをコピー
        </button>
      </section>
      <section className="witness-panel">
        <h3>証人（モック）</h3>
        <form
          id="set-witness"
          hidden={Boolean(record.witness)}
          onSubmit={setWitness}
        >
          <label>
            証人の名前
            <input
              name="witness"
              required
              pattern=".*\S.*"
              title="証人の名前を入力してください"
            />
          </label>
          <button className="primary">証人を設定</button>
        </form>
        <form
          id="witness-support"
          hidden={!record.witness}
          onSubmit={cheerAsWitness}
        >
          <span className="witness-name">
            <Seal name={record.witness ?? '　'} />
            {record.witness}さん
          </span>
          <span className="witness-count" aria-live="polite">
            証人の応援 {record.witnessCheers}
          </span>
          <SupportCommentInput />
          <button ref={witnessCheer} className="witness-cheer" type="submit">
            証人として応援
          </button>
        </form>
        {record.requiresApproval && (
          <section aria-labelledby="approval-title">
            <h4 id="approval-title">証人の検収</h4>
            <p>
              {record.approvedAt ? (
                <>
                  検収済み（
                  <time dateTime={record.approvedAt}>{record.approvedAt}</time>
                  ）
                </>
              ) : record.goalAchieved ? (
                '検収待ち'
              ) : (
                'ゴール到達後に検収できます'
              )}
            </p>
            {record.goalAchieved && !record.verified && (
              <>
                <p>検収すると達成が確定します。取り消しはできません。</p>
                <button
                  type="button"
                  onClick={() => act(id, 'approve', {}, '達成を検収しました。')}
                >
                  証人として検収する
                </button>
              </>
            )}
          </section>
        )}
        {record.witnessComments.length > 0 && (
          <>
            <h4>証人からの応援コメント</h4>
            <ul className="witness-comments">
              {record.witnessComments.map(({ witness, comment, at }, index) => (
                <li key={index}>
                  {witness}さん（<time dateTime={at}>{at}</time>）：{comment}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      <section className="pledges">
        <h3>応援プレッジ履歴</h3>
        <p className="no-pledges" hidden={record.pledges.length > 0}>
          まだ応援プレッジがありません。「応援する」から約束できます。
        </p>
        <ul className="pledge-history">
          {record.pledges.map(({ supporter, amount, comment, at }, index) => (
            <li key={record.pledges.length - index}>
              <span>{supporter}さん</span>
              <span className="amount">{yen(amount)}</span>
              <time dateTime={at}>{at}</time>
              {comment && <span className="pledge-comment">{comment}</span>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
