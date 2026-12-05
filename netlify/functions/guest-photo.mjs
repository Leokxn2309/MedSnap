// Netlify Function v2: liefert ein einzelnes Gast-/Host-Foto als echte Bilddatei (lange cachebar)
// GET /.netlify/functions/guest-photo?i=<Index>&v=<Hash>  oder  ?h=hostNils|hostLeo&v=<Hash>
import { getStore } from "@netlify/blobs";

export default async (req) => {
  const siteID = process.env.NETLIFY_SITE_ID, token = process.env.NETLIFY_TOKEN;
  if (!siteID || !token) return new Response('Konfiguration fehlt', { status: 500 });
  try {
    const store = getStore({ name: 'gg-data', siteID, token });
    const raw = await store.get('shared');
    const data = raw ? JSON.parse(raw) : {};
    const p = new URL(req.url).searchParams;
    const src = p.get('h')
      ? (['hostNils', 'hostLeo'].includes(p.get('h')) ? data[p.get('h')] : '')
      : (data.guests || [])[parseInt(p.get('i'), 10)]?.photo;
    const m = typeof src === 'string' && src.match(/^data:(image\/[a-z+.-]+);base64,(.+)$/s);
    if (!m) return new Response('Nicht gefunden', { status: 404 });
    return new Response(Buffer.from(m[2], 'base64'), {
      headers: {
        'Content-Type': m[1],
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Netlify-CDN-Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch (e) {
    return new Response('Fehler', { status: 500 });
  }
};
