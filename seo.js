// Student Help Club: build-time AEO/SEO injector. Runs after build.js and optimize.js.
// 1) Course pages: mirrors the already-visible FAQ section into FAQPage JSON-LD.
// 2) Older guides: mirrors their visible question-answer sections into FAQPage JSON-LD.
// 3) Policy pages (terms, privacy, refund, disclaimer): adds WebPage JSON-LD.
// 4) Pages without a keywords meta get IGNOU-focused keywords.
// Nothing visible changes. Source rules: never invent schema for content that is not on the page.
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const SITE = 'https://www.studenthelpclub.in';
const SKIP = new Set(['blog-template.html', 'blog.html', '404.html', 'dashboard.html', 'login.html', 'vishal.html', 'googleb9057964f851c52c.html']);
const POLICY = ['terms.html', 'privacy-policy.html', 'refund-policy.html', 'disclaimer.html'];
const HOME_KW = 'IGNOU solved assignment, IGNOU solved assignment 2026-27, IGNOU assignment PDF download, IGNOU handwritten assignment PDF, IGNOU TMA solutions, IGNOU assignment answers PDF, IGNOU study material, IGNOU guess paper, IGNOU previous year question papers, IGNOU notes PDF';
const HOME_PAGES = new Set(['index.html', 'about.html', 'contact.html', 'course.html']);

let faqCourse = 0, faqGuide = 0, policyDone = 0, kwDone = 0;
const skipped = [];

function stripTags(s) {
  return s
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}
function metaContent(html, name) {
  const re = /<meta[^>]*>/gi;
  let m;
  while ((m = re.exec(html))) {
    const tag = m[0];
    if (new RegExp('name=["\']' + name + '["\']', 'i').test(tag)) {
      const c = tag.match(/content=["']([\s\S]*?)["']\s*\/?>/i) || tag.match(/content=["']([^"']*)["']/i);
      if (c) return c[1];
    }
  }
  return '';
}
function faqScript(qa) {
  const json = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: qa.map(([q, a]) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: { '@type': 'Answer', text: a },
    })),
  }).replace(/</g, '\\u003c');
  return '<script type="application/ld+json">\n' + json + '\n</script>\n</head>';
}

// Course pages: the visible FAQ is the last <section> before </main>, a list of
// <details><summary>question</summary><p>answer</p></details>.
function extractCourseFaq(h) {
  const end = h.lastIndexOf('</main>');
  if (end < 0) return null;
  const secStart = h.lastIndexOf('<section', end);
  if (secStart < 0) return null;
  const sec = h.slice(secStart, end);
  if (!/<details/i.test(sec) || !/पूछे जाने|Frequently asked/i.test(sec)) return null;
  const qa = [];
  const re = /<details[^>]*>\s*<summary[^>]*>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/gi;
  let m;
  while ((m = re.exec(sec)) && qa.length < 10) {
    const q = stripTags(m[1]);
    const a = stripTags(m[2]).slice(0, 800);
    if (q && a) qa.push([q, a]);
  }
  return qa.length ? qa : null;
}

// Older guides: question-shaped <h2> sections, answer is the section text.
function extractGuideFaq(h) {
  const qa = [];
  const re = /<section[^>]*>\s*<h2[^>]*>([^<>]*\?[^<>]*)<\/h2>([\s\S]*?)<\/section>/gi;
  let m;
  while ((m = re.exec(h)) && qa.length < 8) {
    const q = stripTags(m[1]);
    const a = stripTags(m[2]).slice(0, 800);
    if (q && a.length > 40) qa.push([q, a]);
  }
  return qa.length ? qa : null;
}

