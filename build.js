// Student Help Club: build-time blog + sitemap generator.
// Runs on every Vercel deploy (npm run build). Scans the root *.html files,
// writes blog.html (from blog-template.html) and sitemap.xml.
// A page is listed in the sitemap if it is indexable (no noindex, not blocked
// in robots.txt). A page appears as a blog card if it has Article/BlogPosting
// JSON-LD with a headline. Nothing needs to be edited by hand when adding a page.
const fs = require('fs');
const path = require('path');

const SITE = 'https://www.studenthelpclub.in';
// Folder that holds the site's .html files, relative to this file. '.' = repo root.
// If the site files live in another folder (for example 'public'), change it here.
const SITE_DIR = '.';
const ROOT = path.resolve(__dirname, SITE_DIR);
const SKIP_FILES = new Set(['blog-template.html', '404.html']);
// Private/app pages: kept out of the sitemap and marked noindex at build time.
const NOINDEX_FILES = new Set(['dashboard.html']);
// Pages that must carry a canonical link (added at build time only if missing).
const CANONICAL_FILES = new Set(['course.html', 'dashboard.html']);

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function unesc(s) {
  return String(s).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}
function disallowed() {
  try {
    const t = fs.readFileSync(path.join(ROOT, 'robots.txt'), 'utf8');
    const out = [];
    let all = false;
    for (const line of t.split(/\r?\n/)) {
      const m = line.match(/^\s*(user-agent|disallow)\s*:\s*(.*?)\s*$/i);
      if (!m) continue;
      if (m[1].toLowerCase() === 'user-agent') all = m[2] === '*';
      else if (all && m[2]) out.push(m[2]);
    }
    return out;
  } catch (e) { return []; }
}
function jsonLdItems(html) {
  const items = [];
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    try {
      const j = JSON.parse(m[1]);
      for (const x of (Array.isArray(j) ? j : [j])) {
        if (x && Array.isArray(x['@graph'])) items.push(...x['@graph']); else items.push(x);
      }
    } catch (e) { /* ignore bad JSON-LD on one page */ }
  }
  return items;
}
function metaContent(html, name) {
  const a = html.match(new RegExp('<meta[^>]*name=["\']' + name + '["\'][^>]*content=["\']([^"\']*)["\']', 'i'));
  const b = html.match(new RegExp('<meta[^>]*content=["\']([^"\']*)["\'][^>]*name=["\']' + name + '["\']', 'i'));
  return (a || b) ? unesc((a || b)[1]) : '';
}
function isoDate(v) {
  if (!v) return '';
  const m = String(v).match(/^\d{4}-\d{2}-\d{2}/);
  return m ? m[0] : '';
}
function prettyDate(iso) {
  if (!iso) return '';
  const months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const [y, mo, d] = iso.split('-').map(Number);
  return d + ' ' + months[mo - 1] + ' ' + y;
}

const BUILD_DATE = new Date().toISOString().slice(0, 10);

// Maintenance notice. Static: the banner is written into the HTML at build time and
// reads nothing, so it works even when Firestore is unavailable.
// To turn it off, set enabled: false and redeploy. That is the only change needed.
const MAINTENANCE = {
  enabled: true,
  // WhatsApp number in international format, digits only (country code first, no +).
  // Confirmed by Vishal on 12 Dec 2026. While this is empty the banner shows no number.
  whatsapp: '919776986830',
  pages: ['index.html', 'course.html'],
};
const MAINT_START = '<!--SHC_MAINTENANCE_START-->';
const MAINT_END = '<!--SHC_MAINTENANCE_END-->';

function maintenanceBanner() {
  if (!MAINTENANCE.enabled) return '';
  const digits = String(MAINTENANCE.whatsapp || '').replace(/[^0-9]/g, '');
  // Readable form: +91 97769 86830, so the number is still usable if the link does not open.
  const readable = digits.length === 12 && digits.startsWith('91')
    ? '+91 ' + digits.slice(2, 7) + ' ' + digits.slice(7)
    : (digits ? '+' + digits : '');
  const link = digits
    ? ' on WhatsApp <a href="https://wa.me/' + digits + '" style="color:#7a2e00;font-weight:700;text-decoration:underline;white-space:nowrap" rel="noopener">' + esc(readable) + '</a>'
    : ' on WhatsApp';
  // Hidden by default through a class rule. The page script adds .shc-maint-on only
  // when the storefront ends up with no products, so a working store never shows it.
  return MAINT_START +
    '<style>#shc-maintenance{display:none}#shc-maintenance.shc-maint-on{display:block}</style>' +
    '<div id="shc-maintenance" role="status" style="background:#fff4e5;border-bottom:1px solid #f0c99a;color:#5c3a12;font:400 15px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:10px 16px;text-align:center">' +
    '<strong style="font-weight:700">The PDF store is temporarily unavailable.</strong> ' +
    'For assignments, contact us' + link + '. Course pages and guides are still open.' +
    '</div>' + MAINT_END;
}

