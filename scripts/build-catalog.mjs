#!/usr/bin/env node
// Snapshot the catalog into catalog.json at build time.
// Runs from a GitHub Action on a schedule. It reads the public Sheet export, which is the
// same source /api/catalog is built from, and writes the same response shape, so a visitor
// who falls back to /catalog.json sees the same products the live endpoint would have given.
//
// Why the Sheet and not Firestore: the Firestore read this script used to make needs a
// credential the workflow does not have, and the public key is refused on pdf_store. The
// Sheet export needs no credential at all. Nothing here writes to Firestore or the Sheet.
//
// The row-to-product mapping is imported from api/catalog.js so the snapshot and the live
// endpoint cannot drift apart: one parser, one set of rules, two outputs.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const catalogApi = require('../api/catalog.js');
const { readSheet, buildProducts } = catalogApi;

const SHEET_ID = process.env.SHEET_ID || '1vKEf37-F10t_gL7qKzzG9GgiVHfHRT4--uYBp0IwLhM';
const SHEET_CSV = 'https://docs.google.com/spreadsheets/d/' + SHEET_ID + '/export?format=csv&gid=0';
const OUT = 'catalog.json';
const READ_TIMEOUT_MS = 30000;

function loadMap() {
  for (const p of [path.join(process.cwd(), 'catalog-map.json'), path.join(import.meta.dirname, '..', 'catalog-map.json')]) {
    try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { /* try the next path */ }
  }
  throw new Error('catalog-map.json is missing: the snapshot needs it for the display names, prices and session labels the Sheet does not carry.');
}

function previousCount() {
  try {
    const prev = JSON.parse(fs.readFileSync(OUT, 'utf8'));
    return Number(prev.count) || (Array.isArray(prev.products) ? prev.products.length : 0);
  } catch (e) {
    return 0; // first run, or the old file is unreadable: no floor to compare against
  }
}

async function readSheetCsv() {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), READ_TIMEOUT_MS);
  try {
    const r = await fetch(SHEET_CSV + '&cb=' + Date.now(), { signal: ctl.signal, redirect: 'follow', cache: 'no-store' });
    if (!r.ok) throw new Error('sheet export returned ' + r.status);
    const csv = await r.text();
    if (!csv || csv.length < 100) throw new Error('the sheet came back empty (' + (csv ? csv.length : 0) + ' bytes)');
    if (/^\s*<(!doctype|html)/i.test(csv)) throw new Error('the sheet returned a web page, not a CSV');
    return csv;
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const csv = await readSheetCsv();
  const sheet = readSheet(csv);
  const map = loadMap();
  const built = buildProducts(sheet, map);
  const products = built.products;

  console.log('sheet rows read: ' + sheet.dataRows + ' (skipped ' + sheet.skipped + ')');
  console.log('subjects built: ' + products.length + ' (with map details ' + built.withMapMeta + ', sheet-only ' + built.fromSheetOnly + ')');

  // A failed, empty or short read must never be published. The site serves this file to
  // visitors who cannot reach /api/catalog, so a shrunken snapshot would quietly hide
  // subjects that are on sale. Every guard below leaves the existing file exactly as it is.
  if (!products.length) throw new Error('refusing to publish an empty catalog snapshot');
  if (sheet.dataRows < 100) throw new Error('refusing to publish: only ' + sheet.dataRows + ' sheet rows were readable');
  const previous = previousCount();
  const floor = Math.max(200, Math.ceil(previous * 0.9));
  if (products.length < floor) {
    throw new Error('refusing to publish a short catalog snapshot: ' + products.length + ' subjects, floor is ' + floor + ' (last good ' + previous + ')');
  }
  const mapSubjects = products.length + built.dropped.length;
  const dropLimit = Math.max(5, Math.ceil(mapSubjects * 0.1));
  const degraded = built.dropped.length > dropLimit;
  const alert = degraded
    ? 'sheet looks short: ' + products.length + ' subjects against ' + mapSubjects + ' in the map, ' + built.dropped.length + ' codes dropped (' + built.dropped.slice(0, 10).join(', ') + ')'
    : '';
  if (alert) console.warn('WARNING ' + alert);

  const out = {
    generatedAt: new Date().toISOString(),
    source: 'sheet',
    count: products.length,
    stats: {
      rows: sheet.dataRows,
      subjects: products.length,
      skipped: sheet.skipped,
      multiFormat: sheet.multiFormat.length,
      fromFirestore: built.withMapMeta,
      fromSheet: built.fromSheetOnly,
      fromMapOnly: 0,
      droppedNoSheetRow: built.dropped.length,
      mapSubjects: mapSubjects,
      dropLimit: dropLimit,
      degraded: degraded,
      retriedAfterShortRead: false,
      alert: alert,
      droppedCodes: built.dropped.slice(0, 25),
      mapSource: 'committed',
      mapAdds: 0,
      firestoreReads: 0
    },
    products: products
  };

  const tmp = OUT + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(out));
  fs.renameSync(tmp, OUT);
  console.log('catalog.json written: ' + products.length + ' products (last good ' + previous + ', floor ' + floor + ')');
}

main().catch((e) => { console.error('catalog snapshot not published: ' + e.message); process.exit(1); });
