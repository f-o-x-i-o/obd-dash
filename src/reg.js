// Registro del auto: mantenimiento, trámites y gastos. Lógica pura, sin interfaz (pruebas: node src/test_reg.js).
// Los intervalos por defecto son valores típicos para arrancar: cada auto y cada uso son distintos, se ajustan en la app.
const REG = (() => {
  const DAY = 86400000;
  // grupo: mant (mantenimiento), tramite (papeles e impuestos), siniestro (choque, robo, incendio, granizo…), gasto (uso diario)
  const TIPOS = {
    aceite: { n: 'Cambio de aceite', grupo: 'mant', cadaKm: 10000, cadaDias: 365 },
    service: { n: 'Service', grupo: 'mant', cadaKm: 10000, cadaDias: 365 },
    filtros: { n: 'Filtros', grupo: 'mant' },
    bateria: { n: 'Batería', grupo: 'mant', cadaDias: 1460 },
    gomas: { n: 'Cambio de cubiertas', grupo: 'mant', cadaKm: 50000 },
    rotacion: { n: 'Rotación de cubiertas', grupo: 'mant', cadaKm: 10000 },
    alineacion: { n: 'Alineación y balanceo', grupo: 'mant', cadaKm: 10000 },
    frenos: { n: 'Frenos', grupo: 'mant' },
    distribucion: { n: 'Correa de distribución', grupo: 'mant', cadaKm: 60000, cadaDias: 1825 },
    reparacion: { n: 'Reparación en el taller', grupo: 'mant' },
    lavado: { n: 'Lavado', grupo: 'mant', cadaDias: 30 },
    vtv: { n: 'VTV', grupo: 'tramite', cadaDias: 365 },
    seguro: { n: 'Seguro', grupo: 'tramite' },
    patente: { n: 'Patente (ARBA)', grupo: 'tramite' },
    multa: { n: 'Multa', grupo: 'tramite' },
    siniestro: { n: 'Siniestro (choque, robo, incendio)', grupo: 'siniestro' },
    combustible: { n: 'Combustible', grupo: 'gasto' },
    peaje: { n: 'Peaje o estacionamiento', grupo: 'gasto' },
    accesorios: { n: 'Repuestos y accesorios', grupo: 'gasto' },
    odometro: { n: 'Kilómetros del tablero', grupo: 'dato' },
    otro: { n: 'Otra cosa', grupo: 'gasto' }
  };
  const KEYS = Object.keys(TIPOS);
  // Tipos que reinician la referencia de Salud del auto (lo normal del auto puede haber cambiado)
  const REINICIA = new Set(['service', 'reparacion', 'distribucion']);

  const iso = (d) => { const x = new Date(d); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
  const isIso = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T12:00:00'));
  const ms = (s) => Date.parse(s + 'T12:00:00');
  const addDays = (s, n) => iso(ms(s) + n * DAY);
  // Acepta números, "45.000" (miles a la argentina), "12,5" y "12.5"
  const num = (v) => {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    const mil = /^\s*\$?\s*\d+([.,]\d+)?\s*(mil|lucas)\b/i.test(String(v)); // "58 mil" es 58.000
    let s = String(v).replace(/[^\d.,-]/g, '');
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    const x = parseFloat(s); return Number.isFinite(x) ? (mil ? Math.round(x * 1000) : x) : null;
  };

  // Lee una frase dictada o escrita sin IA: saca tipo, monto, km, litros y fecha con reglas simples.
  // Es una ayuda para llenar el formulario: lo que no encuentra queda en null y el usuario siempre revisa antes de guardar.
  const PALABRAS = [['combustible', /nafta|gasoil|di[eé]sel|gnc|combustible|tanque/], ['seguro', /seguro/], ['vtv', /\bvtv\b|verificaci[oó]n/], ['patente', /patente|\barba\b/], ['multa', /multa|infracci[oó]n/],
    ['lavado', /lav[eéoó]|lavado|lavadero/], ['aceite', /aceite/], ['service', /service|servicio/], ['siniestro', /choqu|chocaron|\bchoc[oó]\b|\brobo\b|robaron|incendi|siniestro|granizo/], ['alineacion', /aline|balance/], ['rotacion', /rotaci[oó]n|rot[eé] /], ['gomas', /cubierta|goma|neum[aá]tico/], ['bateria', /bater[ií]a/], ['frenos', /freno|pastilla/],
    ['peaje', /peaje|estacionamiento/], ['filtros', /filtro/], ['distribucion', /distribuci[oó]n/], ['accesorios', /escobilla|l[aá]mpara|repuesto|accesorio/], ['reparacion', /arregl|repar|mec[aá]nico|taller/]];
  function deTexto(texto, hoy) {
    const s = ' ' + String(texto || '').toLowerCase().replace(/\s+/g, ' ') + ' ', o = { tipo: null, fecha: null, km: null, costo: null, litros: null, lugar: null, nota: null };
    for (const [k, re] of PALABRAS) { if (re.test(s)) { o.tipo = k; break; } }
    o.fecha = /anteayer|antes de ayer/.test(s) ? addDays(hoy, -2) : /\bayer\b/.test(s) ? addDays(hoy, -1) : /\bhoy\b/.test(s) ? hoy : null;
    let resto = s;
    const saca = (re, f) => { const m = resto.match(re); if (!m) return null; resto = resto.replace(m[0], ' '); return f(m); };
    const n = (m) => { const x = num(m[1]); return x == null ? null : Math.round(x * (m[2] ? 1000 : 1)); };
    o.km = saca(/(\d[\d.,]*)\s*(mil)?\s*(?:km|kil[oó]metros?)\b/, n);
    o.litros = saca(/(\d+(?:[.,]\d+)?)\s*(?:litros?|lts?)\b/, (m) => num(m[1]));
    o.costo = saca(/\$\s*(\d[\d.,]*)\s*(mil\b|lucas\b)?/, n);
    if (o.costo == null) o.costo = saca(/(\d[\d.,]*)\s*(mil|lucas)\b/, n);
    if (o.costo == null) o.costo = saca(/(\d[\d.,]*)\s*()pesos\b/, n);
    if (o.costo == null) o.costo = saca(/\b(\d{1,3}(?:\.\d{3})+|\d{4,7})()\b/, n);
    const l = s.match(/\ben (?:el |la |lo de )?((?:ypf|shell|axion|puma|gulf|lubricentro|taller|gomer[ií]a|lavadero|estaci[oó]n|(?:ruta|autopista|avenida|calle)(?: \d+)?)(?: [a-záéíóúñ]+){0,3}?)(?= con | por | y |[,.]| \d| $)/);
    if (l) o.lugar = l[1].trim().replace(/^\w/, (c) => c.toUpperCase()).replace(/^Ypf$/, 'YPF');
    if (!o.tipo && (o.litros != null || /cargu[eé]|\bypf\b|\bshell\b|\baxion\b/.test(s))) o.tipo = 'combustible';
    if (!o.tipo) o.nota = String(texto || '').trim().slice(0, 300);
    return o;
  }


  // Intervalo vigente de un tipo: lo que eligió el usuario para ese auto, o el típico
  function intervalo(tipo, cfg) {
    const t = TIPOS[tipo] || {}, c = (cfg && cfg[tipo]) || {};
    return { km: c.km !== undefined ? c.km : t.cadaKm || null, dias: c.dias !== undefined ? c.dias : t.cadaDias || null, avisar: c.avisar !== undefined ? !!c.avisar : true };
  }

  // Deja una entrada lista para guardar. Devuelve { rec, errores, dudas }.
  function normalizar(raw, hoy, cfg) {
    const errores = [], dudas = [];
    const r = raw || {};
    let tipo = String(r.tipo || '').toLowerCase().trim();
    if (!TIPOS[tipo]) { if (tipo) dudas.push('No reconozco el tipo "' + tipo + '": lo dejé como Otro.'); tipo = 'otro'; }
    let fecha = r.fecha;
    if (!isIso(fecha)) { if (fecha) dudas.push('No entendí la fecha: puse la de hoy.'); fecha = hoy; }
    if (ms(fecha) > ms(hoy) + DAY) errores.push('Ese día todavía no llegó. Fijate la fecha.');
    let km = num(r.km);
    if (km != null && (km < 0 || km > 2000000)) { errores.push('Esos kilómetros parecen mal escritos. Fijate los números.'); km = null; }
    if (km != null) km = Math.round(km);
    let costo = num(r.costo);
    if (costo != null && costo < 0) { errores.push('Lo que pagaste no puede ser menos que cero. Fijate el monto.'); costo = null; }
    let litros = num(r.litros);
    if (litros != null && (litros <= 0 || litros > 300)) { dudas.push('Los litros no parecen válidos: los saqué.'); litros = null; }
    if (tipo === 'odometro' && km == null) errores.push('Faltan los kilómetros que marca el tablero.');
    const iv = intervalo(tipo, cfg);
    let proxKm = num(r.proxKm), proxFecha = isIso(r.proxFecha) ? r.proxFecha : null, proxAuto = false;
    if (proxKm != null && km != null && proxKm <= km) { dudas.push('El próximo cambio en km es menor que el km actual: lo saqué.'); proxKm = null; }
    if (proxFecha && ms(proxFecha) <= ms(fecha)) { dudas.push('El próximo vencimiento es anterior a la fecha: lo saqué.'); proxFecha = null; }
    if (proxKm == null && proxFecha == null) {
      if (iv.km && km != null) { proxKm = km + iv.km; proxAuto = true; }
      if (iv.dias) { proxFecha = addDays(fecha, iv.dias); proxAuto = true; }
    }
    const rec = {
      id: r.id || 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      tipo, fecha, km, costo, litros,
      lugar: String(r.lugar || '').trim().slice(0, 80), nota: String(r.nota || '').trim().slice(0, 300),
      proxKm: proxKm != null ? Math.round(proxKm) : null, proxFecha, proxAuto,
      origen: ['voz', 'foto', 'texto'].includes(r.origen) ? r.origen : 'manual', foto: r.foto || null
    };
    return { rec, errores, dudas };
  }

  // Kilometraje actual. lecturas: [{t, km}] (odómetro, entradas con km, OBD). viajes: [{t, km}] recorridos medidos por la app.
  // Sin odómetro por OBD es una estimación por abajo: la app sólo suma los viajes en los que estuvo conectada.
  function kmActual(lecturas, viajes) {
    const l = (lecturas || []).filter((x) => x && Number.isFinite(x.km) && Number.isFinite(x.t)).sort((a, b) => a.t - b.t);
    if (!l.length) return null;
    const base = l[l.length - 1];
    const extra = (viajes || []).filter((v) => v && v.t > base.t && Number.isFinite(v.km)).reduce((s, v) => s + v.km, 0);
    return { km: Math.round(base.km + extra), base: base.km, desde: base.t, sumado: Math.round(extra), estimado: extra > 0 };
  }

  // Vencimientos: por cada tipo, manda la última entrada. estado: vencido, pronto, ok.
  function vencimientos(recs, cfg, hoy, kmNow) {
    const out = [], last = {};
    for (const r of recs || []) { if (!last[r.tipo] || r.fecha > last[r.tipo].fecha || (r.fecha === last[r.tipo].fecha && (r.km || 0) > (last[r.tipo].km || 0))) last[r.tipo] = r; }
    for (const tipo of KEYS) {
      const r = last[tipo], iv = intervalo(tipo, cfg);
      if (!iv.avisar) continue;
      if (!r) {
        if (tipo === 'lavado' && iv.dias) out.push({ tipo, nombre: TIPOS[tipo].n, estado: 'sin registro', texto: 'Todavía no registraste un lavado.', dias: null, km: null, orden: 9e6 });
        continue;
      }
      if (r.proxKm == null && r.proxFecha == null) continue;
      const dias = r.proxFecha ? Math.round((ms(r.proxFecha) - ms(hoy)) / DAY) : null;
      const km = r.proxKm != null && kmNow != null ? r.proxKm - kmNow : null;
      const cercaD = tipo === 'lavado' ? 3 : 30, cercaK = 1000;
      let estado = 'ok';
      if ((dias != null && dias < 0) || (km != null && km < 0)) estado = 'vencido';
      else if ((dias != null && dias <= cercaD) || (km != null && km <= cercaK)) estado = 'pronto';
      // Si ya venció por una de las dos cuentas (días o km), se dice sólo esa: "en 35 días o te pasaste" confunde
      const partes = [], vd = dias != null && dias < 0, vk = km != null && km < 0;
      if (dias != null && (vd || !vk)) partes.push(vd ? 'venció hace ' + plural(-dias, 'día') : dias === 0 ? 'vence hoy' : 'en ' + plural(dias, 'día'));
      if (km != null && (vk || !vd)) partes.push(vk ? 'te pasaste ' + miles(-km) + ' km' : 'en ' + miles(km) + ' km');
      else if (km == null && r.proxKm != null && !vd) partes.push('a los ' + miles(r.proxKm) + ' km (no sé cuántos km tiene ahora)');
      out.push({ tipo, nombre: TIPOS[tipo].n, estado, dias, km, proxFecha: r.proxFecha, proxKm: r.proxKm, ultimo: r.fecha, texto: partes.join(' o '), orden: estado === 'vencido' ? -1e6 + (dias || 0) : dias != null ? dias : km != null ? km / 40 : 9e5 });
    }
    return out.sort((a, b) => a.orden - b.orden);
  }
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const miles = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  // Gastos: total, por rubro y por mes (los últimos `meses`, terminando en el mes de hoy)
  function gastos(recs, hoy, meses = 12) {
    const fin = hoy.slice(0, 7), keys = [];
    let [y, m] = fin.split('-').map(Number);
    for (let i = 0; i < meses; i++) { keys.unshift(y + '-' + String(m).padStart(2, '0')); m--; if (!m) { m = 12; y--; } }
    const porMes = keys.map((k) => ({ mes: k, total: 0 })), idx = new Map(keys.map((k, i) => [k, i])), porTipo = {};
    let total = 0, litros = 0;
    for (const r of recs || []) {
      if (!(r.costo > 0)) continue;
      const i = idx.get(r.fecha.slice(0, 7)); if (i == null) continue;
      porMes[i].total += r.costo; total += r.costo; porTipo[r.tipo] = (porTipo[r.tipo] || 0) + r.costo;
      if (r.tipo === 'combustible' && r.litros) litros += r.litros;
    }
    const rubros = Object.entries(porTipo).map(([tipo, v]) => ({ tipo, nombre: TIPOS[tipo] ? TIPOS[tipo].n : tipo, total: v })).sort((a, b) => b.total - a.total);
    return { total, mesActual: porMes[porMes.length - 1].total, porMes, rubros, litros };
  }

  function toCSV(recs) {
    const q = (v) => { const s = v == null ? '' : String(v); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const head = ['fecha', 'tipo', 'km', 'costo', 'litros', 'lugar', 'nota', 'proximo_km', 'proximo_fecha', 'origen'];
    const rows = (recs || []).slice().sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0)).map((r) => [r.fecha, TIPOS[r.tipo] ? TIPOS[r.tipo].n : r.tipo, r.km, r.costo, r.litros, r.lugar, r.nota, r.proxKm, r.proxFecha, r.origen].map(q).join(','));
    return [head.join(',')].concat(rows).join('\n');
  }

  // Lecturas de km que salen del propio registro
  const lecturas = (recs) => (recs || []).filter((r) => r.km != null).map((r) => ({ t: ms(r.fecha), km: r.km }));

  return { TIPOS, KEYS, REINICIA, iso, isIso, addDays, num, deTexto, intervalo, normalizar, kmActual, vencimientos, gastos, toCSV, lecturas, miles };
})();
if (typeof module !== 'undefined') module.exports = REG;