function applyMaintenance() {
  let changed = 0;
  for (const f of MAINTENANCE.pages) {
    const fp = path.join(ROOT, f);
    if (!fs.existsSync(fp)) continue;
    let h = fs.readFileSync(fp, 'utf8');
    const before = h;
    // Always remove a previous banner first so repeated builds never duplicate it.
    h = h.replace(new RegExp('\\s*' + MAINT_START.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\\s\\S]*?' + MAINT_END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), '');
    const banner = maintenanceBanner();
    if (banner) {
      const m = h.match(/<body[^>]*>/i);
      if (m) h = h.replace(m[0], m[0] + '\n' + banner);
      else continue;
    }
    if (h !== before) { fs.writeFileSync(fp, h); changed++; }
  }
  console.log('SHC build: maintenance banner ' + (MAINTENANCE.enabled ? 'on' : 'off') + ' (' + changed + ' pages)');
}

// ---------- Catalog snapshot (catalog.json) ----------
// Reads the Firestore catalog once per build and writes catalog.json next to the HTML.
// index.html and course.html load it first, so a visitor costs zero Firestore reads.
// Non-fatal on purpose: if the read fails (quota, network) the build carries on and the
// pages fall back to Firestore exactly as they did before this snapshot existed.
const CATALOG_KEY = process.env.FIREBASE_API_KEY || 'AIzaSyADB27lDGXm0g52dEErHUpPse-omSH1pA8';
const CATALOG_PROJECT = process.env.FIREBASE_PROJECT || 'ignou-web';
const CATALOG_COLLECTION = process.env.FIREBASE_COLLECTION || 'pdf_store';
const CATALOG_FILE = 'catalog.json';

function decodeFirestoreValue(v) {
  if (v == null) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decodeFirestoreValue);
  if ('mapValue' in v) {
    const o = {};
    for (const [k, val] of Object.entries(v.mapValue.fields || {})) o[k] = decodeFirestoreValue(val);
    return o;
  }
  return null;
}

async function writeCatalogSnapshot() {
  if (typeof fetch !== 'function') {
    console.warn('SHC build: no fetch in this Node, catalog snapshot skipped.');
    return;
  }
  const products = [];
  try {
    let pageToken = '';
    do {
      const url = 'https://firestore.googleapis.com/v1/projects/' + CATALOG_PROJECT +
        '/databases/(default)/documents/' + CATALOG_COLLECTION + '?key=' + CATALOG_KEY +
        '&pageSize=300' + (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : '');
      const r = await fetch(url);
      if (!r.ok) throw new Error(r.status + ' ' + (await r.text()).slice(0, 200));
      const j = await r.json();
      for (const doc of j.documents || []) {
        const data = {};
        for (const [k, v] of Object.entries(doc.fields || {})) data[k] = decodeFirestoreValue(v);
        data.id = doc.name.split('/').pop();
        products.push(data);
      }
      pageToken = j.nextPageToken || '';
    } while (pageToken);
    if (!products.length) throw new Error('the catalog came back empty');
  } catch (e) {
    console.warn('SHC build: catalog snapshot skipped (' + e.message + '). Pages will fall back to Firestore.');
    return;
  }
  const out = { generatedAt: new Date().toISOString(), count: products.length, products };
  fs.writeFileSync(path.join(ROOT, CATALOG_FILE), JSON.stringify(out));
  console.log('SHC build: catalog.json written with ' + products.length + ' products');
}

