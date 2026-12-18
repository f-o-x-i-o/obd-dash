// Capturas de la auditoría de UX a 360x780. Uso: node docs/auditoria-ux/capturas.js . <carpeta de salida>  (necesita playwright-core y Chrome)
const { chromium } = require('playwright-core');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(process.argv[2]), out = path.resolve(process.argv[3]);
fs.mkdirSync(out, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => { const f = path.join(root, q.url === '/' ? 'index.html' : q.url.split('?')[0]); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(d); } }); });
(async () => {
  await new Promise((r) => srv.listen(0, r));
  const url = 'http://localhost:' + srv.address().port + '/';
  const br = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const cx = await br.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const pg = await cx.newPage();
  const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  const shot = async (n, full) => { await pg.waitForTimeout(350); await pg.screenshot({ path: path.join(out, n + '.png'), fullPage: !!full }); console.log('shot', n); };
  const step = async (n, f) => { try { await f(); } catch (e) { console.log('SKIP', n, String(e.message).split('\n')[0]); } };
  await pg.goto(url); await pg.waitForTimeout(1500);
  await shot('01-inicio-sin-auto');
  await step('auto', async () => { await pg.click('[data-q=auto]'); await shot('02-elegir-auto'); await pg.fill('#csName', 'Tiggo'); await pg.click('#csAdd'); });
  await shot('03-inicio-auto-nuevo');
  await step('reg vacío', async () => { await pg.click('.tabs [data-view=reg], [data-view=reg]'); await shot('04-registro-vacio', true); });
  // historia: un año de entradas
  await pg.evaluate(() => {
    const o = window.__obd, k = JSON.parse(localStorage.getItem('lastCar')), hoy = new Date(), iso = (d) => new Date(hoy - d * 864e5).toISOString().slice(0, 10);
    const raw = [
      ['odometro', 2, 81250, null], ['combustible', 4, 81100, 62000, 41], ['lavado', 9, null, 12000], ['seguro', 12, null, 58000], ['combustible', 19, 80600, 60500, 40],
      ['peaje', 22, null, 3200], ['patente', 35, null, 41000], ['combustible', 37, 80050, 59000, 40], ['seguro', 42, null, 58000], ['estacionamiento', 50, null, 4500],
      ['aceite', 170, 72100, 85000], ['cubiertas', 210, 70500, 420000], ['vtv', 380, 62000, 28000], ['bateria', 400, 61000, 150000], ['service', 330, 65000, 210000],
      ['multa', 95, null, 67000], ['combustible', 66, 79500, 57000, 39], ['combustible', 96, 78900, 55000, 38], ['accesorios', 120, null, 15000], ['seguro', 72, null, 55000]
    ];
    const recs = [];
    for (const [tipo, d, km, costo, litros] of raw) { if (!o.REG.TIPOS[tipo]) continue; const n = o.REG.normalizar({ tipo, fecha: iso(d), km, costo, litros: litros || null, lugar: tipo === 'aceite' ? 'Lubricentro El Rápido' : '', nota: '' }, iso(0), {}); if (!n.errores.length) recs.push(n.rec); }
    localStorage.setItem('reg:' + k, JSON.stringify(recs));
    localStorage.setItem('motor:' + k, JSON.stringify({ t: Date.now() - 2 * 864e5, testigo: false, guardados: [], pendientes: [] }));
    localStorage.setItem('bat:' + k, JSON.stringify({ t: Date.now() - 2 * 864e5, v: 12.5, enMarcha: false }));
    const vj = []; for (let i = 0; i < 18; i++) vj.push({ t: Date.now() - (i * 1.6 + 1) * 864e5, km: 6 + (i * 7) % 23, min: 15 + i, golpes: 0, frenadas: i % 5 === 0 ? 1 : 0 });
    localStorage.setItem('viajes:' + k, JSON.stringify(vj));
  });
  await step('reg lleno', async () => { await pg.click('[data-view=home]'); await pg.click('[data-view=reg]'); await pg.waitForTimeout(400); await shot('05-registro-con-historia', true); await shot('05b-registro-primera-pantalla'); });
  await step('home', async () => { await pg.click('[data-view=home]'); await pg.waitForTimeout(400); await shot('06-inicio-con-historia'); });
  await step('ver más', async () => { await pg.click('#hmMore summary'); await shot('07-inicio-ver-mas', true); await pg.click('#hmMore summary'); });
  await step('registrar', async () => { await pg.click('#hmQuick [data-q]'); await shot('08-registrar-algo'); await pg.evaluate(() => { window.__obd.AI.cfg.modo = 'clave'; window.__obd.AI.cfg.clave = 'x'; document.querySelector('#dVoz').close(); }); await pg.click('#hmQuick [data-q]'); await shot('08b-registrar-algo-con-ia'); await pg.click('#micBtn'); await shot('08c-hablar'); await pg.evaluate(() => { window.__obd.AI.cfg.modo = 'no'; }); });
  await step('cerrar', async () => { await pg.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); });
  await step('a mano', async () => { await pg.evaluate(() => window.__obd.openRec({ tipo: 'seguro', fecha: new Date().toISOString().slice(0, 10) }, { fijo: true })); await pg.fill('#recCosto', '58 mil'); await shot('09-cargar-a-mano'); await pg.click('#recSave'); await shot('09c-guardado'); await pg.evaluate(() => window.__obd.openRec(null)); await pg.evaluate(() => document.querySelector('#dRec .db, #dRec').scrollTo(0, 9999)); await pg.evaluate(() => document.querySelector('#dRec').scrollTo(0, 9999)); await shot('09b-cargar-a-mano-abajo'); await pg.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); });
  await step('ajustes', async () => { await pg.click('[data-view=home]'); await pg.evaluate(() => { document.querySelector('#hmMore').open = true; }); await pg.click('#hmFoot2 [data-q=cfg]'); await shot('10-ajustes'); await pg.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); });
  await step('avisos', async () => { await pg.click('[data-view=reg]'); await pg.evaluate(() => { document.querySelector('.rgMas').open = true; }); await pg.click('#rgIv'); await shot('11-cada-cuanto-avisar'); await pg.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); });
  await step('rojo', async () => { await pg.evaluate(() => { const k = JSON.parse(localStorage.getItem('lastCar')); localStorage.setItem('motor:' + k, JSON.stringify({ t: Date.now(), testigo: true, guardados: [{ codigo: 'P0011', texto: 'Posición del árbol de levas: avance excesivo' }], pendientes: [] })); }); await pg.click('[data-view=home]'); await pg.waitForTimeout(2500); await shot('12-inicio-rojo'); });
  await step('capo', async () => { await pg.click('[data-view=capo]'); await shot('13-bajo-el-capo'); });
  // letra grande del sistema (Android: tamaño de fuente 130 %)
  await step('letra grande', async () => { await pg.click('[data-view=home]'); await pg.evaluate(() => { localStorage.setItem('letraGrande','true'); document.body.classList.add('big'); }); await shot('14-inicio-letra-130'); await pg.click('[data-view=reg]'); await shot('15-registro-letra-130'); });
  await step('demo', async () => { await pg.evaluate(() => { localStorage.setItem('letraGrande','false'); document.body.classList.remove('big'); window.__obd.setDemo(true); }); await pg.click('[data-view=home]'); await pg.waitForTimeout(4000); await shot('16-demo-inicio'); await pg.evaluate(() => { document.querySelector('#hmMore').open = true; }); await shot('17-demo-ver-mas', true); });
  console.log('errores JS:', errs.length ? errs.join(' | ') : 'ninguno');
  await br.close(); srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
