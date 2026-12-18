# Servidor de Foxio (Cloudflare Worker)

La app es una página estática en GitHub Pages. Una clave de la API de Claude escrita en la página quedaría a la vista de cualquiera, así que la clave vive acá. El teléfono manda el pedido con un código de acceso; el servidor le agrega la clave, fija el modelo y lo reenvía a Anthropic.

Sin este servidor la app también funciona: cada persona puede cargar su propia clave (queda guardada sólo en su teléfono), y sin IA la pantalla Inicio muestra textos fijos.

## Publicarlo

Hace falta una cuenta gratis de Cloudflare y una clave de Anthropic (console.anthropic.com).

```
cd server
npx wrangler login
npx wrangler secret put ANTHROPIC_API_KEY     # la clave de Claude
npx wrangler secret put CODIGOS               # códigos de acceso separados por coma, ej. simon-7f3k9,lorena-2m8x1
npx wrangler deploy
```

`wrangler deploy` muestra la dirección (`https://foxio-ia.<cuenta>.workers.dev`). En la app: Ajustes, Inteligencia artificial, "Servidor de Foxio", pegar la dirección y el código.

Conviene poner un límite de gasto mensual en la consola de Anthropic. El tope diario por código es opcional (ver `wrangler.toml`).

## Recibir datos compartidos (loop de mejora, opcional)

1. Crear un repo privado, por ejemplo `f-o-x-i-o/obd-datos`.
2. Crear un token fine-grained con acceso sólo a ese repo y permiso **Contents: Read and write**.
3. `npx wrangler secret put GH_TOKEN`, descomentar `DATOS_REPO` en `wrangler.toml` y volver a publicar.

Cada envío queda como `datos/<identificador anónimo>/<fecha>.json`. Si la persona retira el consentimiento y pide borrar, la app llama a `DELETE /datos/<identificador>` y el servidor borra esos archivos.

## Qué controla

- Sólo acepta pedidos desde la app (`ORIGENES`) y con un código de `CODIGOS`.
- El modelo lo fija el servidor (`MODELO`); el teléfono no puede elegir otro ni pedir herramientas.
- No guarda los pedidos de IA.
- Antes de guardar un paquete de datos vuelve a tachar cualquier cosa con forma de VIN.

No se probó contra Cloudflare ni contra la API real desde este repo: la primera publicación es también la primera prueba.
