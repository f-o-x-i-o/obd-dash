# Auditoría de UI y UX (18/12/2026)

Objetivo, en palabras de Simon: que todo lo que está fuera de "Bajo el capó" sea tan fácil que lo pueda usar su abuela, con Inicio extremadamente limpio y "Registrar algo" con dos opciones obvias: hablar o sacar una foto.

## Qué no está validado

- **Nada se probó en un teléfono real.** Todo es Chrome de escritorio emulando 360x780. No se vio la barra de direcciones, el teclado en pantalla ni la app instalada.
- **No hubo pruebas con personas mayores.** El recorrido "como la abuela" es un juicio apoyado en las fuentes de abajo.
- No se probó el dictado real, la cámara, el lector de pantalla (TalkBack) ni la app al sol.
- El formato de fecha de las capturas (mm/dd/yyyy) es del Chrome de Linux; no se sabe qué muestra un Android en español.
- "Letra más grande" usa `zoom` de CSS: anda en Chrome de escritorio, falta verlo en Android.
- El flujo con IA real no se probó: las pruebas simulan las respuestas.

## Método

1. Capturas de todas las pantallas con un auto con un año de historia (`capturas.js`).
2. Auditoría independiente de un agente (Claude Fable) sobre capturas y código, con mediciones en Chrome (tamaños, contraste).
3. Marcos: las 10 heurísticas de Nielsen, WCAG 2.2 AA, Material Design 3, Laws of UX, Refactoring UI.
4. Investigación sobre personas mayores y poco técnicas:
   - Nielsen Norman Group, "Usability for Senior Citizens: Improved, But Still Lacking" (2013): los mayores de 65 completan 55 % de las tareas contra 75 %, son 43 % más lentos, 45 % no prueba caminos alternativos, abandonan casi el doble y se culpan a sí mismos 90 % de las veces. Pide letra grande y agrandable, botones grandes y separados, evitar desplegables, aceptar formatos de entrada variados y errores claros. https://www.nngroup.com/articles/usability-seniors-improvements/
   - W3C WAI, "Developing Websites for Older People": texto agrandable, contraste 4,5:1, no depender del color, lenguaje simple, rótulos consistentes, instrucciones con ejemplo, errores con sugerencia. https://www.w3.org/WAI/older-users/developing/
   - Gomez-Hernandez et al., "Design Guidelines of Mobile Apps for Older Adults", JMIR mHealth 2023 (40 estudios): simplificar; agrandar y separar controles; reducir caminos alternativos; esconder lo secundario; íconos con texto; minimizar el teclado (voz); feedback claro después de cada toque. No hay consenso numérico de tamaño de letra. https://pmc.ncbi.nlm.nih.gov/articles/PMC10557006/
5. Skills de diseño leídas completas como material de consulta, sin instalarlas ni ejecutar nada: `frontend-design` (Anthropic), Web Interface Guidelines (Vercel) e Impeccable (Paul Bakaus: rúbrica de crítica, piso de calidad, auditoría).

## Resultado antes de los cambios

Puntaje Nielsen de la parte no técnica: **16 de 40**.

| Heurística | Puntaje (0 a 4) | Evidencia |
|---|---|---|
| Visibilidad del estado | 1 | Guardar desde Inicio no avisaba nada |
| Lenguaje del usuario | 1 | "adaptador", "Interpretar", "IA", "VIN", "odómetro", "testigo" |
| Control y libertad | 2 | Sin deshacer |
| Consistencia | 1 | Seis nombres para la misma acción |
| Prevención de errores | 2 | "58 mil" se guardaba como $ 58 |
| Reconocer, no recordar | 2 | Desplegable de 18 opciones |
| Flexibilidad | 2 | Voz y foto dependían de una clave |
| Minimalismo | 2 | Inicio bien; Registro con 25 controles |
| Errores | 1 | Gris de 14 px, lejos del campo |
| Ayuda | 2 | Sin guía de primera vez |

Hallazgos que bloqueaban (P0):

1. "Registrar algo" terminaba en "hace falta la IA (Ajustes)".
2. Guardar desde Inicio no daba ninguna señal.
3. Formulario de 7 a 9 campos, desplegable de 18 opciones y "Guardar" fuera de pantalla.
4. "Conectar adaptador" era lo más llamativo de Inicio; en Registro la cabecera técnica ocupaba 312 px.
5. La primera vez hablaba de VIN y pedía conectar un adaptador.

Mediciones: texto con buen contraste (5,4:1 o más), pero bordes de campos y botones entre 1,1:1 y 1,5:1; botones de 36 a 44 px; letra de 13 a 14 px en rótulos y notas.

## Qué cambió

