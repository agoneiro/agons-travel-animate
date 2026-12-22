import upIcon from 'lucide-static/icons/arrow-up.svg?raw';
import downIcon from 'lucide-static/icons/arrow-down.svg?raw';
import removeIcon from 'lucide-static/icons/x.svg?raw';
import playIcon from 'lucide-static/icons/play.svg?raw';
import pauseIcon from 'lucide-static/icons/pause.svg?raw';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  Output,
  Mp4OutputFormat,
  BufferTarget,
  CanvasSource,
  AudioBufferSource,
  canEncodeVideo,
  canEncodeAudio,
} from 'mediabunny';
import * as FL from 'country-flag-icons/string/3x2';
import { TERR, STATUS, NAMES, PAR } from './territories.js';
import { buildSfx } from './sfx.js';
import { $, DEG, clamp, smooth, esc, sleep, toast, hexA, formatTime, download } from './utils.js';
import { VEHICLES, MAP_STYLES, ANIM_STYLES, styleOf, state } from './config.js';
import {
  KSET,
  POLYGONS,
  countryAt,
  normalizeCountry,
  flagCC,
  countryName,
  flagCache,
  flagImg,
  flagReady,
} from './countries.js';
import { distanceKm, greatCircle, roadSegment } from './routing.js';

const FONT = '"Segoe UI",system-ui,sans-serif';
const isAir = (id) => id === 'airliner';

const legC = (i) => (isAir(route.st[i].v || route.veh) ? state.colorAir : state.color);

const legVehicle = (i) => VEHICLES[route.st[Math.min(i, route.st.length - 2)].v || route.veh];

let route = null;
let buildToken = 0;
let FIT = {
  c: [10, 48],
  z: 3,
};
const duration = () => (route ? route.base / state.spd : 10);

async function buildRoute() {
  const my = ++buildToken,
    st = state.stops.map((s) => ({
      ...s,
    })),
    veh = state.veh,
    mode = state.mode;
  if (st.length < 2) {
    route = null;
    ticks();
    highlightWhenReady(map, 1);
    return;
  }
  const pts = [],
    idx = [0];
  for (let i = 0; i < st.length - 1; i++) {
    let seg = null;
    const vid = st[i].v || veh,
      prof = ['car', 'bus', 'moto', 'camper', 'train'].includes(vid)
        ? 'car'
        : vid === 'walk'
          ? 'foot'
          : null;
    if (mode === 'road' && prof)
      try {
        seg = await roadSegment(prof, st[i], st[i + 1]);
      } catch (e) {
        console.warn('Routing nieudany:', e);
        toast(
          `Brak trasy drogowej dla odcinka ${i + 1} (${(e && e.message) || 'błąd'}) - użyto łuku geodezyjnego`,
        );
      }
    seg = seg || greatCircle(st[i], st[i + 1]);
    pts.push(...(i ? seg.slice(1) : seg));
    idx.push(pts.length - 1);
  }
  if (my !== buildToken) return;
  let d = 0,
    last = null;
  pts.forEach((p, i) => {
    if (i) d += distanceKm(pts[i - 1], p);
    p.d = d;
    p.c = countryAt(p.lon, p.lat, last);
    if (p.c) last = p.c;
  });
  const n = st.length - 1,
    sd = idx.map((i) => pts[i].d),
    tot = d || 1,
    w = [];
  for (let i = 0; i < n; i++) w.push(sd[i + 1] - sd[i] + (0.25 * tot) / n);
  const W = w.reduce((a, b) => a + b, 0),
    zs = w.map((_, i) => {
      const L = Math.max(sd[i + 1] - sd[i], 5),
        la = (st[i].lat + st[i + 1].lat) / 2;
      return Math.log2((156543 * Math.cos(la * DEG)) / (L * 1.5));
    });
  route = {
    pts,
    idx,
    sd,
    tot,
    w,
    W,
    n,
    zs,
    st,
    veh,
  };
  buildSchedule();
  fitRoute();
  ticks();
  st.forEach((s) => flagImg(s.cc));
  highlightWhenReady(map, 1);
}
/* Harmonogram: postój w każdym punkcie oraz przejazdy między punktami */

function buildSchedule() {
  if (!route) return;
  const n = route.n,
    DW = 2.2,
    P = Math.max(0.3, state.pin),
    E = Math.max(0.5, state.pout);
  let t = P;
  route.it = [];
  route.arr = [];
  route.dep = [];
  route.lg = [];
  const LEG = 3,
    sg = route.sd.slice(1).map(() => LEG);
  for (let i = 0; i <= n; i++) {
    const dw = DW;
    route.arr[i] = t;
    route.it.push({
      t0: t,
      t1: t + dw,
      i,
      dw: 1,
    });
    t += dw;
    route.dep[i] = t;
    if (i < n) {
      const o = {
        t0: t,
        t1: t + sg[i],
        i,
        dw: 0,
      };
      route.it.push(o);
      route.lg[i] = o;
      t += sg[i];
    }
  }
  route.base = t + E;
  buildEvents();
}
const bbD = (b, e) =>
  distanceKm(
    {
      lat: clamp(e.lat, b[1], b[3]),
      lon: clamp(e.lon, b[0], b[2]),
    },
    e,
  );
function timeAtDistance(D) {
  let i = 0;
  while (i < route.n - 1 && D > route.sd[i + 1]) i++;
  const r = clamp((D - route.sd[i]) / (route.sd[i + 1] - route.sd[i] || 1));
  let a = 0,
    b = 1;
  for (let k = 0; k < 22; k++) {
    const s = (a + b) / 2;
    s * 0.4 + smooth(s) * 0.6 < r ? (a = s) : (b = s);
  }
  const o = route.lg[i];
  return o.t0 + ((a + b) / 2) * (o.t1 - o.t0);
}
function buildEvents() {
  const E = [],
    st = route.st,
    pt = route.pts;
  let last = null,
    dest = null,
    shown = null;
  /* Zdarzenie to wjazd do państwa lub terytorium (podświetlenie i licznik). Karta z nazwą (card = true) pojawia się dla państwa startu oraz państwa punktu docelowego danego odcinka. Kraje tranzytowe są tylko podświetlane i liczone. */
  const add = (c, j, i) => {
    if (!c || c === last) return;
    last = c;
    const p = pt[j],
      ar = j && j === route.idx[i + 1],
      card = !j || (c === dest && shown !== c);
    if (card && j) shown = c;
    const o = !j
      ? {
          cc: c,
          tb: route.arr[0],
          lon: p.lon,
          lat: p.lat,
          len: route.dep[0] - route.arr[0],
          sub: st[0].n,
        }
      : ar
        ? {
            cc: c,
            tb: route.arr[i + 1],
            lon: p.lon,
            lat: p.lat,
            len: route.dep[i + 1] - route.arr[i + 1],
            sub: st[i + 1].n,
          }
        : {
            cc: c,
            tb: timeAtDistance(p.d),
            lon: p.lon,
            lat: p.lat,
            len: 2.2,
          };
    o.card = card;
    E.push(o);
  };
  add(pt[0].c || st[0].cc, 0, 0);
  for (let i = 0; i < route.n; i++) {
    const a = route.idx[i],
      b = route.idx[i + 1];
    dest = pt[b].c || st[i + 1].cc;
    shown = null;
    if (isAir(st[i].v || route.veh)) add(dest, b, i);
    else for (let j = a + 1; j <= b; j++) add(pt[j].c || (j === b ? st[i + 1].cc : null), j, i);
  }
  /* Licznik: terytoria zależne są zaliczane do państwa macierzystego, a każde państwo jest liczone raz */
  E.forEach((e) => {
    e.parts = (POLYGONS[e.cc] || []).filter((q) => bbD(q.bb, e) < 1500);
  });
  route.ev = E;
  const seen = new Set();
  route.first = E.filter((e) => {
    const k = PAR(e.cc);
    return !seen.has(k) && seen.add(k);
  });
  route.bc = {};
  route.fin = {};
  E.forEach((e) => {
    (route.bc[e.cc] = route.bc[e.cc] || []).push(e);
    const q = (route.fin[e.cc] = route.fin[e.cc] || new Set());
    e.parts.forEach((p) => q.add(p));
  });
  for (const k in route.fin) route.fin[k] = [...route.fin[k]];
}
/* Podświetlenie krajów jako warstwy GPU mapy, bez rzutowania wierzchołków w każdej klatce */

