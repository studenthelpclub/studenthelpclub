const admin = require('firebase-admin');
const Razorpay = require('razorpay');
const crypto = require('crypto');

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
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount)
    });
  }
  return admin.firestore();
}

// True once this serverless instance has completed a Firestore read, so the checkout
// deadline can be tight on a warm instance and generous on a cold one.
let READS_WARM = false;

// The Firestore SDK retries RESOURCE_EXHAUSTED with backoff, which held buyers for 9 to 13
// seconds during a quota blip. Every checkout read phase runs against this instead: a cold
// instance gets room, a warm one fails in about a second, and the page shows its card at once.
const readDeadlineMs = () => (READS_WARM ? 2500 : 6000);

function deadlineAfter(ms) {
  return new Promise((_, reject) => {
    setTimeout(() => {
      const err = new Error('checkout deadline ' + ms + 'ms exceeded');
      err.deadline = true;
      reject(err);
    }, ms);
  });
}

// ====================================================
// THE GOOGLE SHEET IS THE CATALOG
// Vishal's call: the store sells what the Sheet lists, so the Sheet, not Firestore, has to
// say which Drive file a buyer gets. Otherwise the catalogue and the delivery can disagree
// and a buyer pays for a product we then hand them the wrong file for.
// The sheet is shared by link, so this needs no auth and no service account. It is fetched
// as CSV and cached per serverless instance for a few minutes, the same idea as the edge
// cache /api/catalog uses.
// ====================================================
const SHEET_CSV_URL = 'https://docs.google.com/spreadsheets/d/1vKEf37-F10t_gL7qKzzG9GgiVHfHRT4--uYBp0IwLhM/export?format=csv&gid=0';
const SHEET_TTL_MS = 5 * 60 * 1000;
let SHEET_CACHE = { at: 0, value: null };

function parseSheetCsv(text) {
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

// The header order is not ours to control, so columns are found by name and fall back to the
// order we have always seen. A renamed or blank column must not stop a sale.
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

function normaliseSheetCode(raw) {
  const m = String(raw || '').trim().match(/^([A-Za-z]{2,6})[\s_-]*(\d{1,3})/);
  return m ? (m[1] + '-' + m[2]).toUpperCase() : '';
}

function sheetMediumLabel(raw) {
  const t = String(raw || '').trim().toLowerCase();
  if (t.startsWith('eng')) return 'English Medium';
  if (t.startsWith('hin')) return 'Hindi Medium';
  return '';
}

function sheetFileIdFromLink(link) {
  const m = String(link || '').match(/[?&]id=([A-Za-z0-9_-]{20,})/) || String(link || '').match(/\/d\/([A-Za-z0-9_-]{20,})/);
  return m ? m[1] : '';
}

// BAPC-103 and BPAC-103 are the same paper: IGNOU prints BPAC on the booklet and its newer
// session rows spell it BAPC. Registering both spellings here means a buyer holding either
// code still gets the right file, whichever spelling the Sheet or the order carries.
function codeAlias(code) {
  const m = String(code || '').toUpperCase().match(/^B(APC|PAC)-(\d{1,3})$/);
  return m ? 'B' + (m[1] === 'APC' ? 'PAC' : 'APC') + '-' + m[2] : '';
}

// code + medium -> Drive id. A row with no usable file is left out on purpose: the product is
// not sold either, so there is nothing to deliver and nothing to promise.
function buildSheetFileMap(csvText) {
  const rows = parseSheetCsv(csvText);
  const cols = sheetColumns(rows);
  const files = new Map();
  const codes = new Set();
  const first = rows[0] || [];
  const startsWithHeader = !normaliseSheetCode(first[cols.code]);
  for (let i = startsWithHeader ? 1 : 0; i < rows.length; i++) {
    const r = rows[i] || [];
    const code = normaliseSheetCode(r[cols.code]);
    const medium = sheetMediumLabel(r[cols.medium]);
    const fileId = String(r[cols.fileId] || '').trim() || sheetFileIdFromLink(r[cols.link]);
    if (!code) continue;
    codes.add(code);
    if (!medium || !fileId) continue;
    if (!files.has(code + '|' + medium)) files.set(code + '|' + medium, fileId);
  }
  // Register the twin spelling for every row, so BAPC-103 and BPAC-103 both resolve.
  for (const key of Array.from(files.keys())) {
    const cut = key.lastIndexOf('|');
    const alt = codeAlias(key.slice(0, cut));
    if (alt) {
      const altKey = alt + key.slice(cut);
      if (!files.has(altKey)) files.set(altKey, files.get(key));
    }
  }
  for (const c of Array.from(codes)) {
    const alt = codeAlias(c);
    if (alt) codes.add(alt);
  }
  return { files, codes };
}

// null means "we could not read the sheet", which is not the same as "the sheet has no such
// row". The caller treats them differently: unknown falls back to the stored id so an outage
// on Google's side does not stop every download, while a definite miss is reported honestly.
async function loadSheetFileMap() {
  if (SHEET_CACHE.value && Date.now() - SHEET_CACHE.at < SHEET_TTL_MS) return SHEET_CACHE.value;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(SHEET_CSV_URL, { signal: ctl.signal, redirect: 'follow' });
    clearTimeout(timer);
    if (!r.ok) throw new Error('sheet export returned ' + r.status);
    const csv = await r.text();
    if (!csv || csv.length < 100) throw new Error('the sheet came back empty');
    const value = buildSheetFileMap(csv);
    SHEET_CACHE = { at: Date.now(), value };
    return value;
  } catch (e) {
    clearTimeout(timer);
    console.warn('sheet file map unavailable: ' + String((e && e.message) || e));
    return null;
  }
}

// A dead link is worse than a plain message, so the file is checked before it is handed over.
// Only a definite 404 counts as missing; a timeout or a Google hiccup returns null and the
// link is still handed over, because blocking a paid download on our own flaky check is worse.
async function driveFileAlive(fileId) {
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 5000);
    const r = await fetch('https://drive.google.com/file/d/' + encodeURIComponent(fileId) + '/view', { method: 'GET', redirect: 'follow', signal: ctl.signal });
    clearTimeout(timer);
    if (r.status === 404) return false;
    return r.ok ? true : null;
  } catch (e) {
    return null;
  }
}

