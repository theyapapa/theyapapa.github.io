export const MAX_CHARS = 5_000_000;
export const MAX_ITEMS = 5000;
const MAX_DEPTH = 200, MAX_TEXT = 20_000;

/* ---------- text ---------- */
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®', trade: '™', hellip: '…', mdash: '\u2014', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', bull: '•', middot: '·', laquo: '«', raquo: '»', eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç', uuml: 'ü', ouml: 'ö', auml: 'ä', szlig: 'ß', ntilde: 'ñ', deg: '°', euro: '€', pound: '£', times: '×' };
/** Only built-in names and character numbers are decoded. Entities a file defines for itself are never expanded. */
export function decode(s) {
  return s.replace(/&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([a-zA-Z]{2,8}));/g, (all, dec, hex, name) => {
    if (name) return Object.hasOwn(NAMED, name) ? NAMED[name] : all;
    const n = dec ? Number(dec) : parseInt(hex, 16);
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '\uFFFD';
  });
}
const tidy = (s) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').replace(/[ \t\r\f\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
const oneLine = (s) => tidy(s).replace(/\s+/g, ' ').slice(0, 500);

function dropBlocks(s, tag) {
  const low = s.toLowerCase(); let out = '', at = 0;
  for (;;) {
    const a = low.indexOf('<' + tag, at); if (a < 0) return out + s.slice(at);
    out += s.slice(at, a);
    const b = low.indexOf('</' + tag, a); if (b < 0) return out;
    const c = low.indexOf('>', b); if (c < 0) return out;
    at = c + 1;
  }
}
/** Turn HTML into plain text. The result is only ever shown as text, never as HTML. */
export function plain(html) {
  let s = String(html).slice(0, MAX_TEXT * 5);
  for (const t of ['script', 'style']) s = dropBlocks(s, t);
  s = s.replace(/<!--[^]*?(?:-->|$)/g, '').replace(/\s*\n\s*/g, ' ').replace(/<(?:br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/blockquote)\b[^<>]*>/gi, '\n').replace(/<[a-z/!][^<>]*>/gi, '');
  return tidy(decode(s)).slice(0, MAX_TEXT);
}

