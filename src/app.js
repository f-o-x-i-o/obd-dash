{
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
const APP_VERSION = '/*VER*/';
const H = OBD.H;
const ID = (p) => (OBD.byPid.get(p) || {}).id || H(p);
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
  running: false, pause: 0, fails: 0, badFrames: 0, log: [], req: 0, rate: 0, pidRate: 0, pidN: 0,
  onlyAvail: LS.get('onlyAvail', true), q: '', lastData: 0,
  codes: { guardados: [], pendientes: [], t: 0 }, alerts: [], profile: null
};
const entry = (p) => { let e = S.data.get(p); if (!e) { e = { last: null, ser: [], polled: 0, miss: 0 }; S.data.set(p, e); } return e; };

// ---------- Transporte BLE ----------
const VGATE = 'e7810a71-73ae-499d-8c15-faa9aef0c3f2';
const SVCS = [0xfff0, 0xffe0, 0x18f0, VGATE];
const NAMES = ['OBD', 'V-LINK', 'vLinker', 'IOS-Vlink', 'Android-Vlink', 'VEEPEAK', 'OBDII', 'ELM', 'KONNWEI', 'Carista'];
async function bleTransport(all, known) {
  if (NAT) return natTransport(all, known);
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
  // Si falla a mitad de camino hay que soltarlo: un adaptador tomado deja de anunciarse y no se lo vuelve a encontrar
  try { await t.open(); } catch (e) { t.close(); throw e; }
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
    if (NAT && !demo) NAT.plan(JSON.stringify(natPlan()));
    await startSession();
    if (S.askCar) openCars(true);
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
  S.hdrPhys = false;
}
// Los modos estándar (01 a 0A) van por dirección funcional: hay ECUs que los rechazan por dirección física.
// Los datos propios (modo 22) van por dirección física a la ECU de motor.
function hdrCmds() {
  if (!S.isCan) return null;
  if (S.ecu === '7E8') return ['ATSH7DF', 'ATSH7E0'];
  if (S.ecu === '18DAF110') return ['ATSHDB33F1', 'ATSHDA10F1'];
  return null;
}
async function setHdr(phys) {
  const h = hdrCmds();
  if (!h || S.hdrPhys === phys) return;
  await S.elm.send(h[phys ? 1 : 0], 1500);
  S.hdrPhys = phys;
}
let hdrLock = Promise.resolve();
function ask(cmd, ms, phys = false) {
  const run = async () => { await setHdr(phys); return S.elm.send(cmd, ms); };
  const p = hdrLock.then(run, run);
  hdrLock = p.then(() => {}, () => {});
  return p;
}
async function restoreFormat() {
  for (const c of ['ATE0', 'ATS0', 'ATH1']) await S.elm.send(c, 1500);
  S.hdrPhys = null; await setHdr(false);
}
async function discover() {
  setStatus('Leyendo qué datos informa el auto…');
  const sup = new Set();
  for (let base = 0; base <= 0xE0; base += 0x20) {
    const r = OBD.parse((await ask('01' + H(base), 3000)).text, S.proto);
    const d = r.ecus[S.ecu] || r.ecus[OBD.mainEcu(r)];
    const m = d ? OBD.split01(d)[base] : null;
    if (!m) break;
    const pids = OBD.bitmapToPids(base, m);
    pids.forEach((p) => { if (!OBD.BITMAP.includes(p)) sup.add(p); });
    if (!pids.includes(base + 0x20)) break;
  }
  S.supported = sup;
  S.vin = await readVin();
  S.askCar = pickCar();
  S.batch = 1;
  const bt = [...sup].filter((p) => OBD.byPid.get(p) && OBD.byPid.get(p).b).slice(0, 3);
  if (S.isCan && bt.length >= 2) {
    const r = OBD.parse((await ask('01' + bt.map(H).join(''), 3000)).text, S.proto);
    const m = OBD.split01(r.ecus[S.ecu] || [], bt);
    if (bt.every((p) => m[p])) S.batch = 6;
  }
  for (const p of sup) if (OBD.byPid.get(p) && OBD.byPid.get(p).st) await readPids([p]);
  LS.set('car:' + carKey(), { sup: [...sup].map(H), proto: S.proto, t: Date.now() });
  await applyProfile();
  S.codes = { guardados: [], pendientes: [], t: 0 };
  await refreshCodes();
  if (sup.size) setStatus('Conectado. ' + sup.size + ' datos disponibles' + (S.batch > 1 ? ', pedidos agrupados de a ' + S.batch : '') + '.', 'ok');
  else setStatus('El adaptador conectó, pero el auto no informó ningún dato. Revisá que el contacto esté puesto y volvé a conectar.', 'warn');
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
  if (d.v != null && Number.isFinite(d.v)) { e.ser.push([t, d.v]); if (e.ser.length > 20000) e.ser.splice(0, 2000); }
  logRow(t, ID(p), Number.isFinite(d.v) ? +d.v.toFixed(4) : (d.txt != null ? String(d.txt) : ''), d.raw);
  S.pidN++; S.lastData = t;
}
async function readCustom(p) {
  const e = OBD.byPid.get(p);
  const pr = OBD.parse((await ask(e.req, 2500, true)).text, S.proto);
  const d = pr.ecus[S.ecu] || pr.ecus[OBD.mainEcu(pr)];
  const rq = OBD.hexToBytes(e.req);
  if (d && d[0] === rq[0] + 0x40 && rq.slice(1).every((b, i) => d[1 + i] === b) && d.length > rq.length) store(p, d.slice(rq.length), Date.now());
  else entry(p).miss++;
  return { pr, m: {} };
}
async function applyProfile() {
  const mode = LS.get('profile', 'auto');
  const built = OBD.PROFILES.find((p) => (mode === 'auto' ? S.vin && p.wmi.some((w) => S.vin.startsWith(w)) : p.id === mode));
  S.profile = built ? built.name : null;
  const user = LS.get('custom:' + carKey(), []).map((x) => Object.assign({}, x, { cat: 'Propios', user: true }));
  const norm = (r) => String(r || '').replace(/\s+/g, '').toUpperCase();
  const base = built ? built.pids.filter((x) => !user.some((u) => norm(u.req) === x.req)).map((x) => Object.assign({ cat: built.cat }, x)) : [];
  for (const p of [...S.supported]) if (p >= 0x10000) { S.supported.delete(p); S.data.delete(p); }
  const errores = OBD.registerCustom([...base, ...user]);
  const pids = [];
  for (const e of OBD.T.filter((x) => x.custom)) {
    S.data.delete(e.p);
    await readCustom(e.p);
    const d = S.data.get(e.p), ok = !!(d && d.last);
    if (ok) S.supported.add(e.p);
    pids.push({ id: e.id, nombre: e.n, propio: e.user, responde: ok, valor: ok && Number.isFinite(d.last.v) ? +d.last.v.toFixed(3) : null, crudo: ok ? d.last.raw : null });
  }
  return { errores, pids };
}
async function setCustom(list) {
  LS.set('custom:' + carKey(), list);
  if (!S.connected) return { errores: [], pids: [] };
  S.pause++;
  try { const r = await applyProfile(); buildGrid(); return r; } finally { S.pause--; }
}
async function refreshCodes() {
  if (S.codesBusy || !S.elm) return;
  S.codesBusy = true; S.pause++;
  try {
    const g = OBD.dtcs(OBD.parse((await ask('03', 4000)).text, S.proto), S.isCan, 0x43);
    const pe = OBD.dtcs(OBD.parse((await ask('07', 4000)).text, S.proto), S.isCan, 0x47);
    S.codes = { guardados: [...new Set(g.map((x) => x.code))], pendientes: [...new Set(pe.map((x) => x.code))], t: Date.now() };
  } catch (e) { S.codes.t = Date.now(); } finally { S.pause--; S.codesBusy = false; }
}
async function readPids(pids, ms = 2500) {
  if (pids.length === 1 && (OBD.byPid.get(pids[0]) || {}).custom) return readCustom(pids[0]);
  const r = await ask('01' + pids.map(H).join(''), ms);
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
    const pri = (p) => (S.focus.has(p) || S.fav.has(ID(p)) || S.visible.has(p) ? 0 : 1);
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
  paintStatus(); tickAlerts();
}, 1000);

