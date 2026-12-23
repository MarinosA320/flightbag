// Live-traffic relay for the Flight Bag. ADS-B feeds do not allow web pages to read them directly,
// so this small Cloudflare Worker fetches the data and passes it on. Data: adsb.lol (ODbL).
export default {
  async fetch(request) {
    const cors = { 'Access-Control-Allow-Origin': 'https://marinosa320.github.io', 'Access-Control-Allow-Methods': 'GET', 'Vary': 'Origin' };
    const m = new URL(request.url).pathname.match(/^\/v2\/point\/(-?\d{1,2}(?:\.\d+)?)\/(-?\d{1,3}(?:\.\d+)?)\/(\d{1,3})$/);
    if (request.method !== 'GET' || !m) return new Response('Not found', { status: 404, headers: cors });
    const r = await fetch(`https://api.adsb.lol/v2/point/${m[1]}/${m[2]}/${Math.min(+m[3], 250)}`, { cf: { cacheTtl: 5, cacheEverything: true } });
    return new Response(r.body, { status: r.status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'max-age=5' } });
  }
};
