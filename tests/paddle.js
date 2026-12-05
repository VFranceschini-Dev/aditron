// Pruebas del cobro en dólares con Paddle (Paddle y Resend simulados). Uso: node tests/paddle.js
const crypto = require("crypto"), assert = require("assert");
Object.assign(process.env, { SIGNING_SECRET: "s", RESEND_API_KEY: "re_x", PADDLE_API_KEY: "pdl_key", PADDLE_WEBHOOK_SECRET: "whsec", PADDLE_CLIENT_TOKEN: "test_tok", PADDLE_ENV: "sandbox", PADDLE_PRICE_XL: "pri_xl", ARCHIVO_URL_XL: "https://ejemplo.test/xl.zip" });
const enviados = [];
global.fetch = async (url, o) => {
  const ok = j => ({ ok: true, status: 200, text: async () => JSON.stringify(j) });
  if (url === "https://sandbox-api.paddle.com/customers/ctm_1") { assert.equal(o.headers.Authorization, "Bearer pdl_key"); return ok({ data: { email: "Ana@Ejemplo.com", name: "Ana" } }); }
  if (url.includes("api.resend.com")) { enviados.push(JSON.parse(o.body)); return ok({ id: "e1" }); }
  throw new Error("URL inesperada " + url);
};
const mk = (extra) => { const req = Object.assign({ method: "GET", query: {}, headers: {} }, extra); const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(t) { this.body = t; } }; return { req, res }; };
const run = async (h, extra) => { const x = mk(extra); await require(h)(x.req, x.res); return x.res; };
const firmar = (cuerpo, ts, sec) => "ts=" + ts + ";h1=" + crypto.createHmac("sha256", sec || "whsec").update(ts + ":" + cuerpo).digest("hex");
const ev = (o) => JSON.stringify(Object.assign({ event_type: "transaction.completed", event_id: "evt_1", data: { id: "txn_1", customer_id: "ctm_1", custom_data: { curso: "xl", lang: "pt", nombre: "Ana" }, items: [{ price: { id: "pri_xl" } }], details: { totals: { total: "2900", currency_code: "USD" } } } }, o));
(async () => {
  // Datos públicos del checkout
  let r = await run("../api/paddle", { query: { curso: "xl" } }); assert.equal(r.statusCode, 200); assert.deepEqual(JSON.parse(r.body), { token: "test_tok", env: "sandbox", priceId: "pri_xl" });
  r = await run("../api/paddle", { query: { curso: "sql" } }); assert.equal(r.statusCode, 404); // sin precio en Paddle: sigue solo Mercado Pago
  process.env.PADDLE_PRICE_SQL = "29"; process.env.ARCHIVO_URL_SQL = "https://ejemplo.test/sql.zip";
  r = await run("../api/paddle", { query: { curso: "sql" } }); assert.equal(r.statusCode, 404); // un monto en vez del código pri_ no habilita el botón
  delete process.env.PADDLE_PRICE_SQL;
  const ts = Math.floor(Date.now() / 1000);
  // Firma inválida, vieja o con otro secreto
  let c = ev(); r = await run("../api/webhook-paddle", { method: "POST", rawBody: c, headers: { "paddle-signature": firmar(c, ts, "otro") } }); assert.equal(r.statusCode, 401);
  r = await run("../api/webhook-paddle", { method: "POST", rawBody: c, headers: { "paddle-signature": firmar(c, ts - 3600) } }); assert.equal(r.statusCode, 401);
  r = await run("../api/webhook-paddle", { method: "POST", rawBody: c + " ", headers: { "paddle-signature": firmar(c, ts) } }); assert.equal(r.statusCode, 401);
  assert.equal(enviados.length, 0);
  // Venta válida: email en portugués con enlace de descarga que funciona
  r = await run("../api/webhook-paddle", { method: "POST", rawBody: c, headers: { "paddle-signature": "ts=" + ts + ";h1=00;" + firmar(c, ts).split(";")[1] } });
  assert.equal(r.statusCode, 200); assert.equal(enviados.length, 1);
  assert.equal(enviados[0].to[0], "ana@ejemplo.com"); assert.match(enviados[0].subject, /pronto para baixar/); assert.match(enviados[0].html, /\/pt\/arrepentimiento\//);
  const t = decodeURIComponent(enviados[0].text.match(/api\/descargar\?t=(\S+)/)[1]);
  r = await run("../api/descargar", { query: { t } }); assert.equal(r.statusCode, 302); assert.equal(r.headers.Location, "https://ejemplo.test/xl.zip");
  // Curso cambiado en custom_data pero precio de otro curso: no se entrega, se avisa a Aditron
  enviados.length = 0; process.env.PADDLE_PRICE_BI = "pri_bi"; process.env.ARCHIVO_URL_BI = "https://ejemplo.test/bi.zip";
  c = ev({ data: { id: "txn_2", customer_id: "ctm_1", custom_data: { curso: "bi", lang: "en" }, items: [{ price: { id: "pri_xl" } }] } });
  r = await run("../api/webhook-paddle", { method: "POST", rawBody: c, headers: { "paddle-signature": firmar(c, ts) } });
  assert.equal(r.statusCode, 200); assert.equal(enviados.length, 1); assert.equal(enviados[0].to[0], "aditron.tech@gmail.com"); assert.match(enviados[0].subject, /revisar/);
  // Otros eventos se ignoran
  enviados.length = 0; c = ev({ event_type: "transaction.created" });
  r = await run("../api/webhook-paddle", { method: "POST", rawBody: c, headers: { "paddle-signature": firmar(c, ts) } }); assert.equal(r.statusCode, 200); assert.equal(enviados.length, 0);
  // Email en inglés
  const m = require("../api/webhook-paddle").armarEmail("en", { corto: "Academia Excel" }, "Bob", [{ corto: "Academia Excel", url: "https://x" }]);
  assert.match(m.asunto, /ready to download/); assert.match(m.html, /\/en\/arrepentimiento\//);
  console.log("OK: pruebas de Paddle pasaron");
})().catch(e => { console.error("FALLÓ", e); process.exit(1); });
