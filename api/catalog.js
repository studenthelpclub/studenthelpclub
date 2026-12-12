// The catalog the storefront renders, served from one cached response.
//
// Order of work, cheapest first:
//   1. Read the Google Sheet. It costs nothing and it is the real source.
//   2. Fingerprint it: a hash of the sorted code, medium and file id of every row. Row
//      order and formatting do not affect it, only the content does.
//   3. If the fingerprint matches the one stored in Firestore, build the catalog from the
//      Sheet and the committed map. Firestore's product collection is not read at all,
//      so a normal day costs zero product reads.
//   4. Only when the fingerprint changed, meaning a row was added or edited, read
//      pdf_store once, create a document for any subject that has none (checkout and
//      download need it), store the new fingerprint, and serve from the Sheet.
//
// If the Sheet cannot be read, the endpoint falls back to serving straight from Firestore
// so the store still works. The Drive file id is never in the response.
const admin = require('firebase-admin');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SHEET_ID = '1vKEf37-F10t_gL7qKzzG9GgiVHfHRT4--uYBp0IwLhM';
const SHEET_CSV = 'https://docs.google.com/spreadsheets/d/' + SHEET_ID + '/export?format=csv&gid=0';
const STATE_COLLECTION = 'site_settings';
const STATE_DOC = 'catalog_state';
const PRICE = 25;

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

// Rows in, subjects out, plus a fingerprint that changes only when the content changes.
function readSheet(csvText) {
  const rows = parseCsv(csvText);
  const subjects = new Map();
  const parts = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i] || [];
    const code = normaliseCode(r[0]);
    const medium = mediumLabel(r[1]);
    const fileId = String(r[2] || '').trim();
    if (!code || !medium || !fileId) continue;
    parts.push(code + '|' + medium + '|' + fileId);
    let s = subjects.get(code);
    if (!s) { s = { code, mediums: [], hindiFileId: '', englishFileId: '' }; subjects.set(code, s); }
    if (!s.mediums.includes(medium)) s.mediums.push(medium);
    if (medium === 'English Medium') { if (!s.englishFileId) s.englishFileId = fileId; }
    else if (!s.hindiFileId) s.hindiFileId = fileId;
  }
  parts.sort();
  const fingerprint = crypto.createHash('sha256').update(parts.join('\n')).digest('hex');
  return { subjects, fingerprint, rows: parts.length };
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

function buildFromSubjects(subjects, map) {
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
  return products;
}

// Serve straight from Firestore. Used when the Sheet cannot be read.
async function fromFirestore(db) {
  const snap = await db.collection('pdf_store').get();
  const byCode = new Map();
  const docs = snap.docs.map(d => ({ id: d.id, d: d.data() }))
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
  for (const { id, d } of docs) {
    const code = normaliseCode(d.subjectCode || id) || String(d.subjectCode || id).toUpperCase();
    if (!code) continue;
    const mediums = (Array.isArray(d.mediums) && d.mediums.length) ? d.mediums.slice() : [d.medium || 'Hindi Medium'];
    const existing = byCode.get(code);
    if (!existing) byCode.set(code, makeProduct(id, code, { ...d, mediums }));
    else for (const m of mediums) if (!existing.mediums.includes(m)) existing.mediums.push(m);
  }
  const products = [...byCode.values()];
  if (!products.length) throw new Error('pdf_store returned no products');
  return products;
}