// ---------- Códigos ----------
async function readDTCs() {
  if (!S.connected) throw new Error('No hay adaptador conectado');
  S.pause++;
  try {
    const out = { crudo: {} };
    for (const [k, m, sid] of [['guardados', '03', 0x43], ['pendientes', '07', 0x47], ['permanentes', '0A', 0x4A]]) {
      const r = await ask(m, 4000);
      out.crudo[m] = (r.text || '') + (r.timeout ? ' [sin respuesta completa]' : '');
      out[k] = OBD.dtcs(OBD.parse(r.text, S.proto), S.isCan, sid);
    }
    const ff = [];
    const pr = OBD.parse((await ask('020000', 3000)).text, S.proto);
    const d = pr.ecus[S.ecu];
    if (d && d[0] === 0x42) {
      const pids = OBD.bitmapToPids(0, d.slice(3, 7)).filter((p) => !OBD.BITMAP.includes(p));
      for (const p of pids) {
        const r = OBD.parse((await ask('02' + H(p) + '00', 2500)).text, S.proto);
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
  } finally { S.pause--; }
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
    ['Auto', S.car === 'simulador' ? 'simulador' : carName(S.car || LS.get('lastCar', null))],
    ['Perfil', S.connected ? (S.profile || 'OBD2 genérico') : '—'],
    ['Batería', S.volt || '—'],
    ['Ritmo', S.connected ? S.rate + ' pedidos/s · ' + S.pidRate + ' datos/s' : '—'],
    ['Puente con Claude', BR.cfg.on && BR.token ? (BR.err ? 'error: ' + BR.err : 'activo') : 'apagado'],
    ['Versión de la app', APP_VERSION]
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
      '<footer>' + esc(e.c) + ' · ' + (e.custom ? e.req : '01 ' + e.id) + '</footer></article>';
  }).join('') || '<p class="empty">Nada coincide con la búsqueda.</p>';
  for (const el of $$('.tile', g)) { tiles.set(+el.dataset.p, el); io.observe(el); }
  $('#count').textContent = S.connected ? S.supported.size + ' de ' + OBD.T.length + ' datos disponibles en este auto' : OBD.T.length + ' datos definidos por la norma';
  buildHero();
  paintTiles(true);
}
function buildHero() {
  const favs = [...S.fav].map((h) => OBD.byId(h)).filter(Boolean).slice(0, 4);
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
}
let lastPaint = 0;
(function frame(t) { if (t - lastPaint > 200) { lastPaint = t; paintTiles(false); } requestAnimationFrame(frame); })(0);

