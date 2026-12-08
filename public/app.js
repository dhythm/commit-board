const select = selector => document.querySelector(selector);
const modes = {
  daily: { label: '毎日', unit: '日', period: '日', maxTarget: 3, button: '今日やった', accent: 'blue', ink: 'success', size: 105 },
  weekly: { label: '毎週', unit: '週', period: '週', maxTarget: 7, button: '今週やった', accent: 'green', ink: 'green', size: 16 },
  monthly: { label: '毎月', unit: 'か月', period: '月', maxTarget: 30, button: '今月やった', accent: 'purple', ink: 'purple', size: 12 }
};
const avatars = ['blue', 'pink', 'green', 'yellow', 'purple', 'gray'];
const defaultGoals = { daily: 30, weekly: 12, monthly: 6 };
const yen = amount => `¥${amount.toLocaleString('ja-JP')}`;
let records = [];
let boardView = 'all';
let filter = 'all';
let tagFilter = '';
let busy = false;
let noticeTimer;
const dialog = select('#detail');

function notify(message) {
  clearTimeout(noticeTimer);
  const notice = select(dialog.open ? '#detail-notice' : '#notice');
  select('#notice').textContent = '';
  notice.textContent = message;
  noticeTimer = setTimeout(() => { notice.textContent = ''; }, 4500);
}

async function api(path, data) {
  const options = data === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) };
  const response = await fetch(`/api/${path}`, options);
  if (!response.ok) throw new Error((await response.json()).error || '通信に失敗しました。');
  return response.json();
}

function bindCheer(root, record) {
  const button = root.querySelector('.cheer');
  button.querySelector('span').textContent = record.cheers;
  button.onclick = event => {
    event.stopPropagation();
    mutate(async () => {
      const { cheers } = await api(`declarations/${record.id}/cheer`, {});
      if (dialog.open && dialog.dataset.id === record.id) dialog.querySelector('.cheer span').textContent = cheers;
      const restoreFocus = document.activeElement === button && !dialog.open;
      await load();
      if (restoreFocus) document.getElementById(`detail-${record.id}`)?.closest('.card').querySelector('.cheer').focus();
    });
  };
}

function renderGoal(root, record) {
  const panel = root.querySelector('.goal');
  panel.replaceChildren(select('#goal-panel').content.cloneNode(true));
  const part = selector => panel.querySelector(selector);
  const consecutive = record.goal.type === 'streak';
  const unit = consecutive ? modes[record.cadence].unit : '回';
  const target = record.goal.value;
  part('.goal-progress').textContent = `ゴール：${consecutive ? '連続' : '累計'} ${record.goalProgress}/${target}${unit}`;
  part('progress').max = target;
  part('progress').value = Math.min(target, record.goalProgress);
  if (root === dialog) {
    part('.goal-state').textContent = record.goalAchieved ? `達成済み（${record.goalAchievedAt}）` : `あと${target - record.goalProgress}${unit}で達成`;
  } else if (record.goalAchieved) part('.goal-state').textContent = 'ゴール達成';
  const received = record.rewardState === 'received';
  part('.reward').textContent = `${received ? '応援は受け取り済み' : '達成時に届く応援'} ${yen(record.pledgeTotal)}（${record.supporterCount}人）`;
  const box = part('.pledge-box');
  box.addEventListener('click', event => event.stopPropagation());
  part('form').onsubmit = event => {
    event.preventDefault();
    const { supporter, amount } = event.currentTarget.elements;
    mutate(async () => {
      await api(`declarations/${record.id}/pledge`, { supporter: supporter.value, amount: Number(amount.value) });
      await load();
      if (dialog.open && dialog.dataset.id === record.id) await loadDetail(record.id);
      const focusRoot = dialog.open ? dialog : document.getElementById(`detail-${record.id}`)?.closest('.card');
      focusRoot?.querySelector('.pledge-box summary').focus();
      notify(received ? `${record.author}さんへの応援を受け取り済みとして記録しました。` : `${record.author}さんの達成時に届く応援を約束しました。`);
    });
  };
}

