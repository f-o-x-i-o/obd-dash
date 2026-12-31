// La app funciona como una aplicación tradicional: sin IA, sin micrófono y sin lectura de fotos en la interfaz (decisión del 18/12).
// El código de IA, dictado y servidor queda en el repo para más adelante; vuelve a la interfaz sólo si en el navegador se guarda conIA = 1 (lo usan las pruebas).
const CON_IA = (() => { try { return localStorage.getItem('conIA') === '1'; } catch (e) { return false; } })(), iaOn = () => CON_IA && IA.lista(AI.cfg);
// ---------- Inicio, Registro y Ajustes (se inserta dentro de app.js; lógica en reg.js e ia.js) ----------
const ICON = {
  ok: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', warn: '<path d="M12 4 2.5 20h19L12 4z"/><path d="M12 10v4.5M12 17.3v.2"/>', q: '<path d="M9 9.5a3 3 0 1 1 4.2 2.7c-.8.4-1.2 1-1.2 1.8M12 17.3v.2"/>',
  motor: '<path d="M7 9h7l2 2h2v2h2v4h-2v1h-4l-2 2H8l-2-2H4v-5h2z"/><path d="M9 9V6h4v3M8 6h6"/>',
  salud: '<path d="M3 12h4l2-5 4 10 2-5h6"/>', bat: '<rect x="3" y="8" width="18" height="11" rx="2"/><path d="M7 8V5.5h3V8M14 8V5.5h3V8M6.5 13.5h3M15 13.5h3M16.5 12v3"/>',
  llave: '<path d="M14.5 6.5a4 4 0 0 0-5.3 5.3L4 17v3h3l5.2-5.2a4 4 0 0 0 5.3-5.3L15 12l-3-3 2.5-2.5z"/>', plata: '<circle cx="12" cy="12" r="8.5"/><path d="M14.5 9.3c-.5-.8-1.4-1.2-2.5-1.2-1.5 0-2.6.8-2.6 2 0 2.8 5.3 1.2 5.3 4 0 1.200-1.2 2-2.700 2-1.200 0-2.200-.5-2.700-1.400M12 6.300v1.800M12 16.100v1.800"/>',
  robot: '<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4M9.500 13v1.500M14.500 13v1.500M9.500 16.500h5M2.500 13v3M21.500 13v3"/><circle cx="12" cy="3.500" r="1"/>',
  ruta: '<path d="M8 20 10 4M16 20 14 4M12 6v2M12 11v2M12 16v2"/>', mic: '<rect x="9" y="3.500" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/>',
  cam: '<path d="M4 8h3.500l1.500-2h6l1.500 2H20v11H4z"/><circle cx="12" cy="13.200" r="3.300"/>', mas: '<path d="M12 5v14M5 12h14"/>', nafta: '<path d="M5 20V5.500A1.500 1.500 0 0 1 6.500 4h6A1.500 1.500 0 0 1 14 5.500V20M3.500 20h12M7.500 7.500h4v3.500h-4z"/><path d="M14 12h1.500a1.500 1.500 0 0 1 1.500 1.500V17a1.500 1.500 0 0 0 3 0V9.500L17.500 7"/>', gota: '<path d="M12 3.500s6 6.300 6 10.500a6 6 0 0 1-12 0c0-4.200 6-10.500 6-10.500z"/>', escudo: '<path d="M12 3.500 5 6v5.500c0 4.300 2.900 7.600 7 9 4.100-1.400 7-4.700 7-9V6z"/><path d="m9 12 2.200 2.200L15.200 10"/>', lavado: '<path d="M4 15.500 5.500 11h13l1.500 4.500V19H4zM7 19v1.500M17 19v1.500M7.500 15.500h.2M16.300 15.500h.2"/><path d="M8 4v2.500M12 3v3.500M16 4v2.500"/>', papel: '<rect x="5" y="4.500" width="14" height="16" rx="2"/><path d="M9 3.500h6v3H9zM8.800 13l2.200 2.200 4.200-4.400"/>', rueda: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.2"/><path d="M12 3.5v5.300M12 15.200v5.300M3.500 12h5.300M15.200 12h5.300"/>', tablero: '<path d="M4 16a8 8 0 1 1 16 0"/><path d="M12 16l4-5M4 16h16"/>'
};
const ic = (k) => '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + ICON[k] + '</svg>';
const pesos = (n) => '$ ' + REG.miles(n || 0);
const hoyIso = () => REG.iso(Date.now());
const hace = (t) => { if (!t) return ''; const d = Math.floor((Date.now() - t) / 86400000), h = Math.floor((Date.now() - t) / 3600000); return h < 1 ? 'recién' : h < 24 && new Date(t).getDate() === new Date().getDate() ? 'hoy' : d <= 1 ? 'ayer' : 'hace ' + d + ' días'; };
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
const fechaAr = (s) => (s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '');

// Auto que se está mirando: el conectado, o el último elegido
const DEMO = { get on() { return LS.get('demoOn', false); } };
const curCar = () => (DEMO.on ? 'demo' : S.connected && S.demo ? 'simulador' : hlVin() || null);
const carLS = (p, d) => { const c = curCar(); return c ? LS.get(p + ':' + c, d) : d; };
const carSet = (p, v) => { const c = curCar(); if (c) LS.set(p + ':' + c, v); };
const recsOf = () => carLS('reg', []);
const regCfg = () => carLS('regcfg', {});
// Temas que sigue la persona para este auto. null: todavía no eligió, y entonces sigue lo que ya anotó.
const temasSel = () => carLS('temas', null);
const temasEf = () => temasSel() || REG.temasDe(recsOf());
const plazosOf = () => carLS('plazos', {});
const vencOf = (recs, hoy, km) => REG.vencimientos(recs, regCfg(), hoy, km, { temas: temasEf(), plazos: plazosOf() });
const verGastos = (g) => temasEf().includes('gastos') || g.total > 0;
const repintar = () => { UI.regSig = ''; UI.sig = ''; homeTick(); };

// ---- Aviso breve abajo, con Deshacer: confirma cada cosa que se guarda o se borra
const TOAST = { timer: 0, gone: null };
function toastOff(run) { clearTimeout(TOAST.timer); const g = TOAST.gone; TOAST.gone = null; try { $('#toast').hidePopover(); } catch (e) {} if (run && g) g(); }
function toast(msg, undo, gone) {
  toastOff(true);
  $('#toastPet').innerHTML = undo ? petB('verde') : ''; $('#toastTxt').textContent = msg; $('#toastUndo').hidden = !undo; TOAST.gone = gone || null;
  $('#toastUndo').onclick = () => { toastOff(false); undo(); UI.regSig = ''; UI.sig = ''; homeTick(); };
  try { $('#toast').showPopover(); } catch (e) {} TOAST.timer = setTimeout(() => toastOff(true), undo ? 8000 : 5000);
}
// Letra más grande: agranda todo lo que no es Bajo el capó
function paintBig() { document.body.classList.toggle('big', !!LS.get('letraGrande', false)); }
paintBig();

