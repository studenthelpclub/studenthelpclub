#!/usr/bin/env node
// Snapshot the Firestore catalog into catalog.json at build time.
// Runs from a GitHub Action on a schedule: it reads pdf_store once per run
// (one read per document) instead of every visitor paying that cost.
const KEY = process.env.FIREBASE_API_KEY || 'AIzaSyADB27lDGXm0g52dEErHUpPse-omSH1pA8';
const PROJECT = process.env.FIREBASE_PROJECT || 'ignou-web';
const COLLECTION = process.env.FIREBASE_COLLECTION || 'pdf_store';
const OUT = 'catalog.json';

function decode(v) {
  if (v == null) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decode);
  if ('mapValue' in v) {
    const o = {};
    for (const [k, val] of Object.entries(v.mapValue.fields || {})) o[k] = decode(val);
    return o;
  }
  return null;
}

async function main() {
  let pageToken = '';
  const products = [];
  do {
    const url = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/${COLLECTION}?key=${KEY}&pageSize=300` + (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '');
    const r = await fetch(url);
    if (!r.ok) {
      const body = await r.text();
      throw new Error(`Firestore read failed: ${r.status} ${body.slice(0, 200)}`);
    }
    const j = await r.json();
    for (const doc of j.documents || []) {
      const data = {};
      for (const [k, v] of Object.entries(doc.fields || {})) data[k] = decode(v);
      data.id = doc.name.split('/').pop();
      products.push(data);
    }
    pageToken = j.nextPageToken || '';
  } while (pageToken);

  if (!products.length) throw new Error('Refusing to write an empty catalog snapshot.');
  const out = { generatedAt: new Date().toISOString(), count: products.length, products };
  const fs = await import('node:fs');
  fs.writeFileSync(OUT, JSON.stringify(out));
  console.log(`catalog.json written: ${products.length} products`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
