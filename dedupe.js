// SHC duplicate-page consolidation (owner order 30 Dec 2026, plan 26 Dec 2026).
// Runs at build time after hub-links.js, before theme.js.
// 1) Question-paper near-duplicates: keep the 3 earning pages indexed,
//    noindex the other 31 (reversible, pages stay live for visitors).
// 2) Programme hubs: add a unique opening section built from each hub's own
//    real course-code list (extracted from its links, nothing invented).
// 3) Assignment-page clones: add a unique section built from each page's own
//    H1 subject and its own topics/questions headings (extracted, not invented).
// Titles/meta are never touched. Idempotent via data-shc-dedupe marker.
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;

const QP_KEEP = ['bsoc-113', 'begc-107', 'begc-103'];
const QP_ALL = [
  // group 1 (25)
  'bhdae-182','bhdc-103','bhdc-104','bhdc-105','bhdc-107','bhdc-108','bhdc-109',
  'bhdc-110','bhdc-112','bhdc-113','bhdc-114','bhdc-131','bhdc-132','bhdc-133',
  'bhde-142','bhde-144','bhdg-173','bhdg-175','bhdla-135','bhdm-162',
  'bhds-183','bhds-184','bhds-185','bskg-171','bskg-172',
  // group 3 (9)
  'becc-115','begc-103','begc-106','begc-107','bege-108','brl-111','bsoc-113',
  'bsss-183','msoe-001'
];
const HUBS = ['becc','bece','beg','bege','bgs','bhie','bhim','bhmct','bpcc','bpce',
  'bpsc','bpsm','bpvc','bpyc','bpym','bskg','bsoe','bsom','mpse'];
const CLONE_CODES = ['bhic-107','bhic-131','bhic-133','bhic-134',
  'bpac-102','bpac-132','bpac-104','bpac-134','bpac-101','bpac-131',
  'brl-004','brl-105','brl-006','brl-107','brl-010','brl-112',
  'mso-104','mso-106','bhim-161','bhim-162','mps-102','mps-104',
  'bpac-113','bpac-114','bhic-112','bhic-113','meg-01','meg-03'];

