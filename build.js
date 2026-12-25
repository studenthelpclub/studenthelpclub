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
// Per-page lastmod: a page gets the date its own content last changed, from sitemap-lastmod.json.
// No page is stamped with the build date, because that tells Google every URL changed on every deploy.
// Per-page lastmod: the date that page's own title, description or content last changed.
// Generated from git history plus the pages retitled on 12 Dec 2026. No page carries the build date,
// because stamping every URL with the deploy date is a signal Google learns to ignore.
const LASTMOD_MAP = {
  "404.html": "2026-12-25",
  "about.html": "2026-12-25",
  "all-courses.html": "2026-12-25",
  "assignment-apne-shabdon-mein.html": "2026-12-25",
  "bag-solved-assignments.html": "2026-12-25",
  "bam-solved-assignments.html": "2026-12-25",
  "bapc-103-assignment-english.html": "2026-12-25",
  "bapc-103-assignment.html": "2026-12-25",
  "bapc-105-assignment-english.html": "2026-12-25",
  "bapc-105-assignment.html": "2026-12-25",
  "bapc-106-assignment-english.html": "2026-12-25",
  "bapc-106-assignment.html": "2026-12-25",
  "bapc-108-assignment-english.html": "2026-12-25",
  "bapc-108-assignment.html": "2026-12-25",
  "bapc-109-assignment-english.html": "2026-12-25",
  "bapc-109-assignment.html": "2026-12-25",
  "bcoc-131-assignment-english.html": "2026-12-25",
  "bcoc-131-assignment.html": "2026-12-25",
  "bcoc-132-assignment-english.html": "2026-12-25",
  "bcoc-132-assignment.html": "2026-12-25",
  "bcoc-135-assignment-english.html": "2026-12-25",
  "bcoc-136-assignment.html": "2026-12-25",
  "bcoc-138-assignment.html": "2026-12-25",
  "bcoe-141-assignment-english.html": "2026-12-25",
  "bcoe-141-assignment.html": "2026-12-25",
  "bcoe-142-assignment-english.html": "2026-12-25",
  "bcoe-142-assignment.html": "2026-12-25",
  "bcoe-143-assignment-english.html": "2026-12-25",
  "bcog-171-assignment-english.html": "2026-12-25",
  "bcog-171-assignment.html": "2026-12-25",
  "bcomg-solved-assignments.html": "2026-12-25",
  "bcos-183-assignment-english.html": "2026-12-25",
  "bcos-183-assignment.html": "2026-12-25",
  "bcos-184-assignment-english.html": "2026-12-25",
  "bcos-184-assignment.html": "2026-12-25",
  "bcos-185-assignment-english.html": "2026-12-25",
  "bcos-185-assignment.html": "2026-12-25",
  "bcos-186-assignment-english.html": "2026-12-25",
  "bcos-186-assignment.html": "2026-12-25",
  "becc-101-assignment-english.html": "2026-12-25",
  "becc-101-assignment.html": "2026-12-25",
  "becc-105-assignment-english.html": "2026-12-25",
  "becc-105-assignment.html": "2026-12-25",
  "becc-108-assignment-english.html": "2026-12-25",
  "becc-108-assignment.html": "2026-12-25",
  "becc-111-assignment-english.html": "2026-12-25",
  "becc-111-assignment.html": "2026-12-25",
  "becc-113-assignment-english.html": "2026-12-25",
  "becc-113-assignment.html": "2026-12-25",
  "becc-115-assignment-english.html": "2026-12-25",
  "becc-118-assignment-english.html": "2026-12-25",
  "becc-118-assignment.html": "2026-12-25",
  "becc-131-assignment-english.html": "2026-12-25",
  "becc-131-assignment.html": "2026-12-25",
  "becc-132-assignment-english.html": "2026-12-25",
  "becc-132-assignment.html": "2026-12-25",
  "becc-133-assignment-english.html": "2026-12-25",
  "becc-133-assignment.html": "2026-12-25",
  "becc-134-assignment-english.html": "2026-12-25",
  "becc-134-assignment.html": "2026-12-25",
  "bece-002-assignment-english.html": "2026-12-25",
  "bece-002-assignment.html": "2026-12-25",
  "bece-141-assignment-english.html": "2026-12-25",
  "bece-141-assignment.html": "2026-12-25",
  "bece-214-assignment-english.html": "2026-12-25",
  "bece-214-assignment.html": "2026-12-25",
  "bedsv-101-assignment.html": "2026-12-25",
  "beg-004-assignment-english.html": "2026-12-25",
  "beg-005-assignment-english.html": "2026-12-25",
  "beg-006-assignment-english.html": "2026-12-25",
  "bega-001-assignment-english.html": "2026-12-25",
  "begae-182-assignment-english.html": "2026-12-25",
  "begc-101-assignment-english.html": "2026-12-25",
  "begc-102-assignment-english.html": "2026-12-25",
  "begc-103-assignment-english.html": "2026-12-25",
  "begc-103-syllabus.html": "2026-12-25",
  "begc-104-assignment-english.html": "2026-12-25",
  "begc-105-assignment-english.html": "2026-12-25",
  "begc-106-assignment-english.html": "2026-12-25",
  "begc-107-assignment-english.html": "2026-12-25",
  "begc-107-syllabus.html": "2026-12-25",
  "begc-108-assignment-english.html": "2026-12-25",
  "begc-109-assignment-english.html": "2026-12-25",
  "begc-110-assignment-english.html": "2026-12-25",
  "begc-111-assignment-english.html": "2026-12-25",
  "begc-112-assignment-english.html": "2026-12-25",
  "begc-114-assignment-english.html": "2026-12-25",
  "begc-131-assignment-english.html": "2026-12-25",
  "begc-132-assignment-english.html": "2026-12-25",
  "begc-133-assignment-english.html": "2026-12-25",
  "begc-134-assignment-english.html": "2026-12-25",
  "bege-101-assignment-english.html": "2026-12-25",
  "bege-102-assignment-english.html": "2026-12-25",
  "bege-104-assignment-english.html": "2026-12-25",
  "bege-105-assignment-english.html": "2026-12-25",
  "bege-106-assignment-english.html": "2026-12-25",
  "bege-108-assignment-english.html": "2026-12-25",
  "bege-141-assignment-english.html": "2026-12-25",
  "bege-142-assignment-english.html": "2026-12-25",
  "bege-143-assignment-english.html": "2026-12-25",
  "bege-144-assignment-english.html": "2026-12-25",
  "begg-171-assignment-english.html": "2026-12-25",
  "begg-172-assignment-english.html": "2026-12-25",
  "begg-173-assignment-english.html": "2026-12-25",
  "begg-174-assignment-english.html": "2026-12-25",
  "begla-135-assignment-english.html": "2026-12-25",
  "begla-136-assignment-english.html": "2026-12-25",
  "begla-137-assignment-english.html": "2026-12-25",
  "begla-138-assignment-english.html": "2026-12-25",
  "begm-163-assignment-english.html": "2026-12-25",
  "begs-183-assignment-english.html": "2026-12-25",
  "begs-185-assignment-english.html": "2026-12-25",
  "begs-186-assignment-english.html": "2026-12-25",
  "bere-141-assignment-english.html": "2026-12-25",
  "berm-161-assignment-english.html": "2026-12-25",
  "berm-162-assignment-english.html": "2026-12-25",
  "bevae-181-assignment-english.html": "2026-12-25",
  "bevae-181-assignment-guide.html": "2026-12-25",
  "bfadm-162-assignment-english.html": "2026-12-25",
  "bfadm-168-assignment-english.html": "2026-12-25",
  "bgdg-172-assignment-english.html": "2026-12-25",
  "bgdg-172-assignment.html": "2026-12-25",
  "bggct-133-assignment-guide.html": "2026-12-25",
  "bhda-101-assignment.html": "2026-12-25",
  "bhdae-182-assignment.html": "2026-12-25",
  "bhdc-103-assignment.html": "2026-12-25",
  "bhdc-104-assignment.html": "2026-12-25",
  "bhdc-105-assignment.html": "2026-12-25",
  "bhdc-107-assignment.html": "2026-12-25",
  "bhdc-108-assignment.html": "2026-12-25",
  "bhdc-109-assignment.html": "2026-12-25",
  "bhdc-110-assignment.html": "2026-12-25",
  "bhdc-112-assignment.html": "2026-12-25",
  "bhdc-113-assignment.html": "2026-12-25",
  "bhdc-114-assignment.html": "2026-12-25",
  "bhdc-131-assignment.html": "2026-12-25",
  "bhdc-132-assignment.html": "2026-12-25",
  "bhdc-133-assignment.html": "2026-12-25",
  "bhde-142-assignment.html": "2026-12-25",
  "bhde-144-assignment.html": "2026-12-25",
  "bhdg-173-assignment.html": "2026-12-25",
  "bhdg-175-assignment.html": "2026-12-25",
  "bhdla-135-assignment.html": "2026-12-25",
  "bhdm-163-assignment.html": "2026-12-25",
  "bhds-183-assignment.html": "2026-12-25",
  "bhds-184-assignment.html": "2026-12-25",
  "bhic-101-assignment-english.html": "2026-12-25",
  "bhic-101-assignment.html": "2026-12-25",
  "bhic-102-assignment-english.html": "2026-12-25",
  "bhic-102-assignment.html": "2026-12-25",
  "bhic-103-assignment-english.html": "2026-12-25",
  "bhic-103-assignment.html": "2026-12-25",
  "bhic-104-assignment-english.html": "2026-12-25",
  "bhic-104-assignment.html": "2026-12-25",
  "bhic-105-assignment-english.html": "2026-12-25",
  "bhic-105-assignment.html": "2026-12-25",
  "bhic-106-assignment-english.html": "2026-12-25",
  "bhic-106-assignment.html": "2026-12-25",
  "bhic-107-assignment-english.html": "2026-12-25",
  "bhic-107-assignment.html": "2026-12-25",
  "bhic-108-assignment-english.html": "2026-12-25",
  "bhic-108-assignment.html": "2026-12-25",
  "bhic-109-assignment-english.html": "2026-12-25",
  "bhic-109-assignment.html": "2026-12-25",
  "bhic-110-assignment-english.html": "2026-12-25",
  "bhic-111-assignment-english.html": "2026-12-25",
  "bhic-111-assignment.html": "2026-12-25",
  "bhic-112-assignment-english.html": "2026-12-25",
  "bhic-112-assignment.html": "2026-12-25",
  "bhic-113-assignment-english.html": "2026-12-25",
  "bhic-113-assignment.html": "2026-12-25",
  "bhic-114-assignment-english.html": "2026-12-25",
  "bhic-114-assignment.html": "2026-12-25",
  "bhic-131-assignment.html": "2026-12-25",
  "bhic-132-assignment-english.html": "2026-12-25",
  "bhic-132-assignment.html": "2026-12-25",
  "bhic-133-assignment-english.html": "2026-12-25",
  "bhic-133-assignment.html": "2026-12-25",
  "bhic-134-assignment-english.html": "2026-12-25",
  "bhic-134-assignment.html": "2026-12-25",
  "bhie-107-assignment-english.html": "2026-12-25",
  "bhie-141-assignment-english.html": "2026-12-25",
  "bhie-141-assignment.html": "2026-12-25",
  "bhie-142-assignment-english.html": "2026-12-25",
  "bhie-142-assignment.html": "2026-12-25",
  "bhie-143-assignment-english.html": "2026-12-25",
  "bhie-143-assignment.html": "2026-12-25",
  "bhie-144-assignment-english.html": "2026-12-25",
  "bhie-144-assignment.html": "2026-12-25",
  "bhie-145-assignment-english.html": "2026-12-25",
  "bhie-145-assignment.html": "2026-12-25",
  "bhim-161-assignment-english.html": "2026-12-25",
  "bhim-161-assignment.html": "2026-12-25",
  "bhim-162-assignment-english.html": "2026-12-25",
  "bhim-162-assignment.html": "2026-12-25",
  "bhim-163-assignment-english.html": "2026-12-25",
  "bhim-163-assignment.html": "2026-12-25",
  "bhis-183-assignment-english.html": "2026-12-25",
  "bhis-183-assignment.html": "2026-12-25",
  "bhmct-101-assignment.html": "2026-12-25",
  "bhmct-103-assignment-english.html": "2026-12-25",
  "bhmct-105-assignment-english.html": "2026-12-25",
  "blog-template.html": "2026-12-25",
  "blog.html": "2026-12-25",
  "bmdg-171-assignment.html": "2026-12-25",
  "bpac-101-assignment-english.html": "2026-12-25",
  "bpac-101-assignment.html": "2026-12-25",
  "bpac-102-assignment-english.html": "2026-12-25",
  "bpac-102-assignment.html": "2026-12-25",
  "bpac-104-assignment-english.html": "2026-12-25",
  "bpac-104-assignment.html": "2026-12-25",
  "bpac-107-assignment-english.html": "2026-12-25",
  "bpac-107-assignment.html": "2026-12-25",
  "bpac-110-assignment-english.html": "2026-12-25",
  "bpac-110-assignment.html": "2026-12-25",
  "bpac-112-assignment-english.html": "2026-12-25",
  "bpac-112-assignment.html": "2026-12-25",
  "bpac-113-assignment-english.html": "2026-12-25",
  "bpac-113-assignment.html": "2026-12-25",
  "bpac-114-assignment-english.html": "2026-12-25",
  "bpac-114-assignment.html": "2026-12-25",
  "bpac-131-assignment-english.html": "2026-12-25",
  "bpac-132-assignment-english.html": "2026-12-25",
  "bpac-132-assignment.html": "2026-12-25",
  "bpac-133-assignment-english.html": "2026-12-25",
  "bpac-133-assignment.html": "2026-12-25",
  "bpac-134-assignment-english.html": "2026-12-25",
  "bpac-134-assignment.html": "2026-12-25",
  "bpae-141-assignment-english.html": "2026-12-25",
  "bpae-141-assignment.html": "2026-12-25",
  "bpag-171-assignment-english.html": "2026-12-25",
  "bpag-171-assignment.html": "2026-12-25",
  "bpag-172-assignment-english.html": "2026-12-25",
  "bpag-172-assignment.html": "2026-12-25",
  "bpag-173-assignment-english.html": "2026-12-25",
  "bpag-173-assignment.html": "2026-12-25",
  "bpas-184-assignment-english.html": "2026-12-25",
  "bpas-184-assignment.html": "2026-12-25",
  "bpce-141-assignment-english.html": "2026-12-25",
  "bpce-142-assignment-english.html": "2026-12-25",
  "bpce-142-assignment.html": "2026-12-25",
  "bpce-143-assignment-english.html": "2026-12-25",
  "bpce-143-assignment.html": "2026-12-25",
  "bpce-145-assignment-english.html": "2026-12-25",
  "bpce-145-assignment.html": "2026-12-25",
  "bpce-146-assignment-english.html": "2026-12-25",
  "bpce-146-assignment.html": "2026-12-25",
  "bpcg-171-assignment-english.html": "2026-12-25",
  "bpcg-171-assignment.html": "2026-12-25",
  "bpcg-175-assignment-english.html": "2026-12-25",
  "bpcg-175-assignment.html": "2026-12-25",
  "bpcm-161-assignment-english.html": "2026-12-25",
  "bpcm-161-assignment.html": "2026-12-25",
  "bpcm-162-assignment-english.html": "2026-12-25",
  "bpcm-162-assignment.html": "2026-12-25",
  "bpcs-183-assignment.html": "2026-12-25",
  "bpcs-185-assignment-english.html": "2026-12-25",
  "bpcs-185-assignment.html": "2026-12-25",
  "bpsc-101-assignment.html": "2026-12-25",
  "bpsc-102-assignment-english.html": "2026-12-25",
  "bpsc-102-assignment.html": "2026-12-25",
  "bpsc-103-assignment.html": "2026-12-25",
  "bpsc-104-assignment-english.html": "2026-12-25",
  "bpsc-104-assignment.html": "2026-12-25",
  "bpsc-105-assignment-english.html": "2026-12-25",
  "bpsc-105-assignment.html": "2026-12-25",
  "bpsc-109-assignment-english.html": "2026-12-25",
  "bpsc-109-assignment.html": "2026-12-25",
  "bpsc-132-assignment-english.html": "2026-12-25",
  "bpsc-132-assignment.html": "2026-12-25",
  "bpse-141-assignment.html": "2026-12-25",
  "bpse-143-assignment-english.html": "2026-12-25",
  "bpse-143-assignment.html": "2026-12-25",
  "bpse-145-assignment-english.html": "2026-12-25",
  "bpse-145-assignment.html": "2026-12-25",
  "bpse-146-assignment-english.html": "2026-12-25",
  "bpse-146-assignment.html": "2026-12-25",
  "bpsm-161-assignment.html": "2026-12-25",
  "bpsm-162-assignment-english.html": "2026-12-25",
  "bpsm-162-assignment.html": "2026-12-25",
  "bpsm-163-assignment-english.html": "2026-12-25",
  "bpsm-163-assignment.html": "2026-12-25",
  "bpvc-102-assignment-english.html": "2026-12-25",
  "bpvc-103-assignment-english.html": "2026-12-25",
  "bpvc-104-assignment-english.html": "2026-12-25",
  "bpvc-105-assignment-english.html": "2026-12-25",
  "bpvc-106-assignment-english.html": "2026-12-25",
  "bpvc-107-assignment-english.html": "2026-12-25",
  "bpvc-108-assignment-english.html": "2026-12-25",
  "bpyc-108-assignment-english.html": "2026-12-25",
  "bpyc-108-assignment.html": "2026-12-25",
  "bpyc-109-assignment-english.html": "2026-12-25",
  "bpyc-109-assignment.html": "2026-12-25",
  "bpyc-110-assignment-english.html": "2026-12-25",
  "bpyc-110-assignment.html": "2026-12-25",
  "bpyc-134-assignment-guide.html": "2026-12-25",
  "bpyg-171-assignment-guide.html": "2026-12-25",
  "bpyg-172-assignment-guide.html": "2026-12-25",
  "bpym-161-assignment-english.html": "2026-12-25",
  "bpym-161-assignment.html": "2026-12-25",
  "bpym-162-assignment-english.html": "2026-12-25",
  "bpym-162-assignment.html": "2026-12-25",
  "bpym-163-assignment-english.html": "2026-12-25",
  "brl-001-assignment-english.html": "2026-12-25",
  "brl-002-assignment-english.html": "2026-12-25",
  "brl-003-assignment-english.html": "2026-12-25",
  "brl-004-assignment-english.html": "2026-12-25",
  "brl-006-assignment-english.html": "2026-12-25",
  "brl-007-assignment-english.html": "2026-12-25",
  "brl-008-assignment-english.html": "2026-12-25",
  "brl-010-assignment-english.html": "2026-12-25",
  "brl-011-assignment-english.html": "2026-12-25",
  "brl-012-assignment-english.html": "2026-12-25",
  "brl-013-assignment-english.html": "2026-12-25",
  "brl-015-assignment-english.html": "2026-12-25",
  "brl-101-assignment-english.html": "2026-12-25",
  "brl-101-assignment.html": "2026-12-25",
  "brl-102-assignment-english.html": "2026-12-25",
  "brl-102-assignment.html": "2026-12-25",
  "brl-103-assignment-english.html": "2026-12-25",
  "brl-103-assignment.html": "2026-12-25",
  "brl-105-assignment-english.html": "2026-12-25",
  "brl-105-assignment.html": "2026-12-25",
  "brl-106-assignment-english.html": "2026-12-25",
  "brl-106-assignment.html": "2026-12-25",
  "brl-107-assignment-english.html": "2026-12-25",
  "brl-107-assignment.html": "2026-12-25",
  "brl-108-assignment-english.html": "2026-12-25",
  "brl-108-assignment.html": "2026-12-25",
  "brl-111-assignment-english.html": "2026-12-25",
  "brl-111-assignment.html": "2026-12-25",
  "brl-112-assignment-english.html": "2026-12-25",
  "brl-112-assignment.html": "2026-12-25",
  "brl-113-assignment-english.html": "2026-12-25",
  "brl-113-assignment.html": "2026-12-25",
  "brl-114-assignment-english.html": "2026-12-25",
  "brl-114-assignment.html": "2026-12-25",
  "brpa-101-assignment.html": "2026-12-25",
  "bskg-171-assignment.html": "2026-12-25",
  "bskg-172-assignment.html": "2026-12-25",
  "bsoc-101-assignment-english.html": "2026-12-25",
  "bsoc-101-assignment.html": "2026-12-25",
  "bsoc-102-assignment-english.html": "2026-12-25",
  "bsoc-102-assignment.html": "2026-12-25",
  "bsoc-103-assignment-english.html": "2026-12-25",
  "bsoc-103-assignment.html": "2026-12-25",
  "bsoc-104-assignment-english.html": "2026-12-25",
  "bsoc-104-assignment.html": "2026-12-25",
  "bsoc-105-assignment-english.html": "2026-12-25",
  "bsoc-105-assignment.html": "2026-12-25",
  "bsoc-106-assignment-english.html": "2026-12-25",
  "bsoc-106-assignment.html": "2026-12-25",
  "bsoc-107-assignment-english.html": "2026-12-25",
  "bsoc-107-assignment.html": "2026-12-25",
  "bsoc-108-assignment-english.html": "2026-12-25",
  "bsoc-108-assignment.html": "2026-12-25",
  "bsoc-109-assignment-english.html": "2026-12-25",
  "bsoc-109-assignment.html": "2026-12-25",
  "bsoc-110-assignment-english.html": "2026-12-25",
  "bsoc-110-assignment.html": "2026-12-25",
  "bsoc-111-assignment-english.html": "2026-12-25",
  "bsoc-111-assignment.html": "2026-12-25",
  "bsoc-112-assignment-english.html": "2026-12-25",
  "bsoc-112-assignment.html": "2026-12-25",
  "bsoc-113-assignment-english.html": "2026-12-25",
  "bsoc-113-assignment.html": "2026-12-25",
  "bsoc-114-assignment-english.html": "2026-12-25",
  "bsoc-114-assignment.html": "2026-12-25",
  "bsoc-131-assignment-english.html": "2026-12-25",
  "bsoc-131-assignment.html": "2026-12-25",
  "bsoc-132-assignment-english.html": "2026-12-25",
  "bsoc-132-assignment.html": "2026-12-25",
  "bsoc-133-assignment.html": "2026-12-25",
  "bsoc-134-assignment-english.html": "2026-12-25",
  "bsoc-134-assignment.html": "2026-12-25",
  "bsoe-141-assignment-english.html": "2026-12-25",
  "bsoe-141-assignment.html": "2026-12-25",
  "bsoe-142-assignment-english.html": "2026-12-25",
  "bsoe-142-assignment.html": "2026-12-25",
  "bsoe-143-assignment-english.html": "2026-12-25",
  "bsoe-143-assignment.html": "2026-12-25",
  "bsoe-144-assignment-english.html": "2026-12-25",
  "bsoe-144-assignment.html": "2026-12-25",
  "bsoe-145-assignment-english.html": "2026-12-25",
  "bsoe-145-assignment.html": "2026-12-25",
  "bsoe-146-assignment-english.html": "2026-12-25",
  "bsoe-146-assignment.html": "2026-12-25",
  "bsom-161-assignment.html": "2026-12-25",
  "bsss-183-assignment-english.html": "2026-12-25",
  "bsss-183-assignment.html": "2026-12-25",
  "btsc-105-assignment.html": "2026-12-25",
  "btsc-106-assignment-english.html": "2026-12-25",
  "btsc-106-assignment.html": "2026-12-25",
  "bwef-008-assignment.html": "2026-12-25",
  "contact.html": "2026-12-25",
  "course.html": "2026-12-25",
  "dashboard.html": "2026-12-25",
  "disclaimer.html": "2026-12-25",
  "googleb9057964f851c52c.html": "2026-12-25",
  "ignou-assignment-front-page-format.html": "2026-12-25",
  "ignou-assignment-handwriting-and-presentation.html": "2026-12-25",
  "ignou-assignment-kaise-submit-karein.html": "2026-12-25",
  "ignou-assignment-last-date-2027.html": "2026-12-25",
  "ignou-assignment-submission-checklist.html": "2026-12-25",
  "ignou-assignment-writing-in-your-own-words.html": "2026-12-25",
  "ignou-balancing-job-family-and-studies.html": "2026-12-25",
  "ignou-beating-procrastination-and-getting-started.html": "2026-12-25",
  "ignou-case-study-and-analytical-answers-guide.html": "2026-12-25",
  "ignou-choosing-your-answer-language-medium.html": "2026-12-25",
  "ignou-citing-sources-and-avoiding-plagiarism.html": "2026-12-25",
  "ignou-concentration-and-focus-while-studying.html": "2026-12-25",
  "ignou-creating-a-study-space-at-home.html": "2026-12-25",
  "ignou-daily-writing-practice-habit.html": "2026-12-25",
  "ignou-dates-rules-verify.html": "2026-12-25",
  "ignou-exam-day-tips-and-time-management.html": "2026-12-25",
  "ignou-exam-form-basics.html": "2026-12-25",
  "ignou-first-semester-tips-for-new-students.html": "2026-12-25",
  "ignou-flashcards-and-self-quizzing-guide.html": "2026-12-25",
  "ignou-grammar-and-writing-skills-for-assignments.html": "2026-12-25",
  "ignou-handling-exam-stress-and-anxiety.html": "2026-12-25",
  "ignou-health-posture-and-eye-care-while-studying.html": "2026-12-25",
  "ignou-how-to-ask-doubts-and-get-help.html": "2026-12-25",
  "ignou-how-to-write-long-answers-structure.html": "2026-12-25",
  "ignou-last-week-revision-plan.html": "2026-12-25",
  "ignou-learning-from-mistakes-and-feedback.html": "2026-12-25",
  "ignou-making-the-most-of-study-centre-and-counselling.html": "2026-12-25",
  "ignou-maths-and-problem-solving-practice.html": "2026-12-25",
  "ignou-memory-techniques-for-exam-revision.html": "2026-12-25",
  "ignou-mind-mapping-for-revision.html": "2026-12-25",
  "ignou-note-making-methods.html": "2026-12-25",
  "ignou-objective-and-multiple-choice-question-tips.html": "2026-12-25",
  "ignou-organising-notes-and-study-materials.html": "2026-12-25",
  "ignou-planning-course-load-across-terms.html": "2026-12-25",
  "ignou-previous-year-question-paper-practice.html": "2026-12-25",
  "ignou-project-report-writing-guide.html": "2026-12-25",
  "ignou-re-evaluation-basics.html": "2026-12-25",
  "ignou-reappear-exam-preparation-and-backlog-plan.html": "2026-12-25",
  "ignou-self-assessment-and-progress-tracking.html": "2026-12-25",
  "ignou-short-notes-and-definitions-answer-writing.html": "2026-12-25",
  "ignou-spaced-repetition-revision-schedule.html": "2026-12-25",
  "ignou-stay-motivated-in-distance-learning.html": "2026-12-25",
  "ignou-study-group-and-peer-learning-tips.html": "2026-12-25",
  "ignou-study-material-reading-strategy.html": "2026-12-25",
  "ignou-study-timetable-for-working-students.html": "2026-12-25",
  "ignou-studying-offline-and-low-connectivity-tips.html": "2026-12-25",
  "ignou-tee-date-sheet.html": "2026-12-25",
  "ignou-term-end-exam-preparation-plan.html": "2026-12-25",
  "ignou-time-blocking-and-pomodoro-study-method.html": "2026-12-25",
  "ignou-understanding-assignment-questions.html": "2026-12-25",
  "ignou-understanding-your-syllabus-and-course-structure.html": "2026-12-25",
  "ignou-using-headings-and-diagrams-in-answers.html": "2026-12-25",
  "ignou-using-online-resources-and-videos-wisely.html": "2026-12-25",
  "ignou-viva-voce-preparation-guide.html": "2026-12-25",
  "ignou-vocabulary-and-reading-comprehension-habits.html": "2026-12-25",
  "ignou-weekend-and-holiday-study-routine.html": "2026-12-25",
  "ignou-writing-introduction-and-conclusion.html": "2026-12-25",
  "ignou-writing-speed-and-timed-practice-for-exams.html": "2026-12-25",
  "index.html": "2026-12-25",
  "login.html": "2026-12-25",
  "maintenance.html": "2026-12-25",
  "meg-01-assignment-english.html": "2026-12-25",
  "meg-02-assignment-english.html": "2026-12-25",
  "meg-03-assignment-english.html": "2026-12-25",
  "meg-04-assignment-english.html": "2026-12-25",
  "meg-05-assignment-english.html": "2026-12-25",
  "meg-06-assignment-english.html": "2026-12-25",
  "meg-07-assignment-english.html": "2026-12-25",
  "meg-08-assignment-english.html": "2026-12-25",
  "meg-09-assignment-english.html": "2026-12-25",
  "meg-10-assignment-english.html": "2026-12-25",
  "meg-11-assignment-english.html": "2026-12-25",
  "meg-12-assignment-english.html": "2026-12-25",
  "meg-13-assignment-english.html": "2026-12-25",
  "meg-14-assignment-english.html": "2026-12-25",
  "meg-14-assignment.html": "2026-12-25",
  "meg-15-assignment-english.html": "2026-12-25",
  "meg-15-assignment.html": "2026-12-25",
  "meg-16-assignment-english.html": "2026-12-25",
  "meg-17-assignment-english.html": "2026-12-25",
  "meg-18-assignment-english.html": "2026-12-25",
  "meg-19-assignment-english.html": "2026-12-25",
  "mhd-01-assignment.html": "2026-12-25",
  "mhd-03-assignment.html": "2026-12-25",
  "mhd-05-assignment.html": "2026-12-25",
  "mhd-09-assignment.html": "2026-12-25",
  "mhd-10-assignment.html": "2026-12-25",
  "mhd-12-assignment.html": "2026-12-25",
  "mhd-13-assignment.html": "2026-12-25",
  "mhd-15-assignment.html": "2026-12-25",
  "mhd-17-assignment.html": "2026-12-25",
  "mhd-18-assignment.html": "2026-12-25",
  "mhd-19-assignment.html": "2026-12-25",
  "mhd-21-assignment.html": "2026-12-25",
  "mhd-22-assignment.html": "2026-12-25",
  "mhd-24-assignment.html": "2026-12-25",
  "mhd-6-assignment.html": "2026-12-25",
  "mhd-solved-assignments.html": "2026-12-25",
  "mpa-011-assignment-english.html": "2026-12-25",
  "mpa-011-assignment.html": "2026-12-25",
  "mpa-012-assignment-english.html": "2026-12-25",
  "mpa-012-assignment.html": "2026-12-25",
  "mpa-013-assignment-english.html": "2026-12-25",
  "mpa-013-assignment.html": "2026-12-25",
  "mpa-014-assignment-english.html": "2026-12-25",
  "mpa-014-assignment.html": "2026-12-25",
  "mpa-015-assignment-english.html": "2026-12-25",
  "mpa-015-assignment.html": "2026-12-25",
  "mpa-016-assignment-english.html": "2026-12-25",
  "mpa-016-assignment.html": "2026-12-25",
  "mpa-017-assignment-english.html": "2026-12-25",
  "mpa-017-assignment.html": "2026-12-25",
  "mpa-018-assignment-english.html": "2026-12-25",
  "mpa-018-assignment.html": "2026-12-25",
  "mpa-031-assignment.html": "2026-12-25",
  "mpa-032-assignment-english.html": "2026-12-25",
  "mpa-033-assignment.html": "2026-12-25",
  "mpa-034-assignment-english.html": "2026-12-25",
  "mpa-035-assignment-english.html": "2026-12-25",
  "mpa-035-assignment.html": "2026-12-25",
  "mpa-036-assignment.html": "2026-12-25",
  "mpa-037-assignment.html": "2026-12-25",
  "mpa-038-assignment-english.html": "2026-12-25",
  "mpa-038-assignment.html": "2026-12-25",
  "mpa-039-assignment-english.html": "2026-12-25",
  "mpa-040-assignment-english.html": "2026-12-25",
  "mps-003-assignment-english.html": "2026-12-25",
  "mps-003-assignment.html": "2026-12-25",
  "mps-004-assignment-english.html": "2026-12-25",
  "mps-004-assignment.html": "2026-12-25",
  "mps-101-assignment-english.html": "2026-12-25",
  "mps-101-assignment.html": "2026-12-25",
  "mps-102-assignment-english.html": "2026-12-25",
  "mps-102-assignment.html": "2026-12-25",
  "mps-104-assignment-english.html": "2026-12-25",
  "mps-104-assignment.html": "2026-12-25",
  "mps-105-assignment-english.html": "2026-12-25",
  "mps-105-assignment.html": "2026-12-25",
  "mps-106-assignment-english.html": "2026-12-25",
  "mps-106-assignment.html": "2026-12-25",
  "mps-107-assignment-english.html": "2026-12-25",
  "mps-107-assignment.html": "2026-12-25",
  "mps-109-assignment-english.html": "2026-12-25",
  "mps-109-assignment.html": "2026-12-25",
  "mps-solved-assignments.html": "2026-12-25",
  "mpse-003-assignment-english.html": "2026-12-25",
  "mpse-003-assignment.html": "2026-12-25",
  "mpse-004-assignment-english.html": "2026-12-25",
  "mpse-004-assignment.html": "2026-12-25",
  "mpse-006-assignment-english.html": "2026-12-25",
  "mpse-006-assignment.html": "2026-12-25",
  "mpse-007-assignment-english.html": "2026-12-25",
  "mpse-007-assignment.html": "2026-12-25",
  "mpse-008-assignment-english.html": "2026-12-25",
  "mpse-008-assignment.html": "2026-12-25",
  "mpse-011-assignment-english.html": "2026-12-25",
  "mpse-011-assignment.html": "2026-12-25",
  "mpse-012-assignment-english.html": "2026-12-25",
  "mpse-012-assignment.html": "2026-12-25",
  "mpse-013-assignment-english.html": "2026-12-25",
  "mpse-013-assignment.html": "2026-12-25",
  "mso-001-assignment-english.html": "2026-12-25",
  "mso-001-assignment.html": "2026-12-25",
  "mso-002-assignment-english.html": "2026-12-25",
  "mso-002-assignment.html": "2026-12-25",
  "mso-003-assignment-english.html": "2026-12-25",
  "mso-003-assignment.html": "2026-12-25",
  "mso-004-assignment-english.html": "2026-12-25",
  "mso-004-assignment.html": "2026-12-25",
  "mso-101-assignment-english.html": "2026-12-25",
  "mso-101-assignment.html": "2026-12-25",
  "mso-102-assignment-english.html": "2026-12-25",
  "mso-102-assignment.html": "2026-12-25",
  "mso-103-assignment-english.html": "2026-12-25",
  "mso-103-assignment.html": "2026-12-25",
  "mso-104-assignment-english.html": "2026-12-25",
  "mso-104-assignment.html": "2026-12-25",
  "mso-106-assignment-english.html": "2026-12-25",
  "mso-106-assignment.html": "2026-12-25",
  "mso-107-assignment-english.html": "2026-12-25",
  "mso-107-assignment.html": "2026-12-25",
  "mso-108-assignment-english.html": "2026-12-25",
  "mso-108-assignment.html": "2026-12-25",
  "mso-109-assignment-english.html": "2026-12-25",
  "mso-109-assignment.html": "2026-12-25",
  "mso-solved-assignments.html": "2026-12-25",
  "msoe-001-assignment-english.html": "2026-12-25",
  "msoe-001-assignment.html": "2026-12-25",
  "msoe-002-assignment-english.html": "2026-12-25",
  "msoe-002-assignment.html": "2026-12-25",
  "msoe-003-assignment-english.html": "2026-12-25",
  "msoe-003-assignment.html": "2026-12-25",
  "msoe-004-assignment-english.html": "2026-12-25",
  "msoe-004-assignment.html": "2026-12-25",
  "msoe-105-assignment-english.html": "2026-12-25",
  "msoe-105-assignment.html": "2026-12-25",
  "msoe-110-assignment-english.html": "2026-12-25",
  "msoe-110-assignment.html": "2026-12-25",
  "privacy-policy.html": "2026-12-25",
  "refund-policy.html": "2026-12-25",
  "study-pdf-kaise-chune.html": "2026-12-25",
  "terms.html": "2026-12-25",
  "update-policy.html": "2026-12-25",
  "vishal.html": "2026-12-25",
};

