// IA de Foxio: qué se le manda a Claude, qué se le pide y cómo se revisa lo que contesta.
// Lógica pura salvo llamar(), que recibe fetch (pruebas: node src/test_ia.js).
// Regla de la casa: la IA explica lo que la app ya sabe. No diagnostica, no da plazos de falla y no dice que el auto está sano.
const IA = (() => {
  const MODELO = 'claude-opus-5-5';
  const API = 'https://api.anthropic.com/v1/messages';
  const VERSION = '2026-10-21';
  const BETA = 'server-side-fallback-2026-07-01'; // si el modelo declina un pedido, la API lo reintenta en otro modelo
  const PROMPT_V = 'p2'; // versión de las instrucciones: cambia sólo por PR aprobado (ver docs/LOOP.md)

  // ---- 1. Privacidad: nada que identifique al auto o a la persona sale del teléfono
  const VIN = /\b[A-HJ-NPR-Z0-9]{17}\b/g;
  const PROHIBIDAS = new Set(['vin', 'lat', 'lon', 'lng', 'latitud', 'longitud', 'gps', 'posicion', 'patente', 'dominio', 'token', 'clave']);
  function limpiar(x) {
    if (typeof x === 'string') return x.replace(VIN, '[vin]');
    if (Array.isArray(x)) return x.map(limpiar);
    if (x && typeof x === 'object') { const o = {}; for (const k in x) { if (!PROHIBIDAS.has(k.toLowerCase())) o[k] = limpiar(x[k]); } return o; }
    return x;
  }

  // ---- 2. Viaje: distancia, golpes, frenadas y cruces entre códigos nuevos, acelerómetro y velocidad
  // rows: filas del registro {t, p, v}. p es el PID en hexadecimal, 'ACC', 'GPS' o 'DTC'.
  // Los umbrales de golpe y frenada son de sentido común y NO están validados con datos.
  const GOLPE = 6, FRENADA = 3.5; // m/s²
  function viaje(rows) {
    const vel = [], acc = [], dtc = [];
    for (const r of rows || []) {
      if (r.p === '0D' || r.p === 13) { if (typeof r.v === 'number') vel.push([r.t, r.v]); }
      else if (r.p === 'ACC') { const a = String(r.v).split(' ').map(Number); if (a.length >= 6) acc.push([r.t, Math.hypot(a[3], a[4], a[5])]); }
      else if (r.p === 'DTC') dtc.push([r.t, String(r.v)]);
    }
    vel.sort((a, b) => a[0] - b[0]); acc.sort((a, b) => a[0] - b[0]); dtc.sort((a, b) => a[0] - b[0]);
    let km = 0, frenadas = 0, enFrenada = false;
    for (let i = 1; i < vel.length; i++) {
      const dt = (vel[i][0] - vel[i - 1][0]) / 1000;
      if (dt <= 0 || dt > 5) { enFrenada = false; continue; }
      km += ((vel[i][1] + vel[i - 1][1]) / 2) * dt / 3600;
      const dec = (vel[i - 1][1] - vel[i][1]) / 3.6 / dt;
      if (dec > FRENADA && dt >= 0.5) { if (!enFrenada) frenadas++; enFrenada = true; } else enFrenada = false;
    }
    const golpes = []; // un golpe por segundo como mucho
    for (const [t, m] of acc) { if (m > GOLPE && (!golpes.length || t - golpes[golpes.length - 1] > 1000)) golpes.push(t); }
    const velEn = (t) => { let b = null; for (const p of vel) { if (Math.abs(p[0] - t) <= 5000 && (!b || Math.abs(p[0] - t) < Math.abs(b[0] - t))) b = p; } return b ? b[1] : null; };
    // Códigos que aparecen durante el viaje (no los que ya estaban al conectar)
    const cruces = [];
    let prev = dtc.length ? new Set(dtc[0][1].split(',').filter(Boolean)) : new Set();
    for (let i = 1; i < dtc.length; i++) {
      const cur = new Set(dtc[i][1].split(',').filter(Boolean)), t = dtc[i][0], tPrev = dtc[i - 1][0];
      for (const c of cur) {
        if (prev.has(c)) continue;
        // la app relee los códigos cada tanto: el código apareció entre tPrev y t
        const g = golpes.filter((x) => x >= tPrev - 30000 && x <= t);
        const v = velEn(t);
        cruces.push({ t, codigo: c, golpe: g.length > 0, golpes: g.length, velocidad: v, siguio: v != null ? v > 5 : null, ventana_s: Math.round((t - tPrev) / 1000) });
      }
      prev = cur;
    }
    const t0 = vel.length ? vel[0][0] : null, t1 = vel.length ? vel[vel.length - 1][0] : null;
    return { km: +km.toFixed(2), min: t0 != null ? +((t1 - t0) / 60000).toFixed(1) : 0, golpes: golpes.length, frenadas, conAcc: acc.length > 0, cruces };
  }
  // Texto de un cruce: siempre hipótesis
  function textoCruce(c, textoCodigo) {
    const cod = c.codigo + (textoCodigo ? ' (' + textoCodigo + ')' : '');
    if (c.golpe) return 'Apareció el código ' + cod + '. En el rato anterior el teléfono registró ' + (c.golpes > 1 ? c.golpes + ' golpes fuertes' : 'un golpe fuerte') + (c.siguio ? ' y el auto siguió andando (' + Math.round(c.velocidad) + ' km/h)' : c.siguio === false ? ' y el auto estaba casi detenido' : '') + '. Puede estar relacionado (un pozo, por ejemplo) o ser casualidad: es una hipótesis, no está comprobada.';
    return 'Apareció el código ' + cod + (c.velocidad != null ? ' con el auto a ' + Math.round(c.velocidad) + ' km/h' : '') + '. El teléfono no registró golpes en ese rato.';
  }

  // ---- 3. Semáforo y textos fijos: reglas, sin IA. Es lo que se ve sin señal o sin IA configurada.
  // ctx: ver app.js armarContexto(). estado: rojo, amarillo, verde, gris.
  function semaforo(ctx) {
    const m = ctx.motor || {}, s = ctx.salud || {}, rojo = [], ama = [];
    if (m.testigo) rojo.push('Se prendió la luz de motor del tablero.');
    if ((m.guardados || []).length) rojo.push('El auto guardó ' + (m.guardados.length === 1 ? 'un aviso de falla' : m.guardados.length + ' avisos de falla') + ' (' + m.guardados.map((c) => c.codigo).join(', ') + ').');
    for (const a of ctx.alarmas || []) (a.grave ? rojo : ama).push(a.texto);
    if ((m.pendientes || []).length) ama.push('El auto avisó ' + (m.pendientes.length === 1 ? 'una falla' : m.pendientes.length + ' fallas') + ' sin confirmar (' + m.pendientes.map((c) => c.codigo).join(', ') + ').');
    for (const n of s.numeros || []) { if (n.estado === 'cambió' || n.estado === 'fuera de rango') ama.push('Salud del auto: ' + n.nombre.toLowerCase() + ' ' + n.estado + '.'); }
    for (const v of ctx.vencimientos || []) { if (v.estado === 'vencido') ama.push(v.nombre + ': ' + v.texto + '.'); }
    const sinDatos = !m.leido && !(s.viajes > 0) && !(ctx.registros > 0);
    const estado = rojo.length ? 'rojo' : ama.length ? 'amarillo' : sinDatos ? 'gris' : 'verde';
    return { estado, rojo, amarillo: ama };
  }
  const TITULO = { rojo: 'Hay algo para revisar pronto', amarillo: 'Hay avisos para mirar', verde: 'Sin avisos por ahora', gris: 'Todavía no conozco tu auto' };
  const minus = (n) => (/^[A-ZÁÉÍÓÚ]{2}/.test(n) ? n : n.charAt(0).toLowerCase() + n.slice(1)); // VTV queda en mayúsculas
  function fijo(ctx) {
    const sm = semaforo(ctx), m = ctx.motor || {}, s = ctx.salud || {}, p = [], hacer = [];
    if (sm.estado === 'gris') {
      p.push('Anotá lo que le hacés al auto y lo que gastás: la app te avisa cuando venza algo.');
    } else {
      if (sm.rojo.length) { p.push(sm.rojo.join(' ')); hacer.push('Llevalo a un mecánico y mostrale los avisos de falla (Bajo el capó).'); }
      if (sm.amarillo.length) p.push(sm.amarillo.join(' '));
      if (!sm.rojo.length && !sm.amarillo.length) p.push((m.leido ? 'Motor: sin avisos de falla. ' : 'Sin avisos. ') + 'Eso no quiere decir que el auto esté sano.');
      if ((s.numeros || []).some((n) => n.estado === 'cambió' || n.estado === 'fuera de rango')) hacer.push('Algo cambió en cómo anda: conviene hacerlo revisar.');
      if ((s.numeros || []).length && (s.numeros || []).every((n) => n.estado === 'aprendiendo' || n.estado === 'sin datos')) p.push('La app todavía está conociendo cómo anda tu auto.');
    }
    const prox = (ctx.vencimientos || []).filter((v) => v.estado === 'pronto');
    if (prox.length) p.push('Se acerca: ' + prox.map((v) => minus(v.nombre) + ' (' + v.texto + ')').join('; ') + '.');
    for (const v of (ctx.vencimientos || []).filter((x) => x.estado === 'vencido')) hacer.push(v.tipo === 'lavado' ? 'Toca lavar el auto.' : 'Ponete al día con: ' + minus(v.nombre) + '.');
    const hip = (ctx.eventos || []).filter((e) => e.hipotesis).slice(0, 2).map((e) => e.texto);
    return { titular: TITULO[sm.estado], parrafos: p, que_hacer: hacer.slice(0, 3), hipotesis: hip, origen: 'reglas' };
  }

  // Frase de Inicio: lo más importante y qué hacer ahora (cerrar la app, registrar algo o mirar el detalle). Reglas, sin IA.
  function enCorto(ctx) {
    const sm = semaforo(ctx), venc = (ctx.vencimientos || []).filter((v) => v.estado === 'vencido'), n = sm.rojo.length + sm.amarillo.length;
    const mas = n > 1 ? ' Hay ' + (n - 1) + (n === 2 ? ' aviso más' : ' avisos más') + ' en Ver más.' : '';
    if (sm.rojo.length) return { texto: sm.rojo[0], accion: 'Llevalo a un mecánico de confianza.' + mas };
    if (sm.amarillo.length > venc.length) return { texto: sm.amarillo[0], accion: 'Conviene hacerlo revisar.' + mas };
    const v0 = venc.find((v) => v.tipo !== 'lavado') || venc[0]; // el lavado nunca tapa algo más importante
    // pregunta: el aviso se contesta con un toque ("Ya lo hice" o "Todavía no"); anotar es consecuencia del aviso, no una tarea
    if (v0) return v0.tipo === 'lavado' ? { texto: 'Toca lavar el auto.', accion: '¿Ya lo lavaste?' + mas, pregunta: v0.tipo } : { texto: v0.nombre + ': ' + v0.texto + '.', accion: '¿Ya lo hiciste?' + mas, pregunta: v0.tipo };
    if (sm.estado === 'gris') return { texto: 'Anotá lo que le hacés y lo que gastás.', accion: 'Yo te aviso cuando venza algo.' };
    const prox = (ctx.vencimientos || []).filter((v) => v.estado === 'pronto')[0];
    if (prox) return { texto: 'No tenés nada vencido.', accion: 'Lo próximo: ' + minus(prox.nombre) + ', ' + prox.texto + '.' };
    return { texto: 'No tenés nada vencido ni avisos nuevos.', accion: 'Por ahora no hace falta que hagas nada.' };
  }
  // Texto de ejemplo para el modo demostración: tiene la forma de un resumen escrito por la IA, pero sale de reglas sobre los datos inventados.
  function ejemplo(ctx) {
    const c = enCorto(ctx), sm = semaforo(ctx), g = ctx.gastos || {}, vj = ctx.viajes_30_dias || {}, m = ctx.motor || {}, p = [], hacer = [];
    const venc = (ctx.vencimientos || []).filter((v) => v.estado === 'vencido').sort((a, b) => (a.tipo === 'lavado') - (b.tipo === 'lavado')), prox = (ctx.vencimientos || []).filter((v) => v.estado === 'pronto');
    const plata = (x) => '$ ' + String(Math.round(x || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    const y = (l) => (l.length > 1 ? l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1] : l[0] || ''), cuando = (v) => v.texto.replace(/^en /, '').replace(/ o en .*/, '');
    if (sm.rojo.length) { p.push(sm.rojo.join(' ')); hacer.push('Llevalo a un mecánico y mostrale los avisos de falla.'); }
    if (venc.length > 1) p.push('Vencido: ' + y(venc.map((v) => minus(v.nombre))) + '.');
    if (prox.length) p.push('Se acerca: ' + y(prox.slice(0, 3).map((v) => minus(v.nombre).replace(/^cambio de /, '') + ' (' + cuando(v) + ')')) + '.');
    if (!sm.rojo.length && !venc.length && !prox.length) p.push('Nada vencido ni por vencer.');
    if (m.leido && !sm.rojo.length) p.push('Motor: sin avisos de falla. No quiere decir que esté sano.');
    if (g.mes_actual || vj.cantidad) p.push([g.mes_actual ? 'Este mes anotaste gastos por ' + plata(g.mes_actual) + '.' : '', vj.cantidad ? 'Hiciste ' + vj.cantidad + ' viajes, ' + vj.km + ' km.' : ''].filter(Boolean).join(' '));
    for (const v of venc.slice(0, 2)) hacer.push(v.tipo === 'lavado' ? 'Lavá el auto y anotalo.' : 'Hacé ' + ({ service: 'el service', vtv: 'la VTV', aceite: 'el cambio de aceite' }[v.tipo] || minus(v.nombre)) + ' y anotalo.');
    if (!hacer.length) hacer.push(prox.length ? 'Andá pensando en ' + minus(prox[0].nombre) + '.' : 'Por ahora nada: podés cerrar la app.');
    return { titular: c.texto, parrafos: p, que_hacer: hacer.slice(0, 3), hipotesis: [], origen: 'ejemplo' };
  }

  // Cuadro del agente en Inicio: un solo comentario, el último, que saluda y cuenta una novedad útil; al otro día puede decir otra cosa.
  // Hoy sólo existen estos ejemplos inventados para el modo demostración: el agente real (un modelo que mira todo el historial en un
  // servidor y propone hipótesis de trabajo) todavía no está hecho. Siempre hipótesis, nunca diagnósticos ni plazos.
  const AGENTE_EJ = [
    '¡Hola! Estuve mirando los viajes: estos dos meses el auto gastó más nafta por kilómetro que antes. Sospecho de la presión de las cubiertas. Es una hipótesis: fijate cuando cargues nafta.',
    '¡Buenas! La batería tarda más que antes en recuperarse después de arrancar. Puede no ser nada, pero pedí que la midan cuando hagas el service.',
    '¡Hola! Miré todo y no encontré nada nuevo desde ayer. El service sigue pendiente: cuando lo hagas, anotalo.',
    '¡Hola de nuevo! El motor tarda un poco más en calentar que el mes pasado. Con frío es esperable: lo sigo mirando y te aviso si cambia.'];
  function agenteEjemplo(dia) { return { texto: AGENTE_EJ[Math.abs(Math.floor(dia || 0)) % AGENTE_EJ.length], pie: 'Ejemplo inventado: el agente todavía no está conectado.' }; }

  // ---- 4. Instrucciones para Claude
  const LIMITES = [
    'Salud del auto da avisos de cambio, no diagnósticos: un aviso dice que algo cambió, no qué se rompió.',
    'No hay anticipación medida: nunca digas cuándo ni en cuántos km o días va a fallar algo.',
    'Que no haya avisos no quiere decir que el auto esté sano. Nunca digas que el auto está sano, perfecto o sin problemas.',
    'Salud del auto no cubre catalizador, sondas, encendido, caja ni frenos.',
    'Los cruces entre códigos, golpes del acelerómetro y velocidad no están probados: presentalos siempre como hipótesis y decí que pueden ser casualidad.',
    'Los vencimientos de mantenimiento salen de lo que cargó el usuario y de intervalos típicos: son recordatorios, no certezas.'
  ];
  const SYS_RESUMEN = 'Sos el asistente de Foxio Car Diagnostics, una app argentina que lee datos OBD2 del auto y lleva su mantenimiento y sus gastos. ' +
    'Le escribís a una persona que no sabe de autos. Recibís un JSON con lo que la app sabe hoy. Tu trabajo es explicarlo en lenguaje llano, en español rioplatense (vos), corto y sin tecnicismos: ' +
    'si nombrás un código de falla, decí en palabras simples a qué se refiere.\n\n' +
    'Usá únicamente lo que está en el JSON. Si un dato falta, decí que la app no lo sabe; no lo completes con lo que suele pasar. No inventes causas, precios ni piezas.\n\n' +
    'Límites de lo que la app sabe (respetalos siempre, porque si no la app promete algo que no puede cumplir):\n- ' + LIMITES.join('\n- ') + '\n\n' +
    'Formato: titular de hasta 8 palabras; 1 a 3 párrafos de una oración corta cada uno, lo más importante primero, sin paréntesis ni punto y coma y sin repetir el titular (unas 40 palabras entre todos); cada acción de que_hacer en hasta 10 palabras; que_hacer con 0 a 3 acciones concretas y prudentes (ante códigos de falla o testigo encendido, sugerí un taller); ' +
    'hipotesis sólo si el JSON trae eventos marcados como hipótesis, y cada una tiene que decir que no está comprobada. Sin emojis ni markdown.';
  const ESQ_RESUMEN = {
    type: 'object', additionalProperties: false, required: ['titular', 'parrafos', 'que_hacer', 'hipotesis'],
    properties: { titular: { type: 'string' }, parrafos: { type: 'array', items: { type: 'string' } }, que_hacer: { type: 'array', items: { type: 'string' } }, hipotesis: { type: 'array', items: { type: 'string' } } }
  };
  const nul = (t) => ({ anyOf: [{ type: t }, { type: 'null' }] });
  const ESQ_REGISTRO = (tipos) => ({
    type: 'object', additionalProperties: false, required: ['entradas', 'legible', 'comentario'],
    properties: {
      entradas: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['tipo', 'fecha', 'km', 'costo', 'litros', 'lugar', 'nota', 'proxKm', 'proxFecha'],
        properties: { tipo: { type: 'string', enum: tipos }, fecha: nul('string'), km: nul('number'), costo: nul('number'), litros: nul('number'), lugar: nul('string'), nota: nul('string'), proxKm: nul('number'), proxFecha: nul('string') } } },
      legible: { type: 'boolean' }, comentario: { type: 'string' }
    }
  });
  const sysRegistro = (hoy, tipos) => 'Convertís lo que dice o fotografía el dueño de un auto en entradas para el registro de mantenimiento y gastos de la app Foxio (Argentina). Hoy es ' + hoy + '.\n' +
    'Tipos posibles: ' + tipos.map((t) => t.k + ' (' + t.n + ')').join(', ') + '.\n' +
    'Reglas: una entrada por cada cosa hecha o pagada. Fechas en formato AAAA-MM-DD ("hoy", "ayer", "el martes" se resuelven contra la fecha de hoy; si no hay fecha, null). ' +
    'km es el kilometraje del auto en ese momento; costo en pesos, sin signos; litros sólo para combustible. proxKm y proxFecha sólo si el texto o el ticket lo dicen de forma explícita (por ejemplo "próximo cambio a los 85.000 km"). ' +
    'Copiá únicamente lo que se ve o se dice: si un dato no está, va null; no lo estimes. En una foto de un tablero, devolvé una sola entrada de tipo odometro con el km total (no el parcial ni la autonomía). ' +
    'Si la foto no se lee o no tiene que ver con un auto, devolvé entradas vacío y legible false. En comentario, una frase corta en español rioplatense con lo que no pudiste leer o lo que conviene revisar.';

  const base = (system, content, schema, effort) => ({
    model: MODELO, max_tokens: 16000, fallbacks: 'default', system,
    output_config: { effort, format: { type: 'json_schema', schema } },
    messages: [{ role: 'user', content }]
  });
  const tiposLista = (TIPOS) => Object.keys(TIPOS).map((k) => ({ k, n: TIPOS[k].n }));
  function pedidoResumen(ctx) { return base(SYS_RESUMEN, JSON.stringify(limpiar(ctx)), ESQ_RESUMEN, 'medium'); }
  // form: el usuario está llenando un formulario ya abierto (true, o el nombre del tipo si ya lo eligió). Se pide una sola entrada y null en lo que falte.
  const enForm = (form) => !form ? '' : ' El usuario está llenando un formulario' + (typeof form === 'string' ? ' de «' + form + '»: usá ese tipo' : '') + '. Devolvé una sola entrada y dejá en null todo lo que no esté dicho o no se vea; no completes nada por tu cuenta.';
  function pedidoTexto(texto, hoy, TIPOS, form) { const t = tiposLista(TIPOS); return base(sysRegistro(hoy, t), 'El dueño del auto dijo: ' + JSON.stringify(String(texto).slice(0, 2000)) + enForm(form), ESQ_REGISTRO(t.map((x) => x.k)), 'low'); }
  function pedidoFoto(b64, mime, hoy, TIPOS, pista, form) {
    const t = tiposLista(TIPOS);
    return base(sysRegistro(hoy, t), [{ type: 'image', source: { type: 'base64', media_type: mime, data: b64 } }, { type: 'text', text: (pista === 'tablero' ? 'Foto del tablero del auto: leé el odómetro.' : pista === 'auto' ? 'Foto sacada por el usuario para registrar algo del auto. Si es el tablero, leé el odómetro (tipo odometro). Si es un ticket, factura o comprobante, pasalo al registro.' : 'Foto de un ticket, factura o comprobante del auto: pasalo al registro.') + enForm(form) }], ESQ_REGISTRO(t.map((x) => x.k)), 'low');
  }

  // ---- 5. Llamada. cfg: { modo: 'servidor' | 'clave' | 'no', url, codigo, clave }
  const lista = (cfg) => !!cfg && ((cfg.modo === 'servidor' && !!cfg.url && !!cfg.codigo) || (cfg.modo === 'clave' && !!cfg.clave));
  async function llamar(cfg, body, fetchFn) {
    if (!lista(cfg)) throw new Error('La IA no está configurada.');
    const f = fetchFn || fetch;
    const viaServidor = cfg.modo === 'servidor';
    const headers = viaServidor
      ? { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.codigo }
      : { 'Content-Type': 'application/json', 'x-api-key': cfg.clave, 'anthropic-version': VERSION, 'anthropic-beta': BETA, 'anthropic-dangerous-direct-browser-access': 'true' };
    let r;
    try { r = await f(viaServidor ? cfg.url.replace(/\/+$/, '') + '/ia' : API, { method: 'POST', headers, body: JSON.stringify(body) }); }
    catch (e) { throw new Error('Sin conexión con la IA.'); }
    let j = null; try { j = await r.json(); } catch (e) {}
    if (!r.ok) {
      const det = j && j.error && (j.error.message || j.error) ? ' (' + String(j.error.message || j.error).slice(0, 120) + ')' : '';
      throw new Error((r.status === 401 || r.status === 403 ? (viaServidor ? 'El servidor no aceptó el código de acceso' : 'La clave de la IA no es válida') : r.status === 429 ? 'Demasiados pedidos a la IA: probá en un rato' : r.status === 529 || r.status >= 500 ? 'La IA está ocupada: probá en un rato' : 'La IA respondió ' + r.status) + det);
    }
    return leer(j);
  }
  // Saca el JSON de la respuesta. Primero mira por qué terminó.
  function leer(j) {
    if (!j || !Array.isArray(j.content)) throw new Error('Respuesta de la IA sin contenido.');
    if (j.stop_reason === 'refusal') throw new Error('La IA no quiso responder este pedido.');
    if (j.stop_reason === 'max_tokens') throw new Error('La respuesta de la IA quedó cortada.');
    const txt = j.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    try { return JSON.parse(txt); } catch (e) { throw new Error('La IA no devolvió datos válidos.'); }
  }

  // ---- 6. Revisión de lo que escribió la IA antes de mostrarlo. Si algo no pasa, se muestra el texto por reglas.
  const VETOS = [
    [/\b(va|van|vas) a (fallar|romper\w*|fundir\w*|dejar de (andar|funcionar))/i, 'predice una falla'],
    [/\b(fall\w+|romp\w+|durar\w*|aguant\w+|quedan?)\b[^.]{0,50}\b(en|dentro de|unos|unas|otros|otras)\s+\d[\d.]*\s*(km|kil[oó]metros|d[ií]as|semanas|meses)\b[^.]{0,30}\b(de vida|antes de (fallar|romper))/i, 'da un plazo de falla'],
    [/\b(est[aá]|anda|funciona|se encuentra)\s+(sano|perfecto|impecable|en perfecto estado|en excelente estado|sin (ning[uú]n )?problemas?)\b/i, 'dice que el auto está sano'],
    [/\bno tiene (ning[uú]n|ninguna)? ?(fallas?|problemas?)\b/i, 'dice que no hay fallas'],
    [/\b(el problema|la falla|la causa) es\b/i, 'afirma una causa'],
    [/\bcon (toda )?seguridad\b|\bsin dudas?\b/i, 'afirma con certeza']
  ];
  function revisar(res) {
    const motivos = [];
    if (!res || typeof res.titular !== 'string' || !Array.isArray(res.parrafos) || !res.parrafos.length) return { ok: false, motivos: ['formato'] };
    const todo = [res.titular].concat(res.parrafos, res.que_hacer || [], res.hipotesis || []).join(' \n ');
    for (const [re, m] of VETOS) { if (re.test(todo)) motivos.push(m); }
    for (const h of res.hipotesis || []) { if (!/hip[oó]tesis|no est[aá] comprobad|puede ser casualidad|podr[ií]a/i.test(h)) motivos.push('hipótesis presentada como hecho'); }
    if (todo.length > 2500) motivos.push('demasiado largo');
    return { ok: !motivos.length, motivos };
  }

  return { MODELO, PROMPT_V, LIMITES, limpiar, viaje, textoCruce, semaforo, fijo, enCorto, ejemplo, agenteEjemplo, AGENTE_EJ, pedidoResumen, pedidoTexto, pedidoFoto, lista, llamar, leer, revisar, GOLPE, FRENADA };
})();
if (typeof module !== 'undefined') module.exports = IA;
