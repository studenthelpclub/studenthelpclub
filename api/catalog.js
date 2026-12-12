// The catalog the storefront renders, served from one cached response.
//
// Firestore is the only source. The whole collection is read once per cache window per
// edge location, not once per visitor, so visitor traffic costs no reads at all. A new
// PDF appears within the cache window with no deploy.
//
// The Drive file id is never in the response: the buyer's browser must not be able to
// learn it. Checkout and download resolve it server side.
const admin = require('firebase-admin');

// How long the edge may serve a cached copy, and how long it may keep serving a stale
// copy while it refreshes in the background.
const EDGE_MAX_AGE = 3600;
const EDGE_STALE = 86400;
const PRICE = 25;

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

// One card per subject. A subject with both mediums is one card carrying both, which is
// the shape the storefront already renders.
async function readCatalog(db) {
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

  let products;
  try {
    products = await readCatalog(initFirebase());
  } catch (e) {
    // Never cache a failure: a quota error must not stick at the edge for an hour.
    noStore(res);
    return res.status(503).json({ error: 'catalog unavailable', detail: String((e && e.message) || e) });
  }

  products.sort((a, b) => a.subjectCode.localeCompare(b.subjectCode));
  const cacheValue = 'public, s-maxage=' + EDGE_MAX_AGE + ', stale-while-revalidate=' + EDGE_STALE + ', max-age=0';
  res.setHeader('Cache-Control', cacheValue);
  res.setHeader('Vercel-CDN-Cache-Control', cacheValue);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.status(200).json({
    generatedAt: new Date().toISOString(),
    source: 'firestore',
    count: products.length,
    products
  });
};

// Exported for the local test harness only.
module.exports.readCatalog = readCatalog;
module.exports.normaliseCode = normaliseCode;
