// Mock availability server for the Harbor Light demo. A real site wraps its booking engine
// or PMS in an adapter like this one, so API keys never reach the browser.
//
// GET /api/availability?roomTypes=deluxe-king,ocean-suite&checkIn=2026-12-24&checkOut=2026-12-26

const DATE = /^\d{4}-\d\d-\d\d$/;
const DAY = 86400000;
const toDay = (s) => Date.parse(s + 'T00:00:00Z') / DAY;
const fromDay = (d) => new Date(d * DAY).toISOString().slice(0, 10);

/** Rooms of the demo hotel. Prices are in minor units: 18500000 kobo is ₦185,000. */
const ROOMS = {
  'deluxe-king': () => ({
    status: 'available',
    pricePerNight: { amountMinor: 18500000, currency: 'NGN' },
  }),
  'ocean-suite': () => ({
    status: 'limited',
    left: 2,
    pricePerNight: { amountMinor: 42000000, currency: 'NGN' },
  }),
  // Always sold out for the asked dates; free again the day after check-out.
  twin: (a, b) => ({
    status: 'soldout',
    nextAvailable: { checkIn: fromDay(b + 1), checkOut: fromDay(b + 1 + (b - a)) },
  }),
};

function json(res, status, body) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

async function availability(req, res, url) {
  if (url.pathname !== '/api/availability') return false;
  if (req.method !== 'GET') return (json(res, 405, { error: 'GET only' }), true);
  const q = url.searchParams;
  const checkIn = q.get('checkIn') || '';
  const checkOut = q.get('checkOut') || '';
  const rooms = (q.get('roomTypes') || '').split(',').filter(Boolean).slice(0, 50);
  if (!DATE.test(checkIn) || !DATE.test(checkOut) || checkOut <= checkIn || !rooms.length)
    return (json(res, 400, { error: 'roomTypes, checkIn and checkOut are required' }), true);
  // A little latency, like a real booking engine.
  await new Promise((r) => setTimeout(r, 300));
  const a = toDay(checkIn);
  const b = toDay(checkOut);
  const out = {};
  // Unknown room types are left out: the viewer shows them as `unknown`.
  for (const room of rooms) if (Object.hasOwn(ROOMS, room)) out[room] = ROOMS[room](a, b);
  json(res, 200, out);
  return true;
}

/** Routes for scripts/serve.mjs: each returns true when it answered the request. */
export const routes = [availability];
