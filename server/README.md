# Servidor de Foxio (Cloudflare Worker)

La app es una página estática en GitHub Pages. Una clave de la API de Claude escrita en la página quedaría a la vista de cualquiera, así que la clave vive acá. El teléfono manda el pedido; el servidor le agrega la clave, fija el modelo y lo reenvía a Anthropic.

Con el servidor publicado y su dirección cargada en `src/ia.js` (`SERVIDOR`), la IA funciona sola: el usuario no carga ninguna clave ni código.

## Publicarlo (una sola vez)

Hace falta una cuenta gratis de Cloudflare y una clave de Anthropic (console.anthropic.com).

```
cd server
npx wrangler login
npx wrangler kv namespace create TOPES        # devuelve un id: pegarlo en wrangler.toml
npx wrangler secret put ANTHROPIC_API_KEY     # la clave de Claude
npx wrangler deploy
```

`wrangler deploy` muestra la dirección (`https://foxio-ia.<cuenta>.workers.dev`). Esa dirección va en `SERVIDOR`, en `src/ia.js`; después `python3 src/build.py` y publicar.

## Para que no te gasten la clave

El servidor queda abierto a quien use la app, así que el gasto se limita por cuatro lados:

1. **Límite de gasto mensual en la consola de Anthropic.** Es el único techo duro: ponelo antes de publicar.
2. **Tope global por día** (`TOPE_GLOBAL`, 500 pedidos): pase lo que pase, no se atienden más pedidos ese día.
3. **Tope por teléfono por día** (`TOPE_DIARIO`, 40 pedidos), contado por dirección IP.
4. **Sólo desde la app** (`ORIGENES`), con el modelo fijado por el servidor, sin herramientas y con tamaño máximo de pedido.

El control de origen frena a otras páginas web, pero no a alguien que escriba un programa para llamar al servidor: para eso están los topes. Un resumen de Inicio cuesta unos pocos centavos de dólar; una foto, algo más.

Si preferís cerrarlo, cargá `npx wrangler secret put CODIGOS` con códigos separados por coma: ahí cada persona tiene que poner su código en Ajustes y deja de ser transparente.

## Recibir datos compartidos (loop de mejora, opcional)

1. Crear un repo privado, por ejemplo `f-o-x-i-o/obd-datos`.
2. Crear un token fine-grained con acceso sólo a ese repo y permiso **Contents: Read and write**.
3. `npx wrangler secret put GH_TOKEN`, descomentar `DATOS_REPO` en `wrangler.toml` y volver a publicar.

Cada envío queda como `datos/<identificador anónimo>/<fecha>.json`. Si la persona retira el consentimiento y pide borrar, la app llama a `DELETE /datos/<identificador>` y el servidor borra esos archivos.

## Qué no hace

- No guarda los pedidos de IA.
- Antes de guardar un paquete de datos vuelve a tachar cualquier cosa con forma de VIN.

No se probó contra Cloudflare ni contra la API real desde este repo: la primera publicación es también la primera prueba.
