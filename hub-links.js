// Adds one link from every assignment page to its programme hub
// (<code>-solved-assignments.html). Runs on every Vercel deploy after the other
// build steps. The pages a hub owns are read from the hub page itself, so the
// mapping never has to be guessed. Idempotent: a page already linking to its
// hub is left alone.
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const MARK = 'data-shc-hub';

// Different programmes get different wording, so 30+ hubs do not all read the
// same sentence. Within one programme every page uses the same line.
const TPL = [
  (c) => ({ s: `Looking for another ${c} paper? Every ${c} subject with a solved assignment is listed together.`, a: `All ${c} solved assignments` }),
  (c) => ({ s: `This is one of the ${c} papers. The programme page lists every ${c} subject we have.`, a: `the ${c} solved assignments list` }),
  (c) => ({ s: `Want the rest of ${c}? All ${c} solved assignments are on one page.`, a: `every ${c} solved assignment` }),
  (c) => ({ s: `${c} has more subjects than this one. The programme page collects them all.`, a: `all ${c} solved assignments` }),
  (c) => ({ s: `See every ${c} subject, with prices and previews, in one place.`, a: `the ${c} solved assignments page` }),
  (c) => ({ s: `Other ${c} subjects sit on the programme page, next to this one.`, a: `the full ${c} list` }),
];

function run() {
  let hubs = [];
  try { hubs = fs.readdirSync(ROOT).filter((f) => /-solved-assignments\.html$/.test(f)); } catch (e) { return; }
  let total = 0;
  const report = [];
  for (const hub of hubs) {
    const prefix = hub.replace(/-solved-assignments\.html$/, '');
    if (prefix === 'other-programmes') { report.push('other-programmes: catch-all listing page, skipped'); continue; }
    const code = prefix.toUpperCase();
    let hubHtml = '';
    try { hubHtml = fs.readFileSync(path.join(ROOT, hub), 'utf8'); } catch (e) { continue; }
    const owned = new Set();
    const linkRe = /href="(?:https:\/\/www\.studenthelpclub\.in)?\/?([a-z]+-\d+-assignment(?:-english)?)(?:\.html)?"/g;
    let m;
    while ((m = linkRe.exec(hubHtml))) owned.add(m[1] + '.html');
    if (!owned.size) { report.push(prefix + ': hub links no assignment pages, nothing to link back'); continue; }
    let h = 0;
    for (const ch of prefix) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const t = TPL[h % TPL.length](code);
    const block = '<section class="mt-8" ' + MARK + '><p class="text-sm">' + t.s +
      ' <a class="text-indigo-600 font-semibold underline" href="/' + prefix + '-solved-assignments">' + t.a + '</a>.</p></section>';
    let n = 0, seen = 0, already = 0;
    for (const f of owned) {
      try {
        const p = path.join(ROOT, f);
        if (!fs.existsSync(p)) continue;
        seen++;
        let s = fs.readFileSync(p, 'utf8');
        if (s.indexOf(MARK) >= 0 || s.indexOf('href="/' + prefix + '-solved-assignments') >= 0) { already++; continue; }
        const i = s.lastIndexOf('</main>');
        if (i < 0) continue;
        fs.writeFileSync(p, s.slice(0, i) + block + s.slice(i));
        n++;
      } catch (e) { /* one bad page must not stop the build */ }
    }
    total += n;
    report.push(prefix + ': ' + n + ' added, ' + already + ' already linked, ' + seen + ' pages owned');
  }
  console.log('hub links: ' + total + ' assignment pages updated');
  for (const r of report) console.log('  ' + r);
}
run();
