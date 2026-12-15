# Foxio Car Diagnostics

Tablero OBD2 en vivo que corre en el navegador (Chrome para Android o de computadora) y habla por Web Bluetooth con adaptadores ELM327 BLE.

- Descubre qué datos informa cada auto (bitmaps del modo 01) y muestra sólo esos, entre los ~190 que define la norma.
- Consulta agrupando hasta 6 PIDs por pedido en autos CAN.
- Lee códigos de falla guardados, pendientes y permanentes, y la foto de la falla (modo 02). No borra códigos.
- Graba cada conexión en el teléfono (IndexedDB), con GPS y acelerómetro opcionales, y exporta a CSV.
- Se reconecta sola cada 1 o 5 minutos si Chrome recuerda el adaptador (`navigator.bluetooth.getDevices`).
- Puente con Claude: un buzón en un issue del repo privado `obd-bridge`.
- Vista de osciloscopio a pantalla completa para cada dato, con base de tiempo, amplitud, posición, pausa y cursor.
- Alertas arriba de todo: testigo de motor, códigos guardados y pendientes con su texto, y alarmas por umbral configurables.
- Datos propios de cada marca (pedidos de lectura con fórmula) y perfiles por marca. Incluye un perfil de Chery con ECU Marelli IAW 9GC cuyas escalas son inferidas, sin documentación del fabricante.
- Instalable desde Chrome (PWA) en Android y en computadora; funciona sin señal una vez abierta.
- Varios autos: cada auto guarda lo suyo (salud, datos propios, datos que informa). Se reconoce por el VIN, que la app pide por el modo 09 y, si no contesta, por 22F190 (así lo informa el Chery Tiggo). Si el auto no informa el VIN, la app pregunta qué auto es y lo recuerda para ese adaptador. Arriba se ve el auto activo, con un botón para cambiarlo y ver los datos de otro.
- Salud del auto: aprende cómo se comporta cada auto y avisa cuando algo cambia de forma sostenida (ver abajo).
- Simulador incluido para probar sin auto, también para Salud del auto.

Todo está en `index.html`, que arma `python3 src/build.py`. Fuentes en `src/` (`core.js`: tabla de PIDs, parser y simulador; `health.js`: cálculo de Salud del auto; `app.js`: transporte, driver, interfaz, registro y puente). Pruebas: `node src/test.js` y `node src/test_health.js`.

## Salud del auto

La app aprende cómo se comporta tu auto y te avisa cuando algo cambia de forma sostenida.

**Qué genera.** Avisos de cambio: "este número se apartó de lo normal para tu auto". No predice fallas con fecha. Cada número tiene un estado:

- *Aprendiendo:* todavía arma la referencia de tu auto.
- *Normal:* dentro de lo habitual para tu auto.
- *Cambió:* se apartó de lo habitual en 3 de los últimos 5 viajes. Conviene hacerlo revisar.
- *Fuera de rango:* lejos de lo que se ve en autos sanos, aunque siempre haya estado así.

Cuando un número cambia o queda fuera de rango, aparece arriba de todo junto a las otras alertas.

**Qué mira.** Cuatro números por viaje: la corrección de mezcla, la temperatura a la que trabaja el motor, la presión de admisión y, si tu auto lo informa, el caudal de aire. Un viaje cuenta si dura 10 minutos o más.

**Cómo aprende.** Los primeros 5 viajes ajustan cómo respira tu motor. Después necesita entre 10 y 40 viajes hasta que su referencia deja de moverse. Mientras aprende no avisa nada.

**Qué no es.** No es un diagnóstico y no predice cuándo va a fallar una pieza. Un aviso dice que algo cambió, no qué se rompió. Si no hay avisos, no quiere decir que el auto esté sano.

**Con cuánta anticipación.** No está medida. Ningún dato público permite medirla en autos de calle; se va a medir con el uso.

**Qué tan confiable es.** En pruebas con autos sin fallas dio menos de un aviso falso por auto y por año. En un motor de banco con fallas provocadas detectó pérdidas de aire grandes en la admisión y sensores de aire con errores de 10 % o más. No se probó todavía con fallas reales en autos de calle.

**Qué no cubre.** Catalizador, sondas de oxígeno, encendido, caja, frenos y todo lo que no pase por esos cuatro números. El testigo de motor y los códigos de falla se siguen mostrando aparte. En autos con GNC declarado no se aplica el límite absoluto de mezcla.

**Ayudá a mejorarlo.** Cuando hagas un service o una reparación, cargalo en la pantalla Salud del auto. La app guarda el caso con los viajes previos y vuelve a aprender desde cero. Los casos se pueden exportar en JSON, o Claude los puede leer por el puente con la operación `salud`.

**Simulador.** En la pantalla Salud del auto, los botones Auto sano, Fuga de admisión y Termostato abierto generan 45 viajes de ejemplo que pasan por el mismo cálculo. No son datos de ningún auto y no se guardan.

**Umbrales de esta versión.** Regla: el valor del viaje contra la mediana de los 20 viajes previos, dividido por el ruido propio del auto (MAD); aviso si supera k en 3 de los últimos 5. k = 2,5 mezcla, 2,0 temperatura, 3,5 presión, 2,7 caudal. Límites absolutos: régimen por debajo de 82 °C en viajes de 30 minutos o más; referencia de mezcla fuera de −7,6 a +11,0 puntos. El origen de cada cifra está en el informe ODBPred.
