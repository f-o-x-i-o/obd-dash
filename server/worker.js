// Servidor de Foxio Car Diagnostics (Cloudflare Worker).
// Para qué existe: la app es una página estática; una clave de API dentro de la página la vería cualquiera.
// Acá vive la clave de Anthropic y, si se configura, el destino de los datos que los usuarios aceptan compartir.
//
// Secretos (wrangler secret put ...):
//   ANTHROPIC_API_KEY  clave de la API de Claude
//   CODIGOS            opcional: códigos de acceso separados por coma. Sin esto el servidor queda en modo abierto:
//                      cualquiera que use la app puede pedir, sin cargar nada, y los topes (KV TOPES) son obligatorios.
//   GH_TOKEN           opcional: token de GitHub con permiso Contents: Read and write sobre DATOS_REPO
// Variables (wrangler.toml): ORIGENES, MODELO, TOPE_DIARIO (por dispositivo o código), TOPE_GLOBAL (todos juntos), DATOS_REPO.
// KV TOPES: obligatorio en modo abierto, opcional con códigos.
const API = 'https://api.anthropic.com/v1/messages';
const VIN = /\b[A-HJ-NPR-Z0-9]{17}\b/g;

const json = (obj, status, cors) => new Response(JSON.stringify(obj), { status: status || 200, headers: Object.assign({ 'Content-Type': 'application/json' }, cors) });
function corsFor(req, env) {
  const o = req.headers.get('Origin') || '';
  const ok = (env.ORIGENES || 'https://f-o-x-i-o.github.io').split(',').map((s) => s.trim()).includes(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
  return ok ? { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Headers': 'authorization, content-type', 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS', 'Access-Control-Max-Age': '86400', Vary: 'Origin' } : null;
}
function codigo(req, env) {
  const c = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  return c && (env.CODIGOS || '').split(',').map((s) => s.trim()).filter(Boolean).includes(c) ? c : null;
}
const abierto = (env) => !(env.CODIGOS || '').trim();
// Quién pide: el código, o en modo abierto la IP (aproxima "un teléfono")
const quien = (req, env) => (abierto(env) ? 'ip:' + (req.headers.get('CF-Connecting-IP') || '?') : codigo(req, env));
// Dos topes por día: uno por dispositivo o código y uno global, que es el que protege la cuenta si alguien abusa.
async function tope(env, id) {
  if (!env.TOPES) return true; // sólo pasa con códigos: en modo abierto el servidor exige el KV
  const dia = new Date().toISOString().slice(0, 10), kg = 'n:global:' + dia, kd = 'n:' + id + ':' + dia;
  const [g, d] = (await Promise.all([env.TOPES.get(kg), env.TOPES.get(kd)])).map((x) => +x || 0);
  if (g >= (+env.TOPE_GLOBAL || 500) || d >= (+env.TOPE_DIARIO || (abierto(env) ? 40 : 200))) return false;
  await Promise.all([env.TOPES.put(kg, String(g + 1), { expirationTtl: 172800 }), env.TOPES.put(kd, String(d + 1), { expirationTtl: 172800 })]);
  return true;
}

// La app manda el pedido armado; acá se fija el modelo y se recorta todo lo que no haga falta.
async function ia(req, env, cors) {
  if (!env.ANTHROPIC_API_KEY) return json({ error: 'Falta ANTHROPIC_API_KEY en el servidor' }, 500, cors);
  const raw = await req.text();
  if (raw.length > 8e6) return json({ error: 'Pedido demasiado grande' }, 413, cors);
  let b; try { b = JSON.parse(raw); } catch (e) { return json({ error: 'JSON inválido' }, 400, cors); }
  if (!Array.isArray(b.messages) || b.messages.length > 4 || typeof b.system !== 'string') return json({ error: 'Pedido inválido' }, 400, cors);
  const body = {
    model: env.MODELO || 'claude-opus-5-5',
    max_tokens: Math.min(+b.max_tokens || 16000, 16000),
    fallbacks: 'default',
    system: b.system, messages: b.messages
  };
  if (b.output_config && typeof b.output_config === 'object') body.output_config = { effort: ['low', 'medium', 'high'].includes(b.output_config.effort) ? b.output_config.effort : 'medium', format: b.output_config.format };
  const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2026-10-21', 'anthropic-beta': 'server-side-fallback-2026-07-01' }, body: JSON.stringify(body) });
  return new Response(r.body, { status: r.status, headers: Object.assign({ 'Content-Type': 'application/json' }, cors) });
}

// Datos compartidos con consentimiento: un archivo por envío en un repo privado, bajo un identificador anónimo del auto.
const gh = (env, path, opt) => fetch('https://api.github.com/repos/' + env.DATOS_REPO + path, Object.assign({}, opt, { headers: { Authorization: 'Bearer ' + env.GH_TOKEN, Accept: 'application/vnd.github+json', 'User-Agent': 'foxio-worker', 'Content-Type': 'application/json' } }));
const b64 = (s) => { const u = new TextEncoder().encode(s); let o = ''; for (let i = 0; i < u.length; i += 0x8000) o += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(o); };
async function datos(req, env, cors, anon) {
  if (!env.GH_TOKEN || !env.DATOS_REPO) return json({ error: 'El servidor no está configurado para recibir datos' }, 501, cors);
  if (req.method === 'DELETE') {
    if (!/^[a-z0-9]{16,40}$/.test(anon || '')) return json({ error: 'Identificador inválido' }, 400, cors);
    const l = await gh(env, '/contents/datos/' + anon);
    if (l.status === 404) return json({ ok: true, borrados: 0 }, 200, cors);
    if (!l.ok) return json({ error: 'GitHub respondió ' + l.status }, 502, cors);
    let n = 0;
    for (const f of await l.json()) { const d = await gh(env, '/contents/' + f.path, { method: 'DELETE', body: JSON.stringify({ message: 'Baja pedida por el usuario', sha: f.sha }) }); if (d.ok) n++; }
    return json({ ok: true, borrados: n }, 200, cors);
  }
  const raw = await req.text();
  if (raw.length > 1e6) return json({ error: 'Paquete demasiado grande' }, 413, cors);
  let p; try { p = JSON.parse(raw); } catch (e) { return json({ error: 'JSON inválido' }, 400, cors); }
  if (!/^[a-z0-9]{16,40}$/.test(p.anon || '') || p.consentimiento !== true) return json({ error: 'Falta el identificador anónimo o el consentimiento' }, 400, cors);
  const limpio = JSON.stringify(p).replace(VIN, '[vin]'); // segunda barrera: la app ya los saca
  const r = await gh(env, '/contents/datos/' + p.anon + '/' + new Date().toISOString().replace(/[:.]/g, '-') + '.json', { method: 'PUT', body: JSON.stringify({ message: 'Datos compartidos por ' + p.anon.slice(0, 6), content: b64(limpio) }) });
  return r.ok ? json({ ok: true }, 200, cors) : json({ error: 'GitHub respondió ' + r.status }, 502, cors);
}

export default {
  async fetch(req, env) {
    const cors = corsFor(req, env), u = new URL(req.url);
    if (!cors) return json({ error: 'Origen no permitido' }, 403, {});
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method === 'GET' && u.pathname === '/') return json({ ok: true, ia: !!env.ANTHROPIC_API_KEY, abierto: abierto(env), datos: !!(env.GH_TOKEN && env.DATOS_REPO) }, 200, cors);
    if (abierto(env) && !env.TOPES) return json({ error: 'Servidor en modo abierto sin topes: falta el KV TOPES' }, 500, cors);
    const cod = quien(req, env);
    if (!cod) return json({ error: 'Código de acceso inválido' }, 401, cors);
    try {
      if (req.method === 'POST' && u.pathname === '/ia') { if (!(await tope(env, cod))) return json({ error: 'Tope diario alcanzado' }, 429, cors); return await ia(req, env, cors); }
      if (req.method === 'POST' && u.pathname === '/datos') { if (!(await tope(env, cod))) return json({ error: 'Tope diario alcanzado' }, 429, cors); return await datos(req, env, cors); }
      if (req.method === 'DELETE' && u.pathname.startsWith('/datos/')) return await datos(req, env, cors, u.pathname.slice(7));
    } catch (e) { return json({ error: 'Error del servidor: ' + e.message }, 500, cors); }
    return json({ error: 'No existe' }, 404, cors);
  }
};