| Antes | Después |
|---|---|
| ![](antes/06-inicio-con-historia.png) | ![](despues/06-inicio-con-historia.png) |
| ![](antes/08-registrar-algo.png) | ![](despues/08b-registrar-algo-con-ia.png) |
| ![](antes/09-cargar-a-mano.png) | ![](despues/09-cargar-a-mano.png) |
| ![](antes/05b-registro-primera-pantalla.png) | ![](despues/05b-registro-primera-pantalla.png) |
| ![](antes/01-inicio-sin-auto.png) | ![](despues/01-inicio-sin-auto.png) |

- **Inicio** dice lo más importante y qué hacer ahora ("VTV: venció hace 15 días. Cuando lo hagas, registralo hablando o con una foto."). Con IA, la frase sale del texto de la IA. En modo demostración se muestra un texto de ejemplo con el aspecto del de la IA.
- **Registrar algo**: dos botones grandes, Hablar y Sacar una foto. "Prefiero anotarlo yo" abre seis botones por tipo. Sin internet o sin IA aparecen esos botones directamente, sin callejones.
- **Formulario corto**: cuándo, cuánto pagaste y kilómetros (opcional). Lo demás en "Más datos". "Guardar" siempre a la vista. "58 mil" se entiende como $ 58.000 y se muestra antes de guardar.
- **Aviso al guardar y al borrar**, con "Deshacer" por 8 segundos.
- **Cabecera**: fuera de Bajo el capó queda sólo la marca. Conectar, simulador y Ajustes viven en Bajo el capó (Ajustes también al final de "Ver más").
- **Pestañas abajo**, con ícono y texto, al alcance del pulgar.
- **Tamaños y contraste**: botones de 48 px o más, letra de 16 px o más, bordes de campos y botones a 4,2:1 o más, texto secundario a 7,4:1 o más.
- **Letra más grande**: un botón en Inicio agranda todo 18 %.
- **Lenguaje**: un solo verbo ("Registrar algo"); "Lo que vence" con la palabra Vencido, Falta poco o Al día además del color; "Ya lo hice"; "Corregir"; "luz de motor del tablero" en vez de "testigo".
- **Primera vez**: "¿Cómo le decís a tu auto?" y "Listo". Ya no se habla de VIN ni de adaptador.

## Pendiente (no entró en este cambio)

- "Cada cuánto me avisa" sigue siendo una grilla de km y días; conviene pasarla a frases.
- La fecha usa el selector nativo; se podrían ofrecer "Hoy / Ayer / Otro día".
- "Cambiar nombre" del auto usa la ventana nativa del navegador.
- Ajustes sigue siendo técnico; cuando la IA use el servidor de Foxio, la sección de IA puede plegarse bajo "Avanzado".
- El lavado vencido sigue poniendo el círculo en amarillo. Con aviso cada 30 días puede cansar: decisión de Simon.
- No hay tema claro para usar al sol.


## Propuesta: el auto como personaje (18/12)

Pedido de Simon: sacar la IA y el micrófono de la interfaz, que la app sea tradicional y al grano, y darle un aire más juguetón, con el auto como mascota. Esta primera versión toca sólo Inicio; el resto de la app no cambió todavía.

Qué se hizo en Inicio:

- El aviso ("Hay avisos para mirar" y la frase) pasó a ser un globo de texto que dice el auto: saluda según la hora y cuenta lo más importante. El globo se agranda con "Ver más".
- El auto es un personaje dibujado para la app (faros como ojos, parrilla como boca). Tiene cuatro caras, una por estado, y el color de fondo sigue siendo el del semáforo. Respira y pestañea; si el teléfono pide menos movimiento, queda quieto.
- En modo demostración, dentro del globo aparece el comentario del agente (ícono de robot) con un ejemplo inventado y marcado como tal. El agente real está en el issue 16.

Criterios tomados de las fuentes:

- [H] El juego va arriba de una base que ya funciona: "un producto sólo puede ser encantador si es usable" (NN/g, *A Theory of User Delight*, sobre la jerarquía de Aarron Walter). Por eso el personaje no agrega pasos ni tapa el botón principal.
- [H] En una app con mascota virtual lo que más molesta es el exceso de cosas en la pantalla principal y que una acción no tenga respuesta visible (crítica de diseño de Finch, Pratt Institute, 2025). Por eso Inicio sigue teniendo un solo botón y el personaje reacciona al tocarlo.
- [E] Un personaje que interrumpe o insiste cansa (el caso Clippy, citado en raw.studio). El auto no manda mensajes ni pide atención: habla sólo cuando abrís la app.
- [E] No usar culpa: los textos dicen el hecho y qué hacer, sin retar. La cara triste aparece sólo con una falla del motor.
- [?] No hay evidencia propia de que un personaje ayude a personas mayores con esta app. Falta probarlo con usuarios reales.

Fuentes: https://www.nngroup.com/articles/theory-user-delight/ · https://ixd.prattsi.org/2025/09/design-critique-finch-ios-app-2/ · https://raw.studio/blog/how-mascots-improve-user-experience/ (sus cifras citan informes que no pude verificar; no se usaron).

Capturas en `docs/auditoria-ux/sin-ia/`.
