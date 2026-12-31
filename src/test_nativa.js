// Grabador de la app nativa: el código Java real graba un viaje del auto simulado y la app lo lee como propio. No prueba el Bluetooth de Android.
//   npm i --no-save playwright-core && node src/test_nativa.js   (necesita javac)
const { chromium } = require('playwright-core');
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), { execFileSync, spawn } = require('child_process');
const raiz = path.join(__dirname, '..'), OBD = require('./core.js');
let fails = 0; const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) { fails++; process.exitCode = 1; } };
const cls = fs.mkdtempSync(path.join(os.tmpdir(), 'foxio-'));
execFileSync('javac', ['-d', cls, path.join(raiz, 'android/app/src/main/java/com/foxio/movil/Viaje.java'), path.join(raiz, 'android/prueba/com/foxio/movil/ProbarViaje.java')], { stdio: 'ignore' });
// Como el Tiggo: el VIN no sale por 0902 sino por 22F190
const hx = (t) => Buffer.from(t).toString('hex').toUpperCase(), VIN = '7E8101462F190' + hx('LVV') + '|7E821' + hx('DB11B0J') + '|7E822' + hx('D000001');
// Maneja `min` minutos virtuales y después corta el contacto
function grabar(min, plan, t0) {
  return new Promise((res) => {
    const real = Date.now; let ahora = 0; Date.now = () => t0 + ahora; const elm = OBD.FakeELM(); const p = spawn('java', ['-cp', cls, 'com.foxio.movil.ProbarViaje', ...plan]);
    let buf = '', out = [JSON.stringify({ id: t0, mac: 'AA:BB', nombre: 'OBDBLE' })], cmds = {}, notas = [];
    p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1);
      if (l[0] === '?') { const [t, ...c] = l.slice(1).split(' '), cmd = c.join(' '); ahora = +t; cmds[cmd] = (cmds[cmd] || 0) + 1; p.stdin.write((/^[02]/.test(cmd) && ahora > min * 60000 || cmd === '0902' ? 'NO DATA' : cmd === '22F190' ? VIN : elm.answer(cmd).replace(/[\r\n]+/g, '|')) + '\n'); }
      else if (l[0] === '=') { const k = l.indexOf('\t'); out.push(t0 + +l.slice(1, k) + l.slice(k)); } else if (l[0] === '#') notas.push(l.slice(1)); } });
    p.on('close', () => { Date.now = real; res({ txt: out.join('\n') + '\n', cmds, notas }); });
  });
}
const srv = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'text/html' }); r.end(fs.readFileSync(path.join(raiz, 'index.html'))); });
const nativa = (arch) => { const K = 'prueba:arch'; if (!localStorage.getItem(K)) localStorage.setItem(K, JSON.stringify(arch)); const g = () => JSON.parse(localStorage.getItem(K));
  let elm = null; window.__f = { planes: [], cerrado: 0, bajado: null };
  window.Foxio = { adaptador: () => (window.__con ? '{"id":"AA:BB","name":"OBDBLE"}' : ''), error: () => '', auto() {}, plan: (j) => __f.planes.push(JSON.parse(j)), pendientes: () => JSON.stringify(Object.keys(g()).sort()), leer: (n) => g()[n], borrar: (n) => { const x = g(); delete x[n]; localStorage.setItem(K, JSON.stringify(x)); },
    guardar: (n, t, s) => { __f.bajado = [n, s.length]; return true; }, cerrar: () => { __f.cerrado++; }, abrir: (id) => { elm = __obd.OBD.FakeELM(); setTimeout(() => __natRes(id, true, ''), 5); }, elegir() {},
    escribir: (id, s) => { __natRes(id, true, ''); setTimeout(() => __natDatos(elm.answer(s.replace(/\r/g, '')) + '\r\r>'), 3); } }; };
