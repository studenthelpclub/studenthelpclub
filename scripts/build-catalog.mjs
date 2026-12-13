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

  const fs = await import('node:fs');

  // A failed or short read must never be published. The site serves this file to every
  // visitor, so an empty or truncated snapshot would blank the store for everyone, which is
  // exactly the failure the quota is trying to cause. Two guards, then an atomic swap:
  //  1. nothing is written unless the read produced documents;
  //  2. nothing is written if it came back with fewer than 90% of the last good count,
  //     which is what a read that dies mid-pagination looks like.
  if (!products.length) throw new Error('Refusing to publish an empty catalog snapshot.');
  let previous = 0;
  try {
    const prev = JSON.parse(fs.readFileSync(OUT, 'utf8'));
    previous = Number(prev.count) || (Array.isArray(prev.products) ? prev.products.length : 0);
  } catch (e) { /* first run, or the old file is unreadable: no floor to compare against */ }
  const floor = Math.max(200, Math.ceil(previous * 0.9));
  if (products.length < floor) {
    throw new Error(`Refusing to publish a short catalog snapshot: ${products.length} products, floor is ${floor} (last good ${previous}).`);
  }

  const out = { generatedAt: new Date().toISOString(), count: products.length, products };
  const tmp = OUT + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(out));
  fs.renameSync(tmp, OUT);
  console.log(`catalog.json written: ${products.length} products (last good ${previous}, floor ${floor})`);
}

main().catch((e) => { console.error('catalog snapshot not published: ' + e.message); process.exit(1); });
