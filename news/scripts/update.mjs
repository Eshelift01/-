// Daily update: picks today's fact + riddle, pulls news from RSS feeds,
// stores everything in data/days/YYYY-MM-DD.json and updates data/index.json.
// Runs in GitHub Actions (Node 20+), no dependencies.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const DAYS = path.join(DATA, 'days');

const PER_FEED = 4;      // items taken from each feed
const PER_CATEGORY = 10; // items kept per category
const MAX_AGE_H = 48;    // ignore items older than this (when a date exists)

export const CATEGORIES = [
  {
    id: 'current', name: 'אקטואליה',
    feeds: [
      { source: 'ynet', url: 'https://www.ynet.co.il/Integration/StoryRss2.xml' },
      { source: 'BBC World', url: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
      { source: 'Al Jazeera', url: 'https://www.aljazeera.com/xml/rss/all.xml' },
    ],
  },
  {
    id: 'security', name: 'ביטחון', maxAgeH: 96, // defense sites publish less often
    feeds: [
      { source: 'BBC Middle East', url: 'https://feeds.bbci.co.uk/news/world/middle_east/rss.xml' },
      { source: 'Defense News', url: 'https://www.defensenews.com/arc/outboundfeeds/rss/?outputType=xml' },
      { source: 'Breaking Defense', url: 'https://breakingdefense.com/feed/' },
      { source: 'Defense One', url: 'https://www.defenseone.com/rss/all/' },
      { source: 'War on the Rocks', url: 'https://warontherocks.com/feed/' },
      { source: 'The War Zone', url: 'https://www.twz.com/feed' },
    ],
  },
  {
    id: 'tech', name: 'טכנולוגיה',
    feeds: [
      { source: 'גיקטיים', url: 'https://www.geektime.co.il/feed/' },
      { source: 'Ars Technica', url: 'https://feeds.arstechnica.com/arstechnica/index' },
      { source: 'The Verge', url: 'https://www.theverge.com/rss/index.xml' },
      { source: 'TechCrunch', url: 'https://techcrunch.com/feed/' },
    ],
  },
  {
    id: 'economy', name: 'כלכלה',
    feeds: [
      { source: 'גלובס', url: 'https://www.globes.co.il/webservice/rss/rssfeeder.asmx/FeederNode?iID=2' },
      { source: 'BBC Business', url: 'https://feeds.bbci.co.uk/news/business/rss.xml' },
      { source: 'CNBC', url: 'https://www.cnbc.com/id/100003114/device/rss/rss.html' },
    ],
  },
  {
    id: 'science', name: 'מדע',
    feeds: [
      { source: 'BBC Science', url: 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml' },
      { source: 'ScienceDaily', url: 'https://www.sciencedaily.com/rss/top.xml' },
      { source: 'NASA', url: 'https://www.nasa.gov/news-release/feed/' },
    ],
  },
  { id: 'history', name: 'היסטוריה', feeds: [] }, // filled from Wikipedia "on this day"
];

// ---------- helpers ----------
const todayIL = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());

async function readJSON(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return fallback; }
}
async function writeJSON(file, data) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

async function fetchText(url, timeoutMs = 20000) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; daily-digest-bot/1.0)',
      Accept: 'application/rss+xml, application/atom+xml, application/xml, application/json, text/xml, */*',
    },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  // Respect declared encoding (some Israeli feeds use windows-1255).
  const head = new TextDecoder('latin1').decode(buf.slice(0, 300));
  const ct = res.headers.get('content-type') || '';
  const enc = (ct.match(/charset=([\w-]+)/i) || head.match(/encoding=["']([\w-]+)["']/i) || [])[1] || 'utf-8';
  try { return new TextDecoder(enc.toLowerCase()).decode(buf); }
  catch { return new TextDecoder('utf-8').decode(buf); }
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}
function clean(s = '') {
  s = s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  s = decodeEntities(s);           // first pass: escaped HTML -> HTML
  s = s.replace(/<[^>]+>/g, ' ');  // strip tags
  s = decodeEntities(s);
  return s.replace(/\s+/g, ' ').trim();
}
function truncate(s, n = 260) {
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), n - 20)) + '…';
}
function tag(block, names) {
  for (const name of names) {
    const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
    if (m && clean(m[1])) return m[1];
  }
  return '';
}

export function parseFeed(xml) {
  const items = [];
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  for (const b of blocks) {
    const title = clean(tag(b, ['title']));
    let link = clean(tag(b, ['link']));
    if (!link) {
      const alt = b.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/i)
        || b.match(/<link[^>]*href=["']([^"']+)["']/i);
      if (alt) link = decodeEntities(alt[1]);
    }
    if (!link) link = clean(tag(b, ['guid', 'id']));
    const dateStr = clean(tag(b, ['pubDate', 'published', 'updated', 'dc:date']));
    const date = dateStr ? new Date(dateStr) : null;
    const summary = truncate(clean(tag(b, ['description', 'summary', 'content:encoded', 'content'])));
    if (title && /^https?:\/\//.test(link)) {
      items.push({ title, link, summary, date: date && !isNaN(date) ? date.toISOString() : null });
    }
  }
  return items;
}

