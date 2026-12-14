// ---------- data ----------
const cache = new Map();
async function getJSON(url) {
  if (!cache.has(url)) {
    cache.set(url, fetch(url, { cache: 'no-cache' }).then((r) => {
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      return r.json();
    }).catch((e) => { cache.delete(url); throw e; }));
  }
  return cache.get(url);
}
const getIndex = () => getJSON('data/index.json');
const getDay = (d) => getJSON(`data/days/${d}.json`);
const getFacts = () => getJSON('data/facts.json');
const getRiddles = () => getJSON('data/riddles.json');

// ---------- utils ----------
const $ = (sel, el = document) => el.querySelector(sel);
const app = $('#app');
const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const parseDate = (d) => new Date(`${d}T12:00:00`);
const fmtLong = (d) => parseDate(d).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fmtShort = (d) => parseDate(d).toLocaleDateString('he-IL', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtMonth = (d) => parseDate(d).toLocaleDateString('he-IL', { month: 'long', year: 'numeric' });
const fmtHeb = (d) => d.toLocaleDateString('he-IL-u-ca-hebrew', { day: 'numeric', month: 'long', year: 'numeric' });
function fmtTime(iso) {
  if (!iso) return '';
  const t = new Date(iso);
  return t.toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });
}
function highlight(text, q) {
  const safe = esc(text);
  if (!q) return safe;
  const re = new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/&/g, '&amp;')})`, 'gi');
  return safe.replace(re, '<mark>$1</mark>');
}
const solvedKey = (id) => `riddle-revealed:${id}`;

// ---------- theme ----------
const savedTheme = localStorage.getItem('theme')
  || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
document.documentElement.dataset.theme = savedTheme;
$('#theme-toggle').addEventListener('click', () => {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  localStorage.setItem('theme', t);
});
const now = new Date();
$('#greg-date').textContent = now.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
$('#heb-date').textContent = fmtHeb(now);

// ---------- components ----------
function factCard(fact, label = 'העובדה היומית') {
  return `
    <article class="card fact-card">
      <span class="kicker">${label}</span>
      <h3>${esc(fact.title)}</h3>
      <p>${esc(fact.text)}</p>
      <div class="meta">
        ${fact.category ? `<span class="chip">${esc(fact.category)}</span>` : ''}
        ${fact.place ? `<span class="chip outline">📍 ${esc(fact.place)}</span>` : ''}
      </div>
    </article>`;
}

function riddleCard(r, label = 'החידה היומית') {
  return `
    <article class="card riddle-card" data-riddle="${esc(r.id)}">
      <span class="kicker">${label}</span>
      <p class="q">${esc(r.question)}</p>
      <div class="actions">
        <button class="btn primary reveal">הצג פתרון</button>
        <span class="chip outline">${esc(r.level || '')}${r.type ? ` · ${esc(r.type)}` : ''}</span>
      </div>
      <div class="answer" hidden><strong>פתרון: </strong>${esc(r.answer)}</div>
    </article>`;
}

function bindRiddles(root) {
  root.querySelectorAll('[data-riddle]').forEach((card) => {
    const btn = card.querySelector('.reveal');
    const ans = card.querySelector('.answer');
    const id = card.dataset.riddle;
    const set = (open) => {
      ans.hidden = !open;
      btn.textContent = open ? 'הסתר פתרון' : 'הצג פתרון';
    };
    btn.addEventListener('click', () => {
      const open = ans.hidden;
      set(open);
      if (open) localStorage.setItem(solvedKey(id), '1');
    });
  });
}

function newsItem(it) {
  return `
    <article class="news-item">
      <div class="src"><span>${esc(it.source || '')}</span>${it.date ? `<time>${fmtTime(it.date)}</time>` : ''}</div>
      <h4 dir="auto"><a href="${esc(it.link)}" target="_blank" rel="noopener noreferrer">${esc(it.title)}</a></h4>
      ${it.summary ? `<p dir="auto">${esc(it.summary)}</p>` : ''}
    </article>`;
}

// ---------- views ----------
async function viewDay(date) {
  const index = await getIndex();
  const dates = index.days.map((d) => d.date);
  if (!dates.length) {
    app.innerHTML = `<p class="empty">עדיין אין תוכן. הוא ייווצר בהרצה הראשונה של העדכון היומי.</p>`;
    return;
  }
  if (!date) date = dates[0];
  const i = dates.indexOf(date);
  if (i === -1) {
    app.innerHTML = `<p class="empty">אין גיליון לתאריך ${esc(date)}. <a href="#/archive">לארכיון</a></p>`;
    return;
  }
  const day = await getDay(date);
  const isLatest = i === 0;
  const newer = dates[i - 1], older = dates[i + 1];
  const cats = (day.categories || []).filter((c) => (day.news[c.id] || []).length);
  const activeCat = sessionStorage.getItem('cat') && cats.some((c) => c.id === sessionStorage.getItem('cat'))
    ? sessionStorage.getItem('cat') : 'all';

  app.innerHTML = `
    <div class="day-head">
      <h2>${isLatest ? 'הגיליון של היום · ' : 'גיליון ארכיון · '}${fmtLong(date)}</h2>
      <div class="day-nav">
        <a class="btn" ${older ? `href="#/day/${older}"` : 'disabled'}>→ יום קודם</a>
        <a class="btn" ${newer ? `href="#/day/${newer}"` : 'disabled'}>יום הבא ←</a>
      </div>
    </div>

    <div class="top-grid">
      ${factCard(day.fact)}
      ${riddleCard(day.riddle)}
    </div>

    <section>
      <h2 class="section-title">חדשות מהעולם</h2>
      <div class="tabs" role="tablist">
        <button class="tab" data-cat="all">הכול <span class="count">${cats.reduce((n, c) => n + day.news[c.id].length, 0)}</span></button>
        ${cats.map((c) => `<button class="tab" data-cat="${c.id}">${esc(c.name)} <span class="count">${day.news[c.id].length}</span></button>`).join('')}
      </div>
      <div class="news-grid" id="news"></div>
    </section>`;

  bindRiddles(app);
  const renderNews = (cat) => {
    sessionStorage.setItem('cat', cat);
    app.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.cat === cat));
    const list = cat === 'all'
      ? cats.flatMap((c) => day.news[c.id].slice(0, 4).map((it) => ({ ...it, source: `${c.name} · ${it.source}` })))
      : day.news[cat];
    $('#news').innerHTML = list.length ? list.map(newsItem).join('') : '<p class="empty">אין כתבות בקטגוריה הזו.</p>';
  };
  app.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => renderNews(t.dataset.cat)));
  renderNews(activeCat);
  $('#updated').textContent = day.updatedAt ? `עודכן: ${fmtTime(day.updatedAt)}` : '';
}

let keepSearchFocus = false;
async function viewArchive(params) {
  const index = await getIndex();
  const mode = params.get('view') || 'days';
  const q = (params.get('q') || '').trim();
  const ql = q.toLowerCase();
  const views = [['days', 'לפי ימים'], ['facts', 'כל העובדות'], ['riddles', 'כל החידות'], ['news', 'כל הכתבות']];
  const firstDate = index.days.at(-1)?.date, lastDate = index.days[0]?.date;

  app.innerHTML = `
    <div class="day-head"><h2>ארכיון</h2></div>
    <div class="archive-tools">
      <input type="search" id="q" placeholder="חיפוש בעובדות, בחידות ובכותרות…" value="${esc(q)}">
      <input type="date" id="jump" min="${firstDate || ''}" max="${lastDate || ''}" title="קפיצה לתאריך">
    </div>
    <div class="tabs">${views.map(([id, name]) => `<button class="tab ${id === mode ? 'active' : ''}" data-view="${id}">${name}</button>`).join('')}</div>
    <div id="results"><p class="loading">טוען…</p></div>`;

  const go = (next) => {
    const p = new URLSearchParams({ view: next.view ?? mode, q: next.q ?? q });
    if (!p.get('q')) p.delete('q');
    location.hash = `#/archive?${p}`;
  };
  app.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => go({ view: b.dataset.view })));
  let timer;
  $('#q').addEventListener('input', (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => { keepSearchFocus = true; go({ q: e.target.value.trim() }); }, 350);
  });
  if (keepSearchFocus) {
    const el = $('#q');
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
    keepSearchFocus = false;
  }
  $('#jump').addEventListener('change', (e) => {
    const d = e.target.value;
    if (index.days.some((x) => x.date === d)) location.hash = `#/day/${d}`;
    else alert('אין גיליון לתאריך הזה');
  });

  const res = $('#results');
  if (!index.days.length) { res.innerHTML = '<p class="empty">הארכיון ריק בינתיים.</p>'; return; }

  if (mode === 'days') {
    const days = index.days.filter((d) => !ql
      || d.factTitle.toLowerCase().includes(ql)
      || (d.riddleQuestion || '').toLowerCase().includes(ql)
      || d.headlines.some((h) => h.t.toLowerCase().includes(ql)));
    const months = new Map();
    for (const d of days) {
      const m = d.date.slice(0, 7);
      if (!months.has(m)) months.set(m, []);
      months.get(m).push(d);
    }
    res.innerHTML = `<p class="stats">${days.length} גיליונות${q ? ` תואמים ל"${esc(q)}"` : ''}</p>` + ([...months].map(([, list]) => `
      <section class="month">
        <h3>${fmtMonth(list[0].date)}</h3>
        <div class="day-list">${list.map((d) => {
          const hits = ql ? d.headlines.filter((h) => h.t.toLowerCase().includes(ql)).length : 0;
          return `<a class="day-link" href="#/day/${d.date}">
            <div class="d">${fmtShort(d.date)}</div>
            <div class="t">${highlight(d.factTitle, q)}</div>
            <div class="n">${d.headlines.length} כתבות${hits ? ` · ${hits} תואמות לחיפוש` : ''}</div>
          </a>`;
        }).join('')}</div>
      </section>`).join('') || '<p class="empty">לא נמצאו תוצאות.</p>');
  }

  if (mode === 'facts') {
    const facts = new Map((await getFacts()).map((f) => [f.id, f]));
    const list = index.days.map((d) => ({ date: d.date, f: facts.get(d.factId) })).filter(({ f }) => f
      && (!ql || `${f.title} ${f.text} ${f.category} ${f.place}`.toLowerCase().includes(ql)));
    res.innerHTML = `<p class="stats">${list.length} עובדות</p><div class="list">${list.map(({ date, f }) => `
      <article class="card">
        <a class="date-link" href="#/day/${date}">${fmtLong(date)}</a>
        <h4>${highlight(f.title, q)}</h4>
        <p>${highlight(f.text, q)}</p>
        <div class="meta"><span class="chip">${esc(f.category)}</span><span class="chip outline">📍 ${esc(f.place)}</span></div>
      </article>`).join('')}</div>` + (list.length ? '' : '<p class="empty">לא נמצאו תוצאות.</p>');
  }

  if (mode === 'riddles') {
    const riddles = new Map((await getRiddles()).map((r) => [r.id, r]));
    const list = index.days.map((d) => ({ date: d.date, r: riddles.get(d.riddleId) })).filter(({ r }) => r
      && (!ql || `${r.question} ${r.answer} ${r.type}`.toLowerCase().includes(ql)));
    res.innerHTML = `<p class="stats">${list.length} חידות</p><div class="list">${list.map(({ date, r }) =>
      riddleCard(r, `<a class="date-link" href="#/day/${date}">${fmtLong(date)}</a>`)).join('')}</div>`
      + (list.length ? '' : '<p class="empty">לא נמצאו תוצאות.</p>');
    bindRiddles(res);
  }

  if (mode === 'news') {
    const all = index.days.flatMap((d) => d.headlines.map((h) => ({ ...h, date: d.date })))
      .filter((h) => !ql || h.t.toLowerCase().includes(ql) || (h.s || '').toLowerCase().includes(ql));
    const shown = all.slice(0, 300);
    res.innerHTML = `<p class="stats">${all.length} כתבות${all.length > shown.length ? ` (מוצגות ${shown.length} הראשונות, אפשר לצמצם בחיפוש)` : ''}</p>
      <div class="list">${shown.map((h) => `
        <article class="card">
          <a class="date-link" href="#/day/${h.date}">${fmtShort(h.date)} · ${esc(h.s || '')}</a>
          <h4 dir="auto"><a href="${esc(h.l)}" target="_blank" rel="noopener noreferrer">${highlight(h.t, q)}</a></h4>
        </article>`).join('')}</div>`;
  }
}

// ---------- router ----------
async function route() {
  const hash = location.hash.replace(/^#\/?/, '');
  const [pathPart, query = ''] = hash.split('?');
  const parts = pathPart.split('/').filter(Boolean);
  document.querySelectorAll('.mainnav a').forEach((a) =>
    a.classList.toggle('active', a.dataset.route === (parts[0] === 'archive' ? 'archive' : 'today') && !(parts[0] === 'day')));
  try {
    if (parts[0] === 'archive') await viewArchive(new URLSearchParams(query));
    else if (parts[0] === 'day' && /^\d{4}-\d{2}-\d{2}$/.test(parts[1] || '')) await viewDay(parts[1]);
    else await viewDay(null);
  } catch (e) {
    console.error(e);
    app.innerHTML = `<p class="empty">שגיאה בטעינת התוכן (${esc(e.message)}).</p>`;
  }
  if (!query) window.scrollTo(0, 0);
}
addEventListener('hashchange', route);
route();
