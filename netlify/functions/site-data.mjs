// Netlify Function v2 (ESM) – Netlify Blobs funktioniert nur mit v2
// GET  /.netlify/functions/site-data  → gespeicherte Daten zurückgeben
// POST /.netlify/functions/site-data  → Daten speichern (PIN-geschützt)

import { getStore } from "@netlify/blobs";

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, x-admin-pin',
};

const BLOB_KEY = 'shared';

export default async (req) => {
  // CORS Preflight
  if (req.method === 'OPTIONS') {
    return new Response('', { status: 204, headers: CORS });
  }

  const siteID = process.env.NETLIFY_SITE_ID;
  const token  = process.env.NETLIFY_TOKEN;

  if (!siteID || !token) {
    console.error('NETLIFY_SITE_ID oder NETLIFY_TOKEN nicht gesetzt!');
    return new Response(JSON.stringify({ error: 'Fehlende Umgebungsvariablen: NETLIFY_SITE_ID und NETLIFY_TOKEN müssen gesetzt sein.' }), {
      status: 500,
      headers: { ...CORS, 'Content-Type': 'application/json' },
    });
  }

  let store;
  try {
    store = getStore({ name: 'gg-data', siteID, token });
  } catch (err) {
    console.error('getStore fehlgeschlagen:', err.message);
    return new Response(JSON.stringify({ error: 'Blobs nicht verfügbar: ' + err.message }), {
      status: 500,
      headers: { ...CORS, 'Content-Type': 'application/json' },
    });
  }

  // ── GET: Daten abrufen ──
  if (req.method === 'GET') {
    try {
      const raw = await store.get(BLOB_KEY);
      let data = raw ? JSON.parse(raw) : {};
      const params = new URL(req.url).searchParams;
      // Leichter Modus für Besucher: Fotos als kurze, einzeln cachebare URLs statt Base64 im JSON
      if (params.get('light') === '1') {
        const v = s => { let h = 0; for (let i = 0; i < s.length; i += 97) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + s.length.toString(36); };
        const P = '/.netlify/functions/guest-photo';
        data.guests = (data.guests || []).map((g, i) => ({
          name: g.name,
          photoUrl: typeof g.photo === 'string' && g.photo.startsWith('data:') ? `${P}?i=${i}&v=${v(g.photo)}` : (g.photo || ''),
        }));
        for (const k of ['hostNils', 'hostLeo']) {
          if (typeof data[k] === 'string' && data[k].startsWith('data:')) data[k] = `${P}?h=${k}&v=${v(data[k])}`;
        }
      }
      const only = params.get('keys');
      if (only) { const ks = only.split(','); data = Object.fromEntries(Object.entries(data).filter(([k]) => ks.includes(k))); }
      console.log('GET erfolgreich, Daten:', JSON.stringify(data).slice(0, 200));
      return new Response(JSON.stringify(data), {
        headers: {
          ...CORS,
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        },
      });
    } catch (err) {
      console.error('GET store.get fehlgeschlagen:', err.message);
      return new Response('{}', {
        headers: { ...CORS, 'Content-Type': 'application/json' },
      });
    }
  }

  // ── POST: Daten speichern (PIN-geschützt) ──
  if (req.method === 'POST') {
    const pin = req.headers.get('x-admin-pin');
    const expected = process.env.ADMIN_PIN || '4242';

    if (!pin || pin !== expected) {
      await new Promise(r => setTimeout(r, 800)); // Brute-Force bremsen
      return new Response(JSON.stringify({ error: 'Nicht autorisiert' }), {
        status: 401,
        headers: { ...CORS, 'Content-Type': 'application/json' },
      });
    }

    // PIN-Prüfung für die Anmeldung im Admin-Bereich (ändert nichts)
    if (new URL(req.url).searchParams.get('verify') === '1') {
      return new Response(JSON.stringify({ ok: true }), { headers: { ...CORS, 'Content-Type': 'application/json' } });
    }

    try {
      const existingRaw = await store.get(BLOB_KEY).catch(() => null);
      const existing = existingRaw ? JSON.parse(existingRaw) : {};
      const patch = await req.json();
      // Schutz vor Datenverlust: leichte Daten (URLs statt Fotos) dürfen nie gespeichert werden
      const bad = (Array.isArray(patch.guests) && patch.guests.some(g => !g || typeof g.photo !== 'string' || !g.photo.startsWith('data:')))
        || ['hostNils', 'hostLeo'].some(k => typeof patch[k] === 'string' && patch[k].startsWith('/'));
      if (bad) {
        return new Response(JSON.stringify({ error: 'Ungültige Fotodaten – Speichern abgelehnt, bitte Seite neu laden.' }), {
          status: 400, headers: { ...CORS, 'Content-Type': 'application/json' },
        });
      }
      const merged = { ...existing, ...patch };
      await store.set(BLOB_KEY, JSON.stringify(merged));
      console.log('POST erfolgreich gespeichert, Keys:', Object.keys(merged));
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...CORS, 'Content-Type': 'application/json' },
      });
    } catch (err) {
      console.error('POST store.set fehlgeschlagen:', err.message);
      return new Response(JSON.stringify({ error: err.message }), {
        status: 500,
        headers: { ...CORS, 'Content-Type': 'application/json' },
      });
    }
  }

  return new Response('Method not allowed', { status: 405, headers: CORS });
};
