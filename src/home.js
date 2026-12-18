// ---------- Inicio, Registro y Ajustes (se inserta dentro de app.js; lógica en reg.js e ia.js) ----------
const ICON = {
  ok: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', warn: '<path d="M12 4 2.5 20h19L12 4z"/><path d="M12 10v4.5M12 17.3v.2"/>', q: '<path d="M9 9.5a3 3 0 1 1 4.2 2.7c-.8.4-1.2 1-1.2 1.8M12 17.3v.2"/>',
  motor: '<path d="M7 9h7l2 2h2v2h2v4h-2v1h-4l-2 2H8l-2-2H4v-5h2z"/><path d="M9 9V6h4v3M8 6h6"/>',
  salud: '<path d="M3 12h4l2-5 4 10 2-5h6"/>', bat: '<rect x="3" y="8" width="18" height="11" rx="2"/><path d="M7 8V5.5h3V8M14 8V5.5h3V8M6.5 13.5h3M15 13.5h3M16.5 12v3"/>',
  llave: '<path d="M14.5 6.5a4 4 0 0 0-5.3 5.3L4 17v3h3l5.2-5.2a4 4 0 0 0 5.3-5.3L15 12l-3-3 2.5-2.5z"/>', plata: '<circle cx="12" cy="12" r="8.5"/><path d="M14.5 9.3c-.5-.8-1.4-1.2-2.5-1.2-1.5 0-2.6.8-2.6 2 0 2.8 5.3 1.2 5.3 4 0 1.200-1.2 2-2.700 2-1.200 0-2.200-.5-2.700-1.400M12 6.300v1.800M12 16.100v1.800"/>',
  ruta: '<path d="M8 20 10 4M16 20 14 4M12 6v2M12 11v2M12 16v2"/>', mic: '<rect x="9" y="3.500" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/>',
  cam: '<path d="M4 8h3.500l1.500-2h6l1.500 2H20v11H4z"/><circle cx="12" cy="13.200" r="3.300"/>', mas: '<path d="M12 5v14M5 12h14"/>', tablero: '<path d="M4 16a8 8 0 1 1 16 0"/><path d="M12 16l4-5M4 16h16"/>'
};
const ic = (k) => '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + ICON[k] + '</svg>';
const pesos = (n) => '$ ' + REG.miles(n || 0);
const hoyIso = () => REG.iso(Date.now());
const hace = (t) => { if (!t) return ''; const d = Math.floor((Date.now() - t) / 86400000), h = Math.floor((Date.now() - t) / 3600000); return h < 1 ? 'recién' : h < 24 && new Date(t).getDate() === new Date().getDate() ? 'hoy' : d <= 1 ? 'ayer' : 'hace ' + d + ' días'; };
const fechaAr = (s) => (s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '');

