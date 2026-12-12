// One-off catalog and promo data fix. Two modes:
//   POST {"mode":"report"}  reads and reports, writes nothing
//   POST {"mode":"apply"}   writes: price 25 where it differs, the missing subject
//                           documents from the Sheet, and the eight SHC promo codes
//
// It never deletes a product document and never touches an existing document except to
// set its price to 25 (which Vishal asked for) and to clear promo fields that the
// checkout does not honour. A second apply writes nothing new.
//
// Remove this file once the fix is done: it is a write endpoint and nothing calls it.
const admin = require('firebase-admin');
const crypto = require('crypto');

const SHEET_ID = '1vKEf37-F10t_gL7qKzzG9GgiVHfHRT4--uYBp0IwLhM';
const SHEET_CSV = 'https://docs.google.com/spreadsheets/d/' + SHEET_ID + '/export?format=csv&gid=0';
const HEADER = 'x-shc-backfill';
const PRICE = 25;
const PROMO_DISCOUNTS = [5, 10, 15, 20, 25, 30, 35, 40];
const PROMO_UNUSED_FIELDS = ['freeRatio', 'flatOff', 'maxUsers', 'perUserLimit', 'expiresAt', 'usedBy', 'usedCount', 'userPdfCount', 'maxPdfsPerUser'];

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


// Same fingerprint the catalog endpoint computes, so the first catalog request after this
// runs does not read pdf_store again until the Sheet actually changes.
function sheetFingerprint(csvText) {
  const rows = parseCsv(csvText);
  const parts = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i] || [];
    const code = normaliseCode(r[0]);
    const medium = mediumLabel(r[1]);
    const fileId = String(r[2] || '').trim();
    if (!code || !medium || !fileId) continue;
    parts.push(code + '|' + medium + '|' + fileId);
  }
  parts.sort();
  return crypto.createHash('sha256').update(parts.join('\n')).digest('hex');
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (req.headers[HEADER] !== 'catalog') return res.status(403).json({ error: 'missing ' + HEADER + ' header' });
  const body = req.body || {};
  const apply = body.mode === 'apply';

  let db;
  try { db = initFirebase(); } catch (e) { return res.status(503).json({ error: 'firebase init failed: ' + (e && e.message) }); }

  try {
    const snap = await db.collection('pdf_store').get();
    const existing = snap.docs.map(d => ({ id: d.id, ...d.data() }));

    const covered = new Set();
    for (const doc of existing) {
      const code = normaliseCode(doc.subjectCode || doc.id);
      if (code && !covered.has(code)) covered.add(code);
    }

    const csvRes = await fetch(SHEET_CSV, { redirect: 'follow' });
    if (!csvRes.ok) throw new Error('sheet export returned ' + csvRes.status);
    const csvText = await csvRes.text();
    const sheet = sheetSubjects(csvText);
    const fingerprint = sheetFingerprint(csvText);

    const missing = [...sheet.values()].filter(s => !covered.has(s.code));
    const priceChanges = existing
      .filter(d => Number(d.price || PRICE) !== PRICE)
      .map(d => ({ id: d.id, subjectCode: d.subjectCode || '', from: Number(d.price) }));

    // Promo documents as they are now, so the report shows what changed.
    const promoSnap = await db.collection('promo_codes').get();
    const promosBefore = promoSnap.docs.map(d => {
      const v = d.data() || {};
      const keep = {};
      for (const k of ['discount', 'flatOff', 'minAmount', 'active', ...PROMO_UNUSED_FIELDS]) {
        if (v[k] !== undefined) keep[k] = v[k];
      }
      return { id: d.id, fields: keep };
    });
    const promosWithUnusedFields = promosBefore
      .filter(p => PROMO_UNUSED_FIELDS.some(k => p.fields[k] !== undefined))
      .map(p => p.id);

    const report = {
      mode: apply ? 'apply' : 'report',
      documents: existing.length,
      sheetSubjects: sheet.size,
      covered: covered.size,
      missing: missing.length,
      missingCodes: missing.map(s => s.code),
      pricesNot25: priceChanges.length,
      priceChanges,
      promosBefore,
      promosWithUnusedFields,
      titlesDefaultLike: existing.filter(d => !d.subjectName || /Solved Assignment$/.test(String(d.subjectName))).length,
      written: 0,
      writtenCodes: [],
      pricesUpdated: 0,
      promosWritten: []
    };

    if (!apply) return res.status(200).json(report);

    // 1. Force the price to 25 wherever it differs.
    if (priceChanges.length) {
      let b = db.batch();
      let ops = 0;
      for (const change of priceChanges) {
        b.set(db.collection('pdf_store').doc(change.id), { price: PRICE }, { merge: true });
        ops++;
        if (ops >= 400) { await b.commit(); b = db.batch(); ops = 0; }
      }
      if (ops > 0) await b.commit();
      report.pricesUpdated = priceChanges.length;
    }

    // 2. Create a document for every subject that has none, in the same shape the
    //    existing sync writes, including the Drive ids that checkout needs server side.
    if (missing.length) {
      let b = db.batch();
      let ops = 0;
      for (const s of missing) {
        const letters = s.code.replace(/[^A-Z]/g, '') || 'IGNOU';
        const mediums = s.mediums.length ? s.mediums : ['Hindi Medium'];
        const fileId = s.hindiFileId || s.englishFileId;
        b.set(db.collection('pdf_store').doc(s.code), {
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
        report.writtenCodes.push(s.code);
        ops++;
        if (ops >= 400) { await b.commit(); b = db.batch(); ops = 0; }
      }
      if (ops > 0) await b.commit();
      report.written = report.writtenCodes.length;
    }

    // 3. The eight promo codes, in exactly the shape the checkout honours: a flat
    //    discount and a minimum of five times that. Fields the checkout ignores are
    //    deleted so the bag and the charge cannot disagree.
    {
      let b = db.batch();
      for (const n of PROMO_DISCOUNTS) {
        const code = 'SHC' + String(n).padStart(2, '0');
        const payload = {
          code,
          discount: n,
          minAmount: n * 5,
          active: true,
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        };
        for (const k of PROMO_UNUSED_FIELDS) payload[k] = admin.firestore.FieldValue.delete();
        b.set(db.collection('promo_codes').doc(code), payload, { merge: true });
        report.promosWritten.push(code);
      }
      await b.commit();
    }

    // 4. Store the Sheet fingerprint so the catalog serves from the Sheet without reading
    //    pdf_store again until the Sheet changes.
    await db.collection('site_settings').doc('catalog_state').set({
      fingerprint,
      subjects: sheet.size,
      rows: sheet.size,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    report.fingerprintStored = fingerprint.slice(0, 12) + '...';

    return res.status(200).json(report);
  } catch (e) {
    return res.status(500).json({ error: String((e && e.message) || e) });
  }
};
