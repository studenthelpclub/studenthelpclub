// Build step (runs last, after guides.js). Applies the reviewed metadata map in
// seo-meta-map.json to every page: <title>, meta description, canonical, og:title/description/url
// and twitter:title/description, plus one site-wide 1200x630 Open Graph card
// (og:image, og:image:width/height, twitter:image, twitter:card).
//
// Every tag is found by its property/name key, not by attribute order, because the pages are
// written by four different generators and order the attributes differently.
//
// Nothing in <body>, <script> or <style> is touched, and each file is written back as UTF-8 with
// its original bytes everywhere else, so Hindi text is unchanged.
//
// Build-time only, like build.js and seo.js: the files in git are not rewritten.
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const SITE = 'https://www.studenthelpclub.in';
const OG_IMAGE = SITE + '/og-image.png';

const escAttr = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;')
  .replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escText = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

let map;
try {
  map = JSON.parse(fs.readFileSync(path.join(ROOT, 'seo-meta-map.json'), 'utf8'));
} catch (e) {
  console.log('seo meta map: skipped, ' + e.message);
  map = {};
}

const META_RE = /<meta\b[^>]*>/gi;
function attrOf(tag, name) {
  const m = tag.match(new RegExp(name + '\\s*=\\s*("([^"]*)"|\'([^\']*)\')', 'i'));
  if (!m) return null;
  return m[2] !== undefined ? m[2] : m[3];
}
function keyOf(tag) {
  return String(attrOf(tag, 'property') || attrOf(tag, 'name') || '').toLowerCase();
}
function eachMeta(h, fn) {
  let done = false;
  const out = h.replace(new RegExp(META_RE.source, 'gi'), tag => {
    if (done) return tag;
    const r = fn(tag);
    if (r !== undefined) { done = true; return r; }
    return tag;
  });
  return { h: out, done };
}
function hasMeta(h, key) {
  let found = false;
  h.replace(new RegExp(META_RE.source, 'gi'), tag => {
    if (!found && keyOf(tag) === key) found = true;
    return tag;
  });
  return found;
}
function setMeta(h, key, content) {
  return eachMeta(h, tag => {
    if (keyOf(tag) !== key) return undefined;
    const prop = attrOf(tag, 'property') !== null;
    return '<meta ' + (prop ? 'property' : 'name') + '="' + key + '" content="' + escAttr(content) + '"/>';
  });
}
function insertAfterMeta(h, key, snippet) {
  return eachMeta(h, tag => (keyOf(tag) === key ? tag + '\n' + snippet : undefined));
}
function setCanonical(h, href) {
  return (function () {
    let done = false;
    const out = h.replace(/<link\b[^>]*>/gi, tag => {
      if (done || !/rel\s*=\s*["']canonical["']/i.test(tag)) return tag;
      done = true;
      if (/href\s*=\s*"[^"]*"/i.test(tag)) return tag.replace(/href\s*=\s*"[^"]*"/i, 'href="' + href + '"');
      if (/href\s*=\s*'[^']*'/i.test(tag)) return tag.replace(/href\s*=\s*'[^']*'/i, 'href="' + href + '"');
      return tag.replace(/\/?>$/, ' href="' + href + '"/>');
    });
    return { h: out, done: done };
  })();
}

// ---- pass 1: the reviewed map (title, description, canonical, og/twitter title+description) ----
let pages = 0;
for (const f of Object.keys(map)) {
  const fp = path.join(ROOT, f);
  if (!fs.existsSync(fp)) continue;
  let h = fs.readFileSync(fp, 'utf8');
  const before = h;
  const e = map[f];

  if (e.t) {
    h = h.replace(/<title[^>]*>[\s\S]*?<\/title>/, '<title>' + escText(e.t) + '</title>');
    h = setMeta(h, 'og:title', e.t).h;
    h = setMeta(h, 'twitter:title', e.t).h;
  }
  if (e.d) {
    let r = setMeta(h, 'description', e.d);
    if (r.done) h = r.h;
    else h = h.replace(/<\/head>/i, '<meta name="description" content="' + escAttr(e.d) + '"/>\n</head>');
    h = setMeta(h, 'og:description', e.d).h;
    h = setMeta(h, 'twitter:description', e.d).h;
  }
  if (e.c) {
    let r = setCanonical(h, e.c);
    if (r.done) h = r.h;
    else if (f !== '404.html') h = h.replace(/<\/head>/i, '<link rel="canonical" href="' + e.c + '"/>\n</head>');
    h = setMeta(h, 'og:url', e.c).h;
  }
  if (h !== before) {
    fs.writeFileSync(fp, h);
    pages++;
  }
}

// ---- pass 2: one 1200x630 Open Graph card for every page that carries OG tags ----
let ogPages = 0;
const htmlFiles = [];
for (const d of [ROOT].concat(fs.readdirSync(ROOT).filter(x => {
  try { return fs.statSync(path.join(ROOT, x)).isDirectory(); } catch (err) { return false; }
}).map(x => path.join(ROOT, x)))) {
  for (const x of fs.readdirSync(d)) {
    if (!x.endsWith('.html')) continue;
    htmlFiles.push(d === ROOT ? x : path.join(path.basename(d), x));
  }
}
for (const f of htmlFiles) {
  const fp = path.join(ROOT, f);
  let h = fs.readFileSync(fp, 'utf8');
  const e = map[f] || {};
  if (!hasMeta(h, 'og:title') && !e.og && !e.tc) continue;
  const before = h;

  let r = setMeta(h, 'og:image', OG_IMAGE);
  h = r.h;
  if (!r.done) {
    if (hasMeta(h, 'og:title')) h = insertAfterMeta(h, 'og:title', '<meta property="og:image" content="' + OG_IMAGE + '"/>').h;
    else h = h.replace(/<\/head>/i, '<meta property="og:image" content="' + OG_IMAGE + '"/>\n</head>');
  }
  if (hasMeta(h, 'og:image:width')) {
    h = setMeta(h, 'og:image:width', '1200').h;
    h = setMeta(h, 'og:image:height', '630').h;
  } else {
    h = insertAfterMeta(h, 'og:image', '<meta property="og:image:width" content="1200"/>\n<meta property="og:image:height" content="630"/>').h;
  }
  r = setMeta(h, 'twitter:image', OG_IMAGE);
  h = r.h;
  if (!r.done) h = h.replace(/<\/head>/i, '<meta name="twitter:image" content="' + OG_IMAGE + '"/>\n</head>');
  if (!hasMeta(h, 'twitter:card') || e.tc) {
    const c = setMeta(h, 'twitter:card', 'summary_large_image');
    h = c.h;
    if (!c.done) h = h.replace(/<\/head>/i, '<meta name="twitter:card" content="summary_large_image"/>\n</head>');
  }

  if (h !== before) { fs.writeFileSync(fp, h); ogPages++; }
}
console.log('og card set on ' + ogPages + ' pages');

// ---- pass 3: max-image-preview:large so Discover can show a large thumbnail ----
let previewPages = 0;
for (const f of htmlFiles) {
  if (f === '404.html') continue;
  const fp = path.join(ROOT, f);
  let h = fs.readFileSync(fp, 'utf8');
  const before = h;
  let done = false;
  h = h.replace(new RegExp(META_RE.source, 'gi'), tag => {
    if (done || keyOf(tag) !== 'robots') return tag;
    done = true;
    if (/noindex/i.test(tag)) return tag;
    const cur = (attrOf(tag, 'content') || 'index, follow').trim().replace(/,\s*$/, '');
    if (/max-image-preview/i.test(cur)) return tag;
    return '<meta name="robots" content="' + escAttr(cur + ', max-image-preview:large') + '"/>';
  });
  if (!done) h = h.replace(/<\/head>/i, '<meta name="robots" content="index, follow, max-image-preview:large"/>\n</head>');
  if (h !== before) { fs.writeFileSync(fp, h); previewPages++; }
}
console.log('max-image-preview set on ' + previewPages + ' pages');

// ---- pass 4: drop invented publication dates from JSON-LD ----
let datePages = 0;
for (const f of htmlFiles) {
  const fp = path.join(ROOT, f);
  let h = fs.readFileSync(fp, 'utf8');
  if (!/datePublished|dateModified/.test(h)) continue;
  const before = h;
  h = h.replace(/(<script[^>]*application\/ld\+json[^>]*>)([\s\S]*?)(<\/script>)/gi, (all, open, body, close) => {
    let obj;
    try { obj = JSON.parse(body); } catch (err) { return all; }
    const strip = o => {
      if (!o || typeof o !== 'object') return;
      if (Array.isArray(o)) { o.forEach(strip); return; }
      delete o.datePublished;
      delete o.dateModified;
      Object.values(o).forEach(strip);
    };
    strip(obj);
    return open + JSON.stringify(obj) + close;
  });
  if (h !== before) { fs.writeFileSync(fp, h); datePages++; }
}
console.log('publication dates removed on ' + datePages + ' pages');

// ---- pass 5: internal links use the clean address, not the .html file ----
// Google reports 129 pages under both /x and /x.html, which splits impressions and CTR.
// The canonical already points at the clean address; this makes the links agree with it.
let linkPages = 0, linkCount = 0;
for (const f of htmlFiles) {
  if (f === '404.html') continue;
  const fp = path.join(ROOT, f);
  let h = fs.readFileSync(fp, 'utf8');
  const before = h;
  h = h.replace(/href="(\/)?([A-Za-z0-9._-]+)\.html(#[^"]*)?"/g, (all, slash, name, hash) => {
    if (/^https?:/i.test(name)) return all;
    linkCount++;
    if (name.toLowerCase() === 'index') return 'href="/' + (hash || '') + '"';
    return 'href="' + (slash ? '/' : '') + name + (hash || '') + '"';
  });
  if (h !== before) { fs.writeFileSync(fp, h); linkPages++; }
}
console.log('clean links: ' + linkCount + ' links rewritten on ' + linkPages + ' pages');