function renderStatus(root, record) {
  const mode = modes[record.cadence];
  root.classList.toggle('complete', record.currentPeriodDone);
  root.style.setProperty('--accent', `var(--${mode.accent})`);
  root.style.setProperty('--ink', `var(--${mode.ink})`);
  const part = selector => root.querySelector(selector);
  const multiple = record.target > 1;
  part('.badge').textContent = multiple ? `${mode.period}${record.target}回目標` : mode.label;
  part('.name').textContent = record.author;
  part('.tags').replaceChildren(...record.tags.map(tag => {
    const chip = document.createElement('span');
    chip.textContent = `#${tag}`;
    return chip;
  }));
  part('.badges').replaceChildren(...record.badges.slice(0, 3).map(badge => {
    const chip = document.createElement('span');
    chip.textContent = badge.label;
    return chip;
  }));
  if (record.witness) {
    const chip = document.createElement('span');
    chip.className = 'witness-chip';
    chip.textContent = `証人：${record.witness}`;
    part('.badges').append(chip);
  }
  part('.witness-count').textContent = root === dialog || record.witnessCheers > 0 ? `証人の応援 ${record.witnessCheers}` : '';
  const progress = `${record.currentPeriodCount}/${record.target}回`;
  part('.state').textContent = `今周期：${multiple ? progress : record.currentPeriodDone ? '済' : 'まだ'}`;
  part('.state').title = `目標${record.target}回、今周期は${progress}`;
  bindCheer(root, record);
  renderGoal(root, record);
  const button = part('.checkin');
  button.disabled = record.currentPeriodDone;
  part('.checkin span').textContent = record.currentPeriodDone ? '済み' : record.currentPeriodCount ? `あと${record.target - record.currentPeriodCount}回` : mode.button;
  button.onclick = event => {
    event.stopPropagation();
    mutate(async () => {
      await api(`declarations/${record.id}/checkin`, {});
      await load();
      if (root === dialog && dialog.open) await loadDetail(record.id);
      notify('チェックインしました。');
    });
  };
}

function cardFor(record) {
  const mode = modes[record.cadence];
  const card = select('#card').content.firstElementChild.cloneNode(true);
  const part = selector => card.querySelector(selector);
  card.classList.add(record.cadence);
  renderStatus(card, record);
  card.style.setProperty('--size', mode.size);
  card.style.setProperty('--avatar', `var(--${avatars[record.author.codePointAt(0) % avatars.length]})`);
  part('.serial').textContent = `LOG / ${String(records.length - records.indexOf(record)).padStart(3, '0')}`;
  const trigger = part('.detail-trigger');
  trigger.textContent = record.text;
  trigger.id = `detail-${record.id}`;
  card.addEventListener('click', event => {
    if (event.target.closest('.checkin')) return;
    mutate(async () => {
      await loadDetail(record.id);
      select('#detail-notice').textContent = '';
      dialog.showModal();
      dialog.scrollTop = 0;
    });
  });
  part('.avatar').textContent = Array.from(record.author)[0];
  part('.streak').textContent = record.streak;
  part('.unit').textContent = `${mode.unit}連続`;
  part('.total b').textContent = record.total;
  part('.history-title small').textContent = `直近${record.history.length}${mode.unit}`;
  renderPlot(part('.plot'), record.history, `直近${record.history.length}${mode.unit}`, record.target);
  return card;
}

function renderPlot(plot, history, label, target) {
  plot.replaceChildren();
  plot.setAttribute('role', 'img');
  const done = history.filter(period => period.done).length;
  plot.setAttribute('aria-label', target === 1 ? `${label}のうち${done}回実施` : `${label}のうち${done}周期達成、${history.filter(period => period.partial).length}周期は途中`);
  for (const period of history) {
    const cell = document.createElement('span');
    cell.className = `cell${period.done ? ' done' : period.partial ? ' partial' : ''}${period.isCurrent ? ' current' : ''}`;
    const state = target > 1 ? `${period.count}/${target}回` : period.done ? '済' : 'まだ';
    cell.title = `${period.key}：${state}${period.isCurrent ? '（今周期）' : ''}`;
    plot.append(cell);
  }
}

