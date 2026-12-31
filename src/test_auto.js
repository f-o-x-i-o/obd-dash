// Conexión automática con un Bluetooth simulado que imita a Chrome: connect() falla hasta que se vio un anuncio del adaptador.
//   npm i --no-save playwright-core && node src/test_auto.js [captura de Ajustes]
const { chromium } = require('playwright-core');
const http = require('http'), fs = require('fs'), path = require('path');
const page = process.env.APP || path.join(__dirname, '..', 'index.html');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) { fails++; process.exitCode = 1; } };
const srv = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'text/html' }); r.end(fs.readFileSync(page)); });
const falso = (cfg) => {
  const B = window.__bt = Object.assign({ cerca: {}, contacto: {}, pedidos: 0, conexiones: [], falloServicio: 0 }, cfg);
  const mk = (id) => {
    const d = new EventTarget(); let visto = false, elm = null; d.id = id; d.name = 'OBDBLE ' + id;
    d.watchAdvertisements = async ({ signal } = {}) => { const k = setInterval(() => { if (B.cerca[id] && !d.gatt.connected) { visto = true; d.dispatchEvent(new Event('advertisementreceived')); } }, 100); signal.addEventListener('abort', () => clearInterval(k)); };
    d.gatt = { connected: false, disconnect() { this.connected = false; }, async connect() {
      if (!visto && !B.elegido) throw new DOMException('Bluetooth Device is no longer in range.', 'NetworkError');
      this.connected = true; B.conexiones.push(id); elm = __obd.OBD.FakeELM();
      const n = new EventTarget(); n.properties = { notify: true, write: true }; n.startNotifications = async () => {};
      n.writeValueWithResponse = async (b) => { const c = new TextDecoder().decode(b).replace(/\r/g, ''); setTimeout(() => { n.value = new TextEncoder().encode((/^0/.test(c) && !B.contacto[id] ? 'NO DATA' : elm.answer(c)) + '\r\r>'); n.dispatchEvent(new Event('characteristicvaluechanged')); }, 3); };
      return { getPrimaryService: async () => { if (B.falloServicio-- > 0) throw new Error('corte'); return { getCharacteristics: async () => [n] }; } };
    } };
    return d;
  };
  const devs = (cfg.devs || ['A']).map(mk), bt = { requestDevice: async () => { B.pedidos++; B.elegido = true; return devs[0]; } };
  if (!cfg.sinMemoria) bt.getDevices = async () => devs;
  Object.defineProperty(navigator, 'bluetooth', { value: bt, configurable: true });
  localStorage.setItem('lastDevId', JSON.stringify('A'));
};
(async () => {
  await new Promise((r) => srv.listen(0, r));
  const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const errs = [];
  const abrir = async (cfg) => { const cx = await br.newContext({ viewport: { width: 390, height: 844 } }), pg = await cx.newPage(); pg.on('pageerror', (e) => errs.push(e.message)); await pg.route('https://**', (r) => r.abort()); await pg.addInitScript(falso, cfg); await pg.goto('http://localhost:' + srv.address().port + '/'); return pg; };
  const conecta = (pg, ms) => pg.waitForFunction(() => __obd.S.connected, null, { timeout: ms }).then(() => true, () => false);
  const bt = (pg) => pg.evaluate(() => ({ c: __bt.conexiones, p: __bt.pedidos }));
  await Promise.all([
    (async () => { const pg = await abrir({ cerca: { A: 1 }, contacto: { A: 1 } }); ok(await conecta(pg, 9000) && (await bt(pg)).p === 0, 'al abrir la app se conecta sola, sin elegir nada');
      await pg.evaluate(() => { __obd.setView('capo'); document.querySelector('#bDisc').click(); }); await pg.waitForTimeout(13000); ok(!(await pg.evaluate(() => __obd.S.connected)), 'si la desconectás a mano, no insiste'); })(),
    (async () => { const pg = await abrir({}); await pg.waitForTimeout(3000); ok((await bt(pg)).c.length === 0, 'lejos del auto: no conecta'); await pg.evaluate(() => { __bt.cerca.A = __bt.contacto.A = 1; }); ok(await conecta(pg, 9000), 'al acercarse, conecta'); })(),
    (async () => { const pg = await abrir({ cerca: { A: 1 } }); await pg.waitForTimeout(6000); await pg.evaluate(() => { __bt.contacto.A = 1; }); ok(await conecta(pg, 25000), 'contacto puesto después de abrir: reintenta y conecta'); })(),
    (async () => { const pg = await abrir({ devs: ['A', 'B'], cerca: { A: 1, B: 1 }, contacto: { B: 1 } }); const c = await conecta(pg, 40000); ok(c && (await bt(pg)).c.join() === 'A,B', 'dos autos: si el último usado no responde, prueba con el otro'); })(),
    (async () => { const pg = await abrir({ cerca: { A: 1 }, contacto: { A: 1 }, falloServicio: 4 }); ok(await conecta(pg, 25000), 'corte a mitad de la conexión: suelta el adaptador y lo vuelve a encontrar'); })(),
    (async () => { const pg = await abrir({ contacto: { A: 1 } }); await pg.waitForTimeout(1500); await pg.evaluate(() => { __obd.setView('capo'); document.querySelector('#bConn').click(); }); ok(await conecta(pg, 9000) && (await bt(pg)).p === 1, 'tocar Conectar durante la búsqueda funciona'); })(),
    (async () => { const pg = await abrir({ sinMemoria: 1, cerca: { A: 1 }, contacto: { A: 1 } }); await pg.waitForTimeout(3000); await pg.evaluate(() => { __obd.setView('capo'); document.querySelector('#bCfg').click(); }); ok(/Falta un paso/.test(await pg.innerText('#auTxt')) && await pg.isVisible('#auPasos') && !(await bt(pg)).c.length, 'Chrome sin memoria de adaptadores: Ajustes explica el paso'); if (process.argv[2]) await pg.screenshot({ path: process.argv[2] }); })(),
  ]);
  ok(!errs.length, 'sin errores de JavaScript ' + errs.join(' | '));
  await br.close(); srv.close(); console.log(fails ? fails + ' pruebas fallaron' : 'Todas las pruebas pasaron');
})().catch((e) => { console.error(e); process.exit(1); });
