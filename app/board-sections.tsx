import { useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { modes, defaultGoals, visibilityLabels, yen } from './board-format';
import { templates, type DeclarationTemplate } from './templates';

import type {
  ActivityEntry,
  Cadence,
  CreateDeclarationInput,
  DeclarationSummary,
  GoalType,
  Stats,
  Tag,
  TeamSummary,
  Visibility,
} from '../lib/types';
const weekdays = '日月火水木金土';
const visibilityHints = {
  public: 'ボードに表示されます',
  limited: 'リンクを知っている人だけ見られます',
  private: '自分だけの記録です',
};

function weekdayOf(isoDate: string) {
  const day = new Date(`${isoDate}T00:00:00Z`).getUTCDay();
  return Number.isNaN(day) ? '' : `（${weekdays[day]}）`;
}

export function Header({
  name,
  login,
  logout,
  today,
  advance,
  reset,
}: {
  today?: string;
  name?: string;
  login: () => void;
  logout: () => void;
  advance: (days: number) => void;
  reset: () => void;
}) {
  const pathname = usePathname();
  return (
    <header className="top">
      <div className="wrap top-inner">
        <div className="brand">
          <span className="brand-seal" aria-hidden="true">
            公言
          </span>
          <span className="brand-name">公言ボード</span>
          <span className="brand-sub">commit-board</span>
        </div>
        <nav className="main-nav" aria-label="メインナビゲーション">
          {Object.entries({
            '/': 'みんなの宣言',
            '/gallery': '達成ギャラリー',
            '/teams': 'チーム',
            '/me': 'マイボード',
            '/review': '振り返り',
          }).map(([href, label]) => (
            <Link
              key={href}
              href={href}
              aria-current={pathname === href ? 'page' : undefined}
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="account">
          {name && <span>{name}さんでログイン中</span>}
          <button onClick={name ? logout : login}>
            {name ? 'ログアウト' : 'ログイン'}
          </button>
        </div>
        <div className="clock" role="group" aria-label="デモ時計">
          <span className="date">
            <span className="clock-label">デモ時計</span>
            <time id="today" dateTime={today}>
              {today?.replaceAll('-', '.') ?? '—'}
            </time>
            <span className="weekday" aria-hidden="true">
              {today ? weekdayOf(today) : ''}
            </span>
          </span>
          <div className="clock-buttons">
            <button data-days="1" onClick={() => advance(1)}>
              +1日
            </button>
            <button data-days="7" onClick={() => advance(7)}>
              +1週
            </button>
            <button id="reset" onClick={reset}>
              リセット
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}

// 見本のスタンプカード。押印の仕組みを最初の画面で見せる唯一の装飾。
const sample: [string, number | null][] = [
  ['月', -8],
  ['火', 6],
  ['水', -3],
  ['木', 9],
  ['金', -6],
  ['土', null],
  ['日', null],
];

export function Intro() {
  return (
    <div className="intro-block">
      <h1>公言ボード</h1>
      <p className="intro">
        やると決めたことを、みんなの前で宣言する。やった日には、ハンコを押す。
      </p>
      <ol className="sample-card" aria-hidden="true">
        {sample.map(([day, tilt], index) => (
          <li
            key={day}
            className={tilt === null ? (index === 5 ? 'today' : '') : 'stamped'}
            style={
              tilt === null
                ? undefined
                : ({ '--tilt': `${tilt}deg` } as React.CSSProperties)
            }
          >
            <span className="sample-mark">
              {tilt === null ? (index === 5 ? '今日' : '') : '済'}
            </span>
            <span className="sample-day">{day}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function Compose({
  predecessor,
  relaySource,
  clearSource,
  today,
  name,
  login,
  availableTags,
  myTeams,
  create,
}: {
  predecessor?: DeclarationSummary;
  relaySource?: DeclarationSummary;
  clearSource: () => void;
  availableTags: readonly Tag[];
  myTeams: TeamSummary[];
  today?: string;
  name?: string;
  login: () => void;
  create: (input: CreateDeclarationInput) => Promise<boolean>;
}) {
  const textRef = useRef<HTMLInputElement>(null);
  const source = relaySource ?? predecessor;
  const [cadence, setCadence] = useState<Cadence>(source?.cadence ?? 'daily');
  const [target, setTarget] = useState(String(source?.target ?? 1));
  const [goalType, setGoalType] = useState<GoalType>(
    source?.goal.type ?? 'streak',
  );
  const [requiresApproval, setRequiresApproval] = useState(false);
  const [goalValue, setGoalValue] = useState<number | string>(
    source?.goal.value ?? defaultGoals.daily,
  );
  const [tags, setTags] = useState<Tag[]>([]);
  const { period, unit, maxTarget } = modes[cadence];
  function applyTemplate(template: DeclarationTemplate) {
    if (!textRef.current) return;
    textRef.current.value = template.text;
    setCadence(template.cadence);
    setTarget(String(template.target));
    setGoalType(template.goalType);
    setGoalValue(template.goalValue);
    setTags(template.tags);
    textRef.current.focus();
  }
  function changeCadence(value: Cadence) {
    setCadence(value);
    if (Number(target) > modes[value].maxTarget)
      setTarget(String(modes[value].maxTarget));
    setGoalValue(defaultGoals[value]);
  }
  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = new FormData(form, event.nativeEvent.submitter);
    const deadline = input.get('deadline');
    const pledgeGoal = input.get('pledgeGoal');
    const teamId = input.get('teamId');
    if (
      await create({
        predecessorId: predecessor?.id,
        relayFromId: relaySource?.id,
        ...(typeof teamId === 'string' && teamId ? { teamId } : {}),
        draft: input.get('intent') === 'draft',
        ...(pledgeGoal ? { pledgeGoal: Number(pledgeGoal) } : {}),
        ...(typeof deadline === 'string' && deadline ? { deadline } : {}),
        text: String(input.get('text')),
        witness: String(input.get('witness')),
        requiresApproval,
        visibility: input.get('visibility') as Visibility,
        cadence,
        goalType,
        tags,
        target: Number(target),
        goalValue: Number(goalValue),
      })
    ) {
      form.reset();
      if (source) clearSource();
      setCadence('daily');
      setTarget('1');
      setGoalType('streak');
      setRequiresApproval(false);
      setGoalValue(defaultGoals.daily);
      setTags([]);
    }
  }
  return (
    <section className="sheet compose" aria-labelledby="compose-title">
      <h2 id="compose-title">新しい宣言</h2>
      {!name ? (
        <div>
          <p>宣言するにはログインしてください。</p>
          <button onClick={login}>ログイン</button>
        </div>
      ) : (
        <form id="compose" onSubmit={submit}>
          {source && (
            <div className="sequel-notice">
              <span>
                {relaySource
                  ? `${relaySource.author}さんの『${source.text}』のリレーをつなぎます`
                  : `『${source.text}』の続編を宣言します`}
              </span>
              <button type="button" onClick={clearSource}>
                解除
              </button>
            </div>
          )}
          <fieldset className="template-field">
            <legend>テンプレートから始める</legend>
            <div className="template-options">
              {templates.map((template) => (
                <button
                  key={template.text}
                  type="button"
                  onClick={() => applyTemplate(template)}
                >
                  {template.text}
                </button>
              ))}
            </div>
          </fieldset>
          <div className="vow">
            <div className="vow-line">
              <strong className="blank blank-name">{name}</strong>
              <span className="vow-word">は、</span>
            </div>
            <div className="vow-line">
              <label className="blank blank-text">
                <input
                  ref={textRef}
                  defaultValue={relaySource?.text}
                  name="text"
                  required
                  placeholder="毎朝15分、散歩する"
                />
                <span className="caption">宣言文</span>
              </label>
              <span className="vow-word">を、</span>
            </div>
            <div className="vow-line">
              <fieldset className="cadence">
                <legend className="sr-only">頻度</legend>
                <div className="segments">
                  {Object.entries(modes).map(([value, mode]) => (
                    <label key={value}>
                      <input
                        type="radio"
                        name="cadence"
                        value={value}
                        checked={cadence === value}
                        onChange={() => changeCadence(value as Cadence)}
                      />
                      <span>{mode.label}</span>
                    </label>
                  ))}
                </div>
                <span className="caption" aria-hidden="true">
                  頻度
                </span>
              </fieldset>
              <span className="vow-tail">
                <label className="blank blank-num">
                  <input
                    type="number"
                    name="target"
                    min="1"
                    max={maxTarget}
                    step="1"
                    value={target}
                    onChange={(event) => setTarget(event.target.value)}
                    required
                  />
                  <span className="caption">
                    1周期の目標回数（
                    <span id="target-unit">
                      1〜{maxTarget}回/{period}
                    </span>
                    ）
                  </span>
                </label>
                <span className="vow-word">回、やります。</span>
              </span>
            </div>
          </div>
          <div className="terms">
            <label className="field">
              ゴールの種類
              <select
                name="goalType"
                value={goalType}
                onChange={(event) =>
                  setGoalType(event.target.value as GoalType)
                }
              >
                <option value="streak">連続で達成</option>
                <option value="total">累計で達成</option>
              </select>
            </label>
            <label className="field">
              <span>
                目標値（
                <span id="goal-unit">
                  {goalType === 'streak' ? unit : '回'}
                </span>
                ）
              </span>
              <input
                type="number"
                name="goalValue"
                min="1"
                max={goalType === 'streak' ? 1000 : 10000}
                value={goalValue}
                onChange={(event) => setGoalValue(event.target.value)}
                required
              />
            </label>
            <label className="field">
              締切（任意）
              <input type="date" name="deadline" min={today} />
            </label>
            <label className="field">
              応援目標額（任意）
              <input
                type="number"
                name="pledgeGoal"
                min={100}
                max={100000}
                step={1}
                placeholder="100〜100,000円"
              />
            </label>
            <label className="field">
              証人の名前（{requiresApproval ? '必須' : '任意'}）
              <input
                name="witness"
                placeholder="ハル"
                required={requiresApproval}
              />
            </label>
            <label className="approval-option">
              <input
                type="checkbox"
                checked={requiresApproval}
                onChange={(event) => setRequiresApproval(event.target.checked)}
              />{' '}
              証人の検収が必要（達成の確定に証人の承認が要ります）
            </label>
            {myTeams.length > 0 && (
              <label className="field">
                チーム（任意）
                <select name="teamId" defaultValue="">
                  <option value="">チームなし</option>
                  {myTeams.map((team) => (
                    <option key={team.id} value={team.id}>
                      {team.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="field compose-visibility">
              公開範囲
              <select name="visibility" defaultValue="public">
                {Object.entries(visibilityLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}（{visibilityHints[value as Visibility]}）
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="tag-field">
              <legend>タグ（任意・3つまで）</legend>
              <div id="tag-options">
                {availableTags.map((tag) => (
                  <label key={tag}>
                    <input
                      type="checkbox"
                      name="tags"
                      value={tag}
                      checked={tags.includes(tag)}
                      disabled={tags.length >= 3 && !tags.includes(tag)}
                      onChange={(event) =>
                        setTags(
                          event.target.checked
                            ? [...tags, tag]
                            : tags.filter((value) => value !== tag),
                        )
                      }
                    />
                    <span>{tag}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="compose-actions">
              <button className="seal-button submit">宣言する</button>
              <button type="submit" name="intent" value="draft">
                下書きとして保存
              </button>
            </div>
          </div>
        </form>
      )}
    </section>
  );
}

export function Overview({ stats }: { stats?: Stats }) {
  const top = stats?.topStreak;
  return (
    <section className="ledger overview" aria-labelledby="overview-title">
      <h2 id="overview-title">みんなの統計</h2>
      <dl className="stats overview-tiles">
        <div className="lead">
          <dt>今周期の達成率</dt>
          <dd>
            <strong id="period-rate">
              {stats ? `${stats.currentPeriodRate.toFixed(1)}%` : '—'}
            </strong>
            <small id="period-count">
              {stats &&
                `達成済み ${stats.currentPeriodDone} / 全 ${stats.totalDeclarations} 件`}
            </small>
          </dd>
        </div>
        <div>
          <dt>継続中の宣言</dt>
          <dd id="active-streaks">
            {stats ? `${stats.activeStreaks}件` : '—'}
          </dd>
        </div>
        <div>
          <dt>最長ストリーク</dt>
          <dd>
            <strong id="top-streak">
              {top ? `${top.streak}${modes[top.cadence].unit}` : '—'}
            </strong>
            <small id="top-author">
              {stats && (top?.author ?? '宣言なし')}
            </small>
          </dd>
        </div>
        <div>
          <dt>累計チェックイン</dt>
          <dd id="total-checkins">
            {stats ? `${stats.totalCheckins}回` : '—'}
          </dd>
        </div>
        <div>
          <dt>応援プレッジ総額</dt>
          <dd id="total-pledged">{stats ? yen(stats.totalPledged) : '—'}</dd>
        </div>
        <div>
          <dt>ゴール達成</dt>
          <dd id="achieved-count">
            {stats ? `${stats.achievedCount}件` : '—'}
          </dd>
        </div>
        <div>
          <dt>今週パーフェクト</dt>
          <dd>
            <strong id="perfect-week">
              {stats ? `${stats.perfectThisWeek}件` : '—'}
            </strong>
            <small>毎日の宣言</small>
          </dd>
        </div>
        <div>
          <dt>今月パーフェクト</dt>
          <dd>
            <strong id="perfect-month">
              {stats ? `${stats.perfectThisMonth}件` : '—'}
            </strong>
            <small>毎日の宣言</small>
          </dd>
        </div>
        <div className="wide">
          <dt>ストリーク分布</dt>
          <dd>
            <ul id="distribution">
              {stats?.streakDistribution.map(({ label, count }) => (
                <li key={label}>
                  <span className="dist-label">{label}</span>
                  <span
                    className="dist-bar"
                    aria-hidden="true"
                    style={{
                      width: `${(count / (stats.totalDeclarations || 1)) * 100}%`,
                    }}
                  />
                  <span className="dist-count">{count}件</span>
                </li>
              ))}
            </ul>
          </dd>
        </div>
      </dl>
    </section>
  );
}

export function MyBoard({
  loggedIn,
  mine,
}: {
  loggedIn: boolean;
  mine: DeclarationSummary[];
}) {
  const longest = mine.reduce<DeclarationSummary | null>(
    (best, record) =>
      !best || record.longestStreak > best.longestStreak ? record : best,
    null,
  );
  const tiles = [
    ['宣言数', `${mine.length}件`],
    ['継続中', `${mine.filter((record) => record.streak > 0).length}件`],
    ['ゴール達成', `${mine.filter((record) => record.confirmed).length}件`],
    [
      '受け取り済みの応援',
      yen(
        mine.reduce(
          (sum, record) =>
            sum + (record.rewardState === 'received' ? record.pledgeTotal : 0),
          0,
        ),
      ),
    ],
    [
      '達成時に届く応援',
      yen(
        mine.reduce(
          (sum, record) =>
            sum + (record.rewardState === 'escrow' ? record.pledgeTotal : 0),
          0,
        ),
      ),
    ],
    [
      '最長ストリーク',
      longest ? `${longest.longestStreak}${modes[longest.cadence].unit}` : '—',
    ],
  ];
  return (
    <div id="my-board" className="sheet">
      {!loggedIn ? (
        <p>ログインすると、自分の宣言とサマリーが見られます。</p>
      ) : (
        <dl id="my-summary" className="stats overview-tiles">
          {tiles.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

function activityMessage(entry: ActivityEntry) {
  const { type, author, text } = entry;
  const subject = `${author}さんが『${text}』`;
  switch (type) {
    case 'relay':
      return entry.sourceText
        ? `${author}さんが${entry.fromName}さんの『${entry.sourceText}』のリレーをつないで宣言しました`
        : `${author}さんがリレーをつないで宣言しました`;
    case 'sequel':
      return entry.predecessorText
        ? `${author}さんが『${entry.predecessorText}』の続編『${text}』を宣言しました`
        : `${author}さんが続編『${text}』を宣言しました`;
    case 'created':
      return `${subject}を宣言しました`;
    case 'report': {
      const characters = Array.from(entry.body);
      return `${subject}の中間報告を投稿しました：${characters.slice(0, 40).join('')}${characters.length > 40 ? '…' : ''}`;
    }
    case 'checkin':
      return `${subject}にチェックインしました${entry.completed ? '（今周期の目標を達成）' : ''}`;
    case 'goal':
      return `${subject}のゴールに到達しました`;
    case 'reserve':
      return `${entry.supporter}さんが『${text}』に予約応援を預けました（達成時に公開されます）`;
    case 'approved':
      return `証人の${entry.witness}さんが『${text}』の達成を検収しました`;
    case 'pause-requested':
      return `${author}さんが『${text}』の休止を申請しました`;
    case 'pause-decided':
      return `『${text}』の休止が${entry.approved ? '承認' : '却下'}されました`;
    case 'pledge':
      return `${entry.supporter}さんが${author}さんの『${text}』に ${yen(entry.amount)} の応援を約束しました${entry.comment ? `：${entry.comment}` : ''}`;
    case 'witness':
      return `証人の${entry.witness}さんが${author}さんの『${text}』に応援しました${entry.comment ? `：${entry.comment}` : ''}`;
  }
}

export function Activity({
  entries,
  title = '最近の動き',
  id = 'activity',
  empty = 'まだ動きはありません。宣言やチェックインをすると、ここに並びます。',
}: {
  entries?: ActivityEntry[];
  title?: string;
  id?: string;
  empty?: string;
}) {
  return (
    <section className="ledger activity" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>
      <ol id={`${id}-list`}>
        {entries?.map((entry) => (
          <li key={entry.seq} data-type={entry.type}>
            <span>{activityMessage(entry)}</span>
            <time dateTime={entry.at}>
              {entry.at.slice(5).replace('-', '/')}
            </time>
          </li>
        ))}
      </ol>
      <p id={`${id}-empty`} hidden={entries?.length !== 0}>
        {empty}
      </p>
    </section>
  );
}