// ---------- Osciloscopio ----------
const TDIV = [0.5, 1, 2, 5, 10, 30, 60, 120, 300, 600];
const SC = { p: null, ti: 3, auto: true, vdiv: 1, yc: 0, hold: false, tEnd: 0, cur: null, drag: null, raf: 0, geom: null, lastT: -1 };
const ALM = Object.assign({ '05': { max: 110 }, '42': { min: 11.8, max: 15.5 }, '5C': { max: 130 } }, LS.get('alarms', {}));
const nice = (x) => { const e = Math.pow(10, Math.floor(Math.log10(x))), m = x / e; return +((m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * e).toPrecision(3); };
const stepV = (v, dir) => {
  const e = Math.pow(10, Math.floor(Math.log10(v) + 1e-9)), m = Math.round(v / e);
  return +(dir > 0 ? (m < 2 ? 2 * e : m < 5 ? 5 * e : 10 * e) : (m > 5 ? 5 * e : m > 2 ? 2 * e : m > 1 ? e : e / 2)).toPrecision(3);
};
const tLabel = (s) => (s < 1 ? s * 1000 + ' ms' : s < 60 ? s + ' s' : s / 60 + ' min');
const setAuto = (v) => { SC.auto = v; $('#scAuto').setAttribute('aria-pressed', v); };
function setHold(v) { SC.hold = v; SC.tEnd = Date.now(); $('#scHold').setAttribute('aria-pressed', v); $('#scHold').textContent = v ? 'Seguir' : 'Pausa'; }
function openDetail(p) {
  const e = OBD.byPid.get(p); if (!e) return;
  SC.p = p; SC.cur = null; SC.lastT = -1; setAuto(true); setHold(false);
  S.focus.clear(); S.focus.add(p);
  $('#dtTitle').textContent = e.n;
  $('#dtPid').textContent = (e.custom ? 'Pedido ' + e.req + (e.formula ? ' · fórmula ' + e.formula : '') : 'Modo 01, PID ' + e.id) + ' · ' + e.c + (S.connected && !S.supported.has(p) ? ' · este auto no lo informa' : '');
  const a = ALM[e.id] || {};
  $('#almMin').value = a.min != null ? a.min : ''; $('#almMax').value = a.max != null ? a.max : '';
  if (!$('#dDetail').open) $('#dDetail').showModal();
  cancelAnimationFrame(SC.raf);
  let last = 0;
  const tick = (t) => { if (!$('#dDetail').open) return; if (t - last > 60) { last = t; drawScope(); } SC.raf = requestAnimationFrame(tick); };
  SC.raf = requestAnimationFrame(tick);
}
function drawScope() {
  const e = OBD.byPid.get(SC.p); if (!e) return;
  const d = S.data.get(SC.p), last = d && d.last, now = Date.now();
  if (last && last.t !== SC.lastT) {
    SC.lastT = last.t;
    $('#dtVal').textContent = valueOf(e, last) + (last.v != null && e.u ? ' ' + e.u : '');
    $('#dtVals').innerHTML = last.vals ? last.vals.map((x) => '<li><span>' + esc(x[0]) + '</span><b>' + esc(typeof x[1] === 'number' ? fmt(x[1], x[2]) : x[1]) + ' ' + esc(x[2] || '') + '</b></li>').join('') : '';
  } else if (!last) $('#dtVal').textContent = '—';
  $('#dtRaw').textContent = last ? 'Crudo: ' + last.raw + ' · hace ' + ((now - last.t) / 1000).toFixed(1) + ' s' : 'Sin lecturas todavía';
  const cv = $('#scope'), w = cv.clientWidth, h = cv.clientHeight, dpr = devicePixelRatio || 1;
  if (!w || !h) return;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
  const tdiv = TDIV[SC.ti] * 1000, tEnd = SC.hold ? SC.tEnd : now, t0 = tEnd - 10 * tdiv;
  const ser = d ? d.ser : [], pts = [];
  for (let i = ser.length - 1; i >= 0; i--) { const s = ser[i]; if (s[0] > tEnd + tdiv) continue; if (s[0] < t0 - tdiv) break; pts.push(s); }
  pts.reverse();
  if (SC.auto && pts.length) {
    let lo = Infinity, hi = -Infinity;
    for (const s of pts) { if (s[1] < lo) lo = s[1]; if (s[1] > hi) hi = s[1]; }
    SC.vdiv = hi - lo > 1e-9 ? nice((hi - lo) / 6) : nice(Math.max(Math.abs(hi) / 20, 0.01));
    SC.yc = Math.round((lo + hi) / 2 / SC.vdiv) * SC.vdiv;
  }
  const L = 56, R = 8, T = 8, B = 24, pw = w - L - R, ph = h - T - B;
  const X = (t) => L + (t - t0) / (10 * tdiv) * pw, Y = (v) => T + ph / 2 - (v - SC.yc) / (8 * SC.vdiv) * ph;
  SC.geom = { L, pw, ph, tdiv };
  c.font = '12px Barlow, system-ui, sans-serif'; c.lineWidth = 1;
  for (let i = 0; i <= 10; i++) { const x = Math.round(L + pw * i / 10) + 0.5; c.strokeStyle = i === 5 ? '#3b4854' : '#232c34'; c.beginPath(); c.moveTo(x, T); c.lineTo(x, T + ph); c.stroke(); }
  c.fillStyle = '#8e9aa6'; c.textAlign = 'right'; c.textBaseline = 'middle';
  const dec = SC.vdiv >= 1 ? 0 : Math.min(4, Math.ceil(-Math.log10(SC.vdiv)));
  for (let j = 0; j <= 8; j++) { const y = Math.round(T + ph * j / 8) + 0.5; c.strokeStyle = j === 4 ? '#3b4854' : '#232c34'; c.beginPath(); c.moveTo(L, y); c.lineTo(L + pw, y); c.stroke(); c.fillText((SC.yc + (4 - j) * SC.vdiv).toFixed(dec), L - 6, y); }
  c.textBaseline = 'alphabetic';
  for (let i = 0; i <= 10; i += pw < 520 ? 5 : 2) {
    const sec = (10 - i) * TDIV[SC.ti];
    c.textAlign = i === 0 ? 'left' : i === 10 ? 'right' : 'center';
    c.fillText(i === 10 ? (SC.hold ? 'pausado' : 'ahora') : '−' + (sec < 60 ? sec + ' s' : +(sec / 60).toFixed(1) + ' min'), L + pw * i / 10, h - 7);
  }
  c.save(); c.beginPath(); c.rect(L, T, pw, ph); c.clip();
  const al = ALM[e.id] || {};
  c.setLineDash([6, 5]); c.strokeStyle = '#ff5d5d';
  for (const v of [al.min, al.max]) if (v != null) { c.beginPath(); c.moveTo(L, Y(v)); c.lineTo(L + pw, Y(v)); c.stroke(); }
  c.setLineDash([]);
  c.strokeStyle = '#f47413'; c.lineWidth = 2; c.lineJoin = 'round'; c.beginPath();
  pts.forEach((s, i) => { const x = X(s[0]), y = Y(s[1]); i ? c.lineTo(x, y) : c.moveTo(x, y); });
  c.stroke();
  if (pts.length && pts.length < 120) { c.fillStyle = '#f47413'; for (const s of pts) { c.beginPath(); c.arc(X(s[0]), Y(s[1]), 2.5, 0, 6.3); c.fill(); } }
  let curTxt = '';
  if (SC.cur != null && pts.length) {
    const tc = t0 + (SC.cur - L) / pw * 10 * tdiv; let best = pts[0];
    for (const s of pts) if (Math.abs(s[0] - tc) < Math.abs(best[0] - tc)) best = s;
    c.strokeStyle = '#eaf0f4'; c.lineWidth = 1; c.beginPath(); c.moveTo(X(best[0]), T); c.lineTo(X(best[0]), T + ph); c.stroke();
    c.fillStyle = '#eaf0f4'; c.beginPath(); c.arc(X(best[0]), Y(best[1]), 4, 0, 6.3); c.fill();
    curTxt = 'Cursor: ' + fmt(best[1], e.u) + ' ' + e.u + ', hace ' + ((now - best[0]) / 1000).toFixed(1) + ' s';
  }
  c.restore();
  if (!pts.length) { c.fillStyle = '#8e9aa6'; c.textAlign = 'center'; c.fillText(last && last.v == null ? 'Este dato no es numérico: los valores están abajo.' : 'Esperando datos…', L + pw / 2, T + ph / 2); }
  $('#tLbl').textContent = tLabel(TDIV[SC.ti]) + '/div';
  $('#vLbl').textContent = SC.vdiv + (e.u ? ' ' + e.u : '') + '/div';
  const vis = pts.filter((s) => s[0] >= t0 && s[0] <= tEnd).map((s) => s[1]);
  $('#dtStats').textContent = vis.length ? 'Mín. ' + fmt(Math.min(...vis), e.u) + ' · Prom. ' + fmt(vis.reduce((x, y) => x + y, 0) / vis.length, e.u) + ' · Máx. ' + fmt(Math.max(...vis), e.u) + ' · ' + vis.length + ' muestras' + (vis.length > 1 ? ' (' + (vis.length / (10 * TDIV[SC.ti])).toFixed(1) + ' por segundo)' : '') : '';
  $('#dtCur').textContent = curTxt;
}
$('#tM').onclick = () => { SC.ti = Math.max(0, SC.ti - 1); };
$('#tP').onclick = () => { SC.ti = Math.min(TDIV.length - 1, SC.ti + 1); };
$('#vM').onclick = () => { setAuto(false); SC.vdiv = Math.max(0.001, stepV(SC.vdiv, -1)); };
$('#vP').onclick = () => { setAuto(false); SC.vdiv = Math.min(100000, stepV(SC.vdiv, 1)); };
$('#yUp').onclick = () => { setAuto(false); SC.yc -= SC.vdiv; };
$('#yDn').onclick = () => { setAuto(false); SC.yc += SC.vdiv; };
$('#scAuto').onclick = () => setAuto(!SC.auto);
$('#scHold').onclick = () => setHold(!SC.hold);
$('#scFull').onclick = () => { const d = $('#dDetail'); if (document.fullscreenElement) document.exitFullscreen(); else if (d.requestFullscreen) d.requestFullscreen().catch(() => {}); };
{
  const cv = $('#scope');
  cv.addEventListener('pointerdown', (ev) => { try { cv.setPointerCapture(ev.pointerId); } catch (e) {} SC.drag = { x: ev.offsetX, y: ev.offsetY, yc: SC.yc, tEnd: SC.tEnd, axis: null }; SC.cur = ev.offsetX; });
  cv.addEventListener('pointermove', (ev) => {
    const g = SC.geom; if (!g) return;
    if (!SC.drag) { if (ev.pointerType === 'mouse') SC.cur = ev.offsetX; return; }
    const dx = ev.offsetX - SC.drag.x, dy = ev.offsetY - SC.drag.y;
    if (!SC.drag.axis) { if (Math.abs(dx) + Math.abs(dy) < 8) return; SC.drag.axis = Math.abs(dy) > Math.abs(dx) ? 'y' : 'x'; SC.cur = null; }
    if (SC.drag.axis === 'y') { setAuto(false); SC.yc = SC.drag.yc + dy / g.ph * 8 * SC.vdiv; }
    else if (SC.hold) SC.tEnd = Math.min(Date.now(), SC.drag.tEnd - dx / g.pw * 10 * g.tdiv);
  });
  const up = () => { SC.drag = null; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse' && !SC.drag) SC.cur = null; });
  cv.addEventListener('wheel', (ev) => { ev.preventDefault(); const dir = ev.deltaY > 0 ? 1 : -1; if (ev.shiftKey) $(dir > 0 ? '#vP' : '#vM').click(); else $(dir > 0 ? '#tP' : '#tM').click(); }, { passive: false });
}
const saveAlarm = () => {
  const e = OBD.byPid.get(SC.p); if (!e) return;
  const mn = $('#almMin').value, mx = $('#almMax').value, a = {};
  if (mn !== '' && Number.isFinite(+mn)) a.min = +mn;
  if (mx !== '' && Number.isFinite(+mx)) a.max = +mx;
  if (a.min == null && a.max == null) ALM[e.id] = {}; else ALM[e.id] = a;
  LS.set('alarms', ALM);
};
$('#almMin').onchange = saveAlarm; $('#almMax').onchange = saveAlarm;

// ---------- Alertas ----------
const WARN_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.6 1.3 21h21.4L12 2.6zm-1.1 6.9h2.2v6h-2.2v-6zm0 7.6h2.2v2.2h-2.2v-2.2z"/></svg>';
let alHtml = '', alKeys = [];
function tickAlerts() {
  const a = [], now = Date.now();
  if (S.connected) {
    const m = S.data.get(0x01), raw = m && m.last ? OBD.hexToBytes(m.last.raw) : null;
    const mil = raw ? !!(raw[0] & 0x80) : false, n = raw ? raw[0] & 0x7f : null;
    if (!S.codesBusy && !S.pause && ((n != null && n !== S.codes.guardados.length && now - S.codes.t > 15000) || now - S.codes.t > 120000)) refreshCodes();
    if (mil || S.codes.guardados.length) a.push({ k: 'mil:' + S.codes.guardados.join(), sev: 'err', t: mil ? 'Testigo de motor encendido' : 'El auto tiene códigos de falla guardados', d: S.codes.guardados.length ? S.codes.guardados.map((c) => c + ': ' + OBD.dtcText(c)) : [(n || 0) + ' códigos guardados'], btn: 'codes' });
    if (S.codes.pendientes.length) a.push({ k: 'pend:' + S.codes.pendientes.join(), sev: 'warn', t: 'Fallas detectadas en este viaje, todavía sin confirmar', d: S.codes.pendientes.map((c) => c + ': ' + OBD.dtcText(c)), btn: 'codes' });
    for (const id in ALM) {
      const e = OBD.byId(id), d = e && S.data.get(e.p), lim = ALM[id];
      if (!d || !d.last || !Number.isFinite(d.last.v) || now - d.last.t > 15000) continue;
      if (lim.max != null && d.last.v > lim.max) a.push({ k: 'hi:' + id, sev: 'err', t: e.n + ': valor alto', d: [fmt(d.last.v, e.u) + ' ' + e.u + ' (límite ' + lim.max + ')'], pid: e.p });
      if (lim.min != null && d.last.v < lim.min) a.push({ k: 'lo:' + id, sev: 'warn', t: e.n + ': valor bajo', d: [fmt(d.last.v, e.u) + ' ' + e.u + ' (límite ' + lim.min + ')'], pid: e.p });
    }
    if (S.fails > 6) a.push({ k: 'com', sev: 'warn', t: 'El auto dejó de contestar', d: ['¿Se apagó el contacto?'] });
  }
  try {
    if (!HL.eval || now - HL.evalT > 60000) { HL.eval = SALUD.evaluate(hlLoad(hlVin())); HL.evalT = now; }
    for (const k of SALUD.KEYS) { const r = HL.eval[k]; if (r && (r.estado === 'cambió' || r.estado === 'fuera de rango')) a.push({ k: 'salud:' + k + ':' + r.estado, sev: 'warn', t: 'Salud del auto: ' + r.name.toLowerCase() + ' ' + r.estado, d: [r.detalle || ''], btn: 'health' }); }
  } catch (e) {}
  S.alerts = a;
  const html = a.map((x) => '<div class="al ' + x.sev + '">' + WARN_ICON + '<div><b>' + esc(x.t) + '</b>' + x.d.map((y) => '<span>' + esc(y) + '</span>').join('') + '</div>' + (x.btn === 'health' ? '<button data-al-health>Ver salud</button>' : x.btn ? '<button data-al="codes">Ver códigos</button>' : x.pid != null ? '<button data-al-pid="' + x.pid + '">Ver</button>' : '') + '</div>').join('');
  if (html !== alHtml) { alHtml = html; const box = $('#alerts'); box.innerHTML = html; box.hidden = !a.length; }
  const keys = a.map((x) => x.k);
  if (keys.some((k) => !alKeys.includes(k)) && navigator.vibrate) { try { navigator.vibrate([200, 100, 200]); } catch (e) {} }
  alKeys = keys;
}
$('#alerts').addEventListener('click', (ev) => {
  if (ev.target.closest('[data-al]')) showCodes();
  if (ev.target.closest('[data-al-health]')) openHealth();
  const b = ev.target.closest('[data-al-pid]'); if (b) openDetail(+b.dataset.alPid);
});

// ---------- Auto y datos propios ----------
function paintCar() {
  const mode = LS.get('profile', 'auto');
  $('#carProf').innerHTML = [['auto', 'Automático, según el VIN'], ['none', 'Ninguno'], ...OBD.PROFILES.map((p) => [p.id, p.name])].map(([v, t]) => '<option value="' + v + '"' + (v === mode ? ' selected' : '') + '>' + esc(t) + '</option>').join('');
  const act = OBD.PROFILES.find((p) => p.name === S.profile);
  $('#carNote').textContent = !S.connected ? 'Conectá el adaptador para detectar el perfil y probar datos.' : S.profile ? 'Perfil activo: ' + S.profile + '. ' + (act ? act.nota : '') : 'Este auto no tiene perfil de marca: se muestran sólo los datos estándar.';
  const cs = OBD.T.filter((e) => e.custom);
  $('#carList').innerHTML = cs.length ? '<ul class="sess">' + cs.map((e) => {
    const d = S.data.get(e.p);
    return '<li><div><b>' + esc(e.n) + '</b><br><span class="mute">' + e.req + (e.formula ? ' · ' + esc(e.formula) : '') + ' · ' + (S.supported.has(e.p) ? 'responde' + (d && d.last ? ': ' + esc(valueOf(e, d.last)) + ' ' + esc(e.u) : '') : 'no responde') + '</span></div>' + (e.user ? '<button class="ghost" data-cdel="' + e.req + '">Quitar</button>' : '') + '</li>';
  }).join('') + '</ul>' : '<p class="mute">Ninguno todavía.</p>';
}
$('#carProf').onchange = async (ev) => { LS.set('profile', ev.target.value); await setCustom(LS.get('custom:' + carKey(), [])); paintCar(); };
$('#carList').addEventListener('click', async (ev) => {
  const b = ev.target.closest('[data-cdel]'); if (!b) return;
  await setCustom(LS.get('custom:' + carKey(), []).filter((x) => String(x.req).replace(/\s+/g, '').toUpperCase() !== b.dataset.cdel)); paintCar();
});
$('#cpAdd').onclick = async () => {
  const x = { name: $('#cpName').value.trim(), req: $('#cpReq').value.replace(/\s+/g, '').toUpperCase(), formula: $('#cpFormula').value.trim(), unit: $('#cpUnit').value.trim() };
  const msg = $('#cpMsg');
  if (!OBD.READ_REQ.test(x.req)) { msg.textContent = 'El pedido tiene que ser de lectura: modo 01, 09, 21 o 22 seguido del identificador, en hexadecimal.'; return; }
  try { if (x.formula) OBD.compile(x.formula); } catch (e) { msg.textContent = 'Fórmula: ' + e.message; return; }
  if (!S.connected) { msg.textContent = 'Conectá el adaptador para poder probarlo.'; return; }
  msg.textContent = 'Probando…';
  const list = LS.get('custom:' + carKey(), []).filter((y) => String(y.req).replace(/\s+/g, '').toUpperCase() !== x.req); list.push(x);
  const r = await setCustom(list), hit = r.pids.find((p) => p.id === x.req.slice(0, 2) + ':' + x.req.slice(2));
  msg.textContent = hit && hit.responde ? 'Responde: ' + (hit.valor != null ? hit.valor + ' ' + x.unit : 'crudo ' + hit.crudo) + '. Ya está en el tablero.' : 'El auto no respondió a ese pedido. Quedó guardado; lo podés quitar de la lista.';
  paintCar();
};

// ---------- Registro en el teléfono (IndexedDB) ----------
const DB = { db: null, sess: null, buf: [], gpsId: null };
const REC = Object.assign({ auto: true, every: 60, gps: false, acc: false }, LS.get('rec', {}));
function idb() {
  if (DB.db) return Promise.resolve(DB.db);
  return new Promise((res, rej) => {
    const r = indexedDB.open('obd-dash', 2);
    r.onupgradeneeded = () => {
      const d = r.result, has = (n) => d.objectStoreNames.contains(n);
      if (!has('sessions')) d.createObjectStore('sessions', { keyPath: 'id' });
      if (!has('rows')) d.createObjectStore('rows', { autoIncrement: true }).createIndex('s', 's');
      if (!has('fotos')) d.createObjectStore('fotos', { keyPath: 'id' }); // fotos de tickets del registro
    };
    r.onsuccess = () => { DB.db = r.result; res(DB.db); };
    r.onerror = () => rej(r.error);
  });
}
const tx = (store, mode, fn) => idb().then((d) => new Promise((res, rej) => { const t = d.transaction(store, mode); const out = fn(t); t.oncomplete = () => res(out); t.onerror = () => rej(t.error); }));
async function startSession() {
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
  DB.sess = { id: Date.now(), inicio: new Date().toISOString(), fin: null, vin: S.vin, car: S.demo ? 'simulador' : carKey(), adaptador: S.t ? S.t.name : '', simulador: S.demo, filas: 0 };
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
async function endSession() { stopGps(); stopAcc(); await flush(); const se = DB.sess; DB.sess = null; if (se) { healthTrip(se).catch(() => {}); tripDone(se).catch(() => {}); } if (S.car === 'simulador') { S.car = null; paintCarSel(); } }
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
    const e = r.p === 'GPS' || r.p === 'ACC' ? null : OBD.byId(r.p);
    const nm = r.p === 'GPS' ? 'GPS: latitud longitud km/h precisión_m' : r.p === 'ACC' ? 'Acelerómetro: ax ay az con gravedad (m/s²), ax ay az sin gravedad (m/s²), rotación alfa beta gama (°/s)' : e ? e.n : '';
    out.push([new Date(r.t).toISOString(), r.t, r.p, '"' + nm + '"', typeof r.v === 'number' ? r.v : '"' + String(r.v).replace(/"/g, "'") + '"', e ? e.u : '', r.raw].join(','));
  }
  const d = new Date(se.id);
  bajar('obd-' + (se.vin || (se.simulador ? 'simulador' : 'auto')) + '-' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '-' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0') + '.csv', out.join('\n'), 'text/csv');
}
async function deleteSession(id) {
  const rows = await tx('rows', 'readonly', (t) => t.objectStore('rows').index('s').getAllKeys(IDBKeyRange.only(id))).then((r) => r.result || []);
  await tx(['rows', 'sessions'], 'readwrite', (t) => { const r = t.objectStore('rows'); for (const k of rows) r.delete(k); t.objectStore('sessions').delete(id); });
}
function exportCSV() { if (DB.sess) exportSession(DB.sess.id); else openLogs(); }
async function openLogs() {
  $('#recAuto').checked = REC.auto; $('#recEvery').value = String(REC.every); $('#recGps').checked = REC.gps; $('#recAcc').checked = REC.acc;
  $('#recCap').textContent = NAT ? 'Foxio también graba con la app cerrada o la pantalla apagada. En ese caso no guarda la posición, el acelerómetro ni los datos propios.' : recuerda()
    ? 'Este Chrome recuerda adaptadores: la conexión automática funciona mientras la app esté abierta y a la vista.'
    : 'Este Chrome todavía no recuerda adaptadores. En Ajustes, "Conexión automática", está cómo activarlo.';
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
  LS.set('rec', REC); if (NAT) NAT.auto(REC.auto);
  if (DB.sess) { REC.gps ? startGps() : stopGps(); REC.acc ? startAcc() : stopAcc(); }
  if (REC.auto) { S.manualOff = false; AU.t = 0; AU.n = 0; }
}
// Conexión automática: con la app a la vista, busca los adaptadores que ya se eligieron una vez y conecta sin tocar nada.
// Chrome sólo los recuerda si tiene activada la opción FLAG (al 31/12/2026 viene apagada).
const FLAG = 'chrome://flags/#enable-web-bluetooth-new-permissions-backend';
const recuerda = () => !!NAT || !!(navigator.bluetooth && navigator.bluetooth.getDevices);
const AU = { busy: false, stop: null, t: 0, n: 0, fallo: null };
// Después de reabrir Chrome, gatt.connect() falla ("no longer in range") hasta que el adaptador se ve en el aire:
// por eso primero se escuchan sus anuncios. Si hay varios adaptadores, espera un poco más y prefiere el último usado,
// salvo que sea el que acaba de fallar (dos autos en el mismo garage).
function verCerca(devs, ms, signal) {
  return new Promise((res) => {
    const vistos = new Set(), offs = []; let timer = null;
    const fin = () => { clearTimeout(timer); offs.forEach((f) => f()); signal.removeEventListener('abort', fin); res(vistos); };
    for (const d of devs) {
      const ac = new AbortController();
      const on = () => { if (!vistos.size) { clearTimeout(timer); timer = setTimeout(fin, devs.length > 1 ? 1500 : 0); } vistos.add(d); };
      d.addEventListener('advertisementreceived', on);
      offs.push(() => { d.removeEventListener('advertisementreceived', on); ac.abort(); });
      d.watchAdvertisements({ signal: ac.signal }).catch(() => {});
    }
    timer = setTimeout(fin, ms); signal.addEventListener('abort', fin);
  });
}
async function autoConnect() {
  if (!REC.auto || S.manualOff || S.connected || S.connecting || S.t || AU.busy || !recuerda()) return;
  // Los primeros intentos son seguidos (subirse al auto y después dar contacto); si no aparece, al ritmo elegido en Registros.
  if (Date.now() - AU.t < (AU.n < 12 ? 10 : REC.every) * 1000) return;
  AU.busy = true; const ac = AU.stop = new AbortController();
  try {
    if (NAT) { const d = natAdaptador(); if (d && document.visibilityState === 'visible') await connect(false, false, d); return; }
    const devs = await navigator.bluetooth.getDevices();
    const orden = (l) => [...l].sort((a, b) => (a.id === AU.fallo) - (b.id === AU.fallo) || (b.id === LS.get('lastDevId', '')) - (a.id === LS.get('lastDevId', '')));
    let d = orden(devs)[0];
    if (d && d.watchAdvertisements && document.visibilityState === 'visible') {
      setStatus('Buscando ' + (devs.length > 1 ? 'tus adaptadores' : d.name || 'el adaptador') + '…');
      const v = await verCerca(devs, 15000, ac.signal);
      if (v.size) d = orden(v)[0];
      else if (!ac.signal.aborted) setStatus('No encuentro el adaptador cerca. Lo sigo buscando mientras la app esté abierta.', 'warn');
    }
    if (d && !ac.signal.aborted && !S.connecting && !S.connected) { await connect(false, false, d); AU.fallo = S.connected ? null : d.id; }
  } catch (e) {} finally { AU.busy = false; AU.t = Date.now(); AU.n = S.connected ? 0 : AU.n + 1; }
}
setInterval(autoConnect, 2000); setTimeout(autoConnect, 300);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { AU.t = 0; AU.n = 0; autoConnect(); } else if (AU.stop) AU.stop.abort(); // Chrome corta la búsqueda con la app oculta
});
function paintAuto() {
  const si = recuerda();
  $('#auTxt').textContent = NAT ? (!natAdaptador() ? 'Elegí el adaptador una vez, en Bajo el capó. Después Foxio se conecta y graba sola, aunque no abras la app.' : REC.auto ? 'Lista. Foxio se conecta y graba sola, aunque no abras la app.' : 'Está apagada. Se prende en Bajo el capó, Registros.')
    : !navigator.bluetooth ? 'Este navegador no puede usar el adaptador.'
    : !si ? 'Falta un paso, una sola vez: este Chrome todavía no recuerda el adaptador.'
      : !REC.auto ? 'Está apagada. Se prende en Bajo el capó, Registros.'
        : 'Lista. Cuando abrís la app, se conecta sola con el adaptador que ya elegiste.';
  $('#auPasos').hidden = si || !navigator.bluetooth;
}
$('#auCopiar').onclick = async () => { try { await navigator.clipboard.writeText(FLAG); $('#auCopiar').textContent = 'Copiada'; } catch (e) { $('#auCopiar').textContent = 'Mantené apretada la dirección para copiarla'; } };

// ---------- Salud del auto: avisos de cambio respecto del propio auto (cálculo en src/health.js) ----------
const HL = { demo: null, eval: null, evalT: 0 };
const hlKey = (vin) => 'salud:' + (vin || 'sin-vin');
const hlVin = () => (LS.get('demoOn', false) ? 'demo' : S.connected && !S.demo ? carKey() : LS.get('lastCar', null) || LS.get('salud:lastVin', null));
const hlLoad = (vin) => LS.get(hlKey(vin), null) || SALUD.newState();
// Al cerrar cada conexión: resumen del viaje y guardado. El simulador de conexión no cuenta.
// Devuelve qué pasó con el viaje: 'cuenta', 'corto', 'parado' (motor sin girar) o 'arreglo' (anterior al último arreglo anotado).
async function healthTrip(se, tarde) {
  if (se.simulador) return null;
  const rows = (await sessionRows(se.id)).filter((r) => typeof r.v === 'number').map((r) => ({ t: r.t, id: r.p, v: r.v }));
  const key = se.car || se.vin;
  if (!key || key === 'sin-vin') return null; // sin auto elegido no se mezcla con nada
  const st = hlLoad(key), tab = SALUD.toTable(rows);
  if (st.trips.some((x) => x.t === se.id)) return 'cuenta';
  if (tarde) {
    if (!(SALUD.summary(tab).dur >= 10)) return 'corto';
    // Si está en la lista de viajes terminó bien y Salud ya lo contó: si no figura es porque un arreglo reinició la cuenta
    if (SALUD.counted(st, se.id) || LS.get('viajes:' + key, []).some((x) => x.t === se.id)) return 'arreglo';
    if (!SALUD.running(tab)) return 'parado';
  }
  if (!SALUD.addTrip(st, tab, se.id)) return 'corto';
  st.trips.sort((a, b) => a.t - b.t);
  LS.set(hlKey(key), st);
  HL.eval = null; tickAlerts();
  return 'cuenta';
}
// Si Android cierra la app antes de que se corte la conexión, endSession no corre: el viaje queda en Registros sin analizar.
// Al abrir, y cada 5 minutos, se analizan esos viajes. Se espera a que lleven 5 minutos sin filas nuevas, por si otra ventana los está grabando.
// Sólo se anota el resultado en la ficha de cada grabación; las lecturas no se tocan. Si cambia el criterio se sube ANALISIS y se miran todas de nuevo.
const QUIETO = 5 * 60000, ANALISIS = 2;
let recuperando = false;
async function recoverTrips() {
  if (recuperando || NQ.imp) return; recuperando = true;
  try {
    for (const se of (await sessions()).reverse()) {
      const key = se.car || se.vin;
      if (se.analizado === ANALISIS || se.simulador || !key || key === 'sin-vin' || (DB.sess && DB.sess.id === se.id) || Date.now() - (se.fin ? Date.parse(se.fin) : se.id) < QUIETO) continue;
      try { // un viaje que no se puede leer no frena a los demás
        const motivo = await healthTrip(se, true); await tripDone(se);
        await tx('sessions', 'readwrite', (t) => t.objectStore('sessions').put(Object.assign({}, se, { analizado: ANALISIS, motivo })));
      } catch (e) {}
    }
  } catch (e) {} finally { recuperando = false; }
}
setTimeout(recoverTrips, 1500); setInterval(recoverTrips, QUIETO);
const hlState = () => HL.demo || hlLoad(hlVin());
function hlSpark(r) {
  const x = r.serie; if (x.length < 2) return '';
  const lo0 = r.banda ? r.banda[0] - r.banda[1] : Math.min(...x), hi0 = r.banda ? r.banda[0] + r.banda[1] : Math.max(...x);
  const lo = Math.min(lo0, ...x), hi = Math.max(hi0, ...x), sp = hi - lo || 1, W = 300, Hh = 60;
  const X = (i) => (i / (x.length - 1)) * W, Y = (v) => Hh - 4 - ((v - lo) / sp) * (Hh - 8);
  const band = r.banda ? '<rect x="0" y="' + Y(hi0).toFixed(1) + '" width="' + W + '" height="' + Math.max(1, Y(lo0) - Y(hi0)).toFixed(1) + '" fill="currentColor" opacity=".12"/>' : '';
  return '<svg viewBox="0 0 ' + W + ' ' + Hh + '" preserveAspectRatio="none" aria-hidden="true">' + band + '<polyline fill="none" stroke="var(--acc)" stroke-width="2" points="' + x.map((v, i) => X(i).toFixed(1) + ',' + Y(v).toFixed(1)).join(' ') + '"/></svg>';
}
// Cuánta información hay guardada de este auto. Crece mientras graba: así se ve que los viajes se están guardando.
async function paintSaved() {
  const el = $('#hlSaved'), car = hlVin(); el.hidden = !!HL.demo || !car || car === 'demo'; if (el.hidden) return;
  try {
    const l = (await sessions()).filter((x) => !x.simulador && (x.car || x.vin) === car && x.filas > 0), trips = hlLoad(car).trips, n = trips.length, no = {};
    for (const x of l) if (!trips.some((t) => t.t === x.id) && !(DB.sess && DB.sess.id === x.id)) { const m = x.analizado !== ANALISIS ? 'falta' : x.motivo === 'cuenta' ? 'arreglo' : x.motivo; no[m] = (no[m] || 0) + 1; }
    const PQ = { corto: 'de menos de 10 minutos', parado: 'con el motor parado', arreglo: 'de antes del último arreglo que anotaste', falta: 'todavía sin analizar' };
    const porque = Object.keys(PQ).filter((k) => no[k]).map((k) => no[k] + ' ' + PQ[k]).join(', ');
    const min = Math.round(l.reduce((a, x) => a + (x.fin ? Date.parse(x.fin) - x.id : 0), 0) / 60000), datos = l.reduce((a, x) => a + x.filas, 0);
    if (HL.demo || hlVin() !== car) return;
    const h = Math.floor(min / 60);
    el.innerHTML = '<b>Información guardada:</b> ' + REG.miles(datos) + (datos === 1 ? ' dato' : ' datos') + ' en ' + l.length + (l.length === 1 ? ' grabación' : ' grabaciones') + ' (' + (h ? h + ' h ' : '') + (min % 60) + ' min).<br><b>Viajes que cuentan:</b> ' + n + (n < 10 ? ' de los 10 que hacen falta como mínimo.' : '.') + (porque ? '<br><b>No cuentan:</b> ' + porque + '.' : '') + (DB.sess && !DB.sess.simulador && DB.sess.car === car ? '<br>Grabando ahora: este viaje se suma al terminar.' : '');
  } catch (e) { el.textContent = 'No puedo leer lo guardado: ' + e.message; }
}
setInterval(() => { if ($('#dHealth').open) paintSaved(); }, 2000);
function paintHealth() {
  paintSaved();
  const st = hlState(), ev = SALUD.evaluate(st), info = st.info || {};
  $('#hlCar').textContent = HL.demo
    ? 'Ejemplo simulado: 45 viajes inventados por el simulador para mostrar cómo funciona. No son datos de ningún auto y no se guardan.'
    : (hlVin() ? carName(hlVin()) : 'Ningún auto elegido') + '. Un viaje cuenta si dura 10 minutos o más.' + (S.connected && carKey() === 'sin-vin' ? ' Este viaje no se va a analizar hasta que elijas qué auto es.' : '');
  $('#hlCards').innerHTML = SALUD.KEYS.map((k) => {
    const r = ev[k];
    const det = r.detalle || (r.estado === 'normal' ? 'Dentro de lo habitual para este auto. Puede ver cambios de ' + String(r.ve).replace('.', ',') + ' ' + r.unit + ' o más.'
      : r.estado === 'sin datos' ? (k === 'caudal' ? 'El auto no informa caudal de aire, o todavía no hubo viajes válidos.' : k === 'temp' ? 'Hace falta un viaje de 30 minutos o más.' : 'Todavía no hubo viajes válidos.') : '');
    return '<div class="hc" data-s="' + esc(r.estado) + '"><b>' + esc(r.name) + '</b><span class="st">' + esc(r.estado[0].toUpperCase() + r.estado.slice(1)) + '</span>' + hlSpark(r) + '<span class="note">' + esc(det) + '</span>' +
      (!HL.demo && (r.estado === 'cambió' || r.estado === 'fuera de rango') ? '<span class="row"><span class="note">¿El aviso tenía razón?</span><button class="ghost" data-hlv="1" data-k="' + k + '">Sí</button><button class="ghost" data-hlv="-1" data-k="' + k + '">No</button><button class="ghost" data-hlv="0" data-k="' + k + '">No sé todavía</button></span>' : '') + '</div>';
  }).join('');
  $('#hlModel').value = info.modelo || ''; $('#hlYear').value = info.anio || ''; $('#hlKm').value = info.km || ''; $('#hlGnc').checked = !!info.gnc;
  ['#hlModel', '#hlYear', '#hlKm', '#hlGnc', '#hlEvAdd', '#hlEvText', '#hlEvType'].forEach((id) => ($(id).disabled = !!HL.demo));
  $$('[data-hldemo]').forEach((b) => b.setAttribute('aria-pressed', String(HL.demo ? HL.demo.escenario === b.dataset.hldemo : b.dataset.hldemo === 'real')));
}
function openHealth() { HL.demo = null; $('#hlMsg').textContent = ''; paintHealth(); $('#dHealth').showModal(); }
function saveHealthInfo() {
  if (HL.demo) return;
  const st = hlLoad(hlVin());
  const km = +$('#hlKm').value || null, old = st.info || {};
  st.info = { modelo: $('#hlModel').value.trim(), anio: +$('#hlYear').value || null, km, kmT: km && km !== old.km ? Date.now() : old.kmT || null, gnc: $('#hlGnc').checked };
  LS.set(hlKey(hlVin()), st); HL.eval = null; paintHealth();
}
['#hlModel', '#hlYear', '#hlKm', '#hlGnc'].forEach((id) => ($(id).onchange = saveHealthInfo));
$('#hlEvAdd').onclick = () => {
  if (HL.demo) return;
  const b = $('#hlEvAdd');
  if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tocá de nuevo: la app vuelve a aprender desde cero'; return; }
  b.dataset.sure = ''; b.textContent = 'Guardar y reiniciar la referencia';
  const st = hlLoad(hlVin());
  SALUD.addEvent(st, { t: Date.now(), tipo: $('#hlEvType').value, texto: $('#hlEvText').value.trim(), km: +$('#hlKm').value || null, codigos: S.codes.guardados.slice() });
  LS.set(hlKey(hlVin()), st); $('#hlEvText').value = ''; HL.eval = null;
  $('#hlMsg').textContent = 'Guardado. La app vuelve a aprender desde el próximo viaje.';
  paintHealth();
};
$('#hlExport').onclick = () => {
  bajar('salud-' + (HL.demo ? 'simulado' : hlVin() || 'auto') + '.json', JSON.stringify({ app: 'Foxio Móvil', version: APP_VERSION, vin: HL.demo ? 'simulado' : hlVin(), salud: hlState() }, null, 1), 'application/json');
};
$('#hlDemo').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-hldemo]'); if (!b) return;
  if (b.dataset.hldemo === 'real') { HL.demo = null; paintHealth(); return; }
  $('#hlCar').textContent = 'Simulando 45 viajes…';
  setTimeout(() => { HL.demo = SALUD.demoState(b.dataset.hldemo); HL.demo.escenario = b.dataset.hldemo; paintHealth(); }, 30);
});
$('#bHealth').onclick = openHealth;
$('#hlCards').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-hlv]'); if (!b) return;
  const r = SALUD.evaluate(hlState())[b.dataset.k];
  opinar({ que: 'salud', numero: b.dataset.k, estado: r.estado, voto: +b.dataset.hlv });
  $('#hlMsg').textContent = 'Anotado, gracias. Sirve para medir qué tan seguido acierta.';
});

