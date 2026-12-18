// Pruebas del registro de mantenimiento y gastos: node src/test_reg.js
const R = require('./reg.js');
let fails = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log((ok ? 'OK  ' : 'FAIL') + ' ' + m + (ok ? '' : '  got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b))); if (!ok) { fails++; process.exitCode = 1; } };
const hoy = '2026-12-18';

// normalizar
let n = R.normalizar({ tipo: 'aceite', fecha: '2026-12-10', km: '75.000', costo: '85.000,50' }, hoy);
eq([n.rec.km, n.rec.costo, n.errores.length], [75000, 85000.5, 0], 'números a la argentina');
eq([n.rec.proxKm, n.rec.proxFecha, n.rec.proxAuto], [85000, '2027-12-10', true], 'aceite: próximo por intervalo típico');
n = R.normalizar({ tipo: 'aceite', fecha: '2026-12-10', km: 75000, proxKm: 82000 }, hoy);
eq([n.rec.proxKm, n.rec.proxFecha, n.rec.proxAuto], [82000, null, false], 'si el ticket dice el próximo, manda el ticket');
n = R.normalizar({ tipo: 'combustible', fecha: hoy, litros: '40.5', costo: 60000 }, hoy);
eq([n.rec.litros, n.rec.proxKm, n.rec.proxFecha], [40.5, null, null], 'combustible: litros con punto decimal, sin vencimiento');
n = R.normalizar({ tipo: 'cosa rara', fecha: 'mañana' }, hoy);
eq([n.rec.tipo, n.rec.fecha, n.dudas.length], ['otro', hoy, 2], 'tipo y fecha desconocidos: otro, hoy, con dudas');
eq(R.normalizar({ tipo: 'vtv', fecha: '2027-03-01' }, hoy).errores.length, 1, 'fecha futura es error');
eq(R.normalizar({ tipo: 'odometro', fecha: hoy }, hoy).errores.length, 1, 'odómetro sin km es error');
eq(R.normalizar({ tipo: 'aceite', fecha: hoy, km: 80000, proxKm: 70000 }, hoy).rec.proxKm, 90000, 'próximo km menor al actual se descarta y se usa el típico');
eq(R.normalizar({ tipo: 'lavado', fecha: hoy }, hoy, { lavado: { dias: 15 } }).rec.proxFecha, '2027-01-02', 'intervalo de lavado elegido por el usuario');
eq(R.normalizar({ tipo: 'multa', fecha: hoy, costo: -5 }, hoy).errores.length, 1, 'costo negativo es error');

// km actual
eq(R.kmActual([], []), null, 'sin lecturas no hay km');
const T = (s) => Date.parse(s + 'T12:00:00');
let k = R.kmActual([{ t: T('2026-11-01'), km: 70000 }, { t: T('2026-12-01'), km: 71000 }], [{ t: T('2026-11-15'), km: 300 }, { t: T('2026-12-05'), km: 120.4 }]);
eq([k.km, k.estimado, k.sumado], [71120, true, 120], 'km: última lectura más los viajes posteriores');
eq(R.kmActual([{ t: T('2026-12-01'), km: 71000 }], []).estimado, false, 'km sin viajes posteriores no es estimado');

// vencimientos
const recs = [
  R.normalizar({ tipo: 'aceite', fecha: '2026-01-10', km: 60000 }, hoy).rec,
  R.normalizar({ tipo: 'aceite', fecha: '2026-06-10', km: 69500 }, hoy).rec,
  R.normalizar({ tipo: 'vtv', fecha: '2025-12-01' }, hoy).rec,
  R.normalizar({ tipo: 'lavado', fecha: '2026-11-20' }, hoy).rec,
  R.normalizar({ tipo: 'seguro', fecha: '2026-12-01', costo: 90000, proxFecha: '2027-01-01' }, hoy).rec,
  R.normalizar({ tipo: 'combustible', fecha: '2026-12-02', costo: 50000, litros: 35 }, hoy).rec,
  R.normalizar({ tipo: 'multa', fecha: '2026-10-02', costo: 120000 }, hoy).rec
];
let v = R.vencimientos(recs, {}, hoy, 79000);
const by = Object.fromEntries(v.map((x) => [x.tipo, x]));
eq([by.aceite.estado, by.aceite.km], ['pronto', 500], 'aceite: manda la última entrada; faltan 500 km');
eq([by.vtv.estado, by.vtv.dias], ['vencido', -17], 'VTV vencida');
eq(by.lavado.estado, 'pronto', 'lavado a 2 días');
eq(by.seguro.estado, 'pronto', 'seguro con vencimiento cargado a mano');
eq([by.combustible, by.multa], [undefined, undefined], 'combustible y multa no generan avisos');
eq(v[0].tipo, 'vtv', 'lo vencido va primero');
eq(R.vencimientos(recs, {}, hoy, null).find((x) => x.tipo === 'aceite').texto.includes('no sé cuántos km tiene ahora'), true, 'sin km actual lo dice');
eq(R.vencimientos(recs, { lavado: { avisar: false } }, hoy, 79000).some((x) => x.tipo === 'lavado'), false, 'aviso de lavado apagado');
eq(R.vencimientos([], {}, hoy, null).map((x) => x.tipo + ':' + x.estado), ['lavado:sin registro'], 'sin registros: sólo recuerda el lavado');
eq(R.vencimientos(recs, {}, hoy, 81000).find((x) => x.tipo === 'aceite').estado, 'vencido', 'aceite pasado de km');

// gastos
const g = R.gastos(recs, hoy, 12);
eq([g.total, g.mesActual, g.porMes.length, g.porMes[11].mes, g.rubros[0].tipo, g.litros], [260000, 140000, 12, '2026-12', 'multa', 35], 'gastos por mes y rubro');
eq(R.gastos(recs, hoy, 2).total, 140000, 'gastos: sólo los meses pedidos');

// CSV
const csv = R.toCSV([R.normalizar({ tipo: 'accesorios', fecha: hoy, costo: 15000, nota: 'escobillas, "Bosch"' }, hoy).rec]).split('\n');
eq(csv.length, 2, 'CSV: encabezado y una fila'); eq(csv[1].includes('"escobillas, ""Bosch"""'), true, 'CSV: comillas y comas escapadas');

// frase dictada, leída sin IA: lo que no se dijo queda en null
const dt = (x) => { const o = R.deTexto(x, hoy); return [o.tipo, o.fecha, o.km, o.costo, o.litros, o.lugar]; };
eq(dt('hoy cambié el aceite en el lubricentro, 85 mil pesos, con 75.300 km'), ['aceite', hoy, 75300, 85000, null, 'Lubricentro'], 'deTexto: aceite con todo');
eq(dt('cargué 40 litros por 60 mil en YPF'), ['combustible', null, null, 60000, 40, 'YPF'], 'deTexto: nafta sin decir "nafta"');
eq(dt('ayer me hicieron una multa de $96.000 en la ruta 2'), ['multa', R.addDays(hoy, -1), null, 96000, null, 'Ruta 2'], 'deTexto: multa');
eq(dt('pagué la patente'), ['patente', null, null, null, null, null], 'deTexto: sin datos no inventa');
eq(R.deTexto('algo raro', hoy).nota, 'algo raro', 'deTexto: si no entiende, lo deja como nota');
// tipos sumados el 18/12: alineación y balanceo, rotación de cubiertas, siniestros
eq(['alineacion', 'rotacion', 'siniestro', 'gomas', 'reparacion'].every((k) => R.TIPOS[k]), true, 'tipos: alineación, rotación, siniestro, cubiertas y reparación');
eq([dt('alineación y balanceo, 45 mil')[0], dt('roté las cubiertas')[0], dt('ayer me chocaron de atrás')[0], dt('me robaron la rueda de auxilio')[0], dt('cambié las cuatro cubiertas')[0]], ['alineacion', 'rotacion', 'siniestro', 'siniestro', 'gomas'], 'deTexto: reconoce los tipos nuevos');
eq(R.vencimientos([R.normalizar({ tipo: 'siniestro', fecha: hoy, nota: 'Choque leve' }, hoy, {}).rec], {}, hoy, null).some((v) => v.tipo === 'siniestro'), false, 'un siniestro no genera vencimientos');
console.log(fails ? fails + ' pruebas fallaron' : 'Todas las pruebas pasaron');
