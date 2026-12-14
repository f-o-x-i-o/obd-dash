{
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
const H = OBD.H;
const fmt = (v, u) => {
  if (v == null || Number.isNaN(v)) return '—';
  if (typeof v !== 'number') return String(v);
  const a = Math.abs(v);
  const d = u === 'V' || u === 'λ' ? 2 : a >= 100 || Number.isInteger(v) ? 0 : 1;
  return v.toFixed(d);
};

// ---------- Estado ----------
const S = {
  t: null, elm: null, proto: '6', isCan: true, ecu: '7E8', phys: false, connected: false, demo: false,
  supported: new Set(), batch: 1, vin: null, version: '', volt: '', data: new Map(),
  fav: new Set(LS.get('fav', ['0C', '0D', '05', '42'])), focus: new Set(), visible: new Set(),
  running: false, pause: false, fails: 0, badFrames: 0, log: [], req: 0, rate: 0, pidRate: 0, pidN: 0,
  onlyAvail: LS.get('onlyAvail', true), q: '', lastData: 0
};
const entry = (p) => { let e = S.data.get(p); if (!e) { e = { last: null, ser: [], polled: 0, miss: 0 }; S.data.set(p, e); } return e; };

// ---------- Transporte BLE ----------
const VGATE = 'e7810a71-73ae-499d-8c15-faa9aef0c3f2';
const SVCS = [0xfff0, 0xffe0, 0x18f0, VGATE];
const NAMES = ['OBD', 'V-LINK', 'vLinker', 'IOS-Vlink', 'Android-Vlink', 'VEEPEAK', 'OBDII', 'ELM', 'KONNWEI', 'Carista'];
async function bleTransport(all, known) {
  if (!navigator.bluetooth) throw new Error('Este navegador no tiene Web Bluetooth. Usá Chrome en Android o en la computadora.');
  const opts = all ? { acceptAllDevices: true, optionalServices: SVCS }
    : { filters: [...SVCS.map((s) => ({ services: [s] })), ...NAMES.map((n) => ({ namePrefix: n }))], optionalServices: SVCS };
  const dev = known || await navigator.bluetooth.requestDevice(opts);
  const t = { name: dev.name || 'Adaptador', dev, onData: null, onDrop: null };
  const dec = new TextDecoder();
  const onVal = (e) => t.onData && t.onData(dec.decode(e.target.value));
  t.open = async () => {
    const g = await dev.gatt.connect();
    let found = null;
    for (const s of SVCS) {
      try {
        const svc = await g.getPrimaryService(s);
        const cs = await svc.getCharacteristics();
        const n = cs.find((c) => c.properties.notify || c.properties.indicate);
        const canW = (c) => c.properties.write || c.properties.writeWithoutResponse;
        const w = (n && canW(n) ? n : null) || cs.find(canW);
        if (n && w) { found = { n, w }; break; }
      } catch (e) {}
    }
    if (!found) throw new Error('El dispositivo no tiene un puerto serie BLE conocido. ¿Es un ELM327 BLE?');
    t.n = found.n; t.w = found.w;
    await t.n.startNotifications();
    t.n.removeEventListener('characteristicvaluechanged', onVal);
    t.n.addEventListener('characteristicvaluechanged', onVal);
  };
  dev.addEventListener('gattserverdisconnected', () => t.onDrop && t.onDrop());
  t.write = async (s) => {
    const b = new TextEncoder().encode(s);
    for (let i = 0; i < b.length; i += 20) {
      const c = b.slice(i, i + 20);
      if (t.w.properties.write) await t.w.writeValueWithResponse(c); else await t.w.writeValueWithoutResponse(c);
    }
  };
  t.close = () => { t.onDrop = null; try { dev.gatt.disconnect(); } catch (e) {} };
  await t.open();
  return t;
}
function fakeTransport() {
  const elm = OBD.FakeELM();
  const t = { name: 'Simulador', onData: null, onDrop: null, open: async () => {}, close: () => {} };
  t.write = async (s) => { const cmd = s.replace(/\r/g, ''); setTimeout(() => t.onData && t.onData(elm.answer(cmd) + '\r\r>'), 20 + Math.random() * 25); };
  return t;
}

// ---------- Driver ELM327 ----------
class ELM {
  constructor(t) {
    this.t = t; this.buf = ''; this.wait = null; this.chain = Promise.resolve(); this.dirty = false;
    t.onData = (s) => { this.buf += s; if (this.wait && this.buf.includes('>')) { const w = this.wait; this.wait = null; w(this.buf); } };
  }
  send(cmd, ms = 3000) {
    const run = async () => {
      if (this.dirty) { await sleep(300); this.dirty = false; }
      return new Promise((resolve) => {
        this.buf = '';
        const timer = setTimeout(() => { this.wait = null; this.dirty = true; resolve({ cmd, text: this.buf, timeout: true }); }, ms);
        this.wait = (text) => {
          clearTimeout(timer);
          const lines = text.replace(/>/g, '').split(/[\r\n]+/).map((l) => l.trim()).filter((l) => l && l.replace(/\s/g, '').toUpperCase() !== cmd.toUpperCase());
          resolve({ cmd, text: lines.join('\n') });
        };
        S.req++;
        this.t.write(cmd + '\r').catch((e) => { clearTimeout(timer); this.wait = null; resolve({ cmd, text: '', error: e.message }); });
      });
    };
    const p = this.chain.then(run, run);
    this.chain = p;
    return p;
  }
}
const clean = (r) => (r.text || '').replace(/\s+/g, ' ').trim();

// ---------- Conexión ----------
async function connect(demo, all, known) {
  if (S.connected || S.connecting) return;
  S.connecting = true;
  try {
    setStatus(demo ? 'Arrancando el simulador…' : known ? 'Reconectando con ' + (known.name || 'el adaptador') + '…' : 'Elegí el adaptador en la ventana de Bluetooth…');
    const t = demo ? fakeTransport() : await bleTransport(all, known);
    S.t = t; S.elm = new ELM(t); S.demo = demo;
    t.onDrop = onDrop;
    await init();
    await discover();
    S.connected = true; S.lastData = Date.now();
    buildGrid();
    if (t.dev) LS.set('lastDevId', t.dev.id);
    await startSession();
    keepAwake();
    paintConn();
    loop();
  } catch (e) {
    setStatus(e.name === 'NotFoundError' ? 'No se eligió ningún adaptador.' : (known ? 'Reconexión automática: ' : 'No se pudo conectar: ') + e.message, known ? 'warn' : 'err');
    if (S.t) { S.t.close(); S.t = null; }
    paintConn();
  } finally { S.connecting = false; }
}
async function init() {
  const e = S.elm;
  setStatus('Inicializando el adaptador…');
  await e.send('ATZ', 4000); await sleep(600);
  for (const c of ['ATE0', 'ATL0', 'ATS0', 'ATH1', 'ATAT1', 'ATSP0']) await e.send(c, 1500);
  S.version = clean(await e.send('ATI'));
  S.volt = clean(await e.send('ATRV'));
  setStatus('Buscando el protocolo del auto. El contacto tiene que estar puesto…');
  const r = await e.send('0100', 12000);
  const dpn = clean(await e.send('ATDPN')).replace(/^A/i, '');
  S.proto = /^[0-9A-C]$/i.test(dpn) ? dpn : '6';
  S.isCan = parseInt(S.proto, 16) >= 6;
  const pr = OBD.parse(r.text, S.proto);
  if (!Object.keys(pr.ecus).length) throw new Error(/NO DATA|UNABLE|ERROR|VACÍO/.test(pr.err || '') ? 'el auto no responde. ¿Está el contacto puesto?' : (pr.err || 'respuesta vacía'));
  S.ecu = OBD.mainEcu(pr);
  S.phys = false;
  if (S.isCan && S.ecu === '7E8') { await e.send('ATSH7E0'); S.phys = true; }
}
async function restoreFormat() {
  for (const c of ['ATE0', 'ATS0', 'ATH1']) await S.elm.send(c, 1500);
  if (S.phys) await S.elm.send('ATSH7E0');
}
async function discover() {
  setStatus('Leyendo qué datos informa el auto…');
  const sup = new Set();
  for (let base = 0; base <= 0xE0; base += 0x20) {
    const r = OBD.parse((await S.elm.send('01' + H(base), 3000)).text, S.proto);
    const d = r.ecus[S.ecu] || r.ecus[OBD.mainEcu(r)];
    const m = d ? OBD.split01(d)[base] : null;
    if (!m) break;
    const pids = OBD.bitmapToPids(base, m);
    pids.forEach((p) => { if (!OBD.BITMAP.includes(p)) sup.add(p); });
    if (!pids.includes(base + 0x20)) break;
  }
  S.supported = sup;
  S.vin = OBD.vin(OBD.parse((await S.elm.send('0902', 4000)).text, S.proto));
  S.batch = 1;
  const bt = [...sup].filter((p) => OBD.byPid.get(p) && OBD.byPid.get(p).b).slice(0, 3);
  if (S.isCan && bt.length >= 2) {
    const r = OBD.parse((await S.elm.send('01' + bt.map(H).join(''), 3000)).text, S.proto);
    const m = OBD.split01(r.ecus[S.ecu] || [], bt);
    if (bt.every((p) => m[p])) S.batch = 6;
  }
  for (const p of sup) if (OBD.byPid.get(p) && OBD.byPid.get(p).st) await readPids([p]);
  LS.set('car:' + (S.vin || 'sin-vin'), { sup: [...sup].map(H), proto: S.proto, t: Date.now() });
  setStatus('Conectado. ' + sup.size + ' datos disponibles' + (S.batch > 1 ? ', pedidos agrupados de a ' + S.batch : '') + '.', 'ok');
  buildGrid();
}
async function onDrop() {
  if (!S.connected) return;
  S.connected = false; S.running = false; paintConn();
  for (let i = 1; i <= 5; i++) {
    setStatus('Se cortó la conexión. Reintento ' + i + ' de 5…', 'warn');
    await sleep(1000 * i);
    try { await S.t.open(); S.elm = new ELM(S.t); await restoreFormat(); S.connected = true; setStatus('Reconectado.', 'ok'); paintConn(); loop(); return; } catch (e) {}
  }
  setStatus('Se perdió el adaptador. Lo vuelvo a buscar solo si la reconexión automática está activa.', 'err');
  S.t = null; endSession(); paintConn();
}
function disconnect() {
  S.running = false; S.connected = false;
  if (S.t) S.t.close();
  S.t = null; releaseAwake(); endSession(); paintConn();
  S.manualOff = true;
  setStatus('Desconectado. La reconexión automática queda en pausa hasta que conectes a mano.');
}
let wake = null;
async function keepAwake() { try { if (navigator.wakeLock && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch (e) {} }
function releaseAwake() { try { wake && wake.release(); } catch (e) {} wake = null; }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.connected) keepAwake(); });

