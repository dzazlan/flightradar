// Maldives Sky — free Cloudflare Worker proxy for adsb.lol
// Adds the CORS headers the flight API doesn't send and caches answers
// so many viewers (and quick map moves) share one upstream call.
//
// Routes:
//   /point/<lat>/<lon>/<radius_nm>   -> live aircraft in a circle (radius up to 250 nm)
//   /hex/<icao24>                    -> one aircraft (type, registration)
//   /callsign/<CS>                   -> find a flight anywhere in the world
//   /route?cs=<callsign>&lat=&lon=   -> likely route (origin / destination airports)
//
// Optional setting (Worker > Settings > Variables): ALLOWED_ORIGIN, e.g. https://dzazlan.github.io
// (OpenSky blocks Cloudflare's servers, so this proxy uses adsb.lol only.)

const API = 'https://api.adsb.lol';

function cors(env) {
  return {
    'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Expose-Headers': 'X-Ratelimit-Remaining, X-Ratelimit-Limit, X-Source'
  };
}

async function cached(key, ctx, seconds, makeUpstream) {
  const cache = caches.default;
  const req = new Request(key, { method: 'GET' });
  const hit = await cache.match(req);
  if (hit) return hit;
  const up = await makeUpstream();
  const res = new Response(await up.arrayBuffer(), {
    status: up.status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=' + seconds,
      'X-Ratelimit-Remaining': up.headers.get('x-ratelimit-remaining') || '',
      'X-Ratelimit-Limit': up.headers.get('x-ratelimit-limit') || '',
      'X-Source': 'adsb.lol'
    }
  });
  if (up.ok && up.status === 200) ctx.waitUntil(cache.put(req, res.clone()));
  return res;
}

const num = (v, lo, hi) => { const n = parseFloat(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : null; };

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors(env) });
    const url = new URL(request.url);
    const parts = url.pathname.split('/').filter(Boolean);
    let res;

    if (parts[0] === 'point' && parts.length === 4) {
      // snap to a 0.5° grid so nearby views share a cached answer
      const lat = num(parts[1], -90, 90), lon = num(parts[2], -180, 180), r = num(parts[3], 1, 250);
      if (lat === null || lon === null || r === null) return new Response('bad point', { status: 400, headers: cors(env) });
      const p = [Math.round(lat * 2) / 2, Math.round(lon * 2) / 2, Math.ceil(r / 25) * 25];
      res = await cached(url.origin + '/point/' + p.join('/'), ctx, 8, () => fetch(API + '/v2/point/' + p.join('/')));
    } else if (parts[0] === 'hex' && parts[1]) {
      const hex = parts[1].replace(/[^0-9a-fA-F~]/g, '').slice(0, 7);
      res = await cached(url.origin + '/hex/' + hex, ctx, 30, () => fetch(API + '/v2/hex/' + hex));
    } else if (parts[0] === 'callsign' && parts[1]) {
      const cs = parts[1].replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase();
      res = await cached(url.origin + '/callsign/' + cs, ctx, 20, () => fetch(API + '/v2/callsign/' + cs));
    } else if (parts[0] === 'route') {
      const cs = (url.searchParams.get('cs') || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase();
      const lat = num(url.searchParams.get('lat'), -90, 90), lon = num(url.searchParams.get('lon'), -180, 180);
      if (!cs || lat === null || lon === null) return new Response('bad route', { status: 400, headers: cors(env) });
      if (url.searchParams.get('debug')) {
        const u = await fetch(API + '/api/0/routeset', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'User-Agent': 'MaldivesSky/1.0' }, body: JSON.stringify({ planes: [{ callsign: cs, lat, lng: lon }] }) });
        const h = {}; u.headers.forEach((v, k) => h[k] = v);
        return new Response(JSON.stringify({ status: u.status, h, body: (await u.text()).slice(0, 300) }), { headers: cors(env) });
      }
      res = await cached(url.origin + '/route2/' + cs, ctx, 1800, () => fetch(API + '/api/0/routeset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'User-Agent': 'MaldivesSky/1.0 (+https://dzazlan.github.io/flightradar/)' },
        body: JSON.stringify({ planes: [{ callsign: cs, lat, lng: lon }] })
      }));
    } else {
      return new Response('Maldives Sky proxy is running. Use /point/<lat>/<lon>/<nm>, /hex/<icao> or /route?cs=.', { headers: cors(env) });
    }

    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(cors(env))) out.headers.set(k, v);
    return out;
  }
};