// Auto que se está mirando: el conectado, o el último elegido
const DEMO = { get on() { return LS.get('demoOn', false); } };
const curCar = () => (DEMO.on ? 'demo' : S.connected && S.demo ? 'simulador' : hlVin() || null);
const carLS = (p, d) => { const c = curCar(); return c ? LS.get(p + ':' + c, d) : d; };
const carSet = (p, v) => { const c = curCar(); if (c) LS.set(p + ':' + c, v); };
const recsOf = () => carLS('reg', []);
const regCfg = () => carLS('regcfg', {});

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
  const l = LS.get('viajes:' + key, []); l.push({ t: se.id, km: v.km, min: v.min, golpes: v.conAcc ? v.golpes : null, frenadas: v.frenadas }); LS.set('viajes:' + key, l.slice(-300));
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
    vencimientos: REG.vencimientos(recs, regCfg(), hoy, k ? k.km : null).map((v) => ({ tipo: v.tipo, nombre: v.nombre, estado: v.estado, texto: v.texto })),
    registros: recs.length,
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
  if (!IA.lista(AI.cfg)) { if (manual) openCfg(); return; }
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
  const cache = car ? LS.get('resumen:' + car, null) : null, useIA = !!(cache && cache.firma === f && IA.revisar(cache.res).ok);
  const sig = f + '|' + (car || '') + '|' + (useIA ? cache.t : 'f') + '|' + AI.busy + AI.err + '|' + JSON.stringify([ctx.gastos, ctx.viajes_30_dias, ctx.bateria, ctx.vencimientos, ctx.auto, IA.lista(AI.cfg), S.connected]);
  if (!force && sig === UI.sig) return; UI.sig = sig;
  const txt = useIA ? cache.res : IA.fijo(ctx);
  $('#hmSem').dataset.e = sm.estado;
  $('#hmLuz').innerHTML = ic(sm.estado === 'verde' ? 'ok' : sm.estado === 'gris' ? 'q' : 'warn');
  $('#hmTit').textContent = { rojo: 'Hay algo para revisar pronto', amarillo: 'Hay avisos para mirar', verde: 'Sin avisos por ahora', gris: 'Todavía no conozco tu auto' }[sm.estado];
  // Una sola frase: lo más importante. El resto está en "Ver más".
  const av = sm.rojo.concat(sm.amarillo);
  $('#hmLead').textContent = !car ? 'Elegí o creá tu auto para empezar.' : av.length ? av[0] + (av.length > 1 ? ' Y ' + (av.length - 1) + (av.length === 2 ? ' aviso más.' : ' avisos más.') : '') : sm.estado === 'gris' ? 'Conectá el adaptador y salí a andar.' : 'No quiere decir que esté sano: sólo que nada cambió.';
  $('#hmFoot').innerHTML = (car === 'demo' ? '<span>Auto de ejemplo, datos inventados</span> · ' : car ? '<button data-q="auto">' + esc(ctx.auto.nombre) + (ctx.conectado_ahora ? ', conectado' : '') + '</button> · ' : '') + '<button data-q="cfg">Ajustes</button>' +
    '<label class="sw"><input type="checkbox" role="switch" id="hmDemo"' + (DEMO.on ? ' checked' : '') + '><i></i>Modo demostración</label>';
  const voto = cache && useIA ? cache.voto : 0;
  $('#hmTxt').innerHTML = (useIA ? '<h3>' + esc(txt.titular) + '</h3>' : '') + txt.parrafos.map((p) => '<p>' + esc(p) + '</p>').join('') +
    (txt.que_hacer && txt.que_hacer.length ? '<ul>' + txt.que_hacer.map((p) => '<li>' + esc(p) + '</li>').join('') + '</ul>' : '') +
    (txt.hipotesis || []).map((p) => '<p class="hip"><b>Hipótesis, no comprobada.</b> ' + esc(p) + '</p>').join('') +
    '<div class="src"><span>' + (AI.busy ? 'La IA está escribiendo…' : useIA ? 'Escrito por IA, ' + hace(cache.t) + '. Puede tener errores.' : '') + '</span>' +
    (AI.busy ? '' : '<button data-hm="ia">' + (IA.lista(AI.cfg) ? (useIA ? 'Volver a escribir' : 'Explicámelo con IA') : 'Configurar IA') + '</button>') +
    (useIA ? '<button data-hm="up" aria-pressed="' + (voto === 1) + '" aria-label="Me sirvió">Me sirvió</button><button data-hm="down" aria-pressed="' + (voto === -1) + '" aria-label="No me sirvió">No me sirvió</button>' : '') + '</div>' +
    (AI.err ? '<p class="note">' + esc(AI.err) + '</p>' : '');
  // Tarjetas
  const m = ctx.motor, nCod = m.guardados.length + m.pendientes.length, s = ctx.salud.numeros, mal = s.filter((n) => n.estado === 'cambió' || n.estado === 'fuera de rango'), apr = s.every((n) => n.estado === 'aprendiendo' || n.estado === 'sin datos');
  const v0 = ctx.vencimientos.find((v) => v.estado !== 'sin registro') || ctx.vencimientos[0], g = REG.gastos(recsOf(), ctx.hoy, 6), bat = ctx.bateria;
  const dias = Array(30).fill(0); for (const x of carLS('viajes', [])) { const d = 29 - Math.floor((Date.now() - x.t) / 86400000); if (d >= 0 && d < 30) dias[d] += x.km; }
  const card = (k, s2, icon, hd, b, small, extra) => '<button class="card" data-card="' + k + '" data-s="' + s2 + '"><span class="hd">' + ic(icon) + esc(hd) + '</span><b>' + esc(b) + '</b><small>' + esc(small) + '</small>' + (extra || '') + '</button>';
  $('#hmCards').innerHTML =
    card('motor', !m.leido ? '' : m.testigo || m.guardados.length ? 'err' : m.pendientes.length ? 'warn' : 'ok', 'motor', 'Motor', !m.leido ? 'Sin leer' : nCod ? nCod + (nCod === 1 ? ' código' : ' códigos') : 'Sin códigos', !m.leido ? 'Conectá el adaptador para leer el testigo y los códigos.' : (m.testigo ? 'Testigo encendido. ' : '') + 'Leído ' + hace(carLS('motor', {}).t) + '.') +
    card('salud', mal.length ? 'warn' : apr ? '' : 'ok', 'salud', 'Salud del auto', mal.length ? mal.length + (mal.length === 1 ? ' aviso' : ' avisos') : apr ? 'Aprendiendo' : 'Sin cambios', mal.length ? mal.map((n) => n.nombre).join(', ') + '.' : ctx.salud.viajes + ' viajes analizados. Avisa cambios, no predice fallas.') +
    card('bat', bat && bat.volt < 11.8 ? 'warn' : bat ? 'ok' : '', 'bat', 'Batería', bat ? String(bat.volt).replace('.', ',') + ' V' : 'Sin dato', bat ? (bat.con_motor_en_marcha ? 'Con el motor en marcha, ' : 'Con el motor parado, ') + hace(carLS('bat', {}).t) + '.' : 'Se lee al conectar el adaptador.') +
    card('venc', !v0 ? '' : v0.estado === 'vencido' ? 'err' : v0.estado === 'pronto' ? 'warn' : v0.estado === 'ok' ? 'ok' : '', 'llave', 'Próximo vencimiento', v0 ? v0.nombre : 'Nada cargado', v0 ? v0.texto.charAt(0).toUpperCase() + v0.texto.slice(1) + (v0.texto.endsWith('.') ? '' : '.') : 'Cargá el aceite, la VTV o el seguro y la app te avisa.') +
    card('gastos', '', 'plata', 'Gastos de este mes', pesos(g.mesActual), 'Últimos 6 meses: ' + pesos(g.total) + '.', bars(g.porMes.map((x) => x.total), 5)) +
    card('viajes', '', 'ruta', 'Viajes, 30 días', ctx.viajes_30_dias.cantidad + (ctx.viajes_30_dias.cantidad === 1 ? ' viaje' : ' viajes'), ctx.viajes_30_dias.km + ' km con la app conectada.', bars(dias, -1));
  $('#hmQuick').innerHTML = !car ? '<button class="pri" data-q="auto">Elegir o crear mi auto</button>' : '<button class="pri" data-q="voz">' + ic('mas') + 'Registrar algo</button>';
}
const quickHtml = () => '<button class="pri" data-q="voz">' + ic('mic') + 'Contar algo</button><button data-q="ticket">' + ic('cam') + 'Foto de un ticket</button><button data-q="tablero">' + ic('tablero') + 'Foto del tablero</button><button data-q="mano">' + ic('mas') + 'Cargar a mano</button>';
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
  if (k === 'salud') openHealth(); else if (k === 'venc' || k === 'gastos') setView('reg'); else { setView('capo'); if (k === 'motor' && S.connected) showCodes(); }
});
function quick(ev) {
  const b = ev.target.closest('[data-q]'); if (!b) return;
  const q = b.dataset.q;
  if (q === 'auto') return openCars(false);
  if (q === 'cfg') return openCfg();
  if (!curCar()) return openCars(false);
  if (q === 'voz') openVoz(); else if (q === 'mano') openRec(null); else pedirFoto(q);
}
$('#hmSem').addEventListener('click', () => { $('#hmMore').open = !$('#hmMore').open; }); // tocar el semáforo abre el detalle
$('#hmQuick').addEventListener('click', quick); $('#rgQuick').addEventListener('click', quick); $('#hmFoot').addEventListener('click', quick);

