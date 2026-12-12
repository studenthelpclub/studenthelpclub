// One-off backfill: gives every subject in the Google Sheet a pdf_store document, so the
// checkout and the download keep resolving items the way they always have.
//
// Reads pdf_store once, compares it with the Sheet, and creates a document only for a
// subject that has none. It never updates or deletes an existing document, so a second
// call writes nothing. It also returns the map the catalog uses for titles, course
// grouping, prices and document ids, so no second read pass is needed.
//
// Remove this file once the backfill is done: it is a write endpoint and nothing on the
// site calls it.
const admin = require('firebase-admin');

const SHEET_ID = '1vKEf37-F10t_gL7qKzzG9GgiVHfHRT4--uYBp0IwLhM';
const SHEET_CSV = 'https://docs.google.com/spreadsheets/d/' + SHEET_ID + '/export?format=csv&gid=0';
const HEADER = 'x-shc-backfill';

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
    if (serviceAccount.private_key) {
      serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
    }
    admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
  }
  return admin.firestore();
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

function sheetSubjects(csvText) {
  const rows = parseCsv(csvText);
  const out = new Map();
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i] || [];
    const code = normaliseCode(r[0]);
    const medium = mediumLabel(r[1]);
    const fileId = String(r[2] || '').trim();
    if (!code || !medium || !fileId) continue;
    let s = out.get(code);
    if (!s) { s = { code, mediums: [], hindiFileId: '', englishFileId: '' }; out.set(code, s); }
    if (!s.mediums.includes(medium)) s.mediums.push(medium);
    if (medium === 'English Medium') { if (!s.englishFileId) s.englishFileId = fileId; }
    else if (!s.hindiFileId) s.hindiFileId = fileId;
  }
  return out;
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (req.headers[HEADER] !== 'catalog') return res.status(403).json({ error: 'missing ' + HEADER + ' header' });
  const dryRun = Boolean(req.body && req.body.dryRun);

  let db;
  try { db = initFirebase(); } catch (e) { return res.status(503).json({ error: 'firebase init failed: ' + (e && e.message) }); }

  try {
    const snap = await db.collection('pdf_store').get();
    const existing = snap.docs.map(d => ({ id: d.id, ...d.data() }));

    // The map the catalog uses. Keyed by normalised code; the document id comes from
    // whatever document already exists, which is what checkout resolves against.
    const map = {};
    const covered = new Set();
    for (const doc of existing) {
      const code = normaliseCode(doc.subjectCode || doc.id);
      if (!code) continue;
      if (!covered.has(code)) {
        covered.add(code);
        map[code] = {
          docId: doc.id,
          subjectName: doc.subjectName || '',
          courseName: doc.courseName || '',
          courses: Array.isArray(doc.courses) ? doc.courses : [],
          price: Number(doc.price || 25)
        };
      }
    }

    const csvRes = await fetch(SHEET_CSV, { redirect: 'follow' });
    if (!csvRes.ok) throw new Error('sheet export returned ' + csvRes.status);
    const sheet = sheetSubjects(await csvRes.text());

    const missing = [...sheet.values()].filter(s => !covered.has(s.code));

    let written = 0;
    const writtenCodes = [];
    if (!dryRun && missing.length) {
      let batch = db.batch();
      let ops = 0;
      for (const s of missing) {
        const letters = s.code.replace(/[^A-Z]/g, '') || 'IGNOU';
        const mediums = s.mediums.length ? s.mediums : ['Hindi Medium'];
        const fileId = s.hindiFileId || s.englishFileId;
        const ref = db.collection('pdf_store').doc(s.code);
        batch.set(ref, {
          subjectCode: s.code,
          subjectName: s.code + ' Solved Assignment',
          courseName: letters,
          courses: [letters],
          price: 25,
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
        writtenCodes.push(s.code);
        ops++;
        if (ops >= 400) { await batch.commit(); batch = db.batch(); ops = 0; }
      }
      if (ops > 0) await batch.commit();
      written = writtenCodes.length;
      for (const s of missing) {
        const letters = s.code.replace(/[^A-Z]/g, '') || 'IGNOU';
        map[s.code] = {
          docId: s.code,
          subjectName: s.code + ' Solved Assignment',
          courseName: letters,
          courses: [letters],
          price: 25
        };
      }
    }

    const titleIsDefault = existing.filter(d => !d.subjectName || /Solved Assignment$/.test(String(d.subjectName))).length;
    const pricesNot25 = existing.filter(d => Number(d.price || 25) !== 25).length;

    return res.status(200).json({
      dryRun,
      documents: existing.length,
      sheetSubjects: sheet.size,
      covered: covered.size,
      missing: missing.length,
      written,
      writtenCodes,
      missingCodes: missing.map(s => s.code),
      titlesDefaultLike: titleIsDefault,
      pricesNot25,
      map
    });
  } catch (e) {
    return res.status(500).json({ error: String((e && e.message) || e) });
  }
};
