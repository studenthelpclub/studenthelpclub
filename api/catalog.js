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

// The Sheet's header order is not something we control: a column can be inserted, renamed
// or left blank between one week and the next. Read the columns by name, fall back to the
// order we have always seen, and never depend on a column staying in the same place.
function sheetColumns(rows) {
  const header = (rows[0] || []).map((h) => String(h || '').trim().toLowerCase());
  const pick = (tests, fallback) => {
    for (let i = 0; i < header.length; i++) {
      for (const t of tests) if (t.test(header[i])) return i;
    }
    return fallback;
  };
  return {
    code: pick([/subject\s*code/, /course\s*code/, /^code$/, /subject/], 0),
    medium: pick([/medium/, /language/, /lang/], 1),
    fileId: pick([/file\s*id/, /drive\s*id/, /^id$/, /file/], 2),
    link: pick([/download\s*link/, /drive\s*link/, /link/, /url/], 3)
  };
}

// A Drive id is a long id= parameter in the link, so the link is a usable fallback when the
// File ID column is blank, renamed away or dropped.
function fileIdFromLink(link) {
  const m = String(link || '').match(/[?&]id=([A-Za-z0-9_-]{20,})/) || String(link || '').match(/\/d\/([A-Za-z0-9_-]{20,})/);
  return m ? m[1] : '';
}