async function loadCategory(cat) {
  const now = Date.now();
  const perSource = await Promise.all(cat.feeds.map(async (f) => {
    try {
      const items = parseFeed(await fetchText(f.url))
        .filter((it) => !it.date || now - Date.parse(it.date) < (cat.maxAgeH || MAX_AGE_H) * 3600e3)
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
        .slice(0, PER_FEED)
        .map((it) => ({ ...it, source: f.source }));
      console.log(`  ✓ ${f.source}: ${items.length}`);
      return items;
    } catch (e) {
      console.warn(`  ✗ ${f.source}: ${e.message}`);
      return [];
    }
  }));
  // Round-robin across sources so every source gets representation.
  const out = [], seen = new Set();
  for (let i = 0; out.length < PER_CATEGORY && perSource.some((l) => l[i]); i++) {
    for (const list of perSource) {
      const it = list[i];
      if (!it || out.length >= PER_CATEGORY) continue;
      const key = it.title.toLowerCase();
      if (seen.has(key) || seen.has(it.link)) continue;
      seen.add(key); seen.add(it.link);
      out.push(it);
    }
  }
  return out;
}

async function loadHistory(date) {
  const [, mm, dd] = date.split('-');
  const tries = [
    { lang: 'he', url: `https://he.wikipedia.org/api/rest_v1/feed/onthisday/selected/${mm}/${dd}` },
    { lang: 'en', url: `https://en.wikipedia.org/api/rest_v1/feed/onthisday/selected/${mm}/${dd}` },
  ];
  for (const t of tries) {
    try {
      const data = JSON.parse(await fetchText(t.url));
      const events = (data.selected || data.events || []).filter((e) => e.text);
      if (!events.length) continue;
      // Spread across eras: sort by year and take evenly spaced events.
      events.sort((a, b) => a.year - b.year);
      const n = Math.min(8, events.length);
      const picked = Array.from({ length: n }, (_, i) => events[Math.floor((i * events.length) / n)]);
      console.log(`  ✓ Wikipedia (${t.lang}): ${picked.length}`);
      return picked.map((e) => {
        const page = (e.pages || [])[0];
        return {
          title: `${e.year < 0 ? `${-e.year} לפנה"ס` : e.year}: ${clean(e.text)}`,
          link: page?.content_urls?.desktop?.page || `https://${t.lang}.wikipedia.org/`,
          summary: truncate(clean(page?.extract || '')),
          source: 'ויקיפדיה · היום בהיסטוריה',
          date: null,
          year: e.year,
        };
      });
    } catch (e) {
      console.warn(`  ✗ Wikipedia (${t.lang}): ${e.message}`);
    }
  }
  return [];
}

// Pick the first pool item never used; if all were used, the least recently used.
function pick(pool, history, key) {
  const lastUsed = new Map();
  for (const d of history) if (d[key] && !lastUsed.has(d[key])) lastUsed.set(d[key], d.date); // history is newest-first
  const unused = pool.find((p) => !lastUsed.has(p.id));
  if (unused) return unused;
  return [...pool].sort((a, b) => lastUsed.get(a.id).localeCompare(lastUsed.get(b.id)))[0];
}

// ---------- main ----------
async function main() {
  const date = process.env.DIGEST_DATE || todayIL();
  console.log(`Updating digest for ${date}`);

  const facts = await readJSON(path.join(DATA, 'facts.json'), []);
  const riddles = await readJSON(path.join(DATA, 'riddles.json'), []);
  const index = await readJSON(path.join(DATA, 'index.json'), { days: [] });
  const dayFile = path.join(DAYS, `${date}.json`);
  const existing = await readJSON(dayFile, null);
  const others = index.days.filter((d) => d.date !== date);

  // Keep fact/riddle stable for a day if it already exists (re-runs only refresh news).
  const fact = existing?.fact || pick(facts, others, 'factId');
  const riddle = existing?.riddle || pick(riddles, others, 'riddleId');

  const news = {};
  for (const cat of CATEGORIES) {
    console.log(`[${cat.name}]`);
    const fresh = cat.id === 'history' ? await loadHistory(date) : await loadCategory(cat);
    // Never wipe a category because feeds failed on a re-run.
    news[cat.id] = fresh.length ? fresh : existing?.news?.[cat.id] || [];
  }

  const day = {
    date,
    updatedAt: new Date().toISOString(),
    fact,
    riddle,
    categories: CATEGORIES.map(({ id, name }) => ({ id, name })),
    news,
  };
  await writeJSON(dayFile, day);

  const entry = {
    date,
    factId: fact.id,
    factTitle: fact.title,
    riddleId: riddle.id,
    riddleQuestion: riddle.question,
    headlines: Object.entries(news).flatMap(([cat, items]) =>
      items.map((it) => ({ c: cat, t: it.title, l: it.link, s: it.source }))),
  };
  index.days = [entry, ...others].sort((a, b) => b.date.localeCompare(a.date));
  index.updatedAt = day.updatedAt;
  await writeJSON(path.join(DATA, 'index.json'), index);

  const total = Object.values(news).reduce((n, l) => n + l.length, 0);
  console.log(`Done: fact ${fact.id}, riddle ${riddle.id}, ${total} news items.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
