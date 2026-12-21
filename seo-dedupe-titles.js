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

// 21 Dec 2026, appended after the Hindi/English suffix pass so it wins.
// (1) Eight pages whose title or description was wrong. Chosen from Search Console: these sit
//     at position 6 to 9 with 150 to 475 impressions each.
//       bhic-107/109/112-english: the title was cut inside a bracket and shipped as
//         "BHIC-112 History of India-VII (c. Solved Assignment 2026-27".
//       begc-107-english: the title had lost the course subject entirely.
//       bsss-183-english: the subject was missing and the tail was keyword clutter.
//       bhds-184 (Hindi page): carried an English title while every other Hindi page is Devanagari.
//       becc-101-english: description was cut mid-sentence; title lacked "Solved".
//       ignou-assignment-last-date-2027: the description repeated the query instead of answering it.
// (2) A guard: a title that ends inside an unclosed bracket, or on a dangling connector or
//     separator, is repaired here. A truncated entry can no longer reach the site silently.
const TITLE_FIXES = {
  'bhic-107-assignment-english.html': {
    t: 'BHIC-107 History of India IV Solved Assignment 2026-27'
  },
  'bhic-109-assignment-english.html': {
    t: 'BHIC-109 History of India-V Solved Assignment 2026-27'
  },
  'bhic-112-assignment-english.html': {
    t: 'BHIC-112 History of India-VII Solved Assignment 2026-27'
  },
  'begc-107-assignment-english.html': {
    t: 'BEGC-107 British Poetry and Drama Solved Assignment 2026-27',
    d: 'BEGC-107 British Poetry and Drama solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page, with a 3-page preview.'
  },
  'bsss-183-assignment-english.html': {
    t: 'BSSS-183 Life Skills Solved Assignment 2026-27'
  },
  'bhds-184-assignment.html': {
    t: 'BHDS-184 रेडियो लेखन सॉल्व्ड असाइनमेंट 2026-27'
  },
  'becc-101-assignment-english.html': {
    t: 'BECC-101 Introductory Microeconomics Assignment 2026-27',
    d: 'BECC-101 Introductory Microeconomics solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions 1 to 5 match the cover, 6 to 10 also solved.'
  },
  'ignou-assignment-last-date-2027.html': {
    t: 'IGNOU Assignment Submission Last Date 2027: June & January',
    d: 'IGNOU has not published the June 2027 assignment last date yet. Recent cycles put it near 31 March, usually with a 2 to 4 week extension. How to confirm yours.'
  }
};

const CONNECTORS = new Set(['and','of','the','in','for','to','with','a','an','or','on','at','by','from','का','के','की','में','और','से','को','पर','एक']);
function repairTitle(t) {
  let out = String(t || '').trim();
  if ((out.match(/\(/g) || []).length > (out.match(/\)/g) || []).length) {
    out = out.slice(0, out.lastIndexOf('('));
  }
  out = out.replace(/[\s,;:\-|]+$/, '');
  if (/[^.\u2026]\.$/.test(out)) out = out.slice(0, -1).replace(/[\s,;:\-|]+$/, '');
  const w = out.split(/\s+/).filter(Boolean);
  while (w.length > 1 && CONNECTORS.has(w[w.length - 1].toLowerCase())) w.pop();
  return w.join(' ');
}

let fixed = 0, repaired = 0;
for (const f of files) {
  const fp = path.join(ROOT, f);
  let h = fs.readFileSync(fp, 'utf8');
  const before = h;
  const fix = TITLE_FIXES[f];
  if (fix) {
    h = h.replace(/<title>[\s\S]*?<\/title>/, '<title>' + fix.t + '</title>');
    h = h.replace(/<meta property="og:title" content="[\s\S]*?"\s*\/?>/, '<meta property="og:title" content="' + fix.t + '">');
    if (fix.d) {
      h = h.replace(/<meta name="description" content="[\s\S]*?"\s*\/?>/, '<meta name="description" content="' + fix.d + '">');
      h = h.replace(/<meta property="og:description" content="[\s\S]*?"\s*\/?>/, '<meta property="og:description" content="' + fix.d + '">');
    }
    fixed++;
  }
  h = h.replace(/<title>([\s\S]*?)<\/title>/, (m, t) => '<title>' + repairTitle(t) + '</title>');
  h = h.replace(/(<meta property="og:title" content=")([\s\S]*?)("\s*\/?>)/, (m, a, t, c) => a + repairTitle(t) + c);
  if (h !== before) {
    fs.writeFileSync(fp, h);
    if (!fix) { repaired++; console.log('title guard repaired: ' + f); }
  }
}
console.log('title fixes applied to ' + fixed + ' pages; guard repaired ' + repaired + ' more');
