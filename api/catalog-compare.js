// Compares the Google Sheet with the Firestore catalog, and can insert the subjects the
// Sheet has and Firestore does not.
//
// POST with header x-shc-compare: catalog, body {"mode": "..."}:
//   report    (default) read-only difference list, writes nothing
//   snapshot  the current pdf_store documents verbatim, so a backup exists before any write
//   insert    insert-only backfill of the Sheet-only subjects; never updates or deletes an
//             existing document, so a second run inserts nothing
// GET returns 405.
const admin = require('firebase-admin');

const SHEET_ID = '1vKEf37-F10t_gL7qKzzG9GgiVHfHRT4--uYBp0IwLhM';
const SHEET_CSV = 'https://docs.google.com/spreadsheets/d/' + SHEET_ID + '/export?format=csv&gid=0';
const HEADER = 'x-shc-compare';
const PRICE = 25;
const PROMO_IGNORED_FIELDS = ['freeRatio', 'flatOff', 'maxUsers', 'perUserLimit', 'expiresAt', 'usedBy', 'usedCount', 'userPdfCount', 'maxPdfsPerUser'];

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

function readSheetSubjects(csvText) {
  const rows = parseCsv(csvText);
  const out = new Map();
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
    let s = out.get(code);
    if (!s) { s = { code, mediums: [], rows: 0, hindiFileId: '', englishFileId: '' }; out.set(code, s); }
    s.rows++;
    if (!s.mediums.includes(medium)) s.mediums.push(medium);
    if (medium === 'English Medium') { if (!s.englishFileId) s.englishFileId = fileId; }
    else if (!s.hindiFileId) s.hindiFileId = fileId;
  }
  return { subjects: out, dataRows, skipped };
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (req.headers[HEADER] !== 'catalog') return res.status(403).json({ error: 'missing ' + HEADER + ' header' });

  let db;
  try { db = initFirebase(); } catch (e) { return res.status(503).json({ error: 'firebase init failed: ' + (e && e.message) }); }

  const mode = String((req.body && req.body.mode) || 'report');
  if (mode !== 'report' && mode !== 'snapshot' && mode !== 'insert') {
    return res.status(400).json({ error: 'unknown mode: ' + mode });
  }

  try {
    const snap = await db.collection('pdf_store').get();
    const docs = snap.docs.map(d => ({ id: d.id, ...d.data() }));

    if (mode === 'snapshot') {
      return res.status(200).json({ readOnly: true, mode, documents: docs.length, docs });
    }

    const csvRes = await fetch(SHEET_CSV, { redirect: 'follow' });
    if (!csvRes.ok) throw new Error('sheet export returned ' + csvRes.status);
    const sheet = readSheetSubjects(await csvRes.text());

    // Firestore side, grouped by normalised code so a raw code like BANS-184-H-26-27 and a
    // clean BANS-184 are treated as the same subject.
    const fsByCode = new Map();
    for (const d of docs) {
      const code = normaliseCode(d.subjectCode || d.id);
      if (!code) continue;
      const mediums = Array.isArray(d.mediums) && d.mediums.length ? d.mediums.slice() : [d.medium || 'Hindi Medium'];
      const entry = fsByCode.get(code);
      if (!entry) {
        fsByCode.set(code, {
          docId: d.id,
          docIds: [d.id],
          subjectCode: d.subjectCode || '',
          subjectName: d.subjectName || '',
          courseName: d.courseName || '',
          courses: Array.isArray(d.courses) ? d.courses : [],
          price: Number(d.price || PRICE),
          mediums,
          sessions: Array.isArray(d.sessions) ? d.sessions : [],
          session: d.session || '',
          typedPDF: d.typedPDF !== false,
          ytLink: d.ytLink || ''
        });
      } else {
        entry.docIds.push(d.id);
        for (const m of mediums) if (!entry.mediums.includes(m)) entry.mediums.push(m);
      }
    }

    const onlyInSheet = [];
    const mediumDiffers = [];
    const priceNot25 = [];
    const titleIsDefault = [];
    const duplicateDocuments = [];
    for (const [code, s] of sheet.subjects) {
      const f = fsByCode.get(code);
      if (!f) { onlyInSheet.push({ code, mediums: s.mediums, rows: s.rows }); continue; }
      if (f.docIds.length > 1) duplicateDocuments.push({ code, docIds: f.docIds });
      const a = [...s.mediums].sort().join('+');
      const b = [...f.mediums].sort().join('+');
      if (a !== b) mediumDiffers.push({ code, sheet: s.mediums, firestore: f.mediums });
      if (f.price !== PRICE) priceNot25.push({ code, docId: f.docId, price: f.price });
      if (!f.subjectName || /Solved Assignment$/.test(String(f.subjectName))) {
        titleIsDefault.push({ code, subjectName: f.subjectName || '' });
      }
    }
    const onlyInFirestore = [...fsByCode.keys()].filter(c => !sheet.subjects.has(c))
      .map(code => ({ code, docId: fsByCode.get(code).docId, subjectName: fsByCode.get(code).subjectName }));

    // Promo codes: compare each document against the rule, and never change it.
    const promoSnap = await db.collection('promo_codes').get();
    const promos = promoSnap.docs.map(d => {
      const v = d.data() || {};
      const n = Number(String(d.id).replace(/[^0-9]/g, '')) || 0;
      const expectedMin = n ? n * 5 : null;
      const ignored = PROMO_IGNORED_FIELDS.filter(k => v[k] !== undefined);
      return {
        id: d.id,
        discount: v.discount === undefined ? null : Number(v.discount),
        minAmount: v.minAmount === undefined ? null : Number(v.minAmount),
        active: v.active !== false,
        matchesRule: n > 0 && Number(v.discount) === n && Number(v.minAmount) === expectedMin && v.active !== false,
        expected: n > 0 ? { discount: n, minAmount: expectedMin, active: true } : null,
        ignoredFields: ignored
      };
    });

    const map = {};
    for (const [code, f] of fsByCode) {
      // Everything the catalog needs for a subject Firestore already has, so the catalog
      // can serve it without reading Firestore. Never a Drive file id.
      map[code] = {
        docId: f.docId,
        subjectName: f.subjectName,
        courseName: f.courseName,
        courses: f.courses,
        price: f.price,
        mediums: f.mediums,
        sessions: f.sessions,
        session: f.session,
        typedPDF: f.typedPDF,
        ytLink: f.ytLink
      };
    }

    if (mode === 'insert') {
      // Insert-only: a subject that already has a document is left exactly as it is.
      const toInsert = [...sheet.subjects.values()].filter(s => !fsByCode.has(s.code));
      // Hard stop: the Sheet has 359 subjects and Firestore held 301 documents, so a real
      // run should want about 58 inserts. A much larger number means the codes are not
      // matching and an insert would create a duplicate for nearly every subject.
      if (toInsert.length > 120) {
        return res.status(409).json({
          mode,
          refused: true,
          reason: 'more inserts than expected; codes may not be matching Firestore',
          documentsBefore: docs.length,
          sheetSubjects: sheet.subjects.size,
          toInsert: toInsert.length,
          sampleCodes: toInsert.slice(0, 15).map(s => s.code),
          sampleFirestoreCodes: docs.slice(0, 15).map(d => normaliseCode(d.subjectCode || d.id))
        });
      }
      const inserted = [];
      const failed = [];
      for (let i = 0; i < toInsert.length; i += 100) {
        const chunk = toInsert.slice(i, i + 100);
        const batch = db.batch();
        for (const s of chunk) {
          const letters = s.code.replace(/[^A-Z]/g, '') || 'IGNOU';
          const mediums = s.mediums.length ? s.mediums : ['Hindi Medium'];
          const fileId = s.hindiFileId || s.englishFileId;
          batch.create(db.collection('pdf_store').doc(s.code), {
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
          });
        }
        try {
          await batch.commit();
          inserted.push(...chunk.map(s => s.code));
        } catch (e) {
          failed.push({ codes: chunk.map(s => s.code), error: String((e && e.message) || e) });
        }
      }
      return res.status(200).json({
        mode,
        documentsBefore: docs.length,
        sheetSubjects: sheet.subjects.size,
        firestoreSubjects: fsByCode.size,
        toInsert: toInsert.length,
        inserted: inserted.length,
        insertedCodes: inserted,
        failed
      });
    }

    return res.status(200).json({
      readOnly: true,
      sheet: { rows: sheet.dataRows, skipped: sheet.skipped, subjects: sheet.subjects.size },
      firestore: { documents: docs.length, subjects: fsByCode.size },
      catalog: {
        onlyInSheet,
        onlyInFirestore,
        mediumDiffers,
        priceNot25,
        titleIsDefaultCount: titleIsDefault.length,
        titleIsDefaultSample: titleIsDefault.slice(0, 10),
        duplicateDocuments
      },
      promos: {
        documents: promos.length,
        ruleViolations: promos.filter(p => !p.matchesRule),
        withIgnoredFields: promos.filter(p => p.ignoredFields.length)
      },
      map
    });
  } catch (e) {
    return res.status(500).json({ error: String((e && e.message) || e) });
  }
};