// ---------- Autos: cada auto guarda lo suyo (salud, datos propios, datos que informa) ----------
// Clave del auto: el VIN si el auto lo informa (0902, o 22F190 en autos como el Chery Tiggo).
// Sin VIN: un auto con nombre elegido por el usuario, recordado por adaptador.
const CARS = { list: LS.get('cars', []), byDev: LS.get('carByDev', {}) };
const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/;
const carKey = () => S.car || 'sin-vin';
const carName = (k) => { if (k === 'demo') return 'Auto de ejemplo'; const c = CARS.list.find((x) => x.key === k); return c ? c.name : k && k.length === 17 ? 'Auto ' + k.slice(-6) : 'Sin elegir'; };
function saveCars() { LS.set('cars', CARS.list); LS.set('carByDev', CARS.byDev); }
function addCar(key, name) { let c = CARS.list.find((x) => x.key === key); if (!c) { c = { key, name: name || carName(key) }; CARS.list.push(c); } else if (name) c.name = name; saveCars(); return c; }
// Lo guardado antes de separar autos quedó como "sin-vin": pasa una sola vez al primer auto identificado.
function migrateSinVin(key) {
  if (LS.get('sinVinMigrado', false) || key === 'sin-vin') return;
  for (const p of ['custom', 'salud', 'car']) { const v = LS.get(p + ':sin-vin', null); if (v != null && LS.get(p + ':' + key, null) == null) { LS.set(p + ':' + key, v); try { localStorage.removeItem(p + ':sin-vin'); } catch (e) {} } }
  LS.set('sinVinMigrado', true);
}
async function readVin() {
  let v = OBD.vin(OBD.parse((await ask('0902', 4000)).text, S.proto));
  if (!(v && VIN_RE.test(v)) && S.isCan) v = OBD.vin(OBD.parse((await ask('22F190', 4000, true)).text, S.proto));
  return v && VIN_RE.test(v) ? v : null;
}
function setCar(key, why) {
  const changed = S.car !== key;
  S.car = key; if (key !== 'sin-vin') LS.set('lastCar', key);
  if (S.t && S.t.dev && key !== 'sin-vin' && !S.vin) { CARS.byDev[S.t.dev.id] = key; saveCars(); }
  if (DB.sess && !DB.sess.simulador && DB.sess.car !== key) { DB.sess.car = key; tx('sessions', 'readwrite', (t) => t.objectStore('sessions').put(Object.assign({}, DB.sess))).catch(() => {}); }
  HL.eval = null; paintCarSel(); paintStatus(); if (typeof UI !== 'undefined') { UI.sig = ''; UI.regSig = ''; homeTick(); }
  if (changed && S.connected && !S.demo) applyProfile().then(buildGrid).catch(() => {}); // datos propios de ese auto
}
// Al conectar: decide qué auto es. Devuelve true si hay que preguntar.
function pickCar() {
  if (S.demo) { S.car = 'simulador'; paintCarSel(); return false; }
  if (S.vin) { addCar(S.vin); migrateSinVin(S.vin); setCar(S.vin); return false; }
  const k = S.t && S.t.dev ? CARS.byDev[S.t.dev.id] : null;
  if (k) { setCar(k); return false; }
  setCar('sin-vin'); return true;
}
function paintCarSel() { $('#bCarSel').textContent = 'Auto: ' + (LS.get('demoOn', false) ? 'de ejemplo' : S.car === 'simulador' ? 'simulador' : carName(S.car || LS.get('lastCar', null))); }
function openCars(ask) {
  const cur = S.car || LS.get('lastCar', null);
  $('#csNote').textContent = ask ? 'No pude reconocer qué auto es. Elegí cuál es o agregá uno nuevo: la próxima vez lo recuerdo.'
    : S.connected && S.vin ? 'Reconocí el auto conectado. Acá le podés cambiar el nombre.'
    : CARS.list.length ? 'Elegí con qué auto querés seguir, o agregá otro.' : 'Ponele un nombre para reconocerlo. Lo podés cambiar después.';
  $('#csNameL').textContent = CARS.list.length ? 'Agregar otro auto: ¿cómo le decís?' : '¿Cómo le decís a tu auto?'; $('#csErr').textContent = '';
  $('#csList').innerHTML = CARS.list.length ? '<ul class="sess">' + CARS.list.map((c) => '<li><div><b>' + esc(c.name) + '</b>' + (c.key === cur ? '<br><span class="mute">Es el que estás usando</span>' : '') + (c.key.length === 17 && UI.view === 'capo' ? '<br><span class="mute">VIN ' + esc(c.key) + '</span>' : '') + '</div>' +
    (S.connected && S.vin && c.key !== S.vin ? '' : '<button data-cuse="' + esc(c.key) + '"' + (c.key === cur ? ' disabled' : '') + '>Elegir</button>') + '<button class="ghost" data-cren="' + esc(c.key) + '">Cambiar nombre</button></li>').join('') + '</ul>' : '<p class="mute">Todavía no hay autos.</p>';
  $('#csNew').hidden = !!(S.connected && S.vin);
  $('#csName').value = '';
  if (!$('#dCars').open) $('#dCars').showModal();
}
$('#csList').addEventListener('click', (ev) => {
  const u = ev.target.closest('[data-cuse]');
  if (u) { setCar(u.dataset.cuse); $('#dCars').close(); return; }
  const r = ev.target.closest('[data-cren]');
  if (r) { const c = CARS.list.find((x) => x.key === r.dataset.cren); const n = c && prompt('Nombre del auto', c.name); if (n && n.trim()) { c.name = n.trim(); saveCars(); paintCarSel(); openCars(false); } }
});
$('#csAdd').onclick = () => {
  const n = $('#csName').value.trim(); if (!n) { $('#csErr').textContent = 'Escribí un nombre para el auto, el que quieras.'; $('#csName').focus(); return; }
  const key = 'auto:' + n.toLowerCase().replace(/[^a-z0-9áéíóúñü]+/g, '-').replace(/^-|-$/g, '') + '-' + Date.now().toString(36);
  addCar(key, n); migrateSinVin(key); setCar(key); $('#dCars').close();
};
$('#bCarSel').onclick = () => openCars(false);
paintCarSel();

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
      '<p class="mute">Guardados: confirmados, son los que prenden el testigo. Pendientes: detectados en el ciclo de manejo actual o el último, todavía sin confirmar; si un código está en las dos listas, la falla volvió a aparecer en el último ciclo. Permanentes: no se borran con un escáner, sólo cuando el auto comprueba que la falla se fue.</p>' +
      '<details class="more"><summary>Respuestas crudas del auto</summary><pre class="log">' + esc(Object.entries(r.crudo).map(([k, v]) => k + ': ' + v).join('\n')) + '</pre></details>' +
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
    disponibles: [...S.supported].map(ID), perfil: S.profile, alertas: S.alerts.map((a) => a.t + ': ' + a.d.join('; ')), segundos_sin_datos: S.lastData ? Math.round((Date.now() - S.lastData) / 1000) : null,
    permite_escritura: BR.cfg.write, hora: new Date().toISOString()
  };
}
function snapshot(pids) {
  const out = {};
  for (const p of pids || [...S.supported]) {
    const e = OBD.byPid.get(p), d = S.data.get(p);
    if (!d || !d.last) continue;
    out[ID(p)] = { nombre: e ? e.n : '', valor: d.last.v != null ? +d.last.v.toFixed(3) : d.last.txt != null ? d.last.txt : null, unidad: e ? e.u : '', extra: d.last.vals ? d.last.vals.map((x) => [x[0], typeof x[1] === 'number' ? +x[1].toFixed(3) : x[1], x[2]]) : undefined, crudo: d.last.raw, edad_ms: Date.now() - d.last.t };
  }
  return out;
}
const toPids = (a) => (a || []).map((h) => { const e = OBD.byId(String(h).toUpperCase()); return e ? e.p : parseInt(h, 16); }).filter((p) => Number.isFinite(p) && p >= 0 && (p <= 255 || OBD.byPid.has(p)));
async function runOp(c) {
  const re = c.id != null ? c.id : null;
  const need = () => { if (!S.connected) throw new Error('la app no está conectada a un adaptador'); };
  switch (c.op) {
    case 'ping': return { re, ok: true, estado: statusObj() };
    case 'status': return { re, ok: true, estado: statusObj() };
    case 'snapshot': return { re, ok: true, estado: statusObj(), valores: snapshot() };
    case 'read': {
      need(); S.pause++;
      try { for (const p of toPids(c.pids)) await readPids([p]); } finally { S.pause--; }
      return { re, ok: true, valores: snapshot(toPids(c.pids)) };
    }
    case 'record': {
      need(); const pids = toPids(c.pids); const secs = Math.min(120, Math.max(1, +c.seconds || 10)); const t0 = Date.now();
      pids.forEach((p) => S.focus.add(p));
      await sleep(secs * 1000);
      pids.forEach((p) => { if (p !== SC.p) S.focus.delete(p); });
      const series = {};
      for (const p of pids) series[ID(p)] = (S.data.get(p) ? S.data.get(p).ser : []).filter((s) => s[0] >= t0).map((s) => [s[0] - t0, +s[1].toFixed(3)]);
      return { re, ok: true, t0: new Date(t0).toISOString(), series, nota: 'cada punto es [ms desde t0, valor]' };
    }
    case 'alerts': return { re, ok: true, alertas: S.alerts.map((a) => ({ titulo: a.t, detalle: a.d })), codigos: S.codes };
    case 'custom_list': return { re, ok: true, perfil: S.profile, modo: LS.get('profile', 'auto'), pids: OBD.T.filter((e) => e.custom).map((e) => ({ id: e.id, name: e.n, req: e.req, formula: e.formula, unit: e.u, propio: !!e.user, responde: S.supported.has(e.p) })) };
    case 'custom_set': {
      need();
      const list = (c.pids || []).slice(0, 60).map((x) => ({ name: x.name, req: x.req, formula: x.formula, unit: x.unit, min: x.min, max: x.max }));
      return Object.assign({ re, ok: true }, await setCustom(list));
    }
    case 'sessions': return { re, ok: true, sesiones: await sessions() };
    case 'salud': { const st = hlLoad(hlVin()); return { re, ok: true, estado: SALUD.evaluate(st), viajes: st.trips, eventos: st.events.map((e) => ({ t: e.t, tipo: e.tipo, texto: e.texto, km: e.km, codigos: e.codigos, viajes_previos: e.antes.length })), info: st.info }; }
    case 'history': {
      const pids = toPids(c.pids); const secs = +c.seconds || 60; const now = Date.now(); const series = {};
      for (const p of pids) series[ID(p)] = (S.data.get(p) ? S.data.get(p).ser : []).filter((s) => now - s[0] <= secs * 1000).map((s) => [s[0] - now, +s[1].toFixed(3)]);
      return { re, ok: true, series, nota: 'cada punto es [ms respecto de ahora, valor]' };
    }
    case 'dtc': need(); return Object.assign({ re, ok: true }, await readDTCs());
    case 'elm': {
      need(); S.pause++; const results = [];
      try {
        await hdrLock;
        for (const cmd of (c.cmds || []).slice(0, 40)) {
          const why = blocked(cmd);
          if (why) { results.push({ cmd, bloqueado: why }); continue; }
          const r = await S.elm.send(cmd, Math.min(20, +c.timeout || 4) * 1000);
          results.push({ cmd, respuesta: r.text, timeout: !!r.timeout });
        }
        await restoreFormat();
      } finally { S.pause--; }
      return { re, ok: true, resultados: results };
    }
    case 'registro': { const recs = recsOf(), k = kmNow(); return { re, ok: true, km: k, entradas: recs, temas: temasEf(), vencimientos: vencOf(recs, hoyIso(), k ? k.km : null), gastos: REG.gastos(recs, hoyIso(), 12) }; }
    case 'inicio': { const ctx = IA.limpiar(armarContexto()); return { re, ok: true, contexto: ctx, semaforo: IA.semaforo(ctx), texto_fijo: IA.fijo(ctx), texto_ia: carLS('resumen', null), opiniones: LS.get('opiniones', []).slice(-50) }; }
    default: return { re, ok: false, error: 'operación desconocida: ' + c.op, ops: ['ping', 'status', 'snapshot', 'read', 'record', 'history', 'dtc', 'elm', 'sessions', 'alerts', 'custom_list', 'custom_set', 'salud', 'registro', 'inicio'] };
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

/*HOME*/
/*NAT*/

// ---------- Eventos ----------
// Un toque manual corta la búsqueda automática
$('#bConn').onclick = () => { S.manualOff = false; if (AU.stop) AU.stop.abort(); connect(false, false); };
$('#bAll').onclick = () => { S.manualOff = false; if (AU.stop) AU.stop.abort(); connect(false, true); };
$('#bDemo').onclick = () => connect(true);
$('#bDisc').onclick = disconnect;
$('#bCodes').onclick = showCodes;
$('#bCsv').onclick = exportCSV;
$('#bLogs').onclick = openLogs;
['#recAuto', '#recEvery', '#recGps', '#recAcc'].forEach((id) => ($(id).onchange = saveRec));
$('#bBridge').onclick = openBridge;
$('#bCar').onclick = () => { paintCar(); $('#cpMsg').textContent = ''; $('#dCar').showModal(); };
if (!NAT && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; $('#bInstall').hidden = false; });
window.addEventListener('appinstalled', () => { $('#bInstall').hidden = true; });
$('#bInstall').onclick = async () => { if (!installEvt) return; installEvt.prompt(); try { await installEvt.userChoice; } catch (e) {} installEvt = null; $('#bInstall').hidden = true; };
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
$('#dDetail').addEventListener('close', () => { S.focus.delete(SC.p); SC.p = null; cancelAnimationFrame(SC.raf); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); });
$$('dialog [data-close]').forEach((b) => (b.onclick = () => b.closest('dialog').close()));
$('#brSave').onclick = saveBridge;
$('#brForget').onclick = () => { BR.token = ''; LS.set('bridge:tok', ''); BR.cfg.on = false; LS.set('bridge', BR.cfg); openBridge(); };

if (!NAT && !navigator.bluetooth) setStatus('Este navegador no tiene Web Bluetooth: usá Chrome en Android o en la computadora. El simulador funciona igual.', 'warn');
else setStatus('Enchufá el adaptador, poné el contacto y tocá Conectar.');
buildGrid(); paintConn(); paintBridge();
// Sin pantalla de inicio propia: al abrir la app instalada, Android ya muestra una (ícono y nombre del manifest). Dos seguidas se veían como un doble splash.
window.__obd = { natImportar, copiaCrear, copiaCargar, S, BR, OBD, runOp, SC, SALUD, HL, recoverTrips, CARS, setCar, openCars, carKey, REG, IA, AI, SH, armarContexto, paquete, setView, genResumen, openRec, recibirIA, tripDone, setDemo, openTemas, yaLoHice, todaviaNo };
}
