// The catalog the storefront renders, cached at the edge for an hour.
//
// Vishal's rule for the cache: the committed catalog-map.json (Firestore data) is the base
// and serving it costs zero Firestore reads. On each refresh the Sheet is fetched and its
// codes are compared with the map. If every Sheet code is already in the map, the map is
// served unchanged and Firestore is not touched. Only when the Sheet has a code the map
// does not have do we read Firestore, and then only those documents by id, add them to the
// map in memory, and serve the result. This path never writes anything.
//
// The in-memory addition lasts for the life of that serverless instance. A cold start goes
// back to the committed map, so a brand new subject shows with the Sheet's defaults until
// the map is rebuilt and committed; nothing breaks and no read is spent getting there.
//
// The Drive file id is never in the response.
const fs = require('fs');
const path = require('path');

const SHEET_ID = '1vKEf37-F10t_gL7qKzzG9GgiVHfHRT4--uYBp0IwLhM';
const SHEET_CSV = 'https://docs.google.com/spreadsheets/d/' + SHEET_ID + '/export?format=csv&gid=0';

const EDGE_MAX_AGE = 3600;
const EDGE_STALE = 86400;
const PRICE = 25;

let MAP_CACHE = null;

function loadMap() {
  if (MAP_CACHE) return MAP_CACHE;
  const candidates = [
    path.join(process.cwd(), 'catalog-map.json'),
    path.join(__dirname, '..', 'catalog-map.json'),
    path.join(__dirname, 'catalog-map.json')
  ];
  for (const p of candidates) {
    try { MAP_CACHE = JSON.parse(fs.readFileSync(p, 'utf8')); return MAP_CACHE; } catch (e) { /* next */ }
  }
  MAP_CACHE = {};
  return MAP_CACHE;
}

// Firestore is used here for one narrow purpose: fetching a document the map does not
// have yet. Nothing in this file writes.
let FB_DB = null;
let FB_TRIED = false;

function firestoreDb() {
  if (FB_TRIED) return FB_DB;
  FB_TRIED = true;
  try {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (!raw) return (FB_DB = null);
    const admin = require('firebase-admin');
    let sa;
    try { sa = JSON.parse(raw); } catch (e) {
      sa = JSON.parse(raw.replace(/\n/g, '\\n').replace(/\\n\s*"/g, '\n"').replace(/{\\n/g, '{\n').replace(/\\n}/g, '\n}'));
    }
    if (sa.private_key) sa.private_key = sa.private_key.replace(/\\n/g, '\n');
    if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(sa) });
    FB_DB = admin.firestore();
  } catch (e) {
    FB_DB = null;
  }
  return FB_DB;
}

// One map entry, the same shape catalog-map.json uses. Never carries a Drive file id.
function shapeFromDoc(d, code) {
  const mediums = Array.isArray(d.mediums) && d.mediums.length ? d.mediums : [];
  return {
    docId: d.id || code,
    subjectCode: d.subjectCode || code,
    subjectName: d.subjectName || '',
    courseName: d.courseName || '',
    courses: Array.isArray(d.courses) ? d.courses : [],
    price: Number(d.price || PRICE),
    mediums,
    sessions: Array.isArray(d.sessions) && d.sessions.length ? d.sessions : ['June', 'December'],
    session: d.session || 'June',
    typedPDF: d.typedPDF !== false,
    ytLink: d.ytLink || ''
  };
}

let LAST_MISSING = '';
let LAST_MISSING_AT = 0;
const MISSING_RETRY_MS = 10 * 60 * 1000;

// Add map entries for Sheet codes the committed map does not know. Returns how many
// Firestore reads were spent, so the response can say so plainly.
async function augmentMap(sheetCodes) {
  const map = loadMap();
  const missing = sheetCodes.filter((c) => !map[c]);
  if (!missing.length) return { mapSource: 'committed', mapAdds: 0, firestoreReads: 0 };
  const signature = missing.slice().sort().join(',');
  if (signature === LAST_MISSING && Date.now() - LAST_MISSING_AT < MISSING_RETRY_MS) {
    return { mapSource: 'committed', mapAdds: 0, firestoreReads: 0, mapDeferred: missing.length };
  }
  LAST_MISSING = signature;
  LAST_MISSING_AT = Date.now();
  const db = firestoreDb();
  if (!db) return { mapSource: 'committed', mapAdds: 0, firestoreReads: 0, mapUnavailable: missing.length };
  let reads = 0;
  let adds = 0;
  for (const code of missing) {
    try {
      const snap = await db.collection('pdf_store').doc(code).get();
      reads++;
      if (snap.exists) { map[code] = shapeFromDoc({ id: snap.id, ...snap.data() }, code); adds++; }
    } catch (e) {
      // A failed read leaves the subject on the Sheet's defaults; it never breaks the page.
    }
  }
  return { mapSource: adds ? 'committed+firestore' : 'committed', mapAdds: adds, firestoreReads: reads };
}

// The Sheet's Subject Code column has no fixed format (BANS-184-H-26-27,
// BSOM-162_Hindi_2026-27, bpcs-186-H-26-27, "BPCM 161 H  2026-27", ...), so only the
// leading code is reliable and the medium comes from the Medium column.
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

function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false; }
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows;
}