function addKeywords(h, kw) {
  if (/name=["']keywords["']/i.test(h)) return h;
  const tag = '<meta name="keywords" content="' + kw.replace(/["<>]/g, '') + '">\n';
  const desc = h.match(/<meta[^>]*name=["']description["'][^>]*>\s*/i);
  if (desc) return h.replace(desc[0], desc[0] + tag);
  const t = h.match(/<title>[\s\S]*?<\/title>\s*/i);
  if (t) return h.replace(t[0], t[0] + tag);
  return h.replace(/<\/head>/i, tag + '</head>');
}

function guideKeywords(h) {
  let base = '';
  const t = h.match(/<title>([\s\S]*?)<\/title>/i);
  if (t) base = t[1].split('|')[0].trim();
  if (!base) return null;
  if (!/ignou/i.test(base)) base = 'IGNOU ' + base;
  return base + ', IGNOU study guide, IGNOU exam preparation, IGNOU assignment help, IGNOU 2026-27';
}


// 5) Homepage + catalog: IGNOU solved assignment 2026-27 title/description, homepage FAQ section.
const HOME_TITLE = 'IGNOU Solved Assignment 2026-27 PDF (Hindi & English) | Student Help Club';
const HOME_DESC = 'IGNOU solved assignment 2026-27 PDFs and reference study PDFs by course code, in Hindi and English medium, with instant download after payment. Independent service, not affiliated with IGNOU.';
const COURSE_TITLE = 'IGNOU Solved Assignment 2026-27 by Course Code | Student Help Club';
const HOME_QA = [
  ['Which IGNOU assignment session is current?', 'The current session is 2026-27, for July 2026 and January 2027 admissions. Each course page shows the session printed on its PDF. Confirm the last submission date with your Study Centre or the official IGNOU website.'],
  ['How do I get an IGNOU solved assignment PDF here?', 'Search your course code, open the course page, check the medium and price, pay online, and download the PDF after payment.'],
  ['Is the IGNOU solved assignment available in Hindi and English?', 'Yes. Hindi and English medium have separate course pages where both are offered. Pick the page that matches your medium.'],
  ['Is Student Help Club an official IGNOU website?', 'No. Student Help Club is an independent student-run service and is not affiliated with, endorsed by or an official portal of IGNOU. The PDFs are study and reference material to help you write answers in your own words.'],
];
function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function homeSeo(f, h) {
  if (f === 'index.html') {
    h = h.replace(/<title>[\s\S]*?<\/title>/i, '<title>' + esc(HOME_TITLE) + '</title>');
    h = h.replace(/<meta content="[^"]*" name="description"\s*\/?>/i, '<meta content="' + esc(HOME_DESC) + '" name="description"/>');
    if (!/id="home-faq"/.test(h) && /<section class="reviews-section/.test(h)) {
      const items = HOME_QA.map(q => '<section class="mb-6"><h3 class="text-sm font-black text-slate-800 mb-1">' + esc(q[0]) + '</h3><p class="text-xs text-gray-600 leading-relaxed">' + esc(q[1]) + '</p></section>').join('\n');
      const faq = '<section id="home-faq" class="mt-10 px-6 max-w-3xl mx-auto"><h2 class="text-xl font-black uppercase italic text-slate-800 mb-4">IGNOU Solved Assignment 2026-27: Common Questions</h2>\n' + items + '\n</section>\n\n';
      h = h.replace(/<section class="reviews-section/, faq + '<section class="reviews-section');
      if (!/FAQPage/.test(h)) h = h.replace(/<\/head>/i, faqScript(HOME_QA));
    }
  } else if (f === 'course.html') {
    h = h.replace(/(<title id="dynamic-title">)[^<]*(<\/title>)/i, '$1' + esc(COURSE_TITLE) + '$2');
    h = h.replace(/(<meta property="og:title" id="og-title" content=")[^"]*(")/i, '$1' + esc(COURSE_TITLE) + '$2');
    h = h.replace(/(<meta name="description" id="dynamic-desc" content=")[^"]*(")/i, '$1' + esc(HOME_DESC) + '$2');
    h = h.replace(/(<meta property="og:description" id="og-desc" content=")[^"]*(")/i, '$1' + esc(HOME_DESC) + '$2');
  }
  return h;
}

function main() {
  const files = fs.readdirSync(ROOT).filter(f => f.endsWith('.html') && !SKIP.has(f));
  for (const f of files) {
    const fp = path.join(ROOT, f);
    let h;
    try {
      h = fs.readFileSync(fp, 'utf8');
      const orig = h;

      // 1+2) FAQPage schema, mirroring visible Q&A only.
      if (!/FAQPage/.test(h)) {
        let qa = null;
        if (/"@type"\s*:\s*"Product"/.test(h)) qa = extractCourseFaq(h);
        else if (/"@type"\s*:\s*"(Article|BlogPosting)"/.test(h)) qa = extractGuideFaq(h);
        if (qa) {
          h = h.replace(/<\/head>/i, faqScript(qa));
          if (/"@type"\s*:\s*"Product"/.test(h)) faqCourse++; else faqGuide++;
        }
      }

      // 3) Policy pages: WebPage JSON-LD.
      if (POLICY.includes(f) && !/"@type"\s*:\s*"WebPage"/.test(h)) {
        const title = (h.match(/<title>([\s\S]*?)<\/title>/i) || [, ''])[1].split('|')[0].trim();
        const desc = metaContent(h, 'description');
        const json = JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'WebPage',
          name: title,
          description: desc,
          url: SITE + '/' + f.replace(/\.html$/, ''),
          isPartOf: { '@type': 'WebSite', name: 'Student Help Club', url: SITE + '/' },
          publisher: { '@type': 'Organization', name: 'Student Help Club', url: SITE + '/' },
        }).replace(/</g, '\\u003c');
        h = h.replace(/<\/head>/i, '<script type="application/ld+json">\n' + json + '\n</script>\n</head>');
        policyDone++;
      }

      // 4) Keywords where missing.
      if (!/name=["']keywords["']/i.test(h)) {
        let kw = null;
        if (HOME_PAGES.has(f)) kw = HOME_KW;
        else if (/"@type"\s*:\s*"(Article|BlogPosting)"/.test(h)) kw = guideKeywords(h);
        if (kw) {
          const before = h;
          h = addKeywords(h, kw);
          if (h !== before) kwDone++;
        }
      }

      if (f === 'index.html' || f === 'course.html') h = homeSeo(f, h);

      if (h !== orig) fs.writeFileSync(fp, h);
      else skipped.push(f);
    } catch (e) {
      // One bad file must not fail the deploy; log and continue.
      console.log('SHC seo: skipped ' + f + ' (' + e.message + ')');
      skipped.push(f);
    }
  }
  console.log('SHC seo: FAQPage added to ' + faqCourse + ' course pages and ' + faqGuide + ' guides');
  console.log('SHC seo: WebPage schema added to ' + policyDone + ' policy pages, keywords added to ' + kwDone + ' pages');
  if (skipped.length) console.log('SHC seo: unchanged files: ' + skipped.length);
}

main();