async function loadDetail(id) {
  const record = await api(`declarations/${id}`);
  const { unit } = modes[record.cadence];
  const part = selector => dialog.querySelector(selector);
  dialog.dataset.id = id;
  dialog.dataset.cadence = record.cadence;
  renderStatus(dialog, record);
  part('#set-witness').hidden = Boolean(record.witness);
  part('#set-witness').reset();
  part('#witness-support').hidden = !record.witness;
  part('h2').textContent = record.text;
  part('time').dateTime = part('time').textContent = record.createdAt;
  part('.streak-now').textContent = `${record.streak}${unit}`;
  part('.longest').textContent = `${record.longestStreak}${unit}`;
  part('.count').textContent = `${record.total}回`;
  part('.rate').textContent = `${record.achievementRate}%`;
  part('.no-pledges').hidden = record.pledges.length > 0;
  part('.pledge-history').replaceChildren(...record.pledges.map(({ supporter, amount, at }) => {
    const row = document.createElement('li');
    row.textContent = `${supporter}さん · ${yen(amount)} · ${at}`;
    return row;
  }));
  renderPlot(part('.plot'), record.fullHistory, `全${record.fullHistory.length}${unit}`, record.target);
}

function updateWitness(action, data) {
  const id = dialog.dataset.id;
  mutate(async () => {
    await api(`declarations/${id}/${action}`, data);
    await load();
    if (dialog.open && dialog.dataset.id === id) {
      await loadDetail(id);
      if (action === 'witness') dialog.querySelector('.witness-cheer').focus();
    }
  });
}

select('#set-witness').addEventListener('submit', event => {
  event.preventDefault();
  updateWitness('witness', { witness: event.currentTarget.elements.witness.value });
});
select('.witness-cheer').addEventListener('click', () => updateWitness('witness-cheer', {}));
select('#detail-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
dialog.addEventListener('close', () => document.getElementById(`detail-${dialog.dataset.id}`)?.focus());

function syncTagLimit() {
  const atLimit = document.querySelectorAll('#tag-options input:checked').length >= 3;
  for (const input of document.querySelectorAll('#tag-options input')) input.disabled = !input.checked && atLimit;
}

function renderTagControls(availableTags) {
  const options = select('#tag-options');
  if (!options.childElementCount) {
    for (const tag of availableTags) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.name = 'tags';
      input.value = tag;
      label.append(input, tag);
      options.append(label);
    }
  }
  const used = new Set(records.flatMap(record => record.tags));
  if (!used.has(tagFilter)) tagFilter = '';
  select('#tag-filters').replaceChildren(...['', ...availableTags.filter(tag => used.has(tag))].map(tag => {
    const button = document.createElement('button');
    button.dataset.tag = tag;
    button.textContent = tag || 'すべて';
    button.onclick = () => { tagFilter = tag; render(); };
    return button;
  }));
}

function achievedPeriodStart(record) {
  const key = record.goalAchievedAt;
  if (record.cadence !== 'weekly') return Date.parse(record.cadence === 'monthly' ? `${key}-01` : key);
  const [year, week] = key.split('-W');
  const januaryFourth = new Date(`${year}-01-04T00:00:00Z`);
  return januaryFourth.setUTCDate(4 - (januaryFourth.getUTCDay() + 6) % 7 + (Number(week) - 1) * 7);
}

function galleryCard(record) {
  const card = cardFor(record);
  const goal = record.goal.type === 'streak' ? `連続${record.goal.value}${modes[record.cadence].unit}` : `累計${record.goal.value}回`;
  card.querySelector('.goal-state').textContent = `${goal}を達成 · ${record.goalAchievedAt}`;
  return card;
}

function syncAuthors() {
  const picker = select('#my-author');
  const previous = picker.value;
  const authors = new Set(records.map(record => record.author));
  picker.replaceChildren(...Array.from(authors, author => new Option(author, author)));
  if (authors.has(previous)) picker.value = previous;
  picker.disabled = authors.size === 0;
}