function readSheet(csvText) {
  const rows = parseCsv(csvText);
  const cols = sheetColumns(rows);
  const subjects = new Map();
  const rawCodes = new Map();
  let dataRows = 0;
  let skipped = 0;
  // Skip the first row only when it really is a header. If the header row has been deleted,
  // the first row is a product and dropping it would quietly lose a subject.
  const first = rows[0] || [];
  const startsWithHeader = !normaliseCode(first[cols.code]);
  for (let i = startsWithHeader ? 1 : 0; i < rows.length; i++) {
    const r = rows[i] || [];
    const rawCode = String(r[cols.code] || '').trim();
    if (!rawCode) continue;
    dataRows++;
    const code = normaliseCode(rawCode);
    const medium = mediumLabel(r[cols.medium]);
    const fileId = String(r[cols.fileId] || '').trim() || fileIdFromLink(r[cols.link]);
    if (!code || !medium || !fileId) { skipped++; continue; }
    if (!rawCodes.has(code)) rawCodes.set(code, new Set());
    rawCodes.get(code).add(rawCode);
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

// The Sheet is the catalog now. Vishal's call: every subject the Sheet lists is a product,
// and the mediums it lists are the mediums we sell. A subject with no Sheet row is not sold,
// because there is no file behind it and selling it takes money and delivers nothing, which
// is exactly what happened to MHD-16.
//
// The committed map is still read, but only for what the Sheet cannot say: the display
// title, the course grouping, the price, the session labels and the YouTube link. It no
// longer decides whether a product exists.
// BAPC-103 and BPAC-103 are the same paper: IGNOU prints BPAC on the booklet and its newer
// session rows spell it BAPC. Registering both spellings here means a buyer holding either
// code still gets the right file, and a Sheet rename cannot strand an order.
function codeAlias(code) {
  const m = String(code || '').toUpperCase().match(/^B(APC|PAC)-(\d{1,3})$/);
  return m ? 'B' + (m[1] === 'APC' ? 'PAC' : 'APC') + '-' + m[2] : '';
}

function buildProducts(sheet, map) {
  const products = [];
  let withMapMeta = 0;
  let fromSheetOnly = 0;
  for (const s of sheet.subjects.values()) {
    const twinCode = codeAlias(s.code);
    const meta = (map[s.code] && map[s.code].docId) ? map[s.code]
      : (twinCode && map[twinCode] && map[twinCode].docId) ? map[twinCode] : null;
    if (meta) withMapMeta++; else fromSheetOnly++;
    products.push(makeProduct(s.code, s.code, {
      subjectCode: s.code,
      subjectName: meta && meta.subjectName,
      courseName: meta && meta.courseName,
      courses: meta && meta.courses,
      price: meta && meta.price,
      mediums: s.mediums,
      sessions: meta && meta.sessions,
      session: meta && meta.session,
      typedPDF: meta ? meta.typedPDF : true,
      ytLink: (meta && meta.ytLink) || ''
    }));
  }
  // Subjects the map knows and the Sheet does not. They are no longer sold, and the count is
  // reported so a row missing from the Sheet is visible instead of silently disappearing.
  // A deliberate twin entry (BPAC-103 for a Sheet row that says BAPC-103) is not a lost subject.
  const dropped = Object.keys(map).filter((c) => map[c] && map[c].docId && !sheet.subjects.has(c)
    && !(codeAlias(c) && sheet.subjects.has(codeAlias(c))));
  products.sort((a, b) => a.subjectCode.localeCompare(b.subjectCode));
  return { products, withMapMeta, fromSheetOnly, dropped };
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

  // One read of the sheet, parsed and built. A response that is not a CSV at all (a Google
  // error or consent page) counts as a failed read, not as a sheet with no products.
  const readOnce = async (bust) => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 20000);
    let csv;
    try {
      const url = bust ? SHEET_CSV + '&cb=' + Date.now() : SHEET_CSV;
      const r = await fetch(url, { signal: ctl.signal, redirect: 'follow', cache: 'no-store' });
      if (!r.ok) throw new Error('sheet export returned ' + r.status);
      csv = await r.text();
    } finally {
      clearTimeout(timer);
    }
    if (!csv || csv.length < 100) throw new Error('the sheet came back empty');
    if (/^\s*<(!doctype|html)/i.test(csv)) throw new Error('the sheet returned a web page, not a CSV');
    const sheet = readSheet(csv);
    const mapInfo = await augmentMap([...sheet.subjects.keys()]);
    const built = buildProducts(sheet, loadMap());
    if (!built.products.length) throw new Error('no products could be built from the sheet');
    return { sheet, built, mapInfo };
  };

  let read;
  try {
    read = await readOnce(false);
  } catch (e) {
    // Never cache a failure. The pages fall back to their own Firestore read.
    noStore(res);
    return res.status(503).json({ error: 'catalog unavailable', detail: String((e && e.message) || e) });
  }

  // A short read is not believed on the first try. The sheet has been seen to answer with a
  // fraction of its rows for hours at a time, so before publishing a shrunken catalogue the
  // read is repeated once, uncached, and the fuller answer wins. Only if both reads are short
  // is the short one published, and then the alarm below says so.
  const mapRef = read.built.products.length + read.built.dropped.length;
  const shortRef = Math.max(5, Math.ceil(mapRef * 0.1));
  let retried = false;
  if (read.built.dropped.length > shortRef) {
    retried = true;
    try {
      const again = await readOnce(true);
      if (again.built.products.length > read.built.products.length) read = again;
    } catch (e) {
      console.warn('catalog: retry after a short read failed: ' + String((e && e.message) || e));
    }
  }
  const sheet = read.sheet;
  const built = read.built;
  const mapInfo = read.mapInfo;

  // A sheet that has lost rows must never pass for a healthy catalogue. The map is the
  // committed record of what the store has ever sold, so a subject count that falls well
  // below it means the sheet is short, not that the shop shrank. We still publish only what
  // the sheet can deliver, because a listed code with no sheet row cannot be delivered
  // either, but we say so loudly: in the response, in a header, and in the logs.
  const mapSubjects = built.products.length + built.dropped.length;
  const dropLimit = Math.max(5, Math.ceil(mapSubjects * 0.1));
  const degraded = built.dropped.length > dropLimit;
  const alert = degraded
    ? 'sheet is short: ' + built.products.length + ' subjects from the sheet against ' + mapSubjects
      + ' in the map, ' + built.dropped.length + ' codes dropped (' + built.dropped.slice(0, 10).join(', ') + ')'
    : '';
  if (degraded) {
    console.error('catalog: ' + alert);
    res.setHeader('X-Catalog-Degraded', String(built.dropped.length));
  }

  const cacheValue = 'public, s-maxage=' + EDGE_MAX_AGE + ', stale-while-revalidate=' + EDGE_STALE + ', max-age=0';
  res.setHeader('Cache-Control', cacheValue);
  res.setHeader('Vercel-CDN-Cache-Control', cacheValue);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.status(200).json({
    generatedAt: new Date().toISOString(),
    source: 'sheet',
    count: built.products.length,
    stats: {
      rows: sheet.dataRows,
      subjects: built.products.length,
      skipped: sheet.skipped,
      multiFormat: sheet.multiFormat.length,
      fromFirestore: built.withMapMeta,
      fromSheet: built.fromSheetOnly,
      fromMapOnly: 0,
      droppedNoSheetRow: built.dropped.length,
      mapSubjects: mapSubjects,
      dropLimit: dropLimit,
      degraded: degraded,
      retriedAfterShortRead: retried,
      alert: alert,
      droppedCodes: built.dropped.slice(0, 25),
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
