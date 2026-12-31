// ---------- App nativa (carpeta android/) ----------
// window.Foxio lo pone la app Android. En Chrome no existe y nada de esto corre, salvo la copia de datos.
const NAT = window.Foxio || null, NQ = { n: 0, p: new Map(), t: null, imp: false };
const natPedir = (f, ...a) => new Promise((res, rej) => { const id = ++NQ.n; NQ.p.set(id, { res, rej }); f(id, ...a); });
window.__natRes = (id, ok, v) => { const p = NQ.p.get(id); if (!p) return; NQ.p.delete(id); if (ok) p.res(v); else p.rej(new Error(v || 'no se pudo')); };
window.__natDatos = (s) => { if (NQ.t && NQ.t.onData) NQ.t.onData(s); };
window.__natCorte = () => { if (NQ.t && NQ.t.onDrop) NQ.t.onDrop(); };
const natAdaptador = () => { try { return JSON.parse(NAT.adaptador() || 'null'); } catch (e) { return null; } };
async function natTransport(todos, known) {
  const dev = known || JSON.parse(await natPedir((id) => NAT.elegir(id, !!todos)));
  const t = { name: dev.name, dev, onData: null, onDrop: null };
  t.open = () => natPedir((id) => NAT.abrir(id));
  t.write = (s) => natPedir((id) => NAT.escribir(id, s));
  t.close = () => { t.onDrop = null; if (NQ.t === t) NQ.t = null; NAT.cerrar(); };
  NQ.t = t;
  try { await t.open(); } catch (e) { NQ.t = null; throw e; }
  return t;
}
// Qué pide el grabador cuando la app no está a la vista: lo mismo que esta pantalla, agrupado igual.
function natPlan() {
  const l = [...S.supported].filter((p) => { const e = OBD.byPid.get(p); return p < 0x100 && !(e && (e.st || e.custom)); });
  const rap = ['0C', '0D', '0B', '10', '11', '04', '06', '07', '05', '0F', '42', '44'], esRap = (p) => rap.includes(ID(p)) || S.fav.has(ID(p));
  const grupos = (x) => {
    const out = [], ag = x.filter((p) => S.batch > 1 && (OBD.byPid.get(p) || {}).b);
    for (let i = 0; i < ag.length; i += S.batch) out.push('01' + ag.slice(i, i + S.batch).map(H).join(''));
    return out.concat(x.filter((p) => !ag.includes(p)).map((p) => '01' + H(p)));
  };
  return { rapidos: grupos(l.filter(esRap)), lentos: grupos(l.filter((p) => !esRap(p))) };
}
// La app dejó de estar a la vista: el adaptador pasa al grabador. No es un corte, no hay que reintentar.
function natRelevo() {
  if (NQ.t) { NQ.t.onDrop = null; NQ.t = null; }
  if (S.demo || !S.t) return;
  S.running = false; S.connected = false; S.t = null; endSession(); paintConn();
}
window.__natVista = (si) => { if (si) { AU.t = 0; AU.n = 0; natImportar(); setTimeout(natImportar, 4000); autoConnect(); } else natRelevo(); };
window.__natAtras = () => { const d = [...document.querySelectorAll('dialog[open]')].pop(); if (d) { d.close(); return true; } if (UI.view !== 'home') { setView('home'); return true; } return false; };

