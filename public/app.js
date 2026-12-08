const select = selector => document.querySelector(selector);
const modes = {
  daily: { label: '毎日', unit: '日', button: '今日やった', accent: 'blue', ink: 'success', size: 105 },
  weekly: { label: '毎週', unit: '週', button: '今週やった', accent: 'green', ink: 'green', size: 16 },
  monthly: { label: '毎月', unit: 'か月', button: '今月やった', accent: 'purple', ink: 'purple', size: 12 }
};
const avatars = ['blue', 'pink', 'green', 'yellow', 'purple', 'gray'];
let records = [];
let filter = 'all';
let busy = false;
let noticeTimer;

function notify(message) {
  clearTimeout(noticeTimer);
  select('#notice').textContent = message;
  noticeTimer = setTimeout(() => { select('#notice').textContent = ''; }, 4500);
}

async function api(path, data) {
  const options = data === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) };
  const response = await fetch(`/api/${path}`, options);
  if (!response.ok) throw new Error((await response.json()).error || '通信に失敗しました。');
  return response.json();
}

function cardFor(record) {
  const mode = modes[record.cadence];
  const card = select('#card').content.firstElementChild.cloneNode(true);
  const part = selector => card.querySelector(selector);
  card.classList.add(record.cadence);
  card.classList.toggle('complete', record.currentPeriodDone);
  card.style.setProperty('--accent', `var(--${mode.accent})`);
  card.style.setProperty('--ink', `var(--${mode.ink})`);
  card.style.setProperty('--size', mode.size);
  card.style.setProperty('--avatar', `var(--${avatars[record.author.codePointAt(0) % avatars.length]})`);
  part('.badge').textContent = mode.label;
  part('.serial').textContent = `LOG / ${String(records.length - records.indexOf(record)).padStart(3, '0')}`;
  part('h3').textContent = record.text;
  part('.avatar').textContent = Array.from(record.author)[0];
  part('.name').textContent = record.author;
  part('.streak').textContent = record.streak;
  part('.unit').textContent = `${mode.unit}連続`;
  part('.total b').textContent = record.total;
  part('.history-title small').textContent = `直近${record.history.length}${mode.unit}`;
  const plot = part('.plot');
  plot.setAttribute('role', 'img');
  plot.setAttribute('aria-label', `直近${record.history.length}${mode.unit}のうち${record.history.filter(period => period.done).length}回実施`);
  for (const period of record.history) {
    const cell = document.createElement('span');
    cell.className = `cell${period.done ? ' done' : ''}${period.isCurrent ? ' current' : ''}`;
    cell.title = `${period.key}：${period.done ? '済' : 'まだ'}${period.isCurrent ? '（今周期）' : ''}`;
    plot.append(cell);
  }
  part('.state').textContent = `今周期：${record.currentPeriodDone ? '済' : 'まだ'}`;
  const button = part('.checkin');
  button.disabled = record.currentPeriodDone;
  part('.checkin span').textContent = record.currentPeriodDone ? '済み' : mode.button;
  button.addEventListener('click', () => mutate(async () => {
    await api(`declarations/${record.id}/checkin`, {});
    await load();
    notify('チェックインしました。');
  }));
  return card;
}

function render() {
  const order = select('#sort').value;
  const visible = records.filter(record => filter === 'all' || record.cadence === filter);
  visible.sort((first, second) => order === 'new' ? second.createdAt.localeCompare(first.createdAt) : second[order] - first[order]);
  select('#count').textContent = `${visible.length}件の宣言`;
  for (const button of document.querySelectorAll('[data-filter]')) button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
  const board = select('#board');
  board.replaceChildren(...visible.map(cardFor));
  if (!visible.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'まだ宣言がありません。最初の「やります」を宣言してみましょう。';
    board.append(empty);
  }
}

async function load() {
  const data = await api('declarations');
  records = data.declarations;
  select('#today').dateTime = data.now;
  select('#today').textContent = data.now.replaceAll('-', '.');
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

select('#compose').addEventListener('submit', event => {
  event.preventDefault();
  const form = event.currentTarget;
  mutate(async () => {
    await api('declarations', Object.fromEntries(new FormData(form)));
    filter = 'all';
    select('#sort').value = 'new';
    await load();
    form.reset();
    notify('新しい宣言を公開しました。');
  });
});
for (const button of document.querySelectorAll('[data-filter]')) button.addEventListener('click', () => { filter = button.dataset.filter; render(); });
select('#sort').addEventListener('change', render);
for (const button of document.querySelectorAll('[data-days]')) button.addEventListener('click', () => mutate(async () => {
  const days = Number(button.dataset.days);
  await api('demo/advance', { days });
  await load();
  notify(`デモ時計を${days}日進めました。`);
}));
select('#reset').addEventListener('click', () => {
  if (!window.confirm('追加した宣言とチェックインを消去し、デモを初期状態に戻しますか？')) return;
  mutate(async () => {
    await api('demo/reset', {});
    filter = 'all'; select('#sort').value = 'streak';
    await load(); notify('デモを初期状態に戻しました。');
  });
});
mutate(async () => {
  try { await load(); }
  catch (error) { select('.empty').textContent = '宣言を読み込めませんでした。ページを再読み込みしてください。'; throw error; }
});
