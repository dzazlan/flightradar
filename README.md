# Maldives Sky

A cute live flight tracker for the whole world, starting over the Maldives.

- **App:** `index.html` (served by GitHub Pages). Free CARTO / OpenStreetMap map, planes drawn on a canvas.
- **Proxy:** `worker.js` (Cloudflare Worker `flightradar`, deployed from this repo by `wrangler.toml`). Adds CORS headers, caches answers, and keeps the OpenSky secret off the page.

Flight data: [OpenSky Network](https://opensky-network.org) (live positions) and [adsb.lol](https://adsb.lol) (aircraft type and registration).

Optional Worker secrets for higher free limits: `OPENSKY_CLIENT_ID`, `OPENSKY_CLIENT_SECRET`.