/* ---------- XML ---------- */
/** A small XML reader: no external files, no custom entities, no document type rules. */
export function parseXml(text) {
  const root = { name: '', attrs: {}, kids: [] }, stack = [root];
  const fail = (m, at) => { throw new Error(`${m} near line ${text.slice(0, at).split('\n').length}.`); };
  const find = (s, from) => { const i = text.indexOf(s, from); if (i < 0) fail('The feed is cut off', from); return i; };
  let at = 0;
  while (at < text.length) {
    let lt = text.indexOf('<', at); if (lt < 0) lt = text.length;
    if (lt > at) { const t = text.slice(at, lt); if (stack.length > 1) stack.at(-1).kids.push(decode(t)); else if (t.trim()) fail('There is text outside the feed', at); }
    if (lt === text.length) break;
    if (text.startsWith('<!--', lt)) at = find('-->', lt + 4) + 3;
    else if (text.startsWith('<![CDATA[', lt)) { const e = find(']]>', lt); stack.at(-1).kids.push(text.slice(lt + 9, e)); at = e + 3; }
    else if (text.startsWith('<?', lt)) at = find('?>', lt) + 2;
    else if (text.startsWith('<!', lt)) {
      let i = lt + 2, q = '', sq = 0;
      for (; i < text.length; i++) { const c = text[i]; if (q) { if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if (c === '[') sq++; else if (c === ']') sq--; else if (c === '>' && sq <= 0) break; }
      if (i >= text.length) fail('The feed is cut off', lt);
      at = i + 1;
    } else if (text[lt + 1] === '/') {
      const e = find('>', lt), name = text.slice(lt + 2, e).trim(), open = stack.at(-1);
      if (stack.length === 1 || open.name !== name) fail(`</${name.slice(0, 40)}> does not match <${open.name.slice(0, 40)}>`, lt);
      stack.pop(); at = e + 1;
    } else {
      let i = lt + 1, q = '';
      for (; i < text.length; i++) { const c = text[i]; if (q) { if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if (c === '>') break; }
      if (i >= text.length) fail('A tag is not closed', lt);
      const closed = text[i - 1] === '/', body = text.slice(lt + 1, closed ? i - 1 : i), name = body.match(/^[^\s/>=<"']+/)?.[0];
      if (!name) fail('A stray < was found', lt);
      const attrs = Object.create(null);
      for (const m of body.slice(name.length).matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[m[1]] = decode(m[2] ?? m[3]);
      const node = { name, attrs, kids: [] };
      stack.at(-1).kids.push(node);
      if (!closed) { stack.push(node); if (stack.length > MAX_DEPTH) fail('The feed is nested too deeply', lt); }
      at = i + 1;
    }
  }
  if (stack.length > 1) throw new Error(`The feed is cut off: <${stack.at(-1).name.slice(0, 40)}> is never closed.`);
  const top = root.kids.filter((k) => typeof k === 'object');
  if (top.length !== 1) throw new Error('No feed was found in this text.');
  return top[0];
}
const kids = (n, name) => n ? n.kids.filter((k) => k.name === name) : [];
const kid = (n, name) => kids(n, name)[0];
const textOf = (n) => { if (!n) return ''; let s = ''; for (const k of n.kids) s += typeof k === 'string' ? k : textOf(k); return s; };
const firstText = (n, ...names) => { for (const x of names) { const t = textOf(kid(n, x)).trim(); if (t) return t; } return ''; };

/* ---------- links and dates ---------- */
/** Return an http(s) address or null. Everything else, such as javascript:, is dropped. */
export function safeLink(s, base) {
  if (typeof s !== 'string' || !s.trim() || s.length > 4000) return null;
  try { const u = base ? new URL(s.trim(), base) : new URL(s.trim()); return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null; } catch { return null; }
}
const MONTHS = 'janfebmaraprmayjunjulaugsepoctnovdec', ZONES = { UT: 0, GMT: 0, UTC: 0, Z: 0, EST: -300, EDT: -240, CST: -360, CDT: -300, MST: -420, MDT: -360, PST: -480, PDT: -420 };
/** Milliseconds, or null. A date with no time zone is read as UTC. */
export function readDate(s) {
  s = String(s ?? '').trim(); if (!s || s.length > 80) return null;
  let m = s.match(/^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d)(?:\.\d+)?)?\s*(Z|[+-]\d\d:?\d\d)?)?$/i), mon;
  let y, d, h, mi, sec, z;
  if (m) { [, y, mon, d, h, mi, sec, z] = m; mon = mon - 1; }
  else {
    m = s.match(/^(?:[a-z]+,?\s+)?(\d{1,2})[\s-]([a-z]{3})[a-z]*[\s-](\d{4}|\d\d)(?:\s+(\d{1,2}):(\d\d)(?::(\d\d))?\s*([a-z]+|[+-]\d\d:?\d\d)?)?$/i);
    if (!m) return null;
    [, d, mon, y, h, mi, sec, z] = m;
    const i = MONTHS.indexOf(mon.toLowerCase()); if (i < 0 || i % 3) return null; mon = i / 3;
    if (y.length === 2) y = Number(y) < 70 ? 2000 + Number(y) : 1900 + Number(y);
  }
  if (mon > 11 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  let off = 0;
  if (z && /^[+-]/.test(z)) { const n = z.replace(':', ''); off = (Number(n.slice(1, 3)) * 60 + Number(n.slice(3))) * (n[0] === '-' ? -1 : 1); }
  else if (z) { off = ZONES[z.toUpperCase()]; if (off === undefined) return null; }
  const t = Date.UTC(y, mon, d, h ?? 0, mi ?? 0, sec ?? 0) - off * 60000;
  return Number.isFinite(t) ? t : null;
}

/* ---------- feeds ---------- */
const item = (o) => ({ title: oneLine(o.title || '') || 'Untitled', link: o.link ?? null, id: oneLine(o.id || ''), date: o.date ?? null, author: oneLine(o.author || ''), text: o.text || '' });

function rss(root) {
  const ch = kid(root, 'channel'); if (!ch) throw new Error('This RSS feed has no channel.');
  const home = safeLink(firstText(ch, 'link'));
  const nodes = [...kids(ch, 'item'), ...kids(root, 'item')]; // RSS 1.0 keeps items beside the channel
  return { format: 'RSS', title: oneLine(plain(firstText(ch, 'title'))), home, total: nodes.length, items: nodes.slice(0, MAX_ITEMS).map((n) => {
    const guid = kid(n, 'guid'), id = textOf(guid).trim();
    const link = safeLink(firstText(n, 'link'), home) ?? (guid && guid.attrs.isPermaLink !== 'false' ? safeLink(id) : null);
    return item({ title: plain(firstText(n, 'title')), link, id, date: readDate(firstText(n, 'pubDate', 'dc:date')), author: plain(firstText(n, 'dc:creator', 'author')), text: plain(firstText(n, 'description', 'content:encoded')) });
  }) };
}
function atom(root) {
  const p = root.name.includes(':') ? root.name.split(':')[0] + ':' : '';
  const read = (n) => { if (!n) return ''; const t = n.attrs.type; return t === 'html' || t === 'text/html' ? plain(textOf(n)) : tidy(textOf(n)).slice(0, MAX_TEXT); };
  const href = (n, base) => { const l = kids(n, p + 'link'), x = l.find((k) => !k.attrs.rel || k.attrs.rel === 'alternate'); return x ? safeLink(x.attrs.href, base) : null; };
  const base0 = safeLink(root.attrs['xml:base']), home = href(root, base0);
  const who = (n) => firstText(kid(n, p + 'author'), p + 'name');
  const nodes = kids(root, p + 'entry');
  return { format: 'Atom', title: oneLine(read(kid(root, p + 'title'))), home, total: nodes.length, items: nodes.slice(0, MAX_ITEMS).map((n) => item({
    title: read(kid(n, p + 'title')), link: href(n, safeLink(n.attrs['xml:base'], base0) ?? base0 ?? home), id: firstText(n, p + 'id'),
    date: readDate(firstText(n, p + 'published', p + 'updated')), author: who(n) || who(root), text: read(kid(n, p + 'summary')) || read(kid(n, p + 'content')),
  })) };
}
const str = (v) => typeof v === 'string' || typeof v === 'number' ? String(v) : '';
function json(text) {
  let d; try { d = JSON.parse(text); } catch { throw new Error('This looks like JSON but it is not valid. It may be cut off.'); }
  if (!d || !Array.isArray(d.items)) throw new Error('This JSON is not a JSON Feed, because it has no list of items.');
  const home = safeLink(d.home_page_url);
  const name = (x) => str(x?.authors?.[0]?.name) || str(x?.author?.name);
  const nodes = d.items.filter((x) => x && typeof x === 'object');
  return { format: 'JSON Feed', title: oneLine(str(d.title)), home, total: nodes.length, items: nodes.slice(0, MAX_ITEMS).map((x) => item({
    title: str(x.title), link: safeLink(x.url, home) ?? safeLink(x.external_url, home), id: str(x.id), date: readDate(x.date_published ?? x.date_modified), author: name(x) || name(d),
    text: str(x.summary) || str(x.content_text) ? tidy(str(x.summary) || str(x.content_text)).slice(0, MAX_TEXT) : plain(str(x.content_html)),
  })) };
}
export function parseFeed(input) {
  const text = String(input).replace(/^\uFEFF/, '').trim();
  if (!text) throw new Error('Paste the text of a feed first.');
  if (text.length > MAX_CHARS) throw new Error('That is over 5 million characters, which is too large for this page.');
  if (/^https?:\/\/\S+$/.test(text)) throw new Error('That is a link. Open it in a new tab, then copy the text you see, or save the file and open it here.');
  let feed;
  if (/^[[{]/.test(text)) feed = json(text);
  else if (!text.startsWith('<')) throw new Error('This does not look like RSS, Atom or JSON Feed text.');
  else if (/^<(!doctype\s+)?html/i.test(text)) throw new Error('This is a normal web page, not a feed. Look for a link called RSS or Feed on that site.');
  else {
    const root = parseXml(text), local = root.name.split(':').pop().toLowerCase();
    if (local === 'rss' || local === 'rdf') feed = rss(root);
    else if (local === 'feed') feed = atom(root);
    else throw new Error(`This is XML, but not a feed. It starts with <${root.name.slice(0, 40)}>.`);
  }
  feed.title ||= 'Untitled feed';
  return feed;
}
/** Decode a file using its byte order mark or the encoding named in its first line. */
export function decodeBytes(bytes) {
  const [a, b] = bytes;
  let enc = a === 0xff && b === 0xfe ? 'utf-16le' : a === 0xfe && b === 0xff ? 'utf-16be' : null;
  enc ??= new TextDecoder('latin1').decode(bytes.slice(0, 200)).match(/^\W*<\?xml[^>]*encoding=["']([\w-]+)["']/i)?.[1] ?? 'utf-8';
  try { return new TextDecoder(enc).decode(bytes); } catch { return new TextDecoder().decode(bytes); }
}

/* ---------- combine, search, export ---------- */
export function linkKey(link) {
  const u = new URL(link);
  for (const k of [...u.searchParams.keys()]) if (/^utm_/i.test(k)) u.searchParams.delete(k);
  return u.host + u.pathname.replace(/\/+$/, '') + u.search + u.hash;
}
/** Merge feeds. Posts with the same link become one, which remembers every feed it came from. */
export function combine(feeds) {
  const seen = new Map(), out = []; let merged = 0;
  feeds.forEach((f) => f.items.forEach((it) => {
    const key = it.link ? 'l' + linkKey(it.link) : it.id ? 'i' + it.id : null, old = key && seen.get(key);
    if (old) { merged++; if (!old.feeds.includes(f.title)) old.feeds.push(f.title); old.date ??= it.date; old.text ||= it.text; old.author ||= it.author; return; }
    const copy = { ...it, feeds: [f.title] }; out.push(copy); if (key) seen.set(key, copy);
  }));
  return { items: out, merged };
}
export function select(items, query = '', sort = 'new') {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = items.filter((i) => { const h = `${i.title} ${i.author} ${i.text} ${i.feeds.join(' ')}`.toLowerCase(); return words.every((w) => h.includes(w)); });
  if (sort === 'title') return hits.sort((a, b) => a.title.localeCompare(b.title));
  const dir = sort === 'old' ? 1 : -1; // undated posts go last either way
  return hits.sort((a, b) => a.date === null || b.date === null ? (a.date === null) - (b.date === null) : dir * (a.date - b.date));
}
const md = (s) => s.replace(/\s+/g, ' ').replace(/[\\`*_[\]<>#|~]/g, '\\$&');
export const day = (t) => { const d = new Date(t); return t === null || isNaN(d) ? '' : d.toISOString().slice(0, 10); };
export function toMarkdown(items) {
  return '# Reading list\n\n' + items.map((i) => {
    const title = i.link ? `[${md(i.title)}](<${i.link.replace(/[<>]/g, encodeURIComponent)}>)` : md(i.title);
    const t = i.text.length > 280 ? i.text.slice(0, 280) + '…' : i.text;
    return `- ${title} (${[md(i.feeds.join(', ')), day(i.date)].filter(Boolean).join(', ')})${t ? `\n  ${md(t).replace(/^([+-]|\d+[.)])/, '\\$1')}` : ''}`;
  }).join('\n') + '\n';
}
/** Export as JSON Feed 1.1, so the file can be opened here again. */
export function toJson(items) {
  return JSON.stringify({ version: 'https://jsonfeed.org/version/1.1', title: 'Combined feeds', items: items.map((i, n) => ({
    id: i.id || i.link || `item-${n + 1}`, ...(i.link && { url: i.link }), title: i.title, content_text: i.text, ...(day(i.date) && { date_published: new Date(i.date).toISOString() }), ...(i.author && { authors: [{ name: i.author }] }), tags: i.feeds,
  })) }, null, 2);
}