// Convierte lo grabado sin la pantalla en las mismas filas que guarda esta app, con el mismo código.
function natLeer(txt) {
  const l = txt.split('\n'); let cab; try { cab = JSON.parse(l[0]); } catch (e) { return null; }
  let proto = '6', vin = null; const rows = [];
  for (const x of l.slice(1)) {
    const [ts, cmd, r] = x.split('\t'), t = +ts; if (!t || r == null) continue;
    const resp = r.replace(/\|/g, '\n');
    if (cmd === 'ATDPN') { const d = resp.trim().replace(/^A/i, ''); if (/^[0-9A-C]$/i.test(d)) proto = d; continue; }
    const pr = OBD.parse(resp, proto);
    if (cmd === '0902' || cmd === '22F190') { const v = OBD.vin(pr); if (v && VIN_RE.test(v)) vin = v; continue; }
    if (!/^01/.test(cmd)) continue;
    const pids = OBD.hexToBytes(cmd.slice(2)), d = pr.ecus[OBD.mainEcu(pr)], m = d ? OBD.split01(d, pids) : {};
    for (const p of pids) if (m[p] && !OBD.BITMAP.includes(p)) { const v = OBD.decode(p, m[p]); rows.push({ t, p: ID(p), v: Number.isFinite(v.v) ? +v.v.toFixed(4) : (v.txt != null ? String(v.txt) : ''), raw: v.raw }); }
  }
  return { cab, vin, rows };
}
const UNIR = 3 * 60000; // abrir la app en medio de un viaje no lo parte en dos
async function natImportar() {
  if (!NAT || NQ.imp) return; NQ.imp = true;
  try {
    while (recuperando) await sleep(100); // los dos escriben la ficha del viaje: de a uno
    for (const n of JSON.parse(NAT.pendientes())) {
      const v = natLeer(NAT.leer(n));
      if (!v || !v.rows.length) { NAT.borrar(n); continue; }
      const l = await sessions(), t0 = v.rows[0].t, t1 = v.rows[v.rows.length - 1].t;
      if (!l.some((x) => x.id === v.cab.id || (x.tramos || []).includes(v.cab.id))) {
        const car = v.vin || CARS.byDev[v.cab.mac] || 'sin-vin'; if (v.vin) { addCar(v.vin); migrateSinVin(v.vin); }
        const fin = (x) => (x.fin ? Date.parse(x.fin) : x.id);
        const cerca = l.find((x) => !x.simulador && (x.car || x.vin) === car && !(DB.sess && DB.sess.id === x.id) && t0 >= x.id && t0 - fin(x) < UNIR);
        const se = cerca ? Object.assign({}, cerca, { filas: cerca.filas + v.rows.length, fin: new Date(Math.max(t1, fin(cerca))).toISOString() })
          : { id: v.cab.id, inicio: new Date(v.cab.id).toISOString(), fin: new Date(t1).toISOString(), vin: v.vin, car, adaptador: v.cab.nombre, simulador: false, filas: v.rows.length, sinPantalla: true };
        delete se.analizado; delete se.motivo; se.tramos = [...(se.tramos || []), v.cab.id];
        // Filas y ficha en la misma transacción: si algo falla no queda a medias y el archivo se vuelve a leer
        await tx(['rows', 'sessions'], 'readwrite', (t) => { const r = t.objectStore('rows'); for (const x of v.rows) r.add(Object.assign({ s: se.id }, x)); t.objectStore('sessions').put(se); });
        const ult = (p) => v.rows.filter((x) => x.p === p && typeof x.v === 'number').pop(), o = ult('A6'), b = ult('42'), nuevo = (k, x) => { if ((LS.get(k, null) || { t: 0 }).t < x.t) LS.set(k, x); };
        if (o && car !== 'sin-vin') nuevo('odo:' + car, { t: o.t, km: Math.round(o.v) });
        if (b && car !== 'sin-vin') nuevo('bat:' + car, { t: b.t, v: +b.v.toFixed(2), enMarcha: true });
        if (v.vin) LS.set('lastCar', v.vin);
      }
      NAT.borrar(n);
    }
  } catch (e) { setStatus('No pude leer un viaje grabado: ' + e.message, 'warn'); } finally { NQ.imp = false; }
  recoverTrips(); HL.eval = null; UI.sig = ''; UI.regSig = ''; paintCarSel();
}
if (NAT) { NAT.auto(REC.auto); setTimeout(natImportar, 800); setInterval(() => { if (document.visibilityState === 'visible') natImportar(); }, 60000); const e = NAT.error(); if (e) console.warn('Grabador: ' + e); }