// ---------- Lectura ----------
function store(p, bytes, t) {
  const e = entry(p);
  const d = OBD.decode(p, bytes);
  e.last = Object.assign(d, { t });
  e.miss = 0;
  if (d.v != null && Number.isFinite(d.v)) { e.ser.push([t, d.v]); if (e.ser.length > 6000) e.ser.splice(0, 1000); }
  logRow(t, H(p), d.v != null ? +d.v.toFixed(4) : (d.txt != null ? String(d.txt) : ''), d.raw);
  S.pidN++; S.lastData = t;
}
async function readPids(pids, ms = 2500) {
  const r = await S.elm.send('01' + pids.map(H).join(''), ms);
  const pr = OBD.parse(r.text, S.proto);
  const d = pr.ecus[S.ecu] || pr.ecus[OBD.mainEcu(pr)];
  const m = d ? OBD.split01(d, pids) : {};
  const now = Date.now();
  for (const p of pids) { if (m[p]) store(p, m[p], now); else entry(p).miss++; }
  return { pr, m };
}
async function loop() {
  if (S.running) return;
  S.running = true;
  while (S.running && S.connected) {
    if (S.pause) { await sleep(80); continue; }
    const now = Date.now();
    const pri = (p) => (S.focus.has(p) || S.fav.has(H(p)) || S.visible.has(p) ? 0 : 1);
    const due = [...S.supported]
      .filter((p) => { const t = OBD.byPid.get(p); return !(t && t.st) && entry(p).miss < 8; })
      .filter((p) => now - entry(p).polled >= (S.focus.size ? (S.focus.has(p) ? 0 : 8000) : pri(p) ? 5000 : 0))
      .sort((a, b) => (S.focus.has(b) - S.focus.has(a)) || pri(a) - pri(b) || entry(a).polled - entry(b).polled);
    if (!due.length) { await sleep(40); continue; }
    const f = OBD.byPid.get(due[0]);
    const pick = S.batch > 1 && f && f.b ? due.filter((p) => OBD.byPid.get(p) && OBD.byPid.get(p).b).slice(0, S.batch) : [due[0]];
    pick.forEach((p) => { entry(p).polled = now; });
    const { pr } = await readPids(pick);
    if (pr.incomplete && S.batch > 2) { if (++S.badFrames > 3) { S.batch = Math.max(2, S.batch - 2); S.badFrames = 0; } }
    if (!Object.keys(pr.ecus).length) {
      if (++S.fails > 6) { setStatus('El auto no contesta. ¿Se apagó el contacto?', 'warn'); await sleep(1000); }
    } else if (S.fails) { S.fails = 0; setStatus('Conectado.', 'ok'); }
  }
  S.running = false;
}
setInterval(() => {
  S.rate = S.req; S.pidRate = S.pidN; S.req = 0; S.pidN = 0;
  paintStatus();
}, 1000);

