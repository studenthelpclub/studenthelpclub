// 6) Google AdSense (publisher ca-pub-4753285621603785): meta tag + script on every public page, added at build time.
try {
  const _fs = require('fs'), _p = require('path'), _R = __dirname;
  const NEW_ID = 'ca-pub-4753285621603785', OLD_ID = 'ca-pub-7332493779076670';
  let adsAdded = 0;
  for (const f of _fs.readdirSync(_R).filter(x => x.endsWith('.html') && x !== 'blog-template.html' && !/^google[0-9a-z]+\.html$/i.test(x))) {
    const fp = _p.join(_R, f);
    let h = _fs.readFileSync(fp, 'utf8');
    const orig = h;
    h = h.split(OLD_ID).join(NEW_ID);
    let add = '';
    if (!/name=["']google-adsense-account["']/i.test(h)) add += '<meta name="google-adsense-account" content="' + NEW_ID + '">\n';
    if (h.indexOf('adsbygoogle.js?client=' + NEW_ID) < 0) add += '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + NEW_ID + '" crossorigin="anonymous"></script>\n';
    if (add && /<\/head>/i.test(h)) h = h.replace(/<\/head>/i, () => add + '</head>');
    if (h !== orig) { _fs.writeFileSync(fp, h); adsAdded++; }
  }
  console.log('adsense injected/updated on ' + adsAdded + ' pages');
} catch (e) { console.log('adsense inject skipped: ' + e.message); }

// Google Analytics (GA4 G-WKEZF1XEMF): retired on 2026-12-11. Vishal moved studenthelpclub.in to
// GTM-TCJBKLB4 only ("pahle wala hatao ye lagao sab jagah"), so this block now strips the old gtag
// loader and its config call from every page instead of adding it. Idempotent: a page without the
// tag is untouched.
try {
  const _fs2 = require('fs'), _p2 = require('path'), _R2 = __dirname;
  const GA_TAG = 'G-WKEZF1XEMF';
  const skip = new Set(['blog-template.html', '404.html', 'dashboard.html', 'login.html', 'vishal.html', 'googleb9057964f851c52c.html']);
  let gaRemoved = 0;
  for (const f of _fs2.readdirSync(_R2).filter(x => x.endsWith('.html'))) {
    const fp = _p2.join(_R2, f);
    let h = _fs2.readFileSync(fp, 'utf8');
    if (h.indexOf(GA_TAG) < 0) continue;
    const orig = h;
    h = h.replace(/<script\b[^>]*>[\s\S]*?<\/script>\s*/gi, function (blk) {
      return blk.indexOf('G-WKEZF1XEMF') >= 0 ? '' : blk;
    });
    h = h.replace(/<script\b[^>]*G-WKEZF1XEMF[^>]*><\/script>\s*/gi, '');
    if (h !== orig) { _fs2.writeFileSync(fp, h); gaRemoved++; }
  }
  console.log('ga tag removed from ' + gaRemoved + ' pages');
} catch (e) { console.log('ga remove skipped: ' + e.message); }

// Google Tag Manager (GTM-TCJBKLB4): build-time head tag on every public page, plus the standard
// noscript iframe right after <body>. Vishal asked for the container on studenthelpclub.in and
// nowhere else; it is now the site's only analytics, so the noscript half matters for JS-off
// visitors. Same skip list as the retired GA injector, so exactly the pages GA covered are covered.
function shcInjectGtm() {
  const _fsG = require('fs'), _pG = require('path'), _RG = __dirname;
  const GTM_ID = 'GTM-TCJBKLB4';
  const gtmSkip = new Set(['blog-template.html', '404.html', 'dashboard.html', 'login.html', 'vishal.html', 'googleb9057964f851c52c.html']);
  const gtmSnippet = '<script async src="https://www.googletagmanager.com/gtm.js?id=' + GTM_ID + '"></script>\n'
    + "<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());</script>\n";
  const gtmNoScript = '<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=' + GTM_ID + '" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>';
  let gtmAdded = 0, gtmNsAdded = 0;
  for (const f of _fsG.readdirSync(_RG).filter(x => x.endsWith('.html') && !gtmSkip.has(x))) {
    const fp = _pG.join(_RG, f);
    let h = _fsG.readFileSync(fp, 'utf8');
    const orig = h;
    if (h.indexOf(GTM_ID) < 0) {
      if (!/<\/head>/i.test(h)) { console.log('gtm: no head on ' + f); continue; }
      h = h.replace(/<\/head>/i, () => gtmSnippet + '</head>');
      gtmAdded++;
    }
    if (h.indexOf('googletagmanager.com/ns.html?id=' + GTM_ID) < 0) {
      const m = h.match(/<body[^>]*>/i);
      if (m) { h = h.replace(m[0], m[0] + gtmNoScript); gtmNsAdded++; }
    }
    if (h !== orig) _fsG.writeFileSync(fp, h);
  }
  console.log('gtm tag added to ' + gtmAdded + ' pages, noscript added to ' + gtmNsAdded + ' pages');
}
try { shcInjectGtm(); } catch (e) { console.log('gtm inject skipped: ' + e.message); }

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


// 6) Trust block on the homepage and a support line on course pages. Facts come from the live policy pages
// (refund-policy, contact). No ratings, counts or guarantees.
function trustBlock() {
  const li = t => '<li class="flex items-start gap-3 text-xs text-gray-600 leading-relaxed"><i aria-hidden="true" class="fas fa-check-circle text-[#d32f2f] mt-0.5"></i><span>' + t + '</span></li>';
  return '<section id="home-trust" class="mt-10 px-6 max-w-3xl mx-auto"><h2 class="text-xl font-black uppercase italic text-slate-800 mb-2">How It Works, Support and Refunds</h2>\n' +
    '<p class="text-xs text-gray-600 leading-relaxed mb-4">Student Help Club is a trusted, independent student-run service for IGNOU study and reference PDFs, run by Vishal Kumar from Delhi.</p>\n<ul class="space-y-3">\n' +
    li('<b>How it works:</b> search your course code, choose the medium, pay online, and the PDF is delivered instantly after payment in your dashboard.') + '\n' +
    li('<b>Replacement:</b> a corrupt, blank or unreadable file, or a wrong subject code, gets a free replacement within 1 hour.') + '\n' +
    li('<b>Refund:</b> if you paid and the PDF was not delivered, you get a refund within 3 hours. Details in the <a class="text-[#d32f2f] font-bold" href="/refund-policy">refund policy</a>.') + '\n' +
    li('<b>Support:</b> WhatsApp +91 97769 86830 or email, Monday to Saturday 9AM-8PM, Sunday support only. See <a class="text-[#d32f2f] font-bold" href="/contact">contact</a>.') + '\n' +
    li('<b>Session:</b> the current session is 2026-27. Each course page shows the session printed on its PDF. See <a class="text-[#d32f2f] font-bold" href="/update-policy">updates and corrections</a>.') + '\n' +
    '</ul>\n<p class="text-[10px] text-gray-500 font-bold mt-4">Not affiliated with IGNOU. Study and reference material only. No marks or results are guaranteed. <a class="underline" href="/about">About us</a></p></section>\n\n';
}
const COURSE_LINE = '<p id="course-assurance" class="text-center text-xs font-bold text-slate-500">Wrong or unreadable file? Free replacement within 1 hour. Paid but not delivered? Refund within 3 hours. <a href="/refund-policy" class="text-[#d32f2f]">Refund policy</a> | <a href="/update-policy" class="text-[#d32f2f]">Updates and corrections</a> | <a href="/contact" class="text-[#d32f2f]">Support</a></p>';
const COURSE_LINE_HI = '<p id="course-assurance" class="text-center text-xs font-bold text-slate-500">फ़ाइल गलत या खुल न रहे? 1 घंटे में मुफ़्त रिप्लेसमेंट। भुगतान हो गया पर PDF नहीं मिली? 3 घंटे में रिफंड। <a href="/refund-policy" class="text-[#d32f2f]">रिफंड नीति</a> | <a href="/update-policy" class="text-[#d32f2f]">अपडेट और सुधार</a> | <a href="/contact" class="text-[#d32f2f]">सहायता</a></p>';
const COURSE_CHECK = '<p id="course-checklist" class="text-center text-xs font-bold mt-1"><a href="/assignment-checklist" class="text-[#d32f2f]">Free checklist: check the code, medium and session before you pay</a></p>';
function trustSeo(f, h) {
  const isHindiPage = /-assignment\.html$/.test(f);
  if (f === 'index.html' && !/id="home-trust"/.test(h) && /<section id="home-faq"/.test(h)) {
    h = h.replace('<section id="home-faq"', trustBlock() + '<section id="home-faq"');
  } else if (/"@type"\s*:\s*"Product"/.test(h)) {
    const line = isHindiPage ? COURSE_LINE_HI : COURSE_LINE;
    if (!/id="course-assurance"/.test(h)) {
      h = h.replace(/(<section id="buy">[\s\S]*?<\/section>)/, '$1\n\n  ' + line);
    } else if (isHindiPage && h.indexOf(COURSE_LINE) >= 0) {
      // Hindi page still carrying the English assurance line: swap it in place.
      h = h.replace(COURSE_LINE, COURSE_LINE_HI);
    }
  }
  if (/"@type"\s*:\s*"Product"/.test(h) && !/id="course-checklist"/.test(h) && /id="course-assurance"/.test(h)) {
    h = h.replace(/(<p id="course-assurance"[\s\S]*?<\/p>)/, '$1\n  ' + COURSE_CHECK);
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
      h = trustSeo(f, h);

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

// 7) Static "all courses" index. /course.html builds its list in the browser from
// Firestore, so it carries no crawlable links. This writes a plain HTML index of every
// course page that exists in the repo (real pages only), adds it to the sitemap, and is
// regenerated on every deploy. Idempotent by rewrite.
function generateAllCourses() {
  const fs4 = require('fs');
  const path4 = require('path');
  // One to three digits: MEG-01 and MHD-6 are course pages too, and the three-digit
  // pattern left all 36 of them out of this index, which is why they were orphans.
  const RE = /^([a-z]{3,5})-(\d{1,3})-assignment(-english)?\.html$/;
  const items = [];
  for (const f of fs4.readdirSync(ROOT)) {
    const m = f.match(RE);
    if (!m) continue;
    items.push({ file: f, prefix: m[1], code: (m[1] + '-' + m[2]).toUpperCase(), eng: !!m[3] });
  }
  if (!items.length) return;
  const SESSION = '2026-27';
  const groups = {};
  for (const it of items) (groups[it.prefix] = groups[it.prefix] || []).push(it);
  const prefixes = Object.keys(groups).sort();
  const total = items.length;
  const nEng = items.filter(x => x.eng).length;
  const nHin = total - nEng;
  let body = '';
  for (const pre of prefixes) {
    const rows = groups[pre].sort((a, b) => a.code.localeCompare(b.code) || (a.eng === b.eng ? 0 : a.eng ? -1 : 1));
    body += '<section class="ac-group" data-group="' + pre + '">'
      + '<h2 class="text-lg font-bold text-slate-900 mt-8 mb-2">' + pre.toUpperCase() + ' <span class="text-slate-400 font-normal text-sm">(' + rows.length + ')</span>'
      // Link the programme hub where one exists, so the hub is not an orphan and the index
      // passes its authority down to it.
      + (fs4.existsSync(path4.join(ROOT, pre + '-solved-assignments.html'))
          ? ' <a class="text-sm font-normal text-indigo-600 hover:underline" href="/' + pre + '-solved-assignments">All ' + pre.toUpperCase() + ' solved assignments</a>'
          : '')
      + '</h2>'
      + '<ul class="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-1 text-sm">'
      + rows.map(r => '<li class="ac-item" data-code="' + r.code + '" data-medium="' + (r.eng ? 'english' : 'hindi') + '" data-session="' + SESSION + '">'
        + '<a class="text-indigo-600 hover:underline" href="/' + r.file.replace(/\.html$/, '') + '">' + r.code + ' &ndash; ' + (r.eng ? 'English' : 'Hindi') + '</a></li>').join('')
      + '</ul></section>';
  }
  const tools = '<section class="ac-tools" aria-label="Find your course page">'
    + '<label class="ac-label" for="ac-q">Search by course code</label>'
    + '<input class="ac-input" id="ac-q" type="search" placeholder="Try BEGC-107, begc107 or 107" autocomplete="off" spellcheck="false"/>'
    + '<div class="ac-row">'
    + '<div class="ac-chips" role="group" aria-label="Filter by medium">'
    + '<button class="ac-chip is-on" data-medium="all" type="button" aria-pressed="true">All <span class="ac-n">' + total + '</span></button>'
    + '<button class="ac-chip" data-medium="hindi" type="button" aria-pressed="false">Hindi <span class="ac-n">' + nHin + '</span></button>'
    + '<button class="ac-chip" data-medium="english" type="button" aria-pressed="false">English <span class="ac-n">' + nEng + '</span></button>'
    + '</div>'
    + '<p class="ac-session" id="ac-session">Session <strong>' + SESSION + '</strong></p>'
    + '</div>'
    + '<p class="ac-count" id="ac-count" role="status" aria-live="polite">Showing all ' + total + ' course pages.</p>'
    + '</section>'
    + '<div class="ac-empty" id="ac-empty" hidden>'
    + '<p style="margin:0 0 6px"><strong>No course page matches that search.</strong></p>'
    + '<p style="margin:0">Check the code printed on your assignment booklet, or clear the search to see all ' + total + ' pages. If your subject is still missing, ask us on <a href="https://wa.me/919776986830" rel="noopener">WhatsApp</a> and we will check whether a PDF exists for that code.</p>'
    + '</div>';
  const css = '<style>'
    + '.ac-tools{margin:26px 0 10px;padding:16px 16px 12px;border:1px solid #e2e8f0;border-radius:14px;background:#fff}'
    + '.ac-label{display:block;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#475569;margin-bottom:6px}'
    + '.ac-input{width:100%;box-sizing:border-box;padding:11px 14px;border:1px solid #cbd5e1;border-radius:10px;font-size:16px;color:#0f172a;background:#fff}'
    + '.ac-input:focus{outline:2px solid #4f46e5;outline-offset:1px}'
    + '.ac-row{display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;margin-top:12px}'
    + '.ac-chips{display:flex;flex-wrap:wrap;gap:8px}'
    + '.ac-chip{cursor:pointer;border:1px solid #cbd5e1;background:#fff;color:#334155;border-radius:999px;padding:7px 14px;font-size:13px;font-weight:700}'
    + '.ac-chip.is-on{background:#4f46e5;border-color:#4f46e5;color:#fff}'
    + '.ac-n{opacity:.75;font-weight:600}'
    + '.ac-session{margin:0;font-size:13px;color:#475569}'
    + '.ac-select{padding:7px 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:13px;color:#0f172a;background:#fff}'
    + '.ac-count{margin:12px 0 0;font-size:13px;font-weight:700;color:#334155}'
    + '.ac-empty{margin:18px 0;padding:16px;border:1px solid #f0c99a;background:#fff8ee;border-radius:12px;color:#5c3a12;font-size:14px}'
    + '.ac-item[hidden],.ac-group[hidden]{display:none}'
    + '</style>';
  const script = '<script>' + [
    '(function(){',
    '  var q=document.getElementById("ac-q");',
    '  var items=Array.prototype.slice.call(document.querySelectorAll(".ac-item"));',
    '  var groups=Array.prototype.slice.call(document.querySelectorAll(".ac-group"));',
    '  var countEl=document.getElementById("ac-count");',
    '  var emptyEl=document.getElementById("ac-empty");',
    '  var chips=Array.prototype.slice.call(document.querySelectorAll(".ac-chip"));',
    '  var total=items.length, medium="all", sessionFilter="";',
    '  function norm(s){return String(s||"").toUpperCase().replace(/[^A-Z0-9]/g,"");}',
    '  function apply(){',
    '    var needle=norm(q.value), shown=0, i, it, show;',
    '    for(i=0;i<items.length;i++){',
    '      it=items[i];',
    '      show=(medium==="all"||it.getAttribute("data-medium")===medium)',
    '        &&(!sessionFilter||it.getAttribute("data-session")===sessionFilter)',
    '        &&(!needle||norm(it.getAttribute("data-code")).indexOf(needle)>-1);',
    '      if(show){it.removeAttribute("hidden");shown++;}else{it.setAttribute("hidden","");}',
    '    }',
    '    for(i=0;i<groups.length;i++){',
    '      if(groups[i].querySelectorAll(".ac-item:not([hidden])").length) groups[i].removeAttribute("hidden");',
    '      else groups[i].setAttribute("hidden","");',
    '    }',
    '    var msg;',
    '    if(shown===total&&medium==="all"&&!sessionFilter&&!needle){msg="Showing all "+total+" course pages.";}',
    '    else{',
    '      msg="Showing "+shown+" of "+total+" course pages";',
    '      if(needle) msg+=" for \\""+q.value.replace(/\\s+/g," ").trim()+"\\"";',
    '      if(medium!=="all") msg+=" in "+(medium==="hindi"?"Hindi":"English")+" medium";',
    '      msg+=".";',
    '    }',
    '    countEl.textContent=msg;',
    '    if(shown) emptyEl.setAttribute("hidden",""); else emptyEl.removeAttribute("hidden");',
    '  }',
    '  for(var c=0;c<chips.length;c++){',
    '    chips[c].addEventListener("click",function(){',
    '      medium=this.getAttribute("data-medium");',
    '      for(var k=0;k<chips.length;k++){',
    '        var on=chips[k]===this;',
    '        chips[k].className="ac-chip"+(on?" is-on":"");',
    '        chips[k].setAttribute("aria-pressed",on?"true":"false");',
    '      }',
    '      apply();',
    '    });',
    '  }',
    '  var seen=[];',
    '  for(var s=0;s<items.length;s++){var sv=items[s].getAttribute("data-session");if(sv&&seen.indexOf(sv)<0)seen.push(sv);}',
    '  if(seen.length>1){',
    '    var wrap=document.getElementById("ac-session");',
    '    var sel=document.createElement("select");',
    '    sel.className="ac-select"; sel.id="ac-session-sel";',
    '    var opts=["<option value=\\"\\">All sessions</option>"];',
    '    for(var k2=0;k2<seen.length;k2++) opts.push("<option value=\\""+seen[k2]+"\\">"+seen[k2]+"</option>");',
    '    sel.innerHTML=opts.join("");',
    '    wrap.innerHTML="<label class=\\"ac-label\\" for=\\"ac-session-sel\\">Session</label> ";',
    '    wrap.appendChild(sel);',
    '    sel.addEventListener("change",function(){sessionFilter=sel.value;apply();});',
    '  }',
    '  q.addEventListener("input",apply);',
    '  var m=(location.search||"").match(/[?&]q=([^&]*)/);',
    '  if(m) q.value=decodeURIComponent(m[1].replace(/\\+/g," "));',
    '  apply();',
    '})();'
  ].join('\n') + '</script>';
  const title = 'All IGNOU Solved Assignments 2026-27 (Hindi & English) | Student Help Club';
  const desc = 'Every IGNOU course code with a solved assignment page on Student Help Club, ' + total + ' pages in Hindi and English for the 2026-27 session. Search by course code or filter by medium. Each PDF is Rs 25.';
  // Programme hubs: one compact line near the top of the index linking every programme hub
  // page that really exists in the repo, so a student who thinks in programme terms can reach
  // it from here instead of only from a guide page. Counts come from each hub's own links.
  let hubBlock = '';
  {
    const hubFiles = fs4.readdirSync(ROOT).filter(f => /^[a-z]{3,6}-solved-assignments\.html$/.test(f)).sort();
    const items = [];
    for (const f of hubFiles) {
      const pre = f.replace(/-solved-assignments\.html$/, '');
      let hh = '';
      try { hh = fs4.readFileSync(path4.join(ROOT, f), 'utf8'); } catch (e) { continue; }
      const h1m = hh.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
      let label = pre.toUpperCase();
      const paren = h1m ? (h1m[1].match(/\(([^)]+)\)/) || [])[1] : null;
      if (paren) label += ' &ndash; ' + paren.trim();
      items.push('<a class="text-indigo-600 font-bold hover:underline" href="/' + pre + '-solved-assignments">' + label + '</a>');
    }
    if (items.length) hubBlock = '<nav id="programme-hubs" class="text-sm mt-3 leading-7 text-slate-600"><strong class="text-slate-900">Programme hubs:</strong> ' + items.join(' &middot; ') + '</nav>\n';
  }
  const html = '<!DOCTYPE html>\n<html lang="en-IN">\n<head>\n<meta charset="utf-8"/>\n'
    + '<meta content="width=device-width, initial-scale=1.0" name="viewport"/>\n'
    + '<title>' + title + '</title>\n'
    + '<meta name="description" content="' + desc + '">\n'
    + '<link rel="canonical" href="https://www.studenthelpclub.in/all-courses">\n'
    + '<script src="https://cdn.tailwindcss.com"></script>\n'
    + '<style>body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#f8fafc;color:#1e293b;}</style>\n'
    + css + '\n'
    + '</head>\n<body>\n<main class="max-w-6xl mx-auto px-4 py-10">\n'
    + '<nav class="text-sm mb-6"><a class="text-indigo-600 hover:underline" href="/">Home</a> &rsaquo; <a class="text-indigo-600 hover:underline" href="/course">All courses</a></nav>\n'
    + '<h1 class="text-2xl font-bold text-slate-900 mb-2">All IGNOU solved assignments (2026-27)</h1>\n'
    + '<p class="text-slate-600 text-sm max-w-3xl">Every course code we publish a solved assignment page for, in Hindi and English. ' + total + ' pages. Each page shows the course details, the question list and how to order, and every solved assignment PDF is Rs 25. This is study and reference material; write your answers in your own words.</p>\n'
    + '<p class="text-sm mt-2"><a class="text-indigo-600 font-bold underline" href="/assignment-checklist">Free printable checklist: six checks before you pay for a PDF</a></p>\n'
    + hubBlock
    + tools + '\n' + body + '\n</main>\n' + script + '\n</body>\n</html>\n';
  fs4.writeFileSync(path4.join(ROOT, 'all-courses.html'), html);
  const smPath = path4.join(ROOT, 'sitemap.xml');
  try {
    let sm = fs4.readFileSync(smPath, 'utf8');
    if (sm.indexOf('studenthelpclub.in/all-courses<') < 0) {
      const entry = '  <url>\n    <loc>https://www.studenthelpclub.in/all-courses</loc>\n    <lastmod>' + new Date().toISOString().slice(0, 10) + '</lastmod>\n  </url>\n';
      sm = sm.replace('</urlset>', entry + '</urlset>');
      fs4.writeFileSync(smPath, sm);
    }
  } catch (e) { console.log('SHC all-courses: sitemap not updated (' + e.message + ')'); }
  console.log('SHC all-courses: wrote all-courses.html with ' + total + ' links in ' + prefixes.length + ' groups');
}

// 6) Homepage meta description: index.html shipped without one. Added at build time
// with copy that is true of the site as it stands. Idempotent.
function addHomeDescription() {
  const fs3 = require('fs');
  const path3 = require('path');
  const DESC = 'IGNOU solved assignment 2026-27 PDFs in Hindi and English, one page per course code, plus IGNOU study guides and exam updates. Independent, student-run; not affiliated with IGNOU.';
  const fp = path3.join(ROOT, 'index.html');
  let h = fs3.readFileSync(fp, 'utf8');
  if (/<meta[^>]*name=["']description["']/i.test(h)) return;
  const tag = '<meta name="description" content="' + DESC + '"/>\n';
  if (h.indexOf('</head>') >= 0) {
    h = h.replace('</head>', tag + '</head>');
    fs3.writeFileSync(fp, h);
    console.log('SHC home description: added');
  }
}

// 10) Syllabus pages: each syllabus page is linked from its course assignment page, so the
// two halves (structure and questions) point at each other. Idempotent via data-shc-syllabus.
const SYLLABUS_LINKS = {
  'begc-107-assignment-english.html': { code: 'BEGC-107', href: '/begc-107-syllabus' },
  'begc-103-assignment-english.html': { code: 'BEGC-103', href: '/begc-103-syllabus' }
};
function addSyllabusLinks() {
  const fs6 = require('fs');
  const path6 = require('path');
  let done = 0;
  for (const file of Object.keys(SYLLABUS_LINKS)) {
    const p = path6.join(ROOT, file);
    let h;
    try { h = fs6.readFileSync(p, 'utf8'); } catch (e) { continue; }
    if (h.indexOf('data-shc-syllabus') >= 0) continue;
    const d = SYLLABUS_LINKS[file];
    const block = '<p data-shc-syllabus="1" style="margin:18px 0;padding:14px 16px;background:#eef2ff;border-radius:10px;font-size:15px">'
      + '<strong>Before you write:</strong> read the <a href="' + d.href + '">' + d.code + ' syllabus structure</a> - the official blocks and what each one covers - so your answers match the blocks the questions come from.</p>';
    const idx = h.lastIndexOf('</main>');
    if (idx < 0) continue;
    h = h.slice(0, idx) + block + h.slice(idx);
    fs6.writeFileSync(p, h);
    done++;
  }
  // keep both syllabus pages in the sitemap
  try {
    const smP = path6.join(ROOT, 'sitemap.xml');
    let sm = fs6.readFileSync(smP, 'utf8');
    let changed = false;
    for (const slug of ['begc-107-syllabus', 'begc-103-syllabus']) {
      if (sm.indexOf('studenthelpclub.in/' + slug + '<') >= 0) continue;
      sm = sm.replace('</urlset>', '  <url>\n    <loc>https://www.studenthelpclub.in/' + slug + '</loc>\n    <lastmod>' + new Date().toISOString().slice(0, 10) + '</lastmod>\n  </url>\n</urlset>');
      changed = true;
    }
    if (changed) fs6.writeFileSync(smP, sm);
  } catch (e) { console.log('SHC syllabus: sitemap not updated (' + e.message + ')'); }
  console.log('SHC syllabus links: added to ' + done + ' course pages');
}

// 5) Related-course internal links: every course page links to its siblings in the
// same course family, so the ~476 course pages are crawlable as clusters instead of
// dead ends. Built only from pages that exist in the repo; nothing is invented.
// Idempotent: a page that already carries the block is skipped.
function addRelatedLinks() {
  const fs2 = require('fs');
  const path2 = require('path');
  const RE = /^([a-z]{3,5})-(\d{1,3})-assignment(-english)?\.html$/;
  const HUBS = {
    bag: 'bag-solved-assignments.html',
    bam: 'bam-solved-assignments.html',
    bcomg: 'bcomg-solved-assignments.html',
    mhd: 'mhd-solved-assignments.html',
    mps: 'mps-solved-assignments.html',
    mso: 'mso-solved-assignments.html'
  };
  const pages = [];
  for (const f of fs2.readdirSync(ROOT)) {
    const m = f.match(RE);
    if (!m) continue;
    pages.push({ file: f, prefix: m[1], code: (m[1] + '-' + m[2]).toUpperCase(), eng: !!m[3] });
  }
  const byPrefix = {};
  for (const p of pages) (byPrefix[p.prefix] = byPrefix[p.prefix] || []).push(p);
  // Sibling of the other medium for the same code, plus a map of which pages carry the
  // official question-paper section, so the anchor can say so.
  const byCode = {};
  for (const p of pages) { byCode[p.code] = byCode[p.code] || {}; byCode[p.code][p.eng ? 'eng' : 'hi'] = p; }
  const hasPyq = {};
  for (const p of pages) {
    try { hasPyq[p.file] = fs2.readFileSync(path2.join(ROOT, p.file), 'utf8').indexOf('data-shc-pyq') >= 0; } catch (e) { hasPyq[p.file] = false; }
  }
  // Every programme hub that really exists in the repo, not just the six hard-coded ones.
  const hubByPrefix = {};
  for (const f of fs2.readdirSync(ROOT)) {
    const hm = f.match(/^([a-z]{3,5})-solved-assignments\.html$/);
    if (hm) hubByPrefix[hm[1]] = f;
  }
  let done = 0;
  for (const p of pages) {
    const fp = path2.join(ROOT, p.file);
    let h = fs2.readFileSync(fp, 'utf8');
    if (h.indexOf('data-shc-related') >= 0) continue;
    if (h.indexOf('</main>') < 0) continue;
    const pair = byCode[p.code] || {};
    const other = p.eng ? pair.hi : pair.eng;
    const sibsAll = (byPrefix[p.prefix] || [])
      .filter(x => x.file !== p.file)
      .sort((a, b) => (a.eng === p.eng ? 0 : 1) - (b.eng === p.eng ? 0 : 1) || a.code.localeCompare(b.code));
    const sibs = (other ? [other].concat(sibsAll.filter(x => x.file !== other.file)) : sibsAll).slice(0, 10);
    if (!sibs.length) continue;
    const items = sibs.map(s => '<li><a class="text-indigo-600 hover:underline" href="/' + s.file.replace(/\.html$/, '') + '">' +
      s.code + (hasPyq[s.file] ? ' question paper and solved assignment ' : ' Solved Assignment ') + (s.eng ? 'English' : 'Hindi') + ' 2026-27</a></li>').join('');
    const hub = hubByPrefix[p.prefix] || HUBS[p.prefix];
    const hubLink = hub ? '<a class="text-indigo-600 hover:underline" href="/' + hub.replace(/\.html$/, '') + '">All ' +
      p.prefix.toUpperCase() + ' solved assignments</a> &middot; ' : '';
    const block = '<section class="max-w-6xl mx-auto px-4 py-8" data-shc-related="1" aria-labelledby="shc-related-h">'
      + '<h2 id="shc-related-h" class="text-xl font-bold text-slate-900 mb-3">Other ' + p.prefix.toUpperCase() + ' solved assignments (2026-27)</h2>'
      + '<ul class="grid sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">' + items + '</ul>'
      + '<p class="mt-4 text-sm">' + hubLink + '<a class="text-indigo-600 hover:underline" href="/all-courses">All IGNOU courses</a></p>'
      + '</section>\n';
    h = h.replace('</main>', block + '</main>');
    fs2.writeFileSync(fp, h);
    done++;
  }
  console.log('SHC related links: added to ' + done + ' course pages');
}

// 8) Internal link normaliser: every internal href should point at the final URL
// (https://www.studenthelpclub.in, no .html). Vercel 308s .html and 307s non-www, so
// each of those links costs a redirect hop for users and crawlers alike.
function normaliseInternalLinks() {
  const fs5 = require('fs');
  const path5 = require('path');
  let touched = 0;
  for (const f of fs5.readdirSync(ROOT)) {
    if (!f.endsWith('.html')) continue;
    const fp = path5.join(ROOT, f);
    let h = fs5.readFileSync(fp, 'utf8');
    const before = h;
    h = h.replace(/https:\/\/www\.studenthelpclub\.in\/([A-Za-z0-9._\/-]+?)\.html/g, 'https://www.studenthelpclub.in/$1');
    h = h.replace(/https:\/\/studenthelpclub\.in\//g, 'https://www.studenthelpclub.in/');
    h = h.replace(/href="\/([A-Za-z0-9._\/-]+?)\.html"/g, 'href="/$1"');
    h = h.replace(/href="([A-Za-z0-9._-]+?)\.html"/g, function (m, p1) { return p1 === 'index' ? 'href="/"' : 'href="' + p1 + '"'; });
    if (h !== before) { fs5.writeFileSync(fp, h); touched++; }
  }
  console.log('SHC internal links: normalised on ' + touched + ' pages');
}

// 9) Homepage H1: the live H1 read "IGNOU Study PDFs", which is not what anyone
// searches for. Give it the term the page competes for, still honest about what
// is sold: solved assignment PDFs in Hindi and English. Idempotent.
function fixHomeH1() {
  const fs6 = require('fs');
  const path6 = require('path');
  const fp = path6.join(ROOT, 'index.html');
  let h = fs6.readFileSync(fp, 'utf8');
  const OLD = 'IGNOU <span class="text-yellow-400">Study PDFs</span>';
  const NEW = 'IGNOU Solved Assignment 2026-27 PDF <span class="text-yellow-400">(Hindi &amp; English)</span>';
  if (h.indexOf(OLD) < 0) return;
  h = h.replace(OLD, NEW);
  fs6.writeFileSync(fp, h);
  console.log('SHC home h1: updated');
}

// 10) Homepage static links: the course grid is rendered client-side, so the
// homepage shipped only ~28 crawlable internal links. Add a compact block of
// plain links (programme hubs, the all-courses index, and the course codes with
// the most real Search Console impressions) so crawlers reach the pages and a
// phone visitor gets a usable index. Only links to pages that exist. Idempotent.
function addHomeStaticLinks() {
  const fs7 = require('fs');
  const path7 = require('path');
  const fp = path7.join(ROOT, 'index.html');
  let h = fs7.readFileSync(fp, 'utf8');
  if (h.indexOf('data-shc-home-links') >= 0) return;
  const HUBS = [['bag', 'BAG'], ['bam', 'BAM'], ['bcomg', 'BCOMG'], ['mhd', 'MHD'], ['mps', 'MPS'], ['mso', 'MSO']];
  const hubItems = HUBS.filter(x => fs7.existsSync(path7.join(ROOT, x[0] + '-solved-assignments.html')))
    .map(x => '<li><a class="text-indigo-600 hover:underline" href="/' + x[0] + '-solved-assignments">' + x[1] + ' solved assignments</a></li>').join('');
  const TOP = ['BEGC-103', 'BHDC-104', 'BEGC-107', 'BHDC-105', 'BEGE-141', 'BEGC-133', 'BHIE-143', 'BHDS-184'];
  const topItems = TOP.map(code => {
    const slug = code.toLowerCase();
    const cands = [slug + '-assignment-english.html', slug + '-assignment.html'];
    const f = cands.filter(c => fs7.existsSync(path7.join(ROOT, c)))[0];
    if (!f) return '';
    return '<li><a class="text-indigo-600 hover:underline" href="/' + f.replace(/\.html$/, '') + '">' + code + ' solved assignment 2026-27</a></li>';
  }).join('');
  const block = '<section class="max-w-7xl mx-auto px-4 sm:px-6 pb-10" data-shc-home-links="1" aria-labelledby="shc-home-links-h">'
    + '<h2 id="shc-home-links-h" class="text-xl md:text-2xl font-black uppercase italic text-slate-800 mb-4">IGNOU solved assignments by course</h2>'
    + '<div class="grid grid-cols-1 sm:grid-cols-2 gap-6">'
    + '<div><h3 class="text-sm font-black uppercase tracking-wide text-slate-700 mb-2">By programme</h3>'
    + '<ul class="grid grid-cols-1 sm:grid-cols-2 gap-y-1 text-sm">' + hubItems
    + '<li><a class="text-indigo-600 hover:underline" href="/all-courses">All IGNOU courses</a></li></ul></div>'
    + '<div><h3 class="text-sm font-black uppercase tracking-wide text-slate-700 mb-2">Most searched course codes</h3>'
    + '<ul class="grid grid-cols-1 sm:grid-cols-2 gap-y-1 text-sm">' + topItems + '</ul></div>'
    + '</div></section>\n';
  if (h.indexOf('</main>') < 0) return;
  h = h.replace('</main>', block + '</main>');
  fs7.writeFileSync(fp, h);
  console.log('SHC home links: static block added');
}

// 11) Official assignment paper, per course. The text below is read from that
// course's own assignment PDF on ignou.ac.in (the exact URL is in `src`), so it
// is unique per page and checkable by the student: printed questions, marks,
// instructions and submission deadlines. Nothing here is generated or reworded
// from another page. Add a course only after reading its PDF.
const OFFICIAL_PAPER = {
  "begc-109-assignment-english": {
    code: "BEGC-109",
    title: "British Romantic Literature",
    session: "July 2026 and January 2027 sessions",
    src: "https://www.ignou.ac.in/viewFile/SOH/assignments/BEGC-109-26-27.pdf",
    pattern: "Tutor Marked Assignment, Max Marks 100: answer any five questions, all questions carry equal marks (20 x 5 = 100). The booklet states that the assignment covers the entire course.",
    items: [
      "What do you understand by the term ‘Romanticism’? Discuss the historical and intellectual background of the British Romantic movement.",
      "Would you consider Thomas Gray and William Collins precursors of the Romantic movement? Give reasons for your answer.",
      "Compare and contrast the two ‘contrary states of the human soul’ as presented in Blake’s Songs of Innocence and Songs of Experience.",
      "Discuss Wordsworth’s views on the language of poetry and poetic diction as set out in the Preface to Lyrical Ballads.",
      "Discuss the role of the supernatural in “The Rime of the Ancient Mariner”.",
      "Critically analyse the theme of sin, suffering and redemption in “The Rime of the Ancient Mariner”.",
      "Write a critical appreciation of Shelley’s “Ode to the West Wind”."
    ]
  },
  "begc-111-assignment-english": {
    code: "BEGC-111",
    title: "Women’s Writing",
    session: "July 2026 and January 2027 sessions",
    src: "https://www.ignou.ac.in/viewFile/SOH/assignments/BEGC-111-26-27.pdf",
    pattern: "Tutor Marked Assignment, Max Marks 100, in three sections, all sections to be attempted: Section A explanation of the given passages with reference to context; Section B four questions at 10 marks each (4x10=40); Section C two questions at 20 marks each (2x20=40). The paper is based on Blocks 1 to 4.",
    items: [
      "Section A: explain the given passages with reference to context, for example the lines beginning “See how the letters move / in the eyes of the mind” and “My nights passed reciting holy verses for you”.",
      "Section B (10 marks each): how Pandita Ramabai’s early life experiences shaped her journey as a social reformer; critically evaluate Mary Wollstonecraft’s views on female education; the transformation of the wallpaper in “The Yellow Wallpaper” and how the narrator’s changing perception mirrors her mental state; how Virginia Woolf’s “The Legacy” reflects her concerns about marriage and the hidden lives of women.",
      "Section C (20 marks each): why it is important to rewrite historical and mythological narratives from women’s perspectives, with reference to Nabaneeta Deb Sen, Lakshmi Kannan and Naseem Shafaie; the portrayal of women characters in Sunlight on a Broken Column."
    ]
  },
  "begc-132-assignment-english": {
    code: "BEGC-132",
    title: "Selections from Indian Writing: Cultural Diversity",
    session: "July 2026 and January 2027 sessions",
    src: "https://www.ignou.ac.in/viewFile/SOH/assignments/BEGC-132-26-27.pdf",
    pattern: "Tutor Marked Assignment, Max Marks 100, in three sections, all sections to be attempted: Section A four passages to explain at 10 marks each (4x10=40); Section B two questions at 10 marks each (2x10=20); Section C two questions at 20 marks each (2x20=40). The paper is based on Blocks 1 to 4.",
    items: [
      "Section A (4x10=40): explain the given passages with reference to context, including lines such as “Those the masters are slaves / Their slaves are those who are not masters” and “These are the colours of destiny”.",
      "Section B (2x10=20): how a change in perspective affects the impact of a narrative, with reference to ‘Sapa Vimochanam’; the importance of oral tradition with reference to the literature of North East India.",
      "Section C (2x20=40): the relevance of Indian English literature with reference to the views of M. K. Naik and Raja Rao; the employment of secular legends and stories by medieval Bhakti and Sufi poets and the commonalities between the two movements."
    ]
  },
  'bhdc-108-assignment': {
    code: 'BHDC-108',
    title: 'भाषा विज्ञान और हिंदी भाषा',
    session: 'जुलाई 2026 और जनवरी 2027 सत्र',
    src: 'https://www.ignou.ac.in/viewFile/SOH/assignments/BHDC-108-2026-27.pdf',
    label: 'सत्रीय कार्य',
    intro: 'IGNOU के अपने सत्रीय कार्य पेपर से (नीचे लिंक): ',
    pattern: 'कुल 100 अंक, तीन खंडों में। खंड क में तीन प्रश्न (15x3=45, लगभग 750 शब्द), खंड ख में दो प्रश्न (15x2=30, लगभग 750 शब्द), खंड ग में पाँच लघु विषय (5x5=25, लगभग 250 शब्द)।',
    items: [
      'खंड क (15x3=45, लगभग 750 शब्द): आधुनिक काल में हिंदी के विकास के विविध चरणों पर प्रकाश डालिए; स्वनिम का स्वरूप स्पष्ट करते हुए स्वनिम की विशेषताएँ बताइए; संयुक्त वाक्य की रचना प्रक्रिया का विवेचन कीजिए।',
      'खंड ख (15x2=30, लगभग 750 शब्द): पश्चिमी हिन्दी की बोलियों का परिचय दीजिए; देवनागरी लिपि के संदर्भ में किए गए सुधार के प्रयासों का विस्तार से विवेचन कीजिए।',
      'खंड ग (5x5=25, लगभग 250 शब्द): भाषा और बोली; संकेत ग्रह; क्रिया विशेषण उपवाक्य; देवनागरी लिपि के गुण एवं दोष; संपर्क भाषा।'
    ],
    deadlines: 'पेपर पर छपी अंतिम तिथियाँ बिना वर्ष के: दिसंबर माह की सत्रांत परीक्षा के लिए 31 अक्टूबर और जून माह की सत्रांत परीक्षा के लिए 30 अप्रैल। सत्रीय कार्य अध्ययन केंद्र के संयोजक के पास जमा करें। पेपर में यह भी लिखा है कि परीक्षा में बैठने से पहले सत्रीय कार्य करना अनिवार्य है।',
    foot: ' उत्तर अपने हाथ से और अपने शब्दों में लिखें।',
  },
  'bpag-171-assignment-english': {
    code: 'BPAG-171',
    title: 'Disaster Management',
    session: 'July 2026 and January 2027 sessions',
    src: 'https://www.ignou.ac.in/viewFile/SOSS/assignments/BPAG-171-English-2026-27.pdf',
    pattern: 'Tutor Marked Assignment of 100 marks in three sections, all questions to be attempted: Section A 2x20=40, Section B 3x10=30, Section C 5x6=30.',
    items: [
      'Section A (2x20=40): the concepts of risk and vulnerability and their significance in disaster management; the institutional framework established under the National Disaster Management Act, 2005.',
      'Section B (3x10=30): a note on climatological disasters; the disaster management cycle and its major phases; the frameworks and methods of damage assessment.',
      'Section C (5x6=30): a note on earthquake and tsunami; heat waves and cold waves; the importance of shelter during a disaster; what is meant by climate change; the concept of Community Based Disaster Management.'
    ],
    deadlines: 'The paper prints its own last dates, and they are later than most courses: 30 April 2027 for students enrolled in July 2026 and 31 October 2027 for students enrolled in January 2027, to the Coordinator of your Study Centre.',
    foot: ' Write the answers in your own hand and in your own words; keep a copy and take a receipt from your Study Centre.',
  },
  'begc-105-assignment-english': {
    code: 'BEGC-105',
    title: 'American Literature',
    session: 'July 2026 and January 2027 sessions',
    src: 'https://www.ignou.ac.in/viewFile/SOH/assignments/BEGC-105-26-27.pdf',
    pattern: 'Tutor Marked Assignment, Max Marks 100, in three sections, all questions to be attempted: Section A reference to context, marked 5x4=20 (the paper prints four passages); Section B four questions in about 300 words each, marked 5x4=20; Section C four questions in about 600 words each, 4x15=60.',
    items: [
      'Section A (marked 5x4=20, four passages printed): explain with reference to the context - Emily Dickinson, "\u201cHope\u201d is the thing with feathers"; Walt Whitman, "O Captain! my Captain!"; Ralph Waldo Emerson, "Earth laughs in flowers, to see her boastful boys"; and "Far or forgot to me is near; shadow and sunlight are the same".',
      'Section B (about 300 words each): the use of symbols in The Scarlet Letter; a critical appreciation of "Because I could not stop for Death"; Hemingway\u2019s "iceberg" technique of narration with reference to his short stories; the beginnings of American drama and the influences that shaped its growth.',
      'Section C (about 600 words each, 4x15=60): All My Sons as a critique of the American Dream; the character of Hester Prynne and her transformation in The Scarlet Letter; the growth and development of the American short story and its prominent practitioners; the Native American experience in Sherman Alexie\u2019s poetry, with reference to the prescribed poem.'
    ],
    deadlines: 'The paper prints its own last dates: 30 March 2027 for the July 2026 batch (June examination) and 30 September 2027 for the January batch (December term end examination). Note that this course prints 30 March, not 31 March like most courses.',
    foot: ' The paper asks for a handwritten assignment in your own words; keep a copy and take a receipt from your Study Centre.',
  },
  'begc-108-assignment-english': {
    code: 'BEGC-108',
    title: 'British Literature: 18th Century',
    session: 'July 2026 and January 2027 sessions',
    src: 'https://www.ignou.ac.in/viewFile/SOH/assignments/BEGC-108-BAFEG-2026-27.pdf',
    pattern: 'Tutor Marked Assignment, Max Marks 100, in three sections, all sections to be attempted: Section A four short notes at 4x5=20; Section B five questions at 5x10=50; Section C two questions at 2x15=30. The paper is based on Blocks 1 to 4.',
    items: [
      'Section A (short notes, 4x5=20): realism in Robinson Crusoe; travel writing in the eighteenth century; Comedy of Manners; Graveyard Poetry.',
      'Section B (5x10=50): the importance of labour and self-reliance in Robinson Crusoe; Gulliver as the narrator of Gulliver\u2019s Travels; the portrayal of the Houyhnhnms and the Yahoos in Gulliver\u2019s Travels; the character of Millamant in The Way of the World; how Thomas Gray uses nature and evening imagery in Elegy Written in a Country Churchyard.',
      'Section C (2x15=30): compare Robinson Crusoe and Gulliver as travellers, and how their journeys change their understanding of themselves and the world; the themes of death, memory and human equality in Gray\u2019s Elegy Written in a Country Churchyard.'
    ],
    deadlines: 'The paper prints its own last dates: 31 March for the June examination and 30 September for the December examination.',
    foot: ' The paper asks for a handwritten assignment in your own words. IGNOU prints these same questions for July 2026 and January 2027 in the copy filed for the BA (FEG) programme; the copy filed for BA English (Hons) still carries the previous year\u2019s session heading inside, which is why the questions are quoted from the first.',
  },
  'bhic-101-assignment-english': {
    code: 'BHIC-101',
    title: 'History of India-I',
    session: 'July 2026 and January 2027 sessions',
    src: 'https://www.ignou.ac.in/viewFile/SOSS/assignments/BHIC-101-E-26-27.pdf',
    pattern: 'Tutor Marked Assignment of 100 marks in three assignments, all questions to be attempted: Assignment I two questions at 2x20=40 in about 500 words each; Assignment II three questions at 3x10=30 in about 250 words each; Assignment III five questions at 5x6=30 in about 100 words each. The paper is based on Blocks 1 to 4.',
    items: [
      'Assignment I (about 500 words each, 2x20=40): the literary and archaeological sources used in reconstructing ancient Indian history; the Neolithic revolution and the major sites of Neolithic culture in India.',
      'Assignment II (about 250 words each, 3x10=30): the changes in religion, society and economy from the pre-Vedic to the post-Vedic phase; science and technology in ancient India; Maurya administration.',
      'Assignment III (about 100 words each, 5x6=30): rock paintings; the famous Iron Age site of north India; Indian philosophy and its vision of environment; the Saptang theory; the position of women in early India.'
    ],
    deadlines: 'The paper prints its own schedule: 31 March 2027 for July 2026 session students and 30 September 2027 for January 2027 session students, to the Coordinator of your Study Centre. The assignment code is printed as BHIC-101/ASST/TMA/2026-2027.',
    foot: ' The paper asks for answers in your own words within its word limits, a receipt from your Study Centre and a copy kept for yourself. Its introductory paragraph still describes the questions as economics questions (DCQ, MCQ, SCQ), a leftover in IGNOU\u2019s own file; the questions themselves are history questions.',
  },
  'begc-101-assignment-english': {
    code: 'BEGC-101',
    title: 'Indian Classical Literature',
    session: 'July 2026 session',
    src: 'https://www.ignou.ac.in/viewFile/SOH/assignments/BEGC-101-2026.pdf',
    pattern: 'Tutor Marked Assignment, Max Marks 100, in two sections, all questions to be attempted: Section A four reference-to-context passages in about 100 words each, 4x5=20; Section B four questions in about 350 words each, 4x20=80. The paper is based on Blocks 1 to 4.',
    items: [
      'Section A (about 100 words each, 4x5=20): explain with reference to the context - "you shall be lost in his thoughts: though you goad his memory hard he shall fail to remember you"; "Today Brahmins representing all four Vedas shall consecrate you, assisted by the very priest of the Pandavas, while you are seated on the tiger skin"; the exchange between Madanika and Vasantasena ("it is my love that prompts me to inquire, and not the disposition to find faults"), and Cattan\u2019s reply beginning "Listen, holy one! One night, in the ancient city of Maturai of immaculate fame".',
      'Section B (about 350 words each, 4x20=80): the role of nature as an active participant in the development of the plot in Abhijnana Shakuntalam; Vidura\u2019s wisdom and ethical counsel in The Mahabharata, and why his warnings fail to prevent the Kurukshetra war.',
      'Section B continued: the portrayal of friendship, loyalty and sacrifice in Mrichchhakatika; and Kannagi as a symbol of justice, feminine strength and moral authority in Cilappatikaram.'
    ],
    deadlines: 'The paper prints its own last dates: 31 March for the June examination and 30 September for the December examination. The course code on the inner page is printed as "BEGC-101/2026 - 26".',
    foot: ' The paper asks for a handwritten assignment in your own words, and for a copy of the assignment and a receipt from your Study Centre when you submit it.',
  },
  'begc-106-assignment-english': {
    code: 'BEGC-106',
    title: 'Popular Literature',
    session: 'July 2026 session',
    src: 'https://www.ignou.ac.in/viewFile/SOH/assignments/BEGC-106-2026.pdf',
    pattern: 'Tutor Marked Assignment, Max Marks 100, in two sections, all questions to be attempted: Section A four short notes in about 100 words each, 4x5=20; Section B four questions in about 300 words each, printed as 16x5=80 even though the paper prints four questions. The paper is based on Blocks 1 to 4.',
    items: [
      'Section A (short notes, about 100 words each, 4x5=20): Mass Culture and Popular Culture; Fairy Tales in Children\u2019s Literature; The Unreliable Narrator; Graphic Memoir.',
      'Section B (about 300 words each, printed as 16x5=80): the relationship between popular literature and the literary canon, with examples from the course; Alice\u2019s journey of identity and self-discovery in Through the Looking-Glass.',
      'Section B continued: how Agatha Christie creates suspense and misdirection in The Murder of Roger Ackroyd; and Bhimayana as a graphic narrative that combines visual storytelling with social protest.'
    ],
    deadlines: 'The paper prints its own last dates: 31 March for the June TEE and 30 September for the December TEE.',
    foot: ' The paper asks for a handwritten assignment in your own words, and for a copy of the assignment and a receipt from your Study Centre when you submit it.',
  },
  'bpsc-105-assignment-english': {
    code: 'BPSC-105',
    title: 'Introduction to Comparative Government and Politics',
    session: 'July 2026 and January 2027 sessions',
    src: 'https://www.ignou.ac.in/viewFile/SOSS/assignments/BPSC-105-E-26-27.pdf',
    pattern: 'Tutor Marked Assignment of 100 marks in three assignments, all questions to be attempted: Assignment I 2x20=40 (about 500 words each), Assignment II 3x10=30 (about 250 words each), Assignment III 5x6=30 (about 100 words each).',
    items: [
      'Assignment I (2x20=40, about 500 words): the comparative method and the principal strategies of comparison, and their utility in political analysis; capitalism and liberal democracy compared with socialism and the working of the socialist state.',
      'Assignment II (3x10=30, about 250 words): the main features of the systems approach in comparative politics; decolonisation and the emergence of the state in the developing world; parliamentary supremacy and the rule of law in the United Kingdom.',
      'Assignment III (5x6=30, about 100 words): nature, scope and utility of the comparative study of politics; the institutional approach; dependency and development in Brazil; federalism in Brazil and Nigeria; the role of the Communist Party in China.'
    ],
    deadlines: 'The paper prints its own last dates: 31 March 2027 for the July 2026 session and 30 September 2027 for the January 2027 session, submitted to the Coordinator of the Study Centre allotted to you.',
    foot: ' Write the answers in your own hand and in your own words; keep a copy and take a receipt from your Study Centre.',
  },
  'bhic-110-assignment-english': {
    code: 'BHIC-110',
    title: 'History of India: 1757-1857',
    session: 'July 2026 and January 2027 sessions',
    src: 'https://www.ignou.ac.in/viewFile/SOSS/assignments/BHIC-110-E-26-27.pdf',
    pattern: 'Tutor Marked Assignment of 100 marks in three sections, all questions to be attempted: Assignment I 2x20=40 (about 500 words each), Assignment II 3x10=30 (about 250 words each), Assignment III 5x6=30 (about 100 words each).',
    items: [
      'Assignment I (2x20=40, about 500 words): the impact of the commercialisation of agriculture; the differences between the Orientalists and the Utilitarians.',
      'Assignment II (3x10=30, about 250 words): whether the Ryotwari System succeeded in its objectives; what deindustrialisation is, in the colonial context; the causes of the Revolt of 1857.',
      'Assignment III (5x6=30, about 100 words): the rise of the novel; the Mahalwari Settlement; Halipratha; city and countryside in the 19th century; the beginnings of indentured labour.'
    ],
    deadlines: 'The paper prints its own last dates: 31st March 2027 for July 2026 students and 30th September 2027 for January 2027 students, to the Coordinator of your Study Centre. It also notes your Regional Centre may allow online submission, to be checked on that Centre\'s website.',
    foot: ' Write the answers in your own hand and in your own words; keep a copy and take a receipt from your Study Centre.',
  },
  'mpse-003-assignment': {
    code: 'MPSE-003',
    title: 'पाश्चात्य राजनीतिक चिंतन (प्लेटो से मार्क्स तक)',
    session: 'जुलाई 2026 तथा जनवरी 2027 सत्र',
    src: 'https://www.ignou.ac.in/viewFile/SOSS/assignments/MPSE-003-HINDI-2026-27.pdf',
    label: 'सत्रीय कार्य',
    intro: 'IGNOU के अपने सत्रीय कार्य पेपर से (नीचे लिंक): ',
    pattern: 'कुल 100 अंक। पाँच प्रश्नों के उत्तर दीजिए, प्रत्येक खंड से कम से कम दो प्रश्न चुनिए। प्रत्येक उत्तर लगभग 500 शब्दों में, प्रत्येक प्रश्न 20 अंक का (5x20=100)।',
    items: [
      'खंड I, प्रश्न 1-4 (प्रत्येक 20 अंक, लगभग 500 शब्द): प्लेटो के राजनीतिक दर्शन का मूल्यांकन कीजिए और पाश्चात्य राजनीतिक चिंतन में प्लेटो का क्या योगदान है? "Aristotle is a status-quoist" इस कथन के आलोक में क्रांति के संबंध में अरस्तू के विचारों की परीक्षा कीजिए; आस्था (Faith) और तर्क (Reason) के बीच संबंधों पर संत थॉमस एक्विनास के विचार क्या थे? मैकियावेली द्वारा प्रतिपादित शासन के विभिन्न स्वरूपों का वर्गीकरण व्याख्या कीजिए।',
      'खंड I, प्रश्न 5 (लगभग 250 शब्दों में संक्षिप्त टिप्पणियाँ): थॉमस हॉब्स का सामाजिक अनुबंध; जॉन लॉक की प्राकृतिक अवस्था और प्राकृतिक अधिकार।',
      'खंड II, प्रश्न 6-10 (प्रत्येक 20 अंक): रूसो की सामान्य इच्छा (General Will) की प्रकृति और प्रमुख विशेषताओं की परीक्षा; नागरिकता और लोकतंत्र के संबंध में बर्क के विचारों पर संक्षिप्त टिप्पणी; उपयुक्त उदाहरणों सहित कांट की "निरपेक्ष आदेश" (Categorical Imperative) की अवधारणा की व्याख्या; "अब तक के विद्यमान समाज का इतिहास वर्ग संघर्ष का इतिहास रहा है" कथन की व्याख्या एवं विवेचना; संक्षिप्त टिप्पणियाँ (लगभग 250 शब्द) - लोकतांत्रिक सरकार और कल्याणकारी राज्य के संबंध में बेंथम के विचार; "राज्य पृथ्वी पर ईश्वर की पदयात्रा है" (The State is the March of God on Earth)।'
    ],
    deadlines: 'पेपर पर छपी अंतिम तिथियाँ: जुलाई 2026 सत्र के लिए 31 मार्च 2027, और जनवरी 2027 सत्र के लिए 30 सितंबर 2027। असाइनमेंट अपने अध्ययन केंद्र के समन्वयक को जमा करें, रसीद लें और एक प्रति अपने पास रखें।',
    foot: ' उत्तर अपने हाथ से और अपने शब्दों में लिखें।',
  },
  'bpsc-103-assignment': {
    code: 'BPSC-103',
    title: 'राजनीतिक सिद्धांत - अवधारणाएँ एवं बहसें',
    session: 'जुलाई 2026 तथा जनवरी 2027 सत्र',
    src: 'https://www.ignou.ac.in/viewFile/SOSS/assignments/BPSC-103-E-H-26-27.pdf',
    label: 'सत्रीय कार्य',
    intro: 'IGNOU के अपने सत्रीय कार्य पेपर से (नीचे लिंक): ',
    pattern: 'कुल 100 अंक, तीन असाइनमेंट में। सभी प्रश्नों के उत्तर दीजिए: असाइनमेंट I में दो प्रश्न (2x20=40, लगभग 500 शब्द), असाइनमेंट II में तीन प्रश्न (3x10=30, लगभग 250 शब्द), असाइनमेंट III में पाँच लघु प्रश्न (5x6=30, लगभग 100 शब्द)।',
    items: [
      'असाइनमेंट I (2x20=40, लगभग 500 शब्द): स्वतंत्रता की सकारात्मक और नकारात्मक अवधारणाओं के बीच अंतर स्पष्ट कीजिए। अलगाव (Alienation) को परिभाषित कीजिए तथा चर्चा कीजिए कि यह वस्तु-पूजा (Fetishism) और वस्तुकरण (Objectification) से किस प्रकार भिन्न है।',
      'असाइनमेंट II (3x10=30, लगभग 250 शब्द): जॉन रॉल्स की स्वतंत्रता संबंधी अवधारणा क्या है? नॉजिक के अनुसार, समतावादी समाज किस प्रकार लोगों को उनके आत्मसम्मान से वंचित करता है? स्पष्ट कीजिए। चर्चा कीजिए कि योग्यता (Merit) और अधिकार-प्राप्ति (Entitlement), पात्रता अथवा अपने कर्मों के अनुरूप प्राप्ति (Desert) से किस प्रकार भिन्न हैं।',
      'असाइनमेंट III (5x6=30, लगभग 100 शब्द): सामाजिक न्याय (Social Justice)। जलवायु परिवर्तन (Climate Change)। राजनीतिक दायित्व (Political Obligation)। सविनय अवज्ञा (Civil Disobedience)। सहिष्णुता (Tolerance)।'
    ],
    deadlines: 'पेपर पर छपी अंतिम तिथियाँ: जुलाई 2026 सत्र के लिए 31 मार्च 2027, और जनवरी 2027 सत्र के लिए 30 सितंबर 2027। असाइनमेंट अपने अध्ययन केंद्र के समन्वयक को जमा करें।',
    foot: ' उत्तर अपने हाथ से और अपने शब्दों में लिखें; सत्रीय कार्य की एक प्रति अपने पास रखें और अध्ययन केंद्र से रसीद लें।',
  },
  'begc-103-assignment-english': {
    code: 'BEGC-103',
    title: 'Indian Writing in English',
    session: 'July 2026 and January 2027 sessions',
    src: 'https://www.ignou.ac.in/viewFile/SOH/assignments/BEGC-103-2026-27.pdf',
    pattern: 'Tutor Marked Assignment of 100 marks, based on Blocks 1 to 4. The paper prints eight questions and says: Answer any five questions. All questions carry equal marks. Each question is worth 20 marks.',
    items: [
      "In what ways does the tiger's interactions with other characters reflect their internal conflicts in 'A Tiger for Malgudi'? (20)",
      "Analyze the character of Raja in 'The Binding Vine'. How does the author portray her complexities and inner conflicts? (20)",
      "Explain the significance of the title 'The Other Women' in the context of the short story by Dina Mehta. (20)",
      'Compare and contrast the writing styles of Kamala Das, A K Ramanujan, and Nissim Ezekiel. How do their unique styles contribute to the realm of Indian English poetry? (20)',
      "Discuss the role of tradition and modernity in 'Swimming Lessons' by Rohinton Mistry. How do these themes shape the narrative and character development? (20)",
      "Explain the use of symbolism in 'The Lost Child' by Mulk Raj Anand. How does the author enhance the narrative through symbolic elements? (20)",
      'Identify and discuss the recurring motifs in the poetry of Sarojini Naidu. How do these motifs contribute to the thematic depth of her works? (20)',
      "Explain the theme of women empowerment as depicted in 'The Binding Vine'. (20)"
    ],
    deadlines: 'For the June Term End Examination the last date printed is 30 April; for the December examination it is 31 October.'
  },
  'begc-107-assignment-english': {
    code: 'BEGC-107',
    title: 'British Poetry and Drama - 17th and 18th Century',
    session: 'July 2026 and January 2027 sessions',
    src: 'https://www.ignou.ac.in/viewFile/SOH/assignments/BEGC-107-26-27.pdf',
    pattern: 'Tutor Marked Assignment of 100 marks based on Blocks 1 to 4, in three sections: Section A short notes on any four of five topics at 5 marks each (20), Section B any five of six questions at 10 marks each (50), Section C both questions at 15 marks each (30).',
    items: [
      'Section A, short notes (5 marks each, any four): Marlowian tragedy; John Webster\'s satire; the Augustan Age; pastoral poetry; the Cardinal in The Duchess of Malfi.',
      'Section B (10 marks each, any five): themes of power and corruption in The Duchess of Malfi; compare Milton\'s L\'Allegro and Il Penseroso; the central arguments of Pope\'s An Essay on Criticism; poetic diction in Mac Flecknoe; central features of Jacobean drama; the characters of Belinda and Clarissa in The Rape of the Lock.',
      'Section C (15 marks each, both): comment on Lycidas as a pastoral elegy; compare the mock-heroic elements in Mac Flecknoe and The Rape of the Lock.'
    ],
    deadlines: 'The paper prints its own last dates: 31 March for the TEE July session and 30 September for the TEE January session, plus the usual instruction to keep a copy and take a receipt from your study centre.'
  },
  'bege-141-assignment-english': {
    code: 'BEGE-141',
    title: 'Understanding Prose',
    session: 'July 2026 and January 2027 sessions',
    src: 'https://www.ignou.ac.in/viewFile/SOH/assignments/BEGE-141-26-27.pdf',
    pattern: 'BAG elective of 100 marks based on Blocks 1 to 4. The paper says to answer all questions: Section A four short notes in about 200 words each at 5 marks (20), Section B four answers in about 350 words each at 7.5 marks (30), Section C five answers in about 600 words each at 10 marks (50).',
    items: [
      'Section A, short notes in about 200 words (4 x 5 = 20): the difference between image and symbol; characteristics of expository prose; the travelogue; personification.',
      'Section B, in about 350 words (4 x 7.5 = 30): how the idea of England is built in the colonised mind and causes a crisis of identity in Jamaica Kincaid\'s "On Seeing England for the First Time"; the significance of the subtitle "To Whom Shall I Tell My Grief?" in Chekhov\'s story; how Bill Aitken turns a railway journey into an exploration of India; Anne Frank as a child, a diarist and a witness to history.',
      'Section C, in about 600 words (5 x 10 = 50): "Shooting an Elephant" as an expository essay without the argumentative mode; Gandhi\'s journey toward self-knowledge in his autobiography; Margaret Laurence\'s simple but forceful style; "Mother" as a strong, idealistic and uncompromising woman; "The Quest of Man" as a philosophical letter addressed to Indira Gandhi.'
    ],
    deadlines: 'IGNOU\'s standard instruction applies: submit before the Term End Examination, keep a copy and take a receipt from your study centre.'
  },
  'bhie-143-assignment-english': {
    code: 'BHIE-143',
    title: 'History of Environment',
    session: '2026-27 (assignment code BHIE-143/ASST/TMA/2026-27)',
    src: 'https://www.ignou.ac.in/viewFile/SOSS/assignments/BHIE-143-26-27-E.pdf',
    pattern: 'Tutor Marked Assignment of 100 marks in three sections, all questions to be answered: Section 1 two answers in about 500 words at 20 marks each (40), Section 2 three answers in about 250 words at 10 marks each (30), Section 3 five short notes in about 100 words at 6 marks each (30).',
    items: [
      'Section 1, about 500 words each (20 x 2): what you understand by the term "Ecofeminism", with particular reference to ecofeminism in the Indian context; the role NGOs and environmental movements have played in India in protecting the environment.',
      'Section 2, about 250 words each (10 x 3): the man-environment relationship, interaction and interface during medieval India; define "Green Imperialism" and assess the attitude of European colonialism towards it; how environmental elements such as forests and lakes are envisioned in Indian philosophy.',
      'Section 3, short notes in about 100 words each (6 x 5): environmental history; the role of water resources in river-valley civilizations during ancient India; animal hunting under the East India Company; biodiversity and environmental protection; the Tinai concept during the Sangam age.'
    ],
    deadlines: 'The paper repeats IGNOU\'s standard instruction: submit through your study centre by the date fixed for your session, keep a copy of the assignment and insist on the study centre returning your evaluated script.'
  },
  'bhdc-104-assignment': {
    code: 'BHDC-104',
    title: 'आधुनिक हिंदी कविता (छायावाद तक)',
    session: 'जुलाई 2026 तथा जनवरी 2027 सत्र',
    src: 'https://www.ignou.ac.in/viewFile/SOH/assignments/BHDC-104-BAHDH-2026.pdf',
    label: 'सत्रीय कार्य',
    intro: 'IGNOU के अपने सत्रीय कार्य पेपर से (नीचे लिंक): ',
    pattern: 'कुल 100 अंक, तीन खंडों में। नोट: सभी प्रश्नों के उत्तर दीजिए। खंड क में चार पद्यांशों की ससंदर्भ व्याख्या (10x4=40), खंड ख में चार प्रश्न लगभग 500 शब्दों में (10x4=40), खंड ग में चार प्रश्न लगभग 200 शब्दों में (5x4=20)।',
    items: [
      'खंड क (10x4=40), ससंदर्भ व्याख्या: पेपर में चार पद्यांश दिए गए हैं और हर एक की व्याख्या करनी है। पहला पद्यांश "अति ही सरल पंथ यह सुधो छल नहिं जाके माही..." से शुरू होता है, दूसरा "दिवसावसान का समय / मेघमय आसमान से उतर रही है..." से, तीसरा "मौन निमंत्रण / स्तब्ध ज्योत्स्ना में जब संसार..." से और चौथा "मैं क्षितिज मैं क्षितिज-भृकुटि पर घिर घूमिल..." से।',
      'खंड ख (10x4=40, लगभग 500 शब्द): भारतेंदु का काव्य अलंकारों की भाषा से मुक्त है। कैसे? स्पष्ट कीजिए। द्विवेदी युगीन काव्य की साहित्यिक प्रवृत्तियों पर विचार कीजिए। मैथिलीशरण गुप्त के काव्य में व्यक्त युगीन संदर्भ पर प्रकाश डालिए। रामनरेश त्रिपाठी के जीवन, व्यक्तित्व और रचना संसार का परिचय दीजिए।',
      'खंड ग (5x4=20, लगभग 200 शब्द): छायावाद की अंतर्वस्तु पर संक्षेप में विचार कीजिए। जयशंकर प्रसाद के काव्य की प्रमुख विशेषताओं को रेखांकित कीजिए। पंत जी के काव्य की अंतर्वस्तु पर संक्षेप में प्रकाश डालिए। महादेवी के काव्य पर संक्षेप में विचार कीजिए।'
    ],
    deadlines: 'पेपर पर छपी अंतिम तिथियाँ: जुलाई 2026 सत्र के लिए 31 मार्च 2027 (जून 2027 सत्रांत परीक्षा), और जनवरी 2027 सत्र के लिए 30 सितंबर 2027 (दिसंबर 2027 सत्रांत परीक्षा)।',
    foot: ' उत्तर अपने हाथ से और अपने शब्दों में लिखें; सत्रीय कार्य की एक प्रति अपने पास रखें और अध्ययन केंद्र से रसीद लें।',
  },
  'bhdc-105-assignment': {
    code: 'BHDC-105',
    title: 'छायावादोत्तर हिंदी कविता',
    session: 'जुलाई 2026 तथा जनवरी 2027 सत्र',
    src: 'https://www.ignou.ac.in/viewFile/SOH/assignments/BHDC-105-BAHDH-2026-27.pdf',
    label: 'सत्रीय कार्य',
    intro: 'IGNOU के अपने सत्रीय कार्य पेपर से (नीचे लिंक): ',
    pattern: 'कुल 100 अंक, तीन खंडों में। नोट: सभी प्रश्नों के उत्तर दीजिए। खंड क में चार पद्यांशों की ससंदर्भ व्याख्या (10x4=40), खंड ख में चार प्रश्न लगभग 500 शब्दों में (10x4=40), खंड ग में चार प्रश्न लगभग 200 शब्दों में (5x4=20)।',
    items: [
      'खंड क (10x4=40), ससंदर्भ व्याख्या: पेपर में चार पद्यांश दिए गए हैं, हर एक 10 अंक का। पहला "कई दिनों तक चूल्हा रोया, चक्की रही उदास..." से शुरू होता है, दूसरा "मैं न वह जो स्वप्न पर केवल सही करते..." से, तीसरा "यह दीप अकेला स्नेहभरा..." से और चौथा "चौड़ी सड़क गली पतली थी..." से।',
      'खंड ख (10x4=40, लगभग 500 शब्द): प्रगतिवाद के अभिव्यंजना शिल्प पर प्रकाश डालिए। नयी कविता की प्रमुख प्रवृत्तियों पर विचार कीजिए। समकालीन कविता की शिल्पगत प्रवृत्तियों को रेखांकित कीजिए। नागार्जुन के काव्य में व्यक्त राजनीतिक व्यंग्य पर प्रकाश डालिए।',
      'खंड ग (5x4=20, लगभग 200 शब्द): दिनकर के काव्य में राष्ट्रीय चेतना; अज्ञेय की काव्य संवेदना; केदारनाथ सिंह की कविता "बाघ" का विश्लेषण; सर्वेश्वरदयाल सक्सेना की कविताओं पर राजनीतिक विचारधाराओं का प्रभाव।'
    ],
    deadlines: 'पेपर पर छपी अंतिम तिथियाँ: जुलाई 2026 सत्र के लिए 31 मार्च 2027 (जून 2027 सत्रांत परीक्षा), और जनवरी 2027 सत्र के लिए 30 सितंबर 2027 (दिसंबर 2027 सत्रांत परीक्षा)।',
    foot: ' उत्तर अपने हाथ से और अपने शब्दों में लिखें; सत्रीय कार्य की एक प्रति अपने पास रखें और अध्ययन केंद्र से रसीद लें।',
  },
  'bhds-184-assignment': {
    code: 'BHDS-184',
    title: 'रेडियो लेखन',
    session: 'जुलाई 2026 तथा जनवरी 2027 सत्र',
    src: 'https://www.ignou.ac.in/viewFile/SOH/assignments/BHDS-184-2026-HINDI.pdf',
    label: 'सत्रीय कार्य',
    intro: 'IGNOU के अपने सत्रीय कार्य पेपर से (नीचे लिंक): ',
    pattern: 'कुल 100 अंक, तीन खंडों में। नोट: सभी प्रश्न अनिवार्य हैं। खंड क में दो प्रश्न लगभग 800 शब्दों में (20x2=40), खंड ख में चार प्रश्न लगभग 400 शब्दों में (10x4=40), खंड ग में चार टिप्पणियाँ 200 शब्दों में (5x4=20)।',
    items: [
      'खंड क (20x2=40, लगभग 800 शब्द): आकाशवाणी की नई सेवाओं के बारे में आप क्या जानते हैं? स्पष्ट कीजिए। रेडियो समाचार की संरचना और महत्त्व पर सोदाहरण प्रकाश डालिए।',
      'खंड ख (10x4=40, लगभग 400 शब्द): उद्घोषणा में किन-किन बातों का ध्यान रखना आवश्यक है, उदाहरण के साथ; रेडियो वार्ता के लिए 500 शब्दों में स्क्रिप्ट; भेंटवार्ता के समय किन सावधानियों का ध्यान रखना आवश्यक होता है, सोदाहरण; किसी सांस्कृतिक कार्यक्रम के लिए 500 शब्दों में कमेंट्री की स्क्रिप्ट।',
      'खंड ग (5x4=20, 200 शब्द): चार टिप्पणियाँ - रेडियो रूपक; डॉक्यूमेंट्री; कंपीयरिंग; रेडियो पत्रिका।'
    ],
    deadlines: 'पेपर पर छपी अंतिम तिथियाँ: जुलाई 2026 सत्र के लिए 31 मार्च 2027, और जनवरी 2027 सत्र के लिए 30 सितंबर 2027।',
    foot: ' उत्तर अपने हाथ से और अपने शब्दों में लिखें; सत्रीय कार्य की एक प्रति अपने पास रखें और अध्ययन केंद्र से रसीद लें।',
  },
  'begc-131-assignment-english': {
    code: 'BEGC-131',
    title: 'Individual and Society',
    session: 'July 2026 and January 2027 sessions',
    src: 'https://www.ignou.ac.in/viewFile/SOH/assignments/BEGC-131-26-27.pdf',
    pattern: 'Tutor Marked Assignment of 100 marks in three sections, all sections to be attempted: Section A 20 marks (reading comprehension 5x2=10 and a vocabulary matching exercise 5x2=10), Section B 3x10=30 (speech, dialogue, report), Section C 50 marks (email 10, essay 20, letter 20).',
    items: [
      'Section A, question 1 (5x2=10): read the passage on travel and responsible tourism, then answer five questions - how travel helps us understand other ways of life; two problems caused by excessive tourism; what responsible tourism means; how travel teaches adaptability; a suitable title for the passage.',
      'Section A, question 2 (5x2=10): match five words with their meanings - perspective, customs, resources, adaptability, responsible, against a particular way of looking at something, traditions and accepted practices, useful materials or supplies, ability to adjust to change, acting with care and awareness.',
      'Section B (3x10=30): a speech on "Small Steps towards a Healthy Lifestyle"; a dialogue between two friends planning an affordable holiday together; a report on a cultural festival organised in your institution or locality.',
      'Section C (10+20+20=50): an email to a tourist information centre asking about accommodation and local transport; an essay on "Cultural Diversity Makes Society Richer"; a letter to a friend recovering from an illness suggesting simple ways to regain health and fitness.'
    ],
    deadlines: 'The paper prints its own last dates without years: 31st March for the June examination and 30th September for the December examination, plus the instruction to submit before the Term End Examination, keep a copy and take a receipt from your Study Centre.',
  },
  'begc-133-assignment-english': {
    code: 'BEGC-133',
    title: 'British Literature (BAG third semester)',
    session: 'July 2026 and January 2027 sessions',
    src: 'https://www.ignou.ac.in/viewFile/SOH/assignments/BEGC-133-26-27.pdf',
    pattern: 'The paper says to answer all questions, in four sections, for a total of 100 marks: Section A 4 passages of 10 marks each, Section B 4 short notes of 5 marks each, Section C 2 short essays of 10 marks each, and Section D one essay of 20 marks.',
    items: [
      'Section A, explain with reference to the context (10 x 4 = 40): the "Is this a dagger, which I see before me" soliloquy from Macbeth; Lady Macbeth\'s "Out, damned spot!" sleepwalking speech; Raina\'s speech in Shaw\'s Arms and the Man about heroic ideas and the opera at Bucharest; and Arthur\'s "For now I see the true old times are dead" speech from Tennyson\'s Morte d\'Arthur.',
      'Section B, short notes (5 x 4 = 20): the porter scene in Macbeth; the significance of the title Far From the Madding Crowd; the influence of Ibsen on Bernard Shaw\'s dramatic work; the central themes of Tennyson\'s Morte d\'Arthur.',
      'Section C, short essays (10 x 2 = 20): the significance of the literary landscape of Wessex in Hardy\'s novels and the role of Nature in Far from the Madding Crowd; the allegorical significance of Tennyson\'s Morte d\'Arthur.',
      'Section D (20): "Shakespeare skillfully employs soliloquys in his play Macbeth to explore the inner workings of the minds of his characters and to understand their intentions." Discuss.'
    ],
    deadlines: 'The paper prints its own last dates: 31 March for the June examination and 30 September for the December examination, plus the instruction to submit before the Term End Examination and take a receipt from your study centre.'
  }
};

// 11) Course structure from IGNOU's own eGyankosh listing: blocks and the units inside
// them, so the page carries the real course shape instead of a template. Data is per
// course and comes from the eGyankosh community page; nothing here is generated prose.
const EGY_COURSES = JSON.parse(require('fs').readFileSync(require('path').join(ROOT, 'egy-courses.json'), 'utf8'));

function addCourseStructure() {
  const fs9 = require('fs');
  const path9 = require('path');
  let done = 0;
  for (const slug of Object.keys(EGY_COURSES)) {
    const d = EGY_COURSES[slug];
    const fp = path9.join(ROOT, slug + '.html');
    if (!fs9.existsSync(fp)) continue;
    let h = fs9.readFileSync(fp, 'utf8');
    const marker = h.indexOf('data-shc-structure');
    if (marker >= 0) {
      const bs = h.lastIndexOf('<section', marker);
      const be = h.indexOf('</section>', marker);
      if (bs >= 0 && be > bs) h = h.slice(0, bs) + h.slice(be + '</section>'.length).replace(/^\n/, '');
    }
    const anchor = h.indexOf('<section id="buy"') >= 0 ? h.indexOf('<section id="buy"') : h.indexOf('</main>');
    if (anchor < 0) continue;
    const tidy = (x) => String(x).replace(/\s+/g, ' ').trim();
    const cards = d.blocks.map(b => '<div class="bg-white rounded-2xl border p-5"><h3 class="font-extrabold text-slate-900 mb-2">' + tidy(b.name) + '</h3>'
      + (b.units.length ? '<ul class="text-sm text-slate-600 list-disc pl-5 space-y-1">' + b.units.map(u => '<li>' + tidy(u) + '</li>').join('') + '</ul>' : '')
      + '</div>').join('');
    const nB = d.blocks.length;
    const unitCount = d.blocks.reduce((n, b) => n + b.units.length, 0);
    const blockWord = nB === 1 ? ' block' : ' blocks';
    const src = '<a class="text-[#d32f2f] font-bold" href="' + (d.href.indexOf('http') === 0 ? d.href : 'https://egyankosh.ac.in' + d.href) + '" rel="nofollow noopener" target="_blank">eGyankosh listing for ' + d.code + '</a>';
    const provenance = d.translated
      ? 'The block and unit titles below are translated from IGNOU\'s Hindi eGyankosh listing for ' + d.code + '.'
      : 'The block and unit titles below are IGNOU\'s own, taken from the ' + src + '.';
    const lead = 'IGNOU publishes ' + d.code + ' ' + d.title + ' as ' + nB + blockWord
      + (unitCount ? ', with ' + unitCount + (unitCount === 1 ? ' unit' : ' units') + ' across them' : '') + '. '
      + (unitCount ? provenance : 'The block titles below are IGNOU\'s own, taken from the ' + src + '.')
      + (unitCount ? ' Units are listed in the order IGNOU numbers them,' : '') + ' and the blocks run in the order the course is meant to be studied.';
    // A short, factual summary built only from this page's own block and unit list, so a
    // student can see what the paper covers before deciding. Rolled out to ten pages first.
    const SUMMARY_SLUGS = new Set(['begc-132-assignment-english', 'bcoc-131-assignment-english', 'bcoc-132-assignment-english', 'bcoc-136-assignment', 'bcoe-141-assignment-english', 'bcog-171-assignment-english', 'bcos-183-assignment-english', 'bcos-184-assignment-english', 'bcos-186-assignment-english', 'becc-101-assignment-english']);
    let summary = '';
    if (nB > 0) { // all structure pages carry the summary
      const first = d.blocks[0];
      const last = d.blocks[nB - 1];
      const firstUnit = first.units[0];
      const lastUnit = last.units[last.units.length - 1];
      const biggest = d.blocks.slice().sort((a, b) => b.units.length - a.units.length)[0];
      const items = [];
      items.push('Opens with ' + tidy(first.name) + (firstUnit ? ', starting at ' + tidy(firstUnit) : '') + '.');
      // Some listings reuse the same block title twice (BHDA-101 has Block-1 and Block-4
      // with the same title). "Opens with X, ends with X" reads like a mistake, so the
      // closing line is dropped when the titles match once the block number is removed.
      const blockTitle = (x) => tidy(x).replace(/^Block[-\s]*\d+\s*/i, '');
      if (nB > 1 && blockTitle(last.name) !== blockTitle(first.name)) items.push('Ends with ' + tidy(last.name) + (lastUnit ? ', finishing at ' + tidy(lastUnit) : '') + '.');
      if (biggest && biggest.units.length > 1) items.push('The largest block is ' + tidy(biggest.name) + ', with ' + biggest.units.length + ' units.');
      items.push('Check this list against your question paper before you buy, so you know what the paper covers.');
      summary = '<ul class="text-sm text-slate-700 mb-5 space-y-1 list-disc pl-5">' + items.map(x => '<li>' + x + '</li>').join('') + '</ul>';
    }
    const block = '<section class="max-w-6xl mx-auto px-4 py-8" data-shc-structure="1" aria-labelledby="shc-structure-h">'
      + '<h2 id="shc-structure-h" class="text-2xl font-black uppercase italic text-slate-800 mb-3">' + d.code + ' course structure: blocks and units</h2>'
      + '<p class="text-sm text-slate-600 mb-4">' + lead + '</p>'
      + summary
      + '<div class="grid gap-4 sm:grid-cols-2">' + cards + '</div>'
      + '</section>';
    h = h.slice(0, anchor) + block + h.slice(anchor);
    fs9.writeFileSync(fp, h);
    done++;
  }
  console.log('SHC course structure: added to ' + done + ' pages');
}

function addOfficialPaper() {
  const fs8 = require('fs');
  const path8 = require('path');
  for (const slug of Object.keys(OFFICIAL_PAPER)) {
    const d = OFFICIAL_PAPER[slug];
    const fp = path8.join(ROOT, slug + '.html');
    if (!fs8.existsSync(fp)) { console.log('SHC official paper: no page for ' + slug); continue; }
    let h = fs8.readFileSync(fp, 'utf8');
    // Replace a block written by an earlier version of this map, so a corrected
    // paper (session, dates, questions) always wins over what is on the page.
    const marker = h.indexOf('data-shc-official-paper');
    if (marker >= 0) {
      const bs = h.lastIndexOf('<section', marker);
      const be = h.indexOf('</section>', marker);
      if (bs >= 0 && be > bs) h = h.slice(0, bs) + h.slice(be + '</section>'.length).replace(/^\n/, '');
    }
    if (h.indexOf('<section id="buy"') < 0) { console.log('SHC official paper: no anchor on ' + slug); continue; }
    const items = d.items.map(q => '<li class="mb-2">' + q + '</li>').join('');
    const block = '<section class="max-w-6xl mx-auto px-4 py-8" data-shc-official-paper="1" aria-labelledby="shc-paper-h">'
      + '<h2 id="shc-paper-h" class="text-2xl font-black uppercase italic text-slate-800 mb-3">' + d.code + ' ' + (d.label || 'official assignment paper') + ' (' + d.session + ')</h2>'
      + '<p class="text-sm text-slate-600 mb-2">' + (d.intro || ('Printed on IGNOU\'s own assignment PDF for ' + d.code + ' ' + d.title + '. ')) + d.pattern + '</p>'
      + '<ol class="list-decimal pl-6 text-sm text-slate-700 mb-3">' + items + '</ol>'
      // Not every paper entry has a deadlines line; without the fallback the page printed
      // the literal word undefined in front of the handwritten-answer note.
      + '<p class="text-sm text-slate-600 mb-2">' + (d.deadlines || '') + (d.foot || ' Write the answers in your own hand: IGNOU asks for a handwritten assignment in your own words, and a copy kept with you plus a receipt from the study centre.') + '</p>'
      + '<p class="text-sm"><a class="text-indigo-600 hover:underline" href="' + d.src + '" rel="nofollow noopener" target="_blank">Official ' + d.code + ' assignment PDF on ignou.ac.in</a></p>'
      + '</section>\n';
    h = h.replace('<section id="buy"', block + '<section id="buy"');
    fs8.writeFileSync(fp, h);
    console.log('SHC official paper: added to ' + slug);
  }
}

// 12) Correct claims that misattribute the site's own numbers to IGNOU's printed
// paper. Each entry was checked against that course's official assignment PDF
// (linked in the official-paper block). Kept as exact-string fixes so nothing
// else on the page changes. Idempotent: a page with the fixed text is skipped.
const PAPER_CLAIM_FIXES = {
  // BEGC-108: the page described the sold PDF as a 2025-26 paper, so the buy
  // card showed last year's session next to the price while the official-paper
  // block above it quoted IGNOU's July 2026 / January 2027 paper. The questions
  // are identical in both printings (checked on 2026-12-11), so the card now
  // names the session the questions belong to and the cover note moves into the
  // body, where the explanation already sits.
  'begc-108-assignment-english': [
    ['BEGC-108 Solved Assignment English Medium 2025-26 as printed on the PDF cover | British Literature: 18th Century',
     'BEGC-108 Solved Assignment English Medium 2026-27 | British Literature: 18th Century'],
    ["BEGC-108 British Literature: 18th Century solved assignment 2025-26 as printed on the PDF cover, English medium: typed PDF, Rs 25. Source year note: the cover of this PDF prints the July 2025 and January 2026 sessions, not 2026-27. Check the current session with your study centre before relying on it. Preview of the first 3 pages included. For study and reference.",
     "BEGC-108 British Literature: 18th Century solved assignment 2026-27, English medium: typed PDF, Rs 25. The questions are IGNOU's July 2026 and January 2027 paper; this PDF's own cover prints the earlier July 2025 and January 2026 sessions, and IGNOU's 2026-27 paper carries the same questions. Preview of the first 3 pages included. For study and reference."],
    ['BEGC-108 2025-26 as printed on the PDF cover', 'BEGC-108 2026-27'],
    ['Solved IGNOU BEGC-108 assignment for 2025-26 as printed on the PDF cover in English medium: study and reference material.',
     'Solved IGNOU BEGC-108 assignment for the 2026-27 paper in English medium: study and reference material.'],
    ['IGNOU &bull; English medium &bull; Solved assignment 2025-26 as printed on the PDF cover',
     'IGNOU &bull; English medium &bull; Solved assignment 2026-27'],
    ['Source year note: the cover of this PDF prints the July 2025 and January 2026 sessions, not 2026-27. Check the current session with your study centre before relying on it.',
     "Session note: the questions are the ones IGNOU prints for July 2026 and January 2027; this PDF's own cover prints the earlier July 2025 and January 2026 sessions."],
    ['>2025-26 as printed on the PDF cover</p>', '>2026-27</p>'],
    ["BEGC-108 (Assignment for July 2025 and January 2026 Sessions, as printed)",
     "BEGC-108/July 2026-Jan. 27 (as printed on IGNOU's 2026-27 paper)"],
    ['Session 2025-26 as printed on the PDF cover', 'Session 2026-27'],
    ['All printed questions are solved. The cover prints the 2025-26 sessions, shown as printed.',
     "All printed questions are solved. The questions match IGNOU's July 2026 and January 2027 paper; this PDF's own cover prints the earlier 2025-26 sessions."],
  ],
};

function fixPaperClaims() {
  const fs9 = require('fs');
  const path9 = require('path');
  for (const slug of Object.keys(PAPER_CLAIM_FIXES)) {
    const fp = path9.join(ROOT, slug + '.html');
    if (!fs9.existsSync(fp)) continue;
    let h = fs9.readFileSync(fp, 'utf8');
    let n = 0;
    for (const pair of PAPER_CLAIM_FIXES[slug]) {
      const before = h;
      h = h.split(pair[0]).join(pair[1]);
      if (h !== before) n++;
    }
    if (n) { fs9.writeFileSync(fp, h); console.log('SHC paper claims: fixed ' + n + ' on ' + slug); }
  }
}

// 13) Course video. The owner's own YouTube video, embedded lazily so the page
// stays fast: no request reaches YouTube until the browser gets to it. Only add a
// video after it plays and after reading its real title, upload date and length
// from YouTube itself (ytInitialPlayerResponse). VideoObject is added only when
// the video is genuinely embedded on the page.
const VIDEOS = {
  'begc-103-assignment-english': {
    id: '2h9KhguX5yY',
    title: 'BEGC-103 Solved Assignment 2026-27 PDF Download | IGNOU Indian Writing in English',
    upload: '2026-12-10T04:23:01-08:00',
    seconds: 40,
    thumb: 'https://i.ytimg.com/vi/2h9KhguX5yY/maxresdefault.jpg'
  }
};

function addVideoBlock() {
  const fsV = require('fs');
  const pathV = require('path');
  for (const slug of Object.keys(VIDEOS)) {
    const v = VIDEOS[slug];
    const fp = pathV.join(ROOT, slug + '.html');
    if (!fsV.existsSync(fp)) { console.log('SHC video: no page for ' + slug); continue; }
    let h = fsV.readFileSync(fp, 'utf8');
    if (h.indexOf('data-shc-video') >= 0) continue;
    if (h.indexOf('<section id="buy"') < 0) { console.log('SHC video: no anchor on ' + slug); continue; }
    const code = (slug.split('-').slice(0, 2).join('-')).toUpperCase();
    const sec = '<section class="max-w-6xl mx-auto px-4 py-8" data-shc-video="1" aria-labelledby="shc-video-h">'
      + '<h2 id="shc-video-h" class="text-2xl font-black uppercase italic text-slate-800 mb-2">Video: ' + code + ' assignment explained</h2>'
      + '<p class="text-sm text-slate-600 mb-4">Our own video on this course, from the Student Help Club YouTube channel.</p>'
      + '<div class="mx-auto sm:mx-0" style="max-width:300px">'
      + '<div style="position:relative;width:100%;aspect-ratio:9/16;background:#000;border-radius:0.75rem;overflow:hidden">'
      + '<iframe src="https://www.youtube-nocookie.com/embed/' + v.id + '" title="' + v.title.replace(/"/g, '&quot;') + '" loading="lazy" '
      + 'style="position:absolute;inset:0;width:100%;height:100%;border:0" '
      + 'allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>'
      + '</div></div>'
      + '<p class="text-xs text-slate-500 mt-3"><a class="text-indigo-600 hover:underline" href="https://www.youtube.com/watch?v=' + v.id + '" rel="noopener" target="_blank">Watch this video on YouTube</a></p>'
      + '</section>\n';
    h = h.replace('<section id="buy"', sec + '<section id="buy"');
    const ld = { '@context': 'https://schema.org', '@type': 'VideoObject', name: v.title, description: v.title,
      thumbnailUrl: [v.thumb], uploadDate: v.upload, duration: 'PT' + v.seconds + 'S',
      embedUrl: 'https://www.youtube-nocookie.com/embed/' + v.id, url: 'https://www.youtube.com/watch?v=' + v.id };
    const tag = '<script type="application/ld+json">' + JSON.stringify(ld) + '</script>\n';
    if (h.indexOf('</head>') >= 0) h = h.replace('</head>', tag + '</head>');
    fsV.writeFileSync(fp, h);
    console.log('SHC video: added to ' + slug);
  }
}

main();
addRelatedLinks();
try { addCourseStructure(); } catch (e) { console.log('course structure skipped: ' + e.message); }
try { addSyllabusLinks(); } catch (e) { console.log('syllabus links skipped: ' + e.message); }
addHomeDescription();
generateAllCourses();
normaliseInternalLinks();
fixHomeH1();
addHomeStaticLinks();
addOfficialPaper();
fixPaperClaims();
addVideoBlock();


// Title and description pass (11 Dec 2026, first batch). Vishal asked for titles that match what a
// student types: the course code, "IGNOU assignment" and the session year, inside 60 characters, with
// the description carrying the code, the course name, the session and what the page gives them.
// Pages are chosen from Search Console: these are the ones already sitting at position 4 to 20.
// Two or three keywords per title at most; stuffing is what gets a title rewritten by Google.
const TITLE_DESC_FIX = {
  "bsoc-108-assignment-english": {
    "t": "BSOC-108 Assignment 2026-27 Solved: Economic Sociology",
    "d": "BSOC-108 Economic Sociology solved assignment 2026-27, English medium: typed PDF, Rs 25, syllabus topics listed, 3 pages free to preview."
  },
  "mso-109-assignment-english": {
    "t": "MSO-109 Assignment 2026-27 Solved: Analysis of Data",
    "d": "MSO-109 Analysis and Presentation of Data solved assignment 2026-27, English medium: typed PDF, Rs 25, syllabus topics listed, 3 pages free to preview."
  },
  "begae-182-assignment-english": {
    "t": "BEGAE-182 Solved Assignment 2026-27 English PDF Rs 25",
    "d": "BEGAE-182 English Communication Skills: IGNOU's 2026-27 questions answered in a typed PDF, Rs 25, English medium, 3 pages free to preview."
  },
  "ignou-assignment-last-date-2027": {
    "t": "IGNOU Assignment Submission Last Date 2027: June and Dec",
    "d": "IGNOU assignment submission last date for the June and December 2027 TEE, how to confirm your exact date officially, and what happens if you miss it."
  },
  "bskg-176-assignment": {
    "t": "BSKG-176 भारतीय सामाजिक विचारधारा सॉल्व्ड असाइनमेंट 2026-27 PDF ₹25",
    "d": "BSKG-176 (भारतीय सामाजिक विचारधारा में व्यक्ति, परिवार और समाज) सॉल्व्ड असाइनमेंट 2026-27, हिंदी माध्यम: सभी 10 प्रश्नों के हल, टाइप की हुई 15 पेज की PDF, ₹25."
  },
  "bsom-162-assignment": {
    "t": "BSOM-162 भारतीय समाज बोध सॉल्व्ड असाइनमेंट 2026-27 PDF ₹25",
    "d": "BSOM-162 (भारतीय समाज बोध) सॉल्व्ड असाइनमेंट 2026-27, हिंदी माध्यम: सभी 10 प्रश्नों के हल, टाइप की हुई 8 पेज की PDF, ₹25."
  },
  "bcoc-136-assignment-english": {
    "t": "BCOC-136 Solved Assignment English Medium 2026-27 PDF ₹25",
    "d": "BCOC-136 Income Tax Law and Practice solved assignment 2026-27, english medium: all 14 questions of IGNOU's paper answered in a typed 19-page PDF, Rs 25."
  },
  "bhic-131-assignment-english": {
    "t": "BHIC-131 Solved Assignment English Medium 2026-27 PDF ₹25",
    "d": "BHIC-131 History of India from the Earliest Times solved assignment 2026-27, English medium: all 10 questions answered in a typed 13-page PDF, Rs 25."
  },
  "bpcs-183-assignment-english": {
    "t": "BPCS-183 Solved Assignment English Medium 2026-27 PDF ₹25",
    "d": "BPCS-183 Emotional Intelligence solved assignment 2026-27, english medium: all 11 questions of IGNOU's paper answered in a typed 10-page PDF, Rs 25."
  },
  "bpsc-101-assignment-english": {
    "t": "BPSC-101 Solved Assignment English Medium 2026-27 PDF ₹25",
    "d": "BPSC-101 Understanding Political Theory solved assignment 2026-27, english medium: all 10 questions of IGNOU's paper answered in a typed 11-page PDF, Rs 25."
  },
  "bpsc-103-assignment-english": {
    "t": "BPSC-103 Solved Assignment English Medium 2026-27 PDF ₹25",
    "d": "BPSC-103 Political Theory: Concepts and Debates solved assignment 2026-27, English medium: all 10 questions in a typed 9-page PDF, Rs 25."
  },
  "bpse-141-assignment-english": {
    "t": "BPSE-141 Solved Assignment English Medium 2026-27 PDF ₹25",
    "d": "BPSE-141 Gandhi and Contemporary World solved assignment 2026-27, english medium: all 10 questions of IGNOU's paper answered in a typed 10-page PDF, Rs 25."
  },
  "bsom-161-assignment-english": {
    "t": "BSOM-161 Solved Assignment English Medium 2026-27 PDF ₹25",
    "d": "BSOM-161 Introducing Sociology solved assignment 2026-27, english medium: all 11 questions of IGNOU's paper answered in a typed 9-page PDF, Rs 25."
  },
  "bhdm-162-assignment": {
    "t": "BHDM-162 हिंदी भाषा के विविध प्रयोग सॉल्व्ड असाइनमेंट 2026-27 PDF ₹25",
    "d": "BHDM-162 (हिंदी भाषा के विविध प्रयोग) सॉल्व्ड असाइनमेंट 2026-27, हिंदी माध्यम: 8 प्रश्न और 4 टिप्पणियाँ हल, टाइप की हुई 12 पेज की PDF, ₹25."
  },
  "bhds-185-assignment": {
    "t": "BHDS-185 टेलीविजन लेखन सॉल्व्ड असाइनमेंट 2026-27 PDF ₹25",
    "d": "BHDS-185 (टेलीविजन लेखन) सॉल्व्ड असाइनमेंट 2026-27, हिंदी माध्यम: सभी 8 प्रश्नों के हल, टाइप की हुई 7 पेज की PDF, ₹25."
  },
  "mhd-07-assignment": {
    "t": "MHD-07 हिंदी भाषा और विज्ञान सॉल्व्ड असाइनमेंट 2026-27 PDF ₹25",
    "d": "MHD-07 (हिंदी भाषा और विज्ञान) सॉल्व्ड असाइनमेंट 2026-27, हिंदी माध्यम: सभी 10 प्रश्नों के हल, टाइप की हुई 8 पेज की PDF, ₹25."
  },
  "bans-184-assignment": {
    "t": "BANS-184 हिंदी माध्यम सॉल्व्ड असाइनमेंट 2026-27 PDF ₹25",
    "d": "BANS-184 सॉल्व्ड असाइनमेंट 2026-27, हिंदी माध्यम: सभी 11 प्रश्नों के हल, टाइप की हुई 11 पेज की PDF, ₹25."
  },
  "bpcs-184-assignment": {
    "t": "BPCS-184 हिंदी माध्यम सॉल्व्ड असाइनमेंट 2026-27 PDF ₹25",
    "d": "BPCS-184 सॉल्व्ड असाइनमेंट 2026-27, हिंदी माध्यम: सभी 11 प्रश्नों के हल, टाइप की हुई 10 पेज की PDF, ₹25."
  },
  "ignou-previous-year-question-paper-practice": {
    "t": "IGNOU PYQ: How to Use Previous Year Question Papers",
    "d": "How to use IGNOU previous year papers: spotting repeat patterns, timed practice, checking your own answers and building a revision plan."
  },
  "ignou-typed-vs-handwritten-assignment": {
    "t": "IGNOU Handwritten Assignment: Rules and Format",
    "d": "IGNOU handwritten assignment rules: handwritten only, A4 white paper, black or blue ink, never red, plus what a typed solved PDF does and does not give you."
  },
  "bpcc-108-assignment-english": {
    "t": "BPCC-108 Solved Assignment English Medium 2026-27 PDF ₹25",
    "d": "BPCC-108 Statistical Methods for Psychological Research - II solved assignment 2026-27, English medium: all 11 questions answered in a typed 16-page PDF, Rs 25."
  },
  "bpvc-101-assignment-english": {
    "t": "BPVC-101 Solved Assignment English Medium 2026-27 PDF ₹25",
    "d": "BPVC-101 Food Science and Food Safety solved assignment 2026-27, English medium: all 13 questions of IGNOU's paper answered in a typed 22-page PDF, Rs 25."
  },
  "bpcc-110-assignment-english": {
    "t": "BPCC-110 Solved Assignment English Medium 2026-27 PDF ₹25",
    "d": "BPCC-110 Applied Social Psychology solved assignment 2026-27, English medium: all 8 questions of IGNOU's paper answered in a typed 7-page PDF, Rs 25."
  },
  "bpcc-114-assignment-english": {
    "t": "BPCC-114 Solved Assignment English Medium 2026-27 PDF ₹25",
    "d": "BPCC-114 Counselling Psychology solved assignment 2026-27, English medium: all 11 questions of IGNOU's paper answered in a typed 14-page PDF, Rs 25."
  },
  "bwee-006-assignment-english": {
    "t": "BWEE-006 Solved Assignment English Medium 2026-27 PDF ₹25",
    "d": "BWEE-006 Organization and Leadership solved assignment 2026-27, English medium: all 7 questions of IGNOU's paper answered in a typed 10-page PDF, Rs 25."
  },
  "bwef-002-assignment-english": {
    "t": "BWEF-002 Solved Assignment English Medium 2026-27 PDF ₹25",
    "d": "BWEF-002 Gender Training Perspectives solved assignment 2026-27, English medium: all 10 questions of IGNOU's paper answered in a typed 16-page PDF, Rs 25."
  },
  "bgs-005-assignment-english": {
    "t": "BGS-005 Solved Assignment English Medium 2026-27 PDF ₹25",
    "d": "BGS-005 Issues of Gender and Development solved assignment 2026-27, English medium: all 6 questions of IGNOU's paper answered in a typed 9-page PDF, Rs 25."
  },
  "bgs-012-assignment-english": {
    "t": "BGS-012 Solved Assignment English Medium 2026-27 PDF ₹25",
    "d": "BGS-012 Gender Based Violence solved assignment 2026-27, English medium: all 10 questions of IGNOU's paper answered in a typed 10-page PDF, Rs 25."
  },
  "bgs-013-assignment-english": {
    "t": "BGS-013 Solved Assignment English Medium 2026-27 PDF ₹25",
    "d": "BGS-013 Gender and Governance solved assignment 2026-27, English medium: all 10 questions of IGNOU's paper answered in a typed 12-page PDF, Rs 25."
  },
  "babg-171-assignment-english": {
    "t": "BABG-171 Solved Assignment English Medium 2026-27 PDF ₹25",
    "d": "BABG-171 Understanding B.R. Ambedkar solved assignment 2026-27, English medium: all 10 questions of IGNOU's paper answered in a typed 10-page PDF, Rs 25."
  },
  "bans-183-assignment-english": {
    "t": "BANS-183 Solved Assignment English Medium 2026-27 PDF ₹25",
    "d": "BANS-183 Tourism Anthropology solved assignment 2026-27, English medium: all 10 questions of IGNOU's paper answered in a typed 8-page PDF, Rs 25."
  },
  "bege-102-assignment-english": {
    "t": "BEGE-102 Structure of Modern English Assignment 2026-27"
  },
  "bege-144-assignment-english": {
    "t": "BEGE-144 Understanding the Novel Solved Assignment 2026-27"
  },
  "bsom-162-assignment-english": {
    "t": "BSOM-162 Solved Assignment English Medium 2026-27 PDF ₹25",
    "d": "BSOM-162 Understanding Indian Society solved assignment 2026-27, English medium: all 10 questions of IGNOU's paper answered in a typed 8-page PDF, Rs 25."
  },
  "begm-161-assignment-english": {
    "t": "BEGM-161 Solved Assignment English Medium 2026-27 PDF \u20b925",
    "d": "BEGM-161 Understanding Poetry solved assignment 2026-27, English medium: all 6 questions of IGNOU's paper answered in a typed 8-page PDF, Rs 25."
  },
  "bedsv-101-assignment": {
    "t": "BEDSV-101 Solved Assignment English Medium 2026-27 PDF \u20b925",
    "d": "BEDSV-101 solved assignment in English medium for 2026-27: \u092e\u0942\u0932\u094d\u092f\u092a\u0930\u0915 \u0936\u093f\u0915\u094d\u0937\u093e. Typed PDF \u20b925, all questions answered, preview of the first 3 pages."
  },
  "bcoc-138-assignment": {
    "t": "BCOC-138 Solved Assignment Hindi Medium 2026-27 PDF ₹25",
    "d": "BCOC-138 solved assignment in Hindi for 2026-27: हिंदी माध्यम टाइप्ड PDF ₹25, सभी प्रश्नों के हल, पहले 3 पेज का पूर्वावलोकन।"
  },
  "bsoc-134-assignment": {
    "t": "BSOC-134 Assignment 2026-27 Solved: Sociological Enquiry",
    "d": "BSOC-134 Methods of Sociological Enquiry assignment 2026-27 solved in Hindi medium: solutions listed with PDF page numbers, Rs 25."
  },
  "mps-101-assignment-english": {
    "t": "MPS-101 Political Theory Solved Assignment 2026-27",
    "d": "MPS-101 Political Theory: Key Concepts assignment (English medium) 2026-27 solved: solutions listed with PDF page numbers, Rs 25."
  },
  "meg-19-assignment-english": {
    "t": "MEG-19 Australian Novel Solved Assignment 2026-27",
    "d": "MEG-19 Australian Novel assignment (English medium) 2026-27 solved: solutions listed with PDF page numbers, Rs 25, instant download after payment."
  },
  "meg-18-assignment-english": {
    "t": "MEG-18 American Poetry Solved Assignment 2026-27",
    "d": "MEG-18 American Poetry assignment (English medium) 2026-27 solved: solutions listed with PDF page numbers, Rs 25, instant download after payment."
  },
  "meg-17-assignment-english": {
    "t": "MEG-17 American Drama Solved Assignment 2026-27",
    "d": "MEG-17 American Drama assignment (English medium) 2026-27 solved: solutions listed with PDF page numbers, Rs 25, instant download after payment."
  },
  "meg-16-assignment-english": {
    "t": "MEG-16 Indian Folk Literature Solved Assignment 2026-27",
    "d": "MEG-16 Indian Folk Literature assignment (English medium) 2026-27 solved: solutions listed with PDF page numbers, Rs 25, instant download after payment."
  },
  "meg-13-assignment-english": {
    "t": "MEG-13 Writings from the Margins Solved Assignment 2026-27",
    "d": "MEG-13 Writings from the Margins assignment (English medium) 2026-27 solved: solutions listed with PDF page numbers, Rs 25, instant download after payment."
  },
  "meg-12-assignment-english": {
    "t": "MEG-12 Canadian Literature Solved Assignment 2026-27",
    "d": "MEG-12 A Survey Course in 20th Century Canadian Literature assignment (English medium) 2026-27 solved: solutions listed with PDF page numbers, Rs 25."
  },
  "meg-11-assignment-english": {
    "t": "MEG-11 American Novel Solved Assignment 2026-27",
    "d": "MEG-11 American Novel assignment (English medium) 2026-27 solved: solutions listed with PDF page numbers, Rs 25, instant download after payment."
  },
  "meg-10-assignment-english": {
    "t": "MEG-10 Assignment 2026-27 Solved: English Studies in India",
    "d": "MEG-10 English Studies in India assignment 2026-27 solved: solutions listed with PDF page numbers, Rs 25, instant download after payment."
  },
  "begc-103-syllabus": {
    "t": "BEGC-103 Syllabus 2026-27: Indian Writing, Four Blocks",
    "d": "IGNOU BEGC-103 Indian Writing in English syllabus: the four official blocks (Narayan, Deshpande, poetry, short stories)"
  },
  "begc-107-syllabus": {
    "t": "BEGC-107 Syllabus 2026-27: What the Four Blocks Cover",
    "d": "IGNOU BEGC-107 British Poetry and Drama syllabus: the four official blocks from Webster to Pope, what each covers, and how the assignment maps to them."
  },
  "bpce-143-assignment-english": {
    "t": "BPCE-143 IGNOU Assignment 2026-27: Solved PDF",
    "d": "BPCE-143 IGNOU solved assignment 2026-27, English medium: solutions listed with PDF page numbers, typed PDF Rs 25, first 3 pages free to preview."
  },
  "brl-114-assignment-english": {
    "t": "BRL-114 Assignment 2026-27 Solved: Visual Merchandising",
    "d": "BRL-114 assignment (English medium) 2026-27 solved: every question answered in a typed PDF, Rs 25, instant download after payment, 3-page preview."
  },
  "bsoe-144-assignment-english": {
    "t": "BSOE-144 () Solved Assignment 2026-27",
    "d": "BSOE-144 Reading Ethnographies solved assignment in English medium. This is the 2025-26 IGNOU paper, the latest published for this code."
  },
  "bsoc-101-assignment-english": {
    "t": "BSOC-101 Intro to Sociology-I Solved Assignment 2026-27",
    "d": "BSOC-101 assignment (English medium) 2026-27 solved: solutions listed with PDF page numbers, Rs 25, instant download after payment, first 3 pages to preview."
  },
  "bsoc-106-assignment-english": {
    "t": "BSOC-106 Sociology of Religion Solved Assignment 2026-27",
    "d": "BSOC-106 assignment (English medium) 2026-27 solved: solutions listed with PDF page numbers, Rs 25, instant download after payment, 3-page preview."
  },
  "begc-107-assignment-english": {
    "t": "BEGC-107 Assignment 2026-27: Syllabus and Solved Answers",
    "d": "BEGC-107 assignment 2026-27, English medium: syllabus topics listed, every question of IGNOU's paper answered in a typed PDF, Rs 25, 3 pages to preview."
  },
  "bhds-184-assignment": {
    "t": "BHDS-184 Assignment 2026-27 हल + सिलेबस",
    "d": "BHDS-184 रेडियो लेखन assignment 2026-27: सिलेबस टॉपिक और सभी प्रश्नों के हल पेज संदर्भ के साथ, टाइप्ड PDF ₹25, पहले 3 पेज का preview."
  },
  "bege-141-assignment-english": {
    "t": "BEGE-141 Assignment 2026-27 Solved: Understanding Prose",
    "d": "BEGE-141 assignment (English medium) 2026-27 solved: solutions listed with PDF page numbers, Rs 25, instant download after payment, first 3 pages to preview."
  },
  "begc-106-assignment-english": {
    "t": "BEGC-106 IGNOU Assignment 2026-27 | Popular Literature",
    "d": "BEGC-106 Popular Literature solved assignment 2026-27, English medium: solutions listed with PDF page numbers, typed PDF Rs 25, first 3 pages to preview."
  },
  "begc-131-assignment-english": {
    "t": "BEGC-131 IGNOU Assignment 2026-27 | Individual and Society",
    "d": "BEGC-131 Individual and Society solved assignment 2026-27, English medium: solutions listed with PDF page numbers, typed PDF Rs 25, first 3 pages to preview."
  },
  "bhic-106-assignment": {
    "t": "BHIC-106 IGNOU Assignment 2026-27 Hindi Solved PDF",
    "d": "BHIC-106 आधुनिक पश्चिम का उदय - I solved assignment 2026-27, हिंदी माध्यम: सभी प्रश्नों के हल, टाइप्ड PDF ₹25, खरीदने से पहले पहले 3 पेज देखें।"
  },
  "ignou-assignment-writing-in-your-own-words": {
    "t": "How to Write an IGNOU Assignment in Your Own Words",
    "d": "How to write an IGNOU assignment in your own words for 2026-27: reading the question, planning points, using sources, and avoiding copy-paste flags."
  },
  "ignou-assignment-handwriting-and-presentation": {
    "t": "IGNOU Assignment Format: Handwriting and Page Order",
    "d": "How to present a handwritten IGNOU assignment in 2026-27: paper, margins, headings, diagrams, page order and the presentation mistakes that cost marks."
  },
  "mso-107-assignment-english": {
    "t": "MSO-107 IGNOU Assignment 2026-27 English Solved PDF",
    "d": "MSO-107 Foundations of Social Science Research solved assignment 2026-27, English medium: every question solved, typed PDF Rs 25, first 3 pages to preview."
  },
  "bpsc-103-assignment": {
    "t": "BPSC-103 IGNOU Assignment 2026-27 Hindi Solved PDF",
    "d": "BPSC-103 Political Theory: Concepts and Debates solved assignment 2026-27, हिंदी माध्यम: सभी प्रश्नों के हल, टाइप्ड PDF ₹25, पहले 3 पेज देखें।"
  },
  "msoe-105-assignment-english": {
    "t": "MSOE-105 Solved Assignment 2026-27 English PDF Rs 25",
    "d": "MSOE-105 Urban Sociology: IGNOU's 2026-27 questions answered in a typed PDF, Rs 25, English medium, first 3 pages free to preview."
  },
  "begc-105-assignment-english": {
    "t": "BEGC-105 Solved Assignment 2026-27 English PDF Rs 25",
    "d": "BEGC-105 American Literature: IGNOU's 2026-27 questions answered in a typed PDF, Rs 25, English medium, solutions listed with PDF page numbers."
  },
  "bsss-183-assignment-english": {
    "t": "BSSS-183 Solved Assignment 2026-27 English PDF Rs 25",
    "d": "BSSS-183 Life Skills solved assignment 2026-27, English medium: every question of IGNOU's paper answered, typed PDF Rs 25, first 3 pages to preview."
  },
  "mpse-003-assignment": {
    "t": "MPSE-003 IGNOU Assignment 2026-27 Hindi Solved PDF",
    "d": "MPSE-003 पाश्चात्य राजनीतिक चिंतन solved assignment 2026-27, हिंदी माध्यम: सभी प्रश्नों के हल, टाइप्ड PDF ₹25, खरीदने से पहले पहले 3 पेज देखें।"
  },
  "bhic-110-assignment-english": {
    "t": "BHIC-110 IGNOU Assignment 2026-27 English Solved PDF",
    "d": "BHIC-110 History of India 1757-1857 solved assignment 2026-27, English medium: solutions listed with PDF page numbers, typed PDF Rs 25."
  },
  "begc-132-assignment-english": {
    "t": "BEGC-132 IGNOU Assignment 2026-27 | Indian Writing PDF",
    "d": "BEGC-132 Selections from Indian Writing solved assignment 2026-27, English medium: every question solved, typed PDF Rs 25, first 3 pages to preview."
  },
  "brl-010-assignment-english": {
    "t": "BRL-010 Buying & Merchandising II Solved Assignment 2026-27",
    "d": "BRL-010 assignment (English medium) 2026-27 solved, every question answered, Rs 25, instant download after payment. Searched BSRGL010? This is the BRL-010 page."
  },
  "begc-109-assignment-english": {
    "t": "BEGC-109 Assignment 2026-27 Solved: British Romantic Lit",
    "d": "BEGC-109 assignment (English medium) 2026-27 solved: solutions listed with PDF page numbers, Rs 25, instant download after payment, 3-page preview."
  },
  "bsoc-132-assignment": {
    "t": "BSOC-132 Assignment 2026-27 Solved: भारत का समाजशास्त्र",
    "d": "BSOC-132 assignment 2026-27 हल: हल किए गए प्रश्न पेज संदर्भ के साथ, ₹25, payment के बाद instant download, पहले 3 पेज का preview."
  },
  "brl-111-assignment-english": {
    "t": "BRL-111 Retail Consumer Behaviour Solved Assignment 2026-27",
    "d": "BRL-111 assignment (English medium) 2026-27 solved: solutions listed with PDF page numbers, Rs 25, instant download after payment, 3-page preview."
  },
  "bsoe-142-assignment-english": {
    "t": "BSOE-142 Sociological Traditions Solved Assignment 2026-27",
    "d": "BSOE-142 assignment (English medium) 2026-27 solved: solutions listed with PDF page numbers, Rs 25, instant download after payment, 3-page preview."
  },
  "bsoc-113-assignment-english": {
    "t": "BSOC-113 Question Paper 2026 and Solved Assignment 2026-27",
    "d": "BSOC-113 Sociological Thinkers-II: IGNOU's 2026-27 questions answered in a typed PDF, Rs 25, English medium, solutions listed with page numbers."
  },
  "bpac-103-assignment": {
    "t": "BPAC-103 (BAPC-103) केन्द्रीय स्तर पर प्रशासनिक प्रणाली",
    "d": "BPAC-103 solved assignment in Hindi: केन्द्रीय स्तर पर प्रशासनिक प्रणाली 2026-27. हिंदी माध्यम टाइप्ड PDF ₹25, सभी प्रश्नों के हल, पहले 3 पेज का पूर्वावलोकन."
  },
  "bpac-103-assignment-english": {
    "t": "BPAC-103 (BAPC-103) Administrative System at Union Level",
    "d": "BPAC-103 Administrative System at Union Level solved assignment 2026-27, English medium - typed PDF, ₹25. Answers to 10 questions with a preview of the first 3."
  },
  "bpac-105-assignment": {
    "t": "BPAC-105 (BAPC-105) कार्मिक प्रशासन सॉल्व्ड असाइनमेंट",
    "d": "BPAC-105 solved assignment in Hindi: कार्मिक प्रशासन 2026-27. हिंदी माध्यम टाइप्ड PDF ₹25, सभी प्रश्नों के हल, पहले 3 पेज का पूर्वावलोकन."
  },
  "bpac-105-assignment-english": {
    "t": "BPAC-105 (BAPC-105) Personnel Administration 2026-27",
    "d": "BPAC-105 Personnel Administration solved assignment in English medium for 2026-27: the official IGNOU paper with its marks split, 10 answers in a typed PDF."
  },
  "bpac-106-assignment": {
    "t": "BPAC-106 (BAPC-106) लोक नीति का ज्ञान सॉल्व्ड असाइनमेंट",
    "d": "BPAC-106 solved assignment in Hindi: लोक नीति का ज्ञान 2026-27. हिंदी माध्यम टाइप्ड PDF ₹25, सभी प्रश्नों के हल, पहले 3 पेज का पूर्वावलोकन."
  },
  "bpac-106-assignment-english": {
    "t": "BPAC-106 (BAPC-106) Understanding Public Policy 2026-27",
    "d": "BPAC-106 Understanding Public Policy solved assignment 2026-27, English medium - typed PDF, ₹25. Answers to 10 questions with a preview of the first 3 pages."
  },
  "bpac-108-assignment": {
    "t": "BPAC-108 (BAPC-108) भारत में लोक नीति और प्रशासन 2026-27",
    "d": "BPAC-108 solved assignment in Hindi: भारत में लोक नीति और प्रशासन 2026-27. हिंदी माध्यम टाइप्ड PDF ₹25, सभी प्रश्नों के हल, पहले 3 पेज का पूर्वावलोकन."
  },
  "bpac-108-assignment-english": {
    "t": "BPAC-108 Public Policy and Administration in India 2026-27",
    "d": "BPAC-108 Public Policy and Administration in India solved assignment in English medium for 2026-27: the official paper, marks split, typed PDF, Rs 25."
  },
  "bpac-109-assignment": {
    "t": "BPAC-109 (BAPC-109) लोक प्रणाली प्रबंधन सॉल्व्ड असाइनमेंट",
    "d": "BPAC-109 solved assignment in Hindi: लोक प्रणाली प्रबंधन 2026-27. हिंदी माध्यम टाइप्ड PDF ₹25, सभी प्रश्नों के हल, पहले 3 पेज का पूर्वावलोकन."
  },
  "bpac-109-assignment-english": {
    "t": "BPAC-109 (BAPC-109) Public Systems Management 2026-27",
    "d": "BPAC-109 Public Systems Management solved assignment in English medium for 2026-27: the official IGNOU paper, marks split, 10 answers in a typed PDF, Rs 25."
  },
  "bpac-111-assignment": {
    "t": "BPAC-111 (BAPC-111) लोक वित्त और प्रशासन सॉल्व्ड असाइनमेंट",
    "d": "BPAC-111 solved assignment in Hindi: लोक वित्त और प्रशासन 2026-27. हिंदी माध्यम टाइप्ड PDF ₹25, दसों प्रश्नों के हल, पहले 3 पेज का पूर्वावलोकन."
  },

  // SHC batch 1 (15 Dec 2026). These keys also exist earlier in this object; a JS object
  // literal keeps the last duplicate, so these win. Titles carry what buyers type: IGNOU, the
  // code, the full course name, Solved Assignment, the session, the medium and PDF. Descriptions
  // drop the unverifiable "solutions listed with PDF page numbers" wording and state only what the page
  // and PDF show: page count, price, page-referenced solutions, preview.
  "bhic-102-assignment-english": {
    "t": "BHIC-102 Assignment 2026-27 Solved: Social Formations",
    "d": "BHIC-102 solved assignment 2026-27, English medium: typed PDF, 8 pages, Rs 25. Questions solved are listed with page numbers; first 3 pages free to preview."
  },
  "bhic-102-assignment": {
    "t": "BHIC-102 प्राचीन विश्व की सामाजिक सॉल्व्ड असाइनमेंट 2026-27",
    "d": "BHIC-102 प्राचीन विश्व की सामाजिक संरचना 2026-27, हिंदी माध्यम: टाइप्ड PDF, ₹25. हल किए गए प्रश्न पेज संदर्भ के साथ, पहले 3 पेज का पूर्वावलोकन।"
  },
  "bhdc-104-assignment": {
    "t": "BHDC-104 Assignment 2026-27: आधुनिक हिंदी कविता",
    "d": "BHDC-104 assignment 2026-27, हिंदी माध्यम: आधुनिक हिंदी कविता (छायावाद तक), टाइप्ड PDF ₹25, हल प्रश्न पेज संदर्भ के साथ, पहले 3 पेज का preview."
  },
  "bhdc-105-assignment": {
    "t": "BHDC-105 Assignment 2026-27: छायावादोत्तर हिंदी कविता",
    "d": "BHDC-105 assignment 2026-27, हिंदी माध्यम: छायावादोत्तर हिंदी कविता, टाइप्ड PDF ₹25, हल प्रश्न पेज संदर्भ के साथ, पहले 3 पेज का preview."
  },
  "begc-108-assignment-english": {
    "t": "BEGC-108 British Literature: 18th Century Assignment 2026-27",
    "d": "BEGC-108 British Literature: 18th Century solved assignment 2026-27, English medium: typed PDF, 11 pages, Rs 25. First 3 pages free to preview."
  },
  "begc-133-assignment-english": {
    "t": "BEGC-133 British Literature Solved Assignment 2026-27",
    "d": "BEGC-133 British Literature solved assignment 2026-27, English medium: typed PDF, 7 pages, Rs 25. Questions solved are listed with page numbers."
  },
  "bhic-103-assignment-english": {
    "t": "BHIC-103 History of India II Solved Assignment 2026-27",
    "d": "BHIC-103 History of India II solved assignment 2026-27, English medium: typed PDF, 6 pages, Rs 25. Questions solved are listed with page numbers."
  },
  "bhie-143-assignment-english": {
    "t": "BHIE-143 History of Environment Solved Assignment 2026-27",
    "d": "BHIE-143 History of Environment solved assignment 2026-27, English medium: typed PDF, 7 pages, Rs 25. Questions solved listed with page numbers."
  },
  "bhie-143-assignment": {
    "t": "BHIE-143 पर्यावरण का इतिहास Assignment 2026-27 हल",
    "d": "BHIE-143 पर्यावरण का इतिहास assignment 2026-27, हिंदी माध्यम: सभी प्रश्नों के हल पेज संदर्भ के साथ, टाइप्ड PDF ₹25, पहले 3 पेज का preview."
  },
  "bpag-171-assignment-english": {
    "t": "BPAG-171 Disaster Management Solved Assignment 2026-27",
    "d": "BPAG-171 Disaster Management solved assignment 2026-27, English medium: typed PDF, 11 pages, Rs 25. Questions solved are listed with page numbers."
  },
  "bpag-171-assignment": {
    "t": "BPAG-171 आपदा प्रबंधन सॉल्व्ड असाइनमेंट 2026-27",
    "d": "BPAG-171 आपदा प्रबंधन 2026-27, हिंदी माध्यम: टाइप्ड PDF, ₹25. हल प्रश्न पेज संदर्भ के साथ, पहले 3 पेज का पूर्वावलोकन।"
  },
  "mso-108-assignment-english": {
    "t": "MSO-108 Advanced Research Methods Solved Assignment 2026-27",
    "d": "MSO-108 Advanced Research Methods solved assignment 2026-27, English medium: typed PDF, 14 pages, Rs 25. Questions solved listed with page numbers."
  },
  "bcoc-135-assignment-english": {
    "t": "BCOC-135 Company Law Solved Assignment 2026-27",
    "d": "BCOC-135 Company Law solved assignment 2026-27, English medium: typed PDF, 16 pages, Rs 25. Cover preview shows Questions 1 to 10; 3-page preview."
  },
  "meg-09-assignment-english": {
    "t": "MEG-09 Australian Literature Solved Assignment 2026-27",
    "d": "MEG-09 Australian Literature solved assignment 2026-27, English medium: typed PDF, 8 pages, Rs 25. Questions solved listed with page numbers."
  },
  "begc-103-assignment-english": {
    "t": "BEGC-103 Question Paper 2026 and Solved Assignment 2026-27",
    "d": "BEGC-103 Indian Writing in English: IGNOU's 2026-27 question paper and answers in a typed 10-page PDF, syllabus topics listed, Rs 25, preview 3 pages."
  },
  // 15 Dec 2026: BEGC-101 was showing for a "download begc-101 assignment july 2026" query at
  // position 6.4 with no click. The title now carries the words that query uses.
  "begc-101-assignment-english": {
    "t": "BEGC-101 Indian Classical Solved Assignment 2026-27",
    "d": "BEGC-101 Indian Classical Literature assignment (English medium) for the July 2026 and January 2027 sessions: typed PDF, Rs 25."
  },  // 16 Dec 2026: the brief's solved-assignment-PDF guide and the existing download page
  // are the same intent, so one page owns both phrasings. Pinned here so the build's
  // automatic title pass cannot overwrite it.
  "download-guide": {
    "t": "IGNOU Solved Assignment PDF 2026-27: Download Guide",
    "d": "IGNOU solved assignment PDF 2026-27: what it is, where to find yours by course code, and the five steps to download it for Rs 25, with a 3-page preview first."
  },
  // 16 Dec 2026: new guide, course-wise finder. Pinned so the build's automatic title
  // pass cannot rewrite it.
  "ignou-course-wise-assignment-finder": {
    "t": "IGNOU Course-Wise Solved Assignments: Find Your Code",
    "d": "Find your IGNOU solved assignment by course code: how the course-wise directory works, how to search a code, and which programme page lists your subject."
  },
  "bcoc-132-assignment-english": {
    "t": "BCOC-132 Business Organisation Solved Assignment 2026-27",
    "d": "BCOC-132 Business Organisation and Management solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bcoe-143-assignment-english": {
    "t": "BCOE-143 Fundamentals of Financial Solved Assignment 2026-27",
    "d": "BCOE-143 Fundamentals of Financial Management solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bcos-186-assignment-english": {
    "t": "BCOS-186 Personal Selling Solved Assignment 2026-27",
    "d": "BCOS-186 Personal Selling and Salesmanship solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bece-002-assignment-english": {
    "t": "BECE-002 Indian Economic Development Assignment 2026-27",
    "d": "BECE-002 Indian Economic Development: Issues and Perspectives solved assignment 2026-27, English medium - typed PDF, ₹25."
  },
  "bece-141-assignment-english": {
    "t": "BECE-141 Economics of Health Solved Assignment 2026-27",
    "d": "BECE-141 Economics of Health and Education solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions 1 to 5 match the cover."
  },
  "bece-214-assignment-english": {
    "t": "BECE-214 Agricultural Development Solved Assignment 2026-27",
    "d": "BECE-214 Agricultural Development in India solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "begc-104-assignment-english": {
    "t": "BEGC-104 British Poetry and Drama Solved Assignment 2026-27",
    "d": "BEGC-104 British Poetry and Drama: 14th to 17th Century solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "begc-111-assignment-english": {
    "t": "BEGC-111 BA English Honours Solved Assignment 2026-27",
    "d": "BEGC-111 Assignment (BA English Honours) solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "begc-112-assignment-english": {
    "t": "BEGC-112 British Literature: Early Solved Assignment 2026-27",
    "d": "BEGC-112 British Literature: Early Twentieth Century solved assignment 2026-27, English medium: typed PDF, Rs 25."
  },
  "bege-104-assignment-english": {
    "t": "BEGE-104 English for Business Solved Assignment 2026-27",
    "d": "BEGE-104 English for Business Communication solved assignment 2026-27, English medium: typed PDF, Rs 25. Partial preview note: the cover preview shows only."
  },
  "berm-162-assignment-english": {
    "t": "BERM-162 Human Resource Management Solved Assignment 2026-27",
    "d": "BERM-162 Human Resource Management in MSMEs solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bgdg-172-assignment-english": {
    "t": "BGDG-172 Gender Sensitization: Society Assignment 2026-27",
    "d": "BGDG-172 Gender Sensitization: Society and Culture solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bhic-104-assignment-english": {
    "t": "BHIC-104 Social Formations Solved Assignment 2026-27",
    "d": "BHIC-104 Social Formations and Cultural Patterns of the Medieval World solved assignment 2026-27, English medium: typed PDF, Rs 25."
  },
  "bhic-105-assignment": {
    "t": "BHIC-105 भारत का इतिहास - III असाइनमेंट 2026-27"
  },
  "bhic-105-assignment-english": {
    "t": "BHIC-105 History of India-III Solved Assignment 2026-27",
    "d": "BHIC-105 History of India-III (750-1206 CE) solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bhic-107-assignment": {
    "t": "BHIC-107 भारत का इतिहास - IV असाइनमेंट 2026-27"
  },
  "bhic-107-assignment-english": {
    "t": "BHIC-107 History of India IV (c. 1206-1550) Rs 25",
    "d": "BHIC-107 History of India IV (c. 1206-1550) solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bhic-109-assignment-english": {
    "t": "BHIC-109 History of India-V (c. 1550-1605) Rs 25",
    "d": "BHIC-109 History of India-V (c. 1550-1605) solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bhic-111-assignment-english": {
    "t": "BHIC-111 History of Modern Europe-I Assignment 2026-27",
    "d": "BHIC-111 History of Modern Europe-I (c. 1780-1939) solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bhic-112-assignment": {
    "t": "BHIC-112 भारत का इतिहास - VII असाइनमेंट 2026-27"
  },
  "bhic-112-assignment-english": {
    "t": "BHIC-112 Assignment 2026-27 Solved: Question Paper PDF",
    "d": "BHIC-112 History of India-VII (c. 1605-1750): IGNOU's 2026-27 questions answered in a typed PDF, Rs 25, English medium, first 3 pages to preview."
  },
  "bhic-113-assignment": {
    "t": "BHIC-113 भारत का इतिहास - VIII असाइनमेंट 2026-27"
  },
  "bhic-114-assignment-english": {
    "t": "BHIC-114 History of Modern Europe-II Assignment 2026-27",
    "d": "BHIC-114 History of Modern Europe-II (c. 1780-1939) solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bhic-132-assignment-english": {
    "t": "BHIC-132 History of India from c. Solved Assignment 2026-27",
    "d": "BHIC-132 History of India from c. 300 CE to 1206 solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bhic-133-assignment-english": {
    "t": "BHIC-133 History of India from c. Solved Assignment 2026-27",
    "d": "BHIC-133 History of India from c. 1206 to 1707 solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bhie-107-assignment-english": {
    "t": "BHIE-107 Modern Europe Mid-18th Solved Assignment 2026-27",
    "d": "BHIE-107 Modern Europe Mid-18th to Mid-20th Centuries solved assignment 2026-27, English medium: typed PDF, Rs 25."
  },
  "bhie-142-assignment-english": {
    "t": "BHIE-142 History of Modern East Solved Assignment 2026-27",
    "d": "BHIE-142 History of Modern East Asia: Japan solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bhie-144-assignment-english": {
    "t": "BHIE-144 Traditions of History Solved Assignment 2026-27",
    "d": "BHIE-144 Traditions of History Writing in India solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bhie-145-assignment-english": {
    "t": "BHIE-145 Some Aspects of European History Assignment 2026-27",
    "d": "BHIE-145 Some Aspects of European History 1789-1945 solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bhim-161-assignment-english": {
    "t": "BHIM-161 History of Bharat From Solved Assignment 2026-27",
    "d": "BHIM-161 History of Bharat From Earliest Times to 700 CE solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bhim-163-assignment-english": {
    "t": "BHIM-163 History of India from Solved Assignment 2026-27",
    "d": "BHIM-163 History of India from 1707 to 1950 solved assignment 2026-27, English medium: typed PDF, Rs 25. The cover heading prints BHIM 161 and the code."
  },
  "bhis-183-assignment-english": {
    "t": "BHIS-183 Solved Assignment 2026-27",
    "d": "BHIS-183 Traditions and Perceptions of Crafts in Bharat solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bpac-101-assignment-english": {
    "t": "BPAC-101 (BAPC-101) Perspectives on Public Administration",
    "d": "BPAC-101 Perspectives on Public Administration solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bpac-107-assignment-english": {
    "t": "BPAC-107 (BAPC-107) Comparative Public Administration",
    "d": "BPAC-107 Comparative Public Administration solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bpac-114-assignment-english": {
    "t": "BPAC-114 Contemporary Issues and Concerns Assignment 2026-27",
    "d": "BPAC-114 Contemporary Issues and Concerns Assignment 2026-27 solved assignment 2026-27, English medium: typed PDF, Rs 25."
  },
  "bpac-131-assignment-english": {
    "t": "BPAC-131 (BAPC-131) Perspectives on Public Administration",
    "d": "BPAC-131 Perspectives on Public Administration solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bpac-133-assignment-english": {
    "t": "BPAC-133 (BAPC-133) Administrative System at Union Level",
    "d": "BPAC-133 Administrative System at Union Level solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bpag-172-assignment-english": {
    "t": "BPAG-172 Governance: Issues Solved Assignment 2026-27",
    "d": "BPAG-172 Governance: Issues and Challenges solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bpce-146-assignment-english": {
    "t": "BPCE-146 Solved Assignment 2026-27",
    "d": "BPCE-146 Industrial/Organizational Psychology solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bpcm-162-assignment-english": {
    "t": "BPCM-162 Introduction to Social Solved Assignment 2026-27",
    "d": "BPCM-162 Introduction to Social Psychology solved assignment 2026-27, English medium: typed PDF, Rs 25. Coverage note: solves the ten questions on the cover."
  },
  "bpsc-102-assignment-english": {
    "t": "BPSC-102 Constitutional Government Solved Assignment 2026-27",
    "d": "BPSC-102 Constitutional Government and Democracy in India solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bpsc-105-assignment-english": {
    "t": "BPSC-105 Solved Assignment 2026-27",
    "d": "BPSC-105 Introduction to Comparative Government and Politics solved assignment 2026-27, English medium: typed PDF, Rs 25."
  },
  "bpsc-109-assignment-english": {
    "t": "BPSC-109 Political Processes Solved Assignment 2026-27",
    "d": "BPSC-109 Political Processes and Institutions in Comparative Perspective solved assignment 2026-27, English medium: typed PDF, Rs 25."
  },
  "bpse-145-assignment-english": {
    "t": "BPSE-145 Democracy and Development Solved Assignment 2026-27",
    "d": "BPSE-145 Democracy and Development in Northeast India solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bpse-146-assignment-english": {
    "t": "BPSE-146 Conflict Resolution Solved Assignment 2026-27",
    "d": "BPSE-146 Conflict Resolution and Peace Building solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bpsm-163-assignment-english": {
    "t": "BPSM-163 Comparative Government Solved Assignment 2026-27",
    "d": "BPSM-163 Comparative Government and Politics solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bpvc-104-assignment-english": {
    "t": "BPVC-104 Post-Harvest Management Solved Assignment 2026-27",
    "d": "BPVC-104 Post-Harvest Management of Food Produce solved assignment 2026-27, English medium: typed PDF, Rs 25. Activities coverage: solves all five Part."
  },
  "bpvc-105-assignment-english": {
    "t": "BPVC-105 Food Safety and Quality Solved Assignment 2026-27",
    "d": "BPVC-105 Food Safety and Quality Assurance solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "bpvc-106-assignment-english": {
    "t": "BPVC-106 Solved Assignment 2026-27",
    "d": "BPVC-106 Processing of Agricultural Produce solved assignment 2026-27, English medium: typed PDF, Rs 25. Activities coverage: solves all five Part A questions."
  },
  "bpvc-108-assignment-english": {
    "t": "BPVC-108 Food Safety and Quality Solved Assignment 2026-27",
    "d": "BPVC-108 Food Safety and Quality Management System solved assignment 2026-27, English medium: typed PDF, Rs 25."
  },
  "brl-002-assignment-english": {
    "t": "BRL-002 Retail Marketing Solved Assignment 2026-27",
    "d": "BRL-002 Retail Marketing and Communication solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "brl-011-assignment-english": {
    "t": "BRL-011 Retail Operations Solved Assignment 2026-27",
    "d": "BRL-011 Retail Operations and Store Management - II solved assignment 2025-26 as printed on the PDF cover, English medium: typed PDF, Rs 25."
  },
  "brl-012-assignment-english": {
    "t": "BRL-012 Visual Merchandising Solved Assignment 2026-27",
    "d": "BRL-012 Visual Merchandising and Store Management solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "brl-108-assignment-english": {
    "t": "BRL-108 Retail Operations Solved Assignment 2026-27",
    "d": "BRL-108 Retail Operations and Store Management solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "meg-14-assignment-english": {
    "t": "MEG-14 Contemporary Indian Solved Assignment 2026-27",
    "d": "MEG-14 Contemporary Indian Literature in English Translation solved assignment 2026-27, English medium: typed PDF, Rs 25."
  },
  "meg-15-assignment-english": {
    "t": "MEG-15 Comparative Literature: Theory Assignment 2026-27",
    "d": "MEG-15 Comparative Literature: Theory and Practice solved assignment 2026-27, English medium: typed PDF, Rs 25."
  },
  "mpa-011-assignment-english": {
    "t": "MPA-011 State, Society and Public Solved Assignment 2026-27",
    "d": "MPA-011 State, Society and Public Administration solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "mpa-016-assignment-english": {
    "t": "MPA-016 Decentralisation and Local Solved Assignment 2026-27",
    "d": "MPA-016 Decentralisation and Local Governance solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "mpa-034-assignment-english": {
    "t": "MPA-034 Disaster Vulnerability and Risk Assignment 2026-27",
    "d": "MPA-034 Disaster Vulnerability and Risk Assessment solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "mpa-038-assignment-english": {
    "t": "MPA-038 Pandemic: Preparedness Solved Assignment 2026-27",
    "d": "MPA-038 Pandemic: Preparedness and Response solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "mpa-039-assignment-english": {
    "t": "MPA-039 Health Emergencies and Disaster Assignment 2026-27",
    "d": "MPA-039 Health Emergencies and Disaster Management solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "mpa-040-assignment-english": {
    "t": "MPA-040 Reconstruction, Rehabilitation Assignment 2026-27",
    "d": "MPA-040 Reconstruction, Rehabilitation and Recovery solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "mps-004-assignment-english": {
    "t": "MPS-004 Comparative Politics: Solved Assignment 2026-27",
    "d": "MPS-004 Comparative Politics: Issues and Trends solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are."
  },
  "mps-102-assignment-english": {
    "t": "MPS-102 Indian Political System Solved Assignment 2026-27",
    "d": "MPS-102 Indian Political System: Constitutional Framework and Institutions solved assignment 2026-27, English medium: typed PDF, Rs 25."
  },
  "mps-105-assignment-english": {
    "t": "MPS-105 Western Political Thought Solved Assignment 2026-27",
    "d": "MPS-105 Western Political Thought (Plato to Marx) solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are."
  },
  "mps-106-assignment-english": {
    "t": "MPS-106 Political Theory: Solved Assignment 2026-27",
    "d": "MPS-106 Political Theory: Contemporary Debates solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are."
  },
  "mps-107-assignment-english": {
    "t": "MPS-107 Indian Political System Solved Assignment 2026-27",
    "d": "MPS-107 Indian Political System: Processes and Dynamics solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "mps-109-assignment-english": {
    "t": "MPS-109 Comparative Politics: Solved Assignment 2026-27",
    "d": "MPS-109 Comparative Politics: Issues and Debates solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "mpse-003-assignment-english": {
    "t": "MPSE-003 Western Political Thought Assignment 2026-27",
    "d": "MPSE-003 Western Political Thought (Plato to Marx) solved assignment 2026-27, English medium: typed PDF, Rs 25."
  },
  "mpse-004-assignment": {
    "t": "MPSE-004 Social and Political सॉल्व्ड असाइनमेंट 2026-27",
    "d": "MPSE-004 solved assignment in Hindi: Social and Political Thought in Modern India 2026-27. हिंदी माध्यम टाइप्ड PDF ₹25, सभी प्रश्नों के हल."
  },
  "mpse-004-assignment-english": {
    "t": "MPSE-004 Social and Political Solved Assignment 2026-27",
    "d": "MPSE-004 Social and Political Thought in Modern India solved assignment 2026-27, English medium: typed PDF, Rs 25."
  },
  "mpse-007-assignment-english": {
    "t": "MPSE-007 Social Movements Solved Assignment 2026-27",
    "d": "MPSE-007 Social Movements and Politics in India solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "mso-001-assignment-english": {
    "t": "MSO-001 Sociological Theories Solved Assignment 2026-27",
    "d": "MSO-001 Sociological Theories and Concepts solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "mso-002-assignment-english": {
    "t": "MSO-002 Research Methodologies Solved Assignment 2026-27",
    "d": "MSO-002 Research Methodologies and Methods solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "mso-101-assignment-english": {
    "t": "MSO-101 Sociological Concepts Solved Assignment 2026-27",
    "d": "MSO-101 Sociological Concepts and Theories-I solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "mso-102-assignment-english": {
    "t": "MSO-102 Sociological Concepts Solved Assignment 2026-27",
    "d": "MSO-102 Sociological Concepts and Theories-II solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "msoe-002-assignment-english": {
    "t": "MSOE-002 Solved Assignment 2026-27",
    "d": "MSOE-002 Diaspora and Transnational Communities solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  },
  "msoe-110-assignment-english": {
    "t": "MSOE-110 Urbanisation and Urban Solved Assignment 2026-27",
    "d": "MSOE-110 Urbanisation and Urban Development solved assignment 2026-27, English medium: typed PDF, Rs 25. Questions solved are listed on the page."
  }// 16 Dec 2026: 105 titles shortened to 60 characters or less. Code and subject kept;
  // medium, year, PDF and price dropped where needed. Pinned so the automatic title
  // pass cannot lengthen them again.

};

// On-page title pass (12 Dec 2026). Vishal: the code, the course name, "Solved Assignment" and the
// session inside 60 characters; the medium comes out of the title (it stays in the H1 and the
// description); the brand suffix comes out; every title must differ; Hindi pages stay in Devanagari.
// Runs in batches of TITLE_BATCH_SIZE pages, in slug order, so each deploy is a small step.
const TITLE_BATCH = 6, TITLE_BATCH_SIZE = 100;
const SHC_SKIP = ['index.html', 'course.html'];
const SHC_CONN = new Set(['and','of','the','in','for','to','with','a','an','or','on','at','by','from','का','के','की','में','और','से','को','पर','एक']);
function shcDev(s) { return /[\u0900-\u097F]/.test(s); }
function shcWidth(s) { let w = 0; for (const c of s) w += shcDev(c) ? 1.25 : 1; return w; }
function shcTidy(txt) {
  if ((txt.match(/\(/g) || []).length > (txt.match(/\)/g) || []).length) txt = txt.slice(0, txt.lastIndexOf('('));
  txt = txt.replace(/[\s,;:.\-]+$/, '');
  let w = txt.split(/\s+/).filter(Boolean);
  while (w.length > 1 && SHC_CONN.has(w[w.length - 1].toLowerCase())) w.pop();
  return w.join(' ');
}
function shcCut(topic, room) {
  const out = [];
  for (const w of topic.split(/\s+/).filter(Boolean)) {
    const cand = out.concat([w]).join(' ');
    if (shcWidth(cand) <= room) out.push(w); else break;
  }
  return shcTidy(out.join(' '));
}
function shcRepairEnd(d) {
  if (/[.।]$/.test(d.trim())) return d;
  const w = d.split(/\s+/);
  const last = (w[w.length - 1] || '').replace(/[.,;:]+$/, '');
  const prev = (w[w.length - 2] || '').replace(/[.,;:]+$/, '').toLowerCase();
  const num = /^\d{1,2}$/.test(last);
  const conn = SHC_CONN.has(last.toLowerCase());
  if (!conn && !(num && !SHC_CONN.has(prev))) return d;
  const cut = d.replace(/\s+\S+$/, '');
  const i = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('। '), cut.lastIndexOf(', '), cut.lastIndexOf('; '));
  if (i >= 100) return cut.slice(0, i + 1).trim();
  return cut.trim();
}
function shcTrimDesc(d) {
  d = d.replace(/\s*\|\s*Student Help Club\s*/, ' ').replace(/\bfree to preview\b/gi, 'to preview').trim();
  if (d.length <= 160) return shcRepairEnd(d);
  const parts = d.split(/(?<=[.।])\s+/);
  let out = '';
  for (const p of parts) {
    const cand = (out + ' ' + p).trim();
    if (cand.length <= 160) out = cand; else break;
  }
  if (out.length >= 110) return shcRepairEnd(out.replace(/[ .]+$/, ''));
  const cut = d.slice(0, 160);
  for (const sep of ['; ', ', ', ' - ']) {
    const i = cut.lastIndexOf(sep);
    if (i >= 110) return shcRepairEnd(cut.slice(0, i).replace(/[\s,;-]+$/, ''));
  }
  return shcRepairEnd(cut.slice(0, cut.lastIndexOf(' ')).replace(/[\s,;-]+$/, ''));
}
function shcNewTitle(title) {
  const clean = title.replace(/\s*\|\s*(Student Help Club|SHC)\s*$/i, '').trim();
  const parts = clean.split('|').map(s => s.trim());
  const m = parts[0].match(/^([A-Z]{2,6}-?\d{1,3})\b/);
  if (!m || parts.length < 2) {
    if (shcWidth(clean) <= 60) return clean === title.trim() ? null : clean;
    return shcCut(clean, 60) || clean;
  }
  const code = m[1];
  const sm = parts[0].match(/20\d\d-\d\d/);
  const sess = sm ? sm[0] : '2026-27';
  let topic = parts[1].replace(/\s+PDF\s*₹?\s*\d*$/i, '').replace(/^(SHC|Student Help Club)$/i, '').trim();
  topic = shcTidy(topic);
  if (!topic) return null;
  const hindi = shcDev(topic) || /Hindi Medium/.test(parts[0]);
  const solved = (hindi ? ' सॉल्व्ड असाइनमेंट ' : ' Solved Assignment ') + sess;
  const plain = (hindi ? ' असाइनमेंट ' : ' Assignment ') + sess;
  const c1 = code + ' ' + topic + solved;
  const c2 = code + ' ' + topic + plain;
  if (shcWidth(c1) <= 60) return c1;
  if (shcWidth(c2) <= 60) return c2;
  if (shcWidth(c2) <= 70) return c2;
  const st = shcCut(topic, 70 - shcWidth(code) - 1 - shcWidth(plain));
  return st ? code + ' ' + st + plain : null;
}
function applyOnpageTitlePass() {
  const fsT = require('fs'), pathT = require('path');
  const files = fsT.readdirSync(__dirname).filter(f => f.endsWith('.html') && !SHC_SKIP.includes(f) && f !== 'maintenance.html' && f !== '404.html' && f !== 'blog-template.html').sort();
  // Pages with an explicit entry in TITLE_DESC_FIX keep the title written for them there;
  // the automatic 60-character rewrite must not overwrite a deliberate title.
  const explicit = new Set(Object.keys(TITLE_DESC_FIX).map(k => k + '.html'));
  const take = files.filter(f => !explicit.has(f)).slice(0, TITLE_BATCH * TITLE_BATCH_SIZE);
  let n = 0;
  for (const f of take) {
    const fp = pathT.join(__dirname, f);
    let h = fsT.readFileSync(fp, 'utf8');
    const before = h;
    const tm = h.match(/<title>([\s\S]*?)<\/title>/);
    if (tm) {
      let nt = shcNewTitle(tm[1]);
      if (nt) nt = nt.replace(/[\s,;:.\-]+$/, '').replace(/\s+[A-Z]$/, '');
      if (nt && nt !== tm[1]) {
        h = h.replace(/<title>[\s\S]*?<\/title>/, '<title>' + nt + '</title>');
        h = h.replace(/<meta property="og:title" content="[\s\S]*?"\s*\/?>/, '<meta property="og:title" content="' + nt + '">');
      }
    }
    const dm = h.match(/<meta name="description" content="([\s\S]*?)"\s*\/?>/);
    if (dm) {
      const nd = shcTrimDesc(dm[1]);
      if (nd && nd !== dm[1]) {
        h = h.replace(/<meta name="description" content="[\s\S]*?"\s*\/?>/, '<meta name="description" content="' + nd + '">');
        h = h.replace(/<meta property="og:description" content="[\s\S]*?"\s*\/?>/, '<meta property="og:description" content="' + nd + '">');
      }
    }
    if (h !== before) { fsT.writeFileSync(fp, h); n++; }
  }
  console.log('on-page title pass: batch ' + TITLE_BATCH + ', ' + n + ' of ' + take.length + ' pages changed');
}

function applyTitleDescFix() {
  const fsT = require('fs'), pathT = require('path');
  let n = 0;
  for (const slug of Object.keys(TITLE_DESC_FIX)) {
    const fp = pathT.join(__dirname, slug + '.html');
    if (!fsT.existsSync(fp)) { console.log('title fix: no page for ' + slug); continue; }
    let h = fsT.readFileSync(fp, 'utf8');
    const before = h;
    const fix = TITLE_DESC_FIX[slug];
    h = h.replace(/<title>[\s\S]*?<\/title>/, '<title>' + fix.t + '</title>');
    if (fix.d) h = h.replace(/<meta name="description" content="[\s\S]*?"\s*\/?>/, '<meta name="description" content="' + fix.d + '">');
    h = h.replace(/<meta property="og:title" content="[\s\S]*?"\s*\/?>/, '<meta property="og:title" content="' + fix.t + '">');
    if (fix.d) h = h.replace(/<meta property="og:description" content="[\s\S]*?"\s*\/?>/, '<meta property="og:description" content="' + fix.d + '">');
    if (h !== before) { fsT.writeFileSync(fp, h); n++; }
  }
  console.log('title/description fix applied to ' + n + ' pages');
}

// 9) Guide -> course-page internal links. A guide that names a course code gets links to
// that code's page(s), but only where the page exists in the repo and only for codes the
// guide already mentions. A guide that names none, and has no directory link yet, gets a
// single link to /all-courses. Nothing is invented and nothing is duplicated.
function addGuideCourseLinks() {
  const fsG = require('fs'), pathG = require('path');
  const RE = /^([a-z]{3,5})-(\d{1,3})-assignment(-english)?\.html$/;
  const pages = {};
  for (const f of fsG.readdirSync(ROOT)) {
    const m = f.match(RE);
    if (!m) continue;
    const code = (m[1] + '-' + m[2]).toUpperCase();
    (pages[code] = pages[code] || {})[m[3] ? 'eng' : 'hi'] = f.replace(/\.html$/, '');
  }
  let done = 0;
  for (const f of fsG.readdirSync(ROOT)) {
    if (!f.endsWith('.html')) continue;
    const fp = pathG.join(ROOT, f);
    let h = fsG.readFileSync(fp, 'utf8');
    if (h.indexOf('data-shc-guide-courses') >= 0) continue;
    if (!/"@type"\s*:\s*"(Article|BlogPosting)"/.test(h)) continue;
    if (h.indexOf('</main>') < 0) continue;
    const text = h.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ');
    const found = {};
    const re = /\b([A-Za-z]{3,5})-(\d{2,3})\b/g;
    let m;
    while ((m = re.exec(text))) {
      const code = (m[1] + '-' + m[2]).toUpperCase();
      if (pages[code]) found[code] = pages[code];
    }
    const codes = Object.keys(found).sort().slice(0, 10);
    const hasDirectory = h.indexOf('href="/all-courses"') >= 0;
    if (!codes.length && hasDirectory) continue;
    // Pages that already link to plenty of course pages (programme hubs) gain nothing here.
    const already = (h.match(/href="[^"]*[a-z]{3,5}-\d{3}-assignment(-english)?(\.html)?"/g) || []).length;
    if (already >= 5) continue;
    const items = codes.map(function (c) {
      const p = found[c], links = [];
      if (p.eng) links.push('<a class="text-indigo-600 hover:underline" href="/' + p.eng + '">English</a>');
      if (p.hi) links.push('<a class="text-indigo-600 hover:underline" href="/' + p.hi + '">Hindi</a>');
      return '<li><b>' + c + '</b> solved assignment: ' + links.join(' &middot; ') + '</li>';
    }).join('');
    const block = '<section class="max-w-6xl mx-auto px-4 py-8" data-shc-guide-courses="1">'
      + '<h2 class="text-xl font-bold text-slate-900 mb-3">' + (items ? 'Course pages for the codes in this guide' : 'Find your course code') + '</h2>'
      + (items ? '<ul class="grid sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">' + items + '</ul>' : '')
      + '<p class="mt-4 text-sm"><a class="text-indigo-600 hover:underline" href="/all-courses">All IGNOU course codes (Hindi and English)</a> &middot; <a class="text-indigo-600 hover:underline" href="/assignment-checklist">Free PDF checklist</a></p>'
      + '</section>\n';
    h = h.replace('</main>', block + '</main>');
    fsG.writeFileSync(fp, h);
    done++;
  }
  console.log('SHC guide links: added to ' + done + ' guide pages');
}
try { addGuideCourseLinks(); } catch (e) { console.log('guide links skipped: ' + e.message); }
// 14) Question-paper hero. On pages that carry the official IGNOU paper links, the H1 and the
// first screen should answer all three intents (assignment, papers, session), because that is
// what the query asks and what the pages ranking above us do. The freshness line is printed
// only for pages whose paper links were downloaded and size-checked when they were added.
function addPyqHero() {
  const fs = require('fs'), path = require('path');
  const RE = /^([a-z]{3,5})-(\d{1,3})-assignment(-english)?\.html$/;
  const SESS = { qpjune2026: 'June 2026', qpdec2025: 'December 2025', qpjune2025: 'June 2025', qpdec2026: 'December 2026' };
  let h1s = 0, lines = 0;
  for (const f of fs.readdirSync(ROOT)) {
    if (!RE.test(f)) continue;
    const fp = path.join(ROOT, f);
    let h = fs.readFileSync(fp, 'utf8');
    const before = h;
    const hasPyq = h.indexOf('data-shc-pyq') >= 0;
    // a) H1 carries the words the query uses
    const h1m = h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
    if (h1m) {
      // The page sells a solved assignment, so the H1 must say assignment. Question paper is
      // the H2 of the papers section and a secondary phrase in the title, never the H1.
      let h1txt = h1m[1].replace(/\s*Question Paper\s*$/i, '');
      if (!/assignment|असाइनमेंट/i.test(h1txt)) h1txt = h1txt + ' Solved Assignment';
      if (h1txt !== h1m[1]) {
        h = h.replace(/(<h1[^>]*>)([\s\S]*?)(<\/h1>)/, function (m, a, b, c) { return a + h1txt + c; });
        h1s++;
      }
    }
    // b) one honest line under the intro: what the page holds and when the papers were checked
    if (hasPyq && h.indexOf('data-shc-pyq-line') < 0) {
      const found = [];
      const re = /viewFile\/ldd\/(qp[a-z]+\d{4})\//g;
      let mm;
      while ((mm = re.exec(h))) { const label = SESS[mm[1]]; if (label && found.indexOf(label) < 0) found.push(label); }
      if (found.length) {
        const list = found.join(', ');
        const line = '<p class="mt-2 text-sm text-white/75" data-shc-pyq-line="1">This page carries the 2026-27 solved assignment (Rs 25 PDF) and IGNOU\'s own term-end question papers for ' + list + '. IGNOU papers checked December 2026.</p>';
        const mf = f.match(RE);
        const codeTxt = mf ? (mf[1] + '-' + mf[2]).toUpperCase() : '';
        const mediumTxt = mf && mf[3] ? 'English' : 'Hindi';
        const glance = '<div data-shc-glance="1" class="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-white/85 max-w-2xl">'
          + '<div><span class="block text-white/50 uppercase text-[10px] tracking-widest">Code</span>' + codeTxt + '</div>'
          + '<div><span class="block text-white/50 uppercase text-[10px] tracking-widest">Medium</span>' + mediumTxt + '</div>'
          + '<div><span class="block text-white/50 uppercase text-[10px] tracking-widest">Session</span>2026-27</div>'
          + '<div><span class="block text-white/50 uppercase text-[10px] tracking-widest">IGNOU papers</span>' + found.length + ' session' + (found.length > 1 ? 's' : '') + '</div>'
          + '</div>';
        const anchor = h.match(/<p class="mt-4 text-white\/85[^"]*">[\s\S]*?<\/p>/);
        if (anchor) { h = h.replace(anchor[0], anchor[0] + line + glance); lines++; }
      }
    }
    if (h !== before) fs.writeFileSync(fp, h);
  }
  console.log('SHC pyq hero: H1 updated on ' + h1s + ' pages, first-screen line on ' + lines);
}
try { addPyqHero(); } catch (e) { console.log('pyq hero skipped: ' + e.message); }


// 10) Course-page tidy, gated to one family per deploy.
// - the repeated "Answer starts on page N of the PDF." line under every question becomes a
//   compact "Page N" marker, so the same sentence is not printed ten times per page
// - the sibling block lists this page's own family only, and uses each sibling's own course
//   title as the anchor instead of a repeated label
// Gate: SHC_TIDY_FAMILY. Widen it only after the gated family is verified on the live site.
const SHC_TIDY_FAMILY = /^[a-z]{3,5}-/;
function courseTidy() {
  const fs = require('fs'), path = require('path');
  const RE = /^([a-z]{3,5})-(\d{1,3})-assignment(-english)?\.html$/;
  const files = fs.readdirSync(ROOT).filter(function (f) { return RE.test(f); });
  const titles = {};
  const pyq = {};
  for (const f of files) {
    try {
      const h = fs.readFileSync(path.join(ROOT, f), 'utf8');
      pyq[f] = h.indexOf('data-shc-pyq') >= 0;
      const m = h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
      if (!m) continue;
      const t = m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (t) titles[f] = t;
    } catch (e) {}
  }
  const hubByPrefix = {};
  for (const f of fs.readdirSync(ROOT)) {
    const hm = f.match(/^([a-z]{3,5})-solved-assignments\.html$/);
    if (hm) hubByPrefix[hm[1]] = f;
  }
  const HUBS = { bag: 'bag-solved-assignments.html', bam: 'bam-solved-assignments.html', bcomg: 'bcomg-solved-assignments.html', mhd: 'mhd-solved-assignments.html', mps: 'mps-solved-assignments.html', mso: 'mso-solved-assignments.html' };
  let pages = 0, siblings = 0;
  for (const f of files) {
    if (!SHC_TIDY_FAMILY.test(f)) continue;
    const fp = path.join(ROOT, f);
    let h = fs.readFileSync(fp, 'utf8');
    const before = h;

    // 1) compact the repeated answer-page sentence
    h = h.replace(/<p class="mt-3 text-sm font-medium text-slate-600">Answer starts on page (\d+) of the PDF\.<\/p>/g,
      '<p class="mt-1 text-xs font-bold text-slate-500">Page $1</p>');
    h = h.replace(/<p class="mt-3 text-sm font-medium text-slate-600">हल PDF के पेज (\d+) से शुरू\.<\/p>/g,
      '<p class="mt-1 text-xs font-bold text-slate-500">पेज $1</p>');
    h = h.replace(/The questions as printed in the PDF and the page where each answer starts\./,
      'The questions as printed in the PDF, with the page where each answer starts.');

    // 2) rebuild the sibling block with course titles
    const m = f.match(RE);
    if (m) {
      const prefix = m[1], code = (m[1] + '-' + m[2]).toUpperCase(), eng = !!m[3];
      const otherFile = files.filter(function (x) {
        const mm = x.match(RE);
        return mm && (mm[1] + '-' + mm[2]).toUpperCase() === code && x !== f;
      })[0];
      const sibs = files.filter(function (x) {
        const mm = x.match(RE);
        return mm && mm[1] === prefix && x !== f && x !== otherFile;
      }).sort(function (a, b) {
        const ae = /-english\.html$/.test(a), be = /-english\.html$/.test(b);
        return (ae === eng ? 0 : 1) - (be === eng ? 0 : 1) || a.localeCompare(b);
      }).slice(0, otherFile ? 9 : 10);
      if (otherFile) sibs.unshift(otherFile);
      if (sibs.length) {
        const items = sibs.map(function (s) {
          const mm = s.match(RE);
          const sc = (mm[1] + '-' + mm[2]).toUpperCase();
          let label = titles[s] || (sc + ' solved assignment');
          if (pyq[s]) label += ' question paper';
          const medium = mm[3] ? 'English' : 'Hindi';
          return '<li><a class="text-indigo-600 hover:underline" href="/' + s.replace(/\.html$/, '') + '">' +
            label + '</a> <span class="text-xs text-gray-500">(' + medium + ')</span></li>';
        }).join('');
        const hub = hubByPrefix[prefix] || HUBS[prefix];
        const hubLink = hub ? '<a class="text-indigo-600 hover:underline" href="/' + hub.replace(/\.html$/, '') + '">All ' +
          prefix.toUpperCase() + ' solved assignments</a> &middot; ' : '';
        const block = '<section class="max-w-6xl mx-auto px-4 py-8" data-shc-related="1" aria-labelledby="shc-related-h">' +
          '<h2 id="shc-related-h" class="text-xl font-bold text-slate-900 mb-3">Other ' + prefix.toUpperCase() +
          ' solved assignments (2026-27)</h2>' +
          '<ul class="grid sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">' + items + '</ul>' +
          '<p class="mt-4 text-sm">' + hubLink +
          '<a class="text-indigo-600 hover:underline" href="/all-courses">All IGNOU courses</a></p></section>\n';
        if (h.indexOf('</main>') >= 0) {
          // remove the old block only when a new one can be placed
          h = h.replace(/<section[^>]*data-shc-related="1"[\s\S]*?<\/section>\s*/, '');
          h = h.replace('</main>', block + '</main>');
          siblings++;
        }
      }
    }
    if (h !== before) { fs.writeFileSync(fp, h); pages++; }
  }
  console.log('SHC course tidy: ' + pages + ' pages, sibling block rebuilt on ' + siblings);
}

// 13) Official IGNOU paper link. Added only for codes whose 2026-27 PDF was downloaded whole
// and checked: the file names the course code and both 2026 and 2027 sessions. Nothing is
// added for a code that did not verify. Idempotent via data-shc-official-link.
const OFFICIAL_LINK = {
  "bcoc-135-assignment-english.html": { code: "BCOC-135", url: "https://www.ignou.ac.in/viewFile/SOVET/assignments/BCOC-135-26-27.pdf" },
  "bcoc-138-assignment.html": { code: "BCOC-138", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BCOC-138-26-27-H.pdf" },
  "bcoe-142-assignment.html": { code: "BCOE-142", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BCOE-142-26-27-H.pdf" },
  "bcoe-143-assignment-english.html": { code: "BCOE-143", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BCOE-143-26-27.pdf" },
  "bcos-185-assignment.html": { code: "BCOS-185", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BCOS-185-26-27-H.pdf" },
  "becc-132-assignment.html": { code: "BECC-132", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BECC-132-ENGLISH-BAG-2026.pdf" },
  "bece-002-assignment.html": { code: "BECE-002", url: "https://www.ignou.ac.in/viewFile/SOS/assignments/BECE-002-BDP-ENGLISH-2026.pdf" },
  "bedsv-101-assignment.html": { code: "BEDSV-101", url: "https://www.ignou.ac.in/viewFile/SOVET/assignments/BEDSV-101-FYUP-2026.pdf" },
  "bega-001-assignment-english.html": { code: "BEGA-001", url: "https://www.ignou.ac.in/viewFile/SOS/assignments/BEGA-001-26-27.pdf" },
  "berm-161-assignment-english.html": { code: "BERM-161", url: "https://www.ignou.ac.in/viewFile/SOVET/assignments/BERM-161-July-26-Jan-27.pdf" },
  "berm-162-assignment-english.html": { code: "BERM-162", url: "https://www.ignou.ac.in/viewFile/SOVET/assignments/BERM-162-BAMSME-2026.pdf" },
  "bfadm-168-assignment-english.html": { code: "BFADM-168", url: "https://www.ignou.ac.in/viewFile/SOCE/assignments/BFADM-168-26-27-E.pdf" },
  "bhdae-182-assignment.html": { code: "BHDAE-182", url: "https://www.ignou.ac.in/viewFile/SOH/assignments/BHDAE-182-BAHDH-2026.pdf" },
  "bhdc-103-assignment.html": { code: "BHDC-103", url: "https://www.ignou.ac.in/viewFile/SOH/assignments/BHDC-103-26-27.pdf" },
  "bhdc-107-assignment.html": { code: "BHDC-107", url: "https://www.ignou.ac.in/viewFile/SOH/assignments/BHDC-107-2026-HINDI.pdf" },
  "bhdc-109-assignment.html": { code: "BHDC-109", url: "https://www.ignou.ac.in/viewFile/SOH/assignments/BHDC-109-2026-27.pdf" },
  "bhdc-110-assignment.html": { code: "BHDC-110", url: "https://www.ignou.ac.in/viewFile/SOH/assignments/BHDC-110-26-27.pdf" },
  "bhdc-112-assignment.html": { code: "BHDC-112", url: "https://www.ignou.ac.in/viewFile/SOH/assignments/BHDC-112-26-27.pdf" },
  "bhdc-113-assignment.html": { code: "BHDC-113", url: "https://www.ignou.ac.in/viewFile/SOH/assignments/BHDC-113-26-27.pdf" },
  "bhdc-114-assignment.html": { code: "BHDC-114", url: "https://www.ignou.ac.in/viewFile/SOH/assignments/BHDC-114-26-27.pdf" },
  "bhdc-132-assignment.html": { code: "BHDC-132", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BHDC-132-BAM-2026.pdf" },
  "bhdc-133-assignment.html": { code: "BHDC-133", url: "https://www.ignou.ac.in/viewFile/SOH/assignments/BHDC-133-BAHDH-2026-27.pdf" },
  "bhde-142-assignment.html": { code: "BHDE-142", url: "https://www.ignou.ac.in/viewFile/SOH/assignments/BHDE-142-BAHDH-2026.pdf" },
  "bhde-144-assignment.html": { code: "BHDE-144", url: "https://www.ignou.ac.in/viewFile/SOH/assignments/BHDE-144-2026-27.pdf" },
  "bhdg-173-assignment.html": { code: "BHDG-173", url: "https://www.ignou.ac.in/viewFile/SOH/assignments/BHDG-173-BAHDH-2026-27.pdf" },
  "bhdg-175-assignment.html": { code: "BHDG-175", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BAM-BHDG-175-26-27.pdf" },
  "bhds-183-assignment.html": { code: "BHDS-183", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BAG-BHDS-183-26-27.pdf" },
  "bhic-102-assignment-english.html": { code: "BHIC-102", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BHIC-102-E-26-27.pdf" },
  "bhic-104-assignment.html": { code: "BHIC-104", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BHIC-104-English.pdf" },
  "bhic-105-assignment.html": { code: "BHIC-105", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BHIC-105-HINDI-26-27.pdf" },
  "bhic-106-assignment-english.html": { code: "BHIC-106", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BHIC-106-E-26-27.pdf" },
  "bhic-107-assignment.html": { code: "BHIC-107", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BHIC-107-HINDI-26-27.pdf" },
  "bhic-108-assignment-english.html": { code: "BHIC-108", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BHIC-108-E-26-27.pdf" },
  "bhic-109-assignment-english.html": { code: "BHIC-109", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BHIC-109-E-26-27.pdf" },
  "bhic-111-assignment.html": { code: "BHIC-111", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BHIC-111-HINDI-26-27.pdf" },
  "bhic-112-assignment-english.html": { code: "BHIC-112", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BHIC-112-E-26-27.pdf" },
  "bhic-113-assignment-english.html": { code: "BHIC-113", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BHIC-113-E-26-27.pdf" },
  "bhic-114-assignment.html": { code: "BHIC-114", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BHIC-114-HINDI-26-27.pdf" },
  "bhic-131-assignment.html": { code: "BHIC-131", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BHIC-131-H-26-27.pdf" },
  "bhic-132-assignment-english.html": { code: "BHIC-132", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BHIC-132-E-26-27.pdf" },
  "bhic-133-assignment.html": { code: "BHIC-133", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BHIC-133-HINDI-26-27.pdf" },
  "bhic-134-assignment.html": { code: "BHIC-134", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BHIC-134-26-27-E.pdf" },
  "bhie-141-assignment.html": { code: "BHIE-141", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BHIE-141-ENGLISH.pdf" },
  "bhie-142-assignment-english.html": { code: "BHIE-142", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BHIE-142-E-26-27.pdf" },
  "bhie-144-assignment.html": { code: "BHIE-144", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BHIE-144-ENGLISH.pdf" },
  "bhie-145-assignment.html": { code: "BHIE-145", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BHIE-145-HINDI-26-27.pdf" },
  "bhim-161-assignment-english.html": { code: "BHIM-161", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BHIM-161-E-26-27.pdf" },
  "bhim-163-assignment.html": { code: "BHIM-163", url: "https://www.ignou.ac.in/viewFile/SOH/assignments/BHIM-163-BAFEG-English-2026-27.pdf" },
  "bhis-183-assignment-english.html": { code: "BHIS-183", url: "https://www.ignou.ac.in/viewFile/SOH/assignments/BHIS-183-E-26-27.pdf" },
  "bmdg-171-assignment.html": { code: "BMDG-171", url: "https://www.ignou.ac.in/viewFile/SOITS/assignments/BMDG-171-E-2026-27.pdf" },
  "bpac-101-assignment.html": { code: "BPAC-101", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BPAC-101-H-2026-27.pdf" },
  "bpac-104-assignment.html": { code: "BPAC-104", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BPAC-104-H-26-27.pdf" },
  "bpac-107-assignment.html": { code: "BPAC-107", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BPAC-107-Egnlish-2026-27.pdf" },
  "bpac-131-assignment-english.html": { code: "BPAC-131", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BPAC-131-H-2026-27.pdf" },
  "bpac-132-assignment.html": { code: "BPAC-132", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BPAC-132-H-2026-27.pdf" },
  "bpac-133-assignment-english.html": { code: "BPAC-133", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BPAC-133-E-26-27.pdf" },
  "bpac-134-assignment-english.html": { code: "BPAC-134", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BPAC-134-E-26-27.pdf" },
  "bpag-172-assignment.html": { code: "BPAG-172", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BPAG-172-Eng-26-27.pdf" },
  "bpag-173-assignment.html": { code: "BPAG-173", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BPAG-173-English-2026-27.pdf" },
  "bpas-184-assignment.html": { code: "BPAS-184", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BPAS-184-Eng-26-27.pdf" },
  "bpce-143-assignment.html": { code: "BPCE-143", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BPCE-143-BAPAH-2026-27.pdf" },
  "bpce-145-assignment.html": { code: "BPCE-145", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BPCE-145-BAFPC-Eng-2026-27.pdf" },
  "bpce-146-assignment-english.html": { code: "BPCE-146", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BPCE-146-E-26-27.pdf" },
  "bpcm-161-assignment.html": { code: "BPCM-161", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BPCM-161-SEC-ENG-2026-27.pdf" },
  "bpcs-183-assignment.html": { code: "BPCS-183", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BPCS-183-BAFPC-Eng-2026-27.pdf" },
  "bpcs-185-assignment.html": { code: "BPCS-185", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BPCS-185-SEC-ENG-2026-27.pdf" },
  "bpsc-101-assignment.html": { code: "BPSC-101", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BPSC-101-E-H-26-27.pdf" },
  "bpsc-102-assignment-english.html": { code: "BPSC-102", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BPSC-102-E-26-27.pdf" },
  "bpsc-109-assignment-english.html": { code: "BPSC-109", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BPSC-109-E-26-27.pdf" },
  "bpsc-132-assignment-english.html": { code: "BPSC-132", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BPSC-132-E-26-27.pdf" },
  "bpse-141-assignment.html": { code: "BPSE-141", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BPSE-141-E-H-26-27.pdf" },
  "bpse-145-assignment-english.html": { code: "BPSE-145", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BPSE-145-E-26-27.pdf" },
  "bpse-146-assignment.html": { code: "BPSE-146", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BPSE-146-26-27-Eng.pdf" },
  "bpsm-161-assignment.html": { code: "BPSM-161", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BPSM-161-E-H-26-27.pdf" },
  "bpsm-162-assignment.html": { code: "BPSM-162", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BPSM-162-26-27-English.pdf" },
  "bpsm-163-assignment.html": { code: "BPSM-163", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BPSM-163-26-27-English.pdf" },
  "bpvc-108-assignment-english.html": { code: "BPVC-108", url: "https://www.ignou.ac.in/viewFile/SOA/assignments/BPVC-108-BSCFFSQM-26-27.pdf" },
  "bpyc-108-assignment.html": { code: "BPYC-108", url: "https://www.ignou.ac.in/viewFile/SOITS/assignments/BPYC-108-BAFPY-2026-27-ENGLISH.pdf" },
  "bpyc-110-assignment-english.html": { code: "BPYC-110", url: "https://www.ignou.ac.in/viewFile/SOITS/assignments/BPYC-110-E-26-27.pdf" },
  "bpym-161-assignment-english.html": { code: "BPYM-161", url: "https://www.ignou.ac.in/viewFile/SOITS/assignments/BPYM-161-E-2026-2027.pdf" },
  "bpym-162-assignment.html": { code: "BPYM-162", url: "https://www.ignou.ac.in/viewFile/SOITS/assignments/BPYM-162-BAFPY-ENGLISH-2026.pdf" },
  "bpym-163-assignment-english.html": { code: "BPYM-163", url: "https://www.ignou.ac.in/viewFile/SOTHSM/assignments/BPYM-163-BFTTMOL-English-2026.pdf" },
  "brl-001-assignment-english.html": { code: "BRL-001", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BRL-001-26-27-E.pdf" },
  "brl-002-assignment-english.html": { code: "BRL-002", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BRL-002-26-27-E.pdf" },
  "brl-003-assignment-english.html": { code: "BRL-003", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BRL-003-26-27-E.pdf" },
  "brl-004-assignment-english.html": { code: "BRL-004", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BRL-004-26-27-E.pdf" },
  "brl-006-assignment-english.html": { code: "BRL-006", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BRL-006-26-27-E.pdf" },
  "brl-007-assignment-english.html": { code: "BRL-007", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BRL-007-26-27-E.pdf" },
  "brl-008-assignment-english.html": { code: "BRL-008", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BRL-008-26-27-E.pdf" },
  "brl-010-assignment-english.html": { code: "BRL-010", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BRL-010-26-27-E.pdf" },
  "brl-011-assignment-english.html": { code: "BRL-011", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BRL-011-26-27-E.pdf" },
  "brl-012-assignment-english.html": { code: "BRL-012", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BRL-012-26-27-E.pdf" },
  "brl-013-assignment-english.html": { code: "BRL-013", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BRL-013-26-27-E.pdf" },
  "brl-015-assignment-english.html": { code: "BRL-015", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BRL-015-26-27-E.pdf" },
  "brl-101-assignment.html": { code: "BRL-101", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BRL-101-26-27-H.pdf" },
  "brl-102-assignment.html": { code: "BRL-102", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BRL-102-26-27-H.pdf" },
  "brl-103-assignment.html": { code: "BRL-103", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BRL-103-26-27-H.pdf" },
  "brl-105-assignment.html": { code: "BRL-105", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BRL-105-26-27-H.pdf" },
  "brl-106-assignment.html": { code: "BRL-106", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BBA-H-BRL-106-26-27.pdf" },
  "brl-107-assignment.html": { code: "BRL-107", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BRL-107-26-27-H.pdf" },
  "brl-108-assignment.html": { code: "BRL-108", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BRL-108-26-27-H.pdf" },
  "brl-111-assignment.html": { code: "BRL-111", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BRL-111-26-27-H.pdf" },
  "brl-112-assignment.html": { code: "BRL-112", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BRL-112-26-27-H.pdf" },
  "brl-113-assignment.html": { code: "BRL-113", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BRL-113-26-27-H.pdf" },
  "brl-114-assignment.html": { code: "BRL-114", url: "https://www.ignou.ac.in/viewFile/SOMS/assignments/BRL-114-26-27-H.pdf" },
  "bskg-171-assignment.html": { code: "BSKG-171", url: "https://www.ignou.ac.in/viewFile/SOH/assignments/BSKG-171-2026-27.pdf" },
  "bskg-172-assignment.html": { code: "BSKG-172", url: "https://www.ignou.ac.in/viewFile/SOH/assignments/BSKG-172-2026-27.pdf" },
  "bsoc-101-assignment.html": { code: "BSOC-101", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BSOC-101-26-27-BASOH-BAFSO-E.pdf" },
  "bsoc-102-assignment.html": { code: "BSOC-102", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BSOC-102-26-27-BASOH-BAFSO-E.pdf" },
  "bsoc-103-assignment.html": { code: "BSOC-103", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BSOC-103-26-27-BASOH-BAFSO-E.pdf" },
  "bsoc-106-assignment.html": { code: "BSOC-106", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BSOC-106-26-27-BASOH-E.pdf" },
  "bsoc-107-assignment.html": { code: "BSOC-107", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BSOC-107-26-27-BASOH-E.pdf" },
  "bsoc-108-assignment.html": { code: "BSOC-108", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BSOC-108-26-27-BASOH-E.pdf" },
  "bsoc-109-assignment.html": { code: "BSOC-109", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BSOC-109-26-27-BASOH-BAFSO-E.pdf" },
  "bsoc-110-assignment.html": { code: "BSOC-110", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BSOC-110-26-27-BASOH-BAFSO-E.pdf" },
  "bsoc-111-assignment.html": { code: "BSOC-111", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BSOC-111-26-27-BASOH-BAFSO-E.pdf" },
  "bsoc-113-assignment.html": { code: "BSOC-113", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BSOC-113-26-27-BASOH-BAFSO-E.pdf" },
  "bsoc-131-assignment.html": { code: "BSOC-131", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BSOC-131-26-27-BAG-BAM-E.pdf" },
  "bsoc-134-assignment.html": { code: "BSOC-134", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BSOC-134-26-27-BAG-BAM-E.pdf" },
  "bsoe-142-assignment.html": { code: "BSOE-142", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BSOE-142-26-27-BAG-BASOH-E.pdf" },
  "bsoe-143-assignment.html": { code: "BSOE-143", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BSOE-143-26-27-BAG-BASOH-E.pdf" },
  "bsoe-144-assignment.html": { code: "BSOE-144", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BSOE-144-26-27-BAG-BAFSO-BAM-E.pdf" },
  "bsoe-145-assignment.html": { code: "BSOE-145", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BSOE-145-26-27-BAG-BAM-E.pdf" },
  "bsoe-146-assignment.html": { code: "BSOE-146", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BSOE-146-26-27-BAG-BAM-E.pdf" },
  "bsom-161-assignment.html": { code: "BSOM-161", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/BAM-BSOM-161-26-27.pdf" },
  "mpa-011-assignment.html": { code: "MPA-011", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPA-011-H-2026-27.pdf" },
  "mpa-012-assignment.html": { code: "MPA-012", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPA-012-H-2026-27.pdf" },
  "mpa-013-assignment.html": { code: "MPA-013", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPA-013-2026-27-H.pdf" },
  "mpa-014-assignment.html": { code: "MPA-014", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPA-014-2026-27-H.pdf" },
  "mpa-015-assignment.html": { code: "MPA-015", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPA-015-H-26-27.pdf" },
  "mpa-016-assignment.html": { code: "MPA-016", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPA-016-26-27-E.pdf" },
  "mpa-017-assignment.html": { code: "MPA-017", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPA-017-2026-27-H.pdf" },
  "mpa-018-assignment.html": { code: "MPA-018", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPA-018-2026-27-H.pdf" },
  "mpa-031-assignment.html": { code: "MPA-031", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPA-031-July2026-Jan2027.pdf" },
  "mpa-032-assignment-english.html": { code: "MPA-032", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPA-032-July2026-Jan2027.pdf" },
  "mpa-033-assignment.html": { code: "MPA-033", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPA-033-July2026-Jan2027.pdf" },
  "mpa-034-assignment-english.html": { code: "MPA-034", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPA-034-July2026-Jan2027.pdf" },
  "mpa-035-assignment.html": { code: "MPA-035", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPA-035-July2026-Jan2027.pdf" },
  "mpa-036-assignment.html": { code: "MPA-036", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPA-036-July2026-Jan2027.pdf" },
  "mpa-037-assignment.html": { code: "MPA-037", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPA-037-HINDI.pdf" },
  "mpa-038-assignment.html": { code: "MPA-038", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPA-038-HINDI.pdf" },
  "mpa-039-assignment-english.html": { code: "MPA-039", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPA-039-July2026-Jan2027.pdf" },
  "mps-003-assignment-english.html": { code: "MPS-003", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPS-003-E-26-27.pdf" },
  "mps-004-assignment.html": { code: "MPS-004", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPS-004-26-27-Eng.pdf" },
  "mps-102-assignment-english.html": { code: "MPS-102", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPS-102-E-26-27.pdf" },
  "mps-104-assignment-english.html": { code: "MPS-104", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPS-104-E-26-27.pdf" },
  "mps-105-assignment.html": { code: "MPS-105", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPS-105-ENGLISH-2026-27.pdf" },
  "mps-106-assignment.html": { code: "MPS-106", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPS-106-ENGLISH-2026-27.pdf" },
  "mps-109-assignment-english.html": { code: "MPS-109", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPS-109-E-26-27.pdf" },
  "mpse-004-assignment.html": { code: "MPSE-004", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPSE-004-ENGLISH-2026-27.pdf" },
  "mpse-006-assignment.html": { code: "MPSE-006", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPSE-006-26-27-Eng.pdf" },
  "mpse-007-assignment-english.html": { code: "MPSE-007", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPSE-007-E-26-27.pdf" },
  "mpse-008-assignment-english.html": { code: "MPSE-008", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPSE-008-E-26-27.pdf" },
  "mpse-011-assignment.html": { code: "MPSE-011", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPSE-011-26-27-Eng.pdf" },
  "mpse-012-assignment.html": { code: "MPSE-012", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPSE-012-26-27-Eng.pdf" },
  "mpse-013-assignment.html": { code: "MPSE-013", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MPSE-013-26-27-Eng.pdf" },
  "mso-107-assignment.html": { code: "MSO-107", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MSO-107-26-27-E.pdf" },
  "msoe-001-assignment.html": { code: "MSOE-001", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MSOE-001-26-27-E.pdf" },
  "msoe-002-assignment.html": { code: "MSOE-002", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MSOE-002-26-27-E.pdf" },
  "msoe-003-assignment.html": { code: "MSOE-003", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MSOE-003-26-27-E.pdf" },
  "msoe-105-assignment.html": { code: "MSOE-105", url: "https://www.ignou.ac.in/viewFile/SOSS/assignments/MSOE-105-MASO-2026-27.pdf" }
};
function addOfficialLink() {
  const fs9 = require('fs'), path9 = require('path');
  let done = 0;
  for (const slug of Object.keys(OFFICIAL_LINK)) {
    const fp = path9.join(ROOT, slug);
    let h;
    try { h = fs9.readFileSync(fp, 'utf8'); } catch (e) { continue; }
    if (h.indexOf('data-shc-official-link') >= 0) continue;
    const idx = h.lastIndexOf('</main>');
    if (idx < 0) continue;
    const d = OFFICIAL_LINK[slug];
    const hindi = /[\u0900-\u097F]/.test(h.slice(0, 4000));
    const link = '<a href="' + d.url + '" rel="nofollow noopener" target="_blank">' + d.code + (hindi ? ' असाइनमेंट PDF (2026-27)' : ' assignment PDF for 2026-27') + '</a>';
    const body = hindi
      ? 'आधिकारिक स्रोत: IGNOU की अपनी ' + link + '। जिन प्रश्नों के उत्तर देने हैं वे वहीं छपे हैं। इस पेज की PDF हमारी reference answer set है, IGNOU का दस्तावेज़ नहीं।'
      : "Official source: IGNOU's own " + link + '. The questions you must answer are printed there. This page\'s PDF is our reference answer set, not an IGNOU document.';
    const p = '<p data-shc-official-link="1" style="margin:18px 0;padding:14px 16px;background:#f8fafc;border-left:4px solid #d32f2f;border-radius:10px;font-size:14px">' + body + '</p>';
    h = h.slice(0, idx) + p + h.slice(idx);
    fs9.writeFileSync(fp, h);
    done++;
  }
  console.log('SHC official link: added to ' + done + ' course pages');
}

try { courseTidy(); } catch (e) { console.log('course tidy skipped: ' + e.message); }

// Second GTM pass: all-courses.html and any other page written later in this script get the same tags.
try { shcInjectGtm(); } catch (e) { console.log('gtm second pass skipped: ' + e.message); }

// Title and description pass, after every page has been written.
try { applyTitleDescFix(); } catch (e) { console.log('title/description fix skipped: ' + e.message); }
try { applyOnpageTitlePass(); } catch (e) { console.log('on-page title pass skipped: ' + e.message); }
// 15) Question-paper title. Runs after the hand-written titles, so a deliberate title is kept
// when it already says question paper or when " Question Paper" still fits in 60 characters.
// Pages without the verified paper section are never touched.
function addPyqTitle() {
  const fsQ = require('fs'), pathQ = require('path');
  const REQ = /^([a-z]{3,5})-(\d{1,3})-assignment(-english)?\.html$/;
  // Codes whose sold PDF is wrong or under review: their pages are left exactly as they are.
  const SKIP = { 'bpsc-111': 1, 'bpsc-112': 1, 'bpsc-113': 1, 'bpsc-131': 1, 'bhdla-137': 1, 'bpac-131': 1, 'brl-004': 1, 'brl-105': 1, 'begae-182': 1, 'mpse-011': 1, 'bhic-132': 1 };
  let n = 0;
  for (const f of fsQ.readdirSync(__dirname)) {
    const m = f.match(REQ);
    if (!m) continue;
    const code = (m[1] + '-' + m[2]).toUpperCase();
    if (SKIP[code.toLowerCase()]) continue;
    if (f === 'bpcs-186-assignment.html') continue;
    const fp = pathQ.join(__dirname, f);
    let h = fsQ.readFileSync(fp, 'utf8');
    const tm = h.match(/<title>([\s\S]*?)<\/title>/);
    if (!tm) continue;
    const cur = tm[1];
    const hasPyq = h.indexOf('data-shc-pyq') >= 0;
    // Subject name from the page's own H1.
    let cn = '';
    const h1m = h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
    if (h1m) {
      cn = h1m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      cn = cn.replace(new RegExp('^' + code.replace('-', '\\-') + '\\s*', 'i'), '')
             .replace(/\s*(Question Paper|Solved Assignment)\s*$/i, '').trim();
    }
    const cands = [];
    if (cn) cands.push(code + ' ' + cn + ' Solved Assignment 2026-27');
    if (hasPyq) cands.push(code + ' Solved Assignment 2026-27 + Question Paper');
    if (cn) cands.push(code + ' ' + cn + ' Assignment 2026-27');
    cands.push(code + ' Solved Assignment 2026-27');
    // Pages whose own queries ask for syllabus or question paper rather than the assignment
    // get a title that names that intent first; every other page leads with the assignment.
    const OVER = {
      'begc-107-assignment-english.html': 'BEGC-107 Question Paper and Solved Assignment 2026-27',
      'begc-103-assignment-english.html': 'BEGC-103 Question Paper 2026 and Syllabus with Solved PDF',
      'bsoc-113-assignment-english.html': 'BSOC-113 Question Paper 2026 and Solved Assignment 2026-27'
    };
    let nt = null;
    if (OVER[f]) nt = OVER[f];
    if (!nt) for (const c of cands) { if (c && shcWidth(c) <= 60) { nt = c; break; } }
    if (!nt || nt === cur) continue;
    h = h.replace(/<title>[\s\S]*?<\/title>/, '<title>' + nt + '</title>');
    h = h.replace(/<meta property="og:title" content="[\s\S]*?"\s*\/?>/, '<meta property="og:title" content="' + nt + '">');
    fsQ.writeFileSync(fp, h);
    n++;
  }
  console.log('SHC course titles: shaped ' + n + ' titles');
}
try { addPyqTitle(); } catch (e) { console.log('pyq title skipped: ' + e.message); }
// 16) Course FAQ. Only questions the page can prove from its own inventory: which sessions it
// carries, what the solved PDF is, and whether the other medium exists for the code. Pages that
// already have an FAQ are left alone.
function addPyqFaq() {
  const fsF = require('fs'), pathF = require('path');
  const REF = /^([a-z]{3,5})-(\d{1,3})-assignment(-english)?\.html$/;
  const SESS = { qpjune2026: 'June 2026', qpdec2025: 'December 2025', qpjune2025: 'June 2025', qpdec2026: 'December 2026' };
  let n = 0;
  for (const f of fsF.readdirSync(__dirname)) {
    const m = f.match(REF);
    if (!m) continue;
    const fp = pathF.join(__dirname, f);
    let h = fsF.readFileSync(fp, 'utf8');
    if (h.indexOf('data-shc-pyq') < 0) continue;
    if (h.indexOf('data-shc-faq') >= 0) continue;
    if (/Frequently asked|अक्सर पूछे/i.test(h)) continue;
    if (h.indexOf('</main>') < 0) continue;
    const code = (m[1] + '-' + m[2]).toUpperCase();
    const eng = !!m[3];
    const medium = eng ? 'English' : 'Hindi';
    const otherFile = (eng ? (m[1] + '-' + m[2] + '-assignment.html') : (m[1] + '-' + m[2] + '-assignment-english.html'));
    const otherExists = fsF.existsSync(pathF.join(__dirname, otherFile));
    const found = [];
    const re = /viewFile\/ldd\/(qp[a-z]+\d{4})\//g;
    let mm;
    while ((mm = re.exec(h))) { const l = SESS[mm[1]]; if (l && found.indexOf(l) < 0) found.push(l); }
    if (!found.length) continue;
    const list = found.join(', ');
    const qa = [
      ['Which IGNOU question papers does this page carry?', 'The ' + code + ' term-end papers for ' + list + ', each linked above straight from ignou.ac.in.'],
      ['What is the solved PDF on this page?', 'A typed PDF answering the 2026-27 assignment questions for ' + code + ', Rs 25, with the first 3 pages free to preview.'],
      ['Is there a ' + (eng ? 'Hindi' : 'English') + ' medium page for ' + code + '?', otherExists
        ? 'Yes, ' + code + ' has a ' + (eng ? 'Hindi' : 'English') + ' page as well: <a class="text-indigo-600 underline" href="/' + otherFile.replace(/\.html$/, '') + '">' + code + ' ' + (eng ? 'Hindi' : 'English') + ' medium</a>.'
        : 'No. Only the ' + medium + ' medium page exists for ' + code + ' on this site.']
    ];
    const items = qa.map(function (p) {
      return '<div class="mb-3"><h3 class="font-bold text-slate-900">' + p[0] + '</h3><p class="text-slate-700">' + p[1] + '</p></div>';
    }).join('');
    const block = '<section data-shc-faq="1"><h2 class="text-2xl font-black uppercase italic">Frequently asked questions</h2>' + items + '</section>\n';
    h = h.replace('</main>', block + '</main>');
    fsF.writeFileSync(fp, h);
    n++;
  }
  console.log('SHC course FAQ: added to ' + n + ' pages');
}
try { addPyqFaq(); } catch (e) { console.log('course FAQ skipped: ' + e.message); }
// 17) Sitemap freshness for course pages. Their titles, H1s, paper sections and FAQs all
// changed on 18 Dec 2026, so that is their real lastmod. build.js never stamps the deploy
// date, and this only moves a date forward to a day the page actually changed, so it is
// idempotent and does not claim freshness the page does not have.
function stampCourseLastmod() {
  const fsS = require('fs'), pathS = require('path');
  const smP = pathS.join(__dirname, 'sitemap.xml');
  if (!fsS.existsSync(smP)) return;
  const DAY = '2026-12-18';
  let sm = fsS.readFileSync(smP, 'utf8');
  let n = 0;
  sm = sm.replace(/<url>\s*<loc>https:\/\/www\.studenthelpclub\.in\/([a-z]{3,5}-\d{1,3}-assignment(?:-english)?)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g,
    function (m, slug, d) {
      if (d >= DAY) return m;
      n++;
      return m.replace('<lastmod>' + d + '</lastmod>', '<lastmod>' + DAY + '</lastmod>');
    });
  // Course pages build.js had no date for carry no lastmod at all; give them the same day.
  sm = sm.replace(/<url>(\s*)<loc>(https:\/\/www\.studenthelpclub\.in\/[a-z]{3,5}-\d{1,3}-assignment(?:-english)?)<\/loc>(\s*)<\/url>/g,
    function (m, a, u, b) {
      n++;
      return '<url>' + a + '<loc>' + u + '</loc>' + a + '<lastmod>' + DAY + '</lastmod>' + b + '</url>';
    });
  if (n) fsS.writeFileSync(smP, sm);
  console.log('SHC sitemap: ' + n + ' course pages stamped ' + DAY);
}
try { stampCourseLastmod(); } catch (e) { console.log('sitemap stamp skipped: ' + e.message); }



try { addOfficialLink(); } catch (e) { console.log('official link skipped: ' + e.message); }

// 14) Placeholder course names in page bodies. Nine MEG pages and mps-101 went out with
// "Course title not printed in the PDF" wherever the course name belongs, because IGNOU's own
// PDF cover does not print the name. The names below are read off IGNOU's 2026-27 cover pages.
// Idempotent: only pages still carrying the placeholder are rewritten.
const PLACEHOLDER_NAME = {
  "meg-09-assignment-english.html": "Australian Literature",
  "meg-10-assignment-english.html": "English Studies in India",
  "meg-11-assignment-english.html": "American Novel",
  "meg-12-assignment-english.html": "A Survey Course in 20th Century Canadian Literature",
  "meg-13-assignment-english.html": "Writings from the Margins",
  "meg-16-assignment-english.html": "Indian Folk Literature",
  "meg-17-assignment-english.html": "American Drama",
  "meg-18-assignment-english.html": "American Poetry",
  "meg-19-assignment-english.html": "Australian Novel",
  "mps-101-assignment-english.html": "Political Theory: Key Concepts",
  "mps-solved-assignments.html": "Political Theory: Key Concepts"
};
function fixPlaceholderNames() {
  const fsP = require('fs'), pathP = require('path');
  const P = 'Course title not printed in the PDF';
  let done = 0;
  for (const slug of Object.keys(PLACEHOLDER_NAME)) {
    const fp = pathP.join(ROOT, slug);
    let h;
    try { h = fsP.readFileSync(fp, 'utf8'); } catch (e) { continue; }
    if (h.indexOf(P) < 0) continue;
    h = h.split(P).join(PLACEHOLDER_NAME[slug]);
    fsP.writeFileSync(fp, h);
    done++;
  }
  console.log('SHC placeholder names fixed: ' + done);
}
try { fixPlaceholderNames(); } catch (e) { console.log('placeholder fix skipped: ' + e.message); }

// 15) Stale title sentences. These pages used to say the course title was not printed in the
// PDF and that the name was inferred. Where the name now comes from IGNOU's own 2026-27
// booklet the first sentence is replaced with the real name, and the "inferred ... unverified"
// line is removed everywhere it appears (the MEG-01 to MEG-08 pages carry only that line).
const STALE_B_ONLY = ['meg-01', 'meg-02', 'meg-03', 'meg-04', 'meg-05', 'meg-06', 'meg-07', 'meg-08']
  .map(function (s) { return s + '-assignment-english.html'; });
function fixStaleTitleSentences() {
  const fsS = require('fs'), pathS = require('path');
  const A = 'The course title is not printed in the PDF, so no title is stated here.';
  const B = 'The course title is not printed in the PDF; the title used here is inferred from the questions solved and is unverified. ';
  const M = 'The course title is not printed in the PDF. Questions solved are listed on the page;';
  const named = Object.keys(PLACEHOLDER_NAME);
  const all = named.concat(STALE_B_ONLY);
  let done = 0;
  for (const slug of all) {
    const fp = pathS.join(ROOT, slug);
    let h;
    try { h = fsS.readFileSync(fp, 'utf8'); } catch (e) { continue; }
    const before = h;
    if (named.indexOf(slug) >= 0) {
      h = h.split(A).join('The course title is ' + PLACEHOLDER_NAME[slug] + ", as printed in IGNOU's 2026-27 assignment booklet.");
      h = h.split(M).join('Questions solved are listed on the page;');
    }
    h = h.split(B).join('');
    if (h !== before) { fsS.writeFileSync(fp, h); done++; }
  }
  console.log('SHC stale title sentences fixed: ' + done);
}
try { fixStaleTitleSentences(); } catch (e) { console.log('stale title sentence fix skipped: ' + e.message); }

// 16) Course pages: a short "check before you buy" block that links the buyer guides, plus a
// BreadcrumbList next to the Product schema they already carry. Both are idempotent and only
// link to pages that exist in the repo.
function addCourseGuideLinks() {
  const fsB = require('fs'), pathB = require('path');
  const COURSE_RE = /^([a-z]{3,5})-(\d{2,3})-assignment(-english)?\.html$/;
  const guides = [
    ['/download-guide', 'How to download your PDF after payment'],
    ['/ignou-assignment-front-page-format', 'IGNOU assignment front page format'],
    ['/ignou-assignment-submission-checklist', 'Submission checklist'],
    ['/ignou-assignment-pdf-check-before-ordering', 'What to check before you order a PDF'],
    ['/all-courses', 'All IGNOU course codes (Hindi and English)']
  ].filter(function (g) { return fsB.existsSync(pathB.join(ROOT, g[0].slice(1) + '.html')); });
  if (!guides.length) { console.log('buyer guide links: no guide pages found'); return; }
  const list = guides.map(function (g) {
    return '<li><a href="' + g[0] + '" style="color:#00b14f;font-weight:700">' + esc(g[1]) + '</a></li>';
  }).join('');
  const block = '<section data-shc-buyer-guides class="max-w-6xl mx-auto px-4 pb-12">'
    + '<div style="background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:18px 20px">'
    + '<h2 style="margin:0 0 10px;font-size:18px;color:#0f172a">Check before you buy</h2>'
    + '<ul style="margin:0;padding-left:20px;font-size:15px;line-height:1.8;color:#334155">' + list + '</ul>'
    + '</div></section>';
  let links = 0, crumbs = 0;
  for (const f of fsB.readdirSync(ROOT)) {
    const m = f.match(COURSE_RE);
    if (!m) continue;
    const fp = pathB.join(ROOT, f);
    let h = fsB.readFileSync(fp, 'utf8');
    const before2 = h;
    if (h.indexOf('data-shc-buyer-guides') < 0) {
      if (h.indexOf('</main>') >= 0) h = h.replace('</main>', block + '\n</main>');
      else if (h.indexOf('<footer') >= 0) h = h.replace('<footer', block + '\n<footer');
      if (h !== before2) links++;
    }
    if (h.indexOf('"BreadcrumbList"') < 0) {
      const slug = f.replace(/\.html$/, '');
      const tm = h.match(/<title>([\s\S]*?)<\/title>/);
      const name = tm ? tm[1].replace(/\s*\|\s*Student Help Club\s*$/, '').trim() : slug;
      const ld = '{"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":['
        + '{"@type":"ListItem","position":1,"name":"Home","item":"https://www.studenthelpclub.in/"},'
        + '{"@type":"ListItem","position":2,"name":"All IGNOU courses","item":"https://www.studenthelpclub.in/all-courses"},'
        + '{"@type":"ListItem","position":3,"name":' + JSON.stringify(name) + ',"item":"https://www.studenthelpclub.in/' + slug + '"}'
        + ']}';
      const tag = '<script type="application/ld+json">' + ld + '</script>';
      if (h.indexOf('</head>') >= 0) { h = h.replace('</head>', tag + '\n</head>'); crumbs++; }
    }
    if (h !== before2) fsB.writeFileSync(fp, h);
  }
  console.log('buyer guide links on ' + links + ' course pages, breadcrumb schema on ' + crumbs);
}
try { addCourseGuideLinks(); } catch (e) { console.log('buyer guide links skipped: ' + e.message); }

// Every internal href should point at the URL cleanUrls actually serves. build.js does this
// for the pages as they arrive, but the passes in this file run afterwards and were writing
// .html links of their own, which cost a 308 on every click and in every crawl. This runs
// last and rewrites any internal href that names a page file we really have.
function cleanInternalHtmlHrefs() {
  const fsC = require('fs'), pathC = require('path');
  const names = new Set(fsC.readdirSync(ROOT).filter(f => f.endsWith('.html')));
  const skip = new Set(['404.html', 'blog-template.html', 'maintenance.html']);
  let pages = 0, links = 0;
  for (const f of fsC.readdirSync(ROOT)) {
    if (!f.endsWith('.html')) continue;
    const fp = pathC.join(ROOT, f);
    const h = fsC.readFileSync(fp, 'utf8');
    const before = h;
    const out = h.replace(/href="\/?([a-z0-9-]+)\.html(#[^"]*)?"/g, (m, name, hash) => {
      if (skip.has(name + '.html') || !names.has(name + '.html')) return m;
      links++;
      return 'href="/' + name + (hash || '') + '"';
    });
    if (out !== before) { fsC.writeFileSync(fp, out); pages++; }
  }
  console.log('clean internal html hrefs: ' + links + ' links in ' + pages + ' pages');
}
try { cleanInternalHtmlHrefs(); } catch (e) { console.log('clean internal html hrefs skipped: ' + e.message); }

// Social preview tags. The course pages had none, so a link shared on WhatsApp or Telegram
// showed no cover; the homepage and /all-courses had no og tags at all. Each course page
// gets the same first preview webp its Product schema uses, with the real pixel size read
// from the file, and the two shared pages get their own title and description.
// Idempotent: a page that already carries og:image (or og:title on the shared pages) is left alone.
function webpSize(file) {
  try {
    const b = require('fs').readFileSync(file);
    if (b.slice(0, 4).toString() !== 'RIFF' || b.slice(8, 12).toString() !== 'WEBP') return null;
    const fmt = b.slice(12, 16).toString();
    if (fmt === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    if (fmt === 'VP8 ') {
      const i = b.indexOf(Buffer.from([0x9d, 0x01, 0x2a]));
      if (i < 0) return null;
      return { w: b.readUInt16LE(i + 3) & 0x3fff, h: b.readUInt16LE(i + 5) & 0x3fff };
    }
    if (fmt === 'VP8L') {
      const bits = b.readUInt32LE(21);
      return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
    }
  } catch (e) {}
  return null;
}

function jpgSize(file) {
  try {
    const b = require('fs').readFileSync(file);
    if (b[0] !== 0xff || b[1] !== 0xd8) return null;
    let i = 2;
    while (i < b.length - 9) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      const len = b.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
      }
      i += 2 + len;
    }
  } catch (e) {}
  return null;
}

function addOpenGraph() {
  const fsO = require('fs'), pathO = require('path');
  const SITE2 = 'https://www.studenthelpclub.in';
  const RE = /^[a-z]{3,5}-\d{1,3}-assignment(-english)?\.html$/;
  let course = 0, shared = 0;
  // The page title is already HTML-escaped, so only a raw double quote needs escaping here.
  const esc2 = (s) => String(s || '').replace(/"/g, '&quot;');
  for (const f of fsO.readdirSync(ROOT)) {
    if (!f.endsWith('.html')) continue;
    const fp = pathO.join(ROOT, f);
    let h = fsO.readFileSync(fp, 'utf8');
    if (h.indexOf('</head>') < 0) continue;
    const before = h;
    const url = f === 'index.html' ? SITE2 + '/' : SITE2 + '/' + f.replace(/\.html$/, '');
    if (RE.test(f) && !/property="og:image"/.test(h)) {
      const pv = h.match(/\/pv\/[0-9a-f]{8,}\.(webp|jpg)/);
      if (!pv) continue;
      const size = webpSize(pathO.join(ROOT, pv[0]));
      const img = SITE2 + pv[0];
      // A page that already carries a twitter:card is upgraded in place, never given a second one.
      const hasCard = /name="twitter:card"/.test(h);
      if (hasCard) h = h.replace(/<meta name="twitter:card" content="[^"]*"\s*\/?>/, '<meta name="twitter:card" content="summary_large_image"/>');
      let tags = '<meta property="og:image" content="' + img + '"/>'
        + (hasCard ? '' : '<meta name="twitter:card" content="summary_large_image"/>')
        + '<meta name="twitter:image" content="' + img + '"/>';
      if (size && size.w && size.h) {
        tags += '<meta property="og:image:width" content="' + size.w + '"/>'
          + '<meta property="og:image:height" content="' + size.h + '"/>';
      }
      h = h.replace('</head>', tags + '\n</head>');
      course++;
    } else if ((f === 'index.html' || f === 'all-courses.html') && !/property="og:title"/.test(h)) {
      const tm = h.match(/<title>([\s\S]*?)<\/title>/);
      const dm = h.match(/<meta name="description" content="([\s\S]*?)"\s*\/?>/);
      const title = tm ? tm[1].trim() : 'Student Help Club';
      const desc = dm ? dm[1].trim() : '';
      const logo = SITE2 + '/shc-logo.jpg';
      const size = webpSize(pathO.join(ROOT, 'shc-logo.jpg')) || jpgSize(pathO.join(ROOT, 'shc-logo.jpg'));
      let tags = '<meta property="og:title" content="' + esc2(title) + '"/>'
        + '<meta property="og:type" content="website"/>'
        + '<meta property="og:url" content="' + url + '"/>';
      if (desc) tags += '<meta property="og:description" content="' + esc2(desc) + '"/>';
      tags += '<meta property="og:image" content="' + logo + '"/>'
        + '<meta name="twitter:card" content="summary_large_image"/>'
        + '<meta name="twitter:image" content="' + logo + '"/>';
      if (size && size.w && size.h) {
        tags += '<meta property="og:image:width" content="' + size.w + '"/>'
          + '<meta property="og:image:height" content="' + size.h + '"/>';
      }
      h = h.replace('</head>', tags + '\n</head>');
      shared++;
    }
    if (h !== before) fsO.writeFileSync(fp, h);
  }
  console.log('og tags: ' + course + ' course pages, ' + shared + ' shared pages');
}
try { addOpenGraph(); } catch (e) { console.log('og tags skipped: ' + e.message); }

function addProductImage() {
  const fsP = require('fs'), pathP = require('path');
  const RE = /^[a-z]{3,5}-\d{1,3}-assignment(-english)?\.html$/;
  const SITE = 'https://www.studenthelpclub.in';
  let done = 0, skipped = 0;
  for (const f of fsP.readdirSync(ROOT)) {
    if (!RE.test(f)) continue;
    const fp = pathP.join(ROOT, f);
    const h = fsP.readFileSync(fp, 'utf8');
    const at = h.indexOf('"@type": "Product"');
    if (at < 0) { skipped++; continue; }
    const tagStart = h.lastIndexOf('<script type="application/ld+json">', at);
    if (tagStart < 0) { skipped++; continue; }
    const jsonStart = h.indexOf('>', tagStart) + 1;
    const jsonEnd = h.indexOf('</script>', jsonStart);
    if (jsonStart <= 0 || jsonEnd < 0) { skipped++; continue; }
    const block = h.slice(jsonStart, jsonEnd);
    if (block.indexOf('"image"') >= 0) { skipped++; continue; }
    const pv = h.match(/\/pv\/[0-9a-f]{8,}\.webp/);
    if (!pv) { skipped++; continue; }
    const nextBlock = block.replace('"@type": "Product",', '"@type": "Product",\n  "image": ["' + SITE + pv[0] + '"],');
    try { JSON.parse(nextBlock); } catch (e) { skipped++; continue; }
    fsP.writeFileSync(fp, h.slice(0, jsonStart) + nextBlock + h.slice(jsonEnd));
    done++;
  }
  console.log('product schema image on ' + done + ' course pages (' + skipped + ' skipped)');
}
try { addProductImage(); } catch (e) { console.log('product schema image skipped: ' + e.message); }

function addHreflang() {
  const fsH = require('fs'), pathH = require('path');
  const RE = /^([a-z]{3,5}-\d{1,3}-assignment)(-english)?\.html$/;
  const SITE = 'https://www.studenthelpclub.in/';
  const files = new Set(fsH.readdirSync(ROOT));
  let pages = 0;
  for (const f of files) {
    const m = f.match(RE);
    if (!m || m[2]) continue;                 // only start from a Hindi file
    const hin = m[1];
    const eng = m[1] + '-english';
    if (!files.has(eng + '.html')) continue;  // no pair, nothing to declare
    const tags = '<!-- shc-hreflang -->'
      + '<link rel="alternate" hreflang="hi" href="' + SITE + hin + '"/>'
      + '<link rel="alternate" hreflang="en" href="' + SITE + eng + '"/>'
      + '<link rel="alternate" hreflang="x-default" href="' + SITE + hin + '"/>';
    for (const name of [hin + '.html', eng + '.html']) {
      const fp = pathH.join(ROOT, name);
      let h = fsH.readFileSync(fp, 'utf8');
      if (h.indexOf('shc-hreflang') >= 0 || h.indexOf('hreflang="hi"') >= 0) continue;
      if (h.indexOf('</head>') < 0) continue;
      h = h.replace('</head>', tags + '\n</head>');
      fsH.writeFileSync(fp, h);
      pages++;
    }
  }
  console.log('hreflang alternates on ' + pages + ' course pages');
}
try { addHreflang(); } catch (e) { console.log('hreflang skipped: ' + e.message); }

// Buy links (17 Dec 2026). A course page's buy button used to point at /?search=CODE,
// which is a substring search: MEG-02 offered MEG-02, MEG-021, MEG-022 and MEG-023, so a
// buyer could add the wrong paper. Every course page now links with its own exact code
// and medium, and the storefront resolves that exactly. The search box itself is
// untouched and still returns every code that contains what is typed.
function normaliseBuyLinks() {
  const fsB = require('fs'), pathB = require('path');
  const files = fsB.readdirSync(__dirname).filter(f => /-assignment(-english)?\.html$/.test(f));
  let n = 0;
  for (const f of files) {
    const fp = pathB.join(__dirname, f);
    let h = fsB.readFileSync(fp, 'utf8');
    const before = h;
    // A page whose slug says Hindi can still sell the English PDF (BEDSV-101 is one:
    // the code has no Hindi file at all). Those are listed here explicitly.
    const MED_OVERRIDE = { 'bedsv-101-assignment.html': 'english' };
    const med = MED_OVERRIDE[f] || (/-english\.html$/.test(f) ? 'english' : 'hindi');
    h = h.replace(/\?(?:search|code)=([A-Z]{2,6}-?\d{1,3})(?:&(?:amp;)?medium=[a-z]+)*/g,
      (m, code) => '?code=' + code + '&medium=' + med);
    if (h !== before) { fsB.writeFileSync(fp, h); n++; }
  }
  console.log('buy links: exact code and medium on ' + n + ' course pages');
}
try { normaliseBuyLinks(); } catch (e) { console.log('buy link pass skipped: ' + e.message); }
