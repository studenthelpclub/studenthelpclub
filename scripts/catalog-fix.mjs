#!/usr/bin/env node
// One-off catalog work for ignou-web, run by hand from the Actions tab, never over HTTP.
// The repository is public, so this script holds no secret: it reads the service account
// from the FIREBASE_SERVICE_ACCOUNT repository secret, and only a collaborator with write
// access can start a run.
//
//   node scripts/catalog-fix.mjs report     difference list between the Sheet and Firestore
//   node scripts/catalog-fix.mjs snapshot   every pdf_store document verbatim, as a backup
//   node scripts/catalog-fix.mjs insert     insert-only backfill of Sheet-only subjects
//
// Rules it keeps: never update a document, never delete one, never print a Drive file id,
// and refuse any insert larger than the sanity ceiling.
import fs from 'node:fs';
import admin from 'firebase-admin';

const SHEET_ID = '1vKEf37-F10t_gL7qKzzG9GgiVHfHRT4--uYBp0IwLhM';
const SHEET_CSV = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=0`;
const PRICE = 25;
const MAX_INSERTS = 120;

function init() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT is not set');
  let sa;
  try { sa = JSON.parse(raw); } catch (e) {
    sa = JSON.parse(raw.replace(/\n/g, '\\n').replace(/\\n\s*"/g, '\n"').replace(/{\\n/g, '{\n').replace(/\\n}/g, '\n}'));
  }
  if (sa.private_key) sa.private_key = sa.private_key.replace(/\\n/g, '\n');
  if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(sa) });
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
  return m ? `${m[1]}-${m[2]}`.toUpperCase() : '';
}

function mediumLabel(raw) {
  const t = String(raw || '').trim().toLowerCase();
  if (t.startsWith('eng')) return 'English Medium';
  if (t.startsWith('hin')) return 'Hindi Medium';
  return '';
}

async function readSheet() {
  const res = await fetch(SHEET_CSV, { redirect: 'follow' });
  if (!res.ok) throw new Error(`Sheet export failed: ${res.status}`);
  const rows = parseCsv(await res.text());
  const subjects = new Map();
  let dataRows = 0, skipped = 0;
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i] || [];
    if (!r.length || !String(r[0] || '').trim()) continue;
    dataRows++;
    const code = normaliseCode(r[0]);
    const medium = mediumLabel(r[1]);
    const fileId = String(r[2] || '').trim();
    if (!code || !medium || !fileId) { skipped++; continue; }
    let s = subjects.get(code);
    if (!s) { s = { code, mediums: [], rows: 0, hindiFileId: '', englishFileId: '' }; subjects.set(code, s); }
    s.rows++;
    if (!s.mediums.includes(medium)) s.mediums.push(medium);
    if (medium === 'English Medium') { if (!s.englishFileId) s.englishFileId = fileId; }
    else if (!s.hindiFileId) s.hindiFileId = fileId;
  }
  return { subjects, dataRows, skipped };
}

function shapeFromDoc(d, code) {
  return {
    docId: d.id || code,
    subjectName: d.subjectName || '',
    courseName: d.courseName || '',
    courses: Array.isArray(d.courses) ? d.courses : [],
    price: Number(d.price || PRICE),
    mediums: Array.isArray(d.mediums) ? d.mediums : [],
    sessions: Array.isArray(d.sessions) ? d.sessions : ['June', 'December'],
    typedPDF: d.typedPDF !== false,
    ytLink: d.ytLink || ''
  };
}

async function main() {
  const mode = process.argv[2] || 'report';
  if (!['report', 'snapshot', 'insert'].includes(mode)) throw new Error(`unknown mode ${mode}`);
  const db = init();
  const sheet = await readSheet();
  const snap = await db.collection('pdf_store').get();
  const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const fsByCode = new Map();
  for (const d of docs) {
    const code = normaliseCode(d.subjectCode || d.id);
    if (code && !fsByCode.has(code)) fsByCode.set(code, d);
  }

  const summary = {
    mode,
    sheetSubjects: sheet.subjects.size,
    sheetRows: sheet.dataRows,
    sheetSkipped: sheet.skipped,
    firestoreDocuments: docs.length,
    firestoreDistinctCodes: fsByCode.size,
    firestoreCodeSample: docs.slice(0, 10).map((d) => ({ raw: String(d.subjectCode || d.id || ''), normalised: normaliseCode(d.subjectCode || d.id) })),
    sheetOnly: 0,
    firestoreOnly: 0,
    inBoth: 0,
    fieldDifferences: []
  };

  const map = {};
  for (const [code, d] of fsByCode) map[code] = shapeFromDoc(d, code);

  const sheetOnly = [];
  const fieldDifferences = [];
  for (const [code, s] of sheet.subjects) {
    const f = fsByCode.get(code);
    if (!f) { sheetOnly.push(code); continue; }
    summary.inBoth++;
    const diffs = [];
    if (Number(f.price || PRICE) !== PRICE) diffs.push(`price ${f.price} -> ${PRICE}`);
    const fm = (Array.isArray(f.mediums) ? f.mediums : []).slice().sort().join('|');
    const sm = s.mediums.slice().sort().join('|');
    if (fm && sm && fm !== sm) diffs.push(`mediums ${fm} vs ${sm}`);
    if (diffs.length) fieldDifferences.push({ code, diffs });
  }
  const firestoreOnly = [...fsByCode.keys()].filter((c) => !sheet.subjects.has(c));
  summary.sheetOnly = sheetOnly.length;
  summary.firestoreOnly = firestoreOnly.length;
  summary.fieldDifferences = fieldDifferences.slice(0, 40);
  summary.fieldDifferenceCount = fieldDifferences.length;
  summary.sheetOnlySample = sheetOnly.slice(0, 20);
  summary.firestoreOnlySample = firestoreOnly.slice(0, 20);

  if (mode === 'snapshot') {
    const out = { generatedAt: new Date().toISOString(), count: docs.length, docs };
    fs.writeFileSync('firestore-snapshot.json', JSON.stringify(out, null, 1));
    summary.snapshotWritten = 'firestore-snapshot.json';
  }

  if (mode === 'insert') {
    if (sheetOnly.length > MAX_INSERTS) {
      summary.refused = true;
      summary.reason = `would insert ${sheetOnly.length}, over the ${MAX_INSERTS} ceiling`;
      fs.writeFileSync('catalog-fix-report.json', JSON.stringify(summary, null, 2));
      console.log(JSON.stringify(summary, null, 2));
      process.exit(2);
    }
    const inserted = [];
    const failed = [];
    for (let i = 0; i < sheetOnly.length; i += 100) {
      const chunk = sheetOnly.slice(i, i + 100);
      const batch = db.batch();
      for (const code of chunk) {
        const s = sheet.subjects.get(code);
        const letters = code.replace(/[^A-Z]/g, '') || 'IGNOU';
        const mediums = s.mediums.length ? s.mediums : ['Hindi Medium'];
        const fileId = s.hindiFileId || s.englishFileId;
        batch.create(db.collection('pdf_store').doc(code), {
          subjectCode: code,
          subjectName: `${code} Solved Assignment`,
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
        inserted.push(...chunk);
      } catch (e) {
        failed.push({ codes: chunk, error: String((e && e.message) || e) });
      }
    }
    summary.documentsBefore = docs.length;
    summary.toInsert = sheetOnly.length;
    summary.inserted = inserted.length;
    summary.insertedSample = inserted.slice(0, 20);
    summary.failed = failed;
    // Re-read so the report shows what actually landed.
    const after = await db.collection('pdf_store').get();
    summary.documentsAfter = after.size;
  }

  if (mode !== 'insert') fs.writeFileSync('catalog-map.json', JSON.stringify(map, null, 0));
  fs.writeFileSync('catalog-fix-report.json', JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((e) => { console.error('FAILED:', e && e.message); process.exit(1); });
