import { parseFeed, combine, select, toMarkdown, toJson, decodeBytes, day, MAX_CHARS, MAX_ITEMS } from './core.js';
const $ = (id) => document.getElementById(id);
const el = (t, text, cls) => { const e = document.createElement(t); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const PAGE = 50;
const SAMPLES = [`<rss version="2.0"><channel><title>Sample: Harbour notes</title><link>https://example.com/</link>
<item><title>The ferry has a new bell</title><link>https://example.com/bell</link><pubDate>Mon, 02 Jun 2025 08:00:00 GMT</pubDate><description>&lt;p&gt;It is louder than the old one. The gulls have &lt;b&gt;opinions&lt;/b&gt;.&lt;/p&gt;</description></item>
<item><title>Low tide walk on Sunday</title><link>https://example.com/walk</link><pubDate>Fri, 30 May 2025 17:30:00 GMT</pubDate><description>Meet by the steps. Bring boots.</description></item></channel></rss>`,
`<feed xmlns="http://www.w3.org/2005/Atom"><title>Sample: Town crier</title>
<entry><title>New ferry bell</title><link href="https://example.com/bell?utm_source=crier"/><updated>2025-06-03T09:00:00Z</updated><summary>The same link as the other feed, so it appears once.</summary></entry>
<entry><title>Library opens an hour earlier</title><link href="https://example.com/library"/><updated>2025-06-04T07:00:00Z</updated><summary>From this week the doors open at eight.</summary></entry></feed>`];
let feeds = [], posts = [], merged = 0, hits = [], limit = PAGE;

const say = (text, bad) => { $('msg').textContent = text; $('msg').className = bad ? 'bad' : ''; };
function add(text) {
  const f = parseFeed(text);
  feeds.push(f);
  return `Added ${f.title} (${f.format}, ${plural(f.items.length, 'post')}).` + (f.total > MAX_ITEMS ? ` Only the first ${MAX_ITEMS} posts were kept.` : '');
}
function rebuild() {
  ({ items: posts, merged } = combine(feeds));
  $('nofeeds').hidden = feeds.length > 0;
  $('feeds').replaceChildren(...feeds.map((f) => {
    const li = el('li'), d = el('div'), b = el('button', 'Remove'); b.type = 'button'; b.setAttribute('aria-label', `Remove ${f.title}`);
    b.onclick = () => { feeds = feeds.filter((x) => x !== f); say(`Removed ${f.title}.`); rebuild(); $('src').focus(); };
    d.append(el('strong', f.title), el('span', `${f.format}, ${plural(f.items.length, 'post')}`)); li.append(d, b); return li;
  }));
  list();
}
function post(i) {
  const li = el('li'), h = el('h3'), when = day(i.date);
  if (i.link) { const a = el('a', i.title); a.href = i.link; a.rel = 'noopener noreferrer nofollow'; a.target = '_blank'; h.append(a); } else h.textContent = i.title;
  const meta = el('p', null, 'meta');
  if (when) { const t = el('time', new Date(i.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })); t.dateTime = when; meta.append(t); } else meta.append(el('span', 'No date'));
  const body = el('div'); body.append(h, el('p', [i.feeds.join(' and '), i.author].filter(Boolean).join(', by '), 'from'));
  if (i.text) {
    const p = el('p', i.text.length > 400 ? i.text.slice(0, 400) + '…' : i.text, 'text'); body.append(p);
    if (i.text.length > 400) { const b = el('button', 'Read all'); b.type = 'button'; b.setAttribute('aria-expanded', 'false'); b.onclick = () => { const open = b.getAttribute('aria-expanded') === 'true'; p.textContent = open ? i.text.slice(0, 400) + '…' : i.text; b.textContent = open ? 'Read all' : 'Show less'; b.setAttribute('aria-expanded', !open); }; body.append(b); }
  }
  li.append(meta, body); return li;
}
function list() {
  hits = select(posts, $('q').value, $('sort').value);
  $('posts').replaceChildren(...hits.slice(0, limit).map(post));
  $('more').hidden = hits.length <= limit; $('md').disabled = $('js').disabled = !hits.length;
  $('count').textContent = !feeds.length ? 'Your posts will appear here.' : !hits.length ? 'No posts match that search.' : (hits.length === posts.length ? plural(posts.length, 'post') : `${hits.length} of ${plural(posts.length, 'post')}`) + (merged ? `. ${plural(merged, 'repeat')} merged by link.` : '');
}
function save(name, type, text) {
  const a = el('a'), url = URL.createObjectURL(new Blob([text], { type })); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
}
$('add').onclick = () => { try { say(add($('src').value)); $('src').value = ''; rebuild(); } catch (e) { say(e.message, true); } };
$('sample').onclick = () => { for (const s of SAMPLES) if (!feeds.some((f) => f.title === parseFeed(s).title)) add(s); say('Added two made-up feeds. One story is in both.'); rebuild(); };
$('file').onchange = async () => {
  const notes = []; let bad = false;
  for (const f of $('file').files) {
    try { if (f.size > MAX_CHARS * 2) throw new Error('This file is too large.'); notes.push(add(decodeBytes(new Uint8Array(await f.arrayBuffer())))); }
    catch (e) { bad = true; notes.push(`${f.name}: ${e.message}`); }
  }
  $('file').value = ''; say(notes.join(' '), bad); rebuild();
};
let timer; $('q').oninput = () => { clearTimeout(timer); timer = setTimeout(() => { limit = PAGE; list(); }, 120); };
$('sort').onchange = list; $('more').onclick = () => { limit += PAGE; list(); };
$('md').onclick = () => save('reading-list.md', 'text/markdown', toMarkdown(hits));
$('js').onclick = () => save('combined-feed.json', 'application/json', toJson(hits));
list();