(async () => {
  const H = 3600000, t0 = Date.now() - 5 * H, g = ['010C0D0B0405', '0110110607'];
  const [a, b, c] = [await grabar(12, [g.join(','), '010F,0142,0122'], t0), await grabar(6, [], t0 + 13 * 60000), await grabar(3, [], t0 + 2 * H)];
  ok(a.notas[0] === '12.4 14.1 -1.0 -1.0', 'lee la tensión del adaptador');
  ok(/fin true/.test(a.notas[1]) && +a.notas[1].split(' ')[2] < 12.7 * 60000, 'el viaje se cierra solo al cortar el contacto');
  ok(a.cmds['0122'] === 5, 'deja de pedir lo que el auto no informa');
  await new Promise((r) => srv.listen(0, r)); const url = 'http://localhost:' + srv.address().port + '/';
  const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = [];
  const cx = await br.newContext({ viewport: { width: 390, height: 844 } }), pg = await cx.newPage(); pg.on('pageerror', (e) => errs.push(e.message)); await pg.route('https://**', (r) => r.abort());
  await pg.addInitScript(nativa, { [t0 + '.txt']: a.txt, [t0 + 13 * 60000 + '.parcial']: b.txt, [t0 + 2 * H + '.txt']: c.txt, '9.txt': 'roto' });
  await pg.goto(url);
  const ver = (p) => p.evaluate(async () => { const x = await __obd.copiaCrear(); return { se: x.sesiones.map((s) => ({ id: s.id, car: s.car, filas: s.filas, tramos: (s.tramos || []).length, motivo: s.motivo })).sort((m, n) => m.id - n.id), n: x.filas.length, rpm: x.filas.filter((f) => f[2] === '0C').map((f) => f[3]), queda: __f ? Foxio.pendientes() : '' }; });
  let r; for (let i = 0; i < 40; i++) { await pg.waitForTimeout(500); r = await ver(pg); if (r.queda === '[]' && r.se.every((s) => s.motivo)) break; }
  ok(r.queda === '[]' && r.se.length === 2 && r.se[0].tramos === 2, 'lee los viajes, une los dos tramos cercanos y borra los archivos ya leídos');
  ok(r.se.every((s) => s.car === 'LVVDB11B0JD000001') && Math.min(...r.rpm) > 500 && Math.max(...r.rpm) < 7000, 'reconoce el auto por el VIN y las rpm son creíbles');
  ok(r.se[0].motivo === 'cuenta' && r.se[1].motivo === 'corto', 'Salud cuenta el viaje largo y descarta el corto');
  await pg.evaluate(([n, t]) => { const x = {}; x[n] = t; localStorage.setItem('prueba:arch', JSON.stringify(x)); return __obd.natImportar(); }, [t0 + '.txt', a.txt]);
  ok((await ver(pg)).n === r.n, 'leer dos veces el mismo viaje no lo duplica');
  await pg.evaluate(() => { window.__con = true; __natVista(true); });
  ok(await pg.waitForFunction(() => __obd.S.connected, null, { timeout: 15000 }).then(() => 1, () => 0), 'con la app a la vista, la pantalla toma el adaptador');
  const plan = (await pg.evaluate(() => __f.planes))[0]; ok(plan && [...plan.rapidos, ...plan.lentos].every((x) => /^01([0-9A-F]{2}){1,6}$/.test(x)) && plan.rapidos.join().includes('0C'), 'le pasa al grabador qué leer');
  const d = await grabar(2, [plan.rapidos.join(','), plan.lentos.join(',')], t0 + 3 * H); ok(d.txt.split('\n').length > 300, 'el grabador entiende ese plan');
  await pg.evaluate(() => __natVista(false)); await pg.waitForTimeout(300); ok(await pg.evaluate(() => !__obd.S.connected && !__obd.S.t && __f.cerrado === 0), 'al salir suelta el adaptador sin cortar la conexión');
  // Copia: de la app a un Chrome limpio, dos veces
  const copia = await pg.evaluate(async () => { localStorage.setItem('bridge:tok', '"secreto"'); localStorage.setItem('reg:x', '[{"id":1}]'); return JSON.stringify(await __obd.copiaCrear()); });
  const p2 = await (await br.newContext()).newPage(); p2.on('pageerror', (e) => errs.push(e.message)); await p2.route('https://**', (x) => x.abort()); await p2.goto(url); await p2.waitForTimeout(500);
  const m = await p2.evaluate(async (s) => { localStorage.setItem('reg:x', '[{"id":2}]'); const c = JSON.parse(s), a = await __obd.copiaCargar(c), b = await __obd.copiaCargar(c), z = await __obd.copiaCrear(); return { a, b, n: z.filas.length, o: c.filas.length, reg: JSON.parse(localStorage.getItem('reg:x')).length, tok: localStorage.getItem('bridge:tok') }; }, copia);
  ok(m.a >= 2 && m.b === 0 && m.n === m.o && m.reg === 2 && !m.tok && !copia.includes('secreto'), 'la copia pasa todo a otro navegador, sin duplicar, sin pisar lo que había y sin claves');
  ok(!errs.length, 'sin errores de JavaScript ' + errs.join(' | '));
  await br.close(); srv.close(); fs.rmSync(cls, { recursive: true }); console.log(fails ? fails + ' pruebas fallaron' : 'Todas las pruebas pasaron');
})().catch((e) => { console.error(e); process.exit(1); });
