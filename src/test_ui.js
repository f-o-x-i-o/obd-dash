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
  // dictado simulado: Chrome sin ventana no tiene micrófono. decir() hace lo que haría el usuario: toca, habla y toca «Listo».
  await pg.addInitScript(() => { localStorage.setItem('conIA', '1'); window.webkitSpeechRecognition = window.SpeechRecognition = class { start() { window.__sr = this; } stop() { if (this.onend) this.onend(); } abort() {} }; });
  const decir = async (boton, frase) => { await pg.click(boton); await pg.evaluate((f) => window.__sr.onresult({ results: [[{ transcript: f }]] }), frase); await pg.click(boton); await pg.waitForTimeout(400); };

  await pg.goto(url); await pg.waitForTimeout(1200);
  ok((await txt('#hmTit')) === 'Todavía no conozco tu auto', 'Inicio sin datos: gris');
  ok(await pg.locator('#vCapo').isHidden(), 'Bajo el capó arranca oculto');
  await shot('01-inicio-vacio');

  // crear auto
  await pg.click('[data-q=auto]'); await pg.fill('#csName', 'Tiggo'); await pg.click('#csAdd'); await pg.waitForTimeout(300);
  ok((await txt('#hmFoot')).startsWith('Tiggo'), 'auto creado y activo');
  ok((await pg.locator('#vHome button:visible').count()) <= 4 && await pg.locator('#hmFoot .sw').isVisible() && (await pg.locator('.conn button:visible').count()) === 0 && (await txt('#hmLead')).length < 130, 'Inicio limpio: un botón, una frase, el resto plegado');

  // registro a mano
  await pg.click('.tabs [data-view=reg]');
  await pg.click('#rgQuick [data-q=voz]');
  ok(await pg.locator('#micBtn').isVisible() && await pg.locator('#vozFoto').isHidden() && (await pg.locator('#vozTipos button:visible').count()) === 6, 'sin IA: Registrar algo ofrece hablar y los botones por tipo; la foto no, porque no hay quién la lea');
  await pg.click('#vozTipos [data-t=aceite]');
  ok(/Registrar: cambio de aceite/.test(await txt('#recTit')) && await pg.locator('#recTipoL').isHidden() && await pg.locator('#recLugar').isHidden(), 'formulario corto: tipo ya elegido y lo opcional plegado');
  // llenar el formulario hablando, sin IA: el teléfono lee la frase y deja vacío lo que no se dijo
  ok(await pg.locator('#recMic').isVisible() && await pg.locator('#recCam').isHidden(), 'formulario sin IA: se puede decir; la foto no se ofrece');
  await decir('#recMic', 'ayer en el lubricentro, 91 mil pesos');
  ok((await pg.inputValue('#recCosto')) === '91000' && (await pg.inputValue('#recKm')) === '' && (await pg.inputValue('#recLugar')) === 'Lubricentro' && /lleno/.test(await pg.getAttribute('#recCosto', 'class')) && !/lleno/.test((await pg.getAttribute('#recKm', 'class')) || '') && /Llené 3 casilleros/.test(await txt('#recIAm')), 'dictado sin IA: llena fecha, monto y lugar; los km quedan vacíos');
  await pg.evaluate(() => { document.querySelector('#recMas').open = false; });
  await pg.fill('#recKm', '75.000'); await pg.fill('#recCosto', '85 mil'); ok(/85\.000/.test(await txt('#recCostoV')), '"85 mil" se entiende como $ 85.000');
  await pg.click('#recMas summary'); await pg.fill('#recLugar', 'Lubricentro');
  ok(await pg.locator('#recRstL').isHidden(), 'aceite no ofrece reiniciar Salud');
  await pg.click('#recSave'); await pg.waitForTimeout(300);
  ok(/Quedó anotado: Cambio de aceite, \$ 85\.000/.test(await txt('#toast')) && await pg.locator('#toastUndo').isVisible(), 'al guardar avisa qué anotó y deja deshacer');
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
  ok(await pg.evaluate(() => JSON.parse(localStorage.getItem('reg:' + JSON.parse(localStorage.getItem('lastCar')))).filter((r) => r.origen === 'voz').length) === 3, 'origen voz: las dos entradas dictadas con IA y la del formulario llenado hablando');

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
  // llenar el formulario de una multa con la voz y con una foto, con IA: lo que falta queda vacío
  await pg.click('#rgQuick [data-q=voz]'); await pg.click('#vozAsk'); await pg.click('#vozTipos [data-t=""]'); await pg.selectOption('#recTipo', 'multa');
  ok(await pg.locator('#recMic').isVisible() && await pg.locator('#recCam').isVisible(), 'formulario con IA: botones para decirlo o sacar foto');
  iaReply = () => ({ entradas: [{ tipo: 'multa', fecha: null, km: null, costo: 96000, litros: null, lugar: 'Ruta 2', nota: null, proxKm: null, proxFecha: null }], legible: true, comentario: '' });
  await decir('#recMic', 'una multa de 96 mil en la ruta 2');
  ok((await pg.inputValue('#recCosto')) === '96000' && (await pg.inputValue('#recLugar')) === 'Ruta 2' && (await pg.inputValue('#recKm')) === '' && JSON.stringify(iaSeen[iaSeen.length - 1].b).includes('llenando un formulario'), 'dictado con IA: llena monto y lugar, deja vacíos los km, y avisa a la IA que es una multa');
  iaReply = () => ({ entradas: [{ tipo: 'multa', fecha: '2026-11-03', km: null, costo: 120500, litros: null, lugar: null, nota: 'Acta 123', proxKm: null, proxFecha: null }], legible: true, comentario: '' });
  await pg.click('#recCam'); await pg.setInputFiles('#fotoIn', { name: 'm.png', mimeType: 'image/png', buffer: PNG }); await pg.waitForTimeout(800);
  ok((await pg.inputValue('#recFecha')) === '2026-11-03' && (await pg.inputValue('#recCosto')) === '120500' && (await pg.inputValue('#recLugar')) === 'Ruta 2' && (await pg.inputValue('#recNota')) === 'Acta 123' && (await pg.locator('#recFoto img').count()) === 1 && /Leí la foto/.test(await txt('#recIAm')), 'foto desde el formulario: llena lo que se ve, no borra lo que ya estaba y guarda la foto');
  await shot('04b-formulario-foto');
  await pg.click('#recSave'); await pg.waitForTimeout(300);
  ok(await pg.evaluate(() => JSON.parse(localStorage.getItem('reg:' + JSON.parse(localStorage.getItem('lastCar')))).some((r) => r.tipo === 'multa' && r.costo === 120500 && r.origen === 'foto' && r.foto)), 'la multa se guarda con origen foto');
  await shot('04-registro-lleno');

  // Inicio: amarillo por VTV vencida; resumen con IA; veto
  await pg.click('.tabs [data-view=home]'); await pg.waitForTimeout(300);
  ok((await pg.locator('#hmSem').getAttribute('data-e')) === 'amarillo' && /VTV/.test(await txt('#hmLead')), 'Inicio amarillo: la frase nombra la VTV');
  await shot('05a-inicio-limpio'); await pg.click('#hmMore summary'); await pg.waitForTimeout(900);
  ok(Math.abs(await pg.evaluate(() => document.querySelector('#hmMore').getBoundingClientRect().top)) < 4, 'Ver más: el detalle sube al borde de arriba, sin tener que deslizar');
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
  ok(/Texto de ejemplo/.test(await pg.locator('#hmTxt').textContent()) && (await pg.locator('#hmTxt h3').count()) === 0 && (await txt('#hmLead')).length < 200, 'demostración: texto de ejemplo con qué hacer ahora, sin repetir la frase de arriba');
  await shot('08-demo-inicio');
  await pg.click('.tabs [data-view=reg]'); await pg.waitForTimeout(300);
  ok((await pg.locator('#rgList li').count()) > 50 && (await pg.locator('#rgDue li').count()) >= 5 && /inventado/.test(await txt('#rgCar')), 'demostración: un año de registro y vencimientos');
  ok(/Seguís: VTV, Seguro, Aceite y service, Cubiertas, Lavado/.test(await txt('#rgSigo')) && !/Patente/.test(await txt('#rgDue')) && /Sólo cuenta lo que anotaste/.test(await txt('#rgGas')), 'demostración: el auto de ejemplo sigue algunos temas, y los gastos aclaran que son los anotados');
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
  ok(await pg.locator('#hmAg').isHidden(), 'fuera de la demostración no hay cuadro del agente');
  await pg.click('.tabs [data-view=reg]'); await pg.waitForTimeout(300);
  ok((await pg.locator('#rgPet .pet').count()) === 1 && (await pg.locator('#vozTit .pet').count()) === 1 && (await pg.locator('#csTit .pet').count()) === 1, 'el personaje acompaña en Registro, Registrar algo y Tu auto');
  ok((await pg.locator('#splash').count()) === 0, 'sin pantalla de inicio propia: queda sólo la del sistema');
  // La app como se publica: tradicional, sin IA, sin micrófono y sin lectura de fotos en la interfaz
  const cx2 = await br.newContext({ viewport: { width: 390, height: 844 } }), p2 = await cx2.newPage();
  p2.on('pageerror', (e) => errs.push(e.message));
  await p2.route('https://fonts.g*/**', (rt) => rt.abort()); let llamadas = 0; await p2.route('https://api.anthropic.com/**', (rt) => { llamadas++; rt.abort(); });
  await p2.goto(url); await p2.waitForTimeout(1200);
  await p2.click('[data-q=auto]'); await p2.fill('#csName', 'Tiggo'); await p2.click('#csAdd'); await p2.waitForTimeout(300);
  await p2.evaluate(() => localStorage.setItem('ia', JSON.stringify({ modo: 'clave', clave: 'sk-ant-x', auto: true }))); await p2.reload(); await p2.waitForTimeout(1200);
  // Temas: cada persona elige qué seguir y la app sirve igual con pocos. Una pregunta por tema; el aviso se contesta con un toque.
  const t2 = (q) => p2.locator(q).innerText(), ls2 = (k) => p2.evaluate((k) => JSON.parse(localStorage.getItem(k + ':' + JSON.parse(localStorage.getItem('lastCar')))), k);
  ok(/qué querés seguir/.test(await t2('#hmLead')) && (await p2.locator('#hmQuick button:visible').count()) === 1 && /Elegir qué seguir/.test(await t2('#hmQuick')), 'auto nuevo: Inicio invita a elegir qué seguir, con un solo botón');
  await p2.click('[data-q=temas]');
  ok((await p2.locator('#tmList button').count()) === 9 && (await p2.locator('#tmList [aria-pressed=true]').count()) === 0, 'elegir qué seguir: nueve temas, ninguno marcado de entrada');
  if (shots) await p2.screenshot({ path: path.join(shots, '30-temas.png') });
  for (const k of ['vtv', 'seguro', 'aceite']) await p2.click('#tmList [data-tm=' + k + ']');
  await p2.click('#tmOk');
  ok(/VTV/.test(await t2('#tmQ')) && /1 de 3/.test(await t2('#tmN')) && (await p2.locator('#tmOps button').count()) === 5, 'una sola pregunta por tema, con respuestas aproximadas y «No sé»');
  if (shots) await p2.screenshot({ path: path.join(shots, '31-pregunta.png') });
  await p2.click('#tmOps [data-d="-1"]'); await p2.click('#tmOps [data-d="90"]');
  ok(/aceite/.test(await t2('#tmQ'))); await p2.click('#tmOps [data-d=nose]');
  ok(await p2.locator('#amTel').isVisible(), 'con el seguro elegido ofrece dejar a mano el teléfono y la póliza'); await p2.fill('#amTel', '0800 555 0100'); await p2.click('#amOk'); await p2.waitForTimeout(400);
  ok(JSON.stringify(await ls2('temas')) === '["vtv","seguro","aceite"]' && (await ls2('reg')) === null, 'quedan los temas elegidos y ninguna entrada inventada en el registro');
  ok((await p2.locator('#hmSem').getAttribute('data-e')) === 'amarillo' && /VTV.*¿Ya lo hiciste\?/.test(await t2('#hmLead')) && /Ya lo hice/.test(await t2('#hmQuick')) && /Todavía no/.test(await t2('#hmQuick')), 'con una sola respuesta la app ya avisa, y el aviso se contesta en Inicio');
  if (shots) await p2.screenshot({ path: path.join(shots, '32-inicio-pregunta.png') });
  await p2.click('#hmQuick [data-no]'); await p2.waitForTimeout(300);
  ok((await p2.locator('#hmSem').getAttribute('data-e')) === 'verde' && /Te vuelvo a preguntar en 7 días/.test(await t2('#toastTxt')) && (await p2.locator('#hmQuick button:visible').count()) === 1, '«Todavía no»: deja de insistir una semana y no queda nada pendiente a la vista');
  await p2.click('#toastUndo'); await p2.waitForTimeout(300); await p2.click('#hmQuick [data-ya]'); await p2.waitForTimeout(300);
  const rv = (await ls2('reg'))[0];
  ok(rv.tipo === 'vtv' && rv.proxFecha > rv.fecha && /Anotado con fecha de hoy: VTV/.test(await t2('#toastTxt')) && (await p2.locator('#hmSem').getAttribute('data-e')) === 'verde', '«Ya lo hice»: un toque anota la VTV con fecha de hoy y reprograma el aviso');
  await p2.click('.tabs [data-view=reg]'); await p2.waitForTimeout(300);
  const due2 = await t2('#rgDue');
  ok(/Seguro[\s\S]*en unos 3 meses/.test(due2) && /Cambio de aceite[\s\S]*Sin fecha todavía/.test(due2) && !/Lavado|Cubiertas|Patente/.test(due2) && (await p2.locator('#rgDue [data-preg=aceite]').count()) === 1, 'Registro: sólo lo elegido; lo aproximado se dice aproximado y lo que no tiene fecha no cuenta como atraso');
  ok(await p2.locator('#rgGas').isHidden() && /0800 555 0100/.test(await t2('#rgManoB')) && /Seguís: VTV, Seguro, Aceite y service/.test(await t2('#rgSigo')), 'sin gastos elegidos ni anotados no hay sección de gastos; el teléfono del seguro queda a mano');
  if (shots) await p2.screenshot({ path: path.join(shots, '33-registro-temas.png'), fullPage: true });
  await p2.click('#rgDue [data-preg=aceite]'); await p2.click('#tmOps [data-d="180"]'); await p2.waitForTimeout(300);
  ok(/Cambio de aceite[\s\S]*en unos 6 meses/.test(await t2('#rgDue')), '«Poner fecha»: la misma pregunta, cuando la persona quiera');
  await p2.click('.tabs [data-view=home]'); await p2.waitForTimeout(300);
  await p2.click('[data-q=voz]');
  ok(await p2.locator('#micBtn').isHidden() && await p2.locator('#vozFoto').isHidden() && (await p2.locator('#vozTipos button:visible').count()) === 4, 'tradicional: Registrar algo son los botones de los temas elegidos y «Otra cosa», sin micrófono ni foto');
  if (shots) await p2.screenshot({ path: path.join(shots, '20-registrar-tradicional.png') });
  await p2.click('#vozTipos [data-t=seguro]');
  ok(await p2.locator('#recIAr').isHidden() && await p2.locator('#recCosto').isVisible(), 'tradicional: el formulario no ofrece dictar ni sacar foto');
  await p2.fill('#recCosto', '58000'); if (shots) await p2.screenshot({ path: path.join(shots, '21-formulario-tradicional.png') }); await p2.click('#recSave'); await p2.waitForTimeout(400);
  ok(await p2.locator('#toastPet .pet').isVisible() && /¡Listo!/.test(await p2.locator('#toastTxt').innerText()), 'al guardar, el personaje festeja en el aviso');
  await p2.evaluate(() => __obd.openRec({ tipo: 'lavado', fecha: new Date().toISOString().slice(0, 10) }, { fijo: true })); await p2.click('#recSave'); await p2.waitForTimeout(300);
  ok(/Desde ahora sigo «Lavado»/.test(await t2('#toastTxt')) && (await ls2('temas')).includes('lavado'), 'anotar algo de un tema que no se seguía es empezar a seguirlo, y la app lo dice');
  await p2.click('#toastUndo'); await p2.waitForTimeout(300); ok(!(await ls2('temas')).includes('lavado'), 'deshacer también deja de seguirlo');
  if (shots) await p2.screenshot({ path: path.join(shots, '24-guardado.png') });
  await p2.click('.tabs [data-view=reg]'); await p2.waitForTimeout(300); if (shots) await p2.screenshot({ path: path.join(shots, '25-registro.png') }); await p2.click('.tabs [data-view=home]'); await p2.waitForTimeout(300);
  await p2.click('#hmMore summary'); await p2.waitForTimeout(900);
  const hm = await p2.locator('#vHome').innerText();
  ok(!/\bIA\b|inteligencia|hablando|voz|foto/i.test(hm) && (await p2.locator('[data-hm=ia]').count()) === 0, 'tradicional: Inicio no nombra la IA, la voz ni la foto, aunque haya una clave guardada');
  ok(await p2.locator('#hmAg').isHidden(), 'tradicional: sin demostración no hay cuadro del agente');
  await p2.click('[data-q=cfg]'); await p2.waitForTimeout(300);
  ok(!/Inteligencia artificial|Claude|Anthropic/.test(await p2.locator('#dCfg').innerText()) && llamadas === 0, 'tradicional: Ajustes sin sección de IA y ninguna llamada a la IA');
  if (shots) await p2.screenshot({ path: path.join(shots, '22-ajustes-tradicional.png') });
  await p2.click('#dCfg [data-close]'); await p2.click('#hmFoot .sw'); await p2.waitForTimeout(1500); await p2.evaluate(() => scrollTo(0, 0));
  ok(await p2.locator('#hmAg').isVisible() && (await p2.locator('#hmAgB p').first().innerText()).length > 30 && /^¡/.test(await p2.locator('#hmLead').innerText()) && /Ejemplo inventado/.test(await p2.locator('#hmAg').innerText()), 'demostración: cuadro del agente con un comentario de ejemplo, marcado como inventado');
  if (shots) await p2.screenshot({ path: path.join(shots, '23-inicio-demo-agente.png') });
  await cx2.close();
  ok(errs.length === 0, 'sin errores de JavaScript' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await br.close(); srv.close();
  console.log(fails ? fails + ' pruebas fallaron' : 'Todas las pruebas pasaron');
})().catch((e) => { console.error(e); process.exit(1); });
