const O = require('./core.js');
const eq = (a, b, m) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log((ok ? 'OK  ' : 'FAIL') + ' ' + m + (ok ? '' : '  got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b))); if (!ok) process.exitCode = 1; };
const near = (a, b, m) => eq(Math.abs(a - b) < 0.01, true, m + ' (' + a + ' vs ' + b + ')');
// Respuestas reales del Tiggo 2 (bridge.log)
let r = O.parse('7E8 06 41 00 BE 3E B8 13 00 \r\n\r\n>', '6');
eq(O.bitmapToPids(0, O.split01(r.ecus['7E8'])[0]).map(O.H).join(','), '01,03,04,05,06,07,0B,0C,0D,0E,0F,11,13,14,15,1C,1F,20', 'bitmap 0100 real');
r = O.parse('00B\r0:410C00000D00\r1:053F422C6F\r', '6'); eq(Object.keys(O.split01(r.ecus['7E8'])).length, 4, 'formato sin encabezados multi-frame (real)');
r = O.parse('410C1AF8', '6'); near(O.decode(0x0C, O.split01(r.ecus['7E8'])[0x0C]).v, 1726, 'sin encabezados single');
r = O.parse('7E8 06 41 20 80 03 A0 11 00', '6');
eq(O.bitmapToPids(0x20, O.split01(r.ecus['7E8'])[0x20]).map(O.H).join(','), '21,2F,30,31,33,3C,40', 'bitmap 0120');
r = O.parse('7E8 06 41 40 FA D0 00 00 00', '6');
eq(O.bitmapToPids(0x40, O.split01(r.ecus['7E8'])[0x40]).map(O.H).join(','), '41,42,43,44,45,47,49,4A,4C', 'bitmap 0140');
r = O.parse('7E8 04 41 42 2C 6F 00 00 00', '6');
near(O.decode(0x42, O.split01(r.ecus['7E8'])[0x42]).v, 11.375, 'tensión 0142');
r = O.parse('7E8 03 41 2F 2B 00 00 00 00', '6');
near(O.decode(0x2F, O.split01(r.ecus['7E8'])[0x2F]).v, 16.86, 'nafta 012F');
r = O.parse('7E8 06 41 01 83 07 E1 80 00', '6');
eq(O.decode(0x01, O.split01(r.ecus['7E8'])[0x01]).vals[0][1], 'ENCENDIDO', 'testigo 0101');
// DTC multi-frame real (ATH1 ATS1): modo 03 con 3 códigos
r = O.parse('7E8 10 08 43 03 00 11 03 40 \r\n7E8 21 02 3D 00 00 00 00 00 \r\n', '6');
eq(O.dtcs(r, true).map((x) => x.code), ['P0011', 'P0340', 'P023D'], 'DTC 03 multi-frame');
eq(O.dtcs(r, true, 0x47).length, 0, 'una respuesta de 03 no cuenta como pendientes');
// Multi-frame UDS real (19 04): longitud 0x2B
r = O.parse('7E8 10 2B 59 04 00 11 61 CD \r\n7E8 21 00 0A 60 82 61 01 04 \r\n7E8 22 12 8C 01 0B 05 1E 01 \r\n7E8 23 08 0B 58 04 53 00 01 \r\n7E8 24 03 B6 01 0A 89 08 01 \r\n', '6');
eq([r.ecus['7E8'].length, r.incomplete], [34, true], 'ISO-TP incompleto detectado');
// VIN real del Tiggo por 22F190 (log 14/12): 17 caracteres válidos
r = O.parse('7E8 10 14 62 F1 90 4C 56 56 \r\n7E8 21 44 42 31 31 42 31 4A \r\n7E8 22 45 30 30 34 33 36 31 \r\n\r\n>', '6'); eq(/^[A-HJ-NPR-Z0-9]{17}$/.test(O.vin(r)), true, 'VIN por 22F190 (real)');
eq(/^[A-HJ-NPR-Z0-9]{17}$/.test(O.vin(O.parse('7E8 03 7F 22 31', '6')) || ''), false, '22F190 rechazado: sin VIN');
// Multi-PID armado como CAN
r = O.parse('7E8100B410C00000D00\r7E821053F422C6F00', '6');
const m = O.split01(r.ecus['7E8'], [0x0C, 0x0D, 0x05, 0x42]);
eq(Object.keys(m).map(Number).map(O.H).join(','), '05,0C,0D,42', 'multi-PID 4 valores');
near(O.decode(0x05, m[0x05]).v, 23, 'temp 23 °C');
// VIN real (0902) de 22F190 no aplica; VIN por modo 09 simulado
const f = O.FakeELM(); f.answer('ATH1'); f.answer('ATS0');
r = O.parse(f.answer('0902'), '6'); eq(O.vin(r), 'SIMULADO000000001', 'VIN simulado');
r = O.parse(f.answer('010C0D0542'), '6'); eq(Object.keys(O.split01(r.ecus['7E8'])).length, 4, 'simulador multi-PID');
r = O.parse(f.answer('0100'), '6'); eq(O.bitmapToPids(0, O.split01(r.ecus['7E8'])[0]).includes(0x0C), true, 'simulador bitmap');
r = O.parse('NO DATA\r\r>', '6'); eq(r.err, 'NO DATA', 'NO DATA');
r = O.parse('SEARCHING...\r7E8064100BE3EB81300\r', '6'); eq(!!r.ecus['7E8'], true, 'SEARCHING');
r = O.parse('7E8037F0111', '6'); eq(r.ecus['7E8'], [0x7F, 0x01, 0x11], 'respuesta negativa');
// 29 bits
r = O.parse('18DAF110064100BE3EB813', '7'); eq(!!r.ecus['18DAF110'], true, 'CAN 29 bits');
// Protocolo viejo ISO 9141: 48 6B 10 41 0C 1A F8 chk
r = O.parse('486B10410C1AF8C4', '3'); near(O.decode(0x0C, O.split01(r.ecus['10'])[0x0C]).v, 1726, 'ISO9141 rpm');
// Fórmulas y datos propios, con bytes reales del Tiggo
near(O.compile('U16(A,B)/2560')([0x71, 0xCA]), 11.378, 'fórmula batería Chery');
near(O.compile('A*0.75-48')([0x5E]), 22.5, 'fórmula temperatura Chery');
near(O.compile('-(A+2)*3/(B-1)')([4, 3]), -9, 'precedencia y unario');
near(O.compile('S16(A,B)/10')([0xFF, 0xF6]), -1, 'S16');
for (const bad of ['alert(1)', 'A;B', 'window', 'A=1', 'constructor', 'U16(A', '']) { let th = false; try { O.compile(bad); } catch (e) { th = true; } eq(th, true, 'rechaza "' + bad + '"'); }
eq(O.registerCustom([{ name: 'x', req: '220104', formula: 'U16(A,B)/4' }, { name: 'malo', req: '2E0104' }, { name: 'borra', req: '04' }]).length, 2, 'registerCustom rechaza escrituras');
r = O.parse('7E8 05 62 01 0A 71 CA 00 00', '6'); near(O.decode(0x10000, r.ecus['7E8'].slice(3)).v, 0x71CA / 4, 'dato propio decodifica');
eq(O.byId('22:0104').custom, true, 'byId dato propio'); eq(O.byId('0C').n, 'RPM', 'byId estándar');
O.registerCustom([]);
eq(O.dtcText('P0340'), 'Sensor de leva A: circuito (banco 1)', 'texto P0340'); eq(O.dtcText('P1234').includes('propio de la marca'), true, 'texto genérico por rango');
f.answer('ATH1'); f.answer('ATSH7E0'); r = O.parse(f.answer('0100'), '6'); eq(r.ecus['7E8'].slice(0, 3), [0x7F, 0x01, 0x11], 'simulador: modo 01 rechazado por dirección física'); r = O.parse(f.answer('22010A'), '6'); near(O.compile('U16(A,B)/2560')(r.ecus['7E8'].slice(3)), 14.1, 'simulador modo 22'); f.answer('ATSH7DF'); eq(O.parse(f.answer('22010A'), '6').err, 'NO DATA', 'simulador: modo 22 sólo por dirección física');
console.log('PIDs en la tabla:', O.T.length, ' con fórmula:', O.T.filter((e) => e.f).length);
// Freeze frame real 020C00 con ATH1
r = O.parse('7E8 05 42 0C 00 17 E4', '6'); const d = r.ecus['7E8']; near(O.decode(0x0C, d.slice(3)).v, 1529, 'freeze rpm');
