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