// ---- Pestañas
const UI = { view: 'home', sig: '', regSig: '' };
function setView(v) {
  UI.view = v; document.body.dataset.view = v;
  $('#vHome').hidden = v !== 'home'; $('#vReg').hidden = v !== 'reg'; $('#vCapo').hidden = v !== 'capo';
  $$('.tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === v)));
  if (v === 'home') paintHome(true); if (v === 'reg') paintReg(true);
  window.scrollTo(0, 0);
}
$$('.tabs button').forEach((b) => (b.onclick = () => setView(b.dataset.view)));

// ---- Lo que la app recuerda de cada auto entre conexiones
let lastCodesT = 0, lastBatT = 0;
function homeTick() {
  if (S.connected && !S.demo && S.car && S.car !== 'sin-vin') {
    const m = S.data.get(0x01), raw = m && m.last ? OBD.hexToBytes(m.last.raw) : null;
    if (S.codes.t && S.codes.t !== lastCodesT) {
      lastCodesT = S.codes.t;
      logRow(S.codes.t, 'DTC', S.codes.guardados.concat(S.codes.pendientes).join(','), '');
      const tx = (c) => ({ codigo: c, texto: OBD.dtcText(c) });
      LS.set('motor:' + S.car, { t: S.codes.t, testigo: raw ? !!(raw[0] & 0x80) : null, guardados: S.codes.guardados.map(tx), pendientes: S.codes.pendientes.map(tx) });
    }
    const b = S.data.get(0x42), now = Date.now();
    if (b && b.last && Number.isFinite(b.last.v) && now - lastBatT > 60000) { lastBatT = now; const rpm = S.data.get(0x0C); LS.set('bat:' + S.car, { t: now, v: +b.last.v.toFixed(2), enMarcha: !!(rpm && rpm.last && rpm.last.v > 300) }); }
    const o = S.data.get(0xA6);
    if (o && o.last && o.last.v > 0) LS.set('odo:' + S.car, { t: o.last.t, km: Math.round(o.last.v) });
  }
  if (UI.view === 'home') paintHome(false); else if (UI.view === 'reg') paintReg(false);
}
setInterval(homeTick, 2000);

// Al cerrar cada conexión: distancia, golpes y cruces del viaje. El simulador no cuenta.
async function tripDone(se) {
  if (se.simulador) return;
  const key = se.car || se.vin; if (!key || key === 'sin-vin') return;
  const v = IA.viaje(await sessionRows(se.id));
  if (!(v.km >= 0.2 || v.min >= 2)) return;
  const l = LS.get('viajes:' + key, []); if (l.some((x) => x.t === se.id)) return; l.push({ t: se.id, km: v.km, min: v.min, golpes: v.conAcc ? v.golpes : null, frenadas: v.frenadas }); l.sort((a, b) => a.t - b.t); LS.set('viajes:' + key, l.slice(-300));
  if (v.cruces.length) { const e = LS.get('eventos:' + key, []); for (const c of v.cruces) e.push({ t: c.t, codigo: c.codigo, hipotesis: c.golpe, texto: IA.textoCruce(c, OBD.dtcText(c.codigo)) }); LS.set('eventos:' + key, e.slice(-20)); }
  UI.sig = ''; if (AI.cfg.auto) genResumen(false);
}

// ---- Kilometraje y contexto del auto (es lo que ve Inicio y, sin identificadores, lo que recibe la IA)
function kmNow() {
  const st = curCar() ? hlLoad(curCar()) : null, info = (st && st.info) || {}, l = REG.lecturas(recsOf());
  if (info.km) l.push({ t: info.kmT || 1, km: info.km });
  const o = carLS('odo', null); if (o) l.push(o);
  return REG.kmActual(l, o && o.t >= Math.max(0, ...l.map((x) => x.t)) ? [] : carLS('viajes', []));
}
function armarContexto() {
  const car = curCar(), hoy = hoyIso(), st = car ? hlLoad(car) : SALUD.newState(), ev = SALUD.evaluate(st), info = st.info || {};
  const live = (S.connected && !S.demo && S.car === car) || (car === 'demo' && S.connected);
  const mo = carLS('motor', {}), k = kmNow(), recs = recsOf(), g = REG.gastos(recs, hoy, 12), bat = carLS('bat', null);
  const vj = carLS('viajes', []).filter((x) => Date.now() - x.t < 30 * 86400000);
  return {
    hoy, auto: { nombre: car ? (car === 'simulador' ? 'Simulador' : carName(car)) : null, modelo: info.modelo || null, anio: info.anio || null, gnc: !!info.gnc, km: k ? k.km : null, km_estimado: k ? k.estimado : null },
    conectado_ahora: live,
    motor: { leido: mo.t ? REG.iso(mo.t) : null, testigo: mo.testigo == null ? null : mo.testigo, guardados: mo.guardados || [], pendientes: mo.pendientes || [] },
    salud: { viajes: st.trips.length, numeros: SALUD.KEYS.map((key) => ({ nombre: ev[key].name, estado: ev[key].estado, detalle: ev[key].detalle || '' })) },
    bateria: bat ? { volt: bat.v, con_motor_en_marcha: bat.enMarcha, cuando: REG.iso(bat.t) } : null,
    alarmas: live ? S.alerts.filter((a) => /^(hi|lo):/.test(a.k)).map((a) => ({ texto: a.t + ' (' + a.d.join('; ') + ').', grave: a.sev === 'err' })) : [],
    vencimientos: vencOf(recs, hoy, k ? k.km : null).map((v) => ({ tipo: v.tipo, nombre: v.nombre, estado: v.estado, texto: v.texto })),
    registros: recs.length + Object.values(plazosOf()).filter((p) => p && p.proxFecha).length,
    gastos: { mes_actual: g.mesActual, ultimos_12_meses: g.total, rubros: g.rubros.slice(0, 5).map((r) => ({ rubro: r.nombre, total: r.total })) },
    viajes_30_dias: { cantidad: vj.length, km: Math.round(vj.reduce((s, x) => s + x.km, 0)), frenadas_bruscas: vj.reduce((s, x) => s + (x.frenadas || 0), 0) },
    eventos: carLS('eventos', []).filter((e) => Date.now() - e.t < 30 * 86400000).map((e) => ({ cuando: REG.iso(e.t), texto: e.texto, hipotesis: !!e.hipotesis }))
  };
}
// Firma de lo que importa: si cambia, el texto de IA guardado ya no vale
const firma = (c) => JSON.stringify([IA.semaforo(c), c.salud.numeros.map((n) => n.estado), c.vencimientos.map((v) => v.tipo + v.estado), c.eventos.length, c.motor.leido]);

// ---- IA: configuración y resumen
const AI = { cfg: Object.assign({ modo: 'no', url: '', codigo: '', clave: '', auto: true }, LS.get('ia', {})), busy: false, err: '', last: 0 };
async function genResumen(manual) {
  const car = curCar(); if (!car || AI.busy) return;
  if (!iaOn()) { if (manual) openCfg(); return; }
  if (!navigator.onLine) { AI.err = 'Sin señal: muestro el texto fijo.'; UI.sig = ''; paintHome(true); return; }
  if (!manual && Date.now() - AI.last < 600000) return;
  const ctx = armarContexto(), f = firma(ctx);
  AI.busy = true; AI.err = ''; AI.last = Date.now(); UI.sig = ''; paintHome(true);
  try {
    const res = await IA.llamar(AI.cfg, IA.pedidoResumen(ctx)), rv = IA.revisar(res);
    if (!rv.ok) { opinar({ que: 'veto', motivos: rv.motivos, texto: [res && res.titular].concat((res && res.parrafos) || []).join(' ').slice(0, 600) }); AI.err = 'La IA escribió algo que la app no puede asegurar (' + rv.motivos.join(', ') + '). Muestro el texto fijo.'; }
    else LS.set('resumen:' + car, { t: Date.now(), firma: f, res, v: IA.PROMPT_V });
  } catch (e) { AI.err = e.message; }
  AI.busy = false; UI.sig = ''; paintHome(true);
}

// ---- Opiniones (pulgar arriba o abajo): quedan en el teléfono y sólo salen si el usuario acepta compartir
function opinar(o) { const l = LS.get('opiniones', []); l.push(Object.assign({ t: Date.now(), v: IA.PROMPT_V, app: APP_VERSION }, o)); LS.set('opiniones', l.slice(-300)); }

// ---- Inicio
const bars = (vals, hi) => { const m = Math.max(1, ...vals), w = 100 / vals.length; return '<svg class="bars" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">' + vals.map((v, i) => '<rect x="' + (i * w + 1).toFixed(1) + '" y="' + (30 - Math.max(1, (v / m) * 28)).toFixed(1) + '" width="' + (w - 2).toFixed(1) + '" height="' + Math.max(1, (v / m) * 28).toFixed(1) + '" fill="' + (i === hi ? 'var(--acc)' : 'var(--line)') + '"/>').join('') + '</svg>'; };
function paintHome(force) {
  const car = curCar(), ctx = armarContexto(), sm = IA.semaforo(ctx), f = firma(ctx);
  const cache = car ? LS.get('resumen:' + car, null) : null, useIA = CON_IA && !!(cache && cache.firma === f && IA.revisar(cache.res).ok);
  const sig = f + '|' + (car || '') + '|' + (useIA ? cache.t : 'f') + '|' + AI.busy + AI.err + '|' + JSON.stringify([ctx.gastos, ctx.viajes_30_dias, ctx.bateria, ctx.vencimientos, ctx.auto, iaOn(), S.connected, temasSel()]);
  if (!force && sig === UI.sig) return; UI.sig = sig;
  // En modo demostración sin IA se muestra un texto de ejemplo con el aspecto del de la IA, armado con los datos inventados
  const ej = !useIA && car === 'demo', txt = useIA ? cache.res : ej ? IA.ejemplo(ctx) : IA.fijo(ctx), corto = IA.enCorto(ctx);
  $('#hmSem').dataset.e = sm.estado;
  $('#hmLuz').innerHTML = mascota(sm.estado); $('#hmNom').textContent = car === 'demo' ? 'Tu auto (de ejemplo)' : car ? ctx.auto.nombre : '';
  $('#hmTit').textContent = { rojo: 'Hay algo para revisar pronto', amarillo: 'Hay avisos para mirar', verde: 'Sin avisos por ahora', gris: 'Todavía no conozco tu auto' }[sm.estado];
  // Una sola frase: lo más importante. El resto está en "Ver más".
  const av = sm.rojo.concat(sm.amarillo);
  const h = new Date().getHours(), saludo = h >= 5 && h < 12 ? '¡Buen día! ' : h >= 12 && h < 20 ? '¡Buenas tardes! ' : '¡Buenas noches! ';
  const elegir = !!car && sm.estado === 'gris' && !temasSel() && !recsOf().length; // auto nuevo: lo primero es elegir qué seguir
  $('#hmLead').textContent = saludo + (!car ? 'Para empezar, decime cómo le decís a tu auto.' : elegir ? 'Decime qué querés seguir de tu auto. Yo te aviso cuando haga falta.' : useIA && cache.res.titular ? cache.res.titular.replace(/\.?$/, '.') + (cache.res.que_hacer && cache.res.que_hacer[0] ? ' ' + cache.res.que_hacer[0] : '') : corto.texto + ' ' + corto.accion);
  const big = !!LS.get('letraGrande', false);
  $('#hmFoot').innerHTML = (car === 'demo' ? '<span>Auto de ejemplo, datos inventados</span>' : car ? '<button data-q="auto">' + esc(ctx.auto.nombre) + (ctx.conectado_ahora ? ', conectado' : '') + '</button>' : '') + '<button data-q="letra" aria-pressed="' + big + '">' + (big ? 'Letra normal' : 'Letra más grande') + '</button>' +
    '<label class="sw"><input type="checkbox" role="switch" id="hmDemo"' + (DEMO.on ? ' checked' : '') + '><i></i>Modo demostración</label>';
  // Cuadro del agente: lo único de IA que queda a la vista. Sin servidor todavía, sólo se muestra el ejemplo del modo demostración.
  const ag = car === 'demo' ? IA.agenteEjemplo(Date.now() / 864e5) : null;
  $('#hmAg').hidden = !ag;
  if (ag) $('#hmAgB').innerHTML = '<p>' + ic('robot') + esc(ag.texto.replace(/^¡[^!]*! /, '')) + '</p><p class="pie">' + esc(ag.pie) + '</p>';
  const voto = cache && useIA ? cache.voto : 0;
  $('#hmTxt').innerHTML = ((useIA || ej) && txt.titular && $('#hmLead').textContent.indexOf(txt.titular.replace(/\.$/, '')) < 0 ? '<h3>' + esc(txt.titular) + '</h3>' : '') + (txt.que_hacer && txt.que_hacer.length ? '<ul class="hacer">' + txt.que_hacer.map((p) => '<li>' + esc(p) + '</li>').join('') + '</ul>' : '') +
    txt.parrafos.map((p) => '<p>' + esc(p).replace(/^([^:.]{3,14}):/, '<b>$1</b>') + '</p>').join('') +
    (txt.hipotesis || []).map((p) => '<p class="hip"><b>Hipótesis, no comprobada.</b> ' + esc(p) + '</p>').join('') +
    '<div class="src"><span>' + (AI.busy ? 'La IA está escribiendo…' : useIA ? 'Escrito por IA, ' + hace(cache.t) + '. Puede tener errores.' : ej && CON_IA ? 'Texto de ejemplo del modo demostración: así se ve lo que escribe la IA.' : '') + '</span>' +
    (AI.busy || !iaOn() ? '' : '<button data-hm="ia">' + (useIA ? 'Volver a escribir' : 'Explicámelo mejor') + '</button>') +
    (useIA ? '<button data-hm="up" aria-pressed="' + (voto === 1) + '" aria-label="Me sirvió">Me sirvió</button><button data-hm="down" aria-pressed="' + (voto === -1) + '" aria-label="No me sirvió">No me sirvió</button>' : '') + '</div>' +
    (AI.err ? '<p class="note">' + esc(AI.err) + '</p>' : '');
  // Tarjetas
  const m = ctx.motor, nCod = m.guardados.length + m.pendientes.length, s = ctx.salud.numeros, mal = s.filter((n) => n.estado === 'cambió' || n.estado === 'fuera de rango'), apr = s.every((n) => n.estado === 'aprendiendo' || n.estado === 'sin datos');
  const v0 = ctx.vencimientos.find((v) => v.estado !== 'sin registro' && v.tipo !== 'lavado') || ctx.vencimientos.find((v) => v.estado !== 'sin registro') || ctx.vencimientos[0], g = REG.gastos(recsOf(), ctx.hoy, 6), bat = ctx.bateria;
  const dias = Array(30).fill(0); for (const x of carLS('viajes', [])) { const d = 29 - Math.floor((Date.now() - x.t) / 86400000); if (d >= 0 && d < 30) dias[d] += x.km; }
  // Sólo se pueden tocar las tarjetas que llevan a algo que el usuario común entiende (Registro). Las demás informan.
  const card = (k, s2, icon, hd, b, small, extra) => { const tag = k === 'venc' || k === 'gastos' ? 'button' : 'div'; return '<' + tag + ' class="card" data-card="' + k + '" data-s="' + s2 + '"><span class="hd">' + ic(icon) + esc(hd) + '</span><b>' + esc(b) + '</b><small>' + esc(small) + '</small>' + (extra || '') + '</' + tag + '>'; };
  $('#hmCards').innerHTML =
    card('motor', !m.leido ? '' : m.testigo || m.guardados.length ? 'err' : m.pendientes.length ? 'warn' : 'ok', 'motor', 'Motor', !m.leido ? 'Sin mirar' : nCod ? nCod + (nCod === 1 ? ' aviso de falla' : ' avisos de falla') : 'Sin avisos de falla', !m.leido ? 'Se mira con el lector que se enchufa al auto.' : (m.testigo ? 'Luz de motor prendida. ' : '') + 'Mirado ' + hace(carLS('motor', {}).t) + '.') +
    card('salud', mal.length ? 'warn' : apr ? '' : 'ok', 'salud', 'Salud del auto', mal.length ? mal.length + (mal.length === 1 ? ' aviso' : ' avisos') : apr ? 'Aprendiendo' : 'Sin cambios', mal.length ? mal.map((n) => n.nombre).join(', ') + '.' : apr ? 'La app todavía está conociendo tu auto.' : ctx.salud.viajes + ' viajes mirados. Avisa cambios, no predice fallas.') +
    card('bat', bat && bat.volt < 11.8 ? 'warn' : bat ? 'ok' : '', 'bat', 'Batería', bat ? String(bat.volt).replace('.', ',') + ' V' : 'Sin dato', bat ? (bat.con_motor_en_marcha ? 'Con el motor en marcha, ' : 'Con el motor parado, ') + hace(carLS('bat', {}).t) + '.' : 'Se mira con el lector que se enchufa al auto.') +
    card('venc', !v0 ? '' : v0.estado === 'vencido' ? 'err' : v0.estado === 'pronto' ? 'warn' : v0.estado === 'ok' ? 'ok' : '', 'llave', 'Lo próximo que vence', v0 ? v0.nombre : 'Nada anotado', v0 ? cap(v0.texto) + (v0.texto.endsWith('.') ? '' : '.') : 'Elegí qué querés seguir y la app te avisa.') +
    (verGastos(g) ? card('gastos', '', 'plata', 'Gastos que anotaste este mes', pesos(g.mesActual), 'Últimos 6 meses: ' + pesos(g.total) + '. Sólo cuenta lo que anotaste.', bars(g.porMes.map((x) => x.total), 5)) : '') +
    card('viajes', '', 'ruta', 'Viajes del último mes', ctx.viajes_30_dias.cantidad + (ctx.viajes_30_dias.cantidad === 1 ? ' viaje' : ' viajes'), ctx.viajes_30_dias.km + ' km medidos por la app.', bars(dias, -1));
  // El aviso se contesta acá mismo, con un toque. Registrar algo queda a mano, más chico.
  const pq = car && !sm.rojo.length ? corto.pregunta : null;
  $('#hmQuick').innerHTML = !car ? '<button class="pri" data-q="auto">Empezar</button>' : elegir ? '<button class="pri" data-q="temas">Elegir qué seguir</button>'
    : pq ? '<button class="pri" data-ya="' + pq + '">' + ic('ok') + 'Ya lo hice</button><button data-no="' + pq + '">Todavía no</button><button class="sec" data-q="voz">Registrar otra cosa</button>'
    : '<button class="pri" data-q="voz">' + ic('mas') + 'Registrar algo</button>';
}
const quickHtml = () => '<button class="pri" data-q="voz">' + ic('mas') + 'Registrar algo</button>';
$('#hmTxt').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-hm]'); if (!b) return;
  if (b.dataset.hm === 'ia') { genResumen(true); return; }
  const car = curCar(), c = LS.get('resumen:' + car, null); if (!c) return;
  c.voto = b.dataset.hm === 'up' ? 1 : -1; LS.set('resumen:' + car, c);
  opinar({ que: 'resumen', voto: c.voto, titular: c.res.titular, estado: IA.semaforo(armarContexto()).estado });
  UI.sig = ''; paintHome(true);
});
$('#hmCards').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-card]'); if (!b) return;
  const k = b.dataset.card;
  if (k === 'venc' || k === 'gastos') setView('reg');
});
function quick(ev) {
  const r = ev.target.closest('[data-ya],[data-no]');
  if (r) return r.dataset.ya ? yaLoHice(r.dataset.ya) : todaviaNo(r.dataset.no);
  const b = ev.target.closest('[data-q]'); if (!b) return;
  const q = b.dataset.q;
  if (q === 'auto') return openCars(false);
  if (q === 'cfg') return openCfg();
  if (q === 'temas') return openTemas();
  if (q === 'letra') { LS.set('letraGrande', !LS.get('letraGrande', false)); paintBig(); UI.sig = ''; paintHome(true); return; }
  if (!curCar()) return openCars(false);
  if (q === 'voz') openVoz(); else if (q === 'mano') openRec(null); else pedirFoto(q);
}
// Al abrir "Ver más" el detalle sube al borde de arriba: se lee sin tener que deslizar
$('#hmMore').addEventListener('toggle', () => { if ($('#hmMore').open) $('#hmMore').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); });
$('#hmLuz').addEventListener('click', () => { $('#hmMore').open = !$('#hmMore').open; $('#hmLuz').classList.remove('salto'); void $('#hmLuz').offsetWidth; $('#hmLuz').classList.add('salto'); }); // tocar el robot agranda o achica el globo
$('#hmQuick').addEventListener('click', quick); $('#rgQuick').addEventListener('click', quick); $('#hmFoot').addEventListener('click', quick); $('#hmFoot2').addEventListener('click', quick);