function readSheet(csvText) {
  const rows = parseCsv(csvText);
  const subjects = new Map();
  const rawCodes = new Map();
  let dataRows = 0;
  let skipped = 0;
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i] || [];
    if (!r.length || !String(r[0] || '').trim()) continue;
    dataRows++;
    const code = normaliseCode(r[0]);
    const medium = mediumLabel(r[1]);
    const fileId = String(r[2] || '').trim();
    if (!code || !medium || !fileId) { skipped++; continue; }
    if (!rawCodes.has(code)) rawCodes.set(code, new Set());
    rawCodes.get(code).add(String(r[0]).trim());
    let s = subjects.get(code);
    if (!s) { s = { code, mediums: [] }; subjects.set(code, s); }
    if (!s.mediums.includes(medium)) s.mediums.push(medium);
  }
  // Codes whose rows were written in more than one shape are worth eyeballing: the
  // normalisation merged them, which is right when they are the same subject and wrong if
  // two different subjects ever normalise to the same code.
  const multiFormat = [...rawCodes.entries()]
    .filter(([, set]) => set.size > 1)
    .map(([code, set]) => ({ code, shapes: [...set].slice(0, 4) }));
  return { subjects, dataRows, skipped, multiFormat };
}

function makeProduct(id, code, fields) {
  const letters = code.replace(/[^A-Z]/g, '') || 'IGNOU';
  const mediums = (Array.isArray(fields.mediums) && fields.mediums.length) ? fields.mediums : ['Hindi Medium'];
  const courses = (Array.isArray(fields.courses) && fields.courses.length) ? fields.courses : [letters];
  return {
    id,
    subjectCode: fields.subjectCode || code,
    subjectName: fields.subjectName || (code + ' Solved Assignment'),
    courseName: fields.courseName || letters,
    courses,
    price: Number(fields.price || PRICE),
    mediums,
    medium: mediums[0],
    sessions: (Array.isArray(fields.sessions) && fields.sessions.length) ? fields.sessions : ['June', 'December'],
    session: fields.session || 'June',
    typedPDF: fields.typedPDF !== false,
    ytLink: fields.ytLink || ''
  };
}

// The merge Vishal set: Firestore wins wherever it has the subject, and the Sheet only
// supplies subjects Firestore does not have. A subject Firestore knows about is served
// entirely from the map, so its title, course grouping, price and mediums are exactly
// what the site shows today. A subject only in the Sheet gets the Sheet's mediums and the
// defaults the backend has always used.
function buildProducts(sheet, map) {
  const products = [];
  let fromFirestore = 0;
  let fromSheet = 0;
  for (const s of sheet.subjects.values()) {
    const meta = map[s.code];
    if (meta && meta.docId) {
      fromFirestore++;
      products.push(makeProduct(meta.docId, s.code, {
        subjectCode: s.code,
        subjectName: meta.subjectName,
        courseName: meta.courseName,
        courses: meta.courses,
        price: meta.price,
        mediums: (Array.isArray(meta.mediums) && meta.mediums.length) ? meta.mediums : s.mediums,
        sessions: meta.sessions,
        session: meta.session,
        typedPDF: meta.typedPDF,
        ytLink: meta.ytLink
      }));
    } else {
      fromSheet++;
      products.push(makeProduct(s.code, s.code, {
        subjectCode: s.code,
        mediums: s.mediums
      }));
    }
  }
  // A subject Firestore has and the Sheet does not must still appear: the site served it
  // before the catalog moved to the Sheet, so dropping it would hide a real product.
  let fromMapOnly = 0;
  for (const [code, meta] of Object.entries(map)) {
    if (!meta || !meta.docId) continue;
    if (sheet.subjects.has(code)) continue;
    fromMapOnly++;
    products.push(makeProduct(meta.docId, code, {
      subjectCode: meta.subjectCode || code,
      subjectName: meta.subjectName,
      courseName: meta.courseName,
      courses: meta.courses,
      price: meta.price,
      mediums: meta.mediums,
      sessions: meta.sessions,
      session: meta.session,
      typedPDF: meta.typedPDF,
      ytLink: meta.ytLink
    }));
  }
  products.sort((a, b) => a.subjectCode.localeCompare(b.subjectCode));
  return { products, fromFirestore, fromSheet, fromMapOnly };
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
    // Never cache a failure. The pages fall back to their own Firestore read.
    noStore(res);
    return res.status(503).json({ error: 'catalog unavailable', detail: String((e && e.message) || e) });
  }

  let sheet, built, mapInfo = { mapSource: 'committed', mapAdds: 0, firestoreReads: 0 };
  try {
    sheet = readSheet(csv);
    mapInfo = await augmentMap([...sheet.subjects.keys()]);
    built = buildProducts(sheet, loadMap());
    if (!built.products.length) throw new Error('no products could be built from the sheet');
  } catch (e) {
    noStore(res);
    return res.status(503).json({ error: 'catalog build failed', detail: String((e && e.message) || e) });
  }

  const cacheValue = 'public, s-maxage=' + EDGE_MAX_AGE + ', stale-while-revalidate=' + EDGE_STALE + ', max-age=0';
  res.setHeader('Cache-Control', cacheValue);
  res.setHeader('Vercel-CDN-Cache-Control', cacheValue);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.status(200).json({
    generatedAt: new Date().toISOString(),
    source: 'sheet+map',
    count: built.products.length,
    stats: {
      rows: sheet.dataRows,
      subjects: built.products.length,
      skipped: sheet.skipped,
      multiFormat: sheet.multiFormat.length,
      fromFirestore: built.fromFirestore,
      fromSheet: built.fromSheet,
      fromMapOnly: built.fromMapOnly,
      mapSource: mapInfo.mapSource,
      mapAdds: mapInfo.mapAdds,
      firestoreReads: mapInfo.firestoreReads,
      mapDeferred: mapInfo.mapDeferred || 0,
      mapUnavailable: mapInfo.mapUnavailable || 0
    },
    products: built.products
  });
};

// Exported for the local test harness only.
module.exports.readSheet = readSheet;
module.exports.buildProducts = buildProducts;
module.exports.normaliseCode = normaliseCode;