// ---- Registro
function paintReg(force) {
  const car = curCar(), recs = recsOf(), hoy = hoyIso(), k = kmNow(), fil = $('#rgFil').value;
  const sig = JSON.stringify([car, recs, regCfg(), hoy, k, fil]);
  if (!force && sig === UI.regSig) return; UI.regSig = sig;
  $('#rgCar').textContent = !car ? 'Elegí o creá tu auto para empezar a registrar.' : (car === 'simulador' ? 'Simulador' : carName(car)) + (car === 'demo' ? ' (modo demostración: todo lo que ves acá es inventado)' : '') + (k ? ' · ' + (k.estimado ? 'unos ' : '') + REG.miles(k.km) + ' km' + (k.estimado ? ' (última lectura ' + REG.miles(k.base) + ' km más ' + REG.miles(k.sumado) + ' km de viajes con la app conectada: puede ser más)' : '') : ' · no sé el kilometraje: cargalo a mano o con una foto del tablero');
  $('#rgQuick').innerHTML = car ? quickHtml() : '<button class="pri" data-q="auto">Elegir o crear mi auto</button>';
  const due = REG.vencimientos(recs, regCfg(), hoy, k ? k.km : null);
  $('#rgDue').innerHTML = due.length ? due.map((d) => '<li data-e="' + d.estado + '"><span class="dot"></span><div><b>' + esc(d.nombre) + '</b><br><span class="mute">' + esc(d.texto.charAt(0).toUpperCase() + d.texto.slice(1)) + (d.ultimo ? ' · última vez ' + fechaAr(d.ultimo) : '') + '</span></div><button data-done="' + d.tipo + '">Lo hice</button></li>').join('') : '<li><div class="mute">Todavía no hay vencimientos. Cargá una entrada (aceite, VTV, seguro) y la app te avisa cuando se acerque la próxima.</div></li>';
  const g = REG.gastos(recs, hoy, 12);
  $('#rgTot').innerHTML = '<div><b>' + pesos(g.mesActual) + '</b><span>este mes</span></div><div><b>' + pesos(g.total) + '</b><span>últimos 12 meses</span></div>' + (g.litros ? '<div><b>' + REG.miles(g.litros) + ' l</b><span>de combustible</span></div>' : '');
  const mx = Math.max(1, ...g.porMes.map((x) => x.total)), MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  $('#rgChart').innerHTML = g.total ? '<svg class="chart" viewBox="0 0 360 150" role="img" aria-label="Gastos por mes, últimos 12 meses">' + g.porMes.map((x, i) => { const h = (x.total / mx) * 110; return '<rect x="' + (i * 30 + 4) + '" y="' + (122 - h).toFixed(1) + '" width="22" height="' + Math.max(1, h).toFixed(1) + '" rx="3" fill="' + (i === 11 ? 'var(--acc)' : '#3a4651') + '"><title>' + x.mes + ': ' + pesos(x.total) + '</title></rect><text x="' + (i * 30 + 15) + '" y="140" text-anchor="middle" font-size="10" fill="#8e9aa6">' + MES[+x.mes.slice(5) - 1] + '</text>'; }).join('') + '</svg>' : '<p class="mute">Todavía no hay gastos cargados.</p>';
  $('#rgRub').innerHTML = g.rubros.map((r) => '<div class="rub"><span>' + esc(r.nombre) + '</span><i style="width:' + ((r.total / g.rubros[0].total) * 100).toFixed(1) + '%"></i><b>' + pesos(r.total) + '</b></div>').join('');
  const list = recs.filter((r) => !fil || (REG.TIPOS[r.tipo] || {}).grupo === fil).sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0));
  $('#rgList').innerHTML = list.length ? '<ul class="sess">' + list.map((r) => '<li><div><b>' + esc((REG.TIPOS[r.tipo] || {}).n || r.tipo) + '</b> · ' + fechaAr(r.fecha) + (r.costo ? ' · ' + pesos(r.costo) : '') + '<br><span class="mute">' + esc([r.km != null ? REG.miles(r.km) + ' km' : '', r.litros ? String(r.litros).replace('.', ',') + ' l' : '', r.lugar, r.nota, r.foto ? 'con foto' : ''].filter(Boolean).join(' · ')) + '</span></div><button class="ghost" data-edit="' + esc(r.id) + '">Ver</button></li>').join('') + '</ul>' : '<p class="mute">Sin entradas.</p>';
}
$('#rgFil').onchange = () => paintReg(true);
$('#rgDue').addEventListener('click', (ev) => { const b = ev.target.closest('[data-done]'); if (b) openRec({ tipo: b.dataset.done, fecha: hoyIso(), km: (kmNow() || {}).km }); });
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
const aB64 = (blob) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = () => rej(fr.error); fr.readAsDataURL(blob); });

