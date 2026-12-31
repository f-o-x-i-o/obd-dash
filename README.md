# Foxio Móvil

Tablero OBD2 en vivo que corre en el navegador (Chrome para Android o de computadora) y habla por Web Bluetooth con adaptadores ELM327 BLE.

- Descubre qué datos informa cada auto (bitmaps del modo 01) y muestra sólo esos, entre los ~190 que define la norma.
- Consulta agrupando hasta 6 PIDs por pedido en autos CAN.
- Lee códigos de falla guardados, pendientes y permanentes, y la foto de la falla (modo 02). No borra códigos.
- Graba cada conexión en el teléfono (IndexedDB), con GPS y acelerómetro opcionales, y exporta a CSV.
- Al abrirla se conecta sola con el adaptador ya elegido, si Chrome lo recuerda (`navigator.bluetooth.getDevices`). Requiere activar una vez `chrome://flags/#enable-web-bluetooth-new-permissions-backend` y elegir el adaptador una vez más; los pasos están en Ajustes. Con la app cerrada u oculta no conecta: Chrome no lo permite.
- Puente con Claude: un buzón en un issue del repo privado `obd-bridge`. Operaciones nuevas: `registro` e `inicio`.
- Vista de osciloscopio a pantalla completa para cada dato, con base de tiempo, amplitud, posición, pausa y cursor.
- Alertas arriba de todo: testigo de motor, códigos guardados y pendientes con su texto, y alarmas por umbral configurables.
- Datos propios de cada marca (pedidos de lectura con fórmula) y perfiles por marca. Incluye un perfil de Chery con ECU Marelli IAW 9GC cuyas escalas son inferidas, sin documentación del fabricante.
- Instalable desde Chrome (PWA) en Android y en computadora; funciona sin señal una vez abierta.
- Varios autos: cada auto guarda lo suyo (salud, datos propios, datos que informa). Se reconoce por el VIN, que la app pide por el modo 09 y, si no contesta, por 22F190 (así lo informa el Chery Tiggo). Si el auto no informa el VIN, la app pregunta qué auto es y lo recuerda para ese adaptador. Arriba se ve el auto activo, con un botón para cambiarlo y ver los datos de otro.
- Salud del auto: aprende cómo se comporta cada auto y avisa cuando algo cambia de forma sostenida (ver abajo).
- Simulador incluido para probar sin auto, también para Salud del auto.

## Las tres pestañas

- **Inicio**, para quien no sabe de autos: un semáforo, una frase con lo más importante y qué hacer ahora, y un botón para registrar algo. En "Ver más" están el resumen en lenguaje llano y las tarjetas (motor, salud, batería, próximo vencimiento, gastos, viajes). El semáforo y el texto fijo salen de reglas; con la IA configurada, Claude escribe el resumen a partir de esos mismos datos. En modo demostración se ve un texto de ejemplo con el aspecto del de la IA.
- **Registro**: mantenimiento, trámites y gastos del auto en un solo lugar (aceite, service, VTV, batería, cubiertas, lavado, seguro, patente, multas, combustible, peajes, accesorios). "Registrar algo" tiene dos opciones, hablar o sacar una foto; lo que entiende la IA siempre se confirma antes de guardar. Sin internet o sin IA quedan botones por tipo y un formulario corto. Cada entrada puede tener km, costo y próximo vencimiento; la app avisa por fecha o por km, muestra los gastos por mes y por rubro y exporta CSV. Al guardar o borrar hay un aviso con "Deshacer".
- **Bajo el capó**: todo lo técnico (tablero OBD, osciloscopio, códigos, Salud del auto, registros, puente).

## Temas: cada persona elige qué seguir

La app no depende de que el usuario cargue todo. En "¿Qué querés seguir?" (Inicio en un auto nuevo, o Registro) se eligen los temas que importan: VTV, seguro, aceite y service, cubiertas, patente, lavado, batería/frenos/arreglos, gastos, choques y robos. Lo que no se elige no aparece ni avisa, y el estado de Inicio se calcula sólo con lo elegido.

