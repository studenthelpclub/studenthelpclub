// SHC duplicate-page consolidation (owner order 30 Dec 2026, plan 26 Dec 2026).
// Runs at build time after hub-links.js, before theme.js.
// 1) Question-paper pages: owner order 30 Dec 2026 - instead of noindex,
//    each of the 31 pages gets an original section built from its own real
//    subject, its own assignment topics and its printed paper pattern
//    (all extracted from the site's own pages, nothing invented), stays
//    indexed and stays in the sitemap. The 3 earning pages are untouched.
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

// --- 1) question-paper pages: original unique section, indexed ---
let qpDone = 0; const qpSlugs = [];
for (const code of QP_ALL) {
  if (QP_KEEP.includes(code)) continue;
  const f = code + '-question-papers.html';
  let h = read(f);
  if (h === null) { console.log('SHC dedupe: QP file missing ' + f); continue; }
  qpSlugs.push(code + '-question-papers');
  // index wapas: koi noindex robots meta ho to hatao
  h = h.replace(/<meta[^>]*name="robots"[^>]*content="[^"]*noindex[^"]*"[^>]*>\s*/i, '');
  if (!h.includes('data-shc-dedupe="qp"')) {
    const CODE = code.toUpperCase();
    const text = stripTags(h);
    const hindi = /[\u0900-\u097F]/.test((h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || ['',''])[1]);
    const cands = [...text.matchAll(new RegExp(CODE + '\\s+([^,]{3,80}?),\\s*(?:जून 2026|June 2026)', 'g'))]
      .map(m => m[1].trim())
      .filter(x => !/Skip to content|प्रश्न पत्र|Question Papers/.test(x));
    const subject = cands.length ? cands[0] : CODE;
    // apne assignment page se asli topics
    let topics = '';
    for (const suf of (hindi ? ['-assignment.html','-assignment-english.html']
                             : ['-assignment-english.html','-assignment.html'])) {
      const ah = read(code + suf);
      if (!ah) continue;
      const tm = ah.match(/(?:Topics[\s\S]{0,80}?covered[\s\S]{0,80}?this PDF|इस PDF में[\s\S]{0,120}?कौन से विषय आते हैं)[\s\S]{0,1600}/i)
              || ah.match(/प्रश्न हल हैं[\s\S]{0,80}?नीचे IGNOU[\s\S]{0,1400}/i)
              || ah.match(/PDF के अंदर[\s\S]{0,60}?क्या है[\s\S]{0,1200}/i);
      if (tm) {
        topics = stripTags(tm[0])
          .replace(/^(Topics covered in this PDF|इस PDF में कौन से विषय आते हैं|प्रश्न हल हैं|PDF के अंदर क्या है)\s*/i, '')
          .replace(/^नीचे IGNOU के 2026-27 पेपर के प्रश्न दिए हैं\. हर प्रश्न का हल PDF में उसी क्रम में है\.\s*/i, '')
          .replace(new RegExp('^' + CODE + '\\s*\\([^)]*\\)\\s*'), '')
          .replace(/^(के इस PDF में हल किए गए प्रश्न इन विषयों पर हैं:|The solved questions[^:]*:)\s*/i, '')
          .split(/ये विषय इसी PDF|These topics|अपने सत्र का|Check your/i)[0]
          .trim().slice(0, 520);
        if (topics) break;
      }
    }
    // paper par chhapa pattern
    let pattern = '';
    const pm = text.match(/मुद्रित पृष्ठ\s*(\d+)[^।.]*समय\s*(\d+)\s*घंटे[^।.]*अधिकतम अंक\s*(\d+)/)
            || text.match(/PDF is\s*(\d+)\s*pages,\s*(\d+)\s*hours,\s*maximum\s*(\d+)\s*marks/i);
    if (pm) pattern = hindi
      ? ('ऊपर जुड़े जून 2026 पेपर पर मुद्रित पृष्ठ ' + pm[1] + ', समय ' + pm[2] + ' घंटे और अधिकतम अंक ' + pm[3] + ' छपा है. ')
      : ('The June 2026 paper linked above is printed as ' + pm[1] + ' pages, ' + pm[2] + ' hours, maximum ' + pm[3] + ' marks. ');
    const heading = hindi
      ? (CODE + ' (' + subject + ') के पेपर से तैयारी कैसे करें')
      : (CODE + ' (' + subject + '): how to prepare from these papers');
    const body = hindi
      ? ('ये पेज सिर्फ ' + CODE + ' ' + esc(subject) + ' के सत्रांत प्रश्न पत्रों के लिए है. ' + pattern
         + (topics ? 'इस कोर्स के हल असाइनमेंट में जो विषय आते हैं, वही आपकी तैयारी की दिशा तय करते हैं: ' + esc(topics) + ' ' : '')
         + 'तैयारी का तरीका: पहले जून 2026 का पेपर बिना देखे समय लगाकर हल करें, फिर दिसंबर 2025 के पेपर से मिलाएँ कि ' + esc(subject)
         + ' के कौन से हिस्से दोनों बार पूछे गए. जिन विषयों में उत्तर अधूरा रहे, उन्हें अपने स्टडी मटीरियल की उसी इकाई से दोबारा पढ़ें. '
         + 'ध्यान रहे, ये सत्रांत परीक्षा के पेपर हैं, 2026-27 का असाइनमेंट पेपर अलग है; असाइनमेंट के लिए ऊपर जुड़ा ' + CODE
         + ' सॉल्व्ड असाइनमेंट पेज देखें और कोड अपने पेपर से मिलाकर ही आगे बढ़ें.')
      : ('This page is only for the ' + CODE + ' ' + esc(subject) + ' term-end question papers. ' + pattern
         + (topics ? 'The topics covered in this course\'s solved assignment show where to focus: ' + esc(topics) + ' ' : '')
         + 'How to use them: attempt the June 2026 paper timed and without notes first, then compare it with the December 2025 paper to see which parts of '
         + esc(subject) + ' were asked both times. Re-read the study-material unit for every topic where your answer stayed incomplete. '
         + 'Note that these are term-end examination papers; the 2026-27 assignment paper is different. For the assignment, use the linked ' + CODE
         + ' solved assignment page and match the code on your own paper before buying.');
    const section = '<section data-shc-dedupe="qp" class="max-w-7xl mx-auto px-4 sm:px-6 py-6"><h2>'
      + esc(heading) + '</h2><p>' + body + '</p></section>\n';
    if (/<\/main>/i.test(h)) h = h.replace(/<\/main>/i, section + '</main>');
    else if (/<footer/i.test(h)) h = h.replace(/<footer/i, section + '<footer');
    else h = h.replace(/<\/body>/i, section + '</body>');
  }
  write(f, h); qpDone++;
}
console.log('SHC dedupe: question-paper pages original+indexed=' + qpDone + ' kept untouched=' + QP_KEEP.join(','));

// sitemap me 31on wapas: jo missing ho use jodo
try {
  const smP = path.join(ROOT, 'sitemap.xml');
  let sm = fs.readFileSync(smP, 'utf8'); let added = 0;
  for (const slug of qpSlugs) {
    if (!sm.includes('https://www.studenthelpclub.in/' + slug + '</loc>')) {
      sm = sm.replace(/<\/urlset>/i,
        '  <url>\n    <loc>https://www.studenthelpclub.in/' + slug + '</loc>\n  </url>\n</urlset>');
      added++;
    }
  }
  fs.writeFileSync(smP, sm);
  console.log('SHC dedupe: sitemap entries added back=' + added + ' of ' + qpSlugs.length);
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
    if (tm) topics = stripTags(tm[0]).replace(/^(Topics covered in this PDF|इस PDF में कौन से विषय आते हैं|प्रश्न हल हैं|PDF के अंदर क्या है)\s*/i, '')
          .replace(/^नीचे IGNOU के 2026-27 पेपर के प्रश्न दिए हैं\. हर प्रश्न का हल PDF में उसी क्रम में है\.\s*/i, '').slice(0, 420);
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
