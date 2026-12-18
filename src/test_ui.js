// Prueba de humo de la interfaz en Chrome sin ventana. La IA se simula: no llama a la API real.
//   npm i --no-save playwright-core && node src/test_ui.js [carpeta para capturas]
const { chromium } = require('playwright-core');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), shots = process.argv[2];
let fails = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) { fails++; process.exitCode = 1; } };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => { const f = path.join(root, q.url === '/' ? 'index.html' : q.url.split('?')[0]); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(d); } }); });

(async () => {
  await new Promise((r) => srv.listen(0, r));
  const url = 'http://localhost:' + srv.address().port + '/';
  const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const pg = await br.newPage({ viewport: { width: 390, height: 844 } });
  const errs = []; pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => { if (m.type() === 'error' && !/fonts|Failed to load resource|navigator.vibrate/.test(m.text())) errs.push(m.text()); });
  let iaReply = null, iaSeen = [];
  await pg.route('https://api.anthropic.com/**', async (rt) => { const b = JSON.parse(rt.request().postData()); iaSeen.push({ b, h: rt.request().headers() }); await rt.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(iaReply(b)) }] }) }); });
  await pg.route('https://fonts.g*/**', (rt) => rt.abort());
  const shot = async (n) => { if (shots) await pg.screenshot({ path: path.join(shots, n + '.png'), fullPage: true }); };
  const txt = (s) => pg.locator(s).innerText();

  await pg.goto(url); await pg.waitForTimeout(1200);
  ok((await txt('#hmTit')) === 'Todavía no conozco tu auto', 'Inicio sin datos: gris');
  ok(await pg.locator('#vCapo').isHidden(), 'Bajo el capó arranca oculto');
  await shot('01-inicio-vacio');

  // crear auto
  await pg.click('[data-q=auto]'); await pg.fill('#csName', 'Tiggo'); await pg.click('#csAdd'); await pg.waitForTimeout(300);
  ok((await txt('#hmFoot')).startsWith('Tiggo'), 'auto creado y activo');
  ok((await pg.locator('#vHome button:visible').count()) <= 3 && await pg.locator('#hmFoot .sw').isVisible() && (await pg.locator('.conn button:visible').count()) === 0 && (await txt('#hmLead')).length < 130, 'Inicio limpio: un botón, una frase, el resto plegado');

  // registro a mano
  await pg.click('.tabs [data-view=reg]');
  await pg.click('#rgQuick [data-q=voz]');
  ok(await pg.locator('#vozIA').isHidden() && (await pg.locator('#vozTipos button:visible').count()) === 6, 'sin IA: Registrar algo ofrece los botones por tipo, sin callejones');
  await pg.click('#vozTipos [data-t=aceite]');
  ok(/Registrar: cambio de aceite/.test(await txt('#recTit')) && await pg.locator('#recTipoL').isHidden() && await pg.locator('#recLugar').isHidden(), 'formulario corto: tipo ya elegido y lo opcional plegado');
  await pg.fill('#recKm', '75.000'); await pg.fill('#recCosto', '85 mil'); ok(/85\.000/.test(await txt('#recCostoV')), '"85 mil" se entiende como $ 85.000');
  await pg.click('#recMas summary'); await pg.fill('#recLugar', 'Lubricentro');
  ok(await pg.locator('#recRstL').isHidden(), 'aceite no ofrece reiniciar Salud');
  await pg.click('#recSave'); await pg.waitForTimeout(300);
  ok(/quedó anotado: Cambio de aceite, \$ 85\.000/.test(await txt('#toast')) && await pg.locator('#toastUndo').isVisible(), 'al guardar avisa qué anotó y deja deshacer');
  ok(/Cambio de aceite/.test(await txt('#rgDue')) && /10\.000 km/.test(await txt('#rgDue')), 'vencimiento de aceite por intervalo típico');
  ok(/85\.000/.test(await txt('#rgTot')), 'gasto del mes');
  // VTV vencida (fecha vieja) y service con reinicio de Salud
  await pg.evaluate(() => __obd.openRec({ tipo: 'vtv', fecha: '2025-06-01' })); await pg.click('#recSave'); await pg.waitForTimeout(200);
  ok((await pg.locator('#rgDue li').first().getAttribute('data-e')) === 'vencido', 'VTV vencida va primero');
  await pg.evaluate(() => __obd.openRec({ tipo: 'service', fecha: new Date().toISOString().slice(0, 10) }));
  ok(await pg.locator('#recRstL').isVisible() && await pg.locator('#recRst').isChecked(), 'service ofrece reiniciar Salud');
  await pg.click('#recSave'); await pg.waitForTimeout(200);
  ok(await pg.evaluate(() => { const k = localStorage.getItem('lastCar'); return JSON.parse(localStorage.getItem('salud:' + JSON.parse(k))).events.length; }) === 1, 'service quedó como caso en Salud');
  await shot('02-registro');

  // sin IA: dictado cae a carga manual con aviso
  // borrar y deshacer
  await pg.evaluate(() => __obd.openRec({ tipo: 'lavado', fecha: new Date().toISOString().slice(0, 10), costo: 9000 }, { fijo: true })); await pg.click('#recSave'); await pg.waitForTimeout(200);
  const nReg = () => pg.evaluate(() => JSON.parse(localStorage.getItem('reg:' + JSON.parse(localStorage.getItem('lastCar')))).length);
  const n0 = await nReg(); await pg.click('#rgList [data-edit] >> nth=0'); ok(/^Corregir: /.test(await txt('#recTit')), 'el historial ofrece corregir'); await pg.click('#recDel'); await pg.waitForTimeout(200);
  ok((await nReg()) === n0 - 1 && /Borrado/.test(await txt('#toast')), 'borrar avisa'); await pg.click('#toastUndo'); await pg.waitForTimeout(200); ok((await nReg()) === n0, 'deshacer devuelve lo borrado');

  // configurar IA con clave propia (API simulada)
  await pg.click('.tabs [data-view=capo]'); await pg.click('#bCfg'); await pg.check('[name=iaModo][value=clave]'); await pg.fill('#iaClave', 'sk-ant-prueba');
  iaReply = () => ({ entradas: [{ tipo: 'lavado', fecha: null, km: null, costo: 8000, litros: null, lugar: null, nota: null, proxKm: null, proxFecha: null }], legible: true, comentario: '' });
  await pg.click('#iaTest'); await pg.waitForTimeout(500);
  ok(/Funciona/.test(await txt('#iaMsg')), 'prueba de IA con clave propia');
  ok(iaSeen[0].h['x-api-key'] === 'sk-ant-prueba' && iaSeen[0].b.model === 'claude-opus-5-5', 'pedido con clave y modelo actual');
  await pg.click('#iaVer'); ok(!/vin|lat/i.test(Object.keys(JSON.parse(await txt('#iaPre'))).join()), 'vista previa de lo que se manda');
  await shot('03-ajustes'); await pg.click('#dCfg [data-close]'); await pg.click('.tabs [data-view=reg]');

  // dictado (texto) -> confirmación -> guardar dos entradas
  iaReply = () => ({ entradas: [{ tipo: 'combustible', fecha: null, km: 75300, costo: 60000, litros: 40, lugar: 'YPF', nota: null, proxKm: null, proxFecha: null }, { tipo: 'accesorios', fecha: null, km: null, costo: 15000, litros: null, lugar: null, nota: 'escobillas', proxKm: null, proxFecha: null }], legible: true, comentario: 'No dijiste la fecha: puse hoy.' });
  await pg.click('#rgQuick [data-q=voz]'); await pg.click('#micBtn'); await pg.fill('#vozTxt', 'cargué 40 litros por 60 mil en YPF con 75300 km y compré escobillas por 15 mil'); await pg.click('#vozGo'); await pg.waitForTimeout(500);
  ok(/Esto entendí \(1 de 2\)/.test(await txt('#recTit')) && /No dijiste la fecha/.test(await txt('#recDud')), 'la IA propone y la app pide confirmar');
  ok((await pg.inputValue('#recLitros')) === '40' && (await pg.inputValue('#recTipo')) === 'combustible', 'formulario con lo que entendió');
  await pg.click('#recSave'); await pg.waitForTimeout(200); await pg.click('#recSave'); await pg.waitForTimeout(300);
  ok(await pg.evaluate(() => JSON.parse(localStorage.getItem('reg:' + JSON.parse(localStorage.getItem('lastCar')))).filter((r) => r.origen === 'voz').length) === 2, 'dos entradas guardadas con origen voz');

  // foto del tablero
  iaReply = (b) => ({ entradas: b.messages[0].content[0].type === 'image' ? [{ tipo: 'odometro', fecha: null, km: 75812, costo: null, litros: null, lugar: null, nota: null, proxKm: null, proxFecha: null }] : [], legible: true, comentario: '' });
  await pg.evaluate(() => { document.querySelector('#fotoIn').click = () => {}; }); await pg.click('#rgQuick [data-q=voz]'); ok((await pg.locator('#vozDos button:visible').count()) === 2 && await pg.locator('#vozTipos').isHidden(), 'con IA: dos opciones, hablar o sacar una foto'); await pg.click('#vozFoto');
  const PNG = Buffer.from(await pg.evaluate(() => { const c = document.createElement('canvas'); c.width = 60; c.height = 40; c.getContext('2d').fillRect(0, 0, 30, 20); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  await pg.setInputFiles('#fotoIn', { name: 't.png', mimeType: 'image/png', buffer: PNG }); await pg.waitForTimeout(800);
  if (!(await pg.locator('#dRec').evaluate((d) => d.open))) console.log('     mensaje: ' + (await txt('#rgMsg')));
  ok((await pg.inputValue('#recKm')) === '75812' && (await pg.locator('#recFoto img').count()) === 1, 'foto: propone el km y muestra la foto');
  await pg.click('#recSave'); await pg.waitForTimeout(300);
  ok(/75\.812 km/.test(await txt('#rgCar')), 'km actual tomado de la foto');
  ok(/CSV/.test(await pg.locator('#rgCsv').textContent()), 'descargar la planilla CSV disponible');
  await shot('04-registro-lleno');

  // Inicio: amarillo por VTV vencida; resumen con IA; veto
  await pg.click('.tabs [data-view=home]'); await pg.waitForTimeout(300);
  ok((await pg.locator('#hmSem').getAttribute('data-e')) === 'amarillo' && /VTV/.test(await txt('#hmLead')), 'Inicio amarillo: la frase nombra la VTV');
  await shot('05a-inicio-limpio'); await pg.click('#hmMore summary');
  iaReply = () => ({ titular: 'La VTV está vencida', parrafos: ['Tenés la VTV vencida. Del motor la app todavía no sabe nada porque no se conectó.'], que_hacer: ['Sacá turno para la VTV.'], hipotesis: [] });
  await pg.click('[data-hm=ia]'); await pg.waitForTimeout(600);
  ok(/Sacá turno/.test(await txt('#hmTxt')) && /Escrito por IA/.test(await txt('#hmTxt')), 'resumen escrito por IA');
  ok(!JSON.stringify(iaSeen[iaSeen.length - 1].b).includes('auto:tiggo'), 'el pedido no lleva la clave interna del auto');
  await pg.click('[data-hm=up]'); ok(await pg.evaluate(() => JSON.parse(localStorage.getItem('opiniones')).some((o) => o.que === 'resumen' && o.voto === 1)), 'opinión guardada');
  await shot('05-inicio-ia');
  iaReply = () => ({ titular: 'Todo bien', parrafos: ['Tu auto está sano y la bomba va a fallar en 2000 km.'], que_hacer: [], hipotesis: [] });
  await pg.click('[data-hm=ia]'); await pg.waitForTimeout(600);
  ok(/no puede asegurar/.test(await txt('#hmTxt')) && !/bomba/.test(await txt('#hmTxt')), 'texto de IA con promesas: se descarta');
  // si cambia el estado, el texto viejo de IA deja de mostrarse
  await pg.evaluate(() => { const k = JSON.parse(localStorage.getItem('lastCar')); localStorage.setItem('motor:' + k, JSON.stringify({ t: Date.now(), testigo: true, guardados: [{ codigo: 'P0011', texto: 'x' }], pendientes: [] })); }); await pg.waitForTimeout(2300);
  ok((await pg.locator('#hmSem').getAttribute('data-e')) === 'rojo' && !/Escrito por IA/.test(await txt('#hmTxt')), 'cambió el estado: rojo y vuelve el texto fijo');
  await shot('06-inicio-rojo');

  // compartir: apagado por defecto; paquete sin identificadores
  await pg.evaluate(() => { document.querySelector('#hmMore').open = true; }); await pg.click('#hmFoot2 [data-q=cfg]');
  ok(!(await pg.locator('#shOn').isChecked()) && await pg.locator('#shOpts').isHidden(), 'compartir datos arranca apagado');
  await pg.check('#shOn'); const pk = await pg.evaluate(() => __obd.paquete());
  ok(/^[a-z0-9]{24}$/.test(pk.anon) && pk.registro.length >= 5 && !('lugar' in pk.registro[0]) && !JSON.stringify(pk).includes('Lubricentro') && !JSON.stringify(pk).includes('tiggo'), 'paquete anónimo: sin lugar, notas ni nombre del auto');
  await pg.click('#shDel'); ok(/retirado/.test(await txt('#shMsg')) && !(await pg.locator('#shOn').isChecked()), 'retirar consentimiento');
  await pg.click('#dCfg [data-close]');

  // Bajo el capó con simulador: sigue andando
  await pg.click('.tabs [data-view=capo]'); await pg.click('#bDemo'); await pg.waitForTimeout(6000);
  ok((await pg.locator('#grid .tile').count()) > 20, 'Bajo el capó: tablero con el simulador');
  ok(await pg.locator('#bHealth').isVisible(), 'Salud del auto accesible desde Bajo el capó');
  await shot('07-capo');
  await pg.click('.tabs [data-view=home]'); await pg.waitForTimeout(2500);
  ok(/Simulador/.test(await txt('#hmFoot')), 'con el simulador conectado, Inicio muestra el simulador');
  // modo demostración: auto de ejemplo con datos, y al apagarlo vuelve lo propio
  await pg.click('.tabs [data-view=capo]'); await pg.click('#bDisc'); await pg.click('.tabs [data-view=home]'); await pg.click('#hmFoot .sw'); await pg.waitForTimeout(5000);
  ok(/ejemplo/.test(await txt('#hmFoot')) && (await pg.locator('#dCfg').evaluate((d) => !d.open)), 'modo demostración: Inicio con el auto de ejemplo');
  ok((await pg.locator('#hmSem').getAttribute('data-e')) !== 'gris' && /Lavado|lavar|Service|Cambio de aceite|VTV|Seguro/.test(await txt("#hmLead")), 'demostración: hay un aviso de mantenimiento');
  ok(/Texto de ejemplo/.test(await pg.locator('#hmTxt').textContent()) && (await pg.locator('#hmTxt h3').count()) === 1 && (await txt('#hmLead')).length < 200, 'demostración: texto de ejemplo con el aspecto del de la IA y qué hacer ahora');
  await shot('08-demo-inicio');
  await pg.click('.tabs [data-view=reg]'); await pg.waitForTimeout(300);
  ok((await pg.locator('#rgList li').count()) > 50 && (await pg.locator('#rgDue li').count()) >= 5 && /inventado/.test(await txt('#rgCar')), 'demostración: un año de registro y vencimientos');
  await shot('09-demo-registro');
  await pg.click('.tabs [data-view=capo]'); ok((await pg.locator('#grid .tile').count()) > 20 && await pg.evaluate(() => __obd.S.connected && __obd.S.demo), 'demostración: simulador conectado');
  await pg.click('#bHealth'); ok(/Auto de ejemplo/.test(await txt('#hlCar')) && /Normal/.test(await txt('#hlCards')), 'demostración: Salud con viajes aprendidos'); await pg.click('#dHealth [data-close]');
  ok(await pg.evaluate(() => __obd.paquete()) === null, 'demostración: nada para compartir');
  await pg.reload(); await pg.waitForTimeout(4000);
  ok(/ejemplo/.test(await txt('#hmFoot')) && await pg.evaluate(() => __obd.S.connected && __obd.S.demo), 'demostración: sigue al reabrir la app');
  ok(await pg.locator('#hmDemo').isChecked(), 'el switch de Inicio queda prendido');
  await pg.click('#hmFoot .sw'); await pg.waitForTimeout(700);
  ok(/Tiggo/.test(await txt('#hmFoot')) && await pg.evaluate(() => !localStorage.getItem('reg:demo') && !__obd.S.connected && JSON.parse(localStorage.getItem('reg:' + JSON.parse(localStorage.getItem('lastCar')))).length >= 5), 'al apagarlo: se borra lo inventado y vuelve el auto propio, intacto');
  const rr = await pg.evaluate(() => __obd.runOp({ op: 'inicio' }).then((r) => r.ok && !!r.semaforo));
  ok(rr, 'puente: operación inicio');
  ok(errs.length === 0, 'sin errores de JavaScript' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await br.close(); srv.close();
  console.log(fails ? fails + ' pruebas fallaron' : 'Todas las pruebas pasaron');
})().catch((e) => { console.error(e); process.exit(1); });
