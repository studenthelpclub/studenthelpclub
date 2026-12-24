#!/usr/bin/env node
// Keeps the committed catalog-map.json in step with what the live endpoint serves.
//
// Why this exists: the display fields in the map (the YouTube link above all) are edited in
// Firestore, and the endpoint reads them from there for any code the map does not have yet.
// The map itself is only ever written by hand, so every new video used to leave the committed
// map behind and the Sheet-built catalog.json fallback lost that link. This job closes the gap
// on a schedule instead of by hand.
//
// It only ever adds or fills in: an entry is never removed and a value is never blanked. A code
// that has left the Sheet keeps its map entry, because the map is the record of what the store
// has sold and the endpoint uses it to name a subject that comes back later.
//
// No credential is needed: /api/catalog is public. Nothing here writes to Firestore or the Sheet.
import fs from 'node:fs';
import path from 'node:path';

const CATALOG_URL = process.env.CATALOG_URL || 'https://www.studenthelpclub.in/api/catalog';
const OUT = 'catalog-map.json';
const BAK = 'catalog-map.json.bak';
const TIMEOUT_MS = 30000;
const FLOOR = 200;

function log(msg) { console.log(msg); }

async function fetchCatalog() {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const url = CATALOG_URL + (CATALOG_URL.includes('?') ? '&' : '?') + 'cb=' + Date.now();
    const r = await fetch(url, { signal: ctl.signal, cache: 'no-store', headers: { 'Cache-Control': 'no-cache' } });
    if (!r.ok) throw new Error('catalog endpoint returned ' + r.status);
    const j = await r.json();
    if (!j || !Array.isArray(j.products)) throw new Error('catalog endpoint did not return a products array');
    if (j.products.length < FLOOR) throw new Error('refusing to sync from a catalog of only ' + j.products.length + ' products');
    if (j.stats && j.stats.degraded === true) throw new Error('refusing to sync: the endpoint reports a degraded catalogue (' + (j.stats.alert || 'short sheet read') + ')');
    return j;
  } finally {
    clearTimeout(timer);
  }
}

function loadMap() {
  for (const p of [path.join(process.cwd(), OUT), path.join(import.meta.dirname, '..', OUT)]) {
    try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { /* try the next path */ }
  }
  throw new Error(OUT + ' is missing: this job refreshes the map, it does not create one');
}

// A product from the endpoint carries the same facts a map entry does, minus docId, plus two
// convenience fields (id, medium) that the map does not keep.
function entryFromProduct(p) {
  const entry = { docId: p.id || p.subjectCode };
  entry.subjectName = p.subjectName || '';
  entry.courseName = p.courseName || '';
  entry.courses = Array.isArray(p.courses) ? p.courses : [];
  entry.price = Number(p.price) || 25;
  entry.mediums = Array.isArray(p.mediums) ? p.mediums : [];
  entry.sessions = Array.isArray(p.sessions) && p.sessions.length ? p.sessions : ['June', 'December'];
  entry.typedPDF = p.typedPDF !== false;
  entry.ytLink = p.ytLink || '';
  return entry;
}

// Only fields the endpoint actually knows something about, and never a blank over a value.
// mediums is deliberately left alone: the Sheet decides which mediums are sold, and the map's
// copy is display-only, so syncing it would churn the file for no gain.
function applyProduct(entry, p) {
  const before = JSON.stringify(entry);
  const setIfMeaningful = (key, value, meaningful) => {
    if (!meaningful) return;
    if (JSON.stringify(entry[key]) !== JSON.stringify(value)) entry[key] = value;
  };
  setIfMeaningful('subjectName', p.subjectName, typeof p.subjectName === 'string' && p.subjectName.trim() !== '');
  setIfMeaningful('courseName', p.courseName, typeof p.courseName === 'string' && p.courseName.trim() !== '');
  setIfMeaningful('courses', p.courses, Array.isArray(p.courses) && p.courses.length > 0);
  setIfMeaningful('price', Number(p.price) || 0, Number(p.price) > 0);
  setIfMeaningful('sessions', p.sessions, Array.isArray(p.sessions) && p.sessions.length > 0);
  if (typeof p.typedPDF === 'boolean' && entry.typedPDF !== p.typedPDF) entry.typedPDF = p.typedPDF;
  setIfMeaningful('ytLink', p.ytLink, typeof p.ytLink === 'string' && p.ytLink.trim() !== '');
  return before !== JSON.stringify(entry);
}

async function main() {
  const catalog = await fetchCatalog();
  log('endpoint: ' + catalog.products.length + ' products, generated ' + (catalog.generatedAt || 'unknown'));

  const map = loadMap();
  const before = JSON.stringify(map);
  let added = 0;
  let updated = 0;

  for (const p of catalog.products) {
    const code = p.subjectCode || p.id;
    if (!code) continue;
    if (!map[code]) {
      map[code] = entryFromProduct(p);
      added++;
    } else if (applyProduct(map[code], p)) {
      updated++;
    }
  }

  log('entries before ' + Object.keys(JSON.parse(before)).length + ', added ' + added + ', updated ' + updated + ', total ' + Object.keys(map).length);

  const text = JSON.stringify(map) + '\n';
  let current = null;
  try { current = fs.readFileSync(OUT, 'utf8'); } catch (e) { /* first run */ }
  if (current !== null && current === text) {
    log('catalog-map.json is already in sync; nothing to commit');
    return;
  }
  if (current !== null) fs.writeFileSync(BAK, current);
  const tmp = OUT + '.tmp';
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, OUT);
  log('catalog-map.json written: ' + Object.keys(map).length + ' entries (previous copy saved to ' + BAK + ')');
}

main().catch((e) => { console.error('catalog map not refreshed: ' + e.message); process.exit(1); });
