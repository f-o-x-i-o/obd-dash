// Pruebas de Salud del auto.
//   node src/test_health.js                      -> pruebas unitarias
//   node src/test_health.js <salud_fixture.json> -> además reproduce los viajes reales de autos sanos
//                                                   (Seat Leon, Toyota Etios y 14 autos de Brasil) y compara con el informe
const SA = require('./health.js');
let fails = 0;
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log((ok ? 'OK  ' : 'FAIL') + ' ' + m + (ok ? '' : '  got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b))); if (!ok) { fails++; process.exitCode = 1; } };
const near = (a, b, tol, m) => eq(Math.abs(a - b) <= tol, true, m + ' (' + a + ' vs ' + b + ')');

// ---- Unitarias
eq(SA.median([3, 1, 2]), 2, 'mediana impar'); eq(SA.median([4, 1, 2, 3]), 2.5, 'mediana par');
near(SA.madSd([1, 2, 3, 4, 100], 0), 1.4826, 1e-9, 'MAD robusto ante un valor loco');
eq(SA.madSd([5, 5, 5], 0.5), 0.5, 'piso del ruido');
// tabla por segundo: lecturas sueltas, último valor conocido, vence a los 30 s
const t0 = 1e12;
const tab = SA.toTable([{ t: t0, id: '0C', v: 800 }, { t: t0 + 400, id: '0C', v: 1000 }, { t: t0 + 2000, id: '05', v: 90 }, { t: t0 + 40000, id: '05', v: 91 }]);
eq(tab.length, 41, 'una fila por segundo'); eq(tab[0].rpm, 900, 'promedio dentro del segundo'); eq(tab[1].rpm, 900, 'arrastra el último valor');
eq(tab[31].rpm, null, 'el valor vence a los 30 s'); eq(tab[40].ect, 91, 'último valor nuevo');
// viaje corto: no cuenta
eq(SA.addTrip(SA.newState(), tab, t0), null, 'viaje de menos de 10 minutos no cuenta');
// viaje sintético de 40 min: corrección constante 3, temperatura 90, presión que sigue una ley exacta
function synthTrip(seed, ltft = 3, ect = 90, mapGain = 1) {
  const rows = []; let r = seed;
  const rnd = () => ((r = (r * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let s = 0; s < 2400; s++) {
    const rpm = 800 + 2500 * rnd(), thr = 5 + 60 * rnd(), map = mapGain * 8 * Math.pow(rpm / 1000, 0.3) * Math.pow(thr, 0.6);
    rows.push({ s, ect: Math.min(ect, 20 + s / 10), rpm, thr, map, maf: map * rpm / 3000, ltft, stft: 0, spd: 40 });
  }
  return rows;
}
const st = SA.newState();
for (let i = 0; i < 5; i++) eq(SA.addTrip(st, synthTrip(i + 1), t0 + i).ajuste, ['presion', 'caudal'], 'viaje ' + (i + 1) + ' ajusta el modelo propio');
const tr = SA.addTrip(st, synthTrip(99), t0 + 9);
near(tr.mezcla, 3, 1e-9, 'corrección media'); near(tr.temp, 90, 1e-9, 'temperatura de régimen'); near(tr.presion, 0, 1.5, 'presión sana: residuo cerca de 0');
const bad = SA.addTrip(SA.newState(), synthTrip(7), t0);
eq(bad.ajuste.length, 2, 'auto nuevo arranca ajustando');
const st2 = JSON.parse(JSON.stringify(st)); const tl = SA.addTrip(st2, synthTrip(100, 3, 90, 1.15), t0 + 10);
near(tl.presion, 14, 1.5, 'presión 15 % más alta: residuo de unos +14 %');
// decisión: aprende, después normal, después cambió
const st3 = SA.newState(); st3.fit.presion.m = st3.fit.caudal.m = { mu: [], sd: [], beta: [] };
const noise = [0.3, -0.2, 0.1, -0.4, 0.2, 0, -0.1, 0.4, -0.3, 0.1, 0.2, -0.2, 0, 0.3, -0.1, 0.1, -0.3, 0.2, 0, -0.2];
for (let i = 0; i < 5; i++) st3.trips.push({ mezcla: 2 + noise[i], temp: 88 });
eq(SA.evaluate(st3).mezcla.estado, 'aprendiendo', 'con 5 viajes todavía aprende');
for (let i = 5; i < 20; i++) st3.trips.push({ mezcla: 2 + noise[i], temp: 88 });
const ev = SA.evaluate(st3);
eq(ev.mezcla.estado, 'normal', 'con 20 viajes estables queda normal'); eq(ev.temp.estado, 'normal', 'temperatura normal');
for (let i = 0; i < 3; i++) st3.trips.push({ mezcla: 9, temp: 88 });
eq(SA.evaluate(st3).mezcla.estado, 'cambió', '3 viajes con la mezcla corrida: cambió');
for (let i = 0; i < 5; i++) st3.trips.push({ mezcla: 2, temp: 75 });
eq(SA.evaluate(st3).temp.estado, 'fuera de rango', 'régimen bajo 82 °C: fuera de rango');
const st4 = SA.newState(); for (let i = 0; i < 20; i++) st4.trips.push({ mezcla: 14 + noise[i] });
eq(SA.evaluate(st4).mezcla.estado, 'fuera de rango', 'auto que arranca con la mezcla fuera del rango de flota');
st4.info.gnc = true; eq(SA.evaluate(st4).mezcla.estado, 'normal', 'con GNC declarado no se aplica el límite de mezcla');
SA.addEvent(st3, { tipo: 'reparación', texto: 'termostato' });
eq([st3.trips.length, st3.events.length, st3.events[0].antes.length > 0], [0, 1, true], 'service: guarda el caso y reinicia la referencia');
// auto sin sensor de caudal: no queda "aprendiendo" para siempre
const st5 = SA.newState(); eq(SA.evaluate(st5).caudal.estado, 'aprendiendo', 'sin viajes: caudal todavía aprende');
SA.addTrip(st5, synthTrip(3).map((r) => Object.assign(r, { maf: null })), t0);
eq([SA.evaluate(st5).caudal.estado, SA.evaluate(st5).presion.estado], ['sin datos', 'aprendiendo'], 'auto sin caudal: sin datos, y la presión sigue aprendiendo');
// viajes recuperados
eq([SA.counted(st5, t0), SA.counted(st5, t0 + 1)], [true, false], 'reconoce un viaje ya contado');
SA.addEvent(st5, { t: t0 + 100 }); eq([SA.counted(st5, t0), SA.counted(st5, t0 + 50), SA.counted(st5, t0 + 200)], [true, true, false], 'los viajes anteriores a un arreglo no vuelven a entrar');
eq([SA.running(synthTrip(1)), SA.running(synthTrip(1).map((r) => Object.assign(r, { rpm: 0 })))], [true, false], 'sólo contacto puesto: no es un viaje');
eq(SA.running(synthTrip(1).map((r) => (r.s > 300 && r.s < 2000 ? Object.assign(r, { rpm: null }) : r))), true, 'un hueco sin lecturas no cuenta como motor parado');

// ---- Datos reales de autos sanos (opcional)
const path = process.argv[2];
if (path) {
  const F = JSON.parse(require('fs').readFileSync(path, 'utf8'));
  let cmp = 0, maxd = { n2: 0, n3: 0, n4: 0 }, alarms = 0, valid = 0;
  const tot = { normal: 0, aprendiendo: 0, 'cambió': 0, 'fuera de rango': 0, 'sin datos': 0 };
  for (const car in F.autos) {
    const s = SA.newState(), exp = F.esperado[car];
    F.autos[car].forEach((trip, i) => {
      const tb = trip.rows.map((r) => Object.fromEntries(trip.cols.map((c, j) => [c, r[j]])));
      const res = SA.addTrip(s, tb, i, Infinity);
      const e = exp[i];
      for (const [k, key] of [['n2', 'temp'], ['n3', 'presion'], ['n4', 'caudal']]) {
        const got = res ? res[key] : null, want = e[k];
        if ((got == null) !== (want == null)) { eq([got, want], 'iguales', car + ' viaje ' + i + ' ' + key + ' presente en uno solo'); continue; }
        if (got != null) { cmp++; maxd[k] = Math.max(maxd[k], Math.abs(got - want)); }
      }
    });
    for (const key of ['temp', 'presion', 'caudal']) {
      const x = s.trips.map((t) => t[key]).filter((v) => v != null);
      if (x.length > 5) { alarms += SA.onsets(SA.zSeries(x, SA.NUM[key].floor), SA.NUM[key].k); valid += x.length; }
    }
    const ev2 = SA.evaluate(s);
    for (const key of ['temp', 'presion', 'caudal']) tot[ev2[key].estado]++;
    console.log('     ' + car.padEnd(36) + ' viajes ' + String(s.trips.length).padStart(3) + '  ' + ['temp', 'presion', 'caudal'].map((k) => k + ': ' + ev2[k].estado + (ev2[k].ve != null ? ' (ve ' + ev2[k].ve + ' ' + ev2[k].unit + ')' : '')).join(' · '));
  }
  console.log('Comparados', cmp, 'números contra el informe; diferencia máxima', JSON.stringify(maxd));
  near(Math.max(maxd.n2, maxd.n3, maxd.n4), 0, 0.01, 'los números coinciden con el informe');
  eq(alarms, 0, 'cero avisos de cambio en ' + valid + ' valores de autos sanos');
  console.log('Estado final por número en los 16 autos:', JSON.stringify(tot));
}
console.log(fails ? fails + ' pruebas fallaron' : 'Todas las pruebas pasaron');