// ---- pass 6: one price symbol everywhere ----
// Vishal, 24 Dec 2026: Hindi pages show ₹25 and English pages show "Rs 25" for the same thing.
// The rupee sign is the same price, so every page uses it.
let pricePages = 0;
for (const f of htmlFiles) {
  const fp = path.join(ROOT, f);
  let h = fs.readFileSync(fp, 'utf8');
  const before = h;
  h = h.replace(/\bRs\.?\s?25(?![0-9])/g, '₹25');
  if (h !== before) { fs.writeFileSync(fp, h); pricePages++; }
}
console.log('price symbol unified on ' + pricePages + ' pages');

// ---- 404 must stay out of the index and carry no canonical ----
try {
  const fp404 = path.join(ROOT, '404.html');
  if (fs.existsSync(fp404)) {
    let h = fs.readFileSync(fp404, 'utf8');
    const b = h;
    if (!hasMeta(h, 'robots')) h = h.replace(/<\/head>/i, '<meta name="robots" content="noindex,nofollow"/>\n</head>');
    h = h.replace(/<link\b[^>]*rel=["']canonical["'][^>]*>\s*/i, '');
    if (h !== b) fs.writeFileSync(fp404, h);
  }
} catch (e) { console.log('404 guard skipped: ' + e.message); }

console.log('seo meta map applied to ' + pages + ' pages of ' + Object.keys(map).length + ' mapped');
