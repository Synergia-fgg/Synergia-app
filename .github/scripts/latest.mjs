// Βρίσκει τα 10 τελευταία άρθρα του synergia.org.gr και τα γράφει στο data/latest.json.
// Το Apps Script (που έχει το κλειδί του OneSignal) διαβάζει αυτό το αρχείο και στέλνει
// ειδοποίηση για κάθε νέο άρθρο. Χρειάζεται επειδή η φιλοξενία του site μπλοκάρει την Google.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';

const WP = 'https://www.synergia.org.gr/wp-json/wp/v2/posts?per_page=10&_embed=wp%3Afeaturedmedia';
const OUT = 'data/latest.json';

// Ίδιοι κανόνες ονομάτων με την εφαρμογή (assets/app.js): «Άρθρο της Έλενας Λιλής» → «Έλενα Λιλή»
const src = readFileSync('assets/app.js', 'utf8');
const a = src.indexOf('  var NAMEW');
const b = src.indexOf('\n  }\n', src.indexOf('return null;', src.indexOf('function findByline'))) + 4;
if (a < 0 || b < 4) throw new Error('Δεν βρέθηκαν οι κανόνες ονομάτων στο app.js');
const ctx = {};
vm.runInNewContext(src.slice(a, b) + '\nthis.findByline = findByline; this.AUTHOR_FIX = AUTHOR_FIX;', ctx);
try { Object.assign(ctx.AUTHOR_FIX, JSON.parse(readFileSync('data/authors.json', 'utf8'))); } catch (e) { /* προαιρετικό */ }

const NAMED = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', laquo: '«', raquo: '»', hellip: '…', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”' };
function decode(s) {
  return String(s || '').replace(/<[^>]*>/g, ' ')
    .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => NAMED[n.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ').trim();
}

const res = await fetch(WP, { headers: { 'User-Agent': 'SynergiaApp/1.0 (+https://synergia-fgg.github.io/Synergia-app/)' } });
if (!res.ok) throw new Error('WordPress απάντησε ' + res.status);
const raw = await res.json();
if (!Array.isArray(raw) || !raw.length) throw new Error('Δεν ήρθαν άρθρα');

const posts = raw.map((p) => {
  const excerpt = decode(p.excerpt && p.excerpt.rendered);
  const text = decode(p.content && p.content.rendered);
  const by = ctx.findByline(excerpt + '\n' + text.slice(0, 600)) || ctx.findByline(text.slice(-700));
  const fm = p._embedded && p._embedded['wp:featuredmedia'] && p._embedded['wp:featuredmedia'][0];
  const img = fm && fm.source_url && !fm.code
    ? ((fm.media_details && fm.media_details.sizes && fm.media_details.sizes.medium_large && fm.media_details.sizes.medium_large.source_url) || fm.source_url)
    : '';
  return { id: p.id, title: decode(p.title && p.title.rendered), author: by ? by.name : '', img, date: p.date };
});

let old = null;
try { old = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : null; } catch (e) { old = null; }
if (old && JSON.stringify(old.posts) === JSON.stringify(posts)) {
  console.log('Καμία αλλαγή (' + posts.length + ' άρθρα, τελευταίο ' + posts[0].id + ')');
} else {
  writeFileSync(OUT, JSON.stringify({ updated: new Date().toISOString(), posts }, null, 1) + '\n');
  console.log('Ενημερώθηκε: τελευταίο άρθρο ' + posts[0].id + ' · ' + posts[0].title + (posts[0].author ? ' — ' + posts[0].author : ''));
}
