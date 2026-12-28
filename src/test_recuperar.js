// Viajes que quedaron grabados sin analizar porque Android cerró la app. Usa la app compilada en Chrome sin ventana.
//   npm i --no-save playwright-core && node src/test_recuperar.js
const { chromium } = require('playwright-core');
const http = require('http'), fs = require('fs'), path = require('path');
const page = process.env.APP || path.join(__dirname, '..', 'index.html');
let fails = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log((ok ? 'OK  ' : 'FAIL') + ' ' + m + (ok ? '' : '  got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b))); if (!ok) { fails++; process.exitCode = 1; } };
const srv = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'text/html' }); r.end(fs.readFileSync(page)); });
(async () => {
  await new Promise((r) => srv.listen(0, r));
  const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const pg = await br.newPage({ viewport: { width: 390, height: 844 } }); const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.route('https://**', (rt) => rt.abort());
  await pg.goto('http://localhost:' + srv.address().port + '/'); await pg.waitForTimeout(2500);
  const ids = await pg.evaluate(async () => {
    const H = 3600000, now = Date.now(), db = await new Promise((res) => { const r = indexedDB.open('obd-dash', 2); r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('sessions', { keyPath: 'id' }); d.createObjectStore('rows', { autoIncrement: true }).createIndex('s', 's'); d.createObjectStore('fotos', { keyPath: 'id' }); }; r.onsuccess = () => res(r.result); });
    const car = 'auto:prueba', id = {};
    const put = (name, hoursAgo, min, o = {}) => new Promise((res) => {
      const t0 = o.fin === 'ahora' ? now - min * 60000 : now - hoursAgo * H; id[name] = t0;
      const t = db.transaction(['rows', 'sessions'], 'readwrite'), rows = t.objectStore('rows');
      for (let s = 0; s <= min * 60; s += 2) {
        if (o.hueco && s > 300 && s < min * 60 - 300) continue;
        const T = t0 + s * 1000, rpm = o.rpm === 0 ? 0 : 900 + 1800 * Math.abs(Math.sin(s / 37)), thr = 8 + 40 * Math.abs(Math.sin(s / 23));
        for (const [p, v] of [['0C', rpm], ['05', Math.min(90, 40 + s / 5)], ['0B', 20 + thr], ['11', thr], ['07', 2 + (s % 5) / 10], ['0D', 40]]) rows.add({ s: t0, t: T, p, v, raw: '' });
      }
      t.objectStore('sessions').put({ id: t0, inicio: new Date(t0).toISOString(), fin: new Date(t0 + min * 60000).toISOString(), vin: null, car: o.car || car, simulador: !!o.sim, filas: 1 });
      t.oncomplete = () => res();
    });
    await put('viejo', 50, 20); await put('b', 30, 20); await put('contado', 20, 20); await put('a', 10, 20); await put('corto', 8, 5); await put('parado', 6, 20, { rpm: 0 });
    await put('hueco', 7, 45, { hueco: true });
    await put('sinauto', 5, 20, { car: 'sin-vin' }); await put('simu', 4, 20, { sim: true }); await put('otro', 3, 20, { car: 'auto:otro' }); await put('grabando', 0, 15, { fin: 'ahora' });
    localStorage.setItem('cars', JSON.stringify([{ key: car, name: 'Prueba' }, { key: 'auto:otro', name: 'Otro' }])); localStorage.setItem('lastCar', JSON.stringify(car));
    const S = __obd.SALUD, st = S.newState(); st.events.push({ t: now - 40 * H, tipo: 'reparación', antes: [] });
    st.trips.push({ t: id.contado, dur: 20, mezcla: 2, temp: null, presion: null, caudal: null, ajuste: [] });
    localStorage.setItem('salud:' + car, JSON.stringify(st)); localStorage.setItem('viajes:' + car, JSON.stringify([{ t: id.contado, km: 13, min: 20 }]));
    return id;
  });
  const read = () => pg.evaluate(() => { const g = (k) => JSON.parse(localStorage.getItem(k) || 'null'); return { salud: g('salud:auto:prueba').trips.map((x) => x.t), viajes: g('viajes:auto:prueba').map((x) => x.t), otro: (g('salud:auto:otro') || { trips: [] }).trips.map((x) => x.t), sin: g('salud:sin-vin') }; });
  const crudo = () => pg.evaluate(() => new Promise((res) => { const r = indexedDB.open('obd-dash', 2); r.onsuccess = () => { const q = r.result.transaction('rows').objectStore('rows').getAll(); q.onsuccess = () => { let h = 0; for (const x of q.result) h = (h * 31 + x.t % 1e9 + Math.round(x.v * 1000)) % 1e12; res([q.result.length, h]); }; }; }));
  await pg.evaluate((id) => new Promise((res) => { const r = indexedDB.open('obd-dash', 2); r.onsuccess = () => { const o = r.result.transaction('sessions', 'readwrite').objectStore('sessions'), q = o.get(id); q.onsuccess = () => { o.put(Object.assign(q.result, { analizado: true })).onsuccess = () => res(); }; }; }), ids.hueco);
  const antes = await crudo();
  await pg.reload(); await pg.waitForTimeout(5000);
  eq(await crudo(), antes, 'las lecturas grabadas quedan intactas');
  const r = await read();
  eq(r.salud, [ids.b, ids.contado, ids.a, ids.hueco], 'recupera los pendientes en orden; no duplica, ni suma cortos, sin motor, previos al arreglo o en grabación');
  eq(r.viajes.includes(ids.a) && r.viajes.filter((t) => t === ids.contado).length === 1 && !r.viajes.includes(ids.grabando), true, 'los viajes también aparecen en la lista de viajes');
  eq([r.otro, r.sin], [[ids.otro], null], 'cada viaje va a su auto; sin auto elegido no se mezcla');
  await pg.reload(); await pg.waitForTimeout(3000);
  eq(await read(), r, 'abrir de nuevo no cambia nada');
  await pg.evaluate(() => { __obd.setView('capo'); document.querySelector('#bHealth').click(); });
  await pg.waitForTimeout(500);
  const g1 = await pg.innerText('#hlSaved'); console.log('     ' + g1.replace(/\n/g, ' | '));
  eq(/en 8 grabaciones/.test(g1) && /cuentan: 4 de los 10/.test(g1) && /No cuentan: 1 de menos de 10 minutos, 1 con el motor parado, 1 de antes del último arreglo que anotaste, 1 todavía sin analizar/.test(g1), true, 'Salud muestra lo guardado y cuántos viajes cuentan');
  if (process.argv[2]) await pg.screenshot({ path: process.argv[2] });
  await pg.evaluate((id) => new Promise((res) => { const r = indexedDB.open('obd-dash', 2); r.onsuccess = () => { const o = r.result.transaction('sessions', 'readwrite').objectStore('sessions'), q = o.get(id); q.onsuccess = () => { o.put(Object.assign(q.result, { filas: 500 })).onsuccess = () => res(); }; }; }), ids.grabando);
  await pg.waitForTimeout(2600); eq((await pg.innerText('#hlSaved')) !== g1, true, 'el número crece solo con la pantalla abierta');
  eq(/Puede que tu auto no lo informe/.test(await pg.innerText('#hlCards')), true, 'caudal sin sensor: lo dice');
  eq(errs, [], 'sin errores de JavaScript');
  await br.close(); srv.close(); console.log(fails ? fails + ' pruebas fallaron' : 'Todas las pruebas pasaron');
})().catch((e) => { console.error(e); process.exit(1); });
