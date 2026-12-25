// Adds one link from every assignment page to its programme hub
// (<code>-solved-assignments.html). Runs on every Vercel deploy, last in the
// chain, so the link survives every other build step.
//
// A page belongs to the hub that shares its subject prefix: bege-101-assignment
// links to /bege-solved-assignments. A page whose prefix has no hub of its own
// is left alone rather than pointed at a programme it may not belong to.
// Idempotent: a page that already links to any programme hub is skipped, so a
// page never carries two of these links.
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
  let files = [];
  try { files = fs.readdirSync(ROOT); } catch (e) { return; }
  const hubs = files.filter((f) => /^[a-z]+-solved-assignments\.html$/.test(f))
    .map((f) => f.replace(/-solved-assignments\.html$/, ''))
    .filter((p) => p !== 'other-programmes');
  const hubSet = new Set(hubs);
  const pages = files.filter((f) => /^[a-z]+-\d+-assignment(?:-english)?\.html$/.test(f));
  const byHub = new Map();
  const noHub = new Set();
  for (const f of pages) {
    const prefix = f.replace(/-\d+-assignment(?:-english)?\.html$/, '');
    if (hubSet.has(prefix)) {
      if (!byHub.has(prefix)) byHub.set(prefix, []);
      byHub.get(prefix).push(f);
    } else {
      noHub.add(prefix);
    }
  }
  let total = 0;
  const report = [];
  for (const hub of hubs) {
    const list = byHub.get(hub) || [];
    if (!list.length) { report.push(hub + ': no assignment pages of its own prefix, nothing to link from'); continue; }
    const code = hub.toUpperCase();
    let h = 0;
    for (const ch of hub) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const t = TPL[h % TPL.length](code);
    const block = '<section class="mt-8" ' + MARK + '><p class="text-sm">' + t.s +
      ' <a class="text-indigo-600 font-semibold underline" href="/' + hub + '-solved-assignments">' + t.a + '</a>.</p></section>';
    let n = 0, already = 0;
    for (const f of list) {
      try {
        const p = path.join(ROOT, f);
        let s = fs.readFileSync(p, 'utf8');
        if (s.indexOf('-solved-assignments') >= 0) { already++; continue; }
        const main = s.lastIndexOf('</main>');
        const body = s.lastIndexOf('</body>');
        const at = main >= 0 ? main : body;
        if (at < 0) continue;
        fs.writeFileSync(p, s.slice(0, at) + block + s.slice(at));
        n++;
      } catch (e) { /* one bad page must not stop the build */ }
    }
    total += n;
    report.push(hub + ': ' + n + ' linked, ' + already + ' already had a hub link, ' + list.length + ' pages');
  }
  console.log('hub links: ' + total + ' assignment pages updated');
  for (const r of report) console.log('  ' + r);
  if (noHub.size) console.log('  prefixes with no hub of their own: ' + Array.from(noHub).sort().join(', '));
}
run();
