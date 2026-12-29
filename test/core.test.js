import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFeed, parseXml, plain, decode, readDate, safeLink, combine, select, toMarkdown, toJson, decodeBytes, MAX_CHARS } from '../core.js';

const RSS = `<?xml version="1.0"?><!-- hi --><rss version="2.0" xmlns:atom="a" xmlns:dc="d"><channel><atom:link href="x"/><title>News &amp; views</title><link>https://a.example/</link>
<item><title>One &lt;b&gt;bold&lt;/b&gt;</title><link>https://a.example/1?utm_source=rss</link><pubDate>Tue, 10 Jun 2025 04:00:00 +0200</pubDate><dc:creator>Ann</dc:creator><description><![CDATA[<p>Hello&nbsp;<a href="javascript:x">there</a></p><script>alert(1)</script><p>Bye</p>]]></description></item>
<item><title>Two</title><guid>https://a.example/2</guid></item>
<item><title>Bad</title><link>javascript:alert(1)</link><guid isPermaLink="false">z</guid></item></channel></rss>`;
const ATOM = `<feed xmlns="http://www.w3.org/2005/Atom" xml:base="https://b.example/blog/"><title>B</title><link rel="self" href="feed"/><link href="/"/><author><name>Bo</name></author>
<entry><title type="html">x &amp;lt; y</title><link rel="alternate" href="post"/><id>t1</id><updated>2025-06-11T00:00:00Z</updated><content type="xhtml"><div>Hi <b>you</b></div></content></entry>
<entry><title>a &lt;tag&gt;</title><link href="http://a.example/1/"/><id>t2</id></entry></feed>`;