function renderMySummary(mine) {
  const longest = mine.reduce((best, record) => !best || record.longestStreak > best.longestStreak ? record : best, null);
  const tiles = [
    ['宣言数', `${mine.length}件`],
    ['継続中', `${mine.filter(record => record.streak > 0).length}件`],
    ['ゴール達成', `${mine.filter(record => record.goalAchieved).length}件`],
    ['受け取り済みの応援', yen(mine.reduce((sum, record) => sum + (record.rewardState === 'received' ? record.pledgeTotal : 0), 0))],
    ['達成時に届く応援', yen(mine.reduce((sum, record) => sum + (record.goalAchieved ? 0 : record.pledgeTotal), 0))],
    ['最長ストリーク', longest ? `${longest.longestStreak}${modes[longest.cadence].unit}` : '—']
  ];
  select('#my-summary').replaceChildren(...tiles.map(([label, value]) => {
    const tile = document.createElement('div');
    const term = document.createElement('dt');
    const description = document.createElement('dd');
    term.textContent = label;
    description.textContent = value;
    tile.append(term, description);
    return tile;
  }));
}

function render() {
  for (const button of document.querySelectorAll('[data-view]')) {
    const active = button.dataset.view === boardView;
    button.setAttribute('aria-pressed', String(active));
    if (active) select('#board-title').textContent = button.textContent;
  }
  select('.toolbar').hidden = boardView !== 'all';
  select('#my-board').hidden = boardView !== 'mine';
  if (boardView === 'gallery') {
    const achieved = records.filter(record => record.goalAchieved).sort((first, second) => achievedPeriodStart(second) - achievedPeriodStart(first));
    renderCards(achieved, 'まだゴールを達成した宣言はありません。', galleryCard);
    return;
  }
  if (boardView === 'mine') {
    const author = select('#my-author').value;
    const mine = records.filter(record => record.author === author);
    renderMySummary(mine);
    renderCards(mine, 'この宣言者の宣言はまだありません。');
    return;
  }
  const order = select('#sort').value;
  const keyword = select('#keyword').value.trim().toLowerCase();
  const visible = records.filter(record => (filter === 'all' || record.cadence === filter)
    && (!tagFilter || record.tags.includes(tagFilter))
    && (!keyword || [record.text, record.author, record.witness, ...record.tags].some(value => value?.toLowerCase().includes(keyword))));
  visible.sort((first, second) => order === 'new' ? second.createdAt.localeCompare(first.createdAt) : second[order] - first[order]);
  for (const button of document.querySelectorAll('[data-filter]')) button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
  for (const button of document.querySelectorAll('[data-tag]')) button.setAttribute('aria-pressed', String(button.dataset.tag === tagFilter));
  renderCards(visible, filter !== 'all' || tagFilter || keyword ? '検索条件に合う宣言がありません。' : 'まだ宣言がありません。最初の「やります」を宣言してみましょう。');
}

function renderCards(visible, emptyMessage, makeCard = cardFor) {
  select('#count').textContent = `${visible.length}件の宣言`;
  const board = select('#board');
  board.replaceChildren(...visible.map(makeCard));
  if (!visible.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = emptyMessage;
    board.append(empty);
  }
}

function renderStats(stats) {
  const top = stats.topStreak;
  select('#period-rate').textContent = `${stats.currentPeriodRate.toFixed(1)}%`;
  select('#period-count').textContent = `達成済み ${stats.currentPeriodDone} / 全 ${stats.totalDeclarations} 件`;
  select('#active-streaks').textContent = `${stats.activeStreaks}件`;
  select('#top-streak').textContent = top ? `${top.streak}${modes[top.cadence].unit}` : '—';
  select('#top-author').textContent = top?.author ?? '宣言なし';
  select('#total-checkins').textContent = `${stats.totalCheckins}回`;
  select('#total-pledged').textContent = yen(stats.totalPledged);
  select('#achieved-count').textContent = `${stats.achievedCount}件`;
  select('#perfect-week').textContent = `${stats.perfectThisWeek}件`;
  select('#perfect-month').textContent = `${stats.perfectThisMonth}件`;
  select('#distribution').replaceChildren(...stats.streakDistribution.map(({ label, count }) => {
    const row = document.createElement('li');
    const bar = document.createElement('span');
    bar.setAttribute('aria-hidden', 'true');
    bar.style.width = `${count / (stats.totalDeclarations || 1) * 100}%`;
    row.append(label, bar, `${count}件`);
    return row;
  }));
}

