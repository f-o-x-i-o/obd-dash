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
- Simulador incluido para probar sin auto.

Todo está en `index.html`. Fuentes en `src/` (`core.js`: tabla de PIDs, parser y simulador; `app.js`: transporte, driver, interfaz, registro y puente).