function applyHighlight(m, k = 1) {
  try {
    const st = m.getStyle();
    if (!st) return;
    st.layers.filter((l) => /^h[fl]/.test(l.id)).forEach((l) => m.removeLayer(l.id));
    Object.keys(st.sources)
      .filter((x) => x.startsWith('hs'))
      .forEach((x) => m.removeSource(x));
    m._hk = {};
    if (!route || !state.hlOn) return;
    for (const cc in route.fin) {
      if (!route.fin[cc].length) continue;
      m.addSource('hs' + cc, {
        type: 'geojson',
        tolerance: 2,
        maxzoom: 11,
        data: {
          type: 'Feature',
          geometry: {
            type: 'MultiPolygon',
            coordinates: route.fin[cc].map((q) => q.r),
          },
        },
      });
      m.addLayer({
        id: 'hf' + cc,
        type: 'fill',
        source: 'hs' + cc,
        paint: {
          'fill-color': state.hl,
          'fill-opacity': 0,
          'fill-outline-color': state.hl,
        },
      });
    }
  } catch (e) {
    console.warn(e);
  }
}
const highlightWhenReady = (m, k) =>
  m.isStyleLoaded() ? applyHighlight(m, k) : m.once('idle', () => applyHighlight(m, k));
function highlightAlpha(cc, tb) {
  const es = route.bc[cc];
  if (!es || tb < es[0].tb) return 0;
  let p = 0;
  for (const e of es)
    p = Math.max(p, smooth((tb - e.tb) / 0.4) * (1 - smooth((tb - e.tb - e.len + 0.8) / 0.8)));
  return 0.2 * smooth((tb - es[0].tb) / 0.5) + 0.35 * p;
}
function updateHighlight(m, tb) {
  if (!m._hk) return;
  for (const cc in route.fin) {
    const a = highlightAlpha(cc, tb),
      key = Math.round(a * 200);
    if (m._hk[cc] === key || !m.getLayer('hf' + cc)) continue;
    m._hk[cc] = key;
    m.setPaintProperty('hf' + cc, 'fill-opacity', a);
  }
}
function fitRoute() {
  const b = new maplibregl.LngLatBounds();
  route.pts.forEach((p) => b.extend([p.lon, p.lat]));
  const c = map.cameraForBounds(b, {
    padding: 90,
  });
  if (c)
    FIT = {
      c: [c.center.lng, c.center.lat],
      z: c.zoom,
    };
}
function pointAt(D) {
  const p = route.pts;
  D = clamp(D, 0, route.tot);
  let lo = 0,
    hi = p.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    p[m].d <= D ? (lo = m) : (hi = m);
  }
  const a = p[lo],
    b = p[hi],
    t = b.d > a.d ? (D - a.d) / (b.d - a.d) : 0;
  return {
    lon: a.lon + (b.lon - a.lon) * t,
    lat: a.lat + (b.lat - a.lat) * t,
  };
}
function progressAt(t) {
  const it = route.it;
  let k = it.findIndex((o) => t * route.base < o.t1);
  if (k < 0) k = it.length - 1;
  const o = it[k];
  if (o.dw)
    return {
      D: route.sd[o.i],
      i: o.i,
      s: 0,
    };
  const s = clamp((t * route.base - o.t0) / (o.t1 - o.t0)),
    e = s * 0.4 + smooth(s) * 0.6;
  return {
    D: route.sd[o.i] + (route.sd[o.i + 1] - route.sd[o.i]) * e,
    i: o.i,
    s,
  };
}
const heading = (D) => {
  const d = Math.max(route.tot * 0.01, 1),
    a = pointAt(D - d),
    b = pointAt(D + d),
    dl = (b.lon - a.lon) * DEG;
  return (
    Math.atan2(
      Math.sin(dl) * Math.cos(b.lat * DEG),
      Math.cos(a.lat * DEG) * Math.sin(b.lat * DEG) -
        Math.sin(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.cos(dl),
    ) / DEG
  );
};
/* Kamera: czysta funkcja czasu t z zakresu od 0 do 1 */

const LBL = 1.35;
/* u = 1: postój w punkcie i, u = 0: przejazd */

function focus(tb) {
  let u = 0,
    i = 0;
  for (let j = 0; j <= route.n; j++) {
    const v =
      (j ? smooth((tb - route.arr[j] + 0.2) / 0.7) : 1) *
      (j < route.n ? 1 - smooth((tb - route.dep[j] + 0.2) / 0.7) : 1);
    if (v > u) {
      u = v;
      i = j;
    }
  }
  return {
    u,
    i,
  };
}
function cameraAt(t) {
  const A = (ANIM_STYLES[state.anim] || ANIM_STYLES.cinema)[1],
    f = A.f * smooth((t * route.base) / 1.2) * smooth(((1 - t) * route.base) / 1.2),
    { D, i, s } = progressAt(t),
    p = pointAt(D),
    Z = (j) => clamp(route.zs[clamp(j, 0, route.n - 1)], FIT.z + 0.3, 13),
    zi = Z(i),
    z0 = (Z(i - 1) + zi) / 2,
    z1 = (zi + Z(i + 1)) / 2;
  let z = s < 0.5 ? z0 + (zi - z0) * smooth(s * 2) : zi + (z1 - zi) * smooth(s * 2 - 1);
  z = z - 0.8 * (1 - Math.pow(Math.sin(Math.PI * s), 0.4)) + state.zb + A.z;
  z = FIT.z + (z - FIT.z) * f;
  const { u, i: si } = focus(t * route.base),
    st = route.st[si],
    zoom = z - (0.5 * state.pitch) / 60 + 0.3 * u * f,
    mc = maplibregl.MercatorCoordinate.fromLngLat([st.lon, st.lat]);
  mc.y -= (26 + ((st.cc ? 42 : 28) * LBL) / 2) / (512 * 2 ** zoom);
  const l = mc.toLngLat(),
    lon = p.lon + (l.lng - p.lon) * u,
    lat = p.lat + (l.lat - p.lat) * u;
  return {
    center: [FIT.c[0] + (lon - FIT.c[0]) * f, FIT.c[1] + (lat - FIT.c[1]) * f],
    zoom,
    pitch: state.pitch * (1 - u),
    p,
    D,
    i,
    u,
  };
}
/* Pojazdy */

function drawVehicle(x, v, time) {
  for (const pass of [0, 1]) {
    x.save();
    if (!pass) x.translate(6, 9);
    const c = pass ? v.c : 'rgba(0,0,0,.3)',
      L = v.s,
      w = v.w;
    x.fillStyle = c;
    if (v.k === 'plane') {
      x.beginPath();
      x.ellipse(0, 0, L * 0.07, L * 0.5, 0, 0, 7);
      x.fill();
      x.beginPath();
      x.moveTo(0, -L * 0.12);
      x.lineTo(L * 0.5, L * 0.14);
      x.lineTo(L * 0.46, L * 0.22);
      x.lineTo(0, L * 0.06);
      x.lineTo(-L * 0.46, L * 0.22);
      x.lineTo(-L * 0.5, L * 0.14);
      x.fill();
      x.beginPath();
      x.moveTo(0, L * 0.36);
      x.lineTo(L * 0.2, L * 0.5);
      x.lineTo(L * 0.16, L * 0.54);
      x.lineTo(0, L * 0.47);
      x.lineTo(-L * 0.16, L * 0.54);
      x.lineTo(-L * 0.2, L * 0.5);
      x.fill();
    } else if (v.k === 'box') {
      const n = v.n2 || 1,
        g = v.g || 0;
      for (let i = 0; i < n; i++) {
        const y = (i - (n - 1) / 2) * (L + g);
        x.fillStyle = c;
        x.beginPath();
        x.roundRect(-w / 2, y - L / 2, w, L, w * 0.3);
        x.fill();
        if (pass && i === 0) {
          x.fillStyle = 'rgba(15,23,42,.75)';
          x.fillRect(-w * 0.36, y - L / 2 + L * 0.1, w * 0.72, L * 0.18);
        }
      }
    } else if (v.k === 'bike') {
      x.beginPath();
      x.roundRect(-w / 2, -L / 2, w, L, w / 2);
      x.fill();
      if (pass) {
        x.fillStyle = '#1e293b';
        x.beginPath();
        x.arc(0, -L * 0.05, w * 0.8, 0, 7);
        x.fill();
        x.fillRect(-w * 1.2, -L * 0.2, w * 2.4, 2);
      }
    } else if (v.k === 'walk') {
      x.rotate(Math.sin(time * 9) * 0.12);
      x.beginPath();
      x.ellipse(0, 0, L * 0.5, L * 0.2, 0, 0, 7);
      x.fill();
      if (pass) {
        x.fillStyle = '#334155';
        x.beginPath();
        x.arc(0, -L * 0.02, L * 0.24, 0, 7);
        x.fill();
      }
    } else if (v.k === 'ferry') {
      x.beginPath();
      x.moveTo(0, -L / 2);
      x.lineTo(w * 0.5, -L * 0.32);
      x.lineTo(w * 0.5, L / 2);
      x.lineTo(-w * 0.5, L / 2);
      x.lineTo(-w * 0.5, -L * 0.32);
      x.fill();
      if (pass) {
        x.fillStyle = '#1e3a5f';
        x.fillRect(-w * 0.36, -L * 0.22, w * 0.72, L * 0.55);
        x.fillStyle = '#fff';
        x.fillRect(-w * 0.3, -L * 0.12, w * 0.6, L * 0.32);
        x.fillStyle = '#ef4444';
        x.fillRect(-w * 0.12, -L * 0.02, w * 0.24, L * 0.12);
      }
    }
    x.restore();
  }
}
/* Nakładka rysowana tak samo w podglądzie i eksporcie (k to skala względem podglądu) */

function ripple(x, a, b, k, u) {
  for (const j of [0, 0.3]) {
    const v = clamp(u - j) / (1 - j);
    if (v <= 0 || v >= 1) continue;
    x.strokeStyle = hexA(state.color, (1 - v) * 0.85);
    x.lineWidth = (4 * (1 - v) + 1) * k;
    x.beginPath();
    x.arc(a, b, (8 + 64 * v) * k, 0, 7);
    x.stroke();
  }
}
function drawParts(x, m, parts, a, k) {
  if (a <= 0.01 || !parts.length) return;
  x.beginPath();
  for (const q of parts)
    for (const r of q.r) {
      r.forEach((c, i) => {
        const o = m.project(c);
        i ? x.lineTo(o.x, o.y) : x.moveTo(o.x, o.y);
      });
      x.closePath();
    }
  x.fillStyle = hexA(state.hl, 0.42 * a);
  x.fill('evenodd');
  x.strokeStyle = hexA(state.hl, 0.95 * a);
  x.lineWidth = 2 * k;
  x.stroke();
}
function drawCountryCard(x, W, H, k, tb) {
  route.ev.forEach((ev) => {
    if (!ev.card) return;
    const u = (tb - ev.tb) / ev.len;
    if (u < 0 || u > 1) return;
    const bd = !ev.sub,
      al = smooth(u / 0.2) * smooth((1 - u) / 0.25),
      e = smooth(u / 0.3),
      fs = Math.min(H * (bd ? 0.085 : 0.095), W * (bd ? 0.055 : 0.065)),
      nm = countryName(ev.cc),
      img = flagImg(ev.cc);
    x.save();
    x.globalAlpha = al;
    const gr = x.createLinearGradient(0, H * 0.58, 0, H);
    gr.addColorStop(0, 'rgba(5,8,18,0)');
    gr.addColorStop(1, 'rgba(5,8,18,.7)');
    x.fillStyle = gr;
    x.fillRect(0, H * 0.58, W, H * 0.42);
    x.globalAlpha = al;
    x.font = `800 ${fs}px ${FONT}`;
    const sc = Math.min(1, (W * 0.84) / x.measureText(nm).width);
    x.translate(W / 2, H * 0.8 + (1 - e) * 24 * k);
    x.scale(sc, sc);
    if (img && img.complete) {
      const fh = fs * 0.8;
      x.drawImage(img, -fh * 0.75, -fs * 0.65 - fh, fh * 1.5, fh);
    }
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillStyle = '#fff';
    x.lineWidth = fs * 0.05;
    x.strokeStyle = 'rgba(0,0,0,.45)';
    x.strokeText(nm, 0, 0);
    x.fillText(nm, 0, 0);
    x.shadowBlur = 0;
    x.fillStyle = state.hl;
    x.fillRect(-fs * 0.6, fs * 0.62, fs * 1.2, 4 * k);
    const st = TERR[ev.cc]?.s || STATUS[ev.cc];
    if (st) {
      x.font = `600 ${fs * 0.34}px ${FONT}`;
      x.fillStyle = '#fff';
      x.fillText(st, 0, fs * 1.05);
    }
    x.restore();
  });
}
function drawOverlay(x, m, W, H, k, t, c) {
  const P = (p) => {
      const q = m.project([p.lon, p.lat]);
      return [q.x, q.y];
    },
    pts = route.pts,
    tb = t * route.base,
    n = route.n,
    [cx, cy] = P(c.p);
  x.lineCap = x.lineJoin = 'round';
  const tr = (a, b, lim) => {
    let lx = -1e9,
      ly = -1e9,
      pen = false;
    for (let j = a; j <= b && (lim === undefined || pts[j].d <= lim); j++) {
      const [px, py] = P(pts[j]);
      if (!(Math.abs(px) < 3e4 && Math.abs(py) < 3e4)) {
        pen = false;
        continue;
      }
      if (pen && j < b && Math.abs(px - lx) + Math.abs(py - ly) < 2.5 * k) continue;
      pen ? x.lineTo(px, py) : x.moveTo(px, py);
      pen = true;
      lx = px;
      ly = py;
    }
  };
  for (let i = 0; i < n; i++) {
    x.beginPath();
    tr(route.idx[i], route.idx[i + 1]);
    x.strokeStyle = 'rgba(255,255,255,.22)';
    x.lineWidth = 1.5 * k;
    x.stroke();
  }
  for (let i = 0; i < n; i++) {
    const a = route.idx[i],
      b = route.idx[i + 1];
    if (pts[a].d > c.D) break;
    x.beginPath();
    tr(a, b, c.D);
    if (c.D < pts[b].d) x.lineTo(cx, cy);
    const col = legC(i);
    x.strokeStyle = hexA(col, 0.28);
    x.lineWidth = 7 * k;
    x.stroke();
    x.strokeStyle = col;
    x.lineWidth = 3 * k;
    x.stroke();
  }
  route.st.forEach((s, i) => {
    const [a, b] = P(s),
      r = i ? smooth((tb - route.arr[i] + 0.3) / 0.45) : 1;
    x.fillStyle = 'rgba(255,255,255,.6)';
    x.beginPath();
    x.arc(a, b, 4 * k, 0, 7);
    x.fill();
    if (r <= 0) return;
    x.globalAlpha = r;
    x.fillStyle = state.color;
    x.strokeStyle = '#fff';
    x.lineWidth = 2.5 * k;
    x.beginPath();
    x.arc(a, b, (6 + 4 * Math.sin(r * Math.PI)) * k, 0, 7);
    x.fill();
    x.stroke();
    ripple(x, a, b, k, clamp((tb - route.arr[i]) / 1.2));
    const la =
      smooth((tb - route.arr[i] + 0.1) / 0.3) * (1 - smooth((tb - route.dep[i] - 0.2) / 0.6));
    if (la <= 0.01) {
      x.globalAlpha = 1;
      return;
    }
    x.globalAlpha = la;
    const cn = s.cc ? countryName(s.cc) : '',
      img = flagImg(s.cc),
      fw = img ? 28 * k : 0;
    x.font = `600 ${14 * k}px ${FONT}`;
    const w1 = x.measureText(s.n).width;
    x.font = `${11 * k}px ${FONT}`;
    const w2 = cn ? x.measureText(cn).width : 0,
      pw = 22 * k + fw + (fw ? 8 * k : 0) + Math.max(w1, w2),
      ph = (cn ? 42 : 28) * k,
      g = clamp((tb - route.arr[i] + 0.1) / 0.6) - 1,
      pop = LBL * (0.6 + 0.4 * (1 + 2.7 * g * g * g + 1.7 * g * g)),
      px = -pw / 2,
      py = -ph;
    x.save();
    x.translate(a, b - (26 - (1 - la) * 10) * k);
    x.scale(pop, pop);
    x.fillStyle = 'rgba(8,12,24,.9)';
    x.beginPath();
    x.roundRect(px, py, pw, ph, 9 * k);
    x.fill();
    x.beginPath();
    x.moveTo(-7 * k, 0);
    x.lineTo(0, 8 * k);
    x.lineTo(7 * k, 0);
    x.fill();
    x.globalAlpha = la * smooth((tb - route.arr[i] - 0.05) / 0.35);
    if (img && img.complete)
      x.drawImage(img, px + 10 * k, py + (ph - (fw * 2) / 3) / 2, fw, (fw * 2) / 3);
    const tx = px + 10 * k + fw + (fw ? 8 * k : 0);
    x.textAlign = 'left';
    x.textBaseline = 'middle';
    x.fillStyle = '#fff';
    x.font = `600 ${14 * k}px ${FONT}`;
    x.fillText(s.n, tx, py + ph * (cn ? 0.36 : 0.5));
    if (cn) {
      x.fillStyle = '#9fb0d0';
      x.font = `${11 * k}px ${FONT}`;
      x.fillText(cn, tx, py + ph * 0.73);
    }
    x.restore();
    x.globalAlpha = 1;
  });
  /* Kierunek pojazdu: styczna do trasy w bieżącym położeniu. Okno +/- 24 px ekranu, przeliczone na km wg przybliżenia mapy, jest ograniczone do bieżącego odcinka, aby sąsiednie odcinki nie zaburzały kierunku. */
  const li = Math.min(c.i, n - 1),
    lo = route.sd[li],
    hi = route.sd[li + 1],
    km0 = (24 * k * 78.2715 * Math.cos(c.p.lat * DEG)) / 2 ** m.getZoom();
  let ax = cx,
    ay = cy,
    bx = cx,
    by = cy - 1;
  for (const f of [1, 0.4, 0.12, 0.03]) {
    const d = km0 * f,
      [a1, a2] = P(pointAt(Math.max(lo, c.D - d))),
      [b1, b2] = P(pointAt(Math.min(hi, c.D + d)));
    ax = a1;
    ay = a2;
    bx = b1;
    by = b2;
    if (Math.hypot(bx - ax, by - ay) > 3 * k) break;
  }
  const v = legVehicle(c.i),
    zf = clamp(route.zs[li], FIT.z + 0.3, 13),
    vs = clamp(
      Math.pow(2, 0.65 * (m.getZoom() - Math.log2(k) + (0.5 * state.pitch) / 60 - zf)),
      0.35,
      1.9,
    );
  x.save();
  x.translate(cx, cy);
  x.rotate(Math.atan2(bx - ax, -(by - ay)));
  x.scale(k * vs, k * vs);
  x.globalAlpha = 1 - c.u;
  if (c.u < 0.99) drawVehicle(x, v, t * duration());
  x.restore();
  {
    const sc = route.first.filter((e) => KSET.has(PAR(e.cc)) && tb >= e.tb),
      cnt = sc.length,
      pu = cnt ? smooth((tb - sc[cnt - 1].tb) / 0.6) : 1,
      dk = c.D < 100 ? c.D.toFixed(1).replace('.', ',') : Math.round(c.D).toLocaleString('pl-PL'),
      hx = 16 * k,
      hy = 16 * k;
    x.save();
    x.fillStyle = 'rgba(8,12,24,.86)';
    x.beginPath();
    x.roundRect(hx, hy, 190 * k, 56 * k, 10 * k);
    x.fill();
    x.textBaseline = 'alphabetic';
    x.textAlign = 'left';
    x.fillStyle = '#9fb0d0';
    x.font = `${11 * k}px ${FONT}`;
    x.fillText('Dystans', hx + 14 * k, hy + 20 * k);
    x.fillText('Państwa', hx + 130 * k, hy + 20 * k);
    x.fillStyle = '#fff';
    x.font = `700 ${20 * k}px ${FONT}`;
    x.fillText(dk + ' km', hx + 14 * k, hy + 44 * k);
    x.translate(hx + 130 * k, hy + 44 * k);
    const q = 1 + 0.25 * (1 - pu);
    x.scale(q, q);
    x.fillStyle = cnt && pu < 1 ? state.hl : '#fff';
    x.fillText(String(cnt), 0, 0);
    x.restore();
  }
  drawCountryCard(x, W, H, k, tb);
  const ta = 1 - smooth((tb - state.pin) / 0.8);
  x.textAlign = 'left';
  x.textBaseline = 'alphabetic';
  if (ta > 0) {
    x.globalAlpha = ta;
    x.font = `700 ${34 * k}px ${FONT}`;
    x.fillStyle = '#fff';
    x.lineWidth = 5 * k;
    x.strokeStyle = 'rgba(0,0,0,.5)';
    x.strokeText(state.name, 32 * k, H - 40 * k);
    x.fillText(state.name, 32 * k, H - 40 * k);
    x.globalAlpha = 1;
  }
  x.font = `${10 * k}px sans-serif`;
  x.textAlign = 'right';
  x.fillStyle = 'rgba(255,255,255,.75)';
  x.lineWidth = 3 * k;
  x.strokeStyle = 'rgba(0,0,0,.6)';
  x.strokeText(MAP_STYLES[state.map][2], W - 8 * k, H - 6 * k);
  x.fillText(MAP_STYLES[state.map][2], W - 8 * k, H - 6 * k);
}
/* Mapa podglądu, układ i pętla animacji */

const createMap = (el, o = {}) =>
  new maplibregl.Map({
    container: el,
    style: styleOf(state.map, !!o.interactive && state.perf !== 'full'),
    center: [10, 48],
    zoom: 3,
    attributionControl: false,
    interactive: false,
    fadeDuration: 0,
    maxPitch: 75,
    ...o,
  });
const previewRatio = () =>
  state.perf === 'smooth'
    ? 0.6
    : state.perf === 'bal'
      ? 0.85
      : Math.min(devicePixelRatio || 1, 1.5);
const map = createMap($('#map'), {
  interactive: true,
  pixelRatio: previewRatio(),
});
const overlay = $('#ov');
const overlayCtx = overlay.getContext('2d');
let previewWidth = 800;
let previewHeight = 450;
let progress = 0;
let playing = false;
let last = 0;
let drag = false;
let audioEl = null;
let musicBuffer = null;
let manual = false;
let ADDF = null;
let NEWI = -1;
map.dragRotate.disable();
map.touchZoomRotate.disableRotation();
map.keyboard.disableRotation();
map.on('movestart', (e) => {
  if (e.originalEvent && !manual) {
    manual = true;
    $('#recam').hidden = false;
  }
});
const resetCam = () => {
  manual = false;
  $('#recam').hidden = true;
};
$('#recam').onclick = resetCam;
map.on('style.load', () => {
  if (route) applyHighlight(map, 1);
});
function addRipple() {
  if (!ADDF) return;
  const u = (performance.now() - ADDF.t0) / 1400;
  if (u >= 1) return void (ADDF = null);
  const p = state.stops[ADDF.i];
  if (p && u > 0) {
    const q = map.project([p.lon, p.lat]);
    ripple(overlayCtx, q.x, q.y, 1, u);
  }
}
function layout() {
  const w = $('#wrap'),
    W = w.clientWidth - 32,
    H = w.clientHeight - 32;
  previewWidth = Math.max(200, Math.min(W, (H * 16) / 9));
  previewHeight = (previewWidth * 9) / 16;
  const s = $('#stage'),
    d = Math.min(devicePixelRatio || 1, 1.25);
  s.style.width = previewWidth + 'px';
  s.style.height = previewHeight + 'px';
  overlay.width = previewWidth * d;
  overlay.height = previewHeight * d;
  overlayCtx.setTransform(d, 0, 0, d, 0, 0);
  map.resize();
  if (route) fitRoute();
}
function render() {
  if (!route) {
    overlayCtx.clearRect(0, 0, previewWidth, previewHeight);
    $('#len').value = '-';
    $('#time').textContent = '0:00 / 0:00';
    return;
  }
  const c = cameraAt(progress);
  if (!manual)
    map.jumpTo({
      center: c.center,
      zoom: c.zoom,
      pitch: c.pitch,
    });
  updateHighlight(map, progress * route.base);
  overlayCtx.clearRect(0, 0, previewWidth, previewHeight);
  drawOverlay(overlayCtx, map, previewWidth, previewHeight, 1, progress, c);
  addRipple();
  if (!drag) $('#seek').value = progress * 1000;
  $('#len').value = formatTime(duration());
  $('#time').textContent = `${formatTime(progress * duration())} / ${formatTime(duration())}`;
}
function loop(ts) {
  if (playing) {
    progress += (ts - last) / 1000 / duration();
    if (progress >= 1) {
      progress = 1;
      setPlay(false);
    }
  }
  last = ts;
  const sg = [
    progress,
    map.getZoom(),
    map.getCenter().lng,
    map.getPitch(),
    previewWidth,
    route && route.base,
    ADDF ? ts | 0 : 0,
    Object.keys(flagCache).filter((q) => flagCache[q].complete).length,
    state.color,
    state.colorAir,
    state.hl,
    state.hlOn,
    state.veh,
    state.pitch,
    state.zb,
    state.anim,
    state.map,
    state.name,
    state.spd,
    state.pin,
    state.pout,
    buildToken,
  ].join('|');
  if (playing || sg !== sigL) {
    sigL = sg;
    try {
      render();
    } catch (e) {
      console.error(e);
    }
  }
  requestAnimationFrame(loop);
}
let sigL = '';
/* Dźwięki pojazdów w podglądzie. Synteza znajduje się w sfx.js i jest używana również przy eksporcie MP4. */

const sfxPlan = () =>
  route
    ? route.lg.map((o, i) => ({
        t0: o.t0 / state.spd,
        t1: o.t1 / state.spd,
        veh: route.st[i].v || route.veh,
        prev: i ? route.st[i - 1].v || route.veh : null,
      }))
    : [];
let SX = null;
let SXC = null;
function sfxStop() {
  if (SX) {
    SX.stop();
    SX = null;
  }
}
function sfxStart() {
  sfxStop();
  if (!state.sfxOn || !route || !playing) return;
  try {
    SXC = SXC || new (window.AudioContext || window.webkitAudioContext)();
    if (SXC.state === 'suspended') SXC.resume();
    SX = buildSfx(SXC, SXC.destination, sfxPlan(), {
      off: progress * duration(),
      when0: SXC.currentTime + 0.06,
      vol: state.sfxVol,
    });
  } catch (e) {
    console.warn('Dźwięki pojazdów:', e);
  }
}
const sfxRestart = () => {
  if (playing) sfxStart();
};
function setPlay(v) {
  playing = v;
  $('#play').innerHTML = v ? pauseIcon : playIcon;
  if (audioEl) {
    if (v) {
      audioEl.currentTime = progress * duration();
      audioEl.volume = state.vol;
      audioEl.play();
    } else audioEl.pause();
  }
  if (v) sfxStart();
  else sfxStop();
}
$('#play').onclick = () => {
  if (!playing) {
    resetCam();
    if (progress >= 1) progress = 0;
  }
  setPlay(!playing);
};
$('#rew').onclick = () => {
  resetCam();
  progress = 0;
  if (audioEl) audioEl.currentTime = 0;
  sfxRestart();
};
$('#seek').oninput = (e) => {
  resetCam();
  drag = true;
  progress = e.target.value / 1000;
  if (audioEl) audioEl.currentTime = progress * duration();
  sfxStop();
};
$('#seek').onchange = () => {
  drag = false;
  sfxRestart();
};
function ticks() {
  $('#ticks').innerHTML = route
    ? route.st
        .map((s, i) => `<b style="left:${(route.arr[i] / route.base) * 100}%">${esc(s.n)}</b>`)
        .join('')
    : '';
}
/* Punkty trasy, geokodowanie i pojazdy */

const changed = (keep) => {
  setPlay(false);
  if (keep !== true) resetCam();
  renderStops();
  buildRoute()
    .then(render)
    .catch((e) => console.error(e));
};
const vehicleOptions = (cur) =>
  Object.entries(VEHICLES)
    .map(([k, v]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${v.n}</option>`)
    .join('');
function renderStops() {
  const a = state.stops;
  $('#stops').innerHTML =
    a
      .map(
        (p, i) =>
          `<li class="st${i === NEWI ? ' new' : ''}"><i>${i + 1}</i><span class="fl">${FL[flagCC(p.cc)] || ''}</span><div class="nm"><b title="${esc(p.n)}">${esc(p.n)}</b><small>${esc(p.cc ? countryName(p.cc) + (TERR[p.cc] ? ' - ' + TERR[p.cc].s : '') : '')}</small></div><button data-a="up" data-i="${i}" aria-label="W górę">${upIcon}</button><button data-a="dn" data-i="${i}" aria-label="W dół">${downIcon}</button><button data-a="rm" data-i="${i}" aria-label="Usuń">${removeIcon}</button></li>` +
          (i < a.length - 1
            ? `<li class="leg"><select data-leg="${i}" aria-label="Pojazd na odcinku ${i + 1}">${vehicleOptions(p.v || state.veh)}</select></li>`
            : ''),
      )
      .join('') || '<li class="leg">Dodaj co najmniej dwa punkty.</li>';
  $('#stops .new')?.scrollIntoView({
    block: 'nearest',
  });
  NEWI = -1;
}
$('#stops').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const i = +b.dataset.i,
    a = b.dataset.a,
    s = state.stops;
  if (a === 'rm') s.splice(i, 1);
  else {
    const j = a === 'up' ? i - 1 : i + 1;
    if (j < 0 || j >= s.length) return;
    [s[i], s[j]] = [s[j], s[i]];
  }
  changed();
};
$('#stops').onchange = (e) => {
  const d = e.target.dataset.leg;
  if (d !== undefined) {
    state.stops[+d].v = e.target.value;
    changed();
  }
};
const nameOf = (x) =>
  (x.namedetails && x.namedetails['name:pl']) || x.name || x.display_name.split(', ')[0];
const nominatim = (u) =>
  fetch(
    'https://nominatim.openstreetmap.org/' +
      u +
      '&format=jsonv2&addressdetails=1&namedetails=1&accept-language=pl',
  ).then((r) => r.json());
let suggestions = [];
let gt;
async function searchPlaces(q) {
  suggestions = [];
  $('#sug').innerHTML = '<div class="mut">Szukam...</div>';
  try {
    let r = await nominatim('search?limit=8&q=' + encodeURIComponent(q));
    if (r.length < 3)
      try {
        const j = await (
            await fetch('https://photon.komoot.io/api/?limit=6&q=' + encodeURIComponent(q))
          ).json(),
          ids = j.features
            .filter((f) => f.properties.osm_id && f.properties.osm_type)
            .map((f) => f.properties.osm_type + f.properties.osm_id);
        if (ids.length) {
          await sleep(1100);
          r = r.concat(await nominatim('lookup?osm_ids=' + ids.join(',')));
        }
      } catch {}
    const seen = new Set();
    suggestions = r
      .filter((x) => {
        const k = x.osm_type[0].toUpperCase() + x.osm_id;
        return !seen.has(k) && seen.add(k);
      })
      .sort((a, b) => (b.importance || 0) - (a.importance || 0))
      .slice(0, 7);
    $('#sug').innerHTML =
      suggestions
        .map((x, i) => {
          const cc = normalizeCountry(
              +x.lat,
              +x.lon,
              ((x.address && x.address.country_code) || '').toUpperCase(),
            ),
            p = x.display_name.split(', ');
          return `<div data-i="${i}"><span class="fl">${FL[flagCC(cc)] || ''}</span><div class="nm"><b>${esc(nameOf(x))}</b><small>${esc(p.slice(1, 4).join(', '))}</small></div></div>`;
        })
        .join('') || '<div class="mut">Nie znaleziono - spróbuj innej pisowni</div>';
  } catch {
    $('#sug').innerHTML = '';
    toast('Wyszukiwarka niedostępna - sprawdź połączenie z internetem');
  }
}
function addStop(i) {
  const x = suggestions[i];
  if (!x) return;
  state.stops.push({
    n: nameOf(x),
    lat: +x.lat,
    lon: +x.lon,
    cc: normalizeCountry(
      +x.lat,
      +x.lon,
      ((x.address && x.address.country_code) || '').toUpperCase(),
    ),
  });
  $('#q').value = '';
  $('#sug').innerHTML = '';
  suggestions = [];
  NEWI = state.stops.length - 1;
  ADDF = {
    i: NEWI,
    t0: performance.now() + 800,
  };
  const q = state.stops[NEWI];
  manual = true;
  $('#recam').hidden = false;
  map.flyTo({
    center: [q.lon, q.lat],
    zoom: Math.max(map.getZoom(), 6),
    duration: 800,
  });
  $('#q').focus();
  changed(true);
}
$('#q').oninput = (e) => {
  clearTimeout(gt);
  const q = e.target.value.trim();
  if (q.length < 2) return ($('#sug').innerHTML = '');
  gt = setTimeout(() => searchPlaces(q), 450);
};
$('#q').onkeydown = async (e) => {
  if (e.key !== 'Enter') return;
  clearTimeout(gt);
  await searchPlaces(e.target.value.trim());
  addStop(0);
};
$('#sug').onclick = (e) => {
  const d = e.target.closest('[data-i]');
  if (d) addStop(+d.dataset.i);
};
document.addEventListener('click', (e) => {
  if (!e.target.closest('.add')) $('#sug').innerHTML = '';
});
function renderVehicles() {
  $('#veh').innerHTML = Object.entries(VEHICLES)
    .map(
      ([k, v]) =>
        `<button data-k="${k}" class="${k === state.veh ? 'on' : ''}">${v.icon}<span>${v.n}</span></button>`,
    )
    .join('');
}
$('#veh').onclick = (e) => {
  const b = e.target.closest('button');
  if (b) {
    state.veh = b.dataset.k;
    state.stops.forEach((s) => delete s.v);
    renderVehicles();
    changed();
  }
};
/* Ustawienia */

$('#anim').innerHTML = Object.entries(ANIM_STYLES)
  .map(([k, v]) => `<option value="${k}">${v[0]}</option>`)
  .join('');
$('#mapsel').innerHTML = Object.entries(MAP_STYLES)
  .map(([k, v]) => `<option value="${k}">${v[0]}</option>`)
  .join('');
const CONTROLS = [
  ['anim', 'anim'],
  ['mapsel', 'map'],
  ['color', 'color'],
  ['spd', 'spd', 1],
  ['hl', 'hl'],
  ['colorAir', 'colorAir'],
  ['pitch', 'pitch', 1],
  ['pin', 'pin', 1],
  ['pout', 'pout', 1],
  ['qual', 'qual'],
  ['perf', 'perf'],
  ['zb', 'zb', 1],
  ['res', 'res', 1],
  ['fps', 'fps', 1],
  ['vol', 'vol', 1],
  ['fi', 'fi', 1],
  ['fo', 'fo', 1],
  ['sfxVol', 'sfxVol', 1],
  ['mode', 'mode'],
  ['pname', 'name'],
];
const syncControls = () => {
  CONTROLS.forEach(([id, k]) => ($('#' + id).value = state[k]));
  $('#hlOn').checked = state.hlOn;
  $('#sfxOn').checked = state.sfxOn;
};
$('#hlOn').onchange = (e) => {
  state.hlOn = e.target.checked;
  if (route) applyHighlight(map, 1);
};
$('#sfxOn').onchange = (e) => {
  state.sfxOn = e.target.checked;
  if (state.sfxOn) sfxRestart();
  else sfxStop();
};
CONTROLS.forEach(([id, k, n]) =>
  $('#' + id).addEventListener('input', (e) => {
    state[k] = n ? +e.target.value : e.target.value;
    if (k === 'anim') {
      const a = ANIM_STYLES[state.anim][1];
      state.pitch = a.pitch;
      if (a.map) state.map = a.map;
      syncControls();
      map.setStyle(styleOf(state.map, state.perf !== 'full'), {
        diff: false,
      });
    }
    if (k === 'map')
      map.setStyle(styleOf(state.map, state.perf !== 'full'), {
        diff: false,
      });
    if (k === 'mode') changed();
    if (k === 'hl' && route) applyHighlight(map, 1);
    if (k === 'perf') {
      map.setPixelRatio(previewRatio());
      map.setStyle(styleOf(state.map, state.perf !== 'full'), {
        diff: false,
      });
      layout();
    }
    if ((k === 'pin' || k === 'pout') && route) buildSchedule();
    if (audioEl) audioEl.volume = state.vol;
    if (k === 'sfxVol' && SX) SX.master.gain.value = state.sfxVol;
    if (k === 'spd' || k === 'pin' || k === 'pout') sfxRestart();
  }),
);
$('#music').onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    musicBuffer = await new AudioContext().decodeAudioData(await f.arrayBuffer());
    if (audioEl) URL.revokeObjectURL(audioEl.src);
    audioEl = new Audio(URL.createObjectURL(f));
    toast('Wczytano: ' + f.name);
  } catch {
    musicBuffer = null;
    audioEl = null;
    toast('Nie udało się odczytać pliku audio (użyj MP3 lub WAV)');
  }
};
/* Projekty */

const savedProjects = () => {
  try {
    return JSON.parse(localStorage.getItem('aero.p') || '{}');
  } catch {
    return {};
  }
};
function renderProjectList() {
  const o = Object.keys(savedProjects())
    .map((k) => `<option>${esc(k)}</option>`)
    .join('');
  $('#open').innerHTML = '<option value="">Otwórz projekt...</option>' + o;
  $('#del').innerHTML = '<option value="">Usuń projekt...</option>' + o;
}
const OLD = {
  jet: 'airliner',
  heli: 'airliner',
  ship: 'ferry',
  sail: 'ferry',
};
const vid = (v) => OLD[v] || v;
function load(o) {
  if (!o || !Array.isArray(o.stops)) return toast('Nieprawidłowy plik projektu');
  setPlay(false);
  Object.assign(state, o);
  state.veh = vid(state.veh);
  state.stops.forEach((p) => (p.cc = normalizeCountry(p.lat, p.lon, p.cc)));
  state.stops.forEach((p) => {
    if (p.v) p.v = vid(p.v);
  });
  if (!ANIM_STYLES[state.anim]) state.anim = 'cinema';
  if (!MAP_STYLES[state.map]) state.map = 'dark';
  syncControls();
  map.setStyle(styleOf(state.map, state.perf !== 'full'), {
    diff: false,
  });
  renderVehicles();
  progress = 0;
  ADDF = null;
  resetCam();
  changed();
}
$('#save').onclick = () => {
  const p = savedProjects();
  p[state.name] = JSON.parse(JSON.stringify(state));
  try {
    localStorage.setItem('aero.p', JSON.stringify(p));
    renderProjectList();
    toast(`Zapisano projekt "${state.name}"`);
  } catch {
    toast('Nie udało się zapisać projektu w przeglądarce');
  }
};
$('#open').onchange = (e) => {
  const p = savedProjects()[e.target.value];
  if (p) load(p);
  e.target.value = '';
};
$('#jexp').onclick = () =>
  download(
    new Blob([JSON.stringify(state, null, 2)], {
      type: 'application/json',
    }),
    state.name + '.json',
  );
$('#jimp').onclick = () => $('#jfile').click();
$('#jfile').onchange = async (e) => {
  try {
    load(JSON.parse(await e.target.files[0].text()));
  } catch {
    toast('Nie udało się wczytać pliku JSON');
  }
  e.target.value = '';
};
/* Eksport MP4: każda klatka jest renderowana na podstawie czasu t, niezależnie od podglądu */

let busy = false;
let cancel = false;
const setProgress = (p, s) => {
  $('#bar').style.width = p * 100 + '%';
  $('#status').textContent = s;
};
const idle = (m) =>
  new Promise((r) => {
    const h = setTimeout(r, 4000);
    m.once('idle', () => {
      clearTimeout(h);
      r();
    });
    m.triggerRepaint();
  });
/* Ścieżka dźwiękowa eksportu: muzyka i dźwięki pojazdów ze wspólnym wejściem i wyjściem (fade) */

async function mixAudio() {
  const sr = 48000,
    o = new OfflineAudioContext(2, Math.ceil(duration() * sr), sr),
    g = o.createGain(),
    fi = Math.min(state.fi, duration() / 2),
    fo = Math.min(state.fo, duration() / 2);
  g.gain.setValueAtTime(fi ? 0 : 1, 0);
  if (fi) g.gain.linearRampToValueAtTime(1, fi);
  g.gain.setValueAtTime(1, duration() - fo);
  g.gain.linearRampToValueAtTime(fo ? 0 : 1, duration());
  g.connect(o.destination);
  if (musicBuffer) {
    const s = o.createBufferSource(),
      m = o.createGain();
    s.buffer = musicBuffer;
    s.loop = true;
    m.gain.value = state.vol;
    s.connect(m).connect(g);
    s.start();
  }
  if (state.sfxOn && route)
    buildSfx(o, g, sfxPlan(), {
      vol: state.sfxVol,
    });
  return o.startRendering();
}
async function exportMP4() {
  if (busy) return;
  if (!route) return toast('Dodaj co najmniej dwa punkty trasy');
  if (!window.VideoEncoder)
    return toast('Ta przeglądarka nie obsługuje WebCodecs - użyj Chrome, Edge lub Safari 16.4+');
  const H = state.res,
    W = Math.round((H * 16) / 9 / 2) * 2,
    fps = state.fps,
    N = Math.max(2, Math.round(duration() * fps)),
    bitrate = Math.round(
      W *
        H *
        fps *
        ({
          std: 0.08,
          hi: 0.15,
          max: 0.25,
        }[state.qual] || 0.15),
    );
  if (
    !(await canEncodeVideo('avc', {
      width: W,
      height: H,
      bitrate,
    }))
  )
    return toast(`Sprzęt nie obsługuje kodowania H.264 w ${W}x${H} - wybierz niższą rozdzielczość`);
  busy = true;
  cancel = false;
  setPlay(false);
  document.body.classList.add('exporting');
  $('#export').disabled = true;
  $('#cancel').hidden = false;
  let host, em, out;
  try {
    setProgress(0, 'Przygotowanie...');
    out = new Output({
      format: new Mp4OutputFormat({
        fastStart: 'in-memory',
      }),
      target: new BufferTarget(),
    });
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const x = cv.getContext('2d'),
      vs = new CanvasSource(cv, {
        codec: 'avc',
        bitrate,
        keyFrameInterval: 2,
      });
    out.addVideoTrack(vs, {
      frameRate: fps,
    });
    let ab = null,
      as = null;
    if (musicBuffer || state.sfxOn) {
      try {
        ab = await mixAudio();
        if (
          !(await canEncodeAudio('aac', {
            numberOfChannels: 2,
            sampleRate: 48000,
            bitrate: 128000,
          }))
        )
          throw 0;
        as = new AudioBufferSource({
          codec: 'aac',
          bitrate: 128000,
        });
        out.addAudioTrack(as);
      } catch {
        ab = null;
        as = null;
        toast('Kodowanie dźwięku AAC niedostępne - eksport bez dźwięku');
      }
    }
    await out.start();
    host = document.createElement('div');
    host.style.cssText = `position:fixed;left:-99999px;top:0;width:${W}px;height:${H}px`;
    document.body.append(host);
    em = createMap(host, {
      preserveDrawingBuffer: true,
      pixelRatio: 1,
    });
    await new Promise((r) => em.once('load', r));
    applyHighlight(em, W / previewWidth);
    await Promise.all(
      [...new Set([...route.st.map((s) => s.cc), ...route.ev.map((e) => e.cc)])].map(flagReady),
    );
    const sh = Math.log2(W / previewWidth),
      t0 = performance.now();
    for (let i = 0; i < N && !cancel; i++) {
      const t = i / (N - 1),
        c = cameraAt(t);
      em.jumpTo({
        center: c.center,
        zoom: c.zoom + sh,
        pitch: c.pitch,
      });
      updateHighlight(em, t * route.base);
      em.redraw();
      if (state.map === 'dark' || !em.areTilesLoaded()) await idle(em);
      x.drawImage(em.getCanvas(), 0, 0, W, H);
      drawOverlay(x, em, W, H, W / previewWidth, t, c);
      await vs.add(i / fps, 1 / fps);
      const el = (performance.now() - t0) / 1000;
      setProgress(
        (i / N) * 0.94,
        `Klatka ${i + 1}/${N} - pozostało ok. ${formatTime((el / (i + 1)) * (N - i - 1))}`,
      );
    }
    if (cancel) {
      await out.cancel();
      setProgress(0, 'Eksport anulowany');
      return;
    }
    vs.close();
    if (as) {
      setProgress(0.95, 'Dźwięk...');
      await as.add(ab);
      as.close();
    }
    setProgress(0.97, 'Kończenie pliku...');
    await out.finalize();
    const blob = new Blob([out.target.buffer], {
      type: 'video/mp4',
    });
    if (!blob.size) throw new Error('Pusty plik');
    download(blob, state.name + '.mp4');
    setProgress(1, `Gotowe: ${(blob.size / 1048576).toFixed(1)} MB`);
    toast('Plik MP4 został zapisany');
  } catch (e) {
    console.error(e);
    try {
      if (out && out.state !== 'finalized' && out.state !== 'canceled') await out.cancel();
    } catch {}
    setProgress(0, 'Błąd eksportu');
    toast('Eksport nie powiódł się: ' + (e.message || e));
  } finally {
    em && em.remove();
    host && host.remove();
    busy = false;
    document.body.classList.remove('exporting');
    $('#export').disabled = false;
    $('#cancel').hidden = true;
  }
}
$('#export').onclick = exportMP4;
$('#cancel').onclick = () => (cancel = true);
$('#new').onclick = () => {
  if (confirm('Zacząć nowy projekt? Niezapisane zmiany zostaną utracone.'))
    load({
      name: 'Nowy projekt',
      stops: [],
    });
};
$('#del').onchange = (e) => {
  const k = e.target.value;
  e.target.value = '';
  if (k && confirm(`Usunąć zapisany projekt "${k}"?`)) {
    const p = savedProjects();
    delete p[k];
    try {
      localStorage.setItem('aero.p', JSON.stringify(p));
    } catch {}
    renderProjectList();
    toast('Usunięto projekt');
  }
};
/* Start aplikacji */

new ResizeObserver(() => {
  layout();
  render();
}).observe($('#wrap'));
syncControls();
renderProjectList();
renderVehicles();
layout();
changed();
requestAnimationFrame(loop);

document.addEventListener('click', (e) => {
  const menu = $('#menu');
  if (!e.target.closest('#menu summary, #open, #del')) menu.open = false;
});
