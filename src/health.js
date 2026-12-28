// Salud del auto: avisos de cambio respecto del propio auto.
// Cálculo puro, sin interfaz: se prueba con Node (src/test_health.js) y se incrusta en index.html.
// Origen de cada número y de cada umbral: informe ODBPred, sección "Foxio Car Diagnostics: plan de Salud del auto".
const SALUD = (() => {
  // PIDs del modo 01 que usa, por su identificador en la app
  const PIDS = { '05': 'ect', '0C': 'rpm', '0B': 'map', '11': 'thr', '10': 'maf', '07': 'ltft', '06': 'stft', '0D': 'spd' };
  const NUM = {
    mezcla: { name: 'Corrección de mezcla', unit: 'puntos', k: 2.5, floor: 0.5 },
    temp: { name: 'Temperatura de régimen', unit: '°C', k: 2.0, floor: 1.0 },
    presion: { name: 'Presión de admisión', unit: '%', k: 3.5, floor: 1.0 },
    caudal: { name: 'Caudal de aire', unit: '%', k: 2.7, floor: 1.0 }
  };
  const KEYS = Object.keys(NUM);
  const W = 20, WMIN = 5, NFIT = 5, MIN_TRIP_MIN = 10, STALE_S = 30;
  const LIM = { tempMin: 82, mezcla: [-7.6, 11.0] };
  const MODEL = { presion: ['map', ['rpm', 'thr']], caudal: ['maf', ['rpm', 'map']] };

  const median = (a) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const madSd = (a, floor) => { const m = median(a); return Math.max(1.4826 * median(a.map((x) => Math.abs(x - m))), floor); };
  const ok = (x) => x != null && Number.isFinite(x);

  // ---- 1. Lecturas sueltas -> tabla por segundo, con el último valor conocido (vence a los 30 s)
  function toTable(rows) {
    const out = [], last = {}, seen = {};
    if (!rows.length) return out;
    const sorted = [...rows].sort((a, b) => a.t - b.t);
    const t0 = Math.floor(sorted[0].t / 1000);
    let i = 0;
    const tEnd = Math.floor(sorted[sorted.length - 1].t / 1000);
    for (let sec = t0; sec <= tEnd; sec++) {
      const acc = {};
      while (i < sorted.length && Math.floor(sorted[i].t / 1000) === sec) {
        const r = sorted[i++], c = PIDS[r.id];
        if (c && ok(r.v)) (acc[c] = acc[c] || []).push(r.v);
      }
      for (const c in acc) { last[c] = acc[c].reduce((a, b) => a + b, 0) / acc[c].length; seen[c] = sec; }
      const row = { s: sec - t0 };
      for (const c of Object.values(PIDS)) row[c] = c in last && sec - seen[c] <= STALE_S ? last[c] : null;
      out.push(row);
    }
    return out;
  }

  // ---- 2. Resumen de un viaje: los cuatro números y los puntos para ajustar el modelo propio
  function summary(tab) {
    if (!tab.length) return { dur: 0 };
    const s0 = tab[0].s, dur = (tab[tab.length - 1].s - s0) / 60;
    const out = { dur, mezcla: null, temp: null, pts: {} };
    const lt = tab.filter((r) => ok(r.ltft)).map((r) => r.ltft);
    if (lt.length >= 60) out.mezcla = lt.reduce((a, b) => a + b, 0) / lt.length;
    if (dur >= 30) { const late = tab.filter((r) => r.s - s0 >= 900 && ok(r.ect)).map((r) => r.ect); if (late.length >= 20) out.temp = median(late); }
    for (const key in MODEL) {
      const [tg, use] = MODEL[key], need = [tg, ...use];
      const w = tab.filter((r) => ok(r.rpm) && ok(r.ect) && r.rpm > 500 && r.ect >= 70 && need.every((c) => ok(r[c]) && r[c] > (c === 'map' ? 5 : 0)));
      if (dur >= MIN_TRIP_MIN && w.length >= 40) out.pts[key] = w.map((r) => need.map((c) => r[c]));
    }
    return out;
  }

  // ---- 3. Modelo propio de presión y caudal: ridge sobre logaritmos (igual que el informe)
  function feats(L) {
    const n = L[0].length, cols = [new Array(n).fill(1)];
    for (const v of L) { cols.push(v); cols.push(v.map((x) => x * x)); }
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) cols.push(L[i].map((x, r) => x * L[j][r]));
    return cols;
  }
  function solve(A, b) {
    const n = b.length, M = A.map((r, i) => [...r, b[i]]);
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = 0; r < n; r++) { if (r === c) continue; const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
    }
    return M.map((r, i) => r[n] / r[i]);
  }
  function fit(points, lam = 1e-3) {
    const logs = points[0].map((_, j) => points.map((p) => Math.log(p[j])));
    const y = logs[0], cols = feats(logs.slice(1)), n = y.length, k = cols.length;
    const mu = cols.map((c) => c.reduce((a, b) => a + b, 0) / n);
    const sd = cols.map((c, j) => { const s = Math.sqrt(c.reduce((a, b) => a + (b - mu[j]) ** 2, 0) / n); return s === 0 ? 1 : s; });
    const Z = cols.map((c, j) => (j === 0 ? c.map(() => 1) : c.map((x) => (x - mu[j]) / sd[j])));
    const A = [], b = [];
    for (let i = 0; i < k; i++) {
      A.push([]); for (let j = 0; j < k; j++) { let s = 0; for (let r = 0; r < n; r++) s += Z[i][r] * Z[j][r]; A[i].push(s + (i === j ? lam * n : 0)); }
      let s = 0; for (let r = 0; r < n; r++) s += Z[i][r] * y[r]; b.push(s);
    }
    return { mu, sd, beta: solve(A, b) };
  }
  function residual(m, points) {
    const logs = points[0].map((_, j) => points.map((p) => Math.log(p[j])));
    const cols = feats(logs.slice(1));
    return median(logs[0].map((y, r) => { let p = m.beta[0]; for (let j = 1; j < cols.length; j++) p += m.beta[j] * (cols[j][r] - m.mu[j]) / m.sd[j]; return (y - p) * 100; }));
  }

  // ---- 4. Historia de un auto
  const newState = () => ({ v: 1, trips: [], fit: { presion: { buf: [], m: null }, caudal: { buf: [], m: null } }, events: [], info: {} });
  function thin(pts, max) { if (pts.length <= max) return pts; const st = pts.length / max, o = []; for (let i = 0; i < max; i++) o.push(pts[Math.floor(i * st)]); return o; }
  function addTrip(st, tab, t, maxFitPts = 400) {
    const sm = summary(tab);
    if (!(sm.dur >= MIN_TRIP_MIN)) return null;
    const trip = { t, dur: +sm.dur.toFixed(1), mezcla: sm.mezcla, temp: sm.temp, presion: null, caudal: null, ajuste: [] };
    for (const key in MODEL) {
      const pts = sm.pts[key], f = st.fit[key];
      if (!pts) continue;
      if (!f.m) {
        f.buf.push(thin(pts, maxFitPts)); trip.ajuste.push(key);
        if (f.buf.length === NFIT) { f.m = fit([].concat(...f.buf)); f.buf = []; }
        continue;
      }
      trip[key] = residual(f.m, pts);
    }
    st.trips.push(trip);
    return trip;
  }
  // ¿Este viaje ya se tuvo en cuenta? Está en la historia, quedó en un caso, o es anterior al último arreglo
  const counted = (st, t) => st.trips.some((x) => x.t === t) || st.events.some((e) => e.t >= t || (e.antes || []).some((x) => x.t === t));
  // Motor en marcha en al menos la mitad de lo leído: descarta ratos con sólo el contacto puesto.
  // Sólo mira los segundos con lectura: si el teléfono pausó la app en el medio, ese hueco no dice que el motor estuviera parado.
  const running = (tab) => { const k = tab.filter((r) => ok(r.rpm)); return k.length > 0 && k.filter((r) => r.rpm > 500).length >= k.length / 2; };
  // Evento declarado por el usuario (service, reparación): guarda el caso y reinicia la referencia
  function addEvent(st, ev) {
    st.events.push(Object.assign({ antes: st.trips.slice(-40) }, ev));
    st.trips = []; st.fit = newState().fit;
  }

  // ---- 5. Decisión
  function readyAt(x, floor, nmin = 10, nmax = 40, a = 0.25) {
    for (let n = nmin; n <= Math.min(nmax, x.length); n++) {
      const s1 = madSd(x.slice(0, n), floor), s0 = madSd(x.slice(0, n - 5), floor);
      if (Math.abs(median(x.slice(0, n)) - median(x.slice(0, n - 5))) <= a * s1 && s1 / s0 >= 0.8 && s1 / s0 <= 1.25) return n;
    }
    return x.length >= nmax ? nmax : null;
  }
  function zSeries(x, floor) {
    const z = x.map(() => null);
    for (let i = WMIN; i < x.length; i++) { const h = x.slice(Math.max(0, i - W), i); z[i] = (x[i] - median(h)) / madSd(h, floor); }
    return z;
  }
  const flagAt = (z, k, i) => z.slice(Math.max(0, i - 4), i + 1).filter((v) => v != null && Math.abs(v) > k).length >= 3;
  function onsets(z, k) { let n = 0, prev = false; for (let i = 0; i < z.length; i++) { const f = flagAt(z, k, i); if (f && !prev) n++; prev = f; } return n; }

  function evaluate(st) {
    const out = {};
    for (const key of KEYS) {
      const c = NUM[key], x = st.trips.map((t) => t[key]).filter(ok);
      const r = { key, name: c.name, unit: c.unit, n: x.length, estado: 'sin datos', serie: x.slice(-30) };
      const fitting = MODEL[key] && !st.fit[key].m;
      // Hubo viajes válidos y ninguno trajo este número (p. ej. autos sin sensor de caudal): no está aprendiendo, no hay dato
      if (fitting && !st.fit[key].buf.length && st.trips.length) { r.detalle = 'Los viajes analizados no trajeron datos suficientes para este número. Puede que tu auto no lo informe.'; out[key] = r; continue; }
      if (fitting) { r.estado = 'aprendiendo'; r.detalle = 'Ajustando el modelo propio: viaje ' + st.fit[key].buf.length + ' de ' + NFIT; out[key] = r; continue; }
      if (!x.length) { out[key] = r; continue; }
      const nb = readyAt(x, c.floor);
      if (nb == null) { r.estado = 'aprendiendo'; r.detalle = 'Viaje ' + x.length + ' de 10 a 40 hasta tener la referencia'; out[key] = r; continue; }
      const base = x.slice(0, nb), recent = x.slice(-W), z = zSeries(x, c.floor);
      r.referencia = median(base); r.banda = [median(recent), madSd(recent, c.floor) * c.k];
      r.ve = +(c.k * madSd(recent, c.floor)).toFixed(1);
      r.ultimo = x[x.length - 1]; r.avisos = onsets(z, c.k);
      r.estado = 'normal';
      if (flagAt(z, c.k, x.length - 1)) { r.estado = 'cambió'; r.detalle = 'Se apartó de lo habitual para este auto en 3 de los últimos 5 viajes'; }
      if (key === 'temp' && median(x.slice(-5)) < LIM.tempMin) { r.estado = 'fuera de rango'; r.detalle = 'El motor trabaja por debajo de ' + LIM.tempMin + ' °C en viajes largos'; }
      if (key === 'mezcla' && !st.info.gnc && (r.referencia < LIM.mezcla[0] || r.referencia > LIM.mezcla[1])) { r.estado = 'fuera de rango'; r.detalle = 'La corrección habitual de este auto está fuera de lo que se ve en autos sanos'; }
      out[key] = r;
    }
    return out;
  }

  // ---- 6. Simulador: viajes de ejemplo que pasan por el mismo cálculo. No son datos de ningún auto.
  // escenario: 'sano' | 'fuga' (la presión sube 15 % en los últimos 5 viajes) | 'termostato' (régimen 78 °C en los últimos 5 viajes)
  function demoState(escenario = 'sano', n = 45, seed = 7) {
    let r = seed;
    const rnd = () => ((r = (r * 1103515245 + 12345) % 2147483648) / 2147483648);
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
    const st = newState(); st.info = { modelo: 'Ejemplo simulado', simulado: true };
    const day = 86400000, t0 = Date.now() - n * day;
    for (let i = 0; i < n; i++) {
      const bad = i >= n - 5;
      const lt = 2 + 0.8 * gauss(), ect = (escenario === 'termostato' && bad ? 78 : 90) + 0.7 * gauss();
      const g = (1 + 0.02 * gauss()) * (escenario === 'fuga' && bad ? 1.15 : 1), gq = 1 + 0.015 * gauss();
      const rows = [];
      for (let s = 0; s < 2100; s++) {
        const rpm = 800 + 2500 * rnd(), thr = 5 + 60 * rnd(), map = g * 8 * Math.pow(rpm / 1000, 0.3) * Math.pow(thr, 0.6) * (1 + 0.03 * gauss());
        rows.push({ s, ect: Math.min(ect, 20 + s / 10), rpm, thr, map, maf: gq * map * rpm / 3000 * (1 + 0.03 * gauss()), ltft: lt, stft: 2 * gauss(), spd: 40 });
      }
      addTrip(st, rows, t0 + i * day);
    }
    return st;
  }

  return { PIDS, NUM, KEYS, LIM, demoState, toTable, summary, fit, residual, newState, addTrip, counted, running, addEvent, readyAt, zSeries, flagAt, onsets, evaluate, median, madSd };
})();
if (typeof module !== 'undefined') module.exports = SALUD;