// Formulario de una entrada. Sirve para cargar a mano, para editar y para confirmar lo que entendió la IA.
const RC = { cola: [], i: 0, edit: null, foto: null, origen: 'manual' };
$('#recTipo').innerHTML = ['mant', 'tramite', 'gasto', 'dato'].map((gr) => '<optgroup label="' + { mant: 'Mantenimiento', tramite: 'Trámites e impuestos', gasto: 'Gastos de uso', dato: 'Datos' }[gr] + '">' + REG.KEYS.filter((k) => REG.TIPOS[k].grupo === gr).map((k) => '<option value="' + k + '">' + REG.TIPOS[k].n + '</option>').join('') + '</optgroup>').join('');
function recTipoChange() {
  const t = $('#recTipo').value, iv = REG.intervalo(t, regCfg());
  $('#recLitL').hidden = t !== 'combustible'; $('#recProx').hidden = t === 'odometro' || t === 'combustible' || t === 'multa' || t === 'peaje';
  $('#recRstL').hidden = !!RC.edit || !REG.REINICIA.has(t); $('#recRst').checked = REG.REINICIA.has(t);
  $('#recPNote').textContent = $('#recProx').hidden ? '' : iv.km || iv.dias ? 'Si lo dejás vacío, la app avisa ' + [iv.km ? 'a los ' + REG.miles(iv.km) + ' km' : '', iv.dias ? (iv.dias % 365 === 0 ? 'en ' + iv.dias / 365 + (iv.dias === 365 ? ' año' : ' años') : 'a los ' + iv.dias + ' días') : ''].filter(Boolean).join(' o ') + ' (valor típico, se ajusta en "Cada cuánto avisar").' : 'Si querés un aviso, poné cuándo toca la próxima.';
}
$('#recTipo').onchange = recTipoChange;
// item: entrada (o borrador). opt: { edit, dudas, cola, foto, origen, comentario }
function openRec(item, opt = {}) {
  if (!curCar()) return openCars(false);
  RC.cola = opt.cola || [item || { tipo: 'aceite', fecha: hoyIso() }]; RC.i = 0; RC.edit = opt.edit ? item : null; RC.foto = opt.foto || null; RC.origen = opt.origen || 'manual'; RC.comentario = opt.comentario || '';
  showRec(); if (!$('#dRec').open) $('#dRec').showModal();
}
async function showRec() {
  const r = RC.cola[RC.i], ia = RC.origen !== 'manual' && !RC.edit;
  const n = REG.normalizar(Object.assign({}, r, { proxKm: r.proxKm, proxFecha: r.proxFecha }), hoyIso(), {}); // sin intervalos: no inventar vencimientos en el formulario
  $('#recTit').textContent = RC.edit ? 'Entrada' : ia ? 'Esto entendí' + (RC.cola.length > 1 ? ' (' + (RC.i + 1) + ' de ' + RC.cola.length + ')' : '') : 'Nueva entrada';
  $('#recIntro').textContent = ia ? 'Revisalo y corregí lo que haga falta antes de guardar. La lectura automática puede equivocarse.' : '';
  const dud = n.dudas.concat(RC.comentario ? [RC.comentario] : []);
  $('#recDud').hidden = !(ia && dud.length); $('#recDud').innerHTML = 'Para revisar:<ul>' + dud.map((d) => '<li>' + esc(d) + '</li>').join('') + '</ul>';
  $('#recTipo').value = n.rec.tipo; $('#recFecha').value = n.rec.fecha; $('#recFecha').max = hoyIso();
  $('#recKm').value = n.rec.km != null ? n.rec.km : ''; $('#recCosto').value = n.rec.costo != null ? String(n.rec.costo).replace('.', ',') : ''; $('#recLitros').value = n.rec.litros != null ? String(n.rec.litros).replace('.', ',') : '';
  $('#recLugar').value = n.rec.lugar; $('#recNota').value = n.rec.nota;
  $('#recPKm').value = r.proxKm != null && !r.proxAuto ? r.proxKm : ''; $('#recPFecha').value = r.proxFecha && !r.proxAuto ? r.proxFecha : '';
  $('#recErr').textContent = ''; $('#recDel').hidden = !RC.edit; $('#recSkip').hidden = !(ia && RC.cola.length > 1);
  recTipoChange();
  const fid = RC.edit ? RC.edit.foto : null, blob = RC.foto || (fid ? await fotoGet(fid).catch(() => null) : null);
  $('#recFoto').innerHTML = blob ? '<img alt="Foto guardada con la entrada" src="' + URL.createObjectURL(blob) + '">' : '';
}
function nextRec() { RC.i++; if (RC.i < RC.cola.length) showRec(); else { $('#dRec').close(); } UI.regSig = ''; UI.sig = ''; homeTick(); }
$('#recSkip').onclick = nextRec;
$('#recSave').onclick = async () => {
  const car = curCar(), t = $('#recTipo').value;
  const raw = { id: RC.edit ? RC.edit.id : undefined, tipo: t, fecha: $('#recFecha').value, km: $('#recKm').value, costo: $('#recCosto').value, litros: t === 'combustible' ? $('#recLitros').value : null, lugar: $('#recLugar').value, nota: $('#recNota').value,
    proxKm: $('#recProx').hidden ? null : $('#recPKm').value, proxFecha: $('#recProx').hidden ? null : $('#recPFecha').value, origen: RC.edit ? RC.edit.origen : RC.origen, foto: RC.edit ? RC.edit.foto : null };
  const n = REG.normalizar(raw, hoyIso(), regCfg());
  if (!$('#recFecha').value) n.errores.push('Falta la fecha.');
  if (n.errores.length) { $('#recErr').textContent = n.errores.join(' '); return; }
  if (RC.foto && !RC.edit) { try { const id = 'f' + n.rec.id; await fotoPut(id, RC.foto); n.rec.foto = id; } catch (e) {} }
  const recs = recsOf().filter((x) => x.id !== n.rec.id); recs.push(n.rec); carSet('reg', recs);
  if (!RC.edit && REG.REINICIA.has(t) && $('#recRst').checked && car !== 'simulador') {
    const st = hlLoad(car); SALUD.addEvent(st, { t: Date.parse(n.rec.fecha + 'T12:00:00'), tipo: REG.TIPOS[t].n, texto: n.rec.nota, km: n.rec.km, codigos: (carLS('motor', {}).guardados || []).map((c) => c.codigo) }); LS.set(hlKey(car), st); HL.eval = null;
  }
  $('#rgMsg').textContent = 'Guardado: ' + REG.TIPOS[t].n.toLowerCase() + ' del ' + fechaAr(n.rec.fecha) + '.';
  nextRec();
};
$('#recDel').onclick = () => {
  const b = $('#recDel'); if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tocá de nuevo para borrar'; return; }
  b.dataset.sure = ''; b.textContent = 'Borrar';
  if (RC.edit.foto) fotoDel(RC.edit.foto);
  carSet('reg', recsOf().filter((x) => x.id !== RC.edit.id)); $('#dRec').close(); UI.regSig = ''; UI.sig = ''; homeTick();
};
$('#dRec').addEventListener('close', () => { $('#recDel').dataset.sure = ''; $('#recDel').textContent = 'Borrar'; });

