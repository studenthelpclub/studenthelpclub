// Student Help Club shared theme injector.
// Runs last in the Vercel build chain, after build.js/optimize.js/seo.js/
// guides.js/hub-links.js, so it also covers the pages those steps generate
// (blog.html, all-courses.html, guides.html, guides/*.html).
// It adds one stylesheet link (/theme.css, the homepage design system) as
// the last thing in <head>, tags <body> with the page name so app screens
// (dashboard, login) can keep their own surface, and adds the cookie
// consent banner script (/cookies.js) before </body>. Nothing else is
// touched: no title, meta, canonical, URL or content change. Idempotent.
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const LINK = '<link rel="stylesheet" href="/theme.css">';
const COOKIE_SCRIPT = '<script src="/cookies.js" defer></script>';
// Search-engine ownership files must stay byte-identical; templates and
// error/redirect shells carry no theme of their own to unify.
const SKIP = /^(google[0-9a-z]+|blog-template)\.html$/i;

function htmlFiles(dir, depth) {
  let out = [];
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return out; }
  for (const e of entries) {
    if (e.isDirectory()) {
      if (depth < 2 && !['api', 'pv', 'scripts', '.github', 'node_modules'].includes(e.name)) {
        out = out.concat(htmlFiles(path.join(dir, e.name), depth + 1));
      }
    } else if (e.name.endsWith('.html') && !SKIP.test(e.name)) {
      out.push(path.join(dir, e.name));
    }
  }
  return out;
}

let themed = 0, already = 0, skipped = 0;
for (const fp of htmlFiles(ROOT, 0)) {
  let h;
  try { h = fs.readFileSync(fp, 'utf8'); } catch (e) { skipped++; continue; }
  if (!/<\/head>/i.test(h) || !/<body[\s>]/i.test(h)) { skipped++; continue; }
  const before = h;
  if (!h.includes('href="/theme.css"')) {
    h = h.replace(/<\/head>/i, LINK + '\n</head>');
  } else {
    already++;
  }
  if (!h.includes('src="/cookies.js"')) {
    if (/<\/body>/i.test(h)) {
      h = h.replace(/<\/body>/i, COOKIE_SCRIPT + '\n</body>');
    } else {
      h = h + '\n' + COOKIE_SCRIPT + '\n';
    }
  }
  const page = path.basename(fp).replace(/\.html$/i, '').toLowerCase();
  if (!/<body[^>]*\bdata-shc-page=/i.test(h)) {
    h = h.replace(/<body(?=[\s>])/i, '<body data-shc-page="' + page + '"');
  }
  if (h !== before) { fs.writeFileSync(fp, h); themed++; }
}
console.log('SHC theme: homepage theme linked on ' + themed + ' pages (' + already + ' already had it, ' + skipped + ' skipped)');