// ---- Registro
function paintReg(force) {
  const car = curCar(), recs = recsOf(), hoy = hoyIso(), k = kmNow(), fil = $('#rgFil').value;
  const sig = JSON.stringify([car, recs, regCfg(), hoy, k, fil, temasSel(), plazosOf(), carLS('amano', null)]);
  if (!force && sig === UI.regSig) return; UI.regSig = sig;
  $('#rgPet').innerHTML = petB(car ? IA.semaforo(armarContexto()).estado : 'gris');
  $('#rgCar').textContent = !car ? 'Para empezar, decime cómo le decís a tu auto.' : (car === 'simulador' ? 'Simulador' : carName(car)) + (car === 'demo' ? ' (modo demostración: todo lo que ves acá es inventado)' : '') + (k ? ' · ' + (k.estimado ? 'unos ' : '') + REG.miles(k.km) + ' km' : '');
  $('#rgQuick').innerHTML = car ? quickHtml() : '<button class="pri" data-q="auto">Empezar</button>';
  const due = vencOf(recs, hoy, k ? k.km : null), EST = { vencido: 'Vencido', pronto: 'Falta poco', ok: 'Al día', 'sin registro': 'Sin fecha todavía' }, tms = temasEf();
  // Cada aviso se contesta con un toque. Lo que no tiene fecha no cuenta como pendiente: sólo ofrece ponerla.
  $('#rgDue').innerHTML = due.length ? due.map((d) => { const tk = REG.temaDeTipo(d.tipo); return '<li data-e="' + d.estado + '"><div><b>' + esc(d.nombre) + '</b><br><span class="est">' + (d.estado === 'pospuesto' ? 'Te vuelvo a preguntar el ' + fechaAr(d.hasta).slice(0, 5) : EST[d.estado]) + '</span>' + (d.estado === 'sin registro' ? '' : ' <span class="mute">· ' + esc(d.texto) + '</span>') + '</div>' +
    (d.estado === 'sin registro' ? '<button data-preg="' + tk + '">Poner fecha</button>' : '<button data-done="' + d.tipo + '">Ya lo hice</button>' + (d.estado === 'vencido' ? '<button class="ghost" data-no="' + d.tipo + '">Todavía no</button>' : '')) + '</li>'; }).join('')
    : '<li><div class="mute">' + (tms.length ? 'Por ahora no hay nada con fecha. Cuando anotes algo de lo que seguís, la app te avisa la próxima vez.' : 'Todavía no elegiste qué seguir. Elegí lo que te importa y la app te avisa sólo de eso.') + '</div></li>';
  $('#rgSigo').textContent = tms.length ? 'Seguís: ' + tms.map((t) => REG.TEMAS[t].n.replace(/ \(.*/, '')).join(', ') + '.' : '';
  // A mano: el teléfono del seguro y la póliza, para el día que hagan falta
  const am = carLS('amano', null), verAm = tms.includes('seguro') || tms.includes('siniestros') || !!am;
  $('#rgMano').hidden = !verAm;
  if (verAm) $('#rgManoB').innerHTML = (am && (am.tel || am.poliza) ? '<div>' + (am.tel ? 'Seguro o grúa: <a href="tel:' + esc(am.tel.replace(/[^\d+]/g, '')) + '">' + esc(am.tel) + '</a>' : '') + (am.tel && am.poliza ? '<br>' : '') + (am.poliza ? 'Póliza: <b>' + esc(am.poliza) + '</b>' : '') + '</div><button class="ghost" data-mano>Cambiar</button>' : '<div class="mute">El teléfono del seguro o de la grúa y el número de póliza, para tenerlos a mano si te chocan o te roban.</div><button data-mano>Anotarlos</button>');
  const g = REG.gastos(recs, hoy, 12);
  $('#rgGas').hidden = !verGastos(g);
  $('#rgTot').innerHTML = '<div><b>' + pesos(g.mesActual) + '</b><span>este mes</span></div><div><b>' + pesos(g.total) + '</b><span>últimos 12 meses</span></div>' + (g.litros ? '<div><b>' + REG.miles(g.litros) + ' litros</b><span>de combustible</span></div>' : '');
  const mx = Math.max(1, ...g.porMes.map((x) => x.total)), MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  $('#rgChart').innerHTML = g.total ? '<svg class="chart" viewBox="0 0 360 150" role="img" aria-label="Gastos por mes, últimos 12 meses">' + g.porMes.map((x, i) => { const h = (x.total / mx) * 110; return '<rect x="' + (i * 30 + 4) + '" y="' + (122 - h).toFixed(1) + '" width="22" height="' + Math.max(1, h).toFixed(1) + '" rx="3" fill="' + (i === 11 ? 'var(--acc)' : '#7a8794') + '"><title>' + x.mes + ': ' + pesos(x.total) + '</title></rect><text x="' + (i * 30 + 15) + '" y="140" text-anchor="middle" font-size="13" fill="#aab5bf">' + MES[+x.mes.slice(5) - 1] + '</text>'; }).join('') + '</svg>' : '<p class="mute">Todavía no anotaste ningún gasto.</p>';
  $('#rgRub').innerHTML = g.rubros.map((r) => '<div class="rub"><span>' + esc(r.nombre) + '</span><i style="width:' + ((r.total / g.rubros[0].total) * 100).toFixed(1) + '%"></i><b>' + pesos(r.total) + '</b></div>').join('');
  const list = recs.filter((r) => !fil || (REG.TIPOS[r.tipo] || {}).grupo === fil).sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0));
  $('#rgList').innerHTML = list.length ? '<ul class="sess">' + list.map((r) => '<li><div><b>' + esc((REG.TIPOS[r.tipo] || {}).n || r.tipo) + '</b> · ' + fechaAr(r.fecha) + (r.costo ? ' · ' + pesos(r.costo) : '') + '<br><span class="mute">' + esc([r.km != null ? REG.miles(r.km) + ' km' : '', r.litros ? String(r.litros).replace('.', ',') + ' l' : '', r.lugar, r.nota, r.foto ? 'con foto' : ''].filter(Boolean).join(' · ')) + '</span></div><button class="ghost" data-edit="' + esc(r.id) + '">Corregir</button></li>').join('') + '</ul>' : (recs.length ? '<p class="mute">No hay nada de ese tipo.</p>' : '<div class="vacio">' + petB('gris') + '<span>Todavía no anotaste nada. Tocá «Registrar algo».</span></div>');
}
$('#rgFil').onchange = () => paintReg(true);
$('#rgDue').addEventListener('click', (ev) => { const b = ev.target.closest('[data-done],[data-no],[data-preg]'); if (!b) return; if (b.dataset.done) yaLoHice(b.dataset.done); else if (b.dataset.no) todaviaNo(b.dataset.no); else openPreg([b.dataset.preg], false); });
$('#rgTemas').onclick = () => openTemas();
$('#rgManoB').addEventListener('click', (ev) => { if (ev.target.closest('[data-mano]')) openMano(); });

