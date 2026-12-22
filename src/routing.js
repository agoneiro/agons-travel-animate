import 'maplibre-gl/dist/maplibre-gl.css';
import { DEG } from './utils.js';

export /* Geometria trasy */
const distanceKm = (a, b) => {
  const x =
    Math.sin(((b.lat - a.lat) * DEG) / 2) ** 2 +
    Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.sin(((b.lon - a.lon) * DEG) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
};
export function greatCircle(a, b) {
  const v = (p) => [
      Math.cos(p.lat * DEG) * Math.cos(p.lon * DEG),
      Math.cos(p.lat * DEG) * Math.sin(p.lon * DEG),
      Math.sin(p.lat * DEG),
    ],
    A = v(a),
    B = v(b),
    d = distanceKm(a, b) / 6371,
    n = Math.max(2, Math.min(200, Math.ceil((d * 6371) / 25))),
    s = Math.sin(d) || 1e-9,
    o = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      x = Math.sin((1 - t) * d) / s,
      y = Math.sin(t * d) / s,
      q = [0, 1, 2].map((j) => x * A[j] + y * B[j]);
    o.push({
      lat: Math.atan2(q[2], Math.hypot(q[0], q[1])) / DEG,
      lon: Math.atan2(q[1], q[0]) / DEG,
    });
  }
  return o;
}
export /* Trasa drogowa: kolejne serwery są próbowane po kolei (OSRM OSM.de, OSRM demo, Valhalla) */
const decodePolyline6 = (s) => {
  let i = 0,
    la = 0,
    lo = 0;
  const o = [];
  while (i < s.length) {
    let b,
      sh = 0,
      r = 0;
    do {
      b = s.charCodeAt(i++) - 63;
      r |= (b & 31) << sh;
      sh += 5;
    } while (b >= 32);
    la += r & 1 ? ~(r >> 1) : r >> 1;
    sh = 0;
    r = 0;
    do {
      b = s.charCodeAt(i++) - 63;
      r |= (b & 31) << sh;
      sh += 5;
    } while (b >= 32);
    lo += r & 1 ? ~(r >> 1) : r >> 1;
    o.push({
      lat: la / 1e6,
      lon: lo / 1e6,
    });
  }
  return o;
};
export async function getJson(u) {
  const r = await fetch(u, {
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
export const thin = (a, max = 1500) => {
  if (a.length <= max) return a;
  const k = Math.ceil(a.length / max),
    o = a.filter((_, i) => i % k === 0);
  if (o[o.length - 1] !== a[a.length - 1]) o.push(a[a.length - 1]);
  return o;
};
export async function osrm(base, a, b, ov) {
  const j = await getJson(
    `${base}/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=${ov}&geometries=geojson`,
  );
  if (j.code !== 'Ok' || !j.routes || !j.routes.length) throw new Error(j.code || 'brak trasy');
  return j.routes[0].geometry.coordinates.map(([lon, lat]) => ({
    lon,
    lat,
  }));
}
export async function valhalla(cost, a, b) {
  const q = encodeURIComponent(
    JSON.stringify({
      locations: [
        {
          lon: a.lon,
          lat: a.lat,
        },
        {
          lon: b.lon,
          lat: b.lat,
        },
      ],
      costing: cost,
    }),
  );
  const j = await getJson('https://valhalla1.openstreetmap.de/route?json=' + q),
    sh = j.trip && j.trip.legs && j.trip.legs[0] && j.trip.legs[0].shape;
  if (!sh) throw new Error('brak trasy');
  return decodePolyline6(sh);
}
export async function roadSegment(prof, a, b) {
  const ov = prof === 'foot' || distanceKm(a, b) < 150 ? 'full' : 'simplified',
    P =
      prof === 'foot'
        ? [
            () => osrm('https://routing.openstreetmap.de/routed-foot', a, b, ov),
            () => valhalla('pedestrian', a, b),
          ]
        : [
            () => osrm('https://routing.openstreetmap.de/routed-car', a, b, ov),
            () => osrm('https://router.project-osrm.org', a, b, ov),
            () => valhalla('auto', a, b),
          ];
  let err;
  for (const f of P)
    try {
      const s = await f();
      if (s && s.length > 1) return thin(s);
    } catch (e) {
      err = e;
      console.warn('Serwer tras:', e);
    }
  throw err || new Error('brak trasy');
}