- **Una pregunta por tema.** "¿Cuándo vence la VTV?" o "¿Cuándo fue el último cambio de aceite?", con respuestas aproximadas ("en unos 3 meses", "no sé"). Con esa sola respuesta el tema ya avisa. La respuesta se guarda como plazo (`plazos:<auto>`), no como una entrada inventada del registro.
- **El aviso se contesta.** Cuando algo vence, Inicio pregunta "¿Ya lo hiciste?": "Ya lo hice" anota la entrada con fecha de hoy y reprograma el aviso; "Todavía no" deja de insistir 7 días (3 para el lavado). Lo mismo en Registro.
- **Sin castigo por los huecos.** No hay rachas ni porcentajes. Lo que no tiene fecha dice "Sin fecha todavía" y no cuenta como atraso. Los gastos aclaran que sólo cuentan lo anotado, y la sección no aparece si no se siguen ni se anotaron.
- **A mano.** Con seguro o choques y robos elegidos, el teléfono del seguro o la grúa y el número de póliza quedan en Registro.
- Quien ya usaba la app y nunca eligió sigue lo que ya tenía anotado. Anotar algo de un tema que no se seguía es empezar a seguirlo.

**Lo que no está validado:** que elegir temas mejore el uso sostenido no se probó con usuarios; se apoya en estudios de registro personal en salud y finanzas (Epstein 2015, Cordeiro 2015, Choe 2017), y trasladarlo a autos es una estimación. Los plazos de "Todavía no" y las opciones de cada pregunta son valores de arranque. Capturas en `docs/temas/`.

## Modo demostración

En Ajustes. Muestra la app como la ve alguien que ya la usa hace un año: un auto de ejemplo conectado (simulador) con viajes, mantenimiento y gastos inventados. No toca los autos reales, no se comparte y al apagarlo lo inventado se borra.

Fuera de Bajo el capó la app apunta a alguien que no sabe de autos ni de tecnología: la auditoría de UX, sus fuentes y lo que falta validar están en `docs/auditoria-ux/AUDITORIA.md`.

## Inteligencia artificial

**Estado actual (18/12): la IA, el dictado y la lectura de fotos están fuera de la interfaz.** La app funciona como una aplicación tradicional, con textos por reglas y carga a mano. Lo único de IA a la vista es el cuadro "Agente" de Inicio, que hoy sólo muestra un comentario de ejemplo en modo demostración; el agente real está planteado en el issue #16. El código de esta sección queda en el repo y se prueba con `localStorage.conIA = 1`.

La clave de la API nunca va en la página. Dos modos, en Ajustes: un servidor propio que guarda la clave (`server/`, Cloudflare Worker) o una clave propia guardada sólo en el teléfono. Sin IA la app funciona con textos fijos y carga a mano. A la IA no se le manda el VIN ni la ubicación; "Ver qué se manda" muestra el contenido exacto.

Antes de mostrar un texto de la IA, la app lo revisa y lo descarta si da plazos de falla, dice que el auto está sano o afirma una causa. Si el estado del auto cambia, el texto guardado deja de mostrarse y vuelve el fijo.

**Lo que no está validado:** la lectura de tickets y tableros por foto, el dictado (depende de Chrome y del teléfono), los umbrales de golpe y frenada, y los cruces entre códigos, acelerómetro y velocidad, que se muestran siempre como hipótesis. Los intervalos de mantenimiento por defecto son valores típicos, no los del manual de cada auto. Las llamadas a la IA se probaron con respuestas simuladas, no contra la API real.

## Loop de mejora

Compartir datos del auto es opcional y está apagado por defecto. Cómo se usan y quién aprueba cada cambio: `docs/LOOP.md`.

Todo está en `index.html`, que arma `python3 src/build.py`. Fuentes en `src/` (`core.js`: tabla de PIDs, parser y simulador; `health.js`: cálculo de Salud del auto; `app.js`: transporte, driver, interfaz, registro y puente). `reg.js`: registro, vencimientos y gastos; `ia.js`: pedidos a Claude, revisión de respuestas, semáforo y textos fijos; `home.js`: Inicio, Registro y Ajustes. Pruebas: `node src/test.js`, `node src/test_health.js`, `node src/test_reg.js`, `node src/test_ia.js` y, con Chrome, `node src/test_ui.js`.

## Salud del auto

La app aprende cómo se comporta tu auto y te avisa cuando algo cambia de forma sostenida.

**Qué genera.** Avisos de cambio: "este número se apartó de lo normal para tu auto". No predice fallas con fecha. Cada número tiene un estado:

- *Aprendiendo:* todavía arma la referencia de tu auto.
- *Normal:* dentro de lo habitual para tu auto.
- *Cambió:* se apartó de lo habitual en 3 de los últimos 5 viajes. Conviene hacerlo revisar.
- *Fuera de rango:* lejos de lo que se ve en autos sanos, aunque siempre haya estado así.

Cuando un número cambia o queda fuera de rango, aparece arriba de todo junto a las otras alertas.

**Qué mira.** Cuatro números por viaje: la corrección de mezcla, la temperatura a la que trabaja el motor, la presión de admisión y, si tu auto lo informa, el caudal de aire. Un viaje cuenta si dura 10 minutos o más. Si el teléfono cierra la app antes de que se corte la conexión, el viaje se analiza la próxima vez que la abras.

**Cómo aprende.** Los primeros 5 viajes ajustan cómo respira tu motor. Después necesita entre 10 y 40 viajes hasta que su referencia deja de moverse. Mientras aprende no avisa nada.

**Qué no es.** No es un diagnóstico y no predice cuándo va a fallar una pieza. Un aviso dice que algo cambió, no qué se rompió. Si no hay avisos, no quiere decir que el auto esté sano.

**Con cuánta anticipación.** No está medida. Ningún dato público permite medirla en autos de calle; se va a medir con el uso.

**Qué tan confiable es.** En pruebas con autos sin fallas dio menos de un aviso falso por auto y por año. En un motor de banco con fallas provocadas detectó pérdidas de aire grandes en la admisión y sensores de aire con errores de 10 % o más. No se probó todavía con fallas reales en autos de calle.

**Qué no cubre.** Catalizador, sondas de oxígeno, encendido, caja, frenos y todo lo que no pase por esos cuatro números. El testigo de motor y los códigos de falla se siguen mostrando aparte. En autos con GNC declarado no se aplica el límite absoluto de mezcla.

**Ayudá a mejorarlo.** Cuando hagas un service o una reparación, cargalo en la pantalla Salud del auto. La app guarda el caso con los viajes previos y vuelve a aprender desde cero. Los casos se pueden exportar en JSON, o Claude los puede leer por el puente con la operación `salud`.

**Simulador.** En la pantalla Salud del auto, los botones Auto sano, Fuga de admisión y Termostato abierto generan 45 viajes de ejemplo que pasan por el mismo cálculo. No son datos de ningún auto y no se guardan.

**Umbrales de esta versión.** Regla: el valor del viaje contra la mediana de los 20 viajes previos, dividido por el ruido propio del auto (MAD); aviso si supera k en 3 de los últimos 5. k = 2,5 mezcla, 2,0 temperatura, 3,5 presión, 2,7 caudal. Límites absolutos: régimen por debajo de 82 °C en viajes de 30 minutos o más; referencia de mezcla fuera de −7,6 a +11,0 puntos. El origen de cada cifra está en el informe ODBPred.

## App nativa de Android (de prueba)

En `android/`. Muestra la misma `index.html` y agrega lo que Chrome no permite: Android la despierta cuando el adaptador aparece cerca (CompanionDeviceManager), y un servicio con aviso permanente se conecta, espera a que el motor cargue la batería y graba el viaje en crudo, sin abrir la app. Al abrirla, `src/nat.js` convierte lo grabado con el mismo código de siempre. Requiere Android 12 o más nuevo.

- Compilar: `cd android && gradle assembleRelease` (JDK 17 o más, Android SDK 36, Gradle 8.13 o más). Para actualizar una instalación hay que firmar siempre con la misma clave (`FOXIO_KEYSTORE`, `FOXIO_KEYPASS`); la clave no va al repo.
- Probar: `node src/test_nativa.js` corre el grabador Java contra el auto simulado. En un emulador de Android 13 se comprobó que, con la app cerrada, la aparición del adaptador arranca el servicio.
- **Sin validar:** conexión con un ELM327 real desde la app nativa, la pantalla dentro de Android (el emulador disponible no podía mostrar ninguna página), consumo de batería y comportamiento con el ahorro de energía de cada marca.
- En segundo plano no graba posición, acelerómetro, datos propios (modo 22) ni códigos de falla.
- "Copia de mis datos", en Ajustes, pasa lo guardado en Chrome a la app.