// ---- Temas: cada persona elige qué seguir. La app sirve igual con uno solo y no pide que se cargue todo.
// "Ya lo hice": un toque anota la entrada con fecha de hoy y reprograma el aviso. Los detalles (monto, lugar) se agregan después con Corregir, si se quiere.
function yaLoHice(tipo) {
  if (!REG.TIPOS[tipo] || !curCar()) return;
  const antes = recsOf(), pzA = plazosOf(), k = kmNow(), hoy = hoyIso();
  const n = REG.normalizar({ tipo, fecha: hoy, km: k ? k.km : null }, hoy, regCfg());
  carSet('reg', antes.concat(n.rec));
  const pz = Object.assign({}, pzA); delete pz[tipo]; carSet('plazos', pz);
  const tk = REG.temaDeTipo(tipo), q = tk && REG.TEMAS[tk].q, sinProx = n.rec.proxFecha == null && n.rec.proxKm == null && q && q.tipo === tipo;
  toast('¡Listo! Anotado con fecha de hoy: ' + REG.TIPOS[tipo].n + '.' + (sinProx ? '' : ' Si fue otro día, corregilo en Registro.'), () => { carSet('reg', antes); carSet('plazos', pzA); });
  repintar();
  if (sinProx) openPreg([tk], false); // sin intervalo típico (seguro, patente): una pregunta para saber cuándo vence el próximo
}
// "Todavía no": la app deja de insistir unos días. No hay reto ni lista de atrasos.
function todaviaNo(tipo) {
  if (!REG.TIPOS[tipo] || !curCar()) return;
  const pzA = plazosOf(), d = tipo === 'lavado' ? 3 : 7, pz = Object.assign({}, pzA);
  pz[tipo] = Object.assign({}, pz[tipo], { hasta: REG.addDays(hoyIso(), d) }); carSet('plazos', pz);
  toast('Dale. Te vuelvo a preguntar en ' + d + ' días.', () => carSet('plazos', pzA));
  repintar();
}
const TM = { sel: new Set(), cola: [], i: 0, mano: false };
const tmPaso = (p) => { $('#tmLista').hidden = p !== 'lista'; $('#tmPreg').hidden = p !== 'preg'; $('#tmMano').hidden = p !== 'mano'; $('#tmTit').lastChild.textContent = p === 'lista' ? '¿Qué querés seguir?' : p === 'mano' ? 'Para tener a mano' : 'Una sola pregunta'; };
function paintTemas() { $('#tmList').innerHTML = REG.TEMA_KEYS.map((k) => '<button type="button" data-tm="' + k + '" aria-pressed="' + TM.sel.has(k) + '">' + ic(REG.TEMAS[k].ic) + '<span>' + esc(REG.TEMAS[k].n) + '</span></button>').join(''); }
function openTemas() {
  if (!curCar()) return openCars(false);
  TM.sel = new Set(temasEf()); paintTemas(); tmPaso('lista'); if (!$('#dTemas').open) $('#dTemas').showModal();
}
$('#tmList').addEventListener('click', (ev) => { const b = ev.target.closest('[data-tm]'); if (!b) return; const k = b.dataset.tm; if (TM.sel.has(k)) TM.sel.delete(k); else TM.sel.add(k); b.setAttribute('aria-pressed', String(TM.sel.has(k))); });
$('#tmOk').onclick = () => {
  const antes = temasEf(), sel = REG.TEMA_KEYS.filter((k) => TM.sel.has(k)), nuevos = sel.filter((k) => !antes.includes(k));
  carSet('temas', sel); repintar();
  // Una pregunta por cada tema nuevo que todavía no tiene fecha. Con esa sola respuesta el tema ya avisa.
  const k = kmNow(), sinFecha = new Set(vencOf(recsOf(), hoyIso(), k ? k.km : null).filter((v) => v.estado === 'sin registro').map((v) => v.tipo));
  const cola = nuevos.filter((t) => REG.TEMAS[t].q && sinFecha.has(REG.TEMAS[t].q.tipo) && !(plazosOf()[REG.TEMAS[t].q.tipo] || {}).sinDato);
  const mano = nuevos.some((t) => t === 'seguro' || t === 'siniestros') && !carLS('amano', null);
  if (cola.length) openPreg(cola, mano); else if (mano) openMano(); else finTemas();
};
function openPreg(cola, mano) { if (!curCar() || !cola.length) return; TM.cola = cola; TM.i = 0; TM.mano = !!mano; tmPaso('preg'); showPreg(); if (!$('#dTemas').open) $('#dTemas').showModal(); }
function showPreg() {
  const q = REG.TEMAS[TM.cola[TM.i]].q;
  $('#tmQ').textContent = q.t; $('#tmN').textContent = TM.cola.length > 1 ? 'Pregunta ' + (TM.i + 1) + ' de ' + TM.cola.length : '';
  $('#tmOps').innerHTML = q.ops.map((o) => '<button type="button" data-d="' + o[1] + '">' + o[0] + '</button>').join('') + '<button type="button" class="ghost" data-d="nose">' + (q.modo === 'atras' ? 'No me acuerdo' : 'No sé') + '</button>';
  $('#tmFecha').value = ''; $('#tmFecha').max = q.modo === 'atras' ? hoyIso() : ''; $('#tmFecha').min = ''; $('#tmDia').open = false; $('#tmErr').textContent = '';
}
function respPreg(resp) {
  const t = TM.cola[TM.i], q = REG.TEMAS[t].q, p = REG.plazoDe(t, resp, hoyIso(), regCfg());
  if (!p) { $('#tmErr').textContent = 'Ese día no puede ser. Fijate la fecha.'; return; }
  const pz = Object.assign({}, plazosOf()); pz[q.tipo] = p; carSet('plazos', pz); repintar();
  TM.i++; if (TM.i < TM.cola.length) showPreg(); else if (TM.mano) openMano(); else finTemas();
}
$('#tmOps').addEventListener('click', (ev) => { const b = ev.target.closest('[data-d]'); if (b) respPreg(b.dataset.d === 'nose' ? { nose: true } : { dias: +b.dataset.d }); });
$('#tmFechaOk').onclick = () => { if (!$('#tmFecha').value) { $('#tmErr').textContent = 'Elegí el día o tocá una de las opciones de arriba.'; return; } respPreg({ fecha: $('#tmFecha').value }); };
function openMano() { if (!curCar()) return; const am = carLS('amano', null) || {}; $('#amTel').value = am.tel || ''; $('#amPol').value = am.poliza || ''; tmPaso('mano'); if (!$('#dTemas').open) $('#dTemas').showModal(); }
$('#amOk').onclick = () => { carSet('amano', { tel: $('#amTel').value.trim().slice(0, 40), poliza: $('#amPol').value.trim().slice(0, 40) }); finTemas(); };
$('#amNo').onclick = () => finTemas();
function finTemas() { if ($('#dTemas').open) $('#dTemas').close(); repintar(); toast(temasEf().length ? 'Listo. Te aviso sólo de lo que elegiste.' : 'Listo. No sigo nada por ahora: lo cambiás cuando quieras.'); }
$('#rgList').addEventListener('click', (ev) => { const b = ev.target.closest('[data-edit]'); if (b) openRec(recsOf().find((r) => r.id === b.dataset.edit), { edit: true }); });
$('#rgCsv').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + REG.toCSV(recsOf())], { type: 'text/csv' })); a.download = 'registro-' + (curCar() || 'auto') + '.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); };