// Guardar un archivo de texto: en Chrome es una descarga; la app nativa lo deja en Descargas.
function bajar(nombre, texto, tipo) {
  if (NAT) { setStatus(NAT.guardar(nombre, tipo, texto) ? 'Guardado en Descargas: ' + nombre : 'No se pudo guardar ' + nombre); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([texto], { type: tipo })); a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

// ---------- Copia de todos los datos, para pasarlos de Chrome a la app o a otro teléfono ----------
const SIN_COPIAR = /^(bridge:tok|bridge|ia|lastDevId|carByDev|demoOn)$|:demo$/; // claves privadas, y lo que sólo vale en este teléfono
const b64 = (b) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
async function copiaCrear() {
  await flush();
  const ls = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (!SIN_COPIAR.test(k)) ls[k] = localStorage.getItem(k); }
  const todo = (s) => tx(s, 'readonly', (t) => t.objectStore(s).getAll()).then((r) => r.result || []), se = (await sessions()).filter((x) => !x.simulador), rows = [];
  for (const x of se) for (const r of await sessionRows(x.id)) rows.push([r.s, r.t, r.p, r.v, r.raw]);
  const fotos = []; for (const f of await todo('fotos')) { const o = {}; for (const k in f) o[k] = f[k] instanceof Blob ? { b64: await b64(f[k]) } : f[k]; fotos.push(o); }
  return { foxio: 1, creado: new Date().toISOString(), ls, sesiones: se, filas: rows, fotos };
}
// Suma lo de la copia a lo que ya hay. Repetirlo no duplica: las grabaciones y las listas se comparan por su identificador.
async function copiaCargar(c) {
  if (!c || c.foxio !== 1 || !c.ls || !Array.isArray(c.sesiones) || !Array.isArray(c.filas)) throw new Error('ese archivo no es una copia de Foxio.');
  const hay = new Set((await sessions()).map((x) => x.id)), nuevas = c.sesiones.filter((x) => !hay.has(x.id)), ids = new Set(nuevas.map((x) => x.id)), fotos = [];
  for (const f of c.fotos || []) { const o = {}; for (const k in f) o[k] = f[k] && f[k].b64 ? await (await fetch(f[k].b64)).blob() : f[k]; fotos.push(o); }
  await tx(['rows', 'sessions', 'fotos'], 'readwrite', (t) => {
    const r = t.objectStore('rows'), s = t.objectStore('sessions'), ft = t.objectStore('fotos');
    for (const x of c.filas) if (ids.has(x[0])) r.add({ s: x[0], t: x[1], p: x[2], v: x[3], raw: x[4] });
    for (const x of nuevas) s.put(x);
    for (const f of fotos) ft.put(f);
  });
  const clave = (x) => (x && typeof x === 'object' ? String(x.id ?? x.key ?? x.t ?? JSON.stringify(x)) : JSON.stringify(x));
  const unir = (a, b) => { const v = new Set(b.map(clave)); return [...b, ...a.filter((x) => !v.has(clave(x)))]; };
  for (const k in c.ls) {
    if (SIN_COPIAR.test(k)) continue;
    let v = c.ls[k]; const act = localStorage.getItem(k);
    if (act != null) try {
      const a = JSON.parse(act), b = JSON.parse(v);
      if (Array.isArray(a) && Array.isArray(b)) v = JSON.stringify(unir(a, b));
      else if (/^salud:/.test(k) && a.trips && b.trips) v = JSON.stringify(Object.assign({}, b, { trips: unir(a.trips, b.trips).sort((x, y) => x.t - y.t), events: unir(a.events || [], b.events || []).sort((x, y) => x.t - y.t) }));
      else if (/^(bat|odo|motor):/.test(k) && a.t > b.t) v = act;
    } catch (e) {}
    localStorage.setItem(k, v);
  }
  return nuevas.length;
}
$('#cpGuardar').onclick = async () => { $('#cpDatos').textContent = 'Preparando…'; try { const c = await copiaCrear(); bajar('foxio-copia-' + c.creado.slice(0, 10) + '.json', JSON.stringify(c), 'application/json'); $('#cpDatos').textContent = 'Guardada en Descargas, con ' + c.sesiones.length + (c.sesiones.length === 1 ? ' grabación.' : ' grabaciones.'); } catch (e) { $('#cpDatos').textContent = 'No se pudo: ' + e.message; } };
$('#cpCargar').onclick = () => $('#cpArch').click();
$('#cpArch').onchange = async (ev) => {
  const f = ev.target.files[0]; ev.target.value = ''; if (!f) return; $('#cpDatos').textContent = 'Cargando…';
  try { const n = await copiaCargar(JSON.parse(await f.text())); $('#cpDatos').textContent = 'Listo, se sumaron ' + n + ' grabaciones.'; setTimeout(() => location.reload(), 1500); } catch (e) { $('#cpDatos').textContent = 'No se pudo: ' + (e instanceof SyntaxError ? 'ese archivo no es una copia de Foxio.' : e.message); }
};