// The Sheet changed: read the documents once, note the map, and create a document for
// every subject that has none. Checkout and download resolve items by document id.
async function syncDocuments(db, subjects) {
  const snap = await db.collection('pdf_store').get();
  const covered = new Set();
  const map = {};
  for (const d of snap.docs) {
    const v = d.data() || {};
    const code = normaliseCode(v.subjectCode || d.id);
    if (!code) continue;
    if (!covered.has(code)) {
      covered.add(code);
      map[code] = {
        docId: d.id,
        subjectName: v.subjectName || '',
        courseName: v.courseName || '',
        courses: Array.isArray(v.courses) ? v.courses : [],
        price: Number(v.price || PRICE)
      };
    }
  }
  const missing = [...subjects.values()].filter(s => !covered.has(s.code));
  if (missing.length) {
    let batch = db.batch();
    let ops = 0;
    for (const s of missing) {
      const letters = s.code.replace(/[^A-Z]/g, '') || 'IGNOU';
      const mediums = s.mediums.length ? s.mediums : ['Hindi Medium'];
      const fileId = s.hindiFileId || s.englishFileId;
      batch.set(db.collection('pdf_store').doc(s.code), {
        subjectCode: s.code,
        subjectName: s.code + ' Solved Assignment',
        courseName: letters,
        courses: [letters],
        price: PRICE,
        mediums,
        medium: mediums[0],
        sessions: ['June', 'December'],
        session: 'June',
        typedPDF: true,
        hindiFileId: s.hindiFileId,
        englishFileId: s.englishFileId,
        fileId,
        driveId: fileId,
        ytLink: '',
        hindiYtLink: '',
        englishYtLink: '',
        timestamp: admin.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
      map[s.code] = {
        docId: s.code,
        subjectName: s.code + ' Solved Assignment',
        courseName: letters,
        courses: [letters],
        price: PRICE
      };
      ops++;
      if (ops >= 400) { await batch.commit(); batch = db.batch(); ops = 0; }
    }
    if (ops > 0) await batch.commit();
  }
  return { map, documents: snap.size, created: missing.length };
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

  let db = null;
  let dbError = '';
  try { db = initFirebase(); } catch (e) { dbError = String((e && e.message) || e); }

  let csv = null;
  let sheetError = '';
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 20000);
    const r = await fetch(SHEET_CSV, { signal: ctl.signal, redirect: 'follow' });
    clearTimeout(timer);
    if (!r.ok) throw new Error('sheet export returned ' + r.status);
    csv = await r.text();
    if (!csv || csv.length < 100) throw new Error('the sheet came back empty');
  } catch (e) {
    sheetError = String((e && e.message) || e);
  }

  const cacheValue = 'public, s-maxage=' + EDGE_MAX_AGE + ', stale-while-revalidate=' + EDGE_STALE + ', max-age=0';

  // No Sheet: serve from Firestore if we can.
  if (!csv) {
    if (!db) { noStore(res); return res.status(503).json({ error: 'catalog unavailable', sheet: sheetError, firestore: dbError }); }
    try {
      const products = await fromFirestore(db);
      products.sort((a, b) => a.subjectCode.localeCompare(b.subjectCode));
      res.setHeader('Cache-Control', cacheValue);
      res.setHeader('Vercel-CDN-Cache-Control', cacheValue);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.status(200).json({ generatedAt: new Date().toISOString(), source: 'firestore', count: products.length, sheetError, products });
    } catch (e) {
      noStore(res);
      return res.status(503).json({ error: 'catalog unavailable', sheet: sheetError, firestore: String((e && e.message) || e) });
    }
  }

  const sheet = readSheet(csv);
  let map = loadMap();
  let source = 'sheet';
  let syncNote = '';

  if (db) {
    let stored = null;
    try {
      const state = await db.collection(STATE_COLLECTION).doc(STATE_DOC).get();
      stored = state.exists ? (state.data() || {}).fingerprint || null : null;
    } catch (e) {
      syncNote = 'state read failed: ' + ((e && e.message) || e);
    }
    if (stored !== sheet.fingerprint) {
      try {
        const result = await syncDocuments(db, sheet.subjects);
        map = Object.assign({}, map, result.map);
        source = 'sheet+sync';
        syncNote = 'sheet changed, ' + result.created + ' document(s) created of ' + result.documents + ' existing';
        await db.collection(STATE_COLLECTION).doc(STATE_DOC).set({
          fingerprint: sheet.fingerprint,
          subjects: sheet.subjects.size,
          rows: sheet.rows,
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
      } catch (e) {
        // A failed sync must not take the store down: serve the Sheet catalog anyway and
        // leave the fingerprint untouched so the next request retries.
        source = 'sheet';
        syncNote = 'sync failed: ' + ((e && e.message) || e);
      }
    }
  } else {
    syncNote = 'firestore unavailable: ' + dbError;
  }

  const products = buildFromSubjects(sheet.subjects, map);
  products.sort((a, b) => a.subjectCode.localeCompare(b.subjectCode));
  res.setHeader('Cache-Control', cacheValue);
  res.setHeader('Vercel-CDN-Cache-Control', cacheValue);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.status(200).json({
    generatedAt: new Date().toISOString(),
    source,
    count: products.length,
    rows: sheet.rows,
    syncNote: syncNote || undefined,
    products
  });
};

// Exported for the local test harness only.
module.exports.readSheet = readSheet;
module.exports.buildFromSubjects = buildFromSubjects;
module.exports.normaliseCode = normaliseCode;