// Fotos: se guarda una copia reducida en el teléfono (IndexedDB)
const fotoPut = (id, blob) => tx('fotos', 'readwrite', (t) => t.objectStore('fotos').put({ id, blob }));
const fotoGet = (id) => tx('fotos', 'readonly', (t) => t.objectStore('fotos').get(id)).then((r) => (r.result ? r.result.blob : null));
const fotoDel = (id) => tx('fotos', 'readwrite', (t) => t.objectStore('fotos').delete(id)).catch(() => {});
async function achicar(file, max, q) {
  let bmp; try { bmp = await createImageBitmap(file); } catch (e) { throw new Error('No pude abrir la foto.'); }
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('No pude preparar la foto.'))), 'image/jpeg', q));
}
// El auto como personaje: los faros son los ojos y la parrilla es la boca. La cara cambia con el estado; el color de fondo también.
// Dibujo propio. Va con aria-hidden: lo que dice el estado está siempre en el texto.
function mascota(e) {
  const boca = { verde: '<path d="M39 61q9 9 18 0" />', amarillo: '<path d="M40 64q4-4 8 0t8 0"/>', rojo: '<path d="M40 66q8-8 16 0"/>', gris: '<circle cx="48" cy="63" r="2.600"/>' }[e] || '';
  const cejas = e === 'rojo' ? '<path d="M23 49l10-3M73 49l-10-3"/>' : e === 'amarillo' ? '<path d="M24 46l10-2M62 45l10 3"/>' : '';
  const extra = e === 'verde' ? '<circle cx="21" cy="64" r="3.200" fill="#f39a8b" stroke="none"/><circle cx="75" cy="64" r="3.200" fill="#f39a8b" stroke="none"/>' : e === 'rojo' ? '<path d="M79 30q4 6 0 9-4-3 0-9z" fill="#8fd0ff"/>' : e === 'gris' ? '<path d="M70 13q5-5 9-1 2 4-4 7v3M75 27v.500" fill="none"/>' : '';
  const mira = e === 'gris' ? -1.5 : e === 'rojo' ? 1.5 : 0;
  return '<svg class="pet" viewBox="0 0 96 96" aria-hidden="true" fill="none" stroke="#1b2126" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round">' +
    '<g class="petC"><rect x="20" y="70" width="13" height="10" rx="4" fill="#1b2126"/><rect x="63" y="70" width="13" height="10" rx="4" fill="#1b2126"/>' +
    '<path d="M27 45q2-20 21-20t21 20z" fill="#fff7ea"/><path d="M33 44q2-13 15-13t15 13z" fill="#9fd4f2"/>' +
    '<rect x="13" y="43" width="70" height="31" rx="13" fill="#fff7ea"/>' +
    '<path d="M13 52l-5-3v-5l5 1M83 52l5-3v-5l-5 1" fill="#fff7ea"/>' +
    '<g class="petO"><circle cx="30" cy="56" r="7" fill="#fff"/><circle cx="66" cy="56" r="7" fill="#fff"/><circle cx="30" cy="' + (56 + mira) + '" r="3" fill="#1b2126" stroke="none"/><circle cx="66" cy="' + (56 + mira) + '" r="3" fill="#1b2126" stroke="none"/></g>' +
    cejas + boca + extra + '</g></svg>';
}
const petB = (e) => '<span class="petB" data-e="' + e + '">' + mascota(e) + '</span>';
$$('[data-pet]').forEach((el) => (el.innerHTML = petB(el.dataset.pet)));
const aB64 = (blob) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = () => rej(fr.error); fr.readAsDataURL(blob); });

// Formulario de una entrada. Sirve para cargar a mano, para editar y para confirmar lo que entendió la IA.
const RC = { cola: [], i: 0, edit: null, foto: null, origen: 'manual' };
$('#recTipo').innerHTML = ['mant', 'tramite', 'siniestro', 'gasto', 'dato'].map((gr) => '<optgroup label="' + { mant: 'Mantenimiento', tramite: 'Trámites e impuestos', siniestro: 'Siniestros', gasto: 'Gastos de uso', dato: 'Datos' }[gr] + '">' + REG.KEYS.filter((k) => REG.TIPOS[k].grupo === gr).map((k) => '<option value="' + k + '">' + REG.TIPOS[k].n + '</option>').join('') + '</optgroup>').join('');
function recTipoChange() {
  const t = $('#recTipo').value, iv = REG.intervalo(t, regCfg()), ia = RC.origen !== 'manual' && !RC.edit;
  if (!ia) $('#recTit').textContent = (RC.edit ? 'Corregir: ' : 'Registrar: ') + REG.TIPOS[t].n.toLowerCase().replace(/^vtv/, 'VTV');
  $('#recLitL').hidden = t !== 'combustible'; $('#recCostoL').hidden = t === 'odometro'; $('#recKmOpc').hidden = t === 'odometro';
  $('#recProx').hidden = t === 'odometro' || t === 'combustible' || t === 'multa' || t === 'peaje' || t === 'siniestro';
  $('#recNotaT').textContent = t === 'siniestro' ? 'Qué pasó' : 'Algo más que quieras anotar'; if (t === 'siniestro' && !RC.edit) $('#recMas').open = true;
  $('#recRstL').hidden = !!RC.edit || !REG.REINICIA.has(t); $('#recRst').checked = REG.REINICIA.has(t); if (!$('#recRstL').hidden) $('#recMas').open = true;
  $('#recPNote').textContent = $('#recProx').hidden ? '' : iv.km || iv.dias ? 'Si lo dejás vacío, la app te avisa ' + [iv.km ? 'a los ' + REG.miles(iv.km) + ' km' : '', iv.dias ? (iv.dias % 365 === 0 ? 'en ' + iv.dias / 365 + (iv.dias === 365 ? ' año' : ' años') : 'a los ' + iv.dias + ' días') : ''].filter(Boolean).join(' o ') + '. Es un valor típico: se cambia en Registro, Más opciones.' : 'Si querés que te avise, poné cuándo toca la próxima.';
}
$('#recTipo').onchange = recTipoChange;
// Muestra cómo se va a guardar el monto ("58 mil" pasa a $ 58.000)
const costoVer = () => { const v = $('#recCosto').value.trim(), n = REG.num(v); $('#recCostoV').textContent = v && n != null && n >= 0 ? 'Se guarda como ' + pesos(n) + '.' : ''; };
$('#recCosto').addEventListener('input', costoVer);
// item: entrada (o borrador). opt: { edit, dudas, cola, foto, origen, comentario, fijo }. fijo: el tipo ya se eligió con un botón, no hace falta la lista
function openRec(item, opt = {}) {
  if (!curCar()) return openCars(false);
  RC.cola = opt.cola || [item || { tipo: 'otro', fecha: hoyIso() }]; RC.fijo = !!opt.fijo; RC.i = 0; RC.edit = opt.edit ? item : null; RC.foto = opt.foto || null; RC.origen = opt.origen || 'manual'; RC.lleno = null; RC.comentario = opt.comentario || '';
  showRec(); if (!$('#dRec').open) $('#dRec').showModal();
}
async function showRec() {
  const r = RC.cola[RC.i], ia = RC.origen !== 'manual' && !RC.edit;
  const n = REG.normalizar(Object.assign({}, r, { proxKm: r.proxKm, proxFecha: r.proxFecha }), hoyIso(), {}); // sin intervalos: no inventar vencimientos en el formulario
  if (ia) $('#recTit').textContent = 'Esto entendí' + (RC.cola.length > 1 ? ' (' + (RC.i + 1) + ' de ' + RC.cola.length + ')' : '');
  $('#recTipoL').hidden = RC.fijo;
  $('#recIntro').textContent = ia ? 'Revisalo y corregí lo que haga falta antes de guardar. La lectura automática puede equivocarse.' : '';
  const dud = n.dudas.concat(RC.comentario ? [RC.comentario] : []);
  $('#recDud').hidden = !(ia && dud.length); $('#recDud').innerHTML = 'Para revisar:<ul>' + dud.map((d) => '<li>' + esc(d) + '</li>').join('') + '</ul>';
  $('#recTipo').value = n.rec.tipo; $('#recFecha').value = n.rec.fecha; $('#recFecha').max = hoyIso();
  $('#recKm').value = n.rec.km != null ? n.rec.km : ''; $('#recCosto').value = n.rec.costo != null ? String(n.rec.costo).replace('.', ',') : ''; $('#recLitros').value = n.rec.litros != null ? String(n.rec.litros).replace('.', ',') : '';
  $('#recLugar').value = n.rec.lugar; $('#recNota').value = n.rec.nota;
  $('#recPKm').value = r.proxKm != null && !r.proxAuto ? r.proxKm : ''; $('#recPFecha').value = r.proxFecha && !r.proxAuto ? r.proxFecha : '';
  $('#recErr').textContent = ''; $$('#dRec .bad').forEach((e) => e.classList.remove('bad')); $$('#dRec .lleno').forEach((e) => e.classList.remove('lleno')); $('#recDel').hidden = !RC.edit;
  $('#recMas').open = !!(RC.edit || ia || n.rec.lugar || n.rec.nota || $('#recPKm').value || $('#recPFecha').value); costoVer(); $('#recSkip').hidden = !(ia && RC.cola.length > 1);
  recTipoChange(); recIAinit(); if (ia) $('#recIAr').hidden = true;
  const fid = RC.edit ? RC.edit.foto : null, blob = RC.foto || (fid ? await fotoGet(fid).catch(() => null) : null);
  $('#recFoto').innerHTML = blob ? '<img alt="Foto guardada con la entrada" src="' + URL.createObjectURL(blob) + '">' : '';
}
const SRx = CON_IA ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
let fotoPista = 'ticket', fotoDestino = '';
// Llenar el formulario hablando o con una foto. Lo que no se dijo o no se ve queda vacío; nada se guarda sin tocar Guardar.
let recF = null, recFtxt = '';
const iaLista = () => iaOn() && navigator.onLine;
function recIAinit() {
  if (recF) { try { recF.abort(); } catch (e) {} recF = null; }
  $('#recMic').hidden = !SRx; $('#recCam').hidden = !iaLista(); $('#recIAr').hidden = $('#recMic').hidden && $('#recCam').hidden;
  $('#recMic').setAttribute('aria-pressed', 'false'); $('#recMic').querySelector('span').textContent = 'Decirlo'; $('#recIAm').textContent = '';
}
// e: entrada propuesta (campos en null si no se saben). Sólo pisa los casilleros para los que hay dato.
function recLlenar(e, origen) {
  const put = (id, v, fmt) => { if (v == null || v === '') return 0; const el = $(id); el.value = fmt ? fmt(v) : v; el.classList.add('lleno'); return 1; };
  const coma = (v) => String(v).replace('.', ',');
  let n = 0;
  if (!RC.fijo && !RC.edit && e.tipo && REG.TIPOS[e.tipo] && e.tipo !== 'otro' && $('#recTipo').value !== e.tipo) { $('#recTipo').value = e.tipo; recTipoChange(); n++; }
  if (e.fecha && REG.isIso(e.fecha) && e.fecha <= hoyIso()) n += put('#recFecha', e.fecha);
  n += put('#recCosto', REG.num(e.costo), coma) + put('#recKm', REG.num(e.km)) + ($('#recLitL').hidden ? 0 : put('#recLitros', REG.num(e.litros), coma));
  const mas = put('#recLugar', e.lugar) + put('#recNota', e.nota) + ($('#recProx').hidden ? 0 : put('#recPKm', REG.num(e.proxKm)) + put('#recPFecha', e.proxFecha && REG.isIso(e.proxFecha) ? e.proxFecha : null));
  if (mas) $('#recMas').open = true;
  n += mas; costoVer(); if (n) RC.lleno = origen;
  return n;
}
async function recEntender(texto) {
  const t = texto.trim(); if (!t) { $('#recIAm').textContent = 'No escuché nada. Tocá «Decirlo» y probá de nuevo.'; return; }
  let e = null, local = !iaLista();
  if (!local) {
    $('#recIAm').textContent = 'Un momento…';
    try { const out = await IA.llamar(AI.cfg, IA.pedidoTexto(t, hoyIso(), REG.TIPOS, RC.fijo || RC.edit ? REG.TIPOS[$('#recTipo').value].n : true)); e = out && Array.isArray(out.entradas) ? out.entradas[0] : null; } catch (err) { console.warn(err.message); local = true; }
  }
  if (local) { e = REG.deTexto(t, hoyIso()); if (RC.fijo || RC.edit) e.nota = null; }
  const n = e ? recLlenar(e, 'voz') : 0;
  $('#recIAm').textContent = n ? 'Escuché: «' + t + '». Llené ' + (n === 1 ? 'un casillero' : n + ' casilleros') + ' (en verde). Revisalos y tocá Guardar.' : 'Escuché: «' + t + '», pero no encontré datos para llenar. Probá de nuevo o completalo vos.';
}
$('#recMic').onclick = () => {
  if (recF) { try { recF.stop(); } catch (e) {} return; }
  try {
    recF = new SRx(); recF.lang = 'es-AR'; recF.interimResults = true; recF.continuous = true; recFtxt = ''; let fallo = '';
    recF.onresult = (e) => { let s = ''; for (const r of e.results) s += r[0].transcript; recFtxt = s; $('#recIAm').textContent = 'Te escucho: «' + s + '»'; };
    recF.onerror = (e) => { fallo = e.error === 'not-allowed' ? 'El teléfono no me dejó usar el micrófono. Completalo vos.' : e.error === 'network' ? 'Para escucharte hace falta internet. Completalo vos.' : e.error === 'no-speech' ? '' : 'No te pude escuchar. Probá de nuevo o completalo vos.'; };
    recF.onend = () => { if (!recF) return; recF = null; $('#recMic').setAttribute('aria-pressed', 'false'); $('#recMic').querySelector('span').textContent = 'Decirlo'; if (fallo) $('#recIAm').textContent = fallo; else recEntender(recFtxt); };
    recF.start(); $('#recMic').setAttribute('aria-pressed', 'true'); $('#recMic').querySelector('span').textContent = 'Listo'; $('#recIAm').textContent = 'Te escucho… decí la fecha, cuánto pagaste, dónde. Tocá «Listo» cuando termines.';
  } catch (e) { recF = null; $('#recIAm').textContent = 'No pude usar el micrófono. Completalo vos.'; }
};
$('#recCam').onclick = () => { fotoDestino = 'form'; $('#fotoIn').value = ''; $('#fotoIn').click(); };
$('#dRec').addEventListener('close', () => { if (recF) { try { recF.abort(); } catch (e) {} recF = null; } });