// Voz y texto. El dictado lo hace Chrome (Web Speech); Claude convierte el texto en entradas.
const SRx = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec0 = null, vozBase = '';
function openVoz() { $('#vozTxt').value = ''; $('#vozMsg').textContent = SRx ? '' : 'Este navegador no tiene dictado: escribilo.'; $('#micBtn').hidden = !SRx; $('#dVoz').showModal(); }
function micStop() { if (rec0) { try { rec0.stop(); } catch (e) {} } }
$('#micBtn').onclick = () => {
  if (rec0) return micStop();
  try {
    rec0 = new SRx(); rec0.lang = 'es-AR'; rec0.interimResults = true; rec0.continuous = true; vozBase = $('#vozTxt').value ? $('#vozTxt').value + ' ' : '';
    rec0.onresult = (e) => { let s = ''; for (const r of e.results) s += r[0].transcript; $('#vozTxt').value = vozBase + s; };
    rec0.onerror = (e) => { $('#vozMsg').textContent = e.error === 'not-allowed' ? 'Falta el permiso del micrófono.' : e.error === 'network' ? 'El dictado necesita conexión.' : 'No pude escuchar (' + e.error + ').'; };
    rec0.onend = () => { rec0 = null; $('#micBtn').setAttribute('aria-pressed', 'false'); $('#micBtn').textContent = 'Hablar'; };
    rec0.start(); $('#micBtn').setAttribute('aria-pressed', 'true'); $('#micBtn').textContent = 'Escuchando… tocá para cortar'; $('#vozMsg').textContent = '';
  } catch (e) { rec0 = null; $('#vozMsg').textContent = 'No pude usar el micrófono: ' + e.message; }
};
$('#dVoz').addEventListener('close', micStop);
$('#vozTicket').onclick = () => { $('#dVoz').close(); pedirFoto('ticket'); };
$('#vozTab').onclick = () => { $('#dVoz').close(); pedirFoto('tablero'); };
$('#vozMan').onclick = () => { const t = $('#vozTxt').value.trim(); $('#dVoz').close(); openRec({ tipo: 'otro', fecha: hoyIso(), nota: t }); };
$('#vozGo').onclick = async () => {
  micStop(); const t = $('#vozTxt').value.trim(); if (!t) { $('#vozMsg').textContent = 'Decí o escribí algo primero.'; return; }
  if (!IA.lista(AI.cfg)) { $('#vozMsg').textContent = 'Para interpretarlo hace falta la IA (Ajustes). Mientras tanto podés cargarlo a mano.'; return; }
  $('#vozMsg').textContent = 'Interpretando…'; $('#vozGo').disabled = true;
  try { const out = await IA.llamar(AI.cfg, IA.pedidoTexto(t, hoyIso(), REG.TIPOS)); $('#dVoz').close(); recibirIA(out, 'voz', null); }
  catch (e) { $('#vozMsg').textContent = e.message + ' Podés cargarlo a mano.'; }
  $('#vozGo').disabled = false;
};
// Foto de un ticket o del tablero
let fotoPista = 'ticket';
function pedirFoto(p) { fotoPista = p; if (!IA.lista(AI.cfg)) { $('#rgMsg').textContent = 'Para leer fotos hace falta la IA (Ajustes). Podés cargarlo a mano.'; if (UI.view !== 'reg') setView('reg'); return; } $('#fotoIn').value = ''; $('#fotoIn').click(); }
$('#fotoIn').onchange = async (ev) => {
  const f = ev.target.files && ev.target.files[0]; if (!f) return;
  $('#busyTxt').textContent = 'Leyendo la foto…'; $('#dBusy').showModal();
  try {
    const envio = await achicar(f, 1568, 0.85), guardar = await achicar(f, 1024, 0.6);
    const out = await IA.llamar(AI.cfg, IA.pedidoFoto(await aB64(envio), 'image/jpeg', hoyIso(), REG.TIPOS, fotoPista));
    $('#dBusy').close(); recibirIA(out, 'foto', guardar);
  } catch (e) { $('#dBusy').close(); $('#rgMsg').textContent = e.message + ' Podés cargarlo a mano.'; if (UI.view !== 'reg') setView('reg'); }
};
function recibirIA(out, origen, foto) {
  const ent = (out && Array.isArray(out.entradas) ? out.entradas : []).slice(0, 8);
  if (!ent.length) { $('#rgMsg').textContent = (out && out.comentario ? out.comentario + ' ' : 'No encontré nada para registrar. ') + 'Podés cargarlo a mano.'; if (UI.view !== 'reg') setView('reg'); return; }
  openRec(null, { cola: ent.map((e) => Object.assign({}, e, { fecha: e.fecha || hoyIso() })), origen, foto, comentario: out.comentario || '' });
}