async function main() {
  await writeCatalogSnapshot();
  const blocked = disallowed();
  const files = fs.readdirSync(ROOT).filter(f => f.endsWith('.html') && !SKIP_FILES.has(f) && !/^google[0-9a-z]+\.html$/i.test(f)).sort((a, b) => (a === 'index.html' ? -1 : b === 'index.html' ? 1 : a.localeCompare(b)));
  const pages = [];
  for (const f of files) {
    const html = fs.readFileSync(path.join(ROOT, f), 'utf8');
    const robots = metaContent(html, 'robots').toLowerCase();
    if (robots.includes('noindex') || NOINDEX_FILES.has(f)) continue;
    const urlPath = f === 'index.html' ? '/' : '/' + f;
    if (blocked.some(p => urlPath.startsWith(p))) continue;
    const ld = jsonLdItems(html);
    const art = ld.find(x => x && ['Article', 'BlogPosting', 'NewsArticle'].includes(Array.isArray(x['@type']) ? x['@type'][0] : x['@type']));
    pages.push({
      file: f, urlPath, art,
      // Course pages change whenever the site is redeployed (session year, prices, previews), so the build date is an honest lastmod for pages without an article date.
      lastmod: art ? (isoDate(art.dateModified) || isoDate(art.datePublished)) : BUILD_DATE,
      title: art ? unesc(art.headline || '') : '',
      desc: art ? unesc(art.description || metaContent(html, 'description')) : '',
      published: art ? isoDate(art.datePublished) : '',
    });
  }

  // sitemap.xml (blog.html is included because it is a normal indexable page)
  const urls = pages.map(p => {
    // Vercel cleanUrls serves /page and 308-redirects /page.html, so list the clean URL.
    const cleanPath = p.urlPath === '/' ? p.urlPath : p.urlPath.replace(/\.html$/, '');
    let x = '  <url>\n    <loc>' + SITE + cleanPath + '</loc>\n';
    if (p.lastmod) x += '    <lastmod>' + p.lastmod + '</lastmod>\n';
    return x + '  </url>';
  });
  if (!pages.some(p => p.file === 'blog.html') && fs.existsSync(path.join(ROOT, 'blog-template.html'))) {
    urls.push('  <url>\n    <loc>' + SITE + '/blog</loc>\n  </url>');
  }
  const sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls.join('\n') + '\n</urlset>\n';

  // blog.html
  const posts = pages.filter(p => p.art && p.title).sort((a, b) =>
    (b.published || '').localeCompare(a.published || '') || a.file.localeCompare(b.file));
  const CODE = /^([A-Z]{2,6}-\d{1,3})\b/;
  const card = p => {
    const m = p.title.match(CODE);
    return '<article class="blog-card"><span class="card-num' + (m ? '' : ' tip') + '">' + esc(m ? m[1] : 'Guide') + '</span><h2><a href="' + esc(p.file) + '">' + esc(p.title) + '</a></h2>' +
      (p.desc ? '<p>' + esc(p.desc) + '</p>' : '') +
      '<p class="meta">' + esc(prettyDate(p.published)) + '</p>' +
      '<a class="read-link" href="' + esc(p.file) + '" aria-label="' + esc('Read: ' + p.title) + '">Read the full guide →</a></article>';
  };
  const courseGuides = posts.filter(p => CODE.test(p.title));
  const checklists = posts.filter(p => !CODE.test(p.title));
  const group = (title, sub, list) => list.length ? '<h2 class="group-title">' + title + '</h2><p class="group-sub">' + sub + '</p><div class="grid">' + list.map(card).join('') + '</div>' : '';
  const cards = group('Subject-code guides', 'Study process, topic groups and original answer planning, organised by course code.', courseGuides) +
    group('Student guides', 'Practical, evergreen guides on dates and rules, the exam form, re-evaluation and choosing study material.', checklists);
  const tplPath = path.join(ROOT, 'blog-template.html');
  if (!fs.existsSync(tplPath)) throw new Error('blog-template.html not found in ' + ROOT);
  const tpl = fs.readFileSync(tplPath, 'utf8');
  if (!tpl.includes('<!--SHC_POSTS-->')) throw new Error('blog-template.html has no <!--SHC_POSTS--> marker');
  if (!posts.length) throw new Error('no pages with Article JSON-LD found, so the blog would be empty');
  fs.writeFileSync(path.join(ROOT, 'blog.html'), tpl.replace('<!--SHC_COUNT-->', String(posts.length)).replace('<!--SHC_POSTS-->', cards).replace('<meta name="robots" content="noindex,follow">', '<meta name="robots" content="index,follow">').split(SITE + '/blog.html').join(SITE + '/blog'));
  fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), sitemap);

  // Make page canonical and og:url match the clean URL that cleanUrls serves.
  // Build-time only: source files in git are not changed.
  let canonFixed = 0;
  for (const p of pages) {
    if (p.file === 'index.html' || p.file === 'blog.html') continue;
    const fp = path.join(ROOT, p.file);
    const h = fs.readFileSync(fp, 'utf8');
    const h2 = h.split(SITE + '/' + p.file).join(SITE + '/' + p.file.replace(/\.html$/, ''));
    if (h2 !== h) { fs.writeFileSync(fp, h2); canonFixed++; }
  }
  // dashboard: noindex; course and dashboard: make sure a canonical link exists.
  for (const f of new Set([...NOINDEX_FILES, ...CANONICAL_FILES])) {
    const fp = path.join(ROOT, f);
    if (!fs.existsSync(fp)) continue;
    let h = fs.readFileSync(fp, 'utf8');
    const add = [];
    if (NOINDEX_FILES.has(f) && !/<meta[^>]*name=["']robots["']/i.test(h)) add.push('<meta name="robots" content="noindex,nofollow">');
    if (CANONICAL_FILES.has(f) && !/<link[^>]*rel=["']canonical["']/i.test(h)) add.push('<link rel="canonical" href="' + SITE + '/' + f.replace(/\.html$/, '') + '">');
    if (add.length && /<\/head>/i.test(h)) { h = h.replace(/<\/head>/i, add.join('\n') + '\n</head>'); fs.writeFileSync(fp, h); }
  }
  applyMaintenance();
  cleanInternalLinks();
  cleanSearchLinks();

// Internal links are rewritten to the clean URL that cleanUrls actually serves.
// Vercel 308-redirects /page.html to /page, so every internal link that still says
// .html makes Google record "Page with redirect" instead of indexing the target.
// This is build-time only; the files in git are left alone.
// "Most searched course codes" blocks link to /?search=CODE, which Google records as an
// alternative canonical of the homepage. Point them at the real course page when one
// exists, and nofollow them when it does not. Build-time only.
function cleanSearchLinks() {
  const files = new Set(fs.readdirSync(ROOT).filter(f => f.endsWith('.html')));
  const pick = (code) => {
    const c = code.toLowerCase();
    for (const cand of [c + '-assignment-english', c + '-assignment', c + '-assignment-hindi', c + '-syllabus']) {
      if (files.has(cand + '.html')) return '/' + cand;
    }
    return null;
  };
  const re = /<a\b([^>]*?)href="https:\/\/www\.studenthelpclub\.in\/\?search=([A-Za-z0-9-]{3,})"([^>]*)>/g;
  let converted = 0, nofollowed = 0, pages = 0;
  for (const f of fs.readdirSync(ROOT)) {
    if (!f.endsWith('.html') || SKIP_FILES.has(f)) continue;
    const fp = path.join(ROOT, f);
    const before = fs.readFileSync(fp, 'utf8');
    const after = before.replace(re, (m, pre, code, post) => {
      const target = pick(code);
      if (target) { converted++; return '<a' + pre + 'href="' + target + '"' + post + '>'; }
      nofollowed++;
      const attrs = pre + post;
      if (/rel=["'][^"']*nofollow/i.test(attrs)) return m;
      if (/rel=["']/i.test(attrs)) return m.replace(/rel=["']([^"']*)["']/, (x, v) => 'rel="' + v + ' nofollow"');
      return '<a' + pre + 'href="https://www.studenthelpclub.in/?search=' + code + '" rel="nofollow"' + post + '>';
    });
    if (after !== before) { fs.writeFileSync(fp, after); pages++; }
  }
  console.log('SHC build: search links to course pages ' + converted + ', nofollow ' + nofollowed + ', in ' + pages + ' pages');
}

function cleanInternalLinks() {
  // The regex has already eaten ".html", so `path` arrives without it.
  const skip = new Set(['404']);
  const rewrite = (html) => html.replace(/href=(["'])([^"']*?)\.html(#[^"']*)?\1/g, (m, q, path, hash) => {
    if (/^[a-z][a-z0-9+.-]*:/i.test(path) || path.startsWith('//')) return m; // external
    const file = path.split('/').pop();
    if (skip.has(file)) return m;
    const tail = hash || '';
    if (file === 'index') return 'href=' + q + '/' + tail + q;
    if (path.startsWith('/')) return 'href=' + q + path + tail + q;
    return 'href=' + q + '/' + path + tail + q;
  });
  let files = 0, links = 0;
  for (const f of fs.readdirSync(ROOT)) {
    if (!f.endsWith('.html') || SKIP_FILES.has(f)) continue;
    const fp = path.join(ROOT, f);
    const before = fs.readFileSync(fp, 'utf8');
    const after = rewrite(before);
    if (after !== before) {
      links += (before.match(/href=(["'])[^"']*\.html/g) || []).length;
      files++;
      fs.writeFileSync(fp, after);
    }
  }
  console.log('SHC build: clean URLs in internal links, ' + links + ' links in ' + files + ' pages');
}

  console.log('SHC build: canonical/og:url cleaned in ' + canonFixed + ' pages');
  console.log('SHC build: ' + pages.length + ' sitemap URLs, ' + posts.length + ' blog cards');
}

main().catch(e => {
  // Fail loudly: the deploy turns red in Vercel and the last good version stays live.
  // Nothing is overwritten when this happens (files are written only at the very end).
  console.error('SHC build FAILED: ' + e.message);
  process.exit(1);
});