function nextRec() { RC.i++; if (RC.i < RC.cola.length) showRec(); else { $('#dRec').close(); } UI.regSig = ''; UI.sig = ''; homeTick(); }
$('#recSkip').onclick = nextRec;
$('#recSave').onclick = async () => {
  const car = curCar(), t = $('#recTipo').value;
  const raw = { id: RC.edit ? RC.edit.id : undefined, tipo: t, fecha: $('#recFecha').value, km: $('#recKm').value, costo: $('#recCosto').value, litros: t === 'combustible' ? $('#recLitros').value : null, lugar: $('#recLugar').value, nota: $('#recNota').value,
    proxKm: $('#recProx').hidden ? null : $('#recPKm').value, proxFecha: $('#recProx').hidden ? null : $('#recPFecha').value, origen: RC.edit ? RC.edit.origen : RC.lleno || RC.origen, foto: RC.edit ? RC.edit.foto : null };
  const n = REG.normalizar(raw, hoyIso(), regCfg());
  if (!$('#recFecha').value) n.errores.push('Falta el día. Tocá «Cuándo» y elegilo.');
  $$('#dRec .bad').forEach((e) => e.classList.remove('bad'));
  if (n.errores.length) { // el error se ve en color, al lado de Guardar, y marca el campo
    $('#recErr').textContent = n.errores.join(' ');
    const f = /día|fecha/i.test(n.errores[0]) ? '#recFecha' : /kil/i.test(n.errores[0]) ? '#recKm' : /pag|monto/i.test(n.errores[0]) ? '#recCosto' : null;
    if (f) { $(f).classList.add('bad'); $(f).focus(); }
    return;
  }
  if (RC.foto && !RC.edit) { try { const id = 'f' + n.rec.id; await fotoPut(id, RC.foto); n.rec.foto = id; } catch (e) {} }
  const antes = recsOf(), recs = antes.filter((x) => x.id !== n.rec.id); recs.push(n.rec); carSet('reg', recs);
  // Una entrada nueva manda sobre la respuesta aproximada del tema, y anotar algo es empezar a seguirlo
  const pzA = plazosOf(), tmA = temasSel(), tk = REG.temaDeTipo(t); let sigo = '';
  if (!RC.edit) {
    if (pzA[t]) { const pz = Object.assign({}, pzA); delete pz[t]; carSet('plazos', pz); }
    if (tmA && tk && !tmA.includes(tk)) { carSet('temas', REG.TEMA_KEYS.filter((x) => tmA.includes(x) || x === tk)); sigo = ' Desde ahora sigo «' + REG.TEMAS[tk].n.replace(/ \(.*/, '') + '».'; }
  }
  const fotoNueva = RC.foto && !RC.edit ? n.rec.foto : null;
  if (!RC.edit && REG.REINICIA.has(t) && $('#recRst').checked && car !== 'simulador') {
    const st = hlLoad(car); SALUD.addEvent(st, { t: Date.parse(n.rec.fecha + 'T12:00:00'), tipo: REG.TIPOS[t].n, texto: n.rec.nota, km: n.rec.km, codigos: (carLS('motor', {}).guardados || []).map((c) => c.codigo) }); LS.set(hlKey(car), st); HL.eval = null;
  }
  $('#rgMsg').textContent = '';
  toast((RC.edit ? 'Corregido: ' : '¡Listo! Quedó anotado: ') + REG.TIPOS[t].n + (n.rec.costo ? ', ' + pesos(n.rec.costo) : n.rec.km != null && t === 'odometro' ? ', ' + REG.miles(n.rec.km) + ' km' : '') + '.' + sigo, () => { carSet('reg', antes); if (!RC.edit) { carSet('plazos', pzA); if (sigo) carSet('temas', tmA); } if (fotoNueva) fotoDel(fotoNueva); });
  nextRec();
};
$('#recDel').onclick = () => { // se borra al toque y se puede deshacer; la foto recién se borra cuando ya no hay vuelta atrás
  const antes = recsOf(), r = RC.edit;
  carSet('reg', antes.filter((x) => x.id !== r.id)); $('#dRec').close(); UI.regSig = ''; UI.sig = ''; homeTick();
  toast('Borrado: ' + ((REG.TIPOS[r.tipo] || {}).n || r.tipo) + ' del ' + fechaAr(r.fecha) + '.', () => carSet('reg', antes), () => { if (r.foto) fotoDel(r.foto); });
};

// Voz y texto. El dictado lo hace Chrome (Web Speech); Claude convierte el texto en entradas.
// "Registrar algo": dos opciones, hablar o sacar una foto. Sin internet o sin IA quedan los botones por tipo, que no dependen de nada.
const ATAJOS = [['combustible', 'nafta', 'Nafta o gasoil'], ['seguro', 'escudo', 'Seguro'], ['lavado', 'lavado', 'Lavado'], ['aceite', 'gota', 'Cambio de aceite'], ['vtv', 'papel', 'VTV'], ['', 'mas', 'Otra cosa']];
// Con temas elegidos, los botones son los de esos temas: lo que la persona sigue está a un toque
const atajos = () => { const tm = temasSel(); return tm && tm.length ? tm.map((k) => { const T = REG.TEMAS[k]; return [T.atajo, T.ic, T.na || REG.TIPOS[T.atajo].n]; }).concat([['', 'mas', 'Otra cosa']]) : ATAJOS; };
const paintAtajos = () => { $('#vozTipos').innerHTML = atajos().map((a) => '<button data-t="' + a[0] + '">' + ic(a[1]) + '<span>' + a[2] + '</span></button>').join(''); };
paintAtajos();
$('#vozTipos').addEventListener('click', (ev) => { const b = ev.target.closest('[data-t]'); if (!b) return; $('#dVoz').close(); if (b.dataset.t) openRec({ tipo: b.dataset.t, fecha: hoyIso() }, { fijo: true }); else openRec(null); });
let rec0 = null, vozBase = '';
function vozPaso(escribiendo) { $('#vozDos').hidden = escribiendo; $('#vozEsc').hidden = !escribiendo; }
function openVoz() {
  const ia = iaLista(), voz = ia || !!SRx; // sin IA igual se puede hablar: el teléfono lee la frase con reglas simples
  $('#vozIA').hidden = !voz; $('#vozFoto').hidden = !ia; $('#vozMano').open = !ia; $('#vozAsk').textContent = ia ? 'Prefiero anotarlo yo' : voz ? 'O elegí qué fue' : '¿Qué querés anotar?';
  paintAtajos(); $('#vozTxt').value = ''; $('#vozMsg').textContent = ''; vozPaso(false); $('#dVoz').showModal();
}
function micStop() { if (rec0) { try { rec0.stop(); } catch (e) {} } }
// Hablar: empieza a escuchar al toque y muestra lo que va entendiendo. Si el teléfono no puede, queda el cuadro para escribirlo.
function hablar() {
  vozPaso(true); $('#vozMsg').textContent = '';
  const sinMic = (m) => { rec0 = null; $('#vozEscT').textContent = 'Escribilo acá'; $('#vozMsg').textContent = m; $('#vozTxt').focus(); };
  if (!SRx) return sinMic('');
  try {
    rec0 = new SRx(); rec0.lang = 'es-AR'; rec0.interimResults = true; rec0.continuous = true; vozBase = $('#vozTxt').value ? $('#vozTxt').value + ' ' : '';
    rec0.onresult = (e) => { let s = ''; for (const r of e.results) s += r[0].transcript; $('#vozTxt').value = vozBase + s; };
    rec0.onerror = (e) => sinMic(e.error === 'not-allowed' ? 'El teléfono no me dejó usar el micrófono. Escribilo acá.' : e.error === 'network' ? 'Para escucharte hace falta internet. Escribilo acá.' : e.error === 'no-speech' ? 'No escuché nada. Tocá «Empezar de nuevo» o escribilo acá.' : 'No te pude escuchar. Escribilo acá.');
    rec0.onend = () => { rec0 = null; if ($('#vozEscT').textContent === 'Te escucho…') $('#vozEscT').textContent = 'Esto escuché'; };
    $('#vozEscT').textContent = 'Te escucho…'; rec0.start();
  } catch (e) { sinMic('No pude usar el micrófono. Escribilo acá.'); }
}
$('#micBtn').onclick = hablar;
$('#vozOtra').onclick = () => { micStop(); $('#vozTxt').value = ''; hablar(); };
$('#dVoz').addEventListener('close', micStop);
$('#vozFoto').onclick = () => { $('#dVoz').close(); pedirFoto('auto'); };
$('#vozGo').onclick = async () => {
  micStop(); const t = $('#vozTxt').value.trim(); if (!t) { $('#vozMsg').textContent = 'Todavía no dijiste nada. Contame qué hiciste o qué pagaste.'; return; }
  if (!iaLista()) { const e = REG.deTexto(t, hoyIso()); $('#dVoz').close(); return recibirIA({ entradas: [Object.assign(e, { tipo: e.tipo || 'otro' })], comentario: 'Lo leyó el teléfono, sin la IA: fijate que esté bien.' }, 'voz', null); }
  $('#vozMsg').textContent = 'Un momento…'; $('#vozGo').disabled = true;
  try { const out = await IA.llamar(AI.cfg, IA.pedidoTexto(t, hoyIso(), REG.TIPOS)); $('#dVoz').close(); recibirIA(out, 'voz', null); }
  catch (e) { console.warn(e.message); $('#vozMano').open = true; $('#vozMsg').textContent = 'Ahora no lo pude entender. Elegí abajo qué fue y anotalo vos.'; }
  $('#vozGo').disabled = false;
};
// Foto de un ticket o del tablero
const vozAviso = (m) => { if (!$('#dVoz').open) openVoz(); $('#vozIA').hidden = false; vozPaso(false); $('#vozMano').open = true; $('#vozMsg').textContent = m; };
function pedirFoto(p) { fotoPista = p; fotoDestino = ''; if (!iaOn()) return vozAviso('Ahora no puedo leer fotos. Elegí abajo qué fue y anotalo vos.'); $('#fotoIn').value = ''; $('#fotoIn').click(); }
$('#fotoIn').onchange = async (ev) => {
  const f = ev.target.files && ev.target.files[0]; if (!f) return;
  const enForm = fotoDestino === 'form' && $('#dRec').open; fotoDestino = '';
  $('#busyTxt').textContent = 'Leyendo la foto…'; $('#dBusy').showModal();
  try {
    const envio = await achicar(f, 1568, 0.85), guardar = await achicar(f, 1024, 0.6);
    const out = await IA.llamar(AI.cfg, IA.pedidoFoto(await aB64(envio), 'image/jpeg', hoyIso(), REG.TIPOS, enForm ? 'ticket' : fotoPista, enForm ? (RC.fijo || RC.edit ? REG.TIPOS[$('#recTipo').value].n : true) : null));
    $('#dBusy').close();
    if (enForm) {
      const e = out && Array.isArray(out.entradas) ? out.entradas[0] : null, n = e ? recLlenar(e, 'foto') : 0;
      if (n && !RC.edit) { RC.foto = guardar; $('#recFoto').innerHTML = '<img alt="Foto guardada con la entrada" src="' + URL.createObjectURL(guardar) + '">'; }
      $('#recIAm').textContent = n ? 'Leí la foto y llené ' + (n === 1 ? 'un casillero' : n + ' casilleros') + ' (en verde). Lo que no se veía quedó vacío. Revisalos y tocá Guardar.' : (out && out.comentario ? out.comentario + ' ' : 'No encontré datos en la foto. ') + 'Completalo vos.';
      return;
    }
    recibirIA(out, 'foto', guardar);
  } catch (e) { $('#dBusy').close(); console.warn(e.message); if (enForm) { $('#recIAm').textContent = 'No pude leer la foto. Completalo vos.'; return; } vozAviso('No pude leer la foto. Elegí abajo qué fue y anotalo vos.'); }
};
function recibirIA(out, origen, foto) {
  const ent = (out && Array.isArray(out.entradas) ? out.entradas : []).slice(0, 8);
  if (!ent.length) return vozAviso((out && out.comentario ? out.comentario + ' ' : 'No encontré nada para anotar. ') + 'Elegí abajo qué fue y anotalo vos.');
  openRec(null, { cola: ent.map((e) => Object.assign({}, e, { fecha: e.fecha || hoyIso() })), origen, foto, comentario: out.comentario || '' });
}

// Intervalos de aviso
function openIv() {
  const cfg = regCfg(), ks = REG.KEYS.filter((k) => REG.TIPOS[k].grupo === 'mant' || REG.TIPOS[k].grupo === 'tramite');
  $('#ivList').innerHTML = '<b></b><b class="mute">cada km</b><b class="mute">cada días</b><b class="mute" aria-label="avisar">sí</b>' + ks.map((k) => { const iv = REG.intervalo(k, cfg); return '<span>' + REG.TIPOS[k].n + '</span><input type="number" min="0" step="500" data-iv="' + k + '" data-f="km" value="' + (iv.km || '') + '" aria-label="' + REG.TIPOS[k].n + ', cada cuántos km"><input type="number" min="0" data-iv="' + k + '" data-f="dias" value="' + (iv.dias || '') + '" aria-label="' + REG.TIPOS[k].n + ', cada cuántos días"><input type="checkbox" data-iv="' + k + '" data-f="avisar"' + (iv.avisar ? ' checked' : '') + ' aria-label="Avisar ' + REG.TIPOS[k].n + '">'; }).join('');
  $('#dIv').showModal();
}
$('#rgIv').onclick = openIv;
$('#ivList').addEventListener('change', (ev) => {
  const el = ev.target.closest('[data-iv]'); if (!el) return;
  const cfg = regCfg(), c = (cfg[el.dataset.iv] = cfg[el.dataset.iv] || {});
  if (el.dataset.f === 'avisar') c.avisar = el.checked; else c[el.dataset.f] = +el.value > 0 ? +el.value : null;
  carSet('regcfg', cfg);
  // el lavado se recalcula enseguida: es el único aviso que no depende de un ticket
  if (el.dataset.iv === 'lavado' && el.dataset.f === 'dias') { const recs = recsOf(); for (const r of recs) { if (r.tipo === 'lavado' && r.proxAuto) r.proxFecha = c.dias ? REG.addDays(r.fecha, c.dias) : null; } carSet('reg', recs); }
  UI.regSig = ''; UI.sig = ''; toast('Guardado.');
});

// ---- Ajustes: IA y datos compartidos
const SH = Object.assign({ on: false, viajes: true, registro: true, opiniones: true, anon: {} }, LS.get('compartir', {}));
function paintCfg() {
  $('#demoOn').checked = DEMO.on;
  $$('[name=iaModo]').forEach((r) => (r.checked = r.value === AI.cfg.modo));
  $('#iaSrv').hidden = AI.cfg.modo !== 'servidor'; $('#iaKey').hidden = AI.cfg.modo !== 'clave';
  $('#iaUrl').value = AI.cfg.url; $('#iaCod').value = ''; $('#iaCod').placeholder = AI.cfg.codigo ? 'Código guardado en este dispositivo' : ''; $('#iaClave').value = ''; $('#iaClave').placeholder = AI.cfg.clave ? 'Clave guardada en este dispositivo' : 'sk-ant-…';
  $('#iaAuto').checked = AI.cfg.auto;
  $('#shOn').checked = SH.on; $('#shOpts').hidden = !SH.on; $('#shViajes').checked = SH.viajes; $('#shReg').checked = SH.registro; $('#shOp').checked = SH.opiniones;
  $('#shSend').textContent = AI.cfg.url && AI.cfg.codigo ? 'Enviar ahora' : 'Descargar el paquete';
}
function openCfg() { paintAuto(); $$('#dCfg [data-ia]').forEach((e) => (e.hidden = !CON_IA));  $('#iaMsg').textContent = ''; $('#shMsg').textContent = ''; $('#iaPre').hidden = true; $('#shPre').hidden = true; paintCfg(); if (!$('#dCfg').open) $('#dCfg').showModal(); }
$('#bCfg').onclick = openCfg;
$$('[name=iaModo]').forEach((r) => (r.onchange = () => { $('#iaSrv').hidden = r.value !== 'servidor'; $('#iaKey').hidden = r.value !== 'clave'; }));
function saveIa() {
  AI.cfg.modo = ($$('[name=iaModo]').find((r) => r.checked) || {}).value || 'no';
  AI.cfg.url = $('#iaUrl').value.trim(); if ($('#iaCod').value.trim()) AI.cfg.codigo = $('#iaCod').value.trim(); if ($('#iaClave').value.trim()) AI.cfg.clave = $('#iaClave').value.trim();
  AI.cfg.auto = $('#iaAuto').checked; LS.set('ia', AI.cfg); AI.err = ''; UI.sig = ''; paintCfg();
  $('#iaMsg').textContent = AI.cfg.modo === 'no' ? 'Guardado: sin IA.' : iaOn() ? 'Guardado.' : 'Falta ' + (AI.cfg.modo === 'servidor' ? 'la dirección o el código.' : 'la clave.');
}
$('#iaSave').onclick = saveIa;
$('#iaForget').onclick = () => { AI.cfg.codigo = ''; AI.cfg.clave = ''; AI.cfg.modo = 'no'; LS.set('ia', AI.cfg); UI.sig = ''; paintCfg(); $('#iaMsg').textContent = 'Listo: no queda ninguna clave ni código en este dispositivo.'; };
$('#iaVer').onclick = () => { const p = $('#iaPre'); p.hidden = !p.hidden; p.textContent = JSON.stringify(IA.limpiar(armarContexto()), null, 1); };
$('#iaTest').onclick = async () => {
  saveIa(); if (!iaOn()) return;
  $('#iaMsg').textContent = 'Probando…';
  try { const out = await IA.llamar(AI.cfg, IA.pedidoTexto('ayer lavé el auto, 8 mil pesos', hoyIso(), REG.TIPOS)); $('#iaMsg').textContent = out && out.entradas && out.entradas[0] && out.entradas[0].tipo === 'lavado' ? 'Funciona: la IA entendió la frase de prueba.' : 'La IA contestó, pero no como esperaba: ' + JSON.stringify(out).slice(0, 200); }
  catch (e) { $('#iaMsg').textContent = e.message; }
};
// Paquete para compartir: datos del auto, sin identificadores, sólo lo que el usuario tildó
function paquete() {
  const car = curCar(); if (!car || car === 'simulador' || car === 'demo') return null;
  if (!SH.anon[car]) { const a = new Uint8Array(12); crypto.getRandomValues(a); SH.anon[car] = [...a].map((x) => x.toString(16).padStart(2, '0')).join(''); LS.set('compartir', SH); }
  const st = hlLoad(car), info = st.info || {}, p = { app: 'Foxio Móvil', version: APP_VERSION, instrucciones_ia: IA.PROMPT_V, anon: SH.anon[car], consentimiento: true, creado: new Date().toISOString(), auto: { modelo: info.modelo || null, anio: info.anio || null, gnc: !!info.gnc } };
  if (SH.viajes) { p.salud = { estado: SALUD.evaluate(st), viajes: st.trips, casos: st.events.map((e) => ({ t: e.t, tipo: e.tipo, km: e.km, codigos: e.codigos, antes: e.antes })) }; p.viajes = LS.get('viajes:' + car, []); p.motor = LS.get('motor:' + car, null); p.cruces = LS.get('eventos:' + car, []).map((e) => ({ t: e.t, codigo: e.codigo, golpe: !!e.hipotesis })); }
  if (SH.registro) p.registro = recsOf().map((r) => ({ tipo: r.tipo, fecha: r.fecha, km: r.km, costo: r.costo, litros: r.litros, proxKm: r.proxKm, proxFecha: r.proxFecha, origen: r.origen }));
  if (SH.opiniones) p.opiniones = LS.get('opiniones', []).map((o) => ({ t: o.t, v: o.v, que: o.que, voto: o.voto, motivos: o.motivos, numero: o.numero, estado: o.estado }));
  return IA.limpiar(p);
}
const saveSh = () => { SH.on = $('#shOn').checked; SH.viajes = $('#shViajes').checked; SH.registro = $('#shReg').checked; SH.opiniones = $('#shOp').checked; if (SH.on && !SH.desde) SH.desde = new Date().toISOString(); LS.set('compartir', SH); paintCfg(); };
['#shOn', '#shViajes', '#shReg', '#shOp'].forEach((id) => ($(id).onchange = saveSh));
$('#shVer').onclick = () => { const p = $('#shPre'); p.hidden = !p.hidden; p.textContent = JSON.stringify(paquete(), null, 1) || 'Elegí un auto primero.'; };
$('#shSend').onclick = async () => {
  const p = paquete(); if (!p) { $('#shMsg').textContent = 'Elegí un auto primero.'; return; }
  if (!(AI.cfg.url && AI.cfg.codigo)) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(p, null, 1)], { type: 'application/json' })); a.download = 'foxio-datos-' + p.anon.slice(0, 6) + '.json'; document.body.appendChild(a); a.click(); a.remove(); $('#shMsg').textContent = 'Sin servidor configurado: el paquete se descargó en el teléfono y no se mandó a ningún lado.'; return; }
  $('#shMsg').textContent = 'Enviando…';
  try { const r = await fetch(AI.cfg.url.replace(/\/+$/, '') + '/datos', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + AI.cfg.codigo }, body: JSON.stringify(p) }); const j = await r.json().catch(() => ({})); $('#shMsg').textContent = r.ok ? 'Enviado. Gracias.' : 'No se pudo enviar: ' + (j.error || r.status); if (r.ok) { SH.ultimo = Date.now(); LS.set('compartir', SH); } }
  catch (e) { $('#shMsg').textContent = 'No se pudo enviar: sin conexión con el servidor.'; }
};
$('#shDel').onclick = async () => {
  const car = curCar(), anon = SH.anon[car];
  SH.on = false; LS.set('compartir', SH); paintCfg();
  if (!anon || !SH.ultimo || !(AI.cfg.url && AI.cfg.codigo)) { $('#shMsg').textContent = 'Consentimiento retirado. Desde este teléfono no se había enviado nada al servidor.'; return; }
  try { const r = await fetch(AI.cfg.url.replace(/\/+$/, '') + '/datos/' + anon, { method: 'DELETE', headers: { Authorization: 'Bearer ' + AI.cfg.codigo } }); const j = await r.json().catch(() => ({})); $('#shMsg').textContent = r.ok ? 'Consentimiento retirado y datos borrados del servidor (' + (j.borrados || 0) + ' envíos).' : 'Consentimiento retirado, pero el servidor no pudo borrar: ' + (j.error || r.status) + '. Identificador: ' + anon; if (r.ok) { delete SH.anon[car]; LS.set('compartir', SH); } }
  catch (e) { $('#shMsg').textContent = 'Consentimiento retirado, pero no hay conexión con el servidor para borrar lo enviado. Probá de nuevo con señal. Identificador: ' + anon; }
};