function renderActivity(entries) {
  select('#activity-empty').hidden = entries.length > 0;
  select('#activity-list').replaceChildren(...entries.map(({ type, at, author, text, completed, supporter, amount, witness }) => {
    const row = document.createElement('li');
    row.dataset.type = type;
    const message = document.createElement('span');
    const subject = `${author}さんが『${text}』`;
    switch (type) {
      case 'created': message.textContent = `${subject}を宣言しました`; break;
      case 'checkin': message.textContent = `${subject}にチェックインしました${completed ? '（今周期の目標を達成）' : ''}`; break;
      case 'goal': message.textContent = `${subject}のゴールを達成しました`; break;
      case 'pledge': message.textContent = `${supporter}さんが${author}さんの『${text}』に ${yen(amount)} の応援を約束しました`; break;
      case 'witness': message.textContent = `証人の${witness}さんが${author}さんの『${text}』に応援しました`; break;
    }
    const date = document.createElement('time');
    date.dateTime = at;
    date.textContent = at.replaceAll('-', '.');
    row.append(message, date);
    return row;
  }));
}

async function load() {
  const [data, stats, feed] = await Promise.all([api('declarations'), api('stats'), api('activity')]);
  records = data.declarations;
  syncAuthors();
  renderTagControls(data.availableTags);
  select('#today').dateTime = data.now;
  select('#today').textContent = data.now.replaceAll('-', '.');
  renderStats(stats);
  renderActivity(feed.activity);
  render();
}

async function mutate(action) {
  if (busy) return;
  busy = true;
  select('#board').setAttribute('aria-busy', 'true');
  try { await action(); }
  catch (error) { notify(error.message); }
  finally { busy = false; select('#board').setAttribute('aria-busy', 'false'); }
}

function syncGoalInput(resetValue) {
  const { cadence, target, goalType, goalValue } = select('#compose').elements;
  const { period, maxTarget } = modes[cadence.value];
  target.max = maxTarget;
  if (target.valueAsNumber > maxTarget) target.value = maxTarget;
  select('#target-unit').textContent = `1〜${maxTarget}回/${period}`;
  const consecutive = goalType.value === 'streak';
  goalValue.max = consecutive ? 1000 : 10000;
  select('#goal-unit').textContent = consecutive ? modes[cadence.value].unit : '回';
  if (resetValue) goalValue.value = defaultGoals[cadence.value];
}

select('#compose').addEventListener('change', event => {
  if (event.target.name === 'tags') syncTagLimit();
  if (['cadence', 'goalType'].includes(event.target.name)) syncGoalInput(event.target.name === 'cadence');
});
select('#compose').addEventListener('submit', event => {
  event.preventDefault();
  const form = event.currentTarget;
  mutate(async () => {
    const data = new FormData(form);
    const input = Object.fromEntries(data);
    await api('declarations', { ...input, tags: data.getAll('tags'), target: Number(input.target), goalValue: Number(input.goalValue) });
    filter = 'all';
    tagFilter = ''; select('#keyword').value = '';
    select('#sort').value = 'new';
    await load();
    form.reset();
    syncTagLimit();
    syncGoalInput(true);
    notify('新しい宣言を公開しました。');
  });
});
for (const button of document.querySelectorAll('[data-filter]')) button.addEventListener('click', () => { filter = button.dataset.filter; render(); });
for (const button of document.querySelectorAll('[data-view]')) button.addEventListener('click', () => { boardView = button.dataset.view; render(); });
select('#my-author').addEventListener('change', render);
select('#sort').addEventListener('change', render);
select('#keyword').addEventListener('input', render);
for (const button of document.querySelectorAll('[data-days]')) button.addEventListener('click', () => mutate(async () => {
  const days = Number(button.dataset.days);
  await api('demo/advance', { days });
  await load();
  notify(`デモ時計を${days}日進めました。`);
}));
select('#reset').addEventListener('click', () => {
  if (!window.confirm('追加した宣言・チェックイン・応援を消去し、デモを初期状態に戻しますか？')) return;
  mutate(async () => {
    await api('demo/reset', {});
    filter = 'all'; select('#sort').value = 'streak';
    tagFilter = ''; select('#keyword').value = '';
    await load(); notify('デモを初期状態に戻しました。');
  });
});
mutate(async () => {
  try { await load(); }
  catch (error) { select('.empty').textContent = '宣言を読み込めませんでした。ページを再読み込みしてください。'; throw error; }
});