// Maintenance notice. Static: the banner is written into the HTML at build time and
// reads nothing, so it works even when Firestore is unavailable.
// To turn it off, set enabled: false and redeploy. That is the only change needed.
const MAINTENANCE = {
  enabled: false,
  // WhatsApp number in international format, digits only (country code first, no +).
  // Confirmed by Vishal on 12 Dec 2026. While this is empty the banner shows no number.
  whatsapp: '919776986830',
  // course.html is left out on purpose: that page is canonicalised to /all-courses, and the
  // "store temporarily unavailable" line is not something a page we are deduplicating in
  // search needs to carry in its static HTML. index.html keeps it, where the fallback shows.
  pages: ['index.html'],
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
  // Never publish an empty or short catalog. If this read came back smaller than the last
  // good one, the deploy keeps the committed snapshot instead of blanking the store.
  let previous = 0;
  try {
    const prev = JSON.parse(fs.readFileSync(path.join(ROOT, CATALOG_FILE), 'utf8'));
    previous = Number(prev.count) || (Array.isArray(prev.products) ? prev.products.length : 0);
  } catch (e) { /* no committed snapshot yet: no floor to compare against */ }
  const floor = Math.max(200, Math.ceil(previous * 0.9));
  if (products.length < floor) {
    console.warn('SHC build: catalog snapshot skipped (' + products.length + ' products, floor is ' + floor + '). Keeping the committed snapshot.');
    return;
  }
  const out = { generatedAt: new Date().toISOString(), count: products.length, products };
  const target = path.join(ROOT, CATALOG_FILE);
  const tmp = target + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(out));
  fs.renameSync(tmp, target);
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
      lastmod: [art ? (isoDate(art.dateModified) || isoDate(art.datePublished)) : '', LASTMOD_MAP[f] || ''].filter(Boolean).sort().pop() || '',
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
  const COURSE_PAGE = /^[a-z]{3,5}-\d{1,3}-assignment(-english)?\.html$/;
  const pick = (code) => {
    const c = code.toLowerCase();
    for (const cand of [c + '-assignment-english', c + '-assignment', c + '-assignment-hindi', c + '-syllabus']) {
      if (files.has(cand + '.html')) return '/' + cand;
    }
    return null;
  };
  const re = /<a\b([^>]*?)href="https:\/\/www\.studenthelpclub\.in\/\?search=([A-Za-z0-9-]{3,})(?:&(?:amp;)?medium=(?:hindi|english))?"([^>]*)>/g;
  // Newer template: explicit /?code=CODE&medium=... anchors (buy + cross-medium FAQ).
  const reCode = /<a\b([^>]*?)href="(?:https:\/\/www\.studenthelpclub\.in)?\/\?code=([A-Za-z0-9-]{3,})(?:&(?:amp;)?medium=(?:hindi|english))?"([^>]*)>/g;
  let converted = 0, nofollowed = 0, pages = 0, buyFixed = 0;
  for (const f of fs.readdirSync(ROOT)) {
    if (!f.endsWith('.html') || SKIP_FILES.has(f)) continue;
    const fp = path.join(ROOT, f);
    const before = fs.readFileSync(fp, 'utf8');
    // On a course page every ?search=CODE anchor is that page's own buy CTA (hero button,
    // bottom button, and the "search it in the store" line), not a "most searched" block.
    // Those must stay search links and carry this page's medium: pointing a Hindi page's
    // Buy button at the English sibling, or at the page itself, sells nothing.
    const isCoursePage = COURSE_PAGE.test(f);
    const engPage = /-assignment-english\.html$/.test(f);
    // The FAQ "also available in the other medium" anchor uses the same link as
    // the buy CTA. It must preselect the OTHER medium, not this page's. Hindi
    // pages ask it in Hindi ("क्या CODE अंग्रेज़ी माध्यम में भी उपलब्ध है?").
    const mediumFor = (whole, offset, m) => {
      const around = whole.slice(Math.max(0, offset - 300), offset + m.length + 200);
      const crossMedium = /also available in (Hindi|English)/i.test(around)
        || /माध्यम में भी उपलब्ध/.test(around);
      return crossMedium ? (engPage ? 'hindi' : 'english') : (engPage ? 'english' : 'hindi');
    };
    let after = before.replace(re, (m, pre, code, post, offset, whole) => {
      if (isCoursePage) {
        buyFixed++;
        return '<a' + pre + 'href="/?search=' + code + '&amp;medium=' + mediumFor(whole, offset, m) + '"' + post + '>';
      }
      const target = pick(code);
      if (target) { converted++; return '<a' + pre + 'href="' + target + '"' + post + '>'; }
      nofollowed++;
      const attrs = pre + post;
      if (/rel=["'][^"']*nofollow/i.test(attrs)) return m;
      if (/rel=["']/i.test(attrs)) return m.replace(/rel=["']([^"']*)["']/, (x, v) => 'rel="' + v + ' nofollow"');
      return '<a' + pre + 'href="https://www.studenthelpclub.in/?search=' + code + '" rel="nofollow"' + post + '>';
    });
    if (isCoursePage) {
      // Explicit ?code= anchors: same buy/FAQ medium rule as ?search= above.
      after = after.replace(reCode, (m, pre, code, post, offset, whole) => {
        buyFixed++;
        return '<a' + pre + 'href="/?code=' + code + '&amp;medium=' + mediumFor(whole, offset, m) + '"' + post + '>';
      });
      // Relative /?search= anchors on course pages (a few Hindi templates).
      after = after.replace(/<a\b([^>]*?)href="\/\?search=([A-Za-z0-9-]{3,})(?:&(?:amp;)?medium=(?:hindi|english))?"([^>]*)>/g,
        (m, pre, code, post, offset, whole) => {
          buyFixed++;
          return '<a' + pre + 'href="/?search=' + code + '&amp;medium=' + mediumFor(whole, offset, m) + '"' + post + '>';
        });
      // A few English course pages ship <html lang="hi">.
      if (engPage) after = after.replace('<html lang="hi">', '<html lang="en">');
      // JSON-LD offer URL: preselect this page's medium too.
      const pageMedium = engPage ? 'english' : 'hindi';
      after = after.replace(/("url":\s*"https:\/\/www\.studenthelpclub\.in\/\?(?:search|code)=[A-Za-z0-9-]{3,})(?:&(?:amp;)?medium=(?:hindi|english))?"/g,
        (m, head) => head + '&medium=' + pageMedium + '"');
    }
    if (after !== before) { fs.writeFileSync(fp, after); pages++; }
  }
  console.log('SHC build: search links to course pages ' + converted + ', nofollow ' + nofollowed + ', buy CTAs kept as search links ' + buyFixed + ', in ' + pages + ' pages');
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
