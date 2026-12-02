// Student Help Club: build-time speed optimizer. Runs after build.js on every deploy.
// 1) Swaps the Tailwind CDN script for the prebuilt /tw.css (same styles, no runtime compile).
// 2) Moves big inline base64 JPEG previews to /pv/*.jpg files (same bytes, same image).
// Only the build output is changed. Source files in the repo stay as they are.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const CDN = /<script[^>]*src=["']https:\/\/cdn\.tailwindcss\.com[^"']*["'][^>]*>\s*<\/script>/gi;
const hasCss = fs.existsSync(path.join(ROOT, 'tw.css'));
const PV = path.join(ROOT, 'pv');
let swapped = 0, moved = 0, savedBytes = 0;

function main() {
  const files = fs.readdirSync(ROOT).filter(f => f.endsWith('.html'));
  for (const f of files) {
    const fp = path.join(ROOT, f);
    let h = fs.readFileSync(fp, 'utf8');
    const orig = h;
    if (hasCss && CDN.test(h)) {
      CDN.lastIndex = 0;
      // The CDN adds its styles last in <head>, so the stylesheet goes last too (keeps the same cascade order).
      h = h.replace(CDN, '');
      h = h.replace(/<\/head>/i, '<link rel="stylesheet" href="/tw.css">\n</head>');
      swapped++;
    }
    CDN.lastIndex = 0;
    h = h.replace(/data:image\/jpeg;base64,([A-Za-z0-9+\/=]{20000,})/g, (m, b64) => {
      const buf = Buffer.from(b64, 'base64');
      const name = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16) + '.jpg';
      if (!fs.existsSync(PV)) fs.mkdirSync(PV);
      fs.writeFileSync(path.join(PV, name), buf);
      moved++; savedBytes += m.length;
      return '/pv/' + name;
    });
    if (h !== orig) fs.writeFileSync(fp, h);
  }
  console.log('SHC optimize: tailwind swapped on ' + swapped + ' pages, ' + moved + ' inline images moved (' + Math.round(savedBytes / 1024) + ' KB out of HTML)');
}

try { main(); } catch (e) {
  console.error('SHC optimize FAILED: ' + e.message);
  process.exit(1);
}
