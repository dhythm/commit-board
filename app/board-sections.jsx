import { useState } from 'react';
import { modes, defaultGoals, yen } from './board-format.js';

export function Header({ today, advance, reset }) {
  return <header>
    <div className="top"><div className="wrap top-inner">
      <div className="brand"><span className="logo"><svg><use href="#leaf" /></svg></span>commit-board</div>
      <div className="clock"><span className="date"><svg><use href="#calendar" /></svg><span>デモ時計</span><time id="today" dateTime={today}>{today?.replaceAll('-', '.') ?? '—'}</time></span><div className="clock-buttons"><button data-days="1" onClick={() => advance(1)}>+1日</button><button data-days="7" onClick={() => advance(7)}>+1週</button><button id="reset" onClick={reset}>リセット</button></div></div>
    </div></div>
    <div className="wrap hero"><div><p className="eyebrow"><i /> COMMITMENT JOURNAL</p><h1>公言ボード</h1><p className="intro">「やります」を宣言して、日々の実行を記録しよう。</p></div><img className="garden" src="/garden.svg" alt="" width="246" height="85" /></div>
  </header>;
}

export function Compose({ availableTags, create }) {
  const [cadence, setCadence] = useState('daily');
  const [target, setTarget] = useState('1');
  const [goalType, setGoalType] = useState('streak');
  const [goalValue, setGoalValue] = useState(defaultGoals.daily);
  const [tags, setTags] = useState([]);
  const { period, unit, maxTarget } = modes[cadence];
  function changeCadence(value) {
    setCadence(value);
    if (Number(target) > modes[value].maxTarget) setTarget(String(modes[value].maxTarget));
    setGoalValue(defaultGoals[value]);
  }
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = Object.fromEntries(new FormData(form));
    if (await create({ ...input, tags, target: Number(target), goalValue: Number(goalValue) })) {
      form.reset();
      setCadence('daily'); setTarget('1'); setGoalType('streak'); setGoalValue(defaultGoals.daily); setTags([]);
    }
  }
  return <section className="panel compose" aria-labelledby="compose-title"><div className="section-title"><span className="icon-box"><svg><use href="#edit" /></svg></span><h2 id="compose-title">新しい宣言</h2></div>
    <form id="compose" onSubmit={submit}><label>宣言文<input name="text" required placeholder="例：毎朝15分、散歩する" /></label><label>名前<input name="author" required placeholder="例：ユウタ" autoComplete="nickname" /></label>
      <fieldset><legend>頻度</legend><div className="segments">{Object.entries(modes).map(([value, mode]) => <label key={value}><input type="radio" name="cadence" value={value} checked={cadence === value} onChange={() => changeCadence(value)} /><span>{mode.label}</span></label>)}</div></fieldset>
      <label><span>1周期の目標回数（<span id="target-unit">1〜{maxTarget}回/{period}</span>）</span><input type="number" name="target" min="1" max={maxTarget} step="1" value={target} onChange={event => setTarget(event.target.value)} required /></label>
      <label>ゴールの種類<select name="goalType" value={goalType} onChange={event => setGoalType(event.target.value)}><option value="streak">連続で達成</option><option value="total">累計で達成</option></select></label>
      <label><span>目標値（<span id="goal-unit">{goalType === 'streak' ? unit : '回'}</span>）</span><input type="number" name="goalValue" min="1" max={goalType === 'streak' ? 1000 : 10000} value={goalValue} onChange={event => setGoalValue(event.target.value)} required /></label>
      <label>証人の名前（任意）<input name="witness" placeholder="例：ハル" /></label>
      <fieldset className="tag-field"><legend>タグ（任意・3つまで）</legend><div id="tag-options">{availableTags.map(tag => <label key={tag}><input type="checkbox" name="tags" value={tag} checked={tags.includes(tag)} disabled={tags.length >= 3 && !tags.includes(tag)} onChange={event => setTags(event.target.checked ? [...tags, tag] : tags.filter(value => value !== tag))} />{tag}</label>)}</div></fieldset>
      <button className="primary submit"><svg><use href="#plus" /></svg>宣言する</button>
    </form>
  </section>;
}