function stripTags(s) {
  return s.replace(/<script[\s\S]*?<\/script>/gi, ' ')
          .replace(/<style[\s\S]*?<\/style>/gi, ' ')
          .replace(/<[^>]+>/g, ' ')
          .replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ')
          .replace(/\s+/g, ' ').trim();
}
function esc(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function read(f) { try { return fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { return null; } }
function write(f, h) { fs.writeFileSync(path.join(ROOT, f), h); }

// --- 1) question-paper noindex ---
let noindexed = 0; const noindexSlugs = [];
for (const code of QP_ALL) {
  if (QP_KEEP.includes(code)) continue;
  const f = code + '-question-papers.html';
  let h = read(f);
  if (h === null) { console.log('SHC dedupe: QP file missing ' + f); continue; }
  if (/name="robots"[^>]*noindex/i.test(h)) { noindexed++; noindexSlugs.push(code + '-question-papers'); continue; }
  if (/<meta[^>]*name="robots"[^>]*>/i.test(h)) {
    h = h.replace(/<meta[^>]*name="robots"[^>]*>/i, '<meta name="robots" content="noindex,follow">');
  } else {
    h = h.replace(/<\/head>/i, '<meta name="robots" content="noindex,follow">\n</head>');
  }
  write(f, h); noindexed++; noindexSlugs.push(code + '-question-papers');
}
console.log('SHC dedupe: question-paper pages noindexed=' + noindexed + ' kept indexed=' + QP_KEEP.join(','));

// remove noindexed URLs from sitemap if present
try {
  const smP = path.join(ROOT, 'sitemap.xml');
  let sm = fs.readFileSync(smP, 'utf8'); let removed = 0;
  for (const slug of noindexSlugs) {
    const re = new RegExp('\\s*<url>\\s*<loc>https://www\\.studenthelpclub\\.in/' + slug + '</loc>[\\s\\S]*?</url>', 'g');
    sm = sm.replace(re, () => { removed++; return ''; });
  }
  fs.writeFileSync(smP, sm);
  console.log('SHC dedupe: sitemap entries removed=' + removed);
} catch (e) { console.log('SHC dedupe: sitemap not updated (' + e.message + ')'); }

// --- 2) programme hubs: unique section from own course list ---
let hubsDone = 0;
for (const p of HUBS) {
  const f = p + '-solved-assignments.html';
  let h = read(f);
  if (h === null) { console.log('SHC dedupe: hub missing ' + f); continue; }
  if (h.includes('data-shc-dedupe="hub"')) { hubsDone++; continue; }
  const codes = [...new Set([...h.matchAll(/studenthelpclub\.in\/([a-z]{3,6}-\d+)-assignment/g)].map(m => m[1].toUpperCase()))].sort();
  const hindi = (h.match(/-assignment"/g) || []).length;
  const english = (h.match(/-assignment-english"/g) || []).length;
  if (!codes.length) { console.log('SHC dedupe: hub has no course links ' + f); continue; }
  const P = p.toUpperCase();
  const section = '<section data-shc-dedupe="hub" class="max-w-7xl mx-auto px-4 sm:px-6 py-6">'
    + '<h2>' + P + ' programme: is hub par kaun se course hain</h2>'
    + '<p>Ye hub sirf ' + P + ' programme ke solved assignment pages ke liye hai. Is par kul '
    + codes.length + ' course code listed hain: ' + esc(codes.join(', ')) + '. '
    + 'Har code ka apna alag page hai, Hindi aur English medium ke hisaab se alag link ke saath, '
    + 'taaki aap galat medium ki PDF par na jayein. Apna exact course code upar wali list me mila kar '
    + 'usi code ke page par jayein; wahan usi subject ke sawal, preview aur Rs 25 PDF ka buy link milega.</p></section>\n';
  if (/<\/main>/i.test(h)) h = h.replace(/<\/main>/i, section + '</main>');
  else if (/<footer/i.test(h)) h = h.replace(/<footer/i, section + '<footer');
  else h = h.replace(/<\/body>/i, section + '</body>');
  write(f, h); hubsDone++;
}
console.log('SHC dedupe: hubs differentiated=' + hubsDone);

// --- 3) assignment clones: unique section from own H1 + topics ---
let clonesDone = 0; const cloneFiles = [];
for (const code of CLONE_CODES) {
  for (const suffix of ['-assignment.html', '-assignment-english.html']) {
    const f = code + suffix;
    let h = read(f);
    if (h === null) continue;
    if (h.includes('data-shc-dedupe="clone"')) { clonesDone++; cloneFiles.push(f); continue; }
    const h1m = h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const subject = h1m ? stripTags(h1m[1]) : code.toUpperCase();
    const english = suffix.includes('english');
    // own topics: text after the topics heading, first ~350 chars
    let topics = '';
    const tm = h.match(/(?:Topics[\s\S]{0,80}?covered[\s\S]{0,80}?this PDF|इस PDF में[\s\S]{0,120}?कौन से विषय आते हैं)[\s\S]{0,1600}/i);
    if (tm) topics = stripTags(tm[0]).replace(/^(Topics covered in this PDF|इस PDF में कौन से विषय आते हैं)\s*/i, '').slice(0, 420);
    const CODE = code.toUpperCase();
    const heading = english ? (CODE + ': what makes this page different')
                            : (CODE + ': ye page dusre course se alag kyun hai');
    const body = english
      ? ('This page is only for ' + esc(subject) + ' in English medium. '
         + (topics ? 'The solved questions on this page cover: ' + esc(topics) + ' ' : '')
         + 'Check that ' + CODE + ' is the exact code printed on your IGNOU assignment paper before buying; '
         + 'a neighbouring code is a different subject with different questions, even when the programme is the same.')
      : ('Ye page sirf ' + esc(subject) + ' ke liye hai, Hindi medium me. '
         + (topics ? 'Is page ke hal kiye gaye sawal in vishayon par hain: ' + esc(topics) + ' ' : '')
         + 'Buy karne se pehle apne IGNOU assignment paper par chhapa exact code ' + CODE + ' mila lein; '
         + 'paas wala code dusra subject hota hai, uske sawal alag hote hain, programme ek hone par bhi.');
    const section = '<section data-shc-dedupe="clone" class="max-w-7xl mx-auto px-4 sm:px-6 py-6"><h2>'
      + esc(heading) + '</h2><p>' + body + '</p></section>\n';
    if (/<\/main>/i.test(h)) h = h.replace(/<\/main>/i, section + '</main>');
    else if (/<footer/i.test(h)) h = h.replace(/<footer/i, section + '<footer');
    else h = h.replace(/<\/body>/i, section + '</body>');
    write(f, h); clonesDone++; cloneFiles.push(f);
  }
}
console.log('SHC dedupe: assignment clone pages differentiated=' + clonesDone + ' files=' + cloneFiles.join(','));
