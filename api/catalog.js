// The catalog the storefront renders, served from one cached response.
//
// Firestore is the source when it answers. If the read fails for any reason, including
// the daily quota (429), the same endpoint builds the catalog from the Google Sheet
// instead, so the store keeps working through an outage. Either way the response is
// cached at the Vercel edge, so a visitor costs nothing and Firestore is read at most
// once per cache window per edge location.
//
// The Drive file id is deliberately never in the response: the buyer's browser must not
// be able to learn it. Checkout and download resolve it server side.
const admin = require('firebase-admin');
const fs = require('fs');
const path = require('path');

const SHEET_ID = '1vKEf37-F10t_gL7qKzzG9GgiVHfHRT4--uYBp0IwLhM';
const SHEET_CSV = 'https://docs.google.com/spreadsheets/d/' + SHEET_ID + '/export?format=csv&gid=0';

// How long the edge may serve a cached copy, and how long it may keep serving a stale
// copy while it refreshes in the background.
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
    try { MAP_CACHE = JSON.parse(fs.readFileSync(p, 'utf8')); return MAP_CACHE; } catch (e) { /* next */ }
  }
  MAP_CACHE = {};
  return MAP_CACHE;
}

function initFirebase() {
  if (!admin.apps.length) {
    let rawEnv = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (!rawEnv) throw new Error('FIREBASE_SERVICE_ACCOUNT env variable is missing in Vercel!');
    let serviceAccount;
    try {
      serviceAccount = JSON.parse(rawEnv);
    } catch (e) {
      const cleaned = rawEnv.replace(/\n/g, '\\n').replace(/\\n\s*"/g, '\n"').replace(/{\\n/g, '{\n').replace(/\\n}/g, '\n}');
      serviceAccount = JSON.parse(cleaned);
    }
    if (serviceAccount.private_key) serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
    admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
  }
  return admin.firestore();
}

// The Sheet's Subject Code column has no fixed format, so only the leading code is
// reliable and the medium comes from the Medium column.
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

// One card per subject. The card carries the mediums it is available in, which is the
// shape the storefront already renders.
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
    price: Number(fields.price || 25),
    mediums,
    medium: mediums[0],
    sessions: (Array.isArray(fields.sessions) && fields.sessions.length) ? fields.sessions : ['June', 'December'],
    session: fields.session || 'June',
    typedPDF: fields.typedPDF !== false,
    ytLink: fields.ytLink || ''
  };
}

async function fromFirestore(db) {
  const snap = await db.collection('pdf_store').get();
  const byCode = new Map();
  const docs = snap.docs.map(d => ({ id: d.id, d: d.data() }))
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
  for (const { id, d } of docs) {
    const code = normaliseCode(d.subjectCode || id) || String(d.subjectCode || id).toUpperCase();
    if (!code) continue;
    const existing = byCode.get(code);
    const mediums = (Array.isArray(d.mediums) && d.mediums.length)
      ? d.mediums.slice()
      : [d.medium || 'Hindi Medium'];
    if (!existing) {
      byCode.set(code, makeProduct(id, code, { ...d, mediums }));
    } else {
      // Two documents for the same subject: keep one card and merge the mediums.
      for (const m of mediums) if (!existing.mediums.includes(m)) existing.mediums.push(m);
    }
  }
  const products = [...byCode.values()];
  if (!products.length) throw new Error('pdf_store returned no products');
  return products;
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

async function fromSheet() {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20000);
  const r = await fetch(SHEET_CSV, { signal: ctl.signal, redirect: 'follow' });
  clearTimeout(timer);
  if (!r.ok) throw new Error('sheet export returned ' + r.status);
  const csv = await r.text();
  if (!csv || csv.length < 100) throw new Error('the sheet came back empty');

  const rows = parseCsv(csv);
  const map = loadMap();
  const subjects = new Map();
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const code = normaliseCode(row[0]);
    const medium = mediumLabel(row[1]);
    const fileId = String(row[2] || '').trim();
    if (!code || !medium || !fileId) continue;
    let s = subjects.get(code);
    if (!s) { s = { code, mediums: [] }; subjects.set(code, s); }
    if (!s.mediums.includes(medium)) s.mediums.push(medium);
  }
  const products = [];
  for (const s of subjects.values()) {
    const meta = map[s.code] || {};
    products.push(makeProduct(meta.docId || s.code, s.code, {
      subjectCode: s.code,
      subjectName: meta.subjectName,
      courseName: meta.courseName,
      courses: meta.courses,
      price: meta.price,
      mediums: s.mediums
    }));
  }
  if (!products.length) throw new Error('no products could be built from the sheet');
  return products;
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

  let products = null;
  let source = 'firestore';
  let firestoreError = '';
  try {
    products = await fromFirestore(initFirebase());
  } catch (e) {
    firestoreError = String((e && e.message) || e);
    source = 'sheet';
    try {
      products = await fromSheet();
    } catch (e2) {
      noStore(res);
      return res.status(503).json({
        error: 'catalog unavailable',
        firestore: firestoreError,
        sheet: String((e2 && e2.message) || e2)
      });
    }
  }

  products.sort((a, b) => a.subjectCode.localeCompare(b.subjectCode));
  const cacheValue = 'public, s-maxage=' + EDGE_MAX_AGE + ', stale-while-revalidate=' + EDGE_STALE + ', max-age=0';
  res.setHeader('Cache-Control', cacheValue);
  res.setHeader('Vercel-CDN-Cache-Control', cacheValue);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.status(200).json({
    generatedAt: new Date().toISOString(),
    source,
    count: products.length,
    firestoreError: firestoreError || undefined,
    products
  });
};

// Exported for the local test harness only.
module.exports.fromSheet = fromSheet;
module.exports.fromFirestore = fromFirestore;
module.exports.normaliseCode = normaliseCode;
