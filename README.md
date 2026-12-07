# Maldives Sky

A cute live flight tracker for the whole world, starting over the Maldives.

- **App:** `index.html` (served by GitHub Pages). Free OpenStreetMap map, planes drawn on a canvas.
- **Proxy:** `worker.js` (Cloudflare Worker `flightradar`, deployed from this repo by `wrangler.toml`). Adds CORS headers and caches answers.

Flight data: [adsb.lol](https://adsb.lol), ODbL. Routes: [vradarserver/standing-data](https://github.com/vradarserver/standing-data). Photos: [planespotters.net](https://www.planespotters.net), credited and linked as required. Free limit is about 500 requests a day, so the app refreshes every 20 s, only while the page is open, and pauses after 5 minutes without a tap.

OpenSky and airplanes.live both refuse connections from Cloudflare Workers, so they are not used.
