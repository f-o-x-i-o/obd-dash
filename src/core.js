// Núcleo OBD2: tabla de PIDs del modo 01, parser de respuestas del ELM327, decodificadores y ELM simulado.
const OBD = (() => {
  const H = (n) => n.toString(16).toUpperCase().padStart(2, '0');
  const hexToBytes = (h) => { const b = []; for (let i = 0; i + 1 < h.length; i += 2) b.push(parseInt(h.substr(i, 2), 16)); return b; };
  const bytesToHex = (b) => b.map(H).join('');

  // ---------- Fórmulas ----------
  const pct = (a) => a * 100 / 255;
  const tmp = (a) => a - 40;
  const trim = (a) => a / 1.28 - 100;
  const w = (a, b) => a * 256 + b;
  const s16 = (a, b) => { const v = a * 256 + b; return v > 32767 ? v - 65536 : v; };
  const tq = (a) => a - 125;
  const lam = (a, b) => w(a, b) * 2 / 65536;

  const EN = {
    fuel: { 1: 'Lazo abierto: motor frío', 2: 'Lazo cerrado (sondas)', 4: 'Lazo abierto: carga o corte', 8: 'Lazo abierto: falla', 16: 'Lazo cerrado con falla en sonda' },
    air: { 1: 'Antes del catalizador', 2: 'Después del catalizador', 4: 'Desde la atmósfera o apagado', 8: 'Bomba encendida para diagnóstico' },
    std: { 1: 'OBD-II (CARB)', 2: 'OBD (EPA)', 3: 'OBD y OBD-II', 4: 'OBD-I', 5: 'Sin OBD', 6: 'EOBD (Europa)', 7: 'EOBD y OBD-II', 8: 'EOBD y OBD', 9: 'EOBD, OBD y OBD-II', 10: 'JOBD (Japón)', 11: 'JOBD y OBD-II', 12: 'JOBD y EOBD', 13: 'JOBD, EOBD y OBD-II', 17: 'EMD', 18: 'EMD+', 19: 'HD OBD-C', 20: 'HD OBD', 21: 'WWH OBD', 23: 'HD EOBD-I', 24: 'HD EOBD-I N', 25: 'HD EOBD-II', 26: 'HD EOBD-II N', 28: 'OBDBr-1', 29: 'OBDBr-2', 30: 'KOBD (Corea)', 31: 'IOBD I (India)', 32: 'IOBD II (India)', 33: 'HD EOBD-IV' },
    fueltype: { 0: 'No disponible', 1: 'Nafta', 2: 'Metanol', 3: 'Etanol', 4: 'Diésel', 5: 'GLP', 6: 'GNC', 7: 'Propano', 8: 'Eléctrico', 9: 'Bicombustible nafta', 10: 'Bicombustible metanol', 11: 'Bicombustible etanol', 12: 'Bicombustible GLP', 13: 'Bicombustible GNC', 14: 'Bicombustible propano', 15: 'Bicombustible eléctrico', 16: 'Bicombustible nafta/eléctrico', 17: 'Híbrido nafta', 18: 'Híbrido etanol', 19: 'Híbrido diésel', 20: 'Híbrido eléctrico', 21: 'Híbrido mixto', 22: 'Híbrido regenerativo', 23: 'Bicombustible diésel' }
  };
  const en = (t, v) => (EN[t][v] !== undefined ? EN[t][v] : 'Código ' + v);

  // ---------- Tabla ----------
  // Cada entrada: p (pid), n (nombre), u (unidad), l (bytes de dato; 0 = variable),
  // f (bytes -> número o lista [[etiqueta, valor, unidad]] o texto), lo/hi (rango), c (categoría),
  // st (estático: se lee una vez), b (se puede agrupar en un pedido de varios PIDs).
  const T = [];
  const add = (p, l, n, u, f, lo, hi, c, x = {}) => T.push(Object.assign({ p, l, n, u, f, lo, hi, c, b: l > 0 && p < 0x60 }, x));
  const raw = (p, l, n, c, x = {}) => add(p, l, n, '', null, null, null, c, Object.assign({ b: false }, x));

  // 01–1F
  add(0x01, 4, 'Estado del testigo y monitores', '', (d) => [['Testigo de motor', d[0] & 0x80 ? 'ENCENDIDO' : 'apagado', ''], ['Códigos guardados', d[0] & 0x7f, ''], ['Encendido por', d[1] & 0x08 ? 'compresión (diésel)' : 'chispa', '']], null, null, 'Estado');
  add(0x02, 2, 'Código que generó la foto', '', (d) => decodeDTC(d[0], d[1]), null, null, 'Estado', { st: true });
  add(0x03, 2, 'Estado del sistema de combustible', '', (d) => [['Sistema 1', en('fuel', d[0]), ''], ['Sistema 2', d[1] ? en('fuel', d[1]) : '—', '']], null, null, 'Mezcla');
  add(0x04, 1, 'Carga calculada', '%', (d) => pct(d[0]), 0, 100, 'Motor');
  add(0x05, 1, 'Temperatura del refrigerante', '°C', (d) => tmp(d[0]), -40, 130, 'Motor');
  add(0x06, 1, 'Corrección corta, banco 1', '%', (d) => trim(d[0]), -25, 25, 'Mezcla');
  add(0x07, 1, 'Corrección larga, banco 1', '%', (d) => trim(d[0]), -25, 25, 'Mezcla');
  add(0x08, 1, 'Corrección corta, banco 2', '%', (d) => trim(d[0]), -25, 25, 'Mezcla');
  add(0x09, 1, 'Corrección larga, banco 2', '%', (d) => trim(d[0]), -25, 25, 'Mezcla');
  add(0x0A, 1, 'Presión de combustible', 'kPa', (d) => d[0] * 3, 0, 765, 'Combustible');
  add(0x0B, 1, 'Presión de admisión (MAP)', 'kPa', (d) => d[0], 0, 255, 'Aire');
  add(0x0C, 2, 'RPM', 'rpm', (d) => w(d[0], d[1]) / 4, 0, 7000, 'Motor');
  add(0x0D, 1, 'Velocidad', 'km/h', (d) => d[0], 0, 200, 'Vehículo');
  add(0x0E, 1, 'Avance de encendido', '°', (d) => d[0] / 2 - 64, -20, 50, 'Motor');
  add(0x0F, 1, 'Temperatura del aire de admisión', '°C', (d) => tmp(d[0]), -40, 80, 'Aire');
  add(0x10, 2, 'Caudal de aire (MAF)', 'g/s', (d) => w(d[0], d[1]) / 100, 0, 200, 'Aire');
  add(0x11, 1, 'Posición de mariposa', '%', (d) => pct(d[0]), 0, 100, 'Aire');
  add(0x12, 1, 'Aire secundario comandado', '', (d) => en('air', d[0]), null, null, 'Emisiones');
  add(0x13, 1, 'Sondas lambda presentes (2 bancos)', '', (d) => sensorsList(d[0], 2), null, null, 'Sondas', { st: true });
  const O2N13 = ['banco 1 sensor 1', 'banco 1 sensor 2', 'banco 1 sensor 3', 'banco 1 sensor 4', 'banco 2 sensor 1', 'banco 2 sensor 2', 'banco 2 sensor 3', 'banco 2 sensor 4'];
  for (let i = 0; i < 8; i++) add(0x14 + i, 2, 'Sonda lambda ' + O2N13[i], 'V', (d) => [['Tensión', d[0] / 200, 'V'], ['Corrección', d[1] === 0xff ? 'no usa' : trim(d[1]), d[1] === 0xff ? '' : '%']], 0, 1.275, 'Sondas');
  add(0x1C, 1, 'Norma OBD del vehículo', '', (d) => en('std', d[0]), null, null, 'Estado', { st: true });
  add(0x1D, 1, 'Sondas lambda presentes (4 bancos)', '', (d) => sensorsList(d[0], 4), null, null, 'Sondas', { st: true });
  add(0x1E, 1, 'Toma de fuerza (PTO)', '', (d) => (d[0] & 1 ? 'activa' : 'inactiva'), null, null, 'Vehículo');
  add(0x1F, 2, 'Tiempo desde el arranque', 's', (d) => w(d[0], d[1]), 0, 3600, 'Motor');
  // 21–3F
  add(0x21, 2, 'Distancia con el testigo encendido', 'km', (d) => w(d[0], d[1]), 0, 65535, 'Estado');
  add(0x22, 2, 'Presión de rail (relativa al vacío)', 'kPa', (d) => w(d[0], d[1]) * 0.079, 0, 5178, 'Combustible');
  add(0x23, 2, 'Presión de rail', 'kPa', (d) => w(d[0], d[1]) * 10, 0, 655350, 'Combustible');
  for (let i = 0; i < 8; i++) add(0x24 + i, 4, 'Sonda ' + (i + 1) + ': lambda y tensión', 'λ', (d) => [['Lambda', lam(d[0], d[1]), 'λ'], ['Tensión', w(d[2], d[3]) * 8 / 65536, 'V']], 0, 2, 'Sondas');
  add(0x2C, 1, 'EGR comandada', '%', (d) => pct(d[0]), 0, 100, 'Emisiones');
  add(0x2D, 1, 'Error de EGR', '%', (d) => trim(d[0]), -100, 100, 'Emisiones');
  add(0x2E, 1, 'Purga de canister comandada', '%', (d) => pct(d[0]), 0, 100, 'Emisiones');
  add(0x2F, 1, 'Nivel de combustible', '%', (d) => pct(d[0]), 0, 100, 'Combustible');
  add(0x30, 1, 'Calentamientos desde el borrado de códigos', '', (d) => d[0], 0, 255, 'Estado');
  add(0x31, 2, 'Distancia desde el borrado de códigos', 'km', (d) => w(d[0], d[1]), 0, 65535, 'Estado');
  add(0x32, 2, 'Presión de vapor del canister', 'Pa', (d) => s16(d[0], d[1]) / 4, -8192, 8192, 'Emisiones');
  add(0x33, 1, 'Presión atmosférica', 'kPa', (d) => d[0], 0, 255, 'Aire');
  for (let i = 0; i < 8; i++) add(0x34 + i, 4, 'Sonda ' + (i + 1) + ': lambda y corriente', 'λ', (d) => [['Lambda', lam(d[0], d[1]), 'λ'], ['Corriente', w(d[2], d[3]) / 256 - 128, 'mA']], 0, 2, 'Sondas');
  add(0x3C, 2, 'Temperatura del catalizador, banco 1 sensor 1', '°C', (d) => w(d[0], d[1]) / 10 - 40, -40, 1000, 'Emisiones');
  add(0x3D, 2, 'Temperatura del catalizador, banco 2 sensor 1', '°C', (d) => w(d[0], d[1]) / 10 - 40, -40, 1000, 'Emisiones');
  add(0x3E, 2, 'Temperatura del catalizador, banco 1 sensor 2', '°C', (d) => w(d[0], d[1]) / 10 - 40, -40, 1000, 'Emisiones');
  add(0x3F, 2, 'Temperatura del catalizador, banco 2 sensor 2', '°C', (d) => w(d[0], d[1]) / 10 - 40, -40, 1000, 'Emisiones');
  // 41–5F
  add(0x41, 4, 'Monitores de este ciclo', '', (d) => monitors(d), null, null, 'Estado');
  add(0x42, 2, 'Tensión de la computadora', 'V', (d) => w(d[0], d[1]) / 1000, 9, 16, 'Vehículo');
  add(0x43, 2, 'Carga absoluta', '%', (d) => w(d[0], d[1]) * 100 / 255, 0, 400, 'Motor');
  add(0x44, 2, 'Lambda comandada', 'λ', (d) => lam(d[0], d[1]), 0.5, 1.5, 'Mezcla');
  add(0x45, 1, 'Posición relativa de mariposa', '%', (d) => pct(d[0]), 0, 100, 'Aire');
  add(0x46, 1, 'Temperatura ambiente', '°C', (d) => tmp(d[0]), -40, 60, 'Vehículo');
  add(0x47, 1, 'Posición absoluta de mariposa B', '%', (d) => pct(d[0]), 0, 100, 'Aire');
  add(0x48, 1, 'Posición absoluta de mariposa C', '%', (d) => pct(d[0]), 0, 100, 'Aire');
  add(0x49, 1, 'Posición del pedal D', '%', (d) => pct(d[0]), 0, 100, 'Aire');
  add(0x4A, 1, 'Posición del pedal E', '%', (d) => pct(d[0]), 0, 100, 'Aire');
  add(0x4B, 1, 'Posición del pedal F', '%', (d) => pct(d[0]), 0, 100, 'Aire');
  add(0x4C, 1, 'Mariposa comandada', '%', (d) => pct(d[0]), 0, 100, 'Aire');
  add(0x4D, 2, 'Tiempo con el testigo encendido', 'min', (d) => w(d[0], d[1]), 0, 65535, 'Estado');
  add(0x4E, 2, 'Tiempo desde el borrado de códigos', 'min', (d) => w(d[0], d[1]), 0, 65535, 'Estado');
  add(0x4F, 4, 'Máximos: lambda, tensión y corriente de sonda, MAP', '', (d) => [['Lambda máx.', d[0], ''], ['Tensión sonda máx.', d[1], 'V'], ['Corriente sonda máx.', d[2], 'mA'], ['MAP máx.', d[3] * 10, 'kPa']], null, null, 'Estado', { st: true });
  add(0x50, 4, 'Caudal de aire máximo', 'g/s', (d) => d[0] * 10, 0, 2550, 'Estado', { st: true });
  add(0x51, 1, 'Tipo de combustible', '', (d) => en('fueltype', d[0]), null, null, 'Combustible', { st: true });
  add(0x52, 1, 'Porcentaje de etanol', '%', (d) => pct(d[0]), 0, 100, 'Combustible');
  add(0x53, 2, 'Presión absoluta del canister', 'kPa', (d) => w(d[0], d[1]) / 200, 0, 327, 'Emisiones');
  add(0x54, 2, 'Presión del canister', 'Pa', (d) => s16(d[0], d[1]), -32768, 32767, 'Emisiones');
  add(0x55, 2, 'Corrección corta de sonda 2, bancos 1 y 3', '%', (d) => [['Banco 1', trim(d[0]), '%'], ['Banco 3', trim(d[1]), '%']], -100, 100, 'Mezcla');
  add(0x56, 2, 'Corrección larga de sonda 2, bancos 1 y 3', '%', (d) => [['Banco 1', trim(d[0]), '%'], ['Banco 3', trim(d[1]), '%']], -100, 100, 'Mezcla');
  add(0x57, 2, 'Corrección corta de sonda 2, bancos 2 y 4', '%', (d) => [['Banco 2', trim(d[0]), '%'], ['Banco 4', trim(d[1]), '%']], -100, 100, 'Mezcla');
  add(0x58, 2, 'Corrección larga de sonda 2, bancos 2 y 4', '%', (d) => [['Banco 2', trim(d[0]), '%'], ['Banco 4', trim(d[1]), '%']], -100, 100, 'Mezcla');
  add(0x59, 2, 'Presión absoluta de rail', 'kPa', (d) => w(d[0], d[1]) * 10, 0, 655350, 'Combustible');
  add(0x5A, 1, 'Posición relativa del pedal', '%', (d) => pct(d[0]), 0, 100, 'Aire');
  add(0x5B, 1, 'Vida de la batería híbrida', '%', (d) => pct(d[0]), 0, 100, 'Vehículo');
  add(0x5C, 1, 'Temperatura del aceite', '°C', (d) => tmp(d[0]), -40, 160, 'Motor');
  add(0x5D, 2, 'Inicio de inyección', '°', (d) => w(d[0], d[1]) / 128 - 210, -210, 302, 'Combustible');
  add(0x5E, 2, 'Consumo de combustible', 'L/h', (d) => w(d[0], d[1]) / 20, 0, 30, 'Combustible');
  add(0x5F, 1, 'Norma de emisiones', '', (d) => 'Código ' + d[0], null, null, 'Estado', { st: true });
  // 61–7F
  add(0x61, 1, 'Torque pedido por el conductor', '%', (d) => tq(d[0]), -125, 130, 'Motor', { b: true });
  add(0x62, 1, 'Torque real del motor', '%', (d) => tq(d[0]), -125, 130, 'Motor', { b: true });
  add(0x63, 2, 'Torque de referencia', 'Nm', (d) => w(d[0], d[1]), 0, 65535, 'Motor', { st: true, b: true });
  add(0x64, 5, 'Torque en puntos de operación', '%', (d) => [['Ralentí', tq(d[0]), '%'], ['Punto 1', tq(d[1]), '%'], ['Punto 2', tq(d[2]), '%'], ['Punto 3', tq(d[3]), '%'], ['Punto 4', tq(d[4]), '%']], -125, 130, 'Motor', { st: true });
  raw(0x65, 2, 'Entradas y salidas auxiliares', 'Vehículo');
  add(0x66, 5, 'Caudal de aire (sensores A y B)', 'g/s', (d) => [['Sensor A', w(d[1], d[2]) / 32, 'g/s'], ['Sensor B', w(d[3], d[4]) / 32, 'g/s']], 0, 2048, 'Aire');
  add(0x67, 3, 'Temperatura del refrigerante (sensores 1 y 2)', '°C', (d) => [['Sensor 1', tmp(d[1]), '°C'], ['Sensor 2', tmp(d[2]), '°C']], -40, 130, 'Motor');
  add(0x68, 3, 'Temperatura de admisión (sensores 1 y 2)', '°C', (d) => [['Sensor 1', tmp(d[1]), '°C'], ['Sensor 2', tmp(d[2]), '°C']], -40, 80, 'Aire', { l: 0 });
  raw(0x69, 7, 'EGR comandada y error', 'Emisiones');
  raw(0x6A, 5, 'Admisión diésel comandada', 'Aire');
  raw(0x6B, 5, 'Temperatura de EGR', 'Emisiones');
  raw(0x6C, 5, 'Control de mariposa comandado', 'Aire');
  raw(0x6D, 11, 'Control de presión de combustible', 'Combustible');
  raw(0x6E, 9, 'Control de presión de inyección', 'Combustible');
  raw(0x6F, 3, 'Presión de entrada del turbo', 'Turbo');
  raw(0x70, 10, 'Control de presión de turbo', 'Turbo');
  raw(0x71, 6, 'Control de turbina de geometría variable', 'Turbo');
  raw(0x72, 5, 'Control de wastegate', 'Turbo');
  raw(0x73, 5, 'Presión de escape', 'Emisiones');
  raw(0x74, 5, 'RPM del turbo', 'Turbo');
  raw(0x75, 7, 'Temperatura del turbo A', 'Turbo');
  raw(0x76, 7, 'Temperatura del turbo B', 'Turbo');
  raw(0x77, 5, 'Temperatura del intercooler', 'Turbo');
  raw(0x78, 9, 'Temperatura de escape, banco 1', 'Emisiones');
  raw(0x79, 9, 'Temperatura de escape, banco 2', 'Emisiones');
  raw(0x7A, 7, 'Presión diferencial del filtro de partículas, banco 1', 'Emisiones');
  raw(0x7B, 7, 'Presión diferencial del filtro de partículas, banco 2', 'Emisiones');
  raw(0x7C, 9, 'Temperatura del filtro de partículas', 'Emisiones');
  raw(0x7D, 1, 'Estado de área NTE de NOx', 'Emisiones');
  raw(0x7E, 1, 'Estado de área NTE de partículas', 'Emisiones');
  raw(0x7F, 13, 'Tiempo de funcionamiento del motor', 'Motor');
  // 81–9F
  raw(0x81, 41, 'Tiempo de funcionamiento con AECD 1–5', 'Emisiones');
  raw(0x82, 41, 'Tiempo de funcionamiento con AECD 6–10', 'Emisiones');
  raw(0x83, 9, 'Sensor de NOx', 'Emisiones');
  add(0x84, 1, 'Temperatura de superficie del múltiple', '°C', (d) => tmp(d[0]), -40, 215, 'Motor');
  raw(0x85, 10, 'Sistema de reactivo de NOx', 'Emisiones');
  raw(0x86, 5, 'Sensor de partículas', 'Emisiones');
  add(0x87, 5, 'Presión absoluta de admisión (sensores A y B)', 'kPa', (d) => [['Sensor A', w(d[1], d[2]) / 32, 'kPa'], ['Sensor B', w(d[3], d[4]) / 32, 'kPa']], 0, 2048, 'Aire');
  raw(0x88, 13, 'Sistema de inducción SCR', 'Emisiones');
  raw(0x89, 41, 'Tiempo de funcionamiento con AECD 11–15', 'Emisiones');
  raw(0x8A, 41, 'Tiempo de funcionamiento con AECD 16–20', 'Emisiones');
  raw(0x8B, 7, 'Postratamiento diésel', 'Emisiones');
  raw(0x8C, 17, 'Sonda lambda de banda ancha', 'Sondas');
  add(0x8D, 1, 'Posición de mariposa G', '%', (d) => pct(d[0]), 0, 100, 'Aire', { b: true });
  add(0x8E, 1, 'Torque de fricción del motor', '%', (d) => tq(d[0]), -125, 130, 'Motor', { b: true });
  raw(0x8F, 7, 'Sensor de partículas, bancos 1 y 2', 'Emisiones');
  raw(0x90, 3, 'Información del sistema WWH-OBD', 'Estado');
  raw(0x91, 5, 'Información de la ECU WWH-OBD', 'Estado');
  raw(0x92, 2, 'Sistema de control de combustible', 'Combustible');
  raw(0x93, 3, 'Contadores WWH-OBD', 'Estado');
  raw(0x94, 12, 'Advertencia de NOx', 'Emisiones');
  raw(0x98, 9, 'Temperatura de escape, banco 1 (sensores 5–8)', 'Emisiones');
  raw(0x99, 9, 'Temperatura de escape, banco 2 (sensores 5–8)', 'Emisiones');
  raw(0x9A, 6, 'Sistema híbrido o eléctrico', 'Vehículo');
  raw(0x9B, 4, 'Sensor de urea (AdBlue)', 'Emisiones');
  raw(0x9C, 17, 'Datos de sonda lambda', 'Sondas');
  raw(0x9D, 4, 'Consumo de combustible del motor', 'Combustible');
  add(0x9E, 2, 'Caudal de escape', 'kg/h', (d) => w(d[0], d[1]) / 5, 0, 13107, 'Emisiones');
  raw(0x9F, 9, 'Uso de cada sistema de combustible', 'Combustible');
  // A1–C8
  raw(0xA1, 9, 'Sensor de NOx corregido', 'Emisiones');
  add(0xA2, 2, 'Combustible por cilindro', 'mg/carrera', (d) => w(d[0], d[1]) / 32, 0, 2048, 'Combustible');
  raw(0xA3, 9, 'Presión de vapor del canister (detalle)', 'Emisiones');
  add(0xA4, 4, 'Marcha real de la caja', '', (d) => [['Marcha', (d[2] >> 4) || 'neutro', ''], ['Relación', w(d[2] & 0x0f, d[3]) / 1000, '']], null, null, 'Vehículo');
  raw(0xA5, 4, 'Dosificación de urea comandada', 'Emisiones');
  add(0xA6, 4, 'Odómetro', 'km', (d) => (d[0] * 16777216 + d[1] * 65536 + d[2] * 256 + d[3]) / 10, 0, 1e7, 'Vehículo');
  raw(0xA7, 4, 'Concentración de NOx, sensores 3 y 4', 'Emisiones');
  raw(0xA8, 4, 'NOx corregido, sensores 3 y 4', 'Emisiones');
  raw(0xA9, 4, 'Interruptor de desactivación de ABS', 'Vehículo');
  raw(0xAA, 0, 'Velocidad límite', 'Vehículo');
  raw(0xAB, 0, 'Sistema de reducción de NOx', 'Emisiones');
  raw(0xAC, 0, 'Sensor de presión de combustible de alta', 'Combustible');
  raw(0xAD, 0, 'Sensor de temperatura del combustible', 'Combustible');
  raw(0xAE, 0, 'Estado de la batería', 'Vehículo');
  raw(0xAF, 0, 'Estado de carga de la batería', 'Vehículo');
  for (let p = 0xB0; p <= 0xC8; p++) if (p !== 0xC0) raw(p, 0, 'PID ' + H(p) + ' (definición reciente o del fabricante)', 'Otros');

  // Normaliza: los de largo 0 se piden solos y se muestran en crudo con lo que venga.
  for (const e of T) { if (e.l === 0) e.b = false; e.id = H(e.p); }
  const byPid = new Map(T.map((e) => [e.p, e]));
  const BITMAP = [0x00, 0x20, 0x40, 0x60, 0x80, 0xA0, 0xC0, 0xE0];

  function sensorsList(a, banks) {
    const out = []; const per = 8 / banks;
    for (let i = 0; i < 8; i++) if (a & (1 << i)) out.push('B' + (Math.floor(i / per) + 1) + 'S' + ((i % per) + 1));
    return out.join(', ') || 'ninguna';
  }
  function monitors(d) {
    const spark = !(d[1] & 0x08);
    const names = spark ? ['Catalizador', 'Catalizador calefaccionado', 'Canister', 'Aire secundario', '—', 'Sondas', 'Calentador de sondas', 'EGR / VVT'] : ['Catalizador NMHC', 'Catalizador NOx', '—', 'Presión de turbo', '—', 'Gases de escape', 'Filtro de partículas', 'EGR / VVT'];
    const base = [['Fallas de encendido', d[1] & 1, d[1] & 0x10], ['Sistema de combustible', d[1] & 2, d[1] & 0x20], ['Componentes', d[1] & 4, d[1] & 0x40]];
    for (let i = 0; i < 8; i++) if (names[i] !== '—') base.push([names[i], d[2] & (1 << i), d[3] & (1 << i)]);
    return base.filter((m) => m[1]).map((m) => [m[0], m[2] ? 'incompleto' : 'completo', '']);
  }
  function decodeDTC(a, b) {
    if (!a && !b) return null;
    return 'PCBU'[a >> 6] + ((a >> 4) & 3) + H(a & 0x0f)[1] + H(b);
  }

  // ---------- Parser de respuestas del ELM327 ----------
  // Configuración esperada: ATH1 (encabezados) y ATS0 (sin espacios); también tolera espacios.
  // proto: número de ATDPN (1..9 o A..C). Devuelve {err, ecus:{hdr: bytes}, frames:{hdr:[bytes]}}.
  const ERRS = ['NO DATA', 'UNABLE TO CONNECT', 'CAN ERROR', 'BUS ERROR', 'BUS BUSY', 'FB ERROR', 'DATA ERROR', 'STOPPED', 'BUFFER FULL', 'ERR', '?', 'ACT ALERT', 'LV RESET', 'BUS INIT: ...ERROR'];
  function parse(text, proto) {
    const lines = String(text).replace(/>/g, '').split(/[\r\n]+/).map((l) => l.trim()).filter(Boolean)
      .filter((l) => !/^SEARCHING/i.test(l) && !/^BUS INIT/i.test(l) || /ERROR/.test(l));
    const res = { err: null, ecus: {}, frames: {}, lines };
    const pn = parseInt(String(proto || '6').replace(/^A/i, ''), 16);
    const isCan = pn >= 6;
    const hdrLen = pn === 7 || pn === 9 || pn === 0xB ? 8 : 3;
    const isoTp = {};
    for (const l0 of lines) {
      const up = l0.toUpperCase();
      if (ERRS.some((e) => up.startsWith(e))) { res.err = res.err || up; continue; }
      let l = l0.replace(/\s+/g, '');
      // Formato sin encabezados (si el adaptador ignora ATH1): "00B", "0:410C..", "1:...".
      const mm = l.match(/^([0-9A-F]):([0-9A-F]+)$/i);
      if (isCan && mm) { const k = '7E8'; if (mm[1] === '0') isoTp[k] = { n: isoTp[k] ? isoTp[k].n : 4095, d: [] }; if (isoTp[k]) isoTp[k].d.push(...hexToBytes(mm[2])); continue; }
      if (isCan && /^[0-9A-F]{3}$/i.test(l)) { isoTp['7E8'] = { n: parseInt(l, 16), d: [] }; continue; }
      if (!/^[0-9A-F]+$/i.test(l)) { continue; }
      if (isCan && hdrLen === 3 && l.length % 2 === 0) { res.ecus['7E8'] = hexToBytes(l); (res.frames['7E8'] = res.frames['7E8'] || []).push(hexToBytes(l)); continue; }
      if (isCan) {
        if (l.length <= hdrLen) continue;
        const hdr = l.substr(0, hdrLen).toUpperCase();
        const b = hexToBytes(l.substr(hdrLen));
        (res.frames[hdr] = res.frames[hdr] || []).push(b);
        const t = b[0] >> 4;
        if (t === 0) { res.ecus[hdr] = b.slice(1, 1 + (b[0] & 0x0f)); }
        else if (t === 1) { const n = ((b[0] & 0x0f) << 8) | b[1]; isoTp[hdr] = { n, d: b.slice(2) }; }
        else if (t === 2 && isoTp[hdr]) { isoTp[hdr].d.push(...b.slice(1)); }
      } else {
        // Protocolos viejos: 3 bytes de encabezado, datos, checksum.
        const b = hexToBytes(l);
        if (b.length < 5) continue;
        const hdr = H(b[2]);
        const data = b.slice(3, -1);
        (res.frames[hdr] = res.frames[hdr] || []).push(data);
        res.ecus[hdr] = (res.ecus[hdr] || []).concat(data);
      }
    }
    for (const h in isoTp) { if (isoTp[h].d.length < isoTp[h].n && isoTp[h].n !== 4095) res.incomplete = true; res.ecus[h] = isoTp[h].d.slice(0, isoTp[h].n); }
    if (!Object.keys(res.ecus).length && !res.err) res.err = lines.length ? 'SIN DATOS VÁLIDOS' : 'VACÍO';
    return res;
  }
  // Elige la ECU de motor: 7E8 / 18DAF110 / 10, o la primera que respondió.
  function mainEcu(res) {
    const k = Object.keys(res.ecus);
    return k.find((h) => h === '7E8' || h === '18DAF110' || h === '10') || k.sort()[0];
  }

  // Respuesta de modo 01 (uno o varios PIDs) -> {pid: bytes}
  function split01(data, expected) {
    const out = {};
    if (!data || data[0] !== 0x41) return out;
    let i = 1;
    while (i < data.length) {
      const p = data[i]; const e = byPid.get(p);
      let L = BITMAP.includes(p) ? 4 : e ? e.l : 0;
      if (!L) { // largo desconocido: sólo vale si era el único pedido
        if (expected && expected.length === 1 && expected[0] === p) { out[p] = data.slice(i + 1); }
        break;
      }
      out[p] = data.slice(i + 1, i + 1 + L);
      i += 1 + L;
    }
    return out;
  }
  function bitmapToPids(base, d) {
    const out = [];
    for (let i = 0; i < 32; i++) if (d[i >> 3] & (0x80 >> (i & 7))) out.push(base + i + 1);
    return out;
  }
  function decode(p, bytes) {
    const e = byPid.get(p);
    if (!e || !e.f || (e.l && bytes.length < e.l)) return { raw: bytesToHex(bytes), v: null, vals: null };
    let r; try { r = e.f(bytes); } catch (x) { return { raw: bytesToHex(bytes), v: null }; }
    if (Array.isArray(r)) return { raw: bytesToHex(bytes), v: typeof r[0][1] === 'number' ? r[0][1] : null, vals: r, txt: typeof r[0][1] === 'number' ? null : r[0][1] };
    if (typeof r === 'number') return { raw: bytesToHex(bytes), v: r };
    return { raw: bytesToHex(bytes), v: null, txt: r };
  }
  // Códigos de falla desde respuesta de modo 03/07/0A.
  // sid: servicio esperado en la respuesta (0x43 para 03, 0x47 para 07, 0x4A para 0A). Descarta respuestas de otro pedido.
  function dtcs(res, isCan, sid) {
    const out = [];
    const ok = (b) => (sid ? b === sid : [0x43, 0x47, 0x4A].includes(b));
    for (const h in res.ecus) {
      if (isCan) {
        const d = res.ecus[h];
        if (!ok(d[0])) continue;
        for (let i = 2; i + 1 < d.length; i += 2) { const c = decodeDTC(d[i], d[i + 1]); if (c) out.push({ ecu: h, code: c }); }
      } else {
        for (const d of res.frames[h] || []) { if (!ok(d[0])) continue; for (let i = 1; i + 1 < d.length; i += 2) { const c = decodeDTC(d[i], d[i + 1]); if (c) out.push({ ecu: h, code: c }); } }
      }
    }
    return out;
  }
  function vin(res) {
    const h = mainEcu(res); const d = res.ecus[h] || [];
    const s = String.fromCharCode(...d.filter((x) => x >= 0x30 && x <= 0x5a));
    return s.length >= 17 ? s.slice(-17) : s || null;
  }

  // ---------- ELM327 simulado (modo demo y pruebas) ----------
  function FakeELM() {
    const st = { h: false, s: true, e: true, t0: Date.now(), hdr: '7DF' };
    const supported = [0x01, 0x03, 0x04, 0x05, 0x06, 0x07, 0x0B, 0x0C, 0x0D, 0x0E, 0x0F, 0x10, 0x11, 0x13, 0x14, 0x15, 0x1C, 0x1F, 0x21, 0x2F, 0x30, 0x31, 0x33, 0x3C, 0x42, 0x43, 0x44, 0x45, 0x46, 0x47, 0x49, 0x4A, 0x4C, 0x51, 0x5C, 0xA6];
    const bm = (base) => { const b = [0, 0, 0, 0]; for (const p of supported) if (p > base && p <= base + 32) { const i = p - base - 1; b[i >> 3] |= 0x80 >> (i & 7); } if (supported.some((p) => p > base + 32)) b[3] |= 1; return b; };
    const sim = () => {
      const t = (Date.now() - st.t0) / 1000;
      const cyc = (t % 40) / 40; // ciclo de 40 s: ralentí, acelera, crucero, frena
      const spd = cyc < 0.15 ? 0 : cyc < 0.45 ? (cyc - 0.15) / 0.3 * 80 : cyc < 0.8 ? 80 + 6 * Math.sin(t) : Math.max(0, 80 - (cyc - 0.8) / 0.2 * 80);
      const gear = spd < 1 ? 0 : spd < 18 ? 1 : spd < 35 ? 2 : spd < 55 ? 3 : spd < 75 ? 4 : 5;
      const ratio = [0, 120, 70, 47, 36, 29][gear];
      const rpm = gear ? Math.max(850, spd * ratio + 40 * Math.sin(t * 3)) : 800 + 25 * Math.sin(t * 2);
      const acc = cyc > 0.15 && cyc < 0.45 ? 55 + 10 * Math.sin(t) : cyc < 0.8 && cyc >= 0.45 ? 18 : 0;
      const ect = Math.min(90, 25 + t * 1.2) + Math.sin(t / 7);
      return { t, spd, rpm, acc, ect, load: 18 + acc * 0.7, map: 30 + acc * 0.7 };
    };
    const val = (p) => {
      const s = sim();
      const enc = (v, k) => Math.max(0, Math.min(255, Math.round(v * k)));
      switch (p) {
        case 0x01: return [0x83, 0x07, 0xE1, 0x80];
        case 0x03: return [s.acc ? 2 : 2, 0];
        case 0x04: return [enc(s.load, 2.55)];
        case 0x05: return [enc(s.ect + 40, 1)];
        case 0x06: return [enc(128 + 4 * Math.sin(s.t * 2), 1)];
        case 0x07: return [124];
        case 0x0B: return [enc(s.map, 1)];
        case 0x0C: { const r = Math.round(s.rpm * 4); return [r >> 8, r & 255]; }
        case 0x0D: return [enc(s.spd, 1)];
        case 0x0E: return [enc((12 + s.acc / 5 + 64) * 2, 1)];
        case 0x0F: return [63 + 10];
        case 0x10: { const m = Math.round((2 + s.load * 0.25) * 100); return [m >> 8, m & 255]; }
        case 0x11: return [enc(14 + s.acc, 2.55)];
        case 0x13: return [0x03];
        case 0x14: return [enc(0.45 + 0.4 * Math.sin(s.t * 5), 200), 128];
        case 0x15: return [enc(0.65, 200), 0xff];
        case 0x1C: return [6];
        case 0x1F: { const r = Math.round(s.t); return [r >> 8, r & 255]; }
        case 0x21: return [0, 7];
        case 0x2F: return [43];
        case 0x30: return [255];
        case 0x31: return [0, 147];
        case 0x33: return [99];
        case 0x3C: { const c = Math.round((Math.min(600, 150 + s.t * 8) + 40) * 10); return [c >> 8, c & 255]; }
        case 0x42: { const v = Math.round((s.rpm > 0 ? 14.1 : 12.4) * 1000 + 50 * Math.sin(s.t)); return [v >> 8, v & 255]; }
        case 0x43: { const v = Math.round(s.load * 2.55); return [v >> 8, v & 255]; }
        case 0x44: return [0x80, 0x00];
        case 0x45: return [enc(s.acc, 2.55)];
        case 0x46: return [62];
        case 0x47: return [enc(14 + s.acc, 2.55)];
        case 0x49: return [enc(15 + s.acc * 0.8, 2.55)];
        case 0x4A: return [enc(7 + s.acc * 0.4, 2.55)];
        case 0x4C: return [enc(s.acc, 2.55)];
        case 0x51: return [1];
        case 0x5C: return [enc(s.ect + 40 - 3, 1)];
        case 0xA6: { const o = Math.round((87654.3 + s.t * s.spd / 3600) * 10); return [(o >>> 24) & 255, (o >> 16) & 255, (o >> 8) & 255, o & 255]; }
      }
      return null;
    };
    const frame = (hdr, payload) => { // ISO-TP como lo muestra el ELM con ATH1 + ATCAF1
      const sp = (b) => (st.s ? b.map(H).join(' ') : b.map(H).join(''));
      const pre = st.h ? hdr + (st.s ? ' ' : '') : '';
      const pad = (b) => b.concat(Array(8 - b.length).fill(0));
      if (payload.length <= 7) return pre + sp(st.h ? pad([payload.length, ...payload]) : payload);
      if (!st.h) { // formato sin encabezados: cuenta y líneas numeradas
        const out = [H(payload.length >> 8)[1] + H(payload.length & 255)];
        out.push('0:' + bytesToHex(payload.slice(0, 6)));
        let n = 1; for (let i = 6; i < payload.length; i += 7, n++) out.push((n % 16).toString(16).toUpperCase() + ':' + bytesToHex(payload.slice(i, i + 7)));
        return out.join('\r');
      }
      const out = [pre + sp([0x10 | (payload.length >> 8), payload.length & 255, ...payload.slice(0, 6)])];
      let sn = 1; for (let i = 6; i < payload.length; i += 7, sn++) out.push(pre + sp(pad([0x20 | (sn & 15), ...payload.slice(i, i + 7)])));
      return out.join('\r');
    };
    function answer(cmd) {
      const c = cmd.replace(/\s+/g, '').toUpperCase();
      if (c.startsWith('AT')) {
        const a = c.slice(2);
        if (a === 'Z' || a === 'WS') { Object.assign(st, { h: false, s: true, e: true, hdr: '7DF' }); return 'ELM327 v1.5 (simulado)'; }
        if (a === 'I') return 'ELM327 v1.5 (simulado)';
        if (a === 'RV') return (sim().rpm > 0 ? 14.1 : 12.3).toFixed(1) + 'V';
        if (a === 'DPN') return 'A6';
        if (a === 'DP') return 'AUTO, ISO 15765-4 (CAN 11/500)';
        if (a.startsWith('H')) st.h = a[1] === '1';
        if (a.startsWith('S') && (a[1] === '0' || a[1] === '1') && a.length === 2) st.s = a[1] === '1';
        if (a.startsWith('E')) st.e = a[1] === '1';
        if (a.startsWith('SH')) st.hdr = a.slice(2);
        return 'OK';
      }
      if (!/^[0-9A-F]+$/.test(c)) return '?';
      const body = c.length % 2 ? c.slice(0, -1) : c;
      const mode = parseInt(body.substr(0, 2), 16);
      // Como la ECU Marelli del Tiggo 2: por dirección física rechaza los modos estándar (7F xx 11).
      const phys = st.hdr === '7E0';
      if (phys && mode <= 0x0A) return frame('7E8', [0x7F, mode, 0x11]);
      if (!phys && mode === 0x22) return 'NO DATA';
      if (mode === 0x01) {
        const pids = hexToBytes(body.slice(2));
        const out = [0x41];
        for (const p of pids) {
          if (BITMAP.includes(p)) { out.push(p, ...bm(p)); continue; }
          const v = supported.includes(p) ? val(p) : null;
          if (v) out.push(p, ...v);
        }
        return out.length > 1 ? frame('7E8', out) : 'NO DATA';
      }
      if (mode === 0x03) return frame('7E8', [0x43, 3, 0x00, 0x11, 0x03, 0x40, 0x02, 0x3D]);
      if (mode === 0x07 || mode === 0x0A) return 'NO DATA';
      if (mode === 0x02) {
        const p = parseInt(body.substr(2, 2), 16);
        if (p === 0x02) return frame('7E8', [0x42, 0x02, 0x00, 0x00, 0x11]);
        if (p === 0x00) return frame('7E8', [0x42, 0x00, 0x00, 0x7E, 0x3E, 0x80, 0x00]);
        const ff = { 0x03: [2, 0], 0x04: [0x33], 0x05: [0x81], 0x06: [0x80], 0x07: [0x7F], 0x0B: [0x67], 0x0C: [0x17, 0xE4], 0x0D: [0x1D], 0x0E: [0x12], 0x0F: [0x48], 0x11: [0xD8] }[p];
        return ff ? frame('7E8', [0x42, p, 0x00, ...ff]) : 'NO DATA';
      }
      if (mode === 0x09) {
        const p = parseInt(body.substr(2, 2), 16);
        if (p === 0x00) return frame('7E8', [0x49, 0x00, 0x55, 0x40, 0x00, 0x00]);
        if (p === 0x02) return frame('7E8', [0x49, 0x02, 0x01, ...'SIMULADO000000001'.split('').map((x) => x.charCodeAt(0))]);
        return 'NO DATA';
      }
      if (mode === 0x22) {
        const did = body.substr(2, 4); const s = sim();
        const w16 = (v) => { v = Math.max(0, Math.min(65535, Math.round(v))); return [v >> 8, v & 255]; };
        const m = { '0104': w16(s.rpm * 4), '0108': w16(s.spd * 100), '0103': [Math.round((s.ect + 48) / 0.75)], '010A': w16(14.1 * 2560), '01A3': w16(s.map * 256) }[did];
        return m ? frame('7E8', [0x62, parseInt(did.substr(0, 2), 16), parseInt(did.substr(2, 2), 16), ...m]) : frame('7E8', [0x7F, 0x22, 0x31]);
      }
      return frame('7E8', [0x7F, mode, 0x11]);
    }
    return { answer, sim };
  }

  // ---------- Fórmulas de datos propios (evaluador sin eval) ----------
  // Variables A..Z = bytes de la respuesta; operadores + - * / y paréntesis; funciones de FN.
  const FN = {
    U16: (a, b) => a * 256 + b, S16: (a, b) => { const v = a * 256 + b; return v > 32767 ? v - 65536 : v; },
    S8: (a) => (a > 127 ? a - 256 : a), U24: (a, b, c) => a * 65536 + b * 256 + c, U32: (a, b, c, d) => a * 16777216 + b * 65536 + c * 256 + d,
    BIT: (a, n) => (a >> n) & 1, MIN: Math.min, MAX: Math.max, ABS: Math.abs
  };
  function compile(src) {
    const s = String(src).toUpperCase().replace(/\s+/g, '');
    if (!s || s.length > 120) throw new Error('fórmula vacía o demasiado larga');
    let i = 0;
    const expr = () => { let n = term(); while (s[i] === '+' || s[i] === '-') { const o = s[i++], l = n, r = term(); n = o === '+' ? (d) => l(d) + r(d) : (d) => l(d) - r(d); } return n; };
    const term = () => { let n = unary(); while (s[i] === '*' || s[i] === '/') { const o = s[i++], l = n, r = unary(); n = o === '*' ? (d) => l(d) * r(d) : (d) => l(d) / r(d); } return n; };
    const unary = () => { if (s[i] === '-') { i++; const r = unary(); return (d) => -r(d); } return atom(); };
    const atom = () => {
      if (s[i] === '(') { i++; const n = expr(); if (s[i++] !== ')') throw new Error('falta cerrar un paréntesis'); return n; }
      let m = /^[0-9]*\.?[0-9]+/.exec(s.slice(i));
      if (m) { i += m[0].length; const v = parseFloat(m[0]); return () => v; }
      m = /^[A-Z][A-Z0-9]*/.exec(s.slice(i));
      if (m) {
        i += m[0].length; const name = m[0];
        if (s[i] === '(') {
          const f = FN[name]; if (!f) throw new Error('función desconocida: ' + name);
          i++; const args = [];
          if (s[i] !== ')') { args.push(expr()); while (s[i] === ',') { i++; args.push(expr()); } }
          if (s[i++] !== ')') throw new Error('falta cerrar un paréntesis');
          return (d) => f(...args.map((a) => a(d)));
        }
        if (name.length === 1) { const k = name.charCodeAt(0) - 65; return (d) => (k < d.length ? d[k] : NaN); }
        throw new Error('variable desconocida: ' + name);
      }
      throw new Error('no entiendo "' + s.slice(i, i + 8) + '"');
    };
    const f = expr();
    if (i < s.length) throw new Error('sobra "' + s.slice(i) + '"');
    return f;
  }
  const READ_REQ = /^(22|21|01|09)[0-9A-F]{2,6}$/;
  function registerCustom(list) {
    for (let i = T.length - 1; i >= 0; i--) if (T[i].custom) { byPid.delete(T[i].p); T.splice(i, 1); }
    const errs = [];
    list.forEach((x, i) => {
      try {
        const req = String(x.req || '').replace(/\s+/g, '').toUpperCase();
        if (!READ_REQ.test(req)) throw new Error('pedido inválido: sólo lecturas (modos 01, 09, 21 y 22)');
        const fn = x.formula ? compile(x.formula) : null;
        const e = { p: 0x10000 + i, id: req.slice(0, 2) + ':' + req.slice(2), n: String(x.name || req).slice(0, 80), u: String(x.unit || '').slice(0, 12), l: 0, f: fn,
          lo: fn ? (x.min != null ? +x.min : 0) : null, hi: fn ? (x.max != null ? +x.max : 100) : null, c: String(x.cat || 'Propios').slice(0, 30), b: false, custom: true, req, formula: String(x.formula || ''), user: !!x.user };
        T.push(e); byPid.set(e.p, e);
      } catch (err) { errs.push((x.name || x.req || '?') + ': ' + err.message); }
    });
    return errs;
  }
  const byId = (id) => T.find((e) => e.id === id);

  // ---------- Perfiles de marca ----------
  const PROFILES = [{
    id: 'chery-marelli', name: 'Chery con ECU Marelli IAW 9GC (Tiggo 2 1.5)', cat: 'Chery (inferido)', wmi: ['LVV'],
    nota: 'Escalas deducidas comparando con las lecturas estándar en un Tiggo 2 2018; no hay documentación de Chery que las confirme.',
    pids: [
      { name: 'RPM (dato Chery)', req: '220104', formula: 'U16(A,B)/4', unit: 'rpm', min: 0, max: 7000 },
      { name: 'Velocidad (dato Chery)', req: '220108', formula: 'U16(A,B)/100', unit: 'km/h', min: 0, max: 200 },
      { name: 'Temperatura del motor (dato Chery)', req: '220103', formula: 'A*0.75-48', unit: '°C', min: -40, max: 130 },
      { name: 'Batería (dato Chery)', req: '22010A', formula: 'U16(A,B)/2560', unit: 'V', min: 9, max: 16 },
      { name: 'Presión de admisión (dato Chery)', req: '2201A3', formula: 'U16(A,B)/256', unit: 'kPa', min: 0, max: 255 },
      { name: 'Chery 010B (sin identificar)', req: '22010B' },
      { name: 'Chery 0452 (sin identificar)', req: '220452' }
    ]
  }];

  // ---------- Textos de códigos de falla ----------
  const DTC = {
    P0010: 'Actuador de la leva de admisión: circuito (banco 1)', P0011: 'Leva de admisión demasiado avanzada o sistema lento (banco 1)', P0012: 'Leva de admisión demasiado retrasada (banco 1)',
    P0013: 'Actuador de la leva de escape: circuito (banco 1)', P0014: 'Leva de escape demasiado avanzada (banco 1)', P0015: 'Leva de escape demasiado retrasada (banco 1)',
    P0016: 'Cigüeñal y leva no coinciden (banco 1, sensor A)', P0017: 'Cigüeñal y leva no coinciden (banco 1, sensor B)',
    P0030: 'Calentador de la sonda lambda: circuito (banco 1, sensor 1)', P0036: 'Calentador de la sonda lambda: circuito (banco 1, sensor 2)',
    P0100: 'Caudalímetro (MAF): circuito', P0101: 'Caudalímetro (MAF): fuera de rango', P0102: 'Caudalímetro (MAF): señal baja', P0103: 'Caudalímetro (MAF): señal alta',
    P0105: 'Sensor de presión de admisión (MAP): circuito', P0106: 'Sensor MAP: fuera de rango', P0107: 'Sensor MAP: señal baja', P0108: 'Sensor MAP: señal alta',
    P0110: 'Sensor de temperatura del aire: circuito', P0112: 'Sensor de temperatura del aire: señal baja', P0113: 'Sensor de temperatura del aire: señal alta',
    P0115: 'Sensor de temperatura del refrigerante: circuito', P0116: 'Sensor de temperatura del refrigerante: fuera de rango', P0117: 'Sensor de temperatura del refrigerante: señal baja', P0118: 'Sensor de temperatura del refrigerante: señal alta',
    P0120: 'Sensor de mariposa o pedal A: circuito', P0121: 'Sensor de mariposa o pedal A: fuera de rango', P0122: 'Sensor de mariposa o pedal A: señal baja', P0123: 'Sensor de mariposa o pedal A: señal alta',
    P0125: 'El motor no llega a la temperatura para regular la mezcla', P0128: 'Termostato: el motor no llega a la temperatura de trabajo',
    P0130: 'Sonda lambda: circuito (banco 1, sensor 1)', P0131: 'Sonda lambda: tensión baja (banco 1, sensor 1)', P0132: 'Sonda lambda: tensión alta (banco 1, sensor 1)', P0133: 'Sonda lambda: respuesta lenta (banco 1, sensor 1)', P0134: 'Sonda lambda: sin actividad (banco 1, sensor 1)', P0135: 'Calentador de la sonda lambda (banco 1, sensor 1)',
    P0136: 'Sonda lambda: circuito (banco 1, sensor 2)', P0137: 'Sonda lambda: tensión baja (banco 1, sensor 2)', P0138: 'Sonda lambda: tensión alta (banco 1, sensor 2)', P0140: 'Sonda lambda: sin actividad (banco 1, sensor 2)', P0141: 'Calentador de la sonda lambda (banco 1, sensor 2)',
    P0171: 'Mezcla pobre (banco 1)', P0172: 'Mezcla rica (banco 1)', P0174: 'Mezcla pobre (banco 2)', P0175: 'Mezcla rica (banco 2)',
    P0200: 'Inyectores: circuito', P0201: 'Inyector del cilindro 1: circuito', P0202: 'Inyector del cilindro 2: circuito', P0203: 'Inyector del cilindro 3: circuito', P0204: 'Inyector del cilindro 4: circuito',
    P023D: 'La presión de admisión (MAP) no coincide con la del sensor de sobrealimentación A',
    P0300: 'Fallas de encendido en varios cilindros', P0301: 'Falla de encendido en el cilindro 1', P0302: 'Falla de encendido en el cilindro 2', P0303: 'Falla de encendido en el cilindro 3', P0304: 'Falla de encendido en el cilindro 4', P0305: 'Falla de encendido en el cilindro 5', P0306: 'Falla de encendido en el cilindro 6',
    P0325: 'Sensor de detonación 1: circuito', P0335: 'Sensor de cigüeñal A: circuito', P0336: 'Sensor de cigüeñal A: fuera de rango',
    P0340: 'Sensor de leva A: circuito (banco 1)', P0341: 'Sensor de leva A: fuera de rango (banco 1)',
    P0351: 'Bobina A: circuito', P0352: 'Bobina B: circuito', P0353: 'Bobina C: circuito', P0354: 'Bobina D: circuito',
    P0400: 'EGR: flujo incorrecto', P0401: 'EGR: flujo insuficiente', P0420: 'Catalizador con eficiencia baja (banco 1)', P0430: 'Catalizador con eficiencia baja (banco 2)',
    P0440: 'Sistema de vapores de combustible (EVAP)', P0441: 'EVAP: purga incorrecta', P0442: 'EVAP: fuga chica', P0443: 'EVAP: válvula de purga, circuito', P0446: 'EVAP: venteo', P0455: 'EVAP: fuga grande', P0456: 'EVAP: fuga muy chica',
    P0500: 'Sensor de velocidad del vehículo', P0505: 'Control de ralentí', P0506: 'Ralentí más bajo de lo esperado', P0507: 'Ralentí más alto de lo esperado',
    P0560: 'Tensión del sistema', P0562: 'Tensión del sistema baja', P0563: 'Tensión del sistema alta',
    P0601: 'Computadora: error de memoria', P0606: 'Computadora: falla del procesador', P0700: 'La caja automática registró una falla',
    P2096: 'Mezcla pobre después del catalizador (banco 1)', P2097: 'Mezcla rica después del catalizador (banco 1)',
    P2135: 'Los dos sensores de mariposa no coinciden', P2138: 'Los dos sensores del pedal no coinciden',
    P2187: 'Mezcla pobre en ralentí (banco 1)', P2188: 'Mezcla rica en ralentí (banco 1)', P2195: 'Sonda lambda clavada en pobre (banco 1, sensor 1)', P2196: 'Sonda lambda clavada en rica (banco 1, sensor 1)',
    U0001: 'Bus CAN de alta velocidad', U0100: 'Sin comunicación con la computadora del motor', U0101: 'Sin comunicación con la computadora de la caja', U0121: 'Sin comunicación con el ABS', U0140: 'Sin comunicación con la computadora de carrocería', U0155: 'Sin comunicación con el tablero'
  };
  function dtcText(code) {
    if (DTC[code]) return DTC[code];
    const own = code[1] === '1' || (code[0] === 'P' && code[1] === '3' && code[2] < '4') ? ' (código propio de la marca)' : '';
    if (code[0] === 'B') return 'Carrocería' + own;
    if (code[0] === 'C') return 'Chasis' + own;
    if (code[0] === 'U') return 'Red de comunicación' + own;
    const area = { '0': 'Mezcla de aire y combustible', '1': 'Mezcla de aire y combustible', '2': 'Inyección', '3': 'Encendido o fallas de combustión', '4': 'Control de emisiones', '5': 'Velocidad, ralentí o entradas auxiliares', '6': 'Computadora y sus salidas', '7': 'Transmisión', '8': 'Transmisión', '9': 'Transmisión', 'A': 'Propulsión híbrida' }[code[2]] || 'Motor o transmisión';
    return area + own;
  }

  return { compile, registerCustom, byId, PROFILES, dtcText, READ_REQ, T, byPid, BITMAP, H, hexToBytes, bytesToHex, parse, mainEcu, split01, bitmapToPids, decode, dtcs, vin, decodeDTC, FakeELM };
})();
if (typeof module !== 'undefined') module.exports = OBD;