// ---- Modo demostración: un auto de ejemplo conectado (simulador) con un año de datos inventados.
// Sirve para recorrer la app como alguien que ya la viene usando. Nada de esto se mezcla con los autos reales ni se comparte.
const DEMO_KEYS = ['salud', 'reg', 'regcfg', 'viajes', 'motor', 'bat', 'odo', 'eventos', 'resumen', 'temas', 'plazos', 'amano'];
function demoSeed() {
  const now = Date.now(), DAY = 86400000, hoy = hoyIso(), d = (n) => REG.iso(now - n * DAY), km0 = 76240, kmEn = (n) => km0 - Math.round(n * 31);
  const st = SALUD.demoState('sano'); st.info = { modelo: 'Chery Tiggo 2 1.5', anio: 2018, km: null, gnc: false, simulado: true }; delete st.escenario;
  LS.set('salud:demo', st);
  const R = [], add = (o) => R.push(REG.normalizar(o, hoy, {}).rec);
  add({ tipo: 'service', fecha: d(340), km: kmEn(340), costo: 310000, lugar: 'Taller Don Pepe', nota: 'Service de los 65.000' });
  add({ tipo: 'vtv', fecha: d(347), km: kmEn(347), costo: 42000 });
  add({ tipo: 'aceite', fecha: d(296), km: kmEn(296), costo: 98000, lugar: 'Lubricentro El Rápido', proxKm: kmEn(296) + 10000 });
  add({ tipo: 'bateria', fecha: d(250), km: kmEn(250), costo: 185000, nota: 'Batería 12x65' });
  add({ tipo: 'gomas', fecha: d(190), km: kmEn(190), costo: 520000, nota: 'Dos cubiertas delanteras' });
  add({ tipo: 'multa', fecha: d(120), costo: 96000, nota: 'Exceso de velocidad' });
  add({ tipo: 'accesorios', fecha: d(64), costo: 24000, nota: 'Escobillas' });
  add({ tipo: 'peaje', fecha: d(20), costo: 7800 });
  add({ tipo: 'odometro', fecha: d(3), km: kmEn(3), origen: 'foto' });
  for (let m = 0; m < 12; m++) {
    add({ tipo: 'seguro', fecha: d(m * 30 + 8), costo: 88000 - m * 2500, proxFecha: m === 0 ? REG.addDays(d(8), 30) : null, nota: 'Cuota mensual' });
    if (m % 2 === 0) add({ tipo: 'patente', fecha: d(m * 30 + 15), costo: 54000 - m * 1500, nota: 'Cuota ARBA' });
    if (m > 0) add({ tipo: 'lavado', fecha: d(m * 31 + 4), costo: 12000 - m * 300 });
    for (const off of [2, 12, 22]) add({ tipo: 'combustible', fecha: d(m * 30 + off), km: kmEn(m * 30 + off), costo: 58000 - m * 1800 + off * 150, litros: 38 + (off % 5), lugar: off === 12 ? 'Shell' : 'YPF', origen: off === 2 ? 'voz' : 'manual' });
  }
  LS.set('reg:demo', R);
  // El auto de ejemplo sigue algunos temas, no todos: así se ve la app de alguien que eligió
  LS.set('temas:demo', ['vtv', 'seguro', 'aceite', 'cubiertas', 'lavado', 'mecanica', 'gastos']); LS.set('plazos:demo', {}); LS.set('amano:demo', { tel: '0800 555 0100', poliza: '12.345.678' });
  const vj = []; for (let i = 0; i < 44; i++) { const t = now - (i * 0.68 + 0.2) * DAY; vj.push({ t: Math.round(t), km: +(6 + ((i * 7) % 23)).toFixed(1), min: 14 + ((i * 5) % 31), golpes: i % 9 === 0 ? 1 : 0, frenadas: i % 6 === 0 ? 1 : 0 }); }
  LS.set('viajes:demo', vj.reverse());
  LS.set('motor:demo', { t: now - 3600000, testigo: false, guardados: [], pendientes: [] });
  LS.set('bat:demo', { t: now - 3600000, v: 14.1, enMarcha: true });
}
function setDemo(on) {
  if (on) { demoSeed(); LS.set('demoOn', true); if (!S.connected && !S.connecting) connect(true); }
  else { LS.set('demoOn', false); for (const k of DEMO_KEYS) { try { localStorage.removeItem(k + ':demo'); } catch (e) {} } if (S.connected && S.demo) disconnect(); }
  HL.eval = null; UI.sig = ''; UI.regSig = ''; paintCarSel(); paintStatus(); homeTick();
}
$('#demoOn').onchange = (ev) => { setDemo(ev.target.checked); $('#dCfg').close(); setView('home'); };
$('#hmFoot').addEventListener('change', (ev) => { if (ev.target.id === 'hmDemo') { setDemo(ev.target.checked); window.scrollTo(0, 0); } });

