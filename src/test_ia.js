// Pruebas de la IA (sin llamar a la API real): node src/test_ia.js
const IA = require('./ia.js'), R = require('./reg.js');
let fails = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log((ok ? 'OK  ' : 'FAIL') + ' ' + m + (ok ? '' : '  got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b))); if (!ok) { fails++; process.exitCode = 1; } };

// privacidad
const sucio = { auto: { nombre: 'Tiggo', vin: 'LVVDB11B5JD123456' }, nota: 'VIN LVVDB11B5JD123456 visto', gps: [1, 2], eventos: [{ lat: -34.6, lon: -58.4, texto: 'x' }] };
eq(IA.limpiar(sucio), { auto: { nombre: 'Tiggo' }, nota: 'VIN [vin] visto', eventos: [{ texto: 'x' }] }, 'no salen VIN ni ubicación');
eq(JSON.stringify(IA.pedidoResumen(sucio)).includes('LVVDB11B5JD123456'), false, 'el pedido de resumen no lleva el VIN');

// viaje: distancia, frenadas, golpes, cruces
const t0 = 1e12, rows = [];
for (let s = 0; s <= 600; s++) rows.push({ t: t0 + s * 1000, p: '0D', v: s === 300 ? 30 : 60 }); // 60 km/h, una frenada brusca
for (let s = 0; s <= 600; s += 0.1) rows.push({ t: t0 + s * 1000, p: 'ACC', v: '0 0 9.8 ' + (Math.abs(s - 200) < 0.05 ? '0 0 9' : '0.1 0.1 0.2') + ' 0 0 0' });
rows.push({ t: t0 + 5000, p: 'DTC', v: 'P0011' }, { t: t0 + 120000, p: 'DTC', v: 'P0011' }, { t: t0 + 220000, p: 'DTC', v: 'P0011,P0300' });
const vj = IA.viaje(rows);
eq([Math.round(vj.km), vj.frenadas, vj.golpes, vj.conAcc], [10, 1, 1, true], 'viaje: 10 km, una frenada, un golpe');
eq(vj.cruces.map((c) => [c.codigo, c.golpe, c.siguio]), [['P0300', true, true]], 'cruce: código nuevo después de un golpe y el auto siguió');
eq(/hipótesis/.test(IA.textoCruce(vj.cruces[0], 'fallos de encendido')), true, 'el cruce se redacta como hipótesis');
eq(IA.viaje([]).km, 0, 'viaje vacío');
eq(IA.viaje([{ t: t0, p: '0D', v: 100 }, { t: t0 + 60000, p: '0D', v: 100 }]).km, 0, 'huecos de más de 5 s no suman distancia');

// semáforo y textos fijos
const ctx0 = { motor: {}, salud: { viajes: 0, numeros: [] }, vencimientos: [], registros: 0 };
eq(IA.semaforo(ctx0).estado, 'gris', 'sin datos: gris');
const ctxOk = { motor: { leido: '2026-12-17', testigo: false, guardados: [], pendientes: [] }, salud: { viajes: 30, numeros: [{ nombre: 'Mezcla', estado: 'normal' }] }, vencimientos: [], registros: 2 };
eq(IA.semaforo(ctxOk).estado, 'verde', 'sin avisos: verde');
eq(/no quiere decir que el auto esté sano/.test(IA.fijo(ctxOk).parrafos.join(' ')), true, 'verde aclara que no es lo mismo que sano');
eq(IA.revisar(IA.fijo(ctxOk)).ok, true, 'el texto fijo pasa su propia revisión');
const ctxR = Object.assign({}, ctxOk, { motor: { leido: '2026-12-17', testigo: true, guardados: [{ codigo: 'P0011', texto: 'x' }], pendientes: [] } });
eq([IA.semaforo(ctxR).estado, IA.fijo(ctxR).que_hacer.length > 0], ['rojo', true], 'testigo y códigos: rojo, con qué hacer');
eq([/mecánico/.test(IA.enCorto(ctxR).accion), /nada vencido/.test(IA.enCorto(ctxOk).texto), /sano/.test(IA.enCorto(ctxOk).texto + IA.enCorto(ctxOk).accion)], [true, true, false], 'frase de Inicio: dice qué hacer y no promete que el auto esté sano');
const ctxV = Object.assign({}, ctxOk, { vencimientos: [{ tipo: 'vtv', nombre: 'VTV', estado: 'vencido', texto: 'venció hace 15 días' }] });
eq([IA.enCorto(ctxV).texto, /¿Ya lo hiciste\?/.test(IA.enCorto(ctxV).accion), IA.enCorto(ctxV).pregunta, IA.ejemplo(ctxV).que_hacer.length > 0], ['VTV: venció hace 15 días.', true, 'vtv', true], 'vencido: la frase lo nombra y pregunta si ya se hizo');
eq([IA.semaforo(Object.assign({}, ctxOk, { vencimientos: [{ tipo: 'vtv', nombre: 'VTV', estado: 'pospuesto', texto: 'venció hace 15 días' }] })).estado, IA.enCorto(ctxR).pregunta], ['verde', undefined], 'pospuesto ("todavía no") no prende el amarillo; con algo rojo no se pregunta');
const ctxA = Object.assign({}, ctxOk, { salud: { viajes: 30, numeros: [{ nombre: 'Mezcla', estado: 'cambió' }] }, vencimientos: [{ tipo: 'lavado', nombre: 'Lavado', estado: 'vencido', texto: 'venció hace 3 días' }] });
eq([IA.semaforo(ctxA).estado, IA.fijo(ctxA).que_hacer.includes('Toca lavar el auto.')], ['amarillo', true], 'salud cambió y lavado vencido: amarillo');
eq(IA.revisar(IA.fijo(ctxA)).ok && IA.revisar(IA.fijo(ctxR)).ok && IA.revisar(IA.fijo(ctx0)).ok, true, 'todos los textos fijos pasan la revisión');

// revisión de lo que escribe la IA
const bueno = { titular: 'Hay un aviso para mirar', parrafos: ['La mezcla cambió respecto de lo habitual. No dice qué se rompió.'], que_hacer: ['Hacelo revisar en un taller.'], hipotesis: ['Puede estar relacionado con un pozo, pero es una hipótesis.'] };
eq(IA.revisar(bueno).ok, true, 'texto prudente pasa');
const malos = ['La bomba va a fallar pronto.', 'Tu auto está sano.', 'El auto no tiene ninguna falla.', 'La causa es el sensor de leva.', 'Sin dudas es la correa.', 'El motor está en perfecto estado.'];
for (const m of malos) eq(IA.revisar(Object.assign({}, bueno, { parrafos: [m] })).ok, false, 'rechaza: ' + m);
eq(IA.revisar(Object.assign({}, bueno, { hipotesis: ['Pasaste por un pozo y eso rompió el sensor.'] })).ok, false, 'rechaza hipótesis presentada como hecho');
eq(IA.revisar({ titular: 'x', parrafos: [] }).ok, false, 'rechaza formato incompleto');
eq(IA.revisar(Object.assign({}, bueno, { parrafos: ['Te quedan 500 km para el cambio de aceite y el seguro vence en 10 días.'] })).ok, true, 'los vencimientos de mantenimiento sí se pueden decir');

// pedidos
const pr = IA.pedidoResumen(ctxOk);
eq([pr.model, pr.output_config.format.type, pr.thinking, pr.temperature], ['claude-opus-5-5', 'json_schema', undefined, undefined], 'pedido: modelo actual, salida con esquema, sin parámetros viejos');
const pt = IA.pedidoTexto('hoy cambié el aceite', '2026-12-18', R.TIPOS);
eq(pt.output_config.format.schema.properties.entradas.items.properties.tipo.enum.includes('lavado'), true, 'el esquema del registro lista los tipos de la app');
const pf = IA.pedidoFoto('QUJD', 'image/jpeg', '2026-12-18', R.TIPOS, 'tablero');
eq([pf.messages[0].content[0].type, pf.messages[0].content[0].source.media_type], ['image', 'image/jpeg'], 'pedido con foto');

// llamada con fetch simulado
const resp = (status, body) => async () => ({ ok: status < 300, status, json: async () => body });
(async () => {
  let seen = null;
  const okBody = { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(bueno) }] };
  const out = await IA.llamar({ modo: 'clave', clave: 'sk-test' }, pr, async (u, o) => { seen = { u, o }; return resp(200, okBody)(); });
  eq([out.titular, seen.u, seen.o.headers['x-api-key'], seen.o.headers['anthropic-dangerous-direct-browser-access']], [bueno.titular, 'https://api.anthropic.com/v1/messages', 'sk-test', 'true'], 'clave propia: va directo a la API');
  await IA.llamar({ modo: 'servidor', url: 'https://x.workers.dev/', codigo: 'abc' }, pr, async (u, o) => { seen = { u, o }; return resp(200, okBody)(); });
  eq([seen.u, seen.o.headers.Authorization, seen.o.headers['x-api-key']], ['https://x.workers.dev/ia', 'Bearer abc', undefined], 'servidor: la clave no viaja desde el teléfono');
  const err = async (cfg, f) => { try { await IA.llamar(cfg, pr, f); return 'sin error'; } catch (e) { return e.message; } };
  eq(await err({ modo: 'no' }), 'La IA no está configurada.', 'sin configurar');
  eq((await err({ modo: 'clave', clave: 'x' }, resp(401, { error: { message: 'invalid x-api-key' } }))).startsWith('La clave de la IA no es válida'), true, 'clave inválida');
  eq(await err({ modo: 'clave', clave: 'x' }, async () => { throw new TypeError('Failed to fetch'); }), 'Sin conexión con la IA.', 'sin señal');
  eq(await err({ modo: 'clave', clave: 'x' }, resp(200, { stop_reason: 'refusal', content: [] })), 'La IA no quiso responder este pedido.', 'pedido declinado');
  eq(await err({ modo: 'clave', clave: 'x' }, resp(200, { stop_reason: 'end_turn', content: [{ type: 'text', text: 'hola' }] })), 'La IA no devolvió datos válidos.', 'respuesta que no es JSON');
  eq([IA.AGENTE_EJ.length > 2, IA.AGENTE_EJ.every((t) => /^¡/.test(t) && IA.revisar({ titular: '', parrafos: [t], que_hacer: [], hipotesis: [] }).ok), IA.agenteEjemplo(0).texto !== IA.agenteEjemplo(1).texto], [true, true, true], 'agente de ejemplo: saluda, cambia de un día al otro y no promete plazos, causas ni que el auto esté sano');
console.log(fails ? fails + ' pruebas fallaron' : 'Todas las pruebas pasaron');
})();