// ---------- Códigos ----------
async function readDTCs() {
  if (!S.connected) throw new Error('No hay adaptador conectado');
  S.pause = true;
  try {
    const out = {};
    for (const [k, m] of [['guardados', '03'], ['pendientes', '07'], ['permanentes', '0A']]) {
      const pr = OBD.parse((await S.elm.send(m, 4000)).text, S.proto);
      out[k] = OBD.dtcs(pr, S.isCan);
    }
    const ff = [];
    const pr = OBD.parse((await S.elm.send('020000', 3000)).text, S.proto);
    const d = pr.ecus[S.ecu];
    if (d && d[0] === 0x42) {
      const pids = OBD.bitmapToPids(0, d.slice(3, 7)).filter((p) => !OBD.BITMAP.includes(p));
      for (const p of pids) {
        const r = OBD.parse((await S.elm.send('02' + H(p) + '00', 2500)).text, S.proto);
        const x = r.ecus[S.ecu];
        if (x && x[0] === 0x42 && x[1] === p) {
          const dd = OBD.decode(p, x.slice(3));
          const e = OBD.byPid.get(p);
          ff.push({ pid: H(p), nombre: e ? e.n : 'PID ' + H(p), valor: dd.v != null ? +dd.v.toFixed(2) : (dd.txt || dd.vals || dd.raw), unidad: e ? e.u : '', crudo: dd.raw });
        }
      }
    }
    out.foto = ff;
    return out;
  } finally { S.pause = false; }
}

// ---------- Interfaz ----------
function setStatus(txt, kind) { const el = $('#st'); el.textContent = txt; el.dataset.k = kind || ''; }
function paintConn() {
  $('#bConn').hidden = S.connected || !!S.t;
  $('#bDemo').hidden = S.connected || !!S.t;
  $('#bAll').hidden = S.connected || !!S.t;
  $('#bDisc').hidden = !S.connected && !S.t;
  document.body.dataset.conn = S.connected ? '1' : '0';
  paintStatus();
}
function paintStatus() {
  const items = [
    ['Adaptador', S.t ? S.t.name + (S.version ? ' · ' + S.version : '') : '—'],
    ['Protocolo', S.connected ? (S.isCan ? 'CAN' : 'K-Line / J1850') + ' (' + S.proto + ')' : '—'],
    ['VIN', S.vin || '—'],
    ['Batería', S.volt || '—'],
    ['Ritmo', S.connected ? S.rate + ' pedidos/s · ' + S.pidRate + ' datos/s' : '—'],
    ['Puente con Claude', BR.cfg.on && BR.token ? (BR.err ? 'error: ' + BR.err : 'activo') : 'apagado']
  ];
  $('#meta').innerHTML = items.map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + esc(v) + '</dd></div>').join('');
}

