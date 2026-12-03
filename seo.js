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
