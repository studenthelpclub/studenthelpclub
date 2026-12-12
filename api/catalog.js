// Catalog served from the Google Sheet, cached at the Vercel edge.
//
// The Sheet is the real source: a PDF is put in Drive, the row is added there, and this
// endpoint picks it up within the cache window. Firestore is not read at all, so a
// visitor costs zero Firestore reads.
//
// The optional catalog-map.json (committed in the repo) carries what the Sheet does not:
// the Firestore document id, the display title, the course grouping and the price, keyed
// by normalised subject code. Codes without an entry fall back to the defaults the
// backend has always used, so a new Sheet row still becomes a valid card.
//
// The Drive file id is deliberately NOT in the response and never will be: the buyer's
// browser must not be able to learn it. The backend resolves it from Firestore (or the
// Sheet) after payment. The map file therefore carries no file ids either.
const fs = require('fs');
const path = require('path');

const SHEET_ID = '1vKEf37-F10t_gL7qKzzG9GgiVHfHRT4--uYBp0IwLhM';
const SHEET_GID = '0';
const SHEET_CSV = 'https://docs.google.com/spreadsheets/d/' + SHEET_ID + '/export?format=csv&gid=' + SHEET_GID;

// How long the edge may serve a cached copy, and how long it may keep serving a stale
// copy while it refreshes in the background. A new Sheet row appears within the window.
const EDGE_MAX_AGE = 3600;
const EDGE_STALE = 86400;

let MAP_CACHE = null;

function loadMap() {
  if (MAP_CACHE) return MAP_CACHE;
  const candidates = [
    path.join(process.cwd(), 'catalog-map.json'),
    path.join(__dirname, '..', 'catalog-map.json'),
    path.join(__dirname, 'catalog-map.json')
  ];
  for (const p of candidates) {
    try {
      MAP_CACHE = JSON.parse(fs.readFileSync(p, 'utf8'));
      return MAP_CACHE;
    } catch (e) { /* try the next location */ }
  }
  MAP_CACHE = {};
  return MAP_CACHE;
}

// Minimal RFC4180 parser: handles quoted fields, embedded commas, newlines and "" escapes.
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else quoted = false;
      } else field += c;
    } else if (c === '"') {
      quoted = true;
    } else if (c === ',') {
      row.push(field); field = '';
    } else if (c === '\n') {
      row.push(field); rows.push(row); row = []; field = '';
    } else if (c === '\r') {
      /* skip */
    } else field += c;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows;
}

// The Sheet's Subject Code column has no fixed format (BANS-184-H-26-27,
// BSOM-162_Hindi_2026-27, bpcs-186-H-26-27, "BPCM 161 H  2026-27", ...). Only the leading
// code is reliable, so that is all we take; the medium comes from the Medium column.
function normaliseCode(raw) {
  const m = String(raw || '').trim().match(/^([A-Za-z]{2,6})[\s_-]*(\d{1,3})/);
  return m ? (m[1] + '-' + m[2]).toUpperCase() : '';
}

function mediumLabel(raw) {
  const t = String(raw || '').trim().toLowerCase();
  if (t.startsWith('eng')) return 'English Medium';
  if (t.startsWith('hin')) return 'Hindi Medium';
  return '';
}

function buildProducts(csvText) {
  const rows = parseCsv(csvText);
  const map = loadMap();
  const subjects = new Map();
  let dataRows = 0;
  let skipped = 0;

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || !r.length || !String(r[0] || '').trim()) continue;
    dataRows++;
    const code = normaliseCode(r[0]);
    const medium = mediumLabel(r[1]);
    const fileId = String(r[2] || '').trim();
    if (!code || !fileId || !medium) { skipped++; continue; }

    let p = subjects.get(code);
    if (!p) { p = { code, mediums: [], hindiFileId: '', englishFileId: '' }; subjects.set(code, p); }
    if (!p.mediums.includes(medium)) p.mediums.push(medium);
    if (medium === 'English Medium') { if (!p.englishFileId) p.englishFileId = fileId; }
    else if (!p.hindiFileId) p.hindiFileId = fileId;
  }

  const products = [];
  for (const p of subjects.values()) {
    const meta = map[p.code] || {};
    const letters = p.code.replace(/[^A-Z]/g, '') || 'IGNOU';
    const mediums = p.mediums.length ? p.mediums : ['Hindi Medium'];
    products.push({
      // The cart sends this id to the backend, which looks the item up in Firestore by it.
      // For a subject that already has a document the map supplies that document id.
      id: meta.docId || p.code,
      subjectCode: p.code,
      subjectName: meta.subjectName || (p.code + ' Solved Assignment'),
      courseName: meta.courseName || letters,
      courses: (Array.isArray(meta.courses) && meta.courses.length) ? meta.courses : [letters],
      price: Number(meta.price || 25),
      mediums,
      medium: mediums[0],
      sessions: ['June', 'December'],
      session: 'June',
      typedPDF: true,
      ytLink: '',
      inFirestore: Boolean(meta.docId)
    });
  }
  products.sort((a, b) => a.subjectCode.localeCompare(b.subjectCode));

  const inFirestore = products.filter(p => p.inFirestore).length;
  return {
    products,
    stats: {
      rows: dataRows,
      subjects: products.length,
      skipped,
      mapped: inFirestore,
      unmapped: products.length - inFirestore
    }
  };
}

function noStore(res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    noStore(res);
    return res.status(405).json({ error: 'GET only' });
  }

  let csv;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 20000);
    const r = await fetch(SHEET_CSV, { signal: ctl.signal, redirect: 'follow' });
    clearTimeout(timer);
    if (!r.ok) throw new Error('sheet export returned ' + r.status);
    csv = await r.text();
    if (!csv || csv.length < 100) throw new Error('the sheet came back empty');
  } catch (e) {
    // Never cache a failure: the pages fall back to Firestore while the sheet is down.
    noStore(res);
    return res.status(503).json({ error: 'sheet read failed: ' + (e && e.message) });
  }

  let built;
  try {
    built = buildProducts(csv);
    if (!built.products.length) throw new Error('no products could be built from the sheet');
  } catch (e) {
    noStore(res);
    return res.status(503).json({ error: 'catalog build failed: ' + (e && e.message) });
  }

  const cacheValue = 'public, s-maxage=' + EDGE_MAX_AGE + ', stale-while-revalidate=' + EDGE_STALE + ', max-age=0';
  res.setHeader('Cache-Control', cacheValue);
  res.setHeader('Vercel-CDN-Cache-Control', cacheValue);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.status(200).json({
    generatedAt: new Date().toISOString(),
    source: 'sheet',
    count: built.products.length,
    stats: built.stats,
    products: built.products
  });
};

// Exported for the local test harness only.
module.exports.buildProducts = buildProducts;
module.exports.normaliseCode = normaliseCode;
