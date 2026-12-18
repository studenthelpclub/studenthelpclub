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
  "404.html": "2026-12-11",
  "about.html": "2026-12-12",
  "all-courses.html": "2026-12-12",
  "assignment-apne-shabdon-mein.html": "2026-12-12",
  "bag-solved-assignments.html": "2026-12-12",
  "bam-solved-assignments.html": "2026-12-12",
  "bapc-103-assignment-english.html": "2026-12-12",
  "bapc-103-assignment.html": "2026-12-12",
  "bapc-105-assignment-english.html": "2026-12-12",
  "bapc-105-assignment.html": "2026-12-12",
  "bapc-106-assignment-english.html": "2026-12-12",
  "bapc-106-assignment.html": "2026-12-12",
  "bapc-108-assignment-english.html": "2026-12-12",
  "bapc-108-assignment.html": "2026-12-12",
  "bapc-109-assignment-english.html": "2026-12-12",
  "bapc-109-assignment.html": "2026-12-12",
  "bcoc-131-assignment-english.html": "2026-12-12",
  "bcoc-131-assignment.html": "2026-12-12",
  "bcoc-132-assignment-english.html": "2026-12-12",
  "bcoc-132-assignment.html": "2026-12-12",
  "bcoc-135-assignment-english.html": "2026-12-12",
  "bcoc-136-assignment.html": "2026-12-12",
  "bcoc-138-assignment.html": "2026-12-12",
  "bcoe-141-assignment-english.html": "2026-12-12",
  "bcoe-141-assignment.html": "2026-12-12",
  "bcoe-142-assignment-english.html": "2026-12-12",
  "bcoe-142-assignment.html": "2026-12-12",
  "bcoe-143-assignment-english.html": "2026-12-12",
  "bcog-171-assignment-english.html": "2026-12-12",
  "bcog-171-assignment.html": "2026-12-12",
  "bcomg-solved-assignments.html": "2026-12-12",
  "bcos-183-assignment-english.html": "2026-12-12",
  "bcos-183-assignment.html": "2026-12-12",
  "bcos-184-assignment-english.html": "2026-12-12",
  "bcos-184-assignment.html": "2026-12-12",
  "bcos-185-assignment-english.html": "2026-12-12",
  "bcos-185-assignment.html": "2026-12-12",
  "bcos-186-assignment-english.html": "2026-12-12",
  "bcos-186-assignment.html": "2026-12-12",
  "becc-101-assignment-english.html": "2026-12-12",
  "becc-101-assignment.html": "2026-12-12",
  "becc-105-assignment-english.html": "2026-12-12",
  "becc-105-assignment.html": "2026-12-12",
  "becc-108-assignment-english.html": "2026-12-12",
  "becc-108-assignment.html": "2026-12-12",
  "becc-111-assignment-english.html": "2026-12-12",
  "becc-111-assignment.html": "2026-12-12",
  "becc-113-assignment-english.html": "2026-12-12",
  "becc-113-assignment.html": "2026-12-12",
  "becc-115-assignment-english.html": "2026-12-12",
  "becc-118-assignment-english.html": "2026-12-12",
  "becc-118-assignment.html": "2026-12-12",
  "becc-131-assignment-english.html": "2026-12-12",
  "becc-131-assignment.html": "2026-12-12",
  "becc-132-assignment-english.html": "2026-12-12",
  "becc-132-assignment.html": "2026-12-12",
  "becc-133-assignment-english.html": "2026-12-12",
  "becc-133-assignment.html": "2026-12-12",
  "becc-134-assignment-english.html": "2026-12-12",
  "becc-134-assignment.html": "2026-12-12",
  "bece-002-assignment-english.html": "2026-12-12",
  "bece-002-assignment.html": "2026-12-12",
  "bece-141-assignment-english.html": "2026-12-12",
  "bece-141-assignment.html": "2026-12-12",
  "bece-214-assignment-english.html": "2026-12-12",
  "bece-214-assignment.html": "2026-12-12",
  "bedsv-101-assignment.html": "2026-12-12",
  "beg-004-assignment-english.html": "2026-12-12",
  "beg-005-assignment-english.html": "2026-12-12",
  "beg-006-assignment-english.html": "2026-12-12",
  "bega-001-assignment-english.html": "2026-12-12",
  "begae-182-assignment-english.html": "2026-12-12",
  "begc-101-assignment-english.html": "2026-12-12",
  "begc-102-assignment-english.html": "2026-12-12",
  "begc-103-assignment-english.html": "2026-12-12",
  "begc-103-syllabus.html": "2026-12-12",
  "begc-104-assignment-english.html": "2026-12-12",
  "begc-105-assignment-english.html": "2026-12-12",
  "begc-106-assignment-english.html": "2026-12-12",
  "begc-107-assignment-english.html": "2026-12-12",
  "begc-107-syllabus.html": "2026-12-12",
  "begc-108-assignment-english.html": "2026-12-12",
  "begc-109-assignment-english.html": "2026-12-12",
  "begc-110-assignment-english.html": "2026-12-12",
  "begc-111-assignment-english.html": "2026-12-12",
  "begc-112-assignment-english.html": "2026-12-12",
  "begc-114-assignment-english.html": "2026-12-12",
  "begc-131-assignment-english.html": "2026-12-12",
  "begc-132-assignment-english.html": "2026-12-12",
  "begc-133-assignment-english.html": "2026-12-12",
  "begc-134-assignment-english.html": "2026-12-12",
  "bege-101-assignment-english.html": "2026-12-12",
  "bege-102-assignment-english.html": "2026-12-12",
  "bege-104-assignment-english.html": "2026-12-12",
  "bege-105-assignment-english.html": "2026-12-12",
  "bege-106-assignment-english.html": "2026-12-12",
  "bege-108-assignment-english.html": "2026-12-12",
  "bege-141-assignment-english.html": "2026-12-12",
  "bege-142-assignment-english.html": "2026-12-12",
  "bege-143-assignment-english.html": "2026-12-12",
  "bege-144-assignment-english.html": "2026-12-12",
  "begg-171-assignment-english.html": "2026-12-12",
  "begg-172-assignment-english.html": "2026-12-12",
  "begg-173-assignment-english.html": "2026-12-12",
  "begg-174-assignment-english.html": "2026-12-12",
  "begla-135-assignment-english.html": "2026-12-12",
  "begla-136-assignment-english.html": "2026-12-12",
  "begla-137-assignment-english.html": "2026-12-12",
  "begla-138-assignment-english.html": "2026-12-12",
  "begm-163-assignment-english.html": "2026-12-12",
  "begs-183-assignment-english.html": "2026-12-12",
  "begs-185-assignment-english.html": "2026-12-12",
  "begs-186-assignment-english.html": "2026-12-12",
  "bere-141-assignment-english.html": "2026-12-12",
  "berm-161-assignment-english.html": "2026-12-12",
  "berm-162-assignment-english.html": "2026-12-12",
  "bevae-181-assignment-english.html": "2026-12-12",
  "bevae-181-assignment-guide.html": "2026-12-12",
  "bfadm-162-assignment-english.html": "2026-12-12",
  "bfadm-168-assignment-english.html": "2026-12-12",
  "bgdg-172-assignment-english.html": "2026-12-12",
  "bgdg-172-assignment.html": "2026-12-12",
  "bggct-133-assignment-guide.html": "2026-12-12",
  "bhda-101-assignment.html": "2026-12-12",
  "bhdae-182-assignment.html": "2026-12-12",
  "bhdc-103-assignment.html": "2026-12-12",
  "bhdc-104-assignment.html": "2026-12-11",
  "bhdc-105-assignment.html": "2026-12-12",
  "bhdc-107-assignment.html": "2026-12-12",
  "bhdc-108-assignment.html": "2026-12-12",
  "bhdc-109-assignment.html": "2026-12-12",
  "bhdc-110-assignment.html": "2026-12-12",
  "bhdc-112-assignment.html": "2026-12-12",
  "bhdc-113-assignment.html": "2026-12-12",
  "bhdc-114-assignment.html": "2026-12-12",
  "bhdc-131-assignment.html": "2026-12-12",
  "bhdc-132-assignment.html": "2026-12-12",
  "bhdc-133-assignment.html": "2026-12-12",
  "bhde-142-assignment.html": "2026-12-12",
  "bhde-144-assignment.html": "2026-12-12",
  "bhdg-173-assignment.html": "2026-12-12",
  "bhdg-175-assignment.html": "2026-12-12",
  "bhdla-135-assignment.html": "2026-12-12",
  "bhdm-163-assignment.html": "2026-12-12",
  "bhds-183-assignment.html": "2026-12-12",
  "bhds-184-assignment.html": "2026-12-11",
  "bhic-101-assignment-english.html": "2026-12-12",
  "bhic-101-assignment.html": "2026-12-12",
  "bhic-102-assignment-english.html": "2026-12-11",
  "bhic-102-assignment.html": "2026-12-12",
  "bhic-103-assignment-english.html": "2026-12-12",
  "bhic-103-assignment.html": "2026-12-12",
  "bhic-104-assignment-english.html": "2026-12-12",
  "bhic-104-assignment.html": "2026-12-12",
  "bhic-105-assignment-english.html": "2026-12-12",
  "bhic-105-assignment.html": "2026-12-12",
  "bhic-106-assignment-english.html": "2026-12-12",
  "bhic-106-assignment.html": "2026-12-11",
  "bhic-107-assignment-english.html": "2026-12-12",
  "bhic-107-assignment.html": "2026-12-12",
  "bhic-108-assignment-english.html": "2026-12-12",
  "bhic-108-assignment.html": "2026-12-12",
  "bhic-109-assignment-english.html": "2026-12-12",
  "bhic-109-assignment.html": "2026-12-12",
  "bhic-110-assignment-english.html": "2026-12-11",
  "bhic-111-assignment-english.html": "2026-12-12",
  "bhic-111-assignment.html": "2026-12-12",
  "bhic-112-assignment-english.html": "2026-12-12",
  "bhic-112-assignment.html": "2026-12-12",
  "bhic-113-assignment-english.html": "2026-12-12",
  "bhic-113-assignment.html": "2026-12-12",
  "bhic-114-assignment-english.html": "2026-12-12",
  "bhic-114-assignment.html": "2026-12-12",
  "bhic-131-assignment.html": "2026-12-12",
  "bhic-132-assignment-english.html": "2026-12-12",
  "bhic-132-assignment.html": "2026-12-12",
  "bhic-133-assignment-english.html": "2026-12-12",
  "bhic-133-assignment.html": "2026-12-12",
  "bhic-134-assignment-english.html": "2026-12-12",
  "bhic-134-assignment.html": "2026-12-12",
  "bhie-107-assignment-english.html": "2026-12-12",
  "bhie-141-assignment-english.html": "2026-12-12",
  "bhie-141-assignment.html": "2026-12-12",
  "bhie-142-assignment-english.html": "2026-12-12",
  "bhie-142-assignment.html": "2026-12-12",
  "bhie-143-assignment-english.html": "2026-12-11",
  "bhie-143-assignment.html": "2026-12-12",
  "bhie-144-assignment-english.html": "2026-12-12",
  "bhie-144-assignment.html": "2026-12-12",
  "bhie-145-assignment-english.html": "2026-12-12",
  "bhie-145-assignment.html": "2026-12-12",
  "bhim-161-assignment-english.html": "2026-12-12",
  "bhim-161-assignment.html": "2026-12-12",
  "bhim-162-assignment-english.html": "2026-12-12",
  "bhim-162-assignment.html": "2026-12-12",
  "bhim-163-assignment-english.html": "2026-12-12",
  "bhim-163-assignment.html": "2026-12-12",
  "bhis-183-assignment-english.html": "2026-12-12",
  "bhis-183-assignment.html": "2026-12-12",
  "bhmct-101-assignment.html": "2026-12-12",
  "bhmct-103-assignment-english.html": "2026-12-12",
  "bhmct-105-assignment-english.html": "2026-12-12",
  "blog-template.html": "2026-12-11",
  "blog.html": "2026-12-12",
  "bmdg-171-assignment.html": "2026-12-12",
  "bpac-101-assignment-english.html": "2026-12-12",
  "bpac-101-assignment.html": "2026-12-12",
  "bpac-102-assignment-english.html": "2026-12-12",
  "bpac-102-assignment.html": "2026-12-12",
  "bpac-104-assignment-english.html": "2026-12-12",
  "bpac-104-assignment.html": "2026-12-12",
  "bpac-107-assignment-english.html": "2026-12-12",
  "bpac-107-assignment.html": "2026-12-12",
  "bpac-110-assignment-english.html": "2026-12-12",
  "bpac-110-assignment.html": "2026-12-12",
  "bpac-112-assignment-english.html": "2026-12-12",
  "bpac-112-assignment.html": "2026-12-12",
  "bpac-113-assignment-english.html": "2026-12-12",
  "bpac-113-assignment.html": "2026-12-12",
  "bpac-114-assignment-english.html": "2026-12-12",
  "bpac-114-assignment.html": "2026-12-12",
  "bpac-131-assignment-english.html": "2026-12-12",
  "bpac-132-assignment-english.html": "2026-12-12",
  "bpac-132-assignment.html": "2026-12-12",
  "bpac-133-assignment-english.html": "2026-12-12",
  "bpac-133-assignment.html": "2026-12-12",
  "bpac-134-assignment-english.html": "2026-12-12",
  "bpac-134-assignment.html": "2026-12-12",
  "bpae-141-assignment-english.html": "2026-12-12",
  "bpae-141-assignment.html": "2026-12-12",
  "bpag-171-assignment-english.html": "2026-12-12",
  "bpag-171-assignment.html": "2026-12-12",
  "bpag-172-assignment-english.html": "2026-12-12",
  "bpag-172-assignment.html": "2026-12-12",
  "bpag-173-assignment-english.html": "2026-12-12",
  "bpag-173-assignment.html": "2026-12-12",
  "bpas-184-assignment-english.html": "2026-12-12",
  "bpas-184-assignment.html": "2026-12-12",
  "bpce-141-assignment-english.html": "2026-12-12",
  "bpce-142-assignment-english.html": "2026-12-12",
  "bpce-142-assignment.html": "2026-12-12",
  "bpce-143-assignment-english.html": "2026-12-12",
  "bpce-143-assignment.html": "2026-12-12",
  "bpce-145-assignment-english.html": "2026-12-12",
  "bpce-145-assignment.html": "2026-12-12",
  "bpce-146-assignment-english.html": "2026-12-12",
  "bpce-146-assignment.html": "2026-12-12",
  "bpcg-171-assignment-english.html": "2026-12-12",
  "bpcg-171-assignment.html": "2026-12-12",
  "bpcg-175-assignment-english.html": "2026-12-12",
  "bpcg-175-assignment.html": "2026-12-12",
  "bpcm-161-assignment-english.html": "2026-12-12",
  "bpcm-161-assignment.html": "2026-12-12",
  "bpcm-162-assignment-english.html": "2026-12-12",
  "bpcm-162-assignment.html": "2026-12-12",
  "bpcs-183-assignment.html": "2026-12-12",
  "bpcs-185-assignment-english.html": "2026-12-12",
  "bpcs-185-assignment.html": "2026-12-12",
  "bpsc-101-assignment.html": "2026-12-12",
  "bpsc-102-assignment-english.html": "2026-12-12",
  "bpsc-102-assignment.html": "2026-12-12",
  "bpsc-103-assignment.html": "2026-12-11",
  "bpsc-104-assignment-english.html": "2026-12-12",
  "bpsc-104-assignment.html": "2026-12-12",
  "bpsc-105-assignment-english.html": "2026-12-12",
  "bpsc-105-assignment.html": "2026-12-12",
  "bpsc-109-assignment-english.html": "2026-12-12",
  "bpsc-109-assignment.html": "2026-12-12",
  "bpsc-132-assignment-english.html": "2026-12-12",
  "bpsc-132-assignment.html": "2026-12-12",
  "bpse-141-assignment.html": "2026-12-12",
  "bpse-143-assignment-english.html": "2026-12-12",
  "bpse-143-assignment.html": "2026-12-12",
  "bpse-145-assignment-english.html": "2026-12-12",
  "bpse-145-assignment.html": "2026-12-12",
  "bpse-146-assignment-english.html": "2026-12-12",
  "bpse-146-assignment.html": "2026-12-12",
  "bpsm-161-assignment.html": "2026-12-12",
  "bpsm-162-assignment-english.html": "2026-12-12",
  "bpsm-162-assignment.html": "2026-12-12",
  "bpsm-163-assignment-english.html": "2026-12-12",
  "bpsm-163-assignment.html": "2026-12-12",
  "bpvc-102-assignment-english.html": "2026-12-12",
  "bpvc-103-assignment-english.html": "2026-12-12",
  "bpvc-104-assignment-english.html": "2026-12-12",
  "bpvc-105-assignment-english.html": "2026-12-12",
  "bpvc-106-assignment-english.html": "2026-12-12",
  "bpvc-107-assignment-english.html": "2026-12-12",
  "bpvc-108-assignment-english.html": "2026-12-12",
  "bpyc-108-assignment-english.html": "2026-12-12",
  "bpyc-108-assignment.html": "2026-12-12",
  "bpyc-109-assignment-english.html": "2026-12-12",
  "bpyc-109-assignment.html": "2026-12-12",
  "bpyc-110-assignment-english.html": "2026-12-12",
  "bpyc-110-assignment.html": "2026-12-12",
  "bpyc-134-assignment-guide.html": "2026-12-12",
  "bpyg-171-assignment-guide.html": "2026-12-12",
  "bpyg-172-assignment-guide.html": "2026-12-12",
  "bpym-161-assignment-english.html": "2026-12-12",
  "bpym-161-assignment.html": "2026-12-12",
  "bpym-162-assignment-english.html": "2026-12-12",
  "bpym-162-assignment.html": "2026-12-12",
  "bpym-163-assignment-english.html": "2026-12-12",
  "brl-001-assignment-english.html": "2026-12-12",
  "brl-002-assignment-english.html": "2026-12-12",
  "brl-003-assignment-english.html": "2026-12-12",
  "brl-004-assignment-english.html": "2026-12-12",
  "brl-006-assignment-english.html": "2026-12-12",
  "brl-007-assignment-english.html": "2026-12-12",
  "brl-008-assignment-english.html": "2026-12-12",
  "brl-010-assignment-english.html": "2026-12-12",
  "brl-011-assignment-english.html": "2026-12-12",
  "brl-012-assignment-english.html": "2026-12-12",
  "brl-013-assignment-english.html": "2026-12-12",
  "brl-015-assignment-english.html": "2026-12-12",
  "brl-101-assignment-english.html": "2026-12-12",
  "brl-101-assignment.html": "2026-12-12",
  "brl-102-assignment-english.html": "2026-12-12",
  "brl-102-assignment.html": "2026-12-12",
  "brl-103-assignment-english.html": "2026-12-12",
  "brl-103-assignment.html": "2026-12-12",
  "brl-105-assignment-english.html": "2026-12-12",
  "brl-105-assignment.html": "2026-12-12",
  "brl-106-assignment-english.html": "2026-12-12",
  "brl-106-assignment.html": "2026-12-12",
  "brl-107-assignment-english.html": "2026-12-12",
  "brl-107-assignment.html": "2026-12-12",
  "brl-108-assignment-english.html": "2026-12-12",
  "brl-108-assignment.html": "2026-12-12",
  "brl-111-assignment-english.html": "2026-12-12",
  "brl-111-assignment.html": "2026-12-12",
  "brl-112-assignment-english.html": "2026-12-12",
  "brl-112-assignment.html": "2026-12-12",
  "brl-113-assignment-english.html": "2026-12-12",
  "brl-113-assignment.html": "2026-12-12",
  "brl-114-assignment-english.html": "2026-12-12",
  "brl-114-assignment.html": "2026-12-12",
  "brpa-101-assignment.html": "2026-12-12",
  "bskg-171-assignment.html": "2026-12-12",
  "bskg-172-assignment.html": "2026-12-12",
  "bsoc-101-assignment-english.html": "2026-12-11",
  "bsoc-101-assignment.html": "2026-12-12",
  "bsoc-102-assignment-english.html": "2026-12-12",
  "bsoc-102-assignment.html": "2026-12-12",
  "bsoc-103-assignment-english.html": "2026-12-12",
  "bsoc-103-assignment.html": "2026-12-12",
  "bsoc-104-assignment-english.html": "2026-12-12",
  "bsoc-104-assignment.html": "2026-12-12",
  "bsoc-105-assignment-english.html": "2026-12-12",
  "bsoc-105-assignment.html": "2026-12-12",
  "bsoc-106-assignment-english.html": "2026-12-11",
  "bsoc-106-assignment.html": "2026-12-12",
  "bsoc-107-assignment-english.html": "2026-12-12",
  "bsoc-107-assignment.html": "2026-12-12",
  "bsoc-108-assignment-english.html": "2026-12-12",
  "bsoc-108-assignment.html": "2026-12-12",
  "bsoc-109-assignment-english.html": "2026-12-12",
  "bsoc-109-assignment.html": "2026-12-12",
  "bsoc-110-assignment-english.html": "2026-12-12",
  "bsoc-110-assignment.html": "2026-12-12",
  "bsoc-111-assignment-english.html": "2026-12-12",
  "bsoc-111-assignment.html": "2026-12-12",
  "bsoc-112-assignment-english.html": "2026-12-12",
  "bsoc-112-assignment.html": "2026-12-12",
  "bsoc-113-assignment-english.html": "2026-12-12",
  "bsoc-113-assignment.html": "2026-12-12",
  "bsoc-114-assignment-english.html": "2026-12-12",
  "bsoc-114-assignment.html": "2026-12-12",
  "bsoc-131-assignment-english.html": "2026-12-12",
  "bsoc-131-assignment.html": "2026-12-12",
  "bsoc-132-assignment-english.html": "2026-12-12",
  "bsoc-132-assignment.html": "2026-12-12",
  "bsoc-133-assignment.html": "2026-12-12",
  "bsoc-134-assignment-english.html": "2026-12-12",
  "bsoc-134-assignment.html": "2026-12-12",
  "bsoe-141-assignment-english.html": "2026-12-12",
  "bsoe-141-assignment.html": "2026-12-12",
  "bsoe-142-assignment-english.html": "2026-12-12",
  "bsoe-142-assignment.html": "2026-12-12",
  "bsoe-143-assignment-english.html": "2026-12-12",
  "bsoe-143-assignment.html": "2026-12-12",
  "bsoe-144-assignment-english.html": "2026-12-11",
  "bsoe-144-assignment.html": "2026-12-12",
  "bsoe-145-assignment-english.html": "2026-12-12",
  "bsoe-145-assignment.html": "2026-12-12",
  "bsoe-146-assignment-english.html": "2026-12-12",
  "bsoe-146-assignment.html": "2026-12-12",
  "bsom-161-assignment.html": "2026-12-12",
  "bsss-183-assignment-english.html": "2026-12-11",
  "bsss-183-assignment.html": "2026-12-12",
  "btsc-105-assignment.html": "2026-12-12",
  "btsc-106-assignment-english.html": "2026-12-12",
  "btsc-106-assignment.html": "2026-12-12",
  "bwef-008-assignment.html": "2026-12-12",
  "contact.html": "2026-12-12",
  "course.html": "2026-12-12",
  "dashboard.html": "2026-12-12",
  "disclaimer.html": "2026-12-12",
  "googleb9057964f851c52c.html": "2026-12-11",
  "ignou-assignment-front-page-format.html": "2026-12-12",
  "ignou-assignment-handwriting-and-presentation.html": "2026-12-11",
  "ignou-assignment-kaise-submit-karein.html": "2026-12-12",
  "ignou-assignment-last-date-2027.html": "2026-12-12",
  "ignou-assignment-submission-checklist.html": "2026-12-12",
  "ignou-assignment-writing-in-your-own-words.html": "2026-12-11",
  "ignou-balancing-job-family-and-studies.html": "2026-12-12",
  "ignou-beating-procrastination-and-getting-started.html": "2026-12-12",
  "ignou-case-study-and-analytical-answers-guide.html": "2026-12-12",
  "ignou-choosing-your-answer-language-medium.html": "2026-12-12",
  "ignou-citing-sources-and-avoiding-plagiarism.html": "2026-12-12",
  "ignou-concentration-and-focus-while-studying.html": "2026-12-12",
  "ignou-creating-a-study-space-at-home.html": "2026-12-12",
  "ignou-daily-writing-practice-habit.html": "2026-12-12",
  "ignou-dates-rules-verify.html": "2026-12-12",
  "ignou-exam-day-tips-and-time-management.html": "2026-12-12",
  "ignou-exam-form-basics.html": "2026-12-12",
  "ignou-first-semester-tips-for-new-students.html": "2026-12-12",
  "ignou-flashcards-and-self-quizzing-guide.html": "2026-12-12",
  "ignou-grammar-and-writing-skills-for-assignments.html": "2026-12-12",
  "ignou-handling-exam-stress-and-anxiety.html": "2026-12-12",
  "ignou-health-posture-and-eye-care-while-studying.html": "2026-12-12",
  "ignou-how-to-ask-doubts-and-get-help.html": "2026-12-12",
  "ignou-how-to-write-long-answers-structure.html": "2026-12-12",
  "ignou-last-week-revision-plan.html": "2026-12-12",
  "ignou-learning-from-mistakes-and-feedback.html": "2026-12-12",
  "ignou-making-the-most-of-study-centre-and-counselling.html": "2026-12-12",
  "ignou-maths-and-problem-solving-practice.html": "2026-12-12",
  "ignou-memory-techniques-for-exam-revision.html": "2026-12-12",
  "ignou-mind-mapping-for-revision.html": "2026-12-12",
  "ignou-note-making-methods.html": "2026-12-12",
  "ignou-objective-and-multiple-choice-question-tips.html": "2026-12-12",
  "ignou-organising-notes-and-study-materials.html": "2026-12-12",
  "ignou-planning-course-load-across-terms.html": "2026-12-12",
  "ignou-previous-year-question-paper-practice.html": "2026-12-12",
  "ignou-project-report-writing-guide.html": "2026-12-12",
  "ignou-re-evaluation-basics.html": "2026-12-12",
  "ignou-reappear-exam-preparation-and-backlog-plan.html": "2026-12-12",
  "ignou-self-assessment-and-progress-tracking.html": "2026-12-12",
  "ignou-short-notes-and-definitions-answer-writing.html": "2026-12-12",
  "ignou-spaced-repetition-revision-schedule.html": "2026-12-12",
  "ignou-stay-motivated-in-distance-learning.html": "2026-12-12",
  "ignou-study-group-and-peer-learning-tips.html": "2026-12-12",
  "ignou-study-material-reading-strategy.html": "2026-12-12",
  "ignou-study-timetable-for-working-students.html": "2026-12-12",
  "ignou-studying-offline-and-low-connectivity-tips.html": "2026-12-12",
  "ignou-tee-date-sheet.html": "2026-12-12",
  "ignou-term-end-exam-preparation-plan.html": "2026-12-12",
  "ignou-time-blocking-and-pomodoro-study-method.html": "2026-12-12",
  "ignou-understanding-assignment-questions.html": "2026-12-12",
  "ignou-understanding-your-syllabus-and-course-structure.html": "2026-12-12",
  "ignou-using-headings-and-diagrams-in-answers.html": "2026-12-12",
  "ignou-using-online-resources-and-videos-wisely.html": "2026-12-12",
  "ignou-viva-voce-preparation-guide.html": "2026-12-12",
  "ignou-vocabulary-and-reading-comprehension-habits.html": "2026-12-12",
  "ignou-weekend-and-holiday-study-routine.html": "2026-12-12",
  "ignou-writing-introduction-and-conclusion.html": "2026-12-12",
  "ignou-writing-speed-and-timed-practice-for-exams.html": "2026-12-12",
  "index.html": "2026-12-12",
  "login.html": "2026-12-12",
  "maintenance.html": "2026-12-12",
  "meg-01-assignment-english.html": "2026-12-12",
  "meg-02-assignment-english.html": "2026-12-12",
  "meg-03-assignment-english.html": "2026-12-12",
  "meg-04-assignment-english.html": "2026-12-12",
  "meg-05-assignment-english.html": "2026-12-12",
  "meg-06-assignment-english.html": "2026-12-12",
  "meg-07-assignment-english.html": "2026-12-12",
  "meg-08-assignment-english.html": "2026-12-12",
  "meg-09-assignment-english.html": "2026-12-12",
  "meg-10-assignment-english.html": "2026-12-12",
  "meg-11-assignment-english.html": "2026-12-12",
  "meg-12-assignment-english.html": "2026-12-12",
  "meg-13-assignment-english.html": "2026-12-12",
  "meg-14-assignment-english.html": "2026-12-12",
  "meg-14-assignment.html": "2026-12-12",
  "meg-15-assignment-english.html": "2026-12-12",
  "meg-15-assignment.html": "2026-12-12",
  "meg-16-assignment-english.html": "2026-12-12",
  "meg-17-assignment-english.html": "2026-12-12",
  "meg-18-assignment-english.html": "2026-12-12",
  "meg-19-assignment-english.html": "2026-12-12",
  "mhd-01-assignment.html": "2026-12-12",
  "mhd-03-assignment.html": "2026-12-12",
  "mhd-05-assignment.html": "2026-12-12",
  "mhd-09-assignment.html": "2026-12-12",
  "mhd-10-assignment.html": "2026-12-12",
  "mhd-12-assignment.html": "2026-12-12",
  "mhd-13-assignment.html": "2026-12-12",
  "mhd-15-assignment.html": "2026-12-12",
  "mhd-17-assignment.html": "2026-12-12",
  "mhd-18-assignment.html": "2026-12-12",
  "mhd-19-assignment.html": "2026-12-12",
  "mhd-21-assignment.html": "2026-12-12",
  "mhd-22-assignment.html": "2026-12-12",
  "mhd-24-assignment.html": "2026-12-12",
  "mhd-6-assignment.html": "2026-12-12",
  "mhd-solved-assignments.html": "2026-12-12",
  "mpa-011-assignment-english.html": "2026-12-12",
  "mpa-011-assignment.html": "2026-12-12",
  "mpa-012-assignment-english.html": "2026-12-12",
  "mpa-012-assignment.html": "2026-12-12",
  "mpa-013-assignment-english.html": "2026-12-12",
  "mpa-013-assignment.html": "2026-12-12",
  "mpa-014-assignment-english.html": "2026-12-12",
  "mpa-014-assignment.html": "2026-12-12",
  "mpa-015-assignment-english.html": "2026-12-12",
  "mpa-015-assignment.html": "2026-12-12",
  "mpa-016-assignment-english.html": "2026-12-12",
  "mpa-016-assignment.html": "2026-12-12",
  "mpa-017-assignment-english.html": "2026-12-12",
  "mpa-017-assignment.html": "2026-12-12",
  "mpa-018-assignment-english.html": "2026-12-12",
  "mpa-018-assignment.html": "2026-12-12",
  "mpa-031-assignment.html": "2026-12-12",
  "mpa-032-assignment-english.html": "2026-12-12",
  "mpa-033-assignment.html": "2026-12-12",
  "mpa-034-assignment-english.html": "2026-12-12",
  "mpa-035-assignment-english.html": "2026-12-12",
  "mpa-035-assignment.html": "2026-12-12",
  "mpa-036-assignment.html": "2026-12-12",
  "mpa-037-assignment.html": "2026-12-12",
  "mpa-038-assignment-english.html": "2026-12-12",
  "mpa-038-assignment.html": "2026-12-12",
  "mpa-039-assignment-english.html": "2026-12-12",
  "mpa-040-assignment-english.html": "2026-12-12",
  "mps-003-assignment-english.html": "2026-12-12",
  "mps-003-assignment.html": "2026-12-12",
  "mps-004-assignment-english.html": "2026-12-12",
  "mps-004-assignment.html": "2026-12-12",
  "mps-101-assignment-english.html": "2026-12-12",
  "mps-101-assignment.html": "2026-12-12",
  "mps-102-assignment-english.html": "2026-12-12",
  "mps-102-assignment.html": "2026-12-12",
  "mps-104-assignment-english.html": "2026-12-12",
  "mps-104-assignment.html": "2026-12-12",
  "mps-105-assignment-english.html": "2026-12-12",
  "mps-105-assignment.html": "2026-12-12",
  "mps-106-assignment-english.html": "2026-12-12",
  "mps-106-assignment.html": "2026-12-12",
  "mps-107-assignment-english.html": "2026-12-12",
  "mps-107-assignment.html": "2026-12-12",
  "mps-109-assignment-english.html": "2026-12-12",
  "mps-109-assignment.html": "2026-12-12",
  "mps-solved-assignments.html": "2026-12-12",
  "mpse-003-assignment-english.html": "2026-12-12",
  "mpse-003-assignment.html": "2026-12-11",
  "mpse-004-assignment-english.html": "2026-12-12",
  "mpse-004-assignment.html": "2026-12-12",
  "mpse-006-assignment-english.html": "2026-12-12",
  "mpse-006-assignment.html": "2026-12-12",
  "mpse-007-assignment-english.html": "2026-12-12",
  "mpse-007-assignment.html": "2026-12-12",
  "mpse-008-assignment-english.html": "2026-12-12",
  "mpse-008-assignment.html": "2026-12-12",
  "mpse-011-assignment-english.html": "2026-12-12",
  "mpse-011-assignment.html": "2026-12-12",
  "mpse-012-assignment-english.html": "2026-12-12",
  "mpse-012-assignment.html": "2026-12-12",
  "mpse-013-assignment-english.html": "2026-12-12",
  "mpse-013-assignment.html": "2026-12-12",
  "mso-001-assignment-english.html": "2026-12-12",
  "mso-001-assignment.html": "2026-12-12",
  "mso-002-assignment-english.html": "2026-12-12",
  "mso-002-assignment.html": "2026-12-12",
  "mso-003-assignment-english.html": "2026-12-12",
  "mso-003-assignment.html": "2026-12-12",
  "mso-004-assignment-english.html": "2026-12-12",
  "mso-004-assignment.html": "2026-12-12",
  "mso-101-assignment-english.html": "2026-12-12",
  "mso-101-assignment.html": "2026-12-12",
  "mso-102-assignment-english.html": "2026-12-12",
  "mso-102-assignment.html": "2026-12-12",
  "mso-103-assignment-english.html": "2026-12-12",
  "mso-103-assignment.html": "2026-12-12",
  "mso-104-assignment-english.html": "2026-12-12",
  "mso-104-assignment.html": "2026-12-12",
  "mso-106-assignment-english.html": "2026-12-12",
  "mso-106-assignment.html": "2026-12-12",
  "mso-107-assignment-english.html": "2026-12-11",
  "mso-107-assignment.html": "2026-12-12",
  "mso-108-assignment-english.html": "2026-12-12",
  "mso-108-assignment.html": "2026-12-12",
  "mso-109-assignment-english.html": "2026-12-12",
  "mso-109-assignment.html": "2026-12-12",
  "mso-solved-assignments.html": "2026-12-12",
  "msoe-001-assignment-english.html": "2026-12-12",
  "msoe-001-assignment.html": "2026-12-12",
  "msoe-002-assignment-english.html": "2026-12-12",
  "msoe-002-assignment.html": "2026-12-12",
  "msoe-003-assignment-english.html": "2026-12-12",
  "msoe-003-assignment.html": "2026-12-12",
  "msoe-004-assignment-english.html": "2026-12-12",
  "msoe-004-assignment.html": "2026-12-12",
  "msoe-105-assignment-english.html": "2026-12-12",
  "msoe-105-assignment.html": "2026-12-12",
  "msoe-110-assignment-english.html": "2026-12-12",
  "msoe-110-assignment.html": "2026-12-12",
  "privacy-policy.html": "2026-12-11",
  "refund-policy.html": "2026-12-11",
  "study-pdf-kaise-chune.html": "2026-12-12",
  "terms.html": "2026-12-12",
  "update-policy.html": "2026-12-12",
  "vishal.html": "2026-12-12",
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
  const re = /<a\b([^>]*?)href="https:\/\/www\.studenthelpclub\.in\/\?search=([A-Za-z0-9-]{3,})"([^>]*)>/g;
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
    const after = before.replace(re, (m, pre, code, post) => {
      if (isCoursePage) {
        buyFixed++;
        return '<a' + pre + 'href="/?search=' + code + (engPage ? '&amp;medium=english' : '') + '"' + post + '>';
      }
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