const tiles = new Map();
const io = new IntersectionObserver((es) => { for (const e of es) { const p = +e.target.dataset.p; if (e.isIntersecting) S.visible.add(p); else S.visible.delete(p); } });
function buildGrid() {
  const g = $('#grid');
  io.disconnect(); tiles.clear(); S.visible.clear();
  const q = S.q.trim().toLowerCase();
  const avail = (e) => S.supported.has(e.p);
  const list = OBD.T.filter((e) => (!S.onlyAvail || !S.connected || avail(e)) && (!q || e.n.toLowerCase().includes(q) || e.id.toLowerCase() === q || e.c.toLowerCase().includes(q)))
    .sort((a, b) => (S.fav.has(b.id) - S.fav.has(a.id)) || (avail(b) - avail(a)) || a.p - b.p);
  g.innerHTML = list.map((e) => {
    const on = !S.connected || avail(e);
    return '<article class="tile' + (on ? '' : ' off') + (S.fav.has(e.id) ? ' fav' : '') + '" data-p="' + e.p + '" tabindex="0">' +
      '<header><span class="nm">' + esc(e.n) + '</span><button class="star" data-star="' + e.id + '" aria-label="Fijar arriba" title="Fijar arriba">' + (S.fav.has(e.id) ? '★' : '☆') + '</button></header>' +
      '<div class="v"><b class="num">' + (S.connected && !avail(e) ? 'no disponible' : '—') + '</b><span class="u">' + esc(e.u) + '</span></div>' +
      (e.f && e.lo != null ? '<canvas class="sp"></canvas>' : '<div class="sub"></div>') +
      '<footer>' + esc(e.c) + ' · 01 ' + e.id + '</footer></article>';
  }).join('') || '<p class="empty">Nada coincide con la búsqueda.</p>';
  for (const el of $$('.tile', g)) { tiles.set(+el.dataset.p, el); io.observe(el); }
  $('#count').textContent = S.connected ? S.supported.size + ' de ' + OBD.T.length + ' datos disponibles en este auto' : OBD.T.length + ' datos definidos por la norma';
  buildHero();
  paintTiles(true);
}
function buildHero() {
  const favs = [...S.fav].map((h) => OBD.byPid.get(parseInt(h, 16))).filter(Boolean).slice(0, 4);
  $('#hero').innerHTML = favs.map((e) => '<div class="big" data-p="' + e.p + '"><span class="nm">' + esc(e.n) + '</span><b class="num">—</b><span class="u">' + esc(e.u) + '</span></div>').join('');
}
function valueOf(e, last) {
  if (!last) return '—';
  if (last.txt != null) return last.txt;
  if (last.v != null) return fmt(last.v, e.u);
  return last.raw || '—';
}
function spark(cv, ser, e) {
  const w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) return;
  const dpr = devicePixelRatio || 1;
  if (cv.width !== w * dpr) { cv.width = w * dpr; cv.height = h * dpr; }
  const c = cv.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, h);
  const now = Date.now(), win = 60000;
  const pts = ser.filter((s) => now - s[0] <= win);
  if (pts.length < 2) return;
  let lo = Infinity, hi = -Infinity;
  for (const [, v] of pts) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  if (hi - lo < 1e-6) { lo -= 1; hi += 1; }
  c.strokeStyle = getComputedStyle(cv).color; c.lineWidth = 1.6; c.beginPath();
  pts.forEach(([t, v], i) => { const x = w - (now - t) / win * w, y = h - 2 - (v - lo) / (hi - lo) * (h - 4); i ? c.lineTo(x, y) : c.moveTo(x, y); });
  c.stroke();
}
function paintTiles(all) {
  for (const [p, el] of tiles) {
    if (!all && !S.visible.has(p)) continue;
    const e = OBD.byPid.get(p), d = S.data.get(p);
    if (!d || !d.last) continue;
    const nv = el.querySelector('.num'); nv.textContent = valueOf(e, d.last); nv.classList.toggle('txt', d.last.v == null);
    const age = Date.now() - d.last.t;
    el.classList.toggle('stale', age > 10000);
    const sub = el.querySelector('.sub');
    if (sub && d.last.vals) sub.textContent = d.last.vals.slice(1).map((x) => x[0] + ': ' + (typeof x[1] === 'number' ? fmt(x[1], x[2]) : x[1]) + ' ' + (x[2] || '')).join(' · ');
    else if (sub && !e.f) sub.textContent = 'Crudo: ' + d.last.raw;
    const cv = el.querySelector('canvas');
    if (cv) spark(cv, d.ser, e);
  }
  for (const el of $$('#hero .big')) {
    const p = +el.dataset.p, e = OBD.byPid.get(p), d = S.data.get(p);
    el.querySelector('.num').textContent = d && d.last ? valueOf(e, d.last) : '—';
  }
  if ($('#dDetail').open) paintDetail();
}
let lastPaint = 0;
(function frame(t) { if (t - lastPaint > 200) { lastPaint = t; paintTiles(false); } requestAnimationFrame(frame); })(0);

// Detalle
let detP = null, detWin = 60000;
function openDetail(p) {
  detP = p; S.focus.clear(); S.focus.add(p);
  const e = OBD.byPid.get(p);
  $('#dtTitle').textContent = e.n;
  $('#dtPid').textContent = 'Modo 01, PID ' + e.id + ' · ' + e.c + (S.supported.has(p) ? '' : ' · este auto no lo informa');
  $('#dDetail').showModal();
  paintDetail();
}
function paintDetail() {
  const e = OBD.byPid.get(detP), d = S.data.get(detP);
  const last = d && d.last;
  $('#dtVal').textContent = last ? valueOf(e, last) + ' ' + (last.v != null ? e.u : '') : '—';
  const now = Date.now();
  const pts = d ? d.ser.filter((s) => detWin === 0 || now - s[0] <= detWin) : [];
  const vs = pts.map((x) => x[1]);
  const st = vs.length ? [['Mín.', Math.min(...vs)], ['Prom.', vs.reduce((a, b) => a + b, 0) / vs.length], ['Máx.', Math.max(...vs)], ['Muestras', vs.length]] : [];
  $('#dtStats').innerHTML = st.map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + (k === 'Muestras' ? v : fmt(v, e.u)) + '</dd></div>').join('');
  $('#dtVals').innerHTML = last && last.vals ? last.vals.map((x) => '<li><span>' + esc(x[0]) + '</span><b>' + esc(typeof x[1] === 'number' ? fmt(x[1], x[2]) : x[1]) + ' ' + esc(x[2] || '') + '</b></li>').join('') : '';
  $('#dtRaw').textContent = last ? 'Bytes crudos: ' + last.raw + ' · hace ' + ((now - last.t) / 1000).toFixed(1) + ' s' : 'Sin lecturas todavía.';
  bigChart($('#dtChart'), pts, e);
}
function bigChart(cv, pts, e) {
  const w = cv.clientWidth, h = cv.clientHeight, dpr = devicePixelRatio || 1;
  if (!w) return;
  if (cv.width !== w * dpr) { cv.width = w * dpr; cv.height = h * dpr; }
  const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
  const cs = getComputedStyle(cv);
  c.font = '12px ' + cs.fontFamily; c.fillStyle = cs.getPropertyValue('--mute'); c.strokeStyle = cs.getPropertyValue('--line');
  if (pts.length < 2) { c.fillText('Esperando datos…', 12, h / 2); return; }
  let lo = Math.min(...pts.map((p) => p[1])), hi = Math.max(...pts.map((p) => p[1]));
  if (hi - lo < 1e-6) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
  const t0 = pts[0][0], t1 = pts[pts.length - 1][0], L = 44, B = 22;
  const X = (t) => L + (t - t0) / Math.max(1, t1 - t0) * (w - L - 8), Y = (v) => 6 + (hi - v) / (hi - lo) * (h - B - 6);
  c.lineWidth = 1;
  for (let i = 0; i <= 4; i++) { const v = lo + (hi - lo) * i / 4, y = Y(v); c.beginPath(); c.moveTo(L, y); c.lineTo(w - 8, y); c.stroke(); c.fillText(fmt(v, e.u), 4, y + 4); }
  const span = (t1 - t0) / 1000;
  c.fillText('−' + span.toFixed(0) + ' s', L, h - 6); c.fillText('ahora', w - 44, h - 6);
  c.strokeStyle = cs.color; c.lineWidth = 2; c.beginPath();
  pts.forEach(([t, v], i) => (i ? c.lineTo(X(t), Y(v)) : c.moveTo(X(t), Y(v))));
  c.stroke();
}

