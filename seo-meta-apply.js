// Build step (runs last, after seo-dedupe-titles.js). Applies the reviewed metadata map in
// seo-meta-map.json to every page: <title>, meta description, canonical, og:title/description/url
// and twitter:title/description when the page already has them. Nothing in <body>, <script> or
// <style> is touched, and the file is written back as UTF-8 with its original bytes everywhere
// else, so Hindi text is unchanged.
//
// Build-time only, like build.js and seo.js: the files in git are not rewritten.
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;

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

let pages = 0;
for (const f of Object.keys(map)) {
  const fp = path.join(ROOT, f);
  if (!fs.existsSync(fp)) continue;
  let h = fs.readFileSync(fp, 'utf8');
  const before = h;
  const e = map[f];

  if (e.t) {
    h = h.replace(/<title[^>]*>[\s\S]*?<\/title>/, '<title>' + escText(e.t) + '</title>');
    h = h.replace(/(<meta\s+property="og:title"\s+content=")([\s\S]*?)(")/, (m, a, b, c) => a + escAttr(e.t) + c);
    h = h.replace(/(<meta\s+name="twitter:title"\s+content=")([\s\S]*?)(")/, (m, a, b, c) => a + escAttr(e.t) + c);
  }
  if (e.d) {
    const hadDesc = /<meta[^>]*name=["']description["']/i.test(h);
    if (hadDesc) {
      h = h.replace(/(<meta\s+name="description"\s+content=")([\s\S]*?)(")/, (m, a, b, c) => a + escAttr(e.d) + c);
    } else {
      h = h.replace(/<\/head>/i, '<meta name="description" content="' + escAttr(e.d) + '">\n</head>');
    }
    h = h.replace(/(<meta\s+property="og:description"\s+content=")([\s\S]*?)(")/, (m, a, b, c) => a + escAttr(e.d) + c);
    h = h.replace(/(<meta\s+name="twitter:description"\s+content=")([\s\S]*?)(")/, (m, a, b, c) => a + escAttr(e.d) + c);
  }
  if (e.c) {
    const hadCanon = /<link[^>]*rel=["']canonical["']/i.test(h);
    if (hadCanon) {
      h = h.replace(/(<link[^>]*rel=["']canonical["'][^>]*href=")([^"]*)(")/, (m, a, b, c) => a + e.c + c);
    } else if (f !== '404.html') {
      h = h.replace(/<\/head>/i, '<link rel="canonical" href="' + e.c + '">\n</head>');
    }
    h = h.replace(/(<meta\s+property="og:url"\s+content=")([\s\S]*?)(")/, (m, a, b, c) => a + e.c + c);
  }
  if (h !== before) {
    fs.writeFileSync(fp, h);
    pages++;
  }
}
// One Open Graph card for the whole site: 1200x630, logo plus one line of offer. Page-specific
// preview images were 900x1273 portrait PDF renders, which crop badly in a timeline card.
const OG_IMAGE = 'https://www.studenthelpclub.in/og-image.png';
let ogPages = 0;
const htmlFiles = [];
for (const d of [ROOT].concat(fs.readdirSync(ROOT).filter(x => { try { return fs.statSync(path.join(ROOT, x)).isDirectory(); } catch (e) { return false; } }).map(x => path.join(ROOT, x)))) {
  for (const x of fs.readdirSync(d)) {
    if (!x.endsWith('.html')) continue;
    htmlFiles.push(d === ROOT ? x : path.join(path.basename(d), x));
  }
}
for (const f of htmlFiles) {
  const fp = path.join(ROOT, f);
  let h = fs.readFileSync(fp, 'utf8');
  const e = map[f] || {};
  if (!/property=["']og:title["']/i.test(h) && !e.og && !e.tc) continue;
  const before = h;
  if (/property=["']og:image["']/i.test(h)) {
    h = h.replace(/(<meta\s+property="og:image"\s+content=")([\s\S]*?)(")/, (m, a, b, c) => a + OG_IMAGE + c);
  } else {
    h = h.replace(/(<meta\s+property="og:title"[^>]*>)/i, (m) => m + '\n<meta property="og:image" content="' + OG_IMAGE + '">');
  }
  if (!/property=["']og:image:width["']/i.test(h)) {
    h = h.replace(/(<meta\s+property="og:image"[^>]*>)/i, (m) => m + '\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">');
  } else {
    h = h.replace(/(<meta\s+property="og:image:width"\s+content=")[^"]*(")/, (m, a, c) => a + '1200' + c);
    h = h.replace(/(<meta\s+property="og:image:height"\s+content=")[^"]*(")/, (m, a, c) => a + '630' + c);
  }
  if (/name=["']twitter:image["']/i.test(h)) {
    h = h.replace(/(<meta\s+name="twitter:image"\s+content=")([\s\S]*?)(")/, (m, a, b, c) => a + OG_IMAGE + c);
  } else {
    h = h.replace(/<\/head>/i, '<meta name="twitter:image" content="' + OG_IMAGE + '">\n</head>');
  }
  if (!/name=["']twitter:card["']/i.test(h) || e.tc) {
    h = h.replace(/<\/head>/i, '<meta name="twitter:card" content="summary_large_image">\n</head>');
  }
  if (h !== before) { fs.writeFileSync(fp, h); ogPages++; }
}
console.log('og card set on ' + ogPages + ' pages');

// 404 must stay out of the index and carry no canonical.
try {
  const fp404 = path.join(ROOT, '404.html');
  if (fs.existsSync(fp404)) {
    let h = fs.readFileSync(fp404, 'utf8');
    const b = h;
    if (!/<meta[^>]*name=["']robots["']/i.test(h)) h = h.replace(/<\/head>/i, '<meta name="robots" content="noindex,nofollow">\n</head>');
    h = h.replace(/<link[^>]*rel=["']canonical["'][^>]*>\s*/i, '');
    if (h !== b) fs.writeFileSync(fp404, h);
  }
} catch (e) { console.log('404 guard skipped: ' + e.message); }

console.log('seo meta map applied to ' + pages + ' pages of ' + Object.keys(map).length + ' mapped');
