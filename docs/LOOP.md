# Loop de mejora

La app mejora por rondas, y en el medio de cada ronda hay una persona (Simon). Nada cambia solo: ni los umbrales de Salud del auto, ni las instrucciones de la IA, ni la interfaz.

## Qué entra

1. **Datos de autos**, sólo de quienes aceptaron compartir (Ajustes, "Ayudar a mejorar la app"; apagado por defecto y revocable). El paquete lleva resúmenes por viaje, avisos, códigos, el registro de mantenimiento sin textos libres y las opiniones. No lleva VIN, ubicación, acelerómetro crudo, fotos ni nombres. El auto viaja con un identificador al azar.
2. **Opiniones**: "me sirvió / no me sirvió" en el resumen de Inicio, "¿el aviso tenía razón?" en Salud del auto, y los textos de IA que la revisión automática descartó.
3. **Casos con fecha**: cada service o reparación del registro guarda los viajes previos. Es lo único que permite medir con cuánta anticipación avisa la app; hoy no está medido.

## Cómo es una ronda

1. Se juntan los paquetes (repo privado de datos, o archivos que alguien mande).
2. Se analiza fuera de línea y se arma una propuesta concreta: un umbral, una regla, una instrucción de la IA, un cambio de pantalla.
3. La propuesta va como pull request, con la evidencia: qué datos se usaron, qué cambia, cuántos avisos falsos y cuántos aciertos antes y después, medidos con datos que no se usaron para ajustar. Si la evidencia no alcanza, se dice.
4. Simon revisa y decide. Recién con su aprobación se publica.
5. Las instrucciones de la IA tienen versión (`PROMPT_V` en `src/ia.js`); cada opinión guarda con qué versión se generó el texto.

## Pendiente antes de sumar usuarios

- Revisar el encuadre legal en Argentina (Ley 25.326: consentimiento informado, finalidad, registro de la base).
- Medir el sesgo: si comparten pocos autos, el modelo aprende de esos.
- Definir qué recibe a cambio quien comparte.