export function Overview({ stats }) {
  const top = stats?.topStreak;
  return <section className="panel overview" aria-labelledby="overview-title"><h2 id="overview-title">みんなの統計</h2>
    <dl className="stats overview-tiles">
      <div><dt>今周期の達成率</dt><dd><strong id="period-rate">{stats ? `${stats.currentPeriodRate.toFixed(1)}%` : '—'}</strong><small id="period-count">{stats && `達成済み ${stats.currentPeriodDone} / 全 ${stats.totalDeclarations} 件`}</small></dd></div>
      <div><dt>継続中の宣言</dt><dd id="active-streaks">{stats ? `${stats.activeStreaks}件` : '—'}</dd></div>
      <div><dt>最長ストリーク</dt><dd><strong id="top-streak">{top ? `${top.streak}${modes[top.cadence].unit}` : '—'}</strong><small id="top-author">{stats && (top?.author ?? '宣言なし')}</small></dd></div>
      <div><dt>累計チェックイン</dt><dd id="total-checkins">{stats ? `${stats.totalCheckins}回` : '—'}</dd></div>
      <div><dt>応援プレッジ総額</dt><dd id="total-pledged">{stats ? yen(stats.totalPledged) : '—'}</dd></div>
      <div><dt>ゴール達成</dt><dd id="achieved-count">{stats ? `${stats.achievedCount}件` : '—'}</dd></div>
      <div><dt>今週パーフェクト</dt><dd><strong id="perfect-week">{stats ? `${stats.perfectThisWeek}件` : '—'}</strong><small>毎日の宣言</small></dd></div>
      <div><dt>今月パーフェクト</dt><dd><strong id="perfect-month">{stats ? `${stats.perfectThisMonth}件` : '—'}</strong><small>毎日の宣言</small></dd></div>
      <div><dt>ストリーク分布</dt><dd><ul id="distribution">{stats?.streakDistribution.map(({ label, count }) => <li key={label}>{label}<span aria-hidden="true" style={{ width: `${count / (stats.totalDeclarations || 1) * 100}%` }} />{count}件</li>)}</ul></dd></div>
    </dl>
  </section>;
}

export function MyBoard({ authors, author, selectAuthor, mine, hidden }) {
  const longest = mine.reduce((best, record) => !best || record.longestStreak > best.longestStreak ? record : best, null);
  const tiles = [
    ['宣言数', `${mine.length}件`],
    ['継続中', `${mine.filter(record => record.streak > 0).length}件`],
    ['ゴール達成', `${mine.filter(record => record.goalAchieved).length}件`],
    ['受け取り済みの応援', yen(mine.reduce((sum, record) => sum + (record.rewardState === 'received' ? record.pledgeTotal : 0), 0))],
    ['達成時に届く応援', yen(mine.reduce((sum, record) => sum + (record.goalAchieved ? 0 : record.pledgeTotal), 0))],
    ['最長ストリーク', longest ? `${longest.longestStreak}${modes[longest.cadence].unit}` : '—']
  ];
  return <div id="my-board" className="panel" hidden={hidden}>
    <label>自分として見る宣言者（モック）<select id="my-author" value={author} onChange={event => selectAuthor(event.target.value)} disabled={!authors.length}>{authors.map(name => <option key={name} value={name}>{name}</option>)}</select></label>
    <dl id="my-summary" className="stats overview-tiles">{tiles.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
  </div>;
}

function activityMessage({ type, author, text, completed, supporter, amount, witness }) {
  const subject = `${author}さんが『${text}』`;
  switch (type) {
    case 'created': return `${subject}を宣言しました`;
    case 'checkin': return `${subject}にチェックインしました${completed ? '（今周期の目標を達成）' : ''}`;
    case 'goal': return `${subject}のゴールを達成しました`;
    case 'pledge': return `${supporter}さんが${author}さんの『${text}』に ${yen(amount)} の応援を約束しました`;
    case 'witness': return `証人の${witness}さんが${author}さんの『${text}』に応援しました`;
  }
}

export function Activity({ entries }) {
  return <section className="panel activity" aria-labelledby="activity-title"><h2 id="activity-title">最近の動き</h2>
    <ol id="activity-list">{entries?.map(entry => <li key={entry.seq} data-type={entry.type}><span>{activityMessage(entry)}</span><time dateTime={entry.at}>{entry.at.replaceAll('-', '.')}</time></li>)}</ol><p id="activity-empty" hidden={entries?.length !== 0}>まだ動きはありません。</p>
  </section>;
}
