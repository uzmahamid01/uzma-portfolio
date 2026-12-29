// Saves a visitor's pencil drawing from the hero robot to Vercel Blob.
// The page sends raw stroke points; the SVG is built here from numbers only,
// so nothing a visitor sends ends up in the file as markup.
// One file per drawing session (drawings/<id>.svg), overwritten as it grows.
import { put } from '@vercel/blob';

const MAX_BYTES = 300_000;
const MAX_STROKES = 400;
const MAX_POINTS = 30_000;

export async function POST(request) {
  if (Number(request.headers.get('content-length') || 0) > MAX_BYTES) {
    return new Response('too large', { status: 413 });
  }
  let body;
  try {
    const text = await request.text();
    if (text.length > MAX_BYTES) return new Response('too large', { status: 413 });
    body = JSON.parse(text);
  } catch {
    return new Response('bad json', { status: 400 });
  }

  const { id, w, h, strokes } = body || {};
  if (typeof id !== 'string' || !/^[a-z0-9]{12,40}$/.test(id)) return bad('id');
  if (!num(w, 1, 5000) || !num(h, 1, 5000)) return bad('size');
  if (!Array.isArray(strokes) || !strokes.length || strokes.length > MAX_STROKES) return bad('strokes');

  let total = 0;
  const paths = [];
  for (const s of strokes) {
    if (!Array.isArray(s) || s.length < 2) return bad('stroke');
    total += s.length;
    if (total > MAX_POINTS) return bad('points');
    const pts = [];
    for (const p of s) {
      if (!Array.isArray(p) || !num(p[0], -1e4, 1e4) || !num(p[1], -1e4, 1e4)) return bad('point');
      pts.push(`${clamp(p[0], w)} ${clamp(p[1], h)}`);
    }
    paths.push(`<path d="M${pts.join(' L')}"/>`);
  }

  const W = Math.round(w), H = Math.round(h);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">` +
    `<rect width="100%" height="100%" fill="#fbfaf7"/>` +
    `<g fill="none" stroke="#2b2b2b" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">` +
    paths.join('') +
    `</g></svg>`;

  try {
    await put(`drawings/${id}.svg`, svg, {
      access: 'private',
      contentType: 'image/svg+xml',
      addRandomSuffix: false,
      allowOverwrite: true,
      // the store is connected with OIDC auth: Vercel supplies VERCEL_OIDC_TOKEN
      // at runtime, and the connection named the store's id UZMA_STORE_ID
      storeId: process.env.UZMA_STORE_ID || process.env.BLOB_STORE_ID,
    });
  } catch (err) {
    console.error('drawing save failed', err);
    return new Response('save failed', { status: 500 });
  }
  return new Response(null, { status: 204 });
}

const num = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const clamp = (v, max) => Math.round(Math.min(Math.max(v, 0), max) * 10) / 10;
const bad = (what) => new Response(`bad ${what}`, { status: 400 });
