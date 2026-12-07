// Maldives Sky — free Cloudflare Worker proxy
// Adds the CORS headers the flight APIs don't send, keeps your OpenSky
// secret off the web page, and caches answers so many viewers share one call.
//
// Routes:
//   /states?lamin=&lomin=&lamax=&lomax=   -> OpenSky live positions (whole world if no box)
//   /hex/<icao24>                         -> adsb.lol details (aircraft type, registration)
//
// Optional settings (Worker > Settings > Variables and Secrets):
//   OPENSKY_CLIENT_ID, OPENSKY_CLIENT_SECRET  -> free OpenSky account API client (4,000 credits/day)
//   ALLOWED_ORIGIN                            -> e.g. https://dzazlan.github.io (default: any site)

const TOKEN_URL = 'https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token';
let token = null, tokenExp = 0;

async function getToken(env) {
  if (!env.OPENSKY_CLIENT_ID || !env.OPENSKY_CLIENT_SECRET) return null;
  if (token && Date.now() < tokenExp - 60000) return token;
  const r = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: env.OPENSKY_CLIENT_ID,
      client_secret: env.OPENSKY_CLIENT_SECRET
    })
  });
  if (!r.ok) return null;
  const j = await r.json();
  token = j.access_token;
  tokenExp = Date.now() + (j.expires_in || 1800) * 1000;
  return token;
}

function cors(env, extra = {}) {
  return {
    'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Expose-Headers': 'X-Rate-Limit-Remaining, X-Source',
    ...extra
  };
}

async function cached(request, ctx, seconds, makeUpstream) {
  const cache = caches.default;
  const key = new Request(request.url, { method: 'GET' });
  const hit = await cache.match(key);
  if (hit) return hit;
  const up = await makeUpstream();
  const body = await up.arrayBuffer();
  const res = new Response(body, {
    status: up.status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=' + seconds,
      'X-Rate-Limit-Remaining': up.headers.get('x-rate-limit-remaining') || ''
    }
  });
  if (up.ok) ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors(env) });
    const url = new URL(request.url);
    let res;

    if (url.pathname === '/states') {
      // round the box so nearby views share one cached answer
      const q = new URLSearchParams();
      for (const k of ['lamin', 'lomin', 'lamax', 'lomax']) {
        const v = url.searchParams.get(k);
        if (v !== null && v !== '') q.set(k, (Math.round(parseFloat(v) * 2) / 2).toFixed(1));
      }
      const upstream = 'https://opensky-network.org/api/states/all' + (q.toString() ? '?' + q : '');
      res = await cached(new Request(url.origin + '/states?' + q), ctx, 10, async () => {
        const t = await getToken(env);
        return fetch(upstream, { headers: t ? { Authorization: 'Bearer ' + t } : {} });
      });
    } else if (url.pathname.startsWith('/hex/')) {
      const hex = url.pathname.slice(5).replace(/[^0-9a-fA-F]/g, '').slice(0, 6);
      res = await cached(request, ctx, 30, () => fetch('https://api.adsb.lol/v2/hex/' + hex));
    } else {
      return new Response('Maldives Sky proxy is running. Use /states or /hex/<icao>.', { headers: cors(env) });
    }

    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(cors(env))) out.headers.set(k, v);
    return out;
  }
};