// ---- Versión nueva: la app la carga sola. Mira al abrir y cada vez que vuelve a estar a la vista.
// No recarga con un adaptador real conectado ni con una ventana abierta, para no cortar un viaje ni perder lo que se está cargando.
let updT = 0;
async function checkUpdate() {
  if (location.protocol !== 'https:' || Date.now() - updT < 60000 || !navigator.onLine) return; updT = Date.now();
  try {
    const m = (await (await fetch('./index.html?v=' + Date.now(), { cache: 'no-store' })).text()).match(/const APP_VERSION = '([^']+)'/);
    if (!m || m[1] === APP_VERSION) return;
    if ((S.connected && !S.demo) || S.connecting || document.querySelector('dialog[open]')) { updT = 0; return; }
    if (sessionStorage.getItem('upd') === m[1]) return; // ya se intentó con esta versión: no entrar en un ciclo
    sessionStorage.setItem('upd', m[1]);
    try { const r = await navigator.serviceWorker.getRegistration(); if (r) await r.update(); } catch (e) {}
    location.reload();
  } catch (e) {}
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
setTimeout(checkUpdate, 2500); setInterval(checkUpdate, 300000);
if (DEMO.on) setTimeout(() => { if (!S.connected && !S.connecting) connect(true); }, 1200); // al reabrir la app en modo demostración
setView('home');