// Intervalos de aviso
function openIv() {
  const cfg = regCfg(), ks = REG.KEYS.filter((k) => REG.TIPOS[k].grupo === 'mant' || REG.TIPOS[k].grupo === 'tramite');
  $('#ivList').innerHTML = '<b></b><b class="mute">cada km</b><b class="mute">cada días</b><b class="mute">avisar</b>' + ks.map((k) => { const iv = REG.intervalo(k, cfg); return '<span>' + REG.TIPOS[k].n + '</span><input type="number" min="0" step="500" data-iv="' + k + '" data-f="km" value="' + (iv.km || '') + '" aria-label="' + REG.TIPOS[k].n + ', cada cuántos km"><input type="number" min="0" data-iv="' + k + '" data-f="dias" value="' + (iv.dias || '') + '" aria-label="' + REG.TIPOS[k].n + ', cada cuántos días"><input type="checkbox" data-iv="' + k + '" data-f="avisar"' + (iv.avisar ? ' checked' : '') + ' aria-label="Avisar ' + REG.TIPOS[k].n + '">'; }).join('');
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
  UI.regSig = ''; UI.sig = '';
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
function openCfg() { $('#iaMsg').textContent = ''; $('#shMsg').textContent = ''; $('#iaPre').hidden = true; $('#shPre').hidden = true; paintCfg(); if (!$('#dCfg').open) $('#dCfg').showModal(); }
$('#bCfg').onclick = openCfg;
$$('[name=iaModo]').forEach((r) => (r.onchange = () => { $('#iaSrv').hidden = r.value !== 'servidor'; $('#iaKey').hidden = r.value !== 'clave'; }));
function saveIa() {
  AI.cfg.modo = ($$('[name=iaModo]').find((r) => r.checked) || {}).value || 'no';
  AI.cfg.url = $('#iaUrl').value.trim(); if ($('#iaCod').value.trim()) AI.cfg.codigo = $('#iaCod').value.trim(); if ($('#iaClave').value.trim()) AI.cfg.clave = $('#iaClave').value.trim();
  AI.cfg.auto = $('#iaAuto').checked; LS.set('ia', AI.cfg); AI.err = ''; UI.sig = ''; paintCfg();
  $('#iaMsg').textContent = AI.cfg.modo === 'no' ? 'Guardado: sin IA.' : IA.lista(AI.cfg) ? 'Guardado.' : 'Falta ' + (AI.cfg.modo === 'servidor' ? 'la dirección o el código.' : 'la clave.');
}
$('#iaSave').onclick = saveIa;
$('#iaForget').onclick = () => { AI.cfg.codigo = ''; AI.cfg.clave = ''; AI.cfg.modo = 'no'; LS.set('ia', AI.cfg); UI.sig = ''; paintCfg(); $('#iaMsg').textContent = 'Listo: no queda ninguna clave ni código en este dispositivo.'; };
$('#iaVer').onclick = () => { const p = $('#iaPre'); p.hidden = !p.hidden; p.textContent = JSON.stringify(IA.limpiar(armarContexto()), null, 1); };
$('#iaTest').onclick = async () => {
  saveIa(); if (!IA.lista(AI.cfg)) return;
  $('#iaMsg').textContent = 'Probando…';
  try { const out = await IA.llamar(AI.cfg, IA.pedidoTexto('ayer lavé el auto, 8 mil pesos', hoyIso(), REG.TIPOS)); $('#iaMsg').textContent = out && out.entradas && out.entradas[0] && out.entradas[0].tipo === 'lavado' ? 'Funciona: la IA entendió la frase de prueba.' : 'La IA contestó, pero no como esperaba: ' + JSON.stringify(out).slice(0, 200); }
  catch (e) { $('#iaMsg').textContent = e.message; }
};
// Paquete para compartir: datos del auto, sin identificadores, sólo lo que el usuario tildó
function paquete() {
  const car = curCar(); if (!car || car === 'simulador' || car === 'demo') return null;
  if (!SH.anon[car]) { const a = new Uint8Array(12); crypto.getRandomValues(a); SH.anon[car] = [...a].map((x) => x.toString(16).padStart(2, '0')).join(''); LS.set('compartir', SH); }
  const st = hlLoad(car), info = st.info || {}, p = { app: 'Foxio Car Diagnostics', version: APP_VERSION, instrucciones_ia: IA.PROMPT_V, anon: SH.anon[car], consentimiento: true, creado: new Date().toISOString(), auto: { modelo: info.modelo || null, anio: info.anio || null, gnc: !!info.gnc } };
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
const DEMO_KEYS = ['salud', 'reg', 'regcfg', 'viajes', 'motor', 'bat', 'odo', 'eventos', 'resumen'];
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