test('RSS 2.0', () => {
  const f = parseFeed('\uFEFF' + RSS);
  assert.equal(f.title, 'News & views'); assert.equal(f.items.length, 3);
  const [a, b, c] = f.items;
  assert.equal(a.title, 'One bold'); assert.equal(a.author, 'Ann'); assert.equal(a.text, 'Hello there\nBye');
  assert.equal(a.date, Date.UTC(2025, 5, 10, 2)); assert.equal(b.link, 'https://a.example/2'); assert.equal(b.date, null); assert.equal(c.link, null);
});
test('Atom', () => {
  const f = parseFeed(ATOM);
  assert.equal(f.home, 'https://b.example/'); assert.equal(f.items[0].title, 'x < y'); assert.equal(f.items[0].link, 'https://b.example/blog/post');
  assert.equal(f.items[0].text, 'Hi you'); assert.equal(f.items[0].author, 'Bo'); assert.equal(f.items[1].title, 'a <tag>');
  assert.equal(parseFeed('<a:feed><a:title>P</a:title><a:entry><a:title>Q</a:title></a:entry></a:feed>').items[0].title, 'Q');
});
test('RSS 1.0 keeps items outside the channel', () => {
  assert.equal(parseFeed('<rdf:RDF><channel><title>R</title></channel><item><title>I</title><dc:date>2020-01-02</dc:date></item></rdf:RDF>').items[0].date, Date.UTC(2020, 0, 2));
});
test('JSON Feed', () => {
  const f = parseFeed(JSON.stringify({ title: 'J', items: [{ id: 1, url: 'https://c.example/1', content_html: '<p>a</p><p>b</p>', date_published: '2025-01-01T00:00:00-05:00' }, null, { title: { a: 1 }, url: 'data:text/html,x' }] }));
  assert.equal(f.items.length, 2); assert.equal(f.items[0].text, 'a\nb'); assert.equal(f.items[0].date, Date.UTC(2025, 0, 1, 5)); assert.equal(f.items[1].link, null); assert.equal(f.items[1].title, 'Untitled');
});
test('XML entity attacks do nothing', () => {
  const x = `<!DOCTYPE rss [<!ENTITY a "boom"><!ENTITY b "&a;&a;"><!ENTITY f SYSTEM "file:///etc/passwd">]><rss><channel><title>&b;&f;</title></channel></rss>`;
  assert.equal(parseFeed(x).title, '&b;&f;');
  assert.throws(() => parseXml('<a>'.repeat(5000)), /nested too deeply/);
});
test('hostile text stays quick', () => {
  const t = Date.now();
  for (const s of ['<'.repeat(1e5), '<a '.repeat(3e4), '<script>'.repeat(1e4), '<!--'.repeat(2e4), '&'.repeat(1e5), ' \n'.repeat(5e4)]) plain(s);
  assert.ok(Date.now() - t < 3000);
});
test('script text never survives as markup, escaped markup stays text', () => {
  assert.equal(plain('a<script>bad()</script>b<style>x{}</style>'), 'ab'); assert.equal(plain('<img src=x onerror=alert(1)>hi'), 'hi');
  assert.equal(plain('2 < 3 &amp; 4 &gt; 1'), '2 < 3 & 4 > 1'); assert.equal(decode('&#x41;&#66;&constructor;&#0;'), 'AB&constructor;\uFFFD');
});
test('helpful errors', () => {
  for (const [s, re] of [['', /Paste/], ['hello', /does not look/], ['https://a.example/feed', /That is a link/], ['<!doctype html><html></html>', /web page/], ['<svg></svg>', /not a feed/], ['<rss><channel><title>a</channel></rss>', /does not match/], ['<rss><channel>', /cut off/], ['{"a":', /not valid/], ['{"a":1}', /no list/], ['<rss></rss>', /no channel/], ['x'.repeat(MAX_CHARS + 1), /too large/]]) assert.throws(() => parseFeed(s), re);
});
test('dates', () => {
  assert.equal(readDate('10 Jun 03 09:39 EST'), Date.UTC(2003, 5, 10, 14, 39)); assert.equal(readDate('2025-06-10T10:00:00.123+05:30'), Date.UTC(2025, 5, 10, 4, 30));
  for (const s of ['', 'soon', '2025-13-01', '40 Jun 2025', '1 Anf 2025', undefined]) assert.equal(readDate(s), null, s);
});
test('safe links', () => {
  assert.equal(safeLink('/a', 'https://x.example'), 'https://x.example/a');
  for (const s of [' javascript:alert(1)', 'java\nscript:alert(1)', 'data:,x', 'file:///a', '/a', null]) assert.equal(safeLink(s), null);
});
test('combining, searching and sorting', () => {
  const feeds = [parseFeed(RSS), parseFeed(ATOM)], { items, merged } = combine(feeds);
  assert.equal(merged, 1); assert.equal(items.length, 4); assert.deepEqual(items[0].feeds, ['News & views', 'B']);
  assert.equal(combine([...feeds, feeds[0]]).items.length, 4);
  assert.equal(select(items, '', 'new')[0].title, 'x < y'); assert.equal(select(items, '', 'old')[0].title, 'One bold'); assert.equal(select(items, '', 'old').at(-1).date, null);
  assert.equal(select(items, 'BO hi').length, 1); assert.equal(select(items, 'nothing').length, 0);
  assert.equal(combine([{ title: 'q', items: [{ link: 'https://x.example/log#v1' }, { link: 'https://x.example/log#v2' }] }]).items.length, 2);
});
test('exports', () => {
  const { items } = combine([parseFeed(RSS), parseFeed(ATOM)]);
  const back = parseFeed(toJson(items)); assert.equal(back.items.length, 4); assert.equal(back.items[0].date, items[0].date); assert.equal(back.items[0].text, items[0].text);
  const m = toMarkdown([{ title: 'a](http://evil) <b>', link: 'https://x.example/a_(b)', date: 0, text: '# not a heading\n- x', feeds: ['F'] }]);
  assert.match(m, /\[a\\\]\(http:\/\/evil\) \\<b\\>\]\(<https:\/\/x\.example\/a_\(b\)>\) \(F, 1970-01-01\)/); assert.match(m, /\n {2}\\# not a heading - x/);
});
test('file encodings', () => {
  assert.match(decodeBytes(Uint8Array.from([...'<?xml version="1.0" encoding="ISO-8859-1"?><a>'].map((c) => c.charCodeAt()).concat(0xe9))), /é$/);
  assert.equal(decodeBytes(new TextEncoder().encode('é')), 'é');
});
