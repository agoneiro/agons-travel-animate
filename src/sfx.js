/* Dźwięki pojazdów syntezowane w Web Audio, bez plików audio. Ta sama funkcja buduje dźwięk w podglądzie (AudioContext) i w eksporcie MP4 (OfflineAudioContext). Czas w parametrze legs jest podany w sekundach rzeczywistych, z uwzględnieniem prędkości. Format: legs = [{t0, t1, veh, prev}], gdzie veh to pojazd na odcinku, a prev to pojazd z poprzedniego odcinka. */
const TAU = Math.PI * 2;
const rng = (s) => () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
/* Znormalizowana prędkość w obrębie odcinka (s od 0 do 1), ta sama krzywa co przy animacji w main.js */
const spd = (s) => (0.4 + 3.6 * s * (1 - s)) / 1.3;
const lp1 = (fc, sr) => {
  const a = 1 - Math.exp((-TAU * fc) / sr);
  let y = 0;
  return (x) => (y += a * (x - y));
};

function noiseBuf(ctx, kind, seed, sec = 4) {
  const sr = ctx.sampleRate,
    n = (sr * sec) | 0,
    f = Math.min(4000, n >> 2),
    x = new Float32Array(n + f),
    r = rng(seed);
  let b0 = 0,
    b1 = 0,
    b2 = 0,
    b3 = 0,
    b4 = 0,
    b5 = 0,
    b6 = 0,
    l = 0;
  for (let i = 0; i < n + f; i++) {
    const w = r() * 2 - 1;
    if (kind === 'white') x[i] = w * 0.5;
    else if (kind === 'pink') {
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      x[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    } else {
      l = (l + 0.02 * w) / 1.02;
      x[i] = l * 3.5;
    }
  }
  const b = ctx.createBuffer(1, n, sr),
    d = b.getChannelData(0);
  for (let i = 0; i < n; i++)
    d[i] =
      i < f
        ? x[i] * (i / f) + x[n + i] * (1 - i / f)
        : x[i]; /* Połączenie końca próbki z początkiem, aby pętla nie trzaskała */
  return b;
}
function sample(ctx, dur, fn, peak) {
  const sr = ctx.sampleRate,
    n = Math.ceil(dur * sr),
    b = ctx.createBuffer(1, n, sr),
    d = b.getChannelData(0);
  let m = 1e-9;
  for (let i = 0; i < n; i++) {
    const v = fn(i / sr);
    d[i] = v;
    if (Math.abs(v) > m) m = Math.abs(v);
  }
  const k = peak / m;
  for (let i = 0; i < n; i++) d[i] *= k;
  return b;
}

/* Próbki jednorazowe */
const chuffBuf = (ctx, seed, peak) => {
  const sr = ctx.sampleRate,
    r = rng(seed),
    a = lp1(2400, sr),
    b = lp1(420, sr);
  return sample(
    ctx,
    0.24,
    (t) => {
      const w = r() * 2 - 1,
        band = a(w) - b(w),
        en = (1 - Math.exp(-t / 0.003)) * Math.exp(-t / 0.055),
        th = Math.sin(TAU * (46 + 46 * Math.exp(-t / 0.025)) * t) * Math.exp(-t / 0.07);
      return band * 3 * en + th * 0.9;
    },
    peak,
  );
};
const clatBuf = (ctx, seed, peak) => {
  const sr = ctx.sampleRate,
    r = rng(seed),
    a = lp1(1400, sr);
  return sample(
    ctx,
    0.17,
    (t) => {
      const w = r() * 2 - 1,
        hp = w - a(w),
        t2 = t - 0.075,
        e = Math.exp(-t / 0.007) + (t2 > 0 ? 0.8 * Math.exp(-t2 / 0.007) : 0);
      return hp * e + Math.sin(TAU * 190 * t) * Math.exp(-t / 0.012) * 0.35;
    },
    peak,
  );
};
const whistleBuf = (ctx, peak) => {
  const sr = ctx.sampleRate,
    r = rng(3),
    a = lp1(3000, sr),
    ph = (f, t) => TAU * f * t + ((f * 0.006) / 5.5) * Math.sin(TAU * 5.5 * t);
  return sample(
    ctx,
    0.95,
    (t) => {
      const s =
          Math.sin(ph(466, t)) +
          0.55 * Math.sin(ph(587, t)) +
          0.25 * Math.sin(ph(932, t)) +
          0.12 * a(r() * 2 - 1),
        env = (1 - Math.exp(-t / 0.04)) * (t < 0.55 ? 1 : Math.exp(-(t - 0.55) / 0.14));
      return s * env;
    },
    peak,
  );
};
const hornBuf = (ctx, peak) => {
  const sr = ctx.sampleRate,
    l = lp1(750, sr);
  return sample(
    ctx,
    1.7,
    (t) => {
      let s = 0;
      for (const [f, g] of [
        [82.4, 1],
        [110, 0.9],
      ])
        for (let h = 1; h <= 7; h++) s += (Math.sin(TAU * f * h * t) * g) / h;
      const env = (1 - Math.exp(-t / 0.09)) * (t < 1.05 ? 1 : Math.exp(-(t - 1.05) / 0.22));
      return l(s) * env;
    },
    peak,
  );
};
const stepBuf = (ctx, seed, fc, peak) => {
  const sr = ctx.sampleRate,
    r = rng(seed),
    a = lp1(fc, sr);
  return sample(
    ctx,
    0.16,
    (t) => {
      const w = r() * 2 - 1;
      return (
        a(w) * 3 * Math.exp(-t / 0.03) * (1 - Math.exp(-t / 0.002)) +
        Math.sin(TAU * (70 + 60 * Math.exp(-t / 0.03)) * t) * Math.exp(-t / 0.05) * 0.5
      );
    },
    peak,
  );
};

/* Momenty zdarzeń cyklicznych (stuk, krok), rytm proporcjonalny do prędkości pojazdu */
function pulses(L, rate, ph = 0.6) {
  const d = L.t1 - L.t0,
    N = 160,
    o = [];
  for (let k = 0; k < N; k++) {
    const dph = (rate(spd((k + 0.5) / N)) * d) / N,
      p0 = ph;
    ph += dph;
    if (Math.floor(ph) > Math.floor(p0)) o.push(L.t0 + ((k + (Math.floor(ph) - p0) / dph) / N) * d);
  }
  return o;
}

/* Parametry silników spalinowych: f0/f1 to częstotliwość zapłonów przy małej i dużej prędkości [Hz], lp0/lp1 to filtr (jasność), tire to szum opon i wiatru */
const ENG = {
  car: { f0: 32, f1: 112, lp0: 560, lp1: 1700, tire: 0.16, wave: 'sawtooth' },
  camper: { f0: 27, f1: 92, lp0: 480, lp1: 1400, tire: 0.18, wave: 'sawtooth' },
  bus: { f0: 21, f1: 66, lp0: 380, lp1: 1000, tire: 0.2, wave: 'sawtooth', rattle: 1 },
  moto: { f0: 52, f1: 190, lp0: 800, lp1: 2800, tire: 0.2, wave: 'sawtooth', buzz: 1 },
};
/* Wyrównanie głośności poszczególnych pojazdów */
const TRIM = {
  car: 0.46,
  camper: 0.46,
  bus: 0.49,
  moto: 0.5,
  train: 0.95,
  walk: 1.15,
  ferry: 0.59,
  airliner: 0.95,
};

export function buildSfx(ctx, dest, legs, o = {}) {
  const off = o.off || 0,
    when0 = o.when0 || 0,
    live = [];
  const master = ctx.createGain();
  master.gain.value = o.vol == null ? 1 : o.vol;
  /* Miękki limiter (tanh) chroni przed przesterowaniem, a przy normalnych poziomach działa liniowo */
  const lim = ctx.createWaveShaper(),
    cv = new Float32Array(2049);
  for (let i = 0; i < cv.length; i++) cv[i] = Math.tanh((i / 1024 - 1) * 1.5) / 1.5;
  lim.curve = cv;
  lim.oversample = '2x';
  master.connect(lim);
  lim.connect(dest);
  const at = (t) => when0 + t - off,
    atc = (t) => Math.max(at(t), when0);
  /* Generatory każdego odcinka działają tylko w jego oknie czasowym, więc eksport długiej trasy nie przelicza niesłyszalnych dźwięków */
  let win = [0, 0];
  const keep = (s) => {
    live.push(s);
    s.onended = () => {
      const i = live.indexOf(s);
      if (i >= 0) live.splice(i, 1);
    };
  };
  const reg = (s, offset) => {
    s.start(atc(win[0]), offset || 0);
    s.stop(Math.max(atc(win[1]), when0 + 0.01));
    keep(s);
    return s;
  };
  const G = (v = 1) => {
    const g = ctx.createGain();
    g.gain.value = v;
    return g;
  };
  const OSC = (type, f) => {
    const s = ctx.createOscillator();
    s.type = type;
    s.frequency.value = f;
    reg(s);
    return s;
  };
  const F = (type, f, q = 0.7) => {
    const n = ctx.createBiquadFilter();
    n.type = type;
    n.frequency.value = f;
    n.Q.value = q;
    return n;
  };
  const NB = {},
    NS = (kind, seed) => {
      const b =
          NB[kind] ||
          (NB[kind] = noiseBuf(ctx, kind, kind === 'white' ? 11 : kind === 'pink' ? 23 : 37)),
        s = ctx.createBufferSource();
      s.buffer = b;
      s.loop = true;
      reg(s, (seed * 0.731) % 3.5);
      return s;
    };
  const EB = {},
    eb = (k, f) => EB[k] || (EB[k] = f()); /* Próbki jednorazowe, liczone raz na kontekst */
  /* Automatyzacja parametru: pts = [[t, v], ...] z rosnącym t (czas planu). Działa także przy starcie w środku osi czasu (off > 0). */
  const autom = (p, pts) => {
    if (!pts.length) return;
    let v0 = pts[0][1];
    for (let i = 0; i < pts.length; i++) {
      if (pts[i][0] <= off) v0 = pts[i][1];
      else {
        if (i > 0) {
          const a = pts[i - 1],
            b = pts[i];
          v0 = a[1] + ((b[1] - a[1]) * (off - a[0])) / (b[0] - a[0]);
        }
        break;
      }
    }
    p.setValueAtTime(v0, when0);
    for (const [t, v] of pts) if (t > off) p.linearRampToValueAtTime(v, at(t));
  };
  const play = (buf, t, g = 1, rate = 1, dst) => {
    if (t < off - 0.02) return;
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = rate;
    const gg = G(g);
    s.connect(gg).connect(dst);
    s.start(atc(t));
    keep(s);
  };

  function voice(L) {
    const k = L.veh;
    win = [L.t0 - 0.15, L.t1 + 0.3];
    const pres = G(0),
      out = G(TRIM[k] == null ? 1 : TRIM[k]),
      tune = [];
    pres.connect(out);
    out.connect(master);
    let ev = null;
    const T = (param, fn) => tune.push([param, fn]),
      E = ENG[k];
    if (E) {
      /* Samochód, kamper, autobus i motocykl: silnik i szum opon */
      const lp = F('lowpass', E.lp0, 1.1),
        a = OSC(E.wave, E.f0),
        b = OSC('square', E.f0 / 2),
        ga = G(0.55),
        gb = G(E.buzz ? 0.15 : 0.3);
      a.connect(ga).connect(lp);
      b.connect(gb).connect(lp);
      lp.connect(pres);
      const wob = OSC('sine', 0.8),
        wg = G(E.f0 * 0.025);
      wob.connect(wg);
      wg.connect(a.frequency);
      wg.connect(b.frequency); /* Lekkie wahania obrotów */
      const tg = G(0),
        tf = F('lowpass', 900, 0.5);
      NS('pink', 1).connect(tf).connect(tg).connect(pres);
      T(a.frequency, (s) => E.f0 + (E.f1 - E.f0) * s);
      T(b.frequency, (s) => (E.f0 + (E.f1 - E.f0) * s) / 2);
      T(lp.frequency, (s) => E.lp0 + (E.lp1 - E.lp0) * s);
      T(tg.gain, (s) => E.tire * (0.25 + 0.75 * s));
      if (E.rattle) {
        /* Klekot diesla */
        const rg = G(0),
          rf = F('bandpass', 1800, 1.2),
          rl = OSC('square', E.f0),
          lg = G(0.12);
        NS('white', 2).connect(rf).connect(rg).connect(pres);
        rl.connect(lg).connect(rg.gain);
        T(rl.frequency, (s) => E.f0 + (E.f1 - E.f0) * s);
        T(rg.gain, (s) => 0.1 + 0.12 * s);
      }
    } else if (k === 'train') {
      /* Pociąg: stukot pary, kół i dudnienie */
      const rf = F('lowpass', 150, 0.7),
        rg = G(0.3);
      NS('brown', 3).connect(rf).connect(rg).connect(pres);
      T(rg.gain, (s) => 0.2 + 0.25 * s);
      const hf = F('bandpass', 1300, 0.8),
        hg = G(0);
      NS('pink', 4).connect(hf).connect(hg).connect(pres);
      T(hg.gain, (s) => 0.01 + 0.03 * s);
      const ch = eb('ch', () => [
          chuffBuf(ctx, 5, 0.9),
          chuffBuf(ctx, 6, 0.6),
          chuffBuf(ctx, 7, 0.6),
          chuffBuf(ctx, 8, 0.6),
        ]),
        cl = eb('cl', () => [clatBuf(ctx, 9, 0.3), clatBuf(ctx, 10, 0.3)]),
        wh = eb('wh', () => whistleBuf(ctx, 0.3));
      ev = () => {
        const r = rng(Math.floor(L.t0 * 100) + 1);
        pulses(L, (s) => 2.4 + 3.2 * s).forEach((t, i) =>
          play(ch[i % 4], t, i % 4 ? 0.75 : 1, 0.94 + 0.12 * r(), pres),
        );
        pulses(L, (s) => 3.4 + 3 * s, 0.2).forEach((t, i) =>
          play(cl[i & 1], t, 0.4, 0.97 + 0.06 * r(), pres),
        );
        if (L.prev !== 'train') play(wh, L.t0 + 0.1, 1, 1, out);
      };
    } else if (k === 'ferry') {
      /* Prom: silnik okrętowy, fale i róg */
      const rf = F('lowpass', 110, 0.7),
        rg = G(0.55);
      NS('brown', 5).connect(rf).connect(rg).connect(pres);
      const th = OSC('sawtooth', 30),
        tf = F('lowpass', 330, 0.8),
        tg = G(0.45),
        am = OSC('sine', 4.5),
        ad = G(0.35);
      th.connect(tf).connect(tg).connect(pres);
      am.connect(ad).connect(tg.gain);
      T(th.frequency, (s) => 29 + 9 * s);
      T(am.frequency, (s) => 4 + 3.5 * s);
      const wf = F('bandpass', 600, 0.5),
        wg = G(0),
        w1 = OSC('sine', 0.28),
        w1g = G(0.1),
        w2 = OSC('sine', 0.9),
        w2g = G(0.05);
      NS('pink', 6).connect(wf).connect(wg).connect(pres);
      w1.connect(w1g).connect(wg.gain);
      w2.connect(w2g).connect(wg.gain);
      T(wg.gain, (s) => 0.2 + 0.3 * s);
      const sf = F('highpass', 2600, 0.7),
        sg = G(0);
      NS('white', 7).connect(sf).connect(sg).connect(pres);
      T(sg.gain, (s) => 0.02 + 0.06 * s);
      const hb = eb('hb', () => hornBuf(ctx, 0.55));
      ev = () => {
        if (L.prev !== 'ferry') play(hb, L.t0 + 0.05, 1, 1, out);
      };
    } else if (k === 'airliner') {
      /* Samolot: szum strumienia i turbina */
      const w1 = F('bandpass', 800, 0.5),
        g1 = G(0.5),
        w2 = F('lowpass', 520, 0.7),
        g2 = G(0.45),
        rf = F('lowpass', 150, 0.7),
        rg = G(0.9);
      NS('white', 8).connect(w1).connect(g1).connect(pres);
      NS('white', 9).connect(w2).connect(g2).connect(pres);
      NS('brown', 10).connect(rf).connect(rg).connect(pres);
      const sw = OSC('sine', 0.35),
        swg = G(0.15);
      sw.connect(swg).connect(g1.gain);
      T(w1.frequency, (s) => 700 + 900 * s);
      T(g1.gain, (s) => 0.3 + 0.25 * s);
      const t1 = OSC('sine', 1100),
        t2 = OSC('sine', 2200),
        tg1 = G(0.02),
        tg2 = G(0.008);
      t1.connect(tg1).connect(pres);
      t2.connect(tg2).connect(pres);
      T(t1.frequency, (s) => 1050 + 350 * s);
      T(t2.frequency, (s) => 2100 + 700 * s);
    } else if (k === 'walk') {
      /* Pieszo: kroki */
      const sb = eb('sb', () => [stepBuf(ctx, 11, 650, 0.7), stepBuf(ctx, 12, 820, 0.7)]),
        cf = F('lowpass', 900, 0.6),
        cg = G(0);
      NS('pink', 12).connect(cf).connect(cg).connect(pres);
      T(cg.gain, (s) => 0.01 + 0.03 * s);
      ev = () => {
        const r = rng(Math.floor(L.t0 * 100) + 7);
        pulses(L, (s) => 1.7 + 0.6 * s).forEach((t, i) =>
          play(sb[i & 1], t, 0.9 + 0.2 * r(), 0.95 + 0.1 * r(), pres),
        );
      };
    }
    /* Obwiednia wejścia i wyjścia z odcinka oraz parametry zależne od prędkości */
    const d = L.t1 - L.t0,
      fi = Math.min(0.45, d * 0.3),
      fo = Math.min(0.4, d * 0.3);
    autom(pres.gain, [
      [L.t0 - 0.1, 0],
      [L.t0 - 0.1 + fi, 1],
      [L.t1 - fo, 1],
      [L.t1 + 0.2, 0],
    ]);
    for (const [p, fn] of tune) {
      const pts = [];
      for (let q = 0; q <= 12; q++) {
        const s = q / 12;
        pts.push([L.t0 + s * d, fn(spd(s))]);
      }
      autom(p, pts);
    }
    if (ev) ev();
  }
  /* Odcinki są budowane z kilkusekundowym wyprzedzeniem, ponieważ węzły przyszłych odcinków obciążałyby graf audio (czas renderu rósłby kwadratowo). Eksport wstrzymuje i wznawia kontekst co 10 s, a podgląd korzysta z timera. */
  const todo = legs.filter((l) => l.t1 > off).sort((a, b) => a.t0 - b.t0);
  let qi = 0,
    timer = 0;
  const ensure = (upTo) => {
    while (qi < todo.length && todo[qi].t0 - 0.5 <= upTo) voice(todo[qi++]);
  };
  ensure(off + 12);
  if (typeof ctx.startRendering === 'function') {
    const total = ctx.length / ctx.sampleRate;
    for (let t = 10; t < total; t += 10)
      ctx.suspend(t).then(() => {
        ensure(t + 24);
        ctx.resume();
      });
  } else timer = setInterval(() => ensure(off + (ctx.currentTime - when0) + 12), 400);
  return {
    master,
    stop() {
      clearInterval(timer);
      qi = todo.length;
      for (const s of live.slice())
        try {
          s.stop();
        } catch {}
      live.length = 0;
      try {
        master.disconnect();
      } catch {}
      try {
        lim.disconnect();
      } catch {}
    },
  };
}