// ---------- Registro en el teléfono (IndexedDB) ----------
const DB = { db: null, sess: null, buf: [], gpsId: null };
const REC = Object.assign({ auto: true, every: 60, gps: false, acc: false }, LS.get('rec', {}));
function idb() {
  if (DB.db) return Promise.resolve(DB.db);
  return new Promise((res, rej) => {
    const r = indexedDB.open('obd-dash', 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('sessions', { keyPath: 'id' }); d.createObjectStore('rows', { autoIncrement: true }).createIndex('s', 's'); };
    r.onsuccess = () => { DB.db = r.result; res(DB.db); };
    r.onerror = () => rej(r.error);
  });
}
const tx = (store, mode, fn) => idb().then((d) => new Promise((res, rej) => { const t = d.transaction(store, mode); const out = fn(t); t.oncomplete = () => res(out); t.onerror = () => rej(t.error); }));
async function startSession() {
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
  DB.sess = { id: Date.now(), inicio: new Date().toISOString(), fin: null, vin: S.vin, adaptador: S.t ? S.t.name : '', simulador: S.demo, filas: 0 };
  try { await tx('sessions', 'readwrite', (t) => t.objectStore('sessions').put(DB.sess)); } catch (e) { DB.sess = null; setStatus('No puedo guardar en el teléfono: ' + e.message, 'warn'); }
  if (REC.gps) startGps();
  if (REC.acc) startAcc();
}
function logRow(t, p, v, raw) {
  if (!DB.sess) return;
  DB.buf.push({ s: DB.sess.id, t, p, v, raw });
}
async function flush() {
  if (!DB.sess || !DB.buf.length) return;
  const rows = DB.buf; DB.buf = [];
  DB.sess.filas += rows.length; DB.sess.fin = new Date().toISOString();
  const sess = Object.assign({}, DB.sess);
  try { await tx(['rows', 'sessions'], 'readwrite', (t) => { const r = t.objectStore('rows'); for (const x of rows) r.add(x); t.objectStore('sessions').put(sess); }); } catch (e) { setStatus('Error al guardar el registro: ' + e.message, 'warn'); }
}
setInterval(flush, 2000);
async function endSession() { stopGps(); stopAcc(); await flush(); DB.sess = null; }
// Acelerómetro: promedio de ventanas de 100 ms (10 filas por segundo)
let accSum = null, accTimer = null;
function onMotion(e) {
  const g = e.accelerationIncludingGravity || {}, a = e.acceleration || {}, r = e.rotationRate || {};
  const v = [g.x, g.y, g.z, a.x, a.y, a.z, r.alpha, r.beta, r.gamma].map((x) => (x == null ? 0 : x));
  if (!accSum) accSum = { n: 0, v: Array(9).fill(0) };
  accSum.n++; v.forEach((x, i) => { accSum.v[i] += x; });
}
function startAcc() {
  if (accTimer || typeof DeviceMotionEvent === 'undefined') return;
  const go = () => {
    window.addEventListener('devicemotion', onMotion);
    accTimer = setInterval(() => { if (!accSum || !accSum.n) return; const n = accSum.n; logRow(Date.now(), 'ACC', accSum.v.map((x) => (x / n).toFixed(3)).join(' '), ''); accSum = null; }, 100);
  };
  if (typeof DeviceMotionEvent.requestPermission === 'function') DeviceMotionEvent.requestPermission().then((p) => p === 'granted' && go()).catch(() => {}); else go();
}
function stopAcc() { window.removeEventListener('devicemotion', onMotion); clearInterval(accTimer); accTimer = null; accSum = null; }
function startGps() {
  if (!navigator.geolocation || DB.gpsId != null) return;
  DB.gpsId = navigator.geolocation.watchPosition((p) => {
    const c = p.coords;
    logRow(p.timestamp, 'GPS', [c.latitude.toFixed(6), c.longitude.toFixed(6), c.speed != null ? (c.speed * 3.6).toFixed(1) : '', Math.round(c.accuracy)].join(' '), '');
  }, () => {}, { enableHighAccuracy: true, maximumAge: 1000 });
}
function stopGps() { if (DB.gpsId != null) navigator.geolocation.clearWatch(DB.gpsId); DB.gpsId = null; }
async function sessions() { return tx('sessions', 'readonly', (t) => { const r = t.objectStore('sessions').getAll(); return r; }).then((r) => (r.result || []).sort((a, b) => b.id - a.id)); }
async function sessionRows(id) {
  return tx('rows', 'readonly', (t) => { const r = t.objectStore('rows').index('s').getAll(IDBKeyRange.only(id)); return r; }).then((r) => r.result || []);
}
async function exportSession(id) {
  await flush();
  const all = await sessions();
  const se = all.find((x) => x.id === id);
  if (!se) return;
  const rows = await sessionRows(id);
  const out = ['fecha_hora,ms,pid,nombre,valor,unidad,crudo'];
  for (const r of rows) {
    const e = r.p === 'GPS' || r.p === 'ACC' ? null : OBD.byPid.get(parseInt(r.p, 16));
    const nm = r.p === 'GPS' ? 'GPS: latitud longitud km/h precisión_m' : r.p === 'ACC' ? 'Acelerómetro: ax ay az con gravedad (m/s²), ax ay az sin gravedad (m/s²), rotación alfa beta gama (°/s)' : e ? e.n : '';
    out.push([new Date(r.t).toISOString(), r.t, r.p, '"' + nm + '"', typeof r.v === 'number' ? r.v : '"' + String(r.v).replace(/"/g, "'") + '"', e ? e.u : '', r.raw].join(','));
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([out.join('\n')], { type: 'text/csv' }));
  const d = new Date(se.id);
  a.download = 'obd-' + (se.vin || (se.simulador ? 'simulador' : 'auto')) + '-' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '-' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0') + '.csv';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
async function deleteSession(id) {
  const rows = await tx('rows', 'readonly', (t) => t.objectStore('rows').index('s').getAllKeys(IDBKeyRange.only(id))).then((r) => r.result || []);
  await tx(['rows', 'sessions'], 'readwrite', (t) => { const r = t.objectStore('rows'); for (const k of rows) r.delete(k); t.objectStore('sessions').delete(id); });
}
function exportCSV() { if (DB.sess) exportSession(DB.sess.id); else openLogs(); }
async function openLogs() {
  $('#recAuto').checked = REC.auto; $('#recEvery').value = String(REC.every); $('#recGps').checked = REC.gps; $('#recAcc').checked = REC.acc;
  $('#recCap').textContent = navigator.bluetooth && navigator.bluetooth.getDevices
    ? 'Este Chrome recuerda adaptadores: la reconexión automática funciona mientras la página esté abierta.'
    : 'Este Chrome no recuerda adaptadores, así que no puede reconectarse solo. Se activa en chrome://flags con la opción "Use the new permissions backend for Web Bluetooth" (experimental).';
  $('#dLogs').showModal();
  await paintLogs();
}
async function paintLogs() {
  let list = [];
  try { list = await sessions(); } catch (e) { $('#logList').innerHTML = '<p>No puedo leer el almacenamiento: ' + esc(e.message) + '</p>'; return; }
  let est = '';
  try { const q = await navigator.storage.estimate(); est = 'Usado: ' + (q.usage / 1e6).toFixed(1) + ' MB de ' + (q.quota / 1e9).toFixed(1) + ' GB disponibles.'; } catch (e) {}
  $('#logUse').textContent = est;
  $('#logList').innerHTML = list.length ? '<ul class="sess">' + list.map((x) => {
    const d = new Date(x.id), dur = x.fin ? Math.round((new Date(x.fin) - d) / 60000) : 0;
    return '<li><div><b>' + d.toLocaleDateString() + ' ' + d.toLocaleTimeString().slice(0, 5) + '</b> · ' + dur + ' min · ' + x.filas + ' filas<br><span class="mute">' + esc(x.vin || (x.simulador ? 'simulador' : 'sin VIN')) + (DB.sess && DB.sess.id === x.id ? ' · grabando ahora' : '') + '</span></div>' +
      '<button data-exp="' + x.id + '">Exportar CSV</button><button class="ghost" data-del="' + x.id + '">Borrar</button></li>';
  }).join('') + '</ul>' : '<p class="mute">Todavía no hay registros guardados.</p>';
}
$('#logList').addEventListener('click', async (ev) => {
  const ex = ev.target.closest('[data-exp]'); if (ex) { exportSession(+ex.dataset.exp); return; }
  const de = ev.target.closest('[data-del]');
  if (de) {
    if (de.dataset.sure !== '1') { de.dataset.sure = '1'; de.textContent = 'Tocá de nuevo para borrar'; return; }
    if (DB.sess && DB.sess.id === +de.dataset.del) { de.textContent = 'Está grabando'; return; }
    await deleteSession(+de.dataset.del); paintLogs();
  }
});
function saveRec() {
  REC.auto = $('#recAuto').checked; REC.every = +$('#recEvery').value; REC.gps = $('#recGps').checked; REC.acc = $('#recAcc').checked;
  LS.set('rec', REC);
  if (DB.sess) { REC.gps ? startGps() : stopGps(); REC.acc ? startAcc() : stopAcc(); }
  if (REC.auto) S.manualOff = false;
}
// Reconexión automática
let lastAuto = 0;
setInterval(async () => {
  if (!REC.auto || S.manualOff || S.connected || S.connecting || S.t || !navigator.bluetooth || !navigator.bluetooth.getDevices) return;
  if (Date.now() - lastAuto < REC.every * 1000) return;
  lastAuto = Date.now();
  try {
    const devs = await navigator.bluetooth.getDevices();
    const d = devs.find((x) => x.id === LS.get('lastDevId', '')) || devs[0];
    if (d) connect(false, false, d);
  } catch (e) {}
}, 5000);

// Códigos (UI)
async function showCodes() {
  $('#dCodes').showModal();
  const box = $('#codesBody');
  if (!S.connected) { box.innerHTML = '<p>Conectá el adaptador primero.</p>'; return; }
  box.innerHTML = '<p>Leyendo códigos y foto de la falla…</p>';
  try {
    const r = await readDTCs();
    const list = (k, t) => '<h3>' + t + '</h3>' + (r[k].length ? '<ul class="codes">' + r[k].map((c) => '<li><b>' + c.code + '</b> <a href="https://www.google.com/search?q=' + c.code + '+OBD2" target="_blank" rel="noopener">buscar</a></li>').join('') + '</ul>' : '<p class="mute">Ninguno.</p>');
    box.innerHTML = list('guardados', 'Guardados') + list('pendientes', 'Pendientes') + list('permanentes', 'Permanentes') +
      '<h3>Foto de la falla (modo 02)</h3>' + (r.foto.length ? '<table class="stack"><thead><tr><th>Dato</th><th>Valor</th><th>Crudo</th></tr></thead><tbody>' + r.foto.map((f) => '<tr><td data-l="Dato">' + esc(f.nombre) + '</td><td data-l="Valor">' + esc(typeof f.valor === 'object' ? JSON.stringify(f.valor) : f.valor) + ' ' + esc(f.unidad) + '</td><td data-l="Crudo">' + f.crudo + '</td></tr>').join('') + '</tbody></table>' : '<p class="mute">El auto no guardó foto.</p>') +
      '<p class="mute">Esta app sólo lee. No tiene botón para borrar códigos, así no se pierde la foto de la falla.</p>';
  } catch (e) { box.innerHTML = '<p>Error: ' + esc(e.message) + '</p>'; }
}

// ---------- Puente con Claude (buzón en un issue de GitHub) ----------
const BR = { cfg: Object.assign({ repo: 'f-o-x-i-o/obd-bridge', issue: 1, on: false, write: false }, LS.get('bridge', {})), token: LS.get('bridge:tok', ''), since: null, etag: null, seen: new Set(), err: '', log: [], busy: false, lastStatus: 0 };
const BLOCK_MODES = ['04', '08', '11', '14', '27', '28', '2E', '2F', '31', '34', '35', '36', '37', '38', '3B', '3D', '85'];
function blocked(cmd) {
  const c = cmd.replace(/\s+/g, '').toUpperCase();
  if (c.startsWith('AT')) return /^AT(PP|BRD|BRT)/.test(c) ? 'cambia la configuración permanente del adaptador' : null;
  if (!/^[0-9A-F]+$/.test(c)) return 'no es un comando válido';
  if (BR.cfg.write) return null;
  if (BLOCK_MODES.includes(c.slice(0, 2))) return 'modifica el auto (modo ' + c.slice(0, 2) + ')';
  if (c.startsWith('1002')) return 'sesión de programación';
  return null;
}
async function gh(path, opt = {}) {
  const r = await fetch('https://api.github.com' + path, Object.assign({}, opt, {
    cache: 'no-store',
    headers: Object.assign({ Authorization: 'Bearer ' + BR.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, opt.headers || {})
  }));
  return r;
}
function statusObj() {
  return {
    conectado: S.connected, simulador: S.demo, adaptador: S.t ? S.t.name : null, version: S.version, protocolo: S.proto, can: S.isCan,
    vin: S.vin, bateria: S.volt, pedidos_por_s: S.rate, datos_por_s: S.pidRate, agrupado: S.batch,
    disponibles: [...S.supported].map(H), segundos_sin_datos: S.lastData ? Math.round((Date.now() - S.lastData) / 1000) : null,
    permite_escritura: BR.cfg.write, hora: new Date().toISOString()
  };
}
function snapshot(pids) {
  const out = {};
  for (const p of pids || [...S.supported]) {
    const e = OBD.byPid.get(p), d = S.data.get(p);
    if (!d || !d.last) continue;
    out[H(p)] = { nombre: e ? e.n : '', valor: d.last.v != null ? +d.last.v.toFixed(3) : d.last.txt != null ? d.last.txt : null, unidad: e ? e.u : '', extra: d.last.vals ? d.last.vals.map((x) => [x[0], typeof x[1] === 'number' ? +x[1].toFixed(3) : x[1], x[2]]) : undefined, crudo: d.last.raw, edad_ms: Date.now() - d.last.t };
  }
  return out;
}
const toPids = (a) => (a || []).map((h) => parseInt(h, 16)).filter((p) => p >= 0 && p <= 255);
async function runOp(c) {
  const re = c.id != null ? c.id : null;
  const need = () => { if (!S.connected) throw new Error('la app no está conectada a un adaptador'); };
  switch (c.op) {
    case 'ping': return { re, ok: true, estado: statusObj() };
    case 'status': return { re, ok: true, estado: statusObj() };
    case 'snapshot': return { re, ok: true, estado: statusObj(), valores: snapshot() };
    case 'read': {
      need(); S.pause = true;
      try { for (const p of toPids(c.pids)) await readPids([p]); } finally { S.pause = false; }
      return { re, ok: true, valores: snapshot(toPids(c.pids)) };
    }
    case 'record': {
      need(); const pids = toPids(c.pids); const secs = Math.min(120, Math.max(1, +c.seconds || 10)); const t0 = Date.now();
      pids.forEach((p) => S.focus.add(p));
      await sleep(secs * 1000);
      pids.forEach((p) => { if (p !== detP) S.focus.delete(p); });
      const series = {};
      for (const p of pids) series[H(p)] = (S.data.get(p) ? S.data.get(p).ser : []).filter((s) => s[0] >= t0).map((s) => [s[0] - t0, +s[1].toFixed(3)]);
      return { re, ok: true, t0: new Date(t0).toISOString(), series, nota: 'cada punto es [ms desde t0, valor]' };
    }
    case 'sessions': return { re, ok: true, sesiones: await sessions() };
    case 'history': {
      const pids = toPids(c.pids); const secs = +c.seconds || 60; const now = Date.now(); const series = {};
      for (const p of pids) series[H(p)] = (S.data.get(p) ? S.data.get(p).ser : []).filter((s) => now - s[0] <= secs * 1000).map((s) => [s[0] - now, +s[1].toFixed(3)]);
      return { re, ok: true, series, nota: 'cada punto es [ms respecto de ahora, valor]' };
    }
    case 'dtc': need(); return Object.assign({ re, ok: true }, await readDTCs());
    case 'elm': {
      need(); S.pause = true; const results = [];
      try {
        for (const cmd of (c.cmds || []).slice(0, 40)) {
          const why = blocked(cmd);
          if (why) { results.push({ cmd, bloqueado: why }); continue; }
          const r = await S.elm.send(cmd, Math.min(20, +c.timeout || 4) * 1000);
          results.push({ cmd, respuesta: r.text, timeout: !!r.timeout });
        }
        await restoreFormat();
      } finally { S.pause = false; }
      return { re, ok: true, resultados: results };
    }
    default: return { re, ok: false, error: 'operación desconocida: ' + c.op, ops: ['ping', 'status', 'snapshot', 'read', 'record', 'history', 'dtc', 'elm', 'sessions'] };
  }
}
async function reply(obj) {
  let body = '```obd-resp\n' + JSON.stringify(obj) + '\n```';
  if (body.length > 60000) body = '```obd-resp\n' + JSON.stringify({ re: obj.re, ok: false, error: 'respuesta demasiado larga; pedí menos datos' }) + '\n```';
  await gh('/repos/' + BR.cfg.repo + '/issues/' + BR.cfg.issue + '/comments', { method: 'POST', body: JSON.stringify({ body }), headers: { 'Content-Type': 'application/json' } });
}
async function bridgeTick() {
  if (!BR.cfg.on || !BR.token || BR.busy) return;
  BR.busy = true;
  try {
    if (!BR.since) BR.since = new Date(Date.now() - 120000).toISOString();
    const r = await gh('/repos/' + BR.cfg.repo + '/issues/' + BR.cfg.issue + '/comments?per_page=100&since=' + encodeURIComponent(BR.since), BR.etag ? { headers: { 'If-None-Match': BR.etag } } : {});
    if (r.status === 304) { BR.err = ''; return; }
    if (!r.ok) { BR.err = r.status === 401 ? 'token inválido' : r.status === 404 ? 'no encuentro el repo o el issue' : 'GitHub respondió ' + r.status; return; }
    BR.err = '';
    BR.etag = r.headers.get('ETag');
    for (const cm of await r.json()) {
      if (BR.seen.has(cm.id)) continue;
      BR.seen.add(cm.id);
      const m = (cm.body || '').match(/```obd\s*\n([\s\S]*?)```/);
      if (!m) continue;
      let cmd; try { cmd = JSON.parse(m[1]); } catch (e) { await reply({ re: null, ok: false, error: 'JSON inválido' }); continue; }
      bridgeLog('Claude pidió: ' + (cmd.op || '?') + (cmd.cmds ? ' ' + cmd.cmds.join(' ') : cmd.pids ? ' ' + cmd.pids.join(',') : ''));
      $('#claudeBusy').hidden = false;
      let out; try { out = await runOp(cmd); } catch (e) { out = { re: cmd.id != null ? cmd.id : null, ok: false, error: e.message }; }
      $('#claudeBusy').hidden = true;
      await reply(out);
      bridgeLog('Respondido: ' + (out.ok ? 'ok' : out.error));
      BR.since = cm.created_at; BR.etag = null;
    }
    if (Date.now() - BR.lastStatus > 30000) {
      BR.lastStatus = Date.now();
      const body = 'Estado publicado por obd-dash. Se actualiza solo cada 30 s; no lo edites.\n\n```obd-status\n' + JSON.stringify({ estado: statusObj(), valores: snapshot() }) + '\n```';
      await gh('/repos/' + BR.cfg.repo + '/issues/' + BR.cfg.issue, { method: 'PATCH', body: JSON.stringify({ body: body.slice(0, 64000) }), headers: { 'Content-Type': 'application/json' } });
    }
  } catch (e) { BR.err = e.message; } finally { BR.busy = false; paintBridge(); }
}
setInterval(bridgeTick, 2000);
function bridgeLog(s) { BR.log.unshift(new Date().toLocaleTimeString() + '  ' + s); BR.log.length = Math.min(BR.log.length, 40); paintBridge(); }
function paintBridge() {
  $('#brState').textContent = !BR.token ? 'Falta el token.' : !BR.cfg.on ? 'Apagado.' : BR.err ? 'Error: ' + BR.err : 'Activo: revisando el buzón cada 2 s.';
  $('#brLog').textContent = BR.log.join('\n') || 'Sin pedidos todavía.';
  paintStatus();
}
function openBridge() {
  $('#brRepo').value = BR.cfg.repo; $('#brIssue').value = BR.cfg.issue;
  $('#brOn').checked = BR.cfg.on; $('#brWrite').checked = BR.cfg.write;
  $('#brTok').value = ''; $('#brTok').placeholder = BR.token ? 'Token guardado en este dispositivo' : 'github_pat_…';
  paintBridge();
  $('#dBridge').showModal();
}
function saveBridge() {
  BR.cfg.repo = $('#brRepo').value.trim() || 'f-o-x-i-o/obd-bridge';
  BR.cfg.issue = parseInt($('#brIssue').value, 10) || 1;
  BR.cfg.on = $('#brOn').checked; BR.cfg.write = $('#brWrite').checked;
  const t = $('#brTok').value.trim(); if (t) { BR.token = t; LS.set('bridge:tok', t); $('#brTok').value = ''; }
  LS.set('bridge', BR.cfg); BR.since = null; BR.etag = null; BR.err = '';
  paintBridge(); bridgeTick();
}

// ---------- Eventos ----------
$('#bConn').onclick = () => { S.manualOff = false; connect(false, false); };
$('#bAll').onclick = () => connect(false, true);
$('#bDemo').onclick = () => connect(true);
$('#bDisc').onclick = disconnect;
$('#bCodes').onclick = showCodes;
$('#bCsv').onclick = exportCSV;
$('#bLogs').onclick = openLogs;
['#recAuto', '#recEvery', '#recGps', '#recAcc'].forEach((id) => ($(id).onchange = saveRec));
$('#bBridge').onclick = openBridge;
$('#q').oninput = (e) => { S.q = e.target.value; buildGrid(); };
$('#only').checked = S.onlyAvail;
$('#only').onchange = (e) => { S.onlyAvail = e.target.checked; LS.set('onlyAvail', S.onlyAvail); buildGrid(); };
$('#grid').addEventListener('click', (ev) => {
  const st = ev.target.closest('[data-star]');
  if (st) { const id = st.dataset.star; S.fav.has(id) ? S.fav.delete(id) : S.fav.add(id); LS.set('fav', [...S.fav]); buildGrid(); return; }
  const t = ev.target.closest('.tile'); if (t) openDetail(+t.dataset.p);
});
$('#grid').addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.classList.contains('tile')) openDetail(+ev.target.dataset.p); });
$('#hero').addEventListener('click', (ev) => { const b = ev.target.closest('.big'); if (b) openDetail(+b.dataset.p); });
$('#dDetail').addEventListener('close', () => { S.focus.delete(detP); detP = null; });
$$('[data-win]').forEach((b) => (b.onclick = () => { detWin = +b.dataset.win; $$('[data-win]').forEach((x) => x.setAttribute('aria-pressed', x === b)); paintDetail(); }));
$$('dialog [data-close]').forEach((b) => (b.onclick = () => b.closest('dialog').close()));
$('#brSave').onclick = saveBridge;
$('#brForget').onclick = () => { BR.token = ''; LS.set('bridge:tok', ''); BR.cfg.on = false; LS.set('bridge', BR.cfg); openBridge(); };

if (!navigator.bluetooth) setStatus('Este navegador no tiene Web Bluetooth: usá Chrome en Android o en la computadora. El simulador funciona igual.', 'warn');
else setStatus('Enchufá el adaptador, poné el contacto y tocá Conectar.');
buildGrid(); paintConn(); paintBridge();
window.__obd = { S, BR, OBD, runOp };
}
