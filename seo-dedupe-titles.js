// Build step (runs last). Hindi and English pages of the same course code can end up with an identical
// <title>. This appends " - Hindi" / " - English" to the title (and og/twitter title) of pages whose title
// is shared with another page. Idempotent: pages already ending in the suffix, and unique titles, are untouched.
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const SKIP = new Set(['blog-template.html', '404.html']);
const files = fs.readdirSync(ROOT).filter(f => f.endsWith('.html') && !SKIP.has(f) && !/^google[0-9a-z]+\.html$/i.test(f));
const titleOf = h => { const m = h.match(/<title>([^<]*)<\/title>/i); return m ? m[1] : null; };
const groups = new Map();
for (const f of files) {
  const t = titleOf(fs.readFileSync(path.join(ROOT, f), 'utf8'));
  if (t) (groups.get(t) || groups.set(t, []).get(t)).push(f);
}
let changed = 0;
for (const [t, list] of groups) {
  if (list.length < 2) continue;
  for (const f of list) {
    if (!/-assignment(-english)?\.html$/.test(f)) continue;
    const suffix = f.endsWith('-english.html') ? ' - English' : ' - Hindi';
    const fp = path.join(ROOT, f);
    let h = fs.readFileSync(fp, 'utf8');
    const esc = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let out = h.replace(new RegExp('(<title>)' + esc + '(</title>)', 'i'), '$1' + t + suffix + '$2');
    out = out.replace(new RegExp('(<meta property="og:title" content=")' + esc + '(")', 'i'), '$1' + t + suffix + '$2');
    out = out.replace(new RegExp('(<meta name="twitter:title" content=")' + esc + '(")', 'i'), '$1' + t + suffix + '$2');
    if (out !== h) { fs.writeFileSync(fp, out); changed++; }
  }
}
console.log('title dedupe (Hindi/English): ' + changed + ' pages updated');
