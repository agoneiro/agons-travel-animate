import 'maplibre-gl/dist/maplibre-gl.css';
import CTR from './countries.json';
import KS from './ksng.json';
import * as FL from 'country-flag-icons/string/3x2';
import { TERR, STATUS, NAMES, PAR } from './territories.js';

export const KSET = new Set(KS);
export const POLYGONS = {};
CTR.features.forEach((f) => {
  const g = f.geometry,
    ps = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).map((r) => {
      let a = 1e9,
        b = 1e9,
        c = -1e9,
        d = -1e9;
      r[0].forEach(([x, y]) => {
        if (x < a) a = x;
        if (x > c) c = x;
        if (y < b) b = y;
        if (y > d) d = y;
      });
      return {
        r,
        bb: [a, b, c, d],
      };
    });
  (POLYGONS[f.properties.c] = POLYGONS[f.properties.c] || []).push(...ps);
});
export const pointInRing = (ring, x, y) => {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i],
      b = ring[j];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
};
export const inPoly = (p, x, y) =>
  x >= p.bb[0] &&
  x <= p.bb[2] &&
  y >= p.bb[1] &&
  y <= p.bb[3] &&
  pointInRing(p.r[0], x, y) &&
  !p.r.slice(1).some((h) => pointInRing(h, x, y));
export function countryAt(x, y, hint) {
  for (const k of ['XA', 'XD', 'GI'])
    if (POLYGONS[k] && POLYGONS[k].some((p) => inPoly(p, x, y))) return k;
  if (hint && POLYGONS[hint] && POLYGONS[hint].some((p) => inPoly(p, x, y))) return hint;
  for (const k in POLYGONS) if (k !== hint && POLYGONS[k].some((p) => inPoly(p, x, y))) return k;
  return null;
}
export /* Kod kraju lub terytorium dla punktu. Dla terytoriów i Krymu własne poligony mają pierwszeństwo przed geokoderem. */
const normalizeCountry = (lat, lon, cc) => {
  const g = countryAt(lon, lat, cc);
  if (g && (TERR[g] || (g === 'UA' && cc === 'RU'))) return g;
  if (cc === 'BQ' && lat > 15) return lat > 17.56 ? 'XS' : 'XE';
  if (cc === 'RU' && lon > 32.4 && lon < 36.6 && lat > 44.3 && lat < 46.2) return 'UA';
  return (
    {
      HK: 'CN',
      MO: 'CN',
      AX: 'FI',
    }[cc] || cc
  );
};
export const flagCC = (cc) => (FL[cc] ? cc : TERR[cc]?.p);
export const countryName = (cc) => {
  const o = TERR[cc]?.n || NAMES[cc];
  if (o) return o;
  try {
    return (
      countryName.d ||
      (countryName.d = new Intl.DisplayNames(['pl'], {
        type: 'region',
      }))
    ).of(cc);
  } catch {
    return cc;
  }
};
export const flagCache = {};
export const flagPromises = {};
export function flagImg(c0) {
  const cc = flagCC(c0);
  if (!cc || !FL[cc]) return null;
  if (!flagCache[cc]) {
    const cv = document.createElement('canvas');
    cv.width = 240;
    cv.height = 160;
    cv.complete = false;
    flagCache[cc] = cv;
    const i = new Image();
    flagPromises[cc] = new Promise((r) => {
      i.onload = () => {
        cv.getContext('2d').drawImage(i, 0, 0, 240, 160);
        cv.complete = true;
        r();
      };
      i.onerror = r;
    });
    i.src =
      'data:image/svg+xml;utf8,' +
      encodeURIComponent(FL[cc].replace('<svg', '<svg width="240" height="160"'));
  }
  return flagCache[cc];
}
export const flagReady = (cc) => {
  flagImg(cc);
  return flagPromises[flagCC(cc)] || 0;
};