// A guest who has paid must be able to take the PDF without an account, and without any
// public Firestore read. The browser presents Razorpay's own payment id and order id, this
// server asks Razorpay whether that payment was really captured for that order, and only then
// mints a short-lived token. The download calls carry that token, so the file never hangs off
// a URL anyone could guess.
const GUEST_TOKEN_TTL_MS = 60 * 60 * 1000;
function guestTokenSecret() {
  return process.env.GUEST_TOKEN_SECRET || process.env.RAZORPAY_KEY_SECRET || '';
}
function signGuestToken(payload) {
  const secret = guestTokenSecret();
  if (!secret) return null;
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return body + '.' + sig;
}
function readGuestToken(token) {
  const secret = guestTokenSecret();
  if (!secret || typeof token !== 'string' || token.indexOf('.') < 0) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const expected = crypto.createHmac('sha256', secret).update(parts[0]).digest('base64url');
  const a = Buffer.from(parts[1], 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  let payload = null;
  try { payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')); } catch (e) { return null; }
  if (!payload || !payload.exp || !payload.p || !payload.o) return null;
  if (Date.now() > Number(payload.exp)) return null;
  return payload;
}
async function razorpayPaymentById(paymentId) {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret || !paymentId) return null;
  try {
    const auth = Buffer.from(keyId + ':' + keySecret, 'utf8').toString('base64');
    const r = await fetch('https://api.razorpay.com/v1/payments/' + encodeURIComponent(paymentId), {
      headers: { Authorization: 'Basic ' + auth }
    });
    if (!r.ok) {
      console.warn('razorpay payment lookup failed for ' + paymentId + ': ' + r.status);
      return null;
    }
    return await r.json();
  } catch (e) {
    console.warn('razorpay payment lookup threw for ' + paymentId + ': ' + String((e && e.message) || e));
    return null;
  }
}
// What a bag costs, in one place, so the two checkout calls cannot drift.
// A guide carries a flat Rs 10 off each when a promo code is applied, and assignments keep
// exactly the flat discount the code has always applied, charged against the assignment part of
// the bag only. A bag with no guides therefore prices exactly as it did before guides existed.
const GUIDE_PROMO_OFF = 10;
// Two limits on what a promo record is allowed to do, both taken from the codes the store actually
// issues, because the promo_codes collection can be written with the public browser key: a number
// in that record is not evidence that we issued the code.
// 1. The biggest discount we have ever published is SHC40: Rs 40 off, which is 20% of the Rs 200
//    bundle that code requires. A record claiming more is not ours.
// 2. Every live code's minimum order is Rs 5 per Rs 1 of discount (5/25, 10/50, 15/75, 20/100,
//    25/125, 30/150, 35/175, 40/200). That is what makes 20% the most any code takes off, and it
//    is the floor: with any code, a bag never pays less than 80% of its price.
// A record that breaks either limit is ignored outright, not clamped, so a forged record cannot
// sell anything cheaper than the best code we have published.
const MAX_PROMO_OFF = 40;
const MIN_ORDER_PER_RUPEE_OFF = 5;
// A record is only treated as one of our codes when both limits hold. NEWYEAR2027 carries a zero
// discount on purpose (it is the guide-only code: any active code takes Rs 10 off each guide), so
// zero is usable and only the discount it buys is zero.
function promoUsable(promoData) {
  if (!promoData) return false;
  const off = Number(promoData.discount) || 0;
  const minAmount = Number(promoData.minAmount) || 0;
  if (!Number.isFinite(off) || off < 0 || off > MAX_PROMO_OFF) return false;
  if (minAmount < off * MIN_ORDER_PER_RUPEE_OFF) return false;
  return true;
}
function promoDiscount(promoData) {
  if (!promoUsable(promoData)) return 0;
  return Number(promoData.discount) || 0;
}
// NEWYEAR2027, the advertised New Year offer until 5 January 2027 (IST):
// 50% PDF free (8 pe 4 free, 6 pe 3 free, 4 pe 2 free). The flat-discount
// limits above cannot express it, and the record's freeRatio is browser-
// writable, so the offer is keyed to this one code name and this one end
// date, capped at 4 free PDFs (the advertised maximum). The cheapest
// assignment PDFs are the free ones, matching the page's own maths.
// Returns the assignment discount for a bag; never less than the flat
// discount the code already carried, never more than the assignment sum.
const NEWYEAR_FREE_UNTIL = Date.parse('2027-01-05T18:29:59Z'); // 5 Jan 23:59 IST
function promoAssignmentOff(promoCode, promoData, assignmentPrices) {
  const sum = assignmentPrices.reduce((a, b) => a + b, 0);
  let off = Math.min(sum, promoDiscount(promoData));
  if (String(promoCode || '').toUpperCase() === 'NEWYEAR2027' && Date.now() <= NEWYEAR_FREE_UNTIL) {
    const sorted = assignmentPrices.slice().sort((a, b) => a - b);
    const freeCount = Math.min(4, Math.floor(sorted.length / 2));
    const freeValue = sorted.slice(0, freeCount).reduce((a, b) => a + b, 0);
    off = Math.max(off, Math.min(sum, freeValue));
  }
  return off;
}

// What a payment is allowed to buy. The answer comes from the record create-cart-order wrote
// before Razorpay was called, never from the bag the browser sends back: the browser can pay for
// one PDF and then claim eight, and the signature only proves the payment is real, not what it
// bought. Returns null when the claim matches, or the refusal to send.
function bagClaimRefusal(bound, claimedIds, paidAmountPaise) {
  const boundItems = Array.isArray(bound && bound.items) ? bound.items.filter((i) => i && i.id) : [];
  if (!boundItems.length) {
    return { error: 'This payment has no bag recorded against it. Send us the payment id on WhatsApp and we will deliver it.' };
  }
  const boundIds = boundItems.map((i) => String(i.id)).sort();
  const claimed = (claimedIds || []).map((x) => String(x || '')).filter(Boolean).sort();
  if (boundIds.length !== claimed.length || boundIds.join('|') !== claimed.join('|')) {
    return { error: 'This payment was made for a different bag, so nothing was delivered. Send us the payment id on WhatsApp and we will sort it out.' };
  }
  if (paidAmountPaise !== null && paidAmountPaise !== undefined && Number(paidAmountPaise) !== Number(bound.amount)) {
    return { error: 'The amount paid does not match the order, so nothing was delivered. Send us the payment id on WhatsApp and we will sort it out.' };
  }
  return null;
}

// Every admin write path goes through the same key. Fail closed when the key is not set: an
// unguarded endpoint is worse than a dead one, and the 503 names the missing variable.
function adminAllowed(req, res, what) {
  const adminKey = process.env.ADMIN_KEY;
  if (!adminKey) {
    res.status(503).json({ error: 'ADMIN_KEY is not set, refusing ' + what });
    return false;
  }
  const given = Buffer.from(String(req.headers['x-admin-key'] || ''), 'utf8');
  const wanted = Buffer.from(String(adminKey), 'utf8');
  if (given.length !== wanted.length || !crypto.timingSafeEqual(given, wanted)) {
    res.status(403).json({ error: 'Not allowed' });
    return false;
  }
  return true;
}
async function priceBag(itemIds, promoCode, db) {
  let assignmentSum = 0;
  const assignmentPrices = [];
  let guideSum = 0;
  let guideCount = 0;
  // The bag and the promo record are read together, in one round trip, instead of one item after
  // another. At the latency Firestore answers with at the moment, eight sequential item reads use
  // up the whole 2.5s warm checkout deadline, and the ninth read a promo adds pushes an eight-PDF
  // bag with a code over it: the bundle the shop advertises could not be paid for at all. Nothing
  // about the price changes here, only how long the reads take.
  const promoRef = promoCode ? db.collection('promo_codes').doc(String(promoCode).toUpperCase()) : null;
  const [bagDocs, promoDoc] = await Promise.all([
    Promise.all(itemIds.map((id) => db.collection('pdf_store').doc(String(id)).get())),
    promoRef ? promoRef.get() : Promise.resolve(null)
  ]);
  for (let i = 0; i < itemIds.length; i++) {
    const pdfDoc = bagDocs[i];
    if (!pdfDoc || !pdfDoc.exists) continue;
    const price = Number(pdfDoc.data().price || 25);
    if (isGuideCode(itemIds[i])) { guideCount++; guideSum += price; }
    else { assignmentSum += price; assignmentPrices.push(price); }
  }
  const gross = assignmentSum + guideSum;
  let assignmentOff = 0;
  let guideOff = 0;
  if (promoCode && promoDoc) {
    const pDoc = promoDoc;
    if (pDoc.exists && pDoc.data().active && gross >= (pDoc.data().minAmount || 0)) {
      if (promoUsable(pDoc.data())) {
        assignmentOff = promoAssignmentOff(promoCode, pDoc.data(), assignmentPrices);
        guideOff = Math.min(guideSum, guideCount * GUIDE_PROMO_OFF);
      }
    }
  }
  return {
    gross,
    total: Math.max(0, gross - assignmentOff - guideOff),
    assignmentSum,
    assignmentOff,
    guideSum,
    guideOff,
    guideCount
  };
}

// A question bank guide is sold under its own code: the subject code plus -QB, so it can never
// collide with the assignment code in pdf_store or in the Sheet. Guides are not in the Sheet at
// all. Their own record in pdf_store is what says a guide exists and which file it is, so a guide
// code skips the Sheet and reads that record instead.
function isGuideCode(code) {
  return /-QB$/i.test(String(code || '').trim());
}

// Which file a code and medium resolve to, from the Sheet first and the store record second.
// Both of these helpers are module level, so the Firestore handle is passed in: it only exists
// inside the request handler.
async function resolvePdfFileId(code, wantedMedium, db) {
  const sheetMap = isGuideCode(code) ? null : await loadSheetFileMap();
  if (sheetMap) {
    const fileId = sheetMap.files.get(String(code).toUpperCase() + '|' + wantedMedium) || '';
    return { fileId, source: 'sheet' };
  }
  const storeDoc = await db.collection('pdf_store').doc(code).get();
  if (!storeDoc.exists) return { fileId: '', source: 'none' };
  const d = storeDoc.data();
  const fileId = wantedMedium === 'English Medium'
    ? (d.englishFileId || d.fileId || d.driveId)
    : (d.hindiFileId || d.fileId || d.driveId);
  return { fileId: fileId || '', source: 'pdf_store_fallback' };
}

// A code the Sheet does not list is not for sale, and that has to be true at the till as well
// as in the catalogue. A stale bag, an old link or a page left over from before the switch
// must not be able to take money for a subject we cannot deliver.
// Checks the exact thing being sold, not just the code. A subject can be in the Sheet for one
// medium and not the other: BEDSV-101 has an English row and no Hindi one, so a Hindi bag has
// nothing behind it and must be refused before any money moves, not discovered at download.
async function sheetRefusal(itemIds, items, db) {
  const list = Array.isArray(items) && items.length
    ? items.map((c) => ({ code: String((c && c.id) || '').trim().toUpperCase(), medium: String((c && c.medium) || '') }))
    : (Array.isArray(itemIds) ? itemIds.map((id) => ({ code: String(id || '').trim().toUpperCase(), medium: '' })) : []);
  const wanted = list.filter((x) => x.code);
  if (!wanted.length) return null;

  // A guide is not in the assignment Sheet, so the Sheet can neither vouch for it nor refuse it.
  // Its own record in pdf_store does that job instead: a guide with no record, or with a record
  // that carries no file, is refused here, before any money moves. That is the same rule the
  // Sheet enforces for an assignment, applied to the place a guide is actually stored.
  const guideWanted = wanted.filter((w) => isGuideCode(w.code));
  const sheetWanted = wanted.filter((w) => !isGuideCode(w.code));
  const missingCodes = [];
  const missingMediums = [];
  for (const w of guideWanted) {
    let d = null;
    try {
      const guideDoc = await db.collection('pdf_store').doc(w.code).get();
      d = guideDoc.exists ? guideDoc.data() : null;
    } catch (e) {
      // A read that fails here must refuse the guide, never pass it, but it must also be visible
      // in the logs: a silent catch once hid a scoping bug that refused every guide.
      console.warn('guide store read failed for ' + w.code + ': ' + String((e && e.message) || e));
      d = null;
    }
    const label = /eng/i.test(String(w.medium || '')) ? 'English Medium' : 'Hindi Medium';
    const fileId = d ? (label === 'English Medium'
      ? (d.englishFileId || d.fileId || d.driveId || '')
      : (d.hindiFileId || d.fileId || d.driveId || '')) : '';
    if (!fileId && !missingCodes.includes(w.code)) missingCodes.push(w.code);
  }

  const sheetMap = sheetWanted.length ? await loadSheetFileMap() : null;
  if (sheetWanted.length && !sheetMap) return null; // sheet unreachable: do not block a sale on our own outage

  for (const w of sheetWanted) {
    if (!sheetMap.codes.has(w.code)) { if (!missingCodes.includes(w.code)) missingCodes.push(w.code); continue; }
    if (!w.medium) continue;
    const label = /eng/i.test(w.medium) ? 'English Medium' : 'Hindi Medium';
    if (!sheetMap.files.has(w.code + '|' + label)) {
      const entry = w.code + ' (' + label + ')';
      if (!missingMediums.includes(entry)) missingMediums.push(entry);
    }
  }
  if (!missingCodes.length && !missingMediums.length) return null;

  const parts = [];
  if (missingCodes.length) parts.push('Yeh subject abhi catalogue me nahi hai: ' + missingCodes.join(', ') + '.');
  if (missingMediums.length) parts.push('Is medium ki PDF abhi nahi hai: ' + missingMediums.join(', ') + '.');
  return {
    code: 'NOT_IN_CATALOGUE',
    error: parts.join(' ') + ' Bag se hata kar dobara try karein.',
    missing: missingCodes.concat(missingMediums)
  };
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const { action } = req.query;

  try {
    const db = initFirebase();
    const razorpay = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID || 'missing_key',
      key_secret: process.env.RAZORPAY_KEY_SECRET || 'missing_secret'
    });

    // ====================================================
    // 0. SMART SHEET SYNC: 1 CARD PER SUBJECT + MERGE HINDI/ENGLISH + DELETE DUPLICATES
    // ====================================================
    if (action === 'sync-from-sheet' && req.method === 'POST') {
      const { items } = req.body;
      if (!Array.isArray(items) || !items.length) {
        return res.status(400).json({ error: 'No items received from Google Sheet' });
      }

      // A guide row and an assignment row are not the same thing and must not share a writer.
      // A -QB code is a guide: it is written from its own payload, with its own price and its own
      // file, and it never enters the assignment grouping below. Every other code is an
      // assignment and keeps exactly the behaviour it has today.
      const wantsGuide = (i) => isGuideCode(i && i.subjectCode) || (i && i.guide === true);
      const guideItems = items.filter(wantsGuide);
      const assignmentItems = items.filter((i) => !wantsGuide(i));
      const guidesWritten = [];
      const guidesRefused = [];
      if (guideItems.length) {
        // A guide row takes its price and its file straight from the payload, so an unauthenticated
        // caller could rewrite a guide's price or point it at another file. Guides are not in the
        // Sheet at all (no -QB row exists there), so requiring the key for this branch cannot touch
        // the assignment sync the Sheet drives: assignments below run exactly as before, and a
        // guide is refused rather than written when the key is missing or wrong.
        const guideKey = process.env.ADMIN_KEY;
        const givenKey = String(req.headers['x-admin-key'] || '');
        const guidesAllowed = !!guideKey && givenKey.length === guideKey.length &&
          crypto.timingSafeEqual(Buffer.from(givenKey, 'utf8'), Buffer.from(guideKey, 'utf8'));
        const guideBatch = db.batch();
        for (const item of guideItems) {
          const code = String((item && item.subjectCode) || '').trim().toUpperCase();
          if (!guidesAllowed) { guidesRefused.push({ code, why: 'guide writes need the admin key' }); continue; }
          const fileId = String((item && item.fileId) || '').trim();
          const price = Number(item && item.price);
          const title = String((item && (item.subjectName || item.title)) || '').trim();
          const subject = code.replace(/-QB$/i, '');
          const medium = /eng/i.test(String((item && item.medium) || 'Hindi')) ? 'English Medium' : 'Hindi Medium';
          // Fail closed. A guide with no file, or with no real price, is not written at all. It
          // must never fall back to a default 25: a guide that sells at the assignment price is a
          // wrong charge on a real card, and a guide with no file is a charge with nothing behind
          // it. Refusing the row keeps both out of the store instead of discovering them at the
          // till.
          // The flag alone is not enough: a guide is only a guide under its own -QB code. Writing
          // one under an assignment code would overwrite an assignment card with a guide.
          if (!isGuideCode(code)) { guidesRefused.push({ code, why: 'a guide needs a -QB code' }); continue; }
          if (!fileId) { guidesRefused.push({ code, why: 'fileId missing' }); continue; }
          if (!Number.isFinite(price) || price <= 0) { guidesRefused.push({ code, why: 'price missing or not a number' }); continue; }
          const guideDocId = code.replace(/[^A-Za-z0-9_-]/g, '');
          guideBatch.set(db.collection('pdf_store').doc(guideDocId), {
            subjectCode: code,
            subjectName: title || (subject + ' Question Bank Guide (' + medium + ')'),
            guide: true,
            isGuide: true,
            price: price,
            fileId: fileId,
            driveId: fileId,
            medium: medium,
            mediums: [medium],
            // A guide carries no session. It is not sold against an exam session and it does not
            // change year to year, so nothing is invented here.
            typedPDF: (item && item.typedPDF !== undefined) ? Boolean(item.typedPDF) : true,
            ytLink: String((item && item.ytLink) || '').trim(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
          }, { merge: true });
          guidesWritten.push({ code: guideDocId, price: price, medium: medium });
        }
        if (guidesWritten.length) await guideBatch.commit();
      }

      // An assignment row is written only when the live Sheet has that exact row: same code, same
      // medium, same file id. This endpoint has no key, so without the check anyone could invent a
      // code, point a real code at somebody else's file, or wipe the records of a code the Sheet no
      // longer has. His own script sends what the Sheet says, so it passes untouched; anything else
      // is refused here and nothing is written for it. If the Sheet cannot be read, the whole sync
      // is refused rather than writing unchecked rows: a Sheet outage must not become an open door.
      const sheetMap = assignmentItems.length ? await loadSheetFileMap() : null;
      if (assignmentItems.length && !sheetMap) {
        return res.status(503).json({
          error: 'The Sheet could not be read, so the sync was refused rather than writing rows nobody checked. Nothing was changed; run it again in a minute.'
        });
      }
      const assignmentsRefused = [];
      const assignmentsAccepted = [];
      for (const item of assignmentItems) {
        const rawCode = String((item && item.subjectCode) || '').trim();
        const code = normaliseSheetCode(rawCode) || rawCode.toUpperCase();
        const fileId = String((item && item.fileId) || '').trim();
        const label = /eng/i.test(String((item && item.medium) || 'Hindi')) ? 'English Medium' : 'Hindi Medium';
        if (!code || !fileId) {
          assignmentsRefused.push({ code: code || rawCode, why: 'code or file id missing' });
          continue;
        }
        const sheetFile = sheetMap.files.get(code + '|' + label) || '';
        if (!sheetFile) {
          assignmentsRefused.push({ code: code, medium: label, why: 'the Sheet has no ' + label + ' row for this code' });
          console.warn('sync-from-sheet: refused ' + code + ' / ' + label + ' - not in the Sheet');
          continue;
        }
        if (sheetFile !== fileId) {
          assignmentsRefused.push({ code: code, medium: label, why: 'file id does not match the Sheet' });
          console.warn('sync-from-sheet: refused ' + code + ' / ' + label + ' - file id ' + fileId + ' is not the Sheet id ' + sheetFile);
          continue;
        }
        assignmentsAccepted.push(item);
      }
      if (assignmentsRefused.length) {
        console.warn('sync-from-sheet: ' + assignmentsRefused.length + ' assignment row(s) refused: ' + JSON.stringify(assignmentsRefused.slice(0, 10)));
      }

      const grouped = {};
      for (const item of assignmentsAccepted) {
        const cleanCode = normaliseSheetCode(item.subjectCode) || String(item.subjectCode || '').trim().toUpperCase();
        const mediumShort = String(item.medium || 'Hindi').trim().toLowerCase();
        const fileId = String(item.fileId || '').trim();
        // A YouTube link is the only free text this branch writes and it is not in the Sheet, so it
        // is accepted only when it is a YouTube URL. Anything else keeps the link already stored.
        const ytRaw = String(item.ytLink || '').trim();
        const ytLink = /^https?:\/\/(www\.)?(youtube\.com|youtu\.be)\//i.test(ytRaw) ? ytRaw : '';

        if (!cleanCode || !fileId) continue;

        if (!grouped[cleanCode]) {
          grouped[cleanCode] = {
            subjectCode: cleanCode,
            mediums: [],
            hindiFileId: '',
            englishFileId: '',
            ytLink: '',
            hindiYtLink: '',
            englishYtLink: ''
          };
        }

        if (mediumShort.includes('eng')) {
          if (!grouped[cleanCode].mediums.includes('English Medium')) {
            grouped[cleanCode].mediums.push('English Medium');
          }
          grouped[cleanCode].englishFileId = fileId;
          if (ytLink) grouped[cleanCode].englishYtLink = ytLink;
        } else {
          if (!grouped[cleanCode].mediums.includes('Hindi Medium')) {
            grouped[cleanCode].mediums.push('Hindi Medium');
          }
          grouped[cleanCode].hindiFileId = fileId;
          if (ytLink) grouped[cleanCode].hindiYtLink = ytLink;
        }

        if (ytLink && !grouped[cleanCode].ytLink) {
          grouped[cleanCode].ytLink = ytLink;
        }
      }

      const snap = await db.collection('pdf_store').get();
      const existingByCode = {};
      snap.forEach(doc => {
        const d = doc.data();
        const code = String(d.subjectCode || '').trim().toUpperCase();
        if (!code) return;
        if (!existingByCode[code]) existingByCode[code] = [];
        existingByCode[code].push({ id: doc.id, ...d });
      });

      let batch = db.batch();
      let opCount = 0;
      let mergedSubjects = 0;
      let deletedDuplicates = 0;

      for (const code of Object.keys(grouped)) {
        const g = grouped[code];
        const existingList = existingByCode[code] || [];
        const letters = code.replace(/[^A-Z]/g, '') || 'IGNOU';

        let primaryDoc = existingList.find(d => !d.id.endsWith('_Hindi') && !d.id.endsWith('_English')) || existingList[0];
        const targetDocId = primaryDoc ? primaryDoc.id : code.replace(/[^A-Za-z0-9_-]/g, '');
        const docRef = db.collection('pdf_store').doc(targetDocId);

        const payload = {
          subjectCode: code,
          subjectName: (primaryDoc && primaryDoc.subjectName && !primaryDoc.subjectName.includes('Solved Assignment ('))
            ? primaryDoc.subjectName
            : `${code} Solved Assignment`,
          courseName: (primaryDoc && primaryDoc.courseName) ? primaryDoc.courseName : letters,
          courses: (primaryDoc && Array.isArray(primaryDoc.courses) && primaryDoc.courses.length) ? primaryDoc.courses : [letters],
          price: (primaryDoc && primaryDoc.price) ? Number(primaryDoc.price) : 25,
          mediums: g.mediums,
          medium: g.mediums[0] || 'Hindi Medium',
          sessions: ['June', 'December'],
          session: 'June',
          typedPDF: true,
          hindiFileId: g.hindiFileId || (primaryDoc && primaryDoc.hindiFileId) || '',
          englishFileId: g.englishFileId || (primaryDoc && primaryDoc.englishFileId) || '',
          fileId: g.hindiFileId || g.englishFileId || '',
          driveId: g.hindiFileId || g.englishFileId || '',
          ytLink: g.ytLink || (primaryDoc && primaryDoc.ytLink) || '',
          hindiYtLink: g.hindiYtLink || '',
          englishYtLink: g.englishYtLink || '',
          whatsapp: admin.firestore.FieldValue.delete()
        };

        batch.set(docRef, payload, { merge: true });
        opCount++;
        mergedSubjects++;

        for (const oldDoc of existingList) {
          if (oldDoc.id !== targetDocId) {
            batch.delete(db.collection('pdf_store').doc(oldDoc.id));
            opCount++;
            deletedDuplicates++;
          }
        }

        if (opCount >= 400) {
          await batch.commit();
          batch = db.batch();
          opCount = 0;
        }
      }

      if (opCount > 0) await batch.commit();

      const guideNote = (guidesWritten.length || guidesRefused.length)
        ? ` Guides: ${guidesWritten.length} written, ${guidesRefused.length} refused.`
        : '';
      const assignmentNote = assignmentsRefused.length
        ? ` Assignments: ${assignmentsAccepted.length} accepted, ${assignmentsRefused.length} refused (not in the Sheet, or the file id does not match).`
        : '';
      return res.status(200).json({
        success: true,
        mergedSubjects,
        deletedDuplicates,
        guidesWritten,
        guidesRefused,
        assignmentsAccepted: assignmentsAccepted.length,
        assignmentsRefused,
        message: `Synced ${mergedSubjects} unique subjects & removed ${deletedDuplicates} duplicate cards!` + guideNote + assignmentNote
      });
    }

    // 0.1 COMPLETE PROFILE (Saves Name, Mobile, Shop Owner status)
    if (action === 'complete-profile' && req.method === 'POST') {
      const { uid, email, name, mobile, isShopOwner, fingerprint, refCode } = req.body;
      const userRef = db.collection('users').doc(uid);
      const generatedRefCode = 'SHGC' + uid.substring(0, 5).toUpperCase();

      await userRef.set({
        email: email || '',
        name: name || '',
        mobile: mobile || '',
        isShopOwner: Boolean(isShopOwner),
        walletBalance: 0,
        myRefCode: generatedRefCode,
        referredBy: refCode || null,
        totalPdfsBought: 0,
        referralRewardClaimed: false,
        devices: [fingerprint || 'default'],
        createdAt: admin.firestore.FieldValue.serverTimestamp()
      }, { merge: true });

      return res.status(200).json({ success: true });
    }

    // 0.2 BULK SAVE PROMO CODES (For Admin Bulk Upload)
    if (action === 'bulk-save-promos' && req.method === 'POST') {
      // This used to be open: anyone could POST a code with any discount and the till honoured
      // it. It writes money, so it is now behind the same key as admin-repair-order.
      if (!adminAllowed(req, res, 'every promo write')) return;
      const { codes, discount, minAmount } = req.body;
      if (!Array.isArray(codes) || !codes.length) return res.status(400).json({ error: 'Invalid codes list' });
      // A code outside these limits would be written and then ignored at checkout, which reads as
      // a broken code. Refuse it here, where the reason is visible.
      const offWanted = Number(discount);
      if (!(offWanted >= 0) || offWanted > MAX_PROMO_OFF) {
        return res.status(400).json({ error: 'discount must be between 0 and ' + MAX_PROMO_OFF });
      }
      const minWanted = Number(minAmount);
      if (!(minWanted >= offWanted * MIN_ORDER_PER_RUPEE_OFF)) {
        return res.status(400).json({ error: 'minAmount must be at least ' + (offWanted * MIN_ORDER_PER_RUPEE_OFF) + ' for a discount of ' + offWanted });
      }

      let batch = db.batch();
      for (let c of codes) {
        const cleanCode = String(c).trim().toUpperCase();
        if (!cleanCode) continue;
        const ref = db.collection('promo_codes').doc(cleanCode);
        batch.set(ref, {
          code: cleanCode,
          discount: offWanted,
          minAmount: minWanted,
          active: true,
          createdAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
      }
      await batch.commit();
      return res.status(200).json({ success: true, message: `Successfully added ${codes.length} promo codes!` });
    }

    // 0.3 SEND PROMO CODE TO TELEGRAM
    if (action === 'send-telegram-promo' && req.method === 'POST') {
      const { code, discount, minAmount } = req.body;
      const botToken = process.env.TELEGRAM_BOT_TOKEN;
      const chatId = process.env.TELEGRAM_CHAT_ID;

      if (!botToken || !chatId) {
        return res.status(400).json({ error: 'Telegram Bot Token or Chat ID missing in Vercel environment variables!' });
      }

      const message = `🔥 *TODAY'S SPECIAL PROMO CODE!* 🔥\n\n` +
                      `🎁 Code: \`${code}\`\n` +
                      `💰 Discount: *₹${discount} OFF*\n` +
                      `🛒 Min Order: *₹${minAmount || 25}*\n\n` +
                      `👉 Visit portal & apply now: https://www.studenthelpclub.in\n` +
                      `⚡ *Student Help Club Instant Portal*`;

      const telegramUrl = `https://api.telegram.org/bot${botToken}/sendMessage`;
      const tgRes = await fetch(telegramUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: message,
          parse_mode: 'Markdown'
        })
      });

      const tgData = await tgRes.json();
      if (!tgData.ok) {
        return res.status(500).json({ error: 'Telegram API Error: ' + (tgData.description || 'Failed to send') });
      }

      return res.status(200).json({ success: true, message: 'Promo code successfully broadcasted to Telegram!' });
    }

    // 1. DEVICE FOOTPRINT CHECK & AUTO-CREATE USER ON LOGIN
    if (action === 'verify-device' && req.method === 'POST') {
      const { uid, fingerprint } = req.body;
      if (!uid || !fingerprint) return res.status(400).json({ error: 'Invalid data' });

      const userRef = db.collection('users').doc(uid);
      const userDoc = await userRef.get();

      if (!userDoc.exists) {
        return res.status(200).json({ isNewUser: true, hasProfile: false });
      }

      const userData = userDoc.data();
      if (!userData.name || !userData.mobile) {
        return res.status(200).json({ isNewUser: false, hasProfile: false });
      }

      let devices = userData.devices || [];
      if (!devices.includes(fingerprint)) {
        if (devices.length >= 2) {
          return res.status(403).json({ error: 'Account Sharing Blocked! Max 2 devices allowed.' });
        }
        devices.push(fingerprint);
        await userRef.update({ devices });
      }

      return res.status(200).json({
        status: 'OK',
        hasProfile: true,
        walletBalance: userData.walletBalance || 0,
        myRefCode: userData.myRefCode
      });
    }

    // FREE-SAMPLE LEAD: a student asks for a free sample of one course code.
    // Stored in our own Firestore (free_sample_leads) through the Admin SDK,
    // so no third-party form service and no cost. Consent is required and
    // recorded; the number is only for the sample and assignment updates the
    // student asked for. Same number+code+medium resubmits update one record
    // instead of piling up duplicates. No IP address is stored.
    if (action === 'free-sample-lead' && req.method === 'POST') {
      const body = req.body || {};
      if (body.website) return res.status(200).json({ success: true }); // honeypot: silently drop bots
      const name = String(body.name || '').trim().slice(0, 60);
      let whatsapp = String(body.whatsapp || '').replace(/\D/g, '');
      if (whatsapp.length === 12 && whatsapp.startsWith('91')) whatsapp = whatsapp.slice(2);
      if (whatsapp.length === 11 && whatsapp.startsWith('0')) whatsapp = whatsapp.slice(1);
      const courseCode = String(body.courseCode || '').trim().toUpperCase().slice(0, 12);
      const medium = body.medium === 'English' ? 'English' : (body.medium === 'Hindi' ? 'Hindi' : '');
      const sourcePage = String(body.sourcePage || '').slice(0, 120);
      if (name.length < 2) return res.status(400).json({ error: 'Apna naam likho.' });
      if (!/^[6-9]\d{9}$/.test(whatsapp)) return res.status(400).json({ error: 'Sahi 10 digit WhatsApp number dalo.' });
      if (!/^[A-Z]{2,6}-?\d{2,3}[A-Z]?$/.test(courseCode)) return res.status(400).json({ error: 'Course code sahi likho, jaise BEGC-107.' });
      if (!medium) return res.status(400).json({ error: 'Medium chuno: Hindi ya English.' });
      if (body.consent !== true) return res.status(400).json({ error: 'Consent wala box tick karo, tabhi hum WhatsApp par bhej sakte hain.' });
      const leadId = crypto.createHash('sha256').update(whatsapp + '|' + courseCode + '|' + medium).digest('hex');
      const leadRef = db.collection('free_sample_leads').doc(leadId);
      const existing = await leadRef.get();
      const nowIso = new Date().toISOString();
      if (existing.exists) {
        await leadRef.update({
          name, sourcePage, consent: true,
          lastRequestedAt: nowIso,
          requestCount: admin.firestore.FieldValue.increment(1)
        });
      } else {
        await leadRef.set({
          name, whatsapp, courseCode, medium, sourcePage,
          consent: true,
          consentText: 'Free sample aur assignment ki jaankari WhatsApp par bhejne ki anumati; STOP bolne par band.',
          status: 'new',
          requestCount: 1,
          createdAt: nowIso,
          lastRequestedAt: nowIso
        });
      }
      // Best-effort owner ping on the existing Telegram bot, without the
      // student's number; the lead itself lives in Firestore.
      try {
        const botToken = process.env.TELEGRAM_BOT_TOKEN;
        const chatId = process.env.TELEGRAM_CHAT_ID;
        if (botToken && chatId) {
          await fetch('https://api.telegram.org/bot' + botToken + '/sendMessage', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              text: 'Free sample lead: ' + courseCode + ' (' + medium + ' medium), naam ' + name + '. Number Firestore free_sample_leads me hai.'
            })
          });
        }
      } catch (e) { console.warn('lead telegram ping failed: ' + String((e && e.message) || e)); }
      return res.status(200).json({ success: true });
    }

    // Owner-only lead list (same admin key as every other admin write).
    if (action === 'list-free-sample-leads' && req.method === 'POST') {
      if (!adminAllowed(req, res, 'the lead list')) return;
      const snap = await db.collection('free_sample_leads').orderBy('lastRequestedAt', 'desc').limit(100).get();
      const leads = [];
      snap.forEach((d) => leads.push(d.data()));
      return res.status(200).json({ leads });
    }

    // 2. VALIDATE DAILY DYNAMIC PROMO CODE
    if (action === 'verify-promo' && req.method === 'POST') {
      const { code, cartTotal } = req.body;
      if (!code) return res.status(400).json({ error: 'Enter promo code' });

      const promoDoc = await db.collection('promo_codes').doc(code.toUpperCase()).get();
      if (!promoDoc.exists || !promoDoc.data().active) {
        return res.status(400).json({ error: 'Invalid ya Expired Promo Code!' });
      }
      const promo = promoDoc.data();
      if (cartTotal < (promo.minAmount || 0)) {
        return res.status(400).json({ error: `Ye code minimum ₹${promo.minAmount} ke order par lagta hai.` });
      }
      return res.status(200).json({ discount: Number(promo.discount), code: code.toUpperCase() });
    }

    // 3. CHECKOUT USING WALLET (Saves exact selected Medium & Session)
    if (action === 'wallet-checkout' && req.method === 'POST') {
      const { uid, itemIds, items, promoCode } = req.body;
      const cartList = Array.isArray(items) && items.length
        ? items
        : (Array.isArray(itemIds) ? itemIds.map(id => ({ id })) : []);

      if (!uid || !cartList.length) return res.status(400).json({ error: 'Cart is empty' });

      const userRef = db.collection('users').doc(uid);
      // Only the reads are on a deadline. Everything below the balance check writes money, and
      // a write phase must never be cut off halfway, so it runs unbounded as before.
      let readPhase;
      try {
        readPhase = await Promise.race([(async () => {
          const userDoc = await userRef.get();
          if (!userDoc.exists) return { missingUser: true };
          const u = userDoc.data();
          let sum = 0;
          // Split the bag the same way priceBag does, so a wallet order and a card order for the
          // same bag cost the same. The wallet used to take the flat discount off the whole bag,
          // which quietly gave a guide the assignment discount instead of Rs 10.
          let assignmentSum = 0;
          const assignmentPrices = [];
          let guideSum = 0;
          let guideCount = 0;
          const items = [];
          // Same single round trip as priceBag, and for the same deadline reason.
          const [bagDocs, promoDocWallet] = await Promise.all([
            Promise.all(cartList.map((c) => db.collection('pdf_store').doc(String((c && c.id) || '')).get())),
            promoCode ? db.collection('promo_codes').doc(String(promoCode).toUpperCase()).get() : Promise.resolve(null)
          ]);
          for (let bi = 0; bi < cartList.length; bi++) {
            const cItem = cartList[bi];
            const pdfDoc = bagDocs[bi];
            if (pdfDoc && pdfDoc.exists) {
              const d = pdfDoc.data();
              const itemPrice = Number(d.price || 25);
              sum += itemPrice;
              if (isGuideCode(cItem.id)) { guideCount++; guideSum += itemPrice; } else { assignmentSum += itemPrice; assignmentPrices.push(itemPrice); }
              items.push({
                docId: cItem.id,
                subjectCode: d.subjectCode || 'IGNOU',
                subjectName: d.subjectName || 'Assignment PDF',
                medium: cItem.medium || d.medium || 'Hindi Medium',
                session: cItem.session || 'June'
              });
            }
          }
          if (promoCode && promoDocWallet) {
            const pDoc = promoDocWallet;
            if (pDoc.exists && pDoc.data().active && sum >= (pDoc.data().minAmount || 0) && promoUsable(pDoc.data())) {
              // Same two limits and the same split as the Razorpay path. Without the limits a
              // forged record zeroed any wallet bag, which is a free PDF for whoever wrote it.
              const assignmentOff = promoAssignmentOff(promoCode, pDoc.data(), assignmentPrices);
              const guideOff = Math.min(guideSum, guideCount * GUIDE_PROMO_OFF);
              sum = Math.max(0, sum - assignmentOff - guideOff);
            }
          }
          READS_WARM = true;
          return { user: u, total: sum, purchasedItems: items };
        })(), deadlineAfter(readDeadlineMs())]);
      } catch (e) {
        if (e && e.deadline) {
          return res.status(503).json({ error: 'Checkout is taking too long right now. Your bag is saved, please try again in a moment or message us on WhatsApp.' });
        }
        throw e;
      }
      if (readPhase.missingUser) return res.status(404).json({ error: 'User not found' });
      const user = readPhase.user;
      let total = readPhase.total;
      const purchasedItems = readPhase.purchasedItems;

      if (Number(user.walletBalance || 0) < total) {
        return res.status(400).json({ error: 'Wallet mein balance kam hai! Pehle Add Money karein.' });
      }

      const newCount = (user.totalPdfsBought || 0) + purchasedItems.length;
      const expiresAt = new Date();
      expiresAt.setMonth(expiresAt.getMonth() + 6);

      await userRef.update({
        walletBalance: admin.firestore.FieldValue.increment(-total),
        totalPdfsBought: newCount
      });

      await db.collection('wallet_history').add({
        uid,
        type: 'DEBIT',
        amount: total,
        reason: `Purchased ${purchasedItems.length} PDF(s)`,
        timestamp: admin.firestore.FieldValue.serverTimestamp()
      });

      for (const item of purchasedItems) {
        await db.collection('orders').add({
          uid,
          docId: item.docId,
          subjectCode: item.subjectCode,
          subjectName: item.subjectName,
          medium: item.medium,
          session: item.session,
          expiresAt: expiresAt.toISOString(),
          timestamp: admin.firestore.FieldValue.serverTimestamp()
        });
      }

      if (user.referredBy && !user.referralRewardClaimed && newCount >= 8) {
        const refQuery = await db.collection('users').where('myRefCode', '==', user.referredBy).limit(1).get();
        if (!refQuery.empty) {
          const referrerDoc = refQuery.docs[0];
          await referrerDoc.ref.update({ walletBalance: admin.firestore.FieldValue.increment(10) });
          await db.collection('wallet_history').add({
            uid: referrerDoc.id,
            type: 'CREDIT',
            amount: 10,
            reason: `Referral Bonus: User completed 8 PDF purchases!`,
            timestamp: admin.firestore.FieldValue.serverTimestamp()
          });
          await userRef.update({ referralRewardClaimed: true });
        }
      }

      return res.status(200).json({ success: true });
    }

    // 4. SECURE GOOGLE DRIVE DOWNLOAD PROXY (Picks Hindi or English File ID based on Order)
    if (action === 'download-pdf' && req.method === 'POST') {
      const { uid, docId, medium } = req.body;
      const userDoc = await db.collection('users').doc(uid).get();
      if (!userDoc.exists) return res.status(403).json({ error: 'User not found' });

      const orderSnap = await db.collection('orders')
        .where('uid', '==', uid)
        .where('docId', '==', docId)
        .get();

      if (orderSnap.empty) return res.status(403).json({ error: 'Order not found!' });
      const order = orderSnap.docs[0].data();
      if (new Date(order.expiresAt) < new Date()) {
        return res.status(403).json({ error: '6 Months Download Validity Expired!' });
      }

      // Which file to hand over is decided by the Sheet, because the Sheet is what the
      // catalogue sells. The stored id is only used when the Sheet cannot be read at all.
      const code = String(docId).trim().toUpperCase();
      const wantedMedium = /eng/i.test(String(medium || order.medium || 'Hindi')) ? 'English Medium' : 'Hindi Medium';
      const sheetMap = isGuideCode(code) ? null : await loadSheetFileMap();
      let fileId = '';
      let resolvedFrom = 'sheet';

      if (sheetMap) {
        fileId = sheetMap.files.get(code + '|' + wantedMedium) || '';
        if (!fileId) {
          console.warn('download-pdf: no sheet row for ' + code + ' / ' + wantedMedium);
          return res.status(404).json({
            code: 'NOT_IN_SHEET',
            error: sheetMap.codes.has(code)
              ? 'Is subject ki ' + wantedMedium + ' PDF abhi catalogue me nahi hai. Aapka order safe hai: WhatsApp par message karein, hum file turant bhej denge.'
              : 'Yeh subject abhi catalogue me nahi hai. Aapka order safe hai: WhatsApp par message karein, hum check kar ke bata denge.'
          });
        }
      } else {
        const storeDoc = await db.collection('pdf_store').doc(docId).get();
        if (storeDoc.exists) {
          const d = storeDoc.data();
          fileId = wantedMedium === 'English Medium'
            ? (d.englishFileId || d.fileId || d.driveId)
            : (d.hindiFileId || d.fileId || d.driveId);
        }
        resolvedFrom = 'pdf_store_fallback';
      }

      if (!fileId) {
        return res.status(404).json({ code: 'FILE_NOT_FOUND', error: 'Is PDF ki file abhi available nahi hai. WhatsApp par message karein, hum turant bhej denge.' });
      }

      const alive = await driveFileAlive(fileId);
      if (alive === false) {
        console.error('download-pdf: Drive file missing for ' + code + ' / ' + wantedMedium + ' (' + fileId + ')');
        return res.status(404).json({
          code: 'FILE_MISSING',
          error: 'Is PDF ki file abhi upload ho rahi hai. Aapka order safe hai: WhatsApp par message karein, hum file turant bhej denge.'
        });
      }

      const directDownloadUrl = `https://drive.google.com/uc?export=download&id=${fileId}`;
      return res.status(200).json({ downloadUrl: directDownloadUrl, source: resolvedFrom });
    }

    // 5. DASHBOARD DATA
    if (action === 'dashboard-data' && req.method === 'POST') {
      const { uid, fingerprint } = req.body;
      if (!uid) return res.status(400).json({ error: 'UID missing' });

      const userRef = db.collection('users').doc(uid);
      let userDoc = await userRef.get();
      const generatedRefCode = 'SHGC' + uid.substring(0, 5).toUpperCase();

      if (!userDoc.exists) {
        await userRef.set({
          walletBalance: 0,
          myRefCode: generatedRefCode,
          referredBy: null,
          totalPdfsBought: 0,
          referralRewardClaimed: false,
          devices: [fingerprint || 'default'],
          createdAt: admin.firestore.FieldValue.serverTimestamp()
        });
        userDoc = await userRef.get();
      }

      const userData = userDoc.data();
      let myRefCode = userData.myRefCode || generatedRefCode;
      if (!userData.myRefCode) await userRef.update({ myRefCode });

      const ordersSnap = await db.collection('orders').where('uid', '==', uid).get();
      const orders = [];

      for (const doc of ordersSnap.docs) {
        const ord = doc.data();
        let ytLink = "";
        let subName = ord.subjectName || "";
        const pdfStoreDoc = await db.collection('pdf_store').doc(ord.docId).get();
        if (pdfStoreDoc.exists) {
          const d = pdfStoreDoc.data();
          ytLink = (String(ord.medium || '').toLowerCase().includes('eng') ? d.englishYtLink : d.hindiYtLink) || d.ytLink || "";
          subName = subName || d.subjectName || "Solved Assignment PDF";
        }
        orders.push({
          docId: ord.docId,
          subjectCode: ord.subjectCode || 'IGNOU',
          subjectName: subName,
          medium: ord.medium || 'Hindi Medium',
          session: ord.session || 'June',
          expiresAt: ord.expiresAt || new Date().toISOString(),
          ytLink: ytLink
        });
      }

      return res.status(200).json({
        walletBalance: userData.walletBalance || 0,
        myRefCode: myRefCode,
        orders: orders
      });
    }

    // 6. CREATE RAZORPAY CART ORDER
    if (action === 'create-cart-order' && req.method === 'POST') {
      const { itemIds, promoCode, items, uid } = req.body;
      const refused = await sheetRefusal(itemIds, items, db);
      if (refused) return res.status(400).json(refused);
      // The Firestore SDK retries RESOURCE_EXHAUSTED with backoff, so a quota blip used to hold
      // the buyer for 9 to 13 seconds before the page gave up. The reads now run against a hard
      // deadline: if they are not back in time the request fails at once and the page shows its
      // WhatsApp card. A healthy checkout never reaches the deadline, so its timing is unchanged.
      let total;
      try {
        total = await Promise.race([(async () => {
          const priced = await priceBag(itemIds, promoCode, db);
          READS_WARM = true;
          return priced.total;
        })(), deadlineAfter(readDeadlineMs())]);
      } catch (e) {
        if (e && e.deadline) {
          return res.status(503).json({ error: 'Checkout is taking too long right now. Your bag is saved, please try again in a moment or message us on WhatsApp.' });
        }
        throw e;
      }

      // Razorpay cannot charge zero, and a promo can take a small bag all the way to zero (a
      // Rs 25 code on one Rs 25 PDF). Sending that order anyway meant a 500 and the buyer seeing
      // "the store is temporarily busy" for something we understand completely. Say what
      // happened instead, in the same words the rest of the store uses, and leave the bag alone.
      // The promo is never dropped silently: the reply carries the price without it so the page
      // can show both numbers and let the buyer pay or remove the code.
      if (!(Number(total) * 100 >= 100)) {
        let withoutPromo = 0;
        try {
          withoutPromo = (await priceBag(itemIds, null, db)).total;
        } catch (e) {}
        return res.status(400).json({
          code: 'PROMO_ZERO_TOTAL',
          error: promoCode
            ? 'Code ' + String(promoCode).toUpperCase() + ' is bag par lagane se total Rs 0 ho jata hai, aur Rs 0 ka order online nahi ban sakta. Aapka bag waise hi rakha hai: code hata kar Rs ' + withoutPromo + ' pay kar sakte hain.'
            : 'Is bag ka total Rs 0 hai, isliye online payment nahi ho sakta. Bag waise hi rakha hai.',
          total: Number(total) * 100,
          total_without_promo: withoutPromo * 100
        });
      }

      // The Razorpay call keeps no short deadline of its own: it is a third party and can
      // legitimately take a couple of seconds. The page's own slow-checkout timer still covers it.
      const order = await razorpay.orders.create({
        amount: total * 100,
        currency: 'INR',
        receipt: `shgc_cart_${Date.now()}`
      });

      // Record what this Razorpay order is for. If the buyer's browser never comes back after
      // paying (closed tab, blocked storage, quota, a failed client write) the webhook can
      // still turn the payment into an order from this record. Best effort: a failure here
      // must never stop a sale, so it is caught and the checkout carries on.
      let intentRecorded = false;
      try {
        const cartItems = Array.isArray(items) && items.length
          ? items.map(c => ({
              id: String((c && c.id) || ''),
              medium: String((c && c.medium) || ''),
              session: String((c && c.session) || ''),
              mode: String((c && c.mode) || ''),
              price: Number((c && c.price) || 0)
            })).filter(c => c.id)
          : (Array.isArray(itemIds) ? itemIds.map(id => ({ id: String(id), medium: '', session: '', mode: '', price: 0 })) : []);
        // This record is what the payment will be judged against when it comes back, so it holds
        // the exact bag and the exact amount Razorpay was asked to charge.
        await db.collection('pending_orders').doc(order.id).set({
          razorpayOrderId: order.id,
          uid: uid || null,
          amount: order.amount,
          items: cartItems,
          itemIds: cartItems.map((c) => c.id),
          promoCode: promoCode ? String(promoCode).toUpperCase() : null,
          status: 'created',
          createdAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        intentRecorded = true;
      } catch (e) {
        console.warn('pending order not recorded: ' + (e && e.message));
      }

      return res.status(200).json({ order_id: order.id, amount: order.amount, key: process.env.RAZORPAY_KEY_ID, intent_recorded: intentRecorded });
    }

    // 6b. VERIFY CART AMOUNT (no Razorpay call)
    // The page pre-creates an order while the bag sits open, and calls this at pay time to make
    // sure the amount it is about to open is still the server's own total for this exact bag.
    // Same reads, same promo rule, same deadline as create-cart-order; it just does not create
    // anything, so it is cheap and it can never leave an order behind.
    if (action === 'verify-cart-amount' && req.method === 'POST') {
      const { itemIds, promoCode } = req.body;
      if (!Array.isArray(itemIds) || !itemIds.length) return res.status(400).json({ error: 'Cart is empty' });
      const refusedAmount = await sheetRefusal(itemIds, null, db);
      if (refusedAmount) return res.status(400).json(refusedAmount);
      let total;
      try {
        total = await Promise.race([(async () => {
          const priced = await priceBag(itemIds, promoCode, db);
          READS_WARM = true;
          return priced.total;
        })(), deadlineAfter(readDeadlineMs())]);
      } catch (e) {
        if (e && e.deadline) {
          return res.status(503).json({ error: 'Checkout is taking too long right now. Your bag is saved, please try again in a moment or message us on WhatsApp.' });
        }
        throw e;
      }
      return res.status(200).json({ amount: total * 100, total });
    }

    // 7. VERIFY RAZORPAY CART PAYMENT
    if (action === 'verify-cart-payment' && req.method === 'POST') {
      const { razorpay_order_id, razorpay_payment_id, razorpay_signature, uid, itemIds, items } = req.body;

      const body = razorpay_order_id + "|" + razorpay_payment_id;
      const expectedSignature = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(body).digest('hex');

      if (expectedSignature !== razorpay_signature) {
        return res.status(400).json({ error: 'Payment Signature Mismatch!' });
      }

      // One payment must produce one set of order rows. The Razorpay webhook and this call both
      // reach the same payment, so if the record is already marked paid the rows exist: say yes
      // and write nothing. The same read carries the bag the order was created for, which is what
      // the claim below is judged against.
      let priorStatus = null;
      let bound = null;
      try {
        const paidSnap = await db.collection('pending_orders').doc(razorpay_order_id).get();
        bound = paidSnap.exists ? paidSnap.data() : null;
        if (bound) priorStatus = String(bound.status || '');
        // 'paid' means the rows are already there: whichever path got here first wrote them.
        // 'paid_unclaimed' is different: the webhook kept a guest's captured payment but could
        // not turn it into an order because there was no account yet. That record must NOT
        // short-circuit, because this call is the claim that writes the rows.
        if (priorStatus === 'paid') {
          return res.status(200).json({ success: true, duplicate: true });
        }
      } catch (e) {
        console.warn('verify-cart-payment: could not read the pending record: ' + (e && e.message));
      }

      // The signature above proves the payment is real and belongs to this order. It says nothing
      // about what the order contained, so the bag is compared against the record and the amount
      // against Razorpay itself. A mismatch is refused, never adjusted: the buyer paid for one
      // thing and is asking for another, and only a human can settle that.
      const claimedIds = (Array.isArray(items) && items.length)
        ? items.map((c) => c && c.id)
        : (Array.isArray(itemIds) ? itemIds : []);
      const paidPayment = await razorpayPaymentById(razorpay_payment_id);
      if (paidPayment && paidPayment.order_id && String(paidPayment.order_id) !== String(razorpay_order_id)) {
        return res.status(409).json({ error: 'This payment belongs to a different order, so nothing was delivered. Send us the payment id on WhatsApp and we will sort it out.' });
      }
      const paidAmount = paidPayment && Number.isFinite(Number(paidPayment.amount)) ? Number(paidPayment.amount) : null;
      const claimRefusal = bagClaimRefusal(bound, claimedIds, paidAmount);
      if (claimRefusal) {
        console.error('verify-cart-payment: refused claim on order ' + razorpay_order_id + ' payment ' + razorpay_payment_id + ' claimed ' + claimedIds.join(',') + ' paid ' + String(paidAmount));
        return res.status(409).json(claimRefusal);
      }

      // Everything granted below comes from the bound bag, not from the request.
      const cartList = bound.items.filter((c) => c && c.id);

      if (!uid) return res.status(400).json({ error: 'Sign in to claim this payment.' });
      const userRef = db.collection('users').doc(uid);
      const userDoc = await userRef.get();
      if (!userDoc.exists) return res.status(400).json({ error: 'Account not found for this payment.' });
      const user = userDoc.data();

      const expiresAt = new Date();
      expiresAt.setMonth(expiresAt.getMonth() + 6);

      const newCount = (user.totalPdfsBought || 0) + cartList.length;
      await userRef.update({ totalPdfsBought: newCount });

      for (const cItem of cartList) {
        const pdfDoc = await db.collection('pdf_store').doc(cItem.id).get();
        if (pdfDoc.exists) {
          const d = pdfDoc.data();
          // Keyed on the payment and the code, so a second write for the same payment
          // overwrites this row instead of adding another one.
          await db.collection('orders').doc(String(razorpay_payment_id) + '_' + String(cItem.id)).set({
            uid,
            docId: cItem.id,
            subjectCode: d.subjectCode,
            subjectName: d.subjectName || 'Assignment PDF',
            medium: cItem.medium || d.medium || 'Hindi Medium',
            // A guide order carries no session; an assignment keeps the one it was bought for.
            session: isGuideCode(cItem.id) ? '' : (cItem.session || 'June'),
            expiresAt: expiresAt.toISOString(),
            timestamp: admin.firestore.FieldValue.serverTimestamp(),
            razorpayOrderId: razorpay_order_id,
            razorpayPaymentId: razorpay_payment_id,
            recordedBy: 'client'
          });
        }
      }

      // A guest's rows were written by the webhook with uid null. Signing in attaches those
      // same documents to the account: the ids are the payment and the code, so nothing is
      // added and nothing is written twice.
      if (priorStatus === 'paid_guest') {
        try {
          const guestRows = await db.collection('orders')
            .where('razorpayPaymentId', '==', razorpay_payment_id)
            .get();
          const batch = db.batch();
          let attached = 0;
          guestRows.docs.forEach((docSnap) => {
            if (docSnap.data().uid) return;
            batch.set(docSnap.ref, {
              uid,
              status: 'paid',
              attachedAt: admin.firestore.FieldValue.serverTimestamp()
            }, { merge: true });
            attached++;
          });
          if (attached) await batch.commit();
        } catch (e) {
          console.warn('verify-cart-payment: could not attach the guest rows: ' + (e && e.message));
        }
      }

      // Mark the pending record paid so the webhook cannot record this payment twice.
      try {
        await db.collection('pending_orders').doc(razorpay_order_id).set({
          status: 'paid',
          paidBy: 'client',
          claimedFrom: priorStatus || 'created',
          uid,
          razorpayPaymentId: razorpay_payment_id,
          paidAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
      } catch (e) {}

      return res.status(200).json({ success: true });
    }

    // 7b. RAZORPAY WEBHOOK
    // The buyer's browser is not a reliable witness. A closed tab, blocked storage, a quota blip
    // or a failed client write used to leave a captured payment with no order behind it. Razorpay
    // signs every webhook with the secret from its dashboard, so this endpoint can trust the
    // payment itself and turn the record create-cart-order already wrote into the order.
    // Fails closed: with no secret set, nothing is accepted.
    if (action === 'razorpay-webhook' && req.method === 'POST') {
      const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
      if (!secret) {
        console.error('razorpay-webhook: RAZORPAY_WEBHOOK_SECRET is not set, refusing every event');
        return res.status(503).json({ error: 'Webhook not configured' });
      }

      const signature = req.headers['x-razorpay-signature'];
      if (!signature) return res.status(400).json({ error: 'Missing signature' });

      const rawBody = typeof req.body === 'string'
        ? req.body
        : (Buffer.isBuffer(req.body) ? req.body.toString('utf8') : JSON.stringify(req.body || {}));
      const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
      const givenBuf = Buffer.from(String(signature), 'utf8');
      const expectedBuf = Buffer.from(expected, 'utf8');
      if (givenBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(givenBuf, expectedBuf)) {
        return res.status(400).json({ error: 'Invalid webhook signature' });
      }

      const event = req.body || {};
      const eventType = String(event.event || '');
      const eventId = String(req.headers['x-razorpay-event-id'] || event.id || '');

      // Razorpay retries a webhook it thinks failed, and the page's own verify-cart-payment may
      // have recorded the same payment already. Both must end here once, not twice.
      if (eventId) {
        const seenRef = db.collection('webhook_events').doc(eventId);
        const seen = await seenRef.get();
        if (seen.exists) return res.status(200).json({ ok: true, duplicate: true });
      }

      const payment = (event.payload && event.payload.payment && event.payload.payment.entity) || null;
      if (!payment || !payment.order_id) {
        if (eventId) await db.collection('webhook_events').doc(eventId).set({
          type: eventType, handled: 'no payment entity',
          receivedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        return res.status(200).json({ ok: true, ignored: 'no payment entity' });
      }

      const orderId = String(payment.order_id);
      const pendingRef = db.collection('pending_orders').doc(orderId);
      const pendingSnap = await pendingRef.get();
      const pending = pendingSnap.exists ? pendingSnap.data() : null;

      if (eventType === 'payment.failed') {
        await pendingRef.set({
          status: 'failed',
          failureReason: payment.error_description || payment.error_code || null,
          razorpayPaymentId: payment.id || null,
          failedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        if (eventId) await db.collection('webhook_events').doc(eventId).set({
          type: eventType, orderId, handled: 'marked failed',
          receivedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        return res.status(200).json({ ok: true });
      }

      if (eventType !== 'payment.captured') {
        if (eventId) await db.collection('webhook_events').doc(eventId).set({
          type: eventType, orderId, handled: 'ignored event type',
          receivedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        return res.status(200).json({ ok: true, ignored: eventType });
      }

      if (!pending) {
        // A payment whose intent was never recorded. Keep it findable rather than inventing an
        // order: the amount is real money and someone has to reconcile it by hand.
        await pendingRef.set({
          razorpayOrderId: orderId,
          status: 'paid_unknown_intent',
          razorpayPaymentId: payment.id || null,
          amount: payment.amount || null,
          email: payment.email || null,
          contact: payment.contact || null,
          createdAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        console.error('razorpay-webhook: payment ' + payment.id + ' for order ' + orderId + ' has no recorded intent');
        if (eventId) await db.collection('webhook_events').doc(eventId).set({
          type: eventType, orderId, handled: 'no intent',
          receivedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        return res.status(200).json({ ok: true, unmatched: true });
      }

      if (pending.status === 'paid' || pending.status === 'paid_guest') {
        if (eventId) await db.collection('webhook_events').doc(eventId).set({
          type: eventType, orderId, handled: 'already recorded',
          receivedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        return res.status(200).json({ ok: true, duplicate: true });
      }

      if (Number(pending.amount) !== Number(payment.amount)) {
        await pendingRef.set({
          status: 'amount_mismatch',
          razorpayPaymentId: payment.id || null,
          paidAmount: payment.amount || null,
          checkedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        console.error('razorpay-webhook: amount mismatch on ' + orderId + ' expected ' + pending.amount + ' paid ' + payment.amount);
        return res.status(200).json({ ok: true, mismatch: true });
      }

      const intentItems = Array.isArray(pending.items) ? pending.items : [];
      const uid = pending.uid || null;

      // A captured payment with nothing recorded to deliver cannot become an order. Say so
      // instead of marking it paid: 'paid' tells every later claim the rows exist.
      if (!intentItems.length) {
        await pendingRef.set({
          status: 'paid_no_items',
          razorpayPaymentId: payment.id || null,
          paidAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        console.error('razorpay-webhook: payment ' + payment.id + ' for order ' + orderId + ' has no items recorded');
        if (eventId) await db.collection('webhook_events').doc(eventId).set({
          type: eventType, orderId, handled: 'paid, no items',
          receivedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        return res.status(200).json({ ok: true, noItems: true });
      }

      // A guest paid before signing in. The order is written anyway, with uid null and status
      // 'guest': the money is real, so the record must exist whether or not there is an account
      // yet. The page hands the PDF over straight away from the payment, and signing in later
      // attaches these same rows to the account instead of writing new ones.
      const userRef = uid ? db.collection('users').doc(uid) : null;
      const userDoc = userRef ? await userRef.get() : null;
      const user = userDoc && userDoc.exists ? userDoc.data() : null;

      const expiresAt = new Date();
      expiresAt.setMonth(expiresAt.getMonth() + 6);

      for (const cItem of intentItems) {
        const pdfDoc = await db.collection('pdf_store').doc(String(cItem.id)).get();
        if (!pdfDoc.exists) continue;
        const d = pdfDoc.data();
        await db.collection('orders').doc(String(payment.id || orderId) + '_' + String(cItem.id)).set({
          uid: uid || null,
          status: uid ? 'paid' : 'guest',
          docId: String(cItem.id),
          subjectCode: d.subjectCode,
          subjectName: d.subjectName || 'Assignment PDF',
          medium: cItem.medium || d.medium || 'Hindi Medium',
          session: cItem.session || 'June',
          expiresAt: expiresAt.toISOString(),
          timestamp: admin.firestore.FieldValue.serverTimestamp(),
          razorpayOrderId: orderId,
          razorpayPaymentId: payment.id || null,
          recordedBy: 'webhook'
        });
      }

      if (user) {
        await userRef.update({
          totalPdfsBought: (user.totalPdfsBought || 0) + intentItems.length
        });
      }

      await pendingRef.set({
        status: uid ? 'paid' : 'paid_guest',
        paidBy: 'webhook',
        razorpayPaymentId: payment.id || null,
        email: payment.email || null,
        contact: payment.contact || null,
        paidAt: admin.firestore.FieldValue.serverTimestamp()
      }, { merge: true });

      if (eventId) await db.collection('webhook_events').doc(eventId).set({
        type: eventType, orderId, handled: uid ? 'order recorded' : 'order recorded, guest',
        items: intentItems.length,
        receivedAt: admin.firestore.FieldValue.serverTimestamp()
      }, { merge: true });

      return res.status(200).json({ ok: true, recorded: intentItems.length, guest: !uid });
    }

    // 7c. GUEST DOWNLOAD TOKEN
    // A captured payment, no account needed. Razorpay is asked directly whether this payment
    // was captured for this order; only then is a one-hour token minted. Nothing is written.
    if (action === 'guest-download-token' && req.method === 'POST') {
      const paymentId = String(req.body.razorpay_payment_id || req.body.razorpayPaymentId || '').trim();
      const orderId = String(req.body.razorpay_order_id || req.body.razorpayOrderId || '').trim();
      if (!paymentId || !orderId) return res.status(400).json({ error: 'Payment id and order id are required.' });

      const payment = await razorpayPaymentById(paymentId);
      if (!payment) return res.status(400).json({ error: 'We could not confirm this payment with Razorpay.' });
      if (String(payment.order_id || '') !== orderId) {
        return res.status(400).json({ error: 'That payment does not belong to that order.' });
      }
      if (String(payment.status || '') !== 'captured') {
        return res.status(409).json({ error: 'This payment is not captured yet.', status: String(payment.status || '') || null });
      }

      const pendingSnap = await db.collection('pending_orders').doc(orderId).get();
      const pending = pendingSnap.exists ? pendingSnap.data() : null;
      if (!pending) return res.status(404).json({ error: 'We have no record of this order.' });
      if (Number(pending.amount) && Number(payment.amount) !== Number(pending.amount)) {
        return res.status(409).json({ error: 'The amount paid does not match the order.' });
      }

      const items = (Array.isArray(pending.items) ? pending.items : []).filter((i) => i && i.id);
      if (!items.length) return res.status(404).json({ error: 'This order has no items recorded.' });

      const expiresAt = Date.now() + GUEST_TOKEN_TTL_MS;
      const token = signGuestToken({ p: paymentId, o: orderId, exp: expiresAt });
      if (!token) return res.status(503).json({ error: 'Guest downloads are not configured.' });

      return res.status(200).json({
        token,
        expiresAt: new Date(expiresAt).toISOString(),
        items: items.map((i) => ({ code: String(i.id), medium: i.medium || '', session: i.session || '' }))
      });
    }

    // 7d. GUEST DOWNLOAD
    // The token says which payment this is. The code must be one of the items recorded for
    // that payment, and the file still comes from the Sheet, so a guest gets exactly what the
    // catalogue sells for the code and medium they paid for.
    if (action === 'guest-download' && req.method === 'POST') {
      const payload = readGuestToken(String(req.body.token || ''));
      if (!payload) return res.status(403).json({ error: 'This download link has expired. Reload the page and try again.' });

      const code = String(req.body.code || '').trim().toUpperCase();
      if (!code) return res.status(400).json({ error: 'Code missing' });

      const pendingSnap = await db.collection('pending_orders').doc(String(payload.o)).get();
      const pending = pendingSnap.exists ? pendingSnap.data() : null;
      if (!pending) return res.status(404).json({ error: 'We have no record of this order.' });

      const items = Array.isArray(pending.items) ? pending.items : [];
      const item = items.find((i) => String(i.id || '').trim().toUpperCase() === code);
      if (!item) return res.status(403).json({ error: 'That code is not part of this payment.' });

      const wantedMedium = /eng/i.test(String(item.medium || '')) ? 'English Medium' : 'Hindi Medium';
      const resolved = await resolvePdfFileId(code, wantedMedium, db);
      if (!resolved.fileId) {
        console.warn('guest-download: no file for ' + code + ' / ' + wantedMedium);
        return res.status(404).json({
          code: 'NOT_IN_SHEET',
          error: 'Is subject ki ' + wantedMedium + ' PDF abhi catalogue me nahi hai. Aapka payment safe hai: WhatsApp par message karein, hum file turant bhej denge.'
        });
      }
      const alive = await driveFileAlive(resolved.fileId);
      if (alive === false) {
        return res.status(404).json({
          code: 'FILE_MISSING',
          error: 'Is PDF ki file abhi upload ho rahi hai. Aapka payment safe hai: WhatsApp par message karein, hum file turant bhej denge.'
        });
      }
      return res.status(200).json({
        downloadUrl: 'https://drive.google.com/uc?export=download&id=' + resolved.fileId,
        code,
        medium: wantedMedium,
        source: resolved.source
      });
    }

    // 7e. ADMIN REPAIR
    // A captured payment whose rows were never written (a guest before this change, or a lost
    // claim) can be repaired from what create-cart-order recorded. It never calls Razorpay and
    // never touches money. Guarded by ADMIN_KEY, and closed when that key is not set.
    if (action === 'admin-repair-order' && req.method === 'POST') {
      const adminKey = process.env.ADMIN_KEY;
      if (!adminKey) return res.status(503).json({ error: 'ADMIN_KEY is not set, refusing every repair' });
      const given = Buffer.from(String(req.headers['x-admin-key'] || ''), 'utf8');
      const wanted = Buffer.from(String(adminKey), 'utf8');
      if (given.length !== wanted.length || !crypto.timingSafeEqual(given, wanted)) {
        return res.status(403).json({ error: 'Not allowed' });
      }

      const paymentId = String(req.body.razorpayPaymentId || req.body.razorpay_payment_id || '').trim();
      const orderIdIn = String(req.body.razorpayOrderId || req.body.razorpay_order_id || '').trim();
      const uid = String(req.body.uid || '').trim();
      const apply = req.body.apply === true;
      if (!paymentId && !orderIdIn) return res.status(400).json({ error: 'Send razorpayPaymentId or razorpayOrderId' });

      let pendingRef = null;
      let pending = null;
      if (orderIdIn) {
        const snap = await db.collection('pending_orders').doc(orderIdIn).get();
        if (snap.exists) { pendingRef = snap.ref; pending = snap.data(); }
      }
      if (!pending && paymentId) {
        const q = await db.collection('pending_orders').where('razorpayPaymentId', '==', paymentId).limit(5).get();
        if (!q.empty) { pendingRef = q.docs[0].ref; pending = q.docs[0].data(); }
      }
      if (!pending) {
        return res.status(404).json({
          error: 'No pending record for that payment. The order id from Razorpay is needed when the webhook never stamped the record.',
          paymentId: paymentId || null,
          razorpayOrderId: orderIdIn || null
        });
      }

      const items = (Array.isArray(pending.items) ? pending.items : []).filter((i) => i && i.id);
      const summary = {
        paymentId: paymentId || pending.razorpayPaymentId || null,
        orderId: pendingRef.id,
        status: pending.status || null,
        amount: pending.amount || null,
        uidOnRecord: pending.uid || null,
        contact: pending.contact || null,
        email: pending.email || null,
        items: items.map((i) => ({ code: String(i.id), medium: i.medium || '', session: i.session || '', price: i.price || 0 }))
      };

      if (!items.length) return res.status(409).json({ ...summary, error: 'The intent has no items, so there is nothing to write.' });
      if (!uid) return res.status(400).json({ ...summary, error: 'Send the uid that should own these rows.' });
      const userDoc = await db.collection('users').doc(uid).get();
      if (!userDoc.exists) return res.status(400).json({ ...summary, error: 'No such user.' });
      if (!apply) return res.status(200).json({ ...summary, dryRun: true });

      const expiresAt = new Date();
      expiresAt.setMonth(expiresAt.getMonth() + 6);
      const written = [];
      for (const cItem of items) {
        const code = String(cItem.id || '').trim().toUpperCase();
        if (!code) continue;
        const pdfDoc = await db.collection('pdf_store').doc(String(cItem.id)).get();
        const d = pdfDoc.exists ? pdfDoc.data() : {};
        const orderDocId = String(summary.paymentId || pendingRef.id) + '_' + String(cItem.id);
        const medium = cItem.medium || d.medium || 'Hindi Medium';
        await db.collection('orders').doc(orderDocId).set({
          uid,
          status: 'paid',
          docId: String(cItem.id),
          subjectCode: d.subjectCode || code,
          subjectName: d.subjectName || 'Assignment PDF',
          medium,
          session: cItem.session || 'June',
          expiresAt: expiresAt.toISOString(),
          timestamp: admin.firestore.FieldValue.serverTimestamp(),
          razorpayOrderId: pendingRef.id,
          razorpayPaymentId: summary.paymentId || null,
          recordedBy: 'repair'
        });
        written.push({ orderId: orderDocId, code, medium });
      }

      await db.collection('admin_repairs').add({
        action: 'admin-repair-order',
        paymentId: summary.paymentId,
        orderId: pendingRef.id,
        uid,
        written,
        at: admin.firestore.FieldValue.serverTimestamp()
      });
      await pendingRef.set({
        status: 'paid',
        paidBy: 'repair',
        uid,
        razorpayPaymentId: summary.paymentId || null,
        repairedAt: admin.firestore.FieldValue.serverTimestamp()
      }, { merge: true });

      return res.status(200).json({ ...summary, applied: true, written });
    }

    // 8. CREATE WALLET RECHARGE ORDER
    if (action === 'create-wallet-order' && req.method === 'POST') {
      const { amount } = req.body;
      if (!amount || Number(amount) < 10) return res.status(400).json({ error: 'Minimum amount is ₹10' });

      const order = await razorpay.orders.create({
        amount: Number(amount) * 100,
        currency: 'INR',
        receipt: `wallet_${Date.now()}`
      });
      return res.status(200).json({ order_id: order.id, amount: order.amount, key: process.env.RAZORPAY_KEY_ID });
    }

    // 9. VERIFY WALLET RECHARGE
    if (action === 'verify-wallet-recharge' && req.method === 'POST') {
      const { razorpay_payment_id, uid, amount } = req.body;
      if (!uid || !amount) return res.status(400).json({ error: 'Invalid details' });

      const userRef = db.collection('users').doc(uid);
      await userRef.update({
        walletBalance: admin.firestore.FieldValue.increment(Number(amount))
      });

      await db.collection('wallet_history').add({
        uid,
        type: 'CREDIT',
        amount: Number(amount),
        reason: `Wallet Recharge via Razorpay (${razorpay_payment_id})`,
        timestamp: admin.firestore.FieldValue.serverTimestamp()
      });

      return res.status(200).json({ success: true });
    }

    return res.status(400).json({ error: 'Invalid Action' });
  } catch (err) {
    console.error('Backend Error:', err);
    // A Razorpay SDK rejection has no .message, so this used to return an empty body and the
    // page had nothing to show but its generic "store busy" card. Always hand back a string.
    let message = '';
    if (err) {
      if (typeof err === 'string') message = err;
      else if (err.message) message = err.message;
      else if (err.error && (err.error.description || err.error.reason || err.error.code)) {
        message = err.error.description || err.error.reason || err.error.code;
      } else if (err.description) message = err.description;
    }
    if (!message) {
      try { message = JSON.stringify(err); } catch (e) { message = ''; }
    }
    if (!message || message === '{}') message = 'Server error. Please try again, or message us on WhatsApp.';
    return res.status(500).json({ error: String(message).slice(0, 300) });
  }
};
