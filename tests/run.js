// Pruebas con Mercado Pago y Resend simulados. Uso: node tests/run.js
process.env.SIGNING_SECRET = "secreto-de-prueba"; process.env.MP_ACCESS_TOKEN = "TEST-x"; process.env.RESEND_API_KEY = "re_x";
process.env.ARCHIVO_URL = "https://ejemplo.test/archivo.zip"; process.env.PRECIO_ARS = "34900"; process.env.PRECIO_SQL_ARS = "29900"; process.env.PRECIO_JS_ARS = "34900"; process.env.ARCHIVO_URL_JS = "https://ejemplo.test/js.zip"; process.env.PRECIO_GIT_ARS = "34900"; process.env.ARCHIVO_URL_GIT = "https://ejemplo.test/git.zip"; process.env.PRECIO_PACK_ARS = "49900"; process.env.PRECIO_DA_ARS = "39900"; process.env.ARCHIVO_URL_DA = "https://ejemplo.test/da.zip"; process.env.PRECIO_QA_ARS = "39900"; process.env.ARCHIVO_URL_QA = "https://ejemplo.test/qa.zip"; process.env.PRECIO_BI_ARS = "39900"; process.env.ARCHIVO_URL_BI = "https://ejemplo.test/bi.zip"; process.env.PRECIO_XL_ARS = "39900"; process.env.ARCHIVO_URL_XL = "https://ejemplo.test/xl.zip"; process.env.ARCHIVO_URL_SQL = "https://ejemplo.test/sql.zip";
const assert = require("assert");
const enviados = []; let estadoPago = "processed", detalle = "accredited", monto = 34900, conEmail = true, refOrden = null, ultimaOrden = null;
global.fetch = async (url, o) => {
  const ok = (j, s) => ({ ok: (s || 200) < 400, status: s || 200, text: async () => JSON.stringify(j) });
  if (url.endsWith("/v1/orders") && o.method === "POST") { const b = JSON.parse(o.body); ultimaOrden = b; if (global.modoSql) return ok({ checkout_url: "https://mp.test/sql" }); assert(b.type === "online" && b.processing_mode === "manual"); assert(b.total_amount === "34900.00" && b.items[0].unit_price === "34900.00"); assert(b.external_reference.length <= 64 && /^ap_[A-Za-z0-9_-]+$/.test(b.external_reference)); assert(Buffer.from(b.external_reference.slice(3), "base64url").toString() === "ana@ejemplo.com"); assert(b.payer.email === "ana@ejemplo.com"); assert(o.headers["X-Idempotency-Key"]); assert(b.config.online.success_url.includes("/gracias/")); return ok({ id: "ORD1", checkout_url: "https://mp.test/pagar/1" }); }
  if (url.includes("/v1/orders/")) return ok({ id: "ORD1", status: estadoPago, status_detail: detalle, total_paid_amount: String(monto), external_reference: refOrden || (conEmail ? "ap_" + Buffer.from("ana@ejemplo.com").toString("base64url") : "ap_123"), payer: {} });
  if (url.includes("api.resend.com")) { enviados.push({ h: o.headers, b: JSON.parse(o.body) }); return ok({ id: "e1" }); }
  throw new Error("URL inesperada " + url);
};
const mk = (extra) => { const r = Object.assign({ method: "GET", query: {}, headers: {}, body: undefined }, extra); const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(t) { this.body = t; } }; return { req: r, res }; };
const run = async (h, extra) => { const x = mk(extra); await require(h)(x.req, x.res); return x.res; };
(async () => {
  let r = await run("../api/producto"); assert.equal(r.statusCode, 200); assert.equal(JSON.parse(r.body).precio, 34900); assert.equal(JSON.parse(r.body).regular, 99900);
  r = await run("../api/crear-pago", { method: "POST", body: { nombre: "Ana", email: "mal", acepto: true } }); assert.equal(r.statusCode, 400);
  r = await run("../api/crear-pago", { method: "POST", body: { nombre: "Ana", email: "ana@ejemplo.com", acepto: false } }); assert.equal(r.statusCode, 400);
  r = await run("../api/crear-pago", { method: "POST", body: { nombre: "Ana", email: "ana@ejemplo.com", acepto: true } }); assert.equal(r.statusCode, 200); assert.equal(JSON.parse(r.body).url, "https://mp.test/pagar/1");
  r = await run("../api/webhook-mp", { method: "POST", query: { type: "order", "data.id": "123" } }); assert.equal(r.statusCode, 200); assert.equal(enviados.length, 1);
  assert.equal(enviados[0].b.to[0], "ana@ejemplo.com"); assert.equal(enviados[0].h["Idempotency-Key"], "pago-123");
  const link = enviados[0].b.text.match(/https:\/\/aditron\.com\.ar\/api\/descargar\?t=\S+/)[0]; const t = decodeURIComponent(link.split("t=")[1]);
  r = await run("../api/descargar", { query: { t } }); assert.equal(r.statusCode, 302); assert.equal(r.headers.Location, process.env.ARCHIVO_URL);
  r = await run("../api/descargar", { query: { t: t.slice(0, -2) + "xx" } }); assert.equal(r.statusCode, 410);
  r = await run("../api/descargar", { query: {} }); assert.equal(r.statusCode, 410);
  const { firmar } = require("../api/_lib"); r = await run("../api/descargar", { query: { t: firmar({ pid: "1", exp: Date.now() - 1000 }) } }); assert.equal(r.statusCode, 410);
  // Curso SQL: precio propio, referencia "as_", archivo propio y email con su nombre
  r = await run("../api/producto", { query: { curso: "sql" } }); assert.equal(JSON.parse(r.body).precio, 29900); assert.match(JSON.parse(r.body).nombre, /SQL/);
  global.modoSql = true; r = await run("../api/crear-pago", { method: "POST", body: { curso: "sql", nombre: "Ana", email: "ana@ejemplo.com", acepto: true } }); global.modoSql = false;
  assert.equal(r.statusCode, 200); assert.equal(ultimaOrden.total_amount, "29900.00"); assert.equal(ultimaOrden.items[0].external_code, "academia-sql"); assert(/^as_[A-Za-z0-9_-]+$/.test(ultimaOrden.external_reference));
  refOrden = "as_" + Buffer.from("ana@ejemplo.com").toString("base64url"); monto = 29900; enviados.length = 0;
  r = await run("../api/webhook-mp", { method: "POST", query: { type: "order", "data.id": "200" } }); assert.equal(r.statusCode, 200); assert.equal(enviados.length, 1);
  assert.match(enviados[0].b.subject, /SQL/); const t2 = decodeURIComponent(enviados[0].b.text.match(/https:\/\/aditron\.com\.ar\/api\/descargar\?t=\S+/)[0].split("t=")[1]);
  r = await run("../api/descargar", { query: { t: t2 } }); assert.equal(r.statusCode, 302); assert.equal(r.headers.Location, "https://ejemplo.test/sql.zip");
  monto = 100; enviados.length = 0; r = await run("../api/webhook-mp", { method: "POST", query: { type: "order", "data.id": "201" } }); assert.equal(enviados.length, 0);
  // Curso JavaScript: referencia "aj_" y archivo propio
  r = await run("../api/producto", { query: { curso: "js" } }); assert.equal(JSON.parse(r.body).precio, 34900); assert.match(JSON.parse(r.body).nombre, /JavaScript/);
  global.modoSql = true; r = await run("../api/crear-pago", { method: "POST", body: { curso: "js", nombre: "Ana", email: "ana@ejemplo.com", acepto: true } }); global.modoSql = false;
  assert.equal(r.statusCode, 200); assert.equal(ultimaOrden.total_amount, "34900.00"); assert.equal(ultimaOrden.items[0].external_code, "academia-javascript"); assert(/^aj_[A-Za-z0-9_-]+$/.test(ultimaOrden.external_reference));
  refOrden = "aj_" + Buffer.from("ana@ejemplo.com").toString("base64url"); monto = 34900; enviados.length = 0;
  r = await run("../api/webhook-mp", { method: "POST", query: { type: "order", "data.id": "300" } }); assert.equal(r.statusCode, 200); assert.equal(enviados.length, 1); assert.match(enviados[0].b.subject, /JavaScript/); assert(!/con videos/.test(enviados[0].b.html));
  const tj = decodeURIComponent(enviados[0].b.text.match(/https:\/\/aditron\.com\.ar\/api\/descargar\?t=\S+/)[0].split("t=")[1]);
  r = await run("../api/descargar", { query: { t: tj } }); assert.equal(r.statusCode, 302); assert.equal(r.headers.Location, "https://ejemplo.test/js.zip");
  // Curso Git: referencia "ag_" y archivo propio
  r = await run("../api/producto", { query: { curso: "git" } }); assert.equal(JSON.parse(r.body).precio, 34900); assert.match(JSON.parse(r.body).nombre, /Git/);
  global.modoSql = true; r = await run("../api/crear-pago", { method: "POST", body: { curso: "git", nombre: "Ana", email: "ana@ejemplo.com", acepto: true } }); global.modoSql = false;
  assert.equal(r.statusCode, 200); assert.equal(ultimaOrden.total_amount, "34900.00"); assert.equal(ultimaOrden.items[0].external_code, "academia-git"); assert(/^ag_[A-Za-z0-9_-]+$/.test(ultimaOrden.external_reference));
  refOrden = "ag_" + Buffer.from("ana@ejemplo.com").toString("base64url"); monto = 34900; enviados.length = 0;
  r = await run("../api/webhook-mp", { method: "POST", query: { type: "order", "data.id": "300" } }); assert.equal(r.statusCode, 200); assert.equal(enviados.length, 1); assert.match(enviados[0].b.subject, /Git/); assert(!/con videos/.test(enviados[0].b.html));
  const tg = decodeURIComponent(enviados[0].b.text.match(/https:\/\/aditron\.com\.ar\/api\/descargar\?t=\S+/)[0].split("t=")[1]);
  r = await run("../api/descargar", { query: { t: tg } }); assert.equal(r.statusCode, 302); assert.equal(r.headers.Location, "https://ejemplo.test/git.zip");
  // Pack Python + SQL: precio propio, referencia "ak_", un enlace por curso
  r = await run("../api/producto", { query: { curso: "pack" } }); assert.equal(JSON.parse(r.body).precio, 49900); assert.match(JSON.parse(r.body).nombre, /Pack/);
  global.modoSql = true; r = await run("../api/crear-pago", { method: "POST", body: { curso: "pack", nombre: "Ana", email: "ana@ejemplo.com", acepto: true } }); global.modoSql = false;
  assert.equal(r.statusCode, 200); assert.equal(ultimaOrden.total_amount, "49900.00"); assert(/^ak_[A-Za-z0-9_-]+$/.test(ultimaOrden.external_reference));
  refOrden = "ak_" + Buffer.from("ana@ejemplo.com").toString("base64url"); monto = 49900; enviados.length = 0;
  r = await run("../api/webhook-mp", { method: "POST", query: { type: "order", "data.id": "300" } }); assert.equal(r.statusCode, 200); assert.equal(enviados.length, 1);
  assert.match(enviados[0].b.subject, /Pack Python \+ SQL/);
  const toks = (enviados[0].b.text.match(/https:\/\/aditron\.com\.ar\/api\/descargar\?t=\S+/g) || []).map(u => decodeURIComponent(u.split("t=")[1])); assert.equal(toks.length, 2);
  const destinos = []; for (const tk of toks) { r = await run("../api/descargar", { query: { t: tk } }); assert.equal(r.statusCode, 302); destinos.push(r.headers.Location); }
  assert.deepEqual(destinos.sort(), ["https://ejemplo.test/archivo.zip", "https://ejemplo.test/sql.zip"]);
  monto = 100; enviados.length = 0; r = await run("../api/webhook-mp", { method: "POST", query: { type: "order", "data.id": "301" } }); assert.equal(enviados.length, 0);
  // Academia Data Analyst: precio propio, referencia "ad_" y archivo propio
  r = await run("../api/producto", { query: { curso: "da" } }); assert.equal(JSON.parse(r.body).precio, 39900); assert.match(JSON.parse(r.body).nombre, /Data Analyst/);
  global.modoSql = true; r = await run("../api/crear-pago", { method: "POST", body: { curso: "da", nombre: "Ana", email: "ana@ejemplo.com", acepto: true } }); global.modoSql = false;
  assert.equal(r.statusCode, 200); assert.equal(ultimaOrden.total_amount, "39900.00"); assert(/^ad_[A-Za-z0-9_-]+$/.test(ultimaOrden.external_reference));
  refOrden = "ad_" + Buffer.from("ana@ejemplo.com").toString("base64url"); monto = 39900; enviados.length = 0;
  r = await run("../api/webhook-mp", { method: "POST", query: { type: "order", "data.id": "400" } }); assert.equal(r.statusCode, 200); assert.equal(enviados.length, 1); assert.match(enviados[0].b.subject, /Data Analyst/);
  const t3 = decodeURIComponent(enviados[0].b.text.match(/https:\/\/aditron\.com\.ar\/api\/descargar\?t=\S+/)[0].split("t=")[1]);
  r = await run("../api/descargar", { query: { t: t3 } }); assert.equal(r.statusCode, 302); assert.equal(r.headers.Location, "https://ejemplo.test/da.zip");
  // Academia Testing QA: precio propio y referencia "aq_"
  r = await run("../api/producto", { query: { curso: "qa" } }); assert.equal(JSON.parse(r.body).precio, 39900); assert.match(JSON.parse(r.body).nombre, /Testing QA/);
  global.modoSql = true; r = await run("../api/crear-pago", { method: "POST", body: { curso: "qa", nombre: "Ana", email: "ana@ejemplo.com", acepto: true } }); global.modoSql = false;
  assert.equal(r.statusCode, 200); assert(/^aq_[A-Za-z0-9_-]+$/.test(ultimaOrden.external_reference));
  // Academia Power BI: precio propio y referencia "ab_"
  r = await run("../api/producto", { query: { curso: "bi" } }); assert.equal(JSON.parse(r.body).precio, 39900); assert.match(JSON.parse(r.body).nombre, /Power BI/);
  global.modoSql = true; r = await run("../api/crear-pago", { method: "POST", body: { curso: "bi", nombre: "Ana", email: "ana@ejemplo.com", acepto: true } }); global.modoSql = false;
  assert.equal(r.statusCode, 200); assert(/^ab_[A-Za-z0-9_-]+$/.test(ultimaOrden.external_reference));
  // Academia Excel: precio propio y referencia "ax_"
  r = await run("../api/producto", { query: { curso: "xl" } }); assert.equal(JSON.parse(r.body).precio, 39900); assert.match(JSON.parse(r.body).nombre, /Excel/);
  global.modoSql = true; r = await run("../api/crear-pago", { method: "POST", body: { curso: "xl", nombre: "Ana", email: "ana@ejemplo.com", acepto: true } }); global.modoSql = false;
  assert.equal(r.statusCode, 200); assert(/^ax_[A-Za-z0-9_-]+$/.test(ultimaOrden.external_reference));
  // Sin archivo configurado no se crea el pago
  const guardado = process.env.ARCHIVO_URL_DA; delete process.env.ARCHIVO_URL_DA;
  global.modoSql = true; r = await run("../api/crear-pago", { method: "POST", body: { curso: "da", nombre: "Ana", email: "ana@ejemplo.com", acepto: true } }); global.modoSql = false;
  assert.notEqual(r.statusCode, 200); process.env.ARCHIVO_URL_DA = guardado;
  refOrden = null; monto = 34900;
  estadoPago = "processing"; detalle = "in_process"; enviados.length = 0; r = await run("../api/webhook-mp", { method: "POST", query: { type: "order", "data.id": "124" } }); assert.equal(enviados.length, 0);
  estadoPago = "processed"; detalle = "accredited"; monto = 100; r = await run("../api/webhook-mp", { method: "POST", query: { type: "order", "data.id": "125" } }); assert.equal(enviados.length, 0);
  r = await run("../api/webhook-mp", { method: "POST", query: { type: "payment", "data.id": "9" } }); assert.equal(r.statusCode, 200);
  conEmail = false; monto = 34900; enviados.length = 0; r = await run("../api/webhook-mp", { method: "POST", query: { type: "order", "data.id": "127" } }); assert.equal(r.statusCode, 200); assert.equal(enviados.length, 1); assert(enviados[0].b.subject.startsWith("Venta sin email")); conEmail = true;
  process.env.MP_WEBHOOK_SECRET = "s"; r = await run("../api/webhook-mp", { method: "POST", query: { type: "order", "data.id": "126" }, headers: {} }); assert.equal(r.statusCode, 401);
  delete process.env.MP_WEBHOOK_SECRET; delete process.env.PRECIO_ARS; r = await run("../api/producto"); assert.equal(r.statusCode, 503);
  // Contador de descargas gratuitas (Supabase simulado)
  { const llamadas = []; const f0 = global.fetch; global.fetch = async (u, o) => { llamadas.push([String(u), o && o.body]); return { ok: true, text: async () => "null" }; };
    r = await run("../api/gratis", { query: { curso: "qa" } }); assert.equal(r.statusCode, 302); assert.match(r.headers.Location || r.headers.location, /Academia-TestingQA-Gratis-Windows\.zip$/); assert.equal(llamadas.length, 1); assert.match(llamadas[0][0], /rpc\/registrar_descarga$/); assert.match(llamadas[0][1], /"qa"/);
    r = await run("../api/gratis", { query: { curso: "xl", lang: "en" } }); assert.match(r.headers.Location || r.headers.location, /Academia-Excel-Gratis-Windows-EN\.zip$/);
    r = await run("../api/gratis", { query: { curso: "xl", lang: "pt" } }); assert.match(r.headers.Location || r.headers.location, /Academia-Excel-Gratis-Windows-PT\.zip$/);
    r = await run("../api/gratis", { query: { curso: "da", lang: "pt" } }); assert.match(r.headers.Location || r.headers.location, /Academia-DataAnalyst-Gratis-Windows-PT\.zip$/);
    r = await run("../api/gratis", { query: { curso: "qa", lang: "en" } }); assert.match(r.headers.Location || r.headers.location, /Academia-TestingQA-Gratis-Windows-EN\.zip$/);
    r = await run("../api/gratis", { query: { curso: "js", lang: "pt" } }); assert.match(r.headers.Location || r.headers.location, /Academia-JavaScript-App-Gratis-Windows-PT\.zip$/);
    r = await run("../api/gratis", { query: { curso: "git", lang: "en" } }); assert.match(r.headers.Location || r.headers.location, /Academia-Git-App-Gratis-Windows-EN\.zip$/);
    r = await run("../api/gratis", { query: { curso: "sql", lang: "pt" } }); assert.match(r.headers.Location || r.headers.location, /Academia-SQL-Gratis-Windows-PT\.zip$/);
    r = await run("../api/gratis", { query: { curso: "python", lang: "en" } }); assert.match(r.headers.Location || r.headers.location, /Academia-Python-App-Gratis-Windows-EN\.zip$/);
    r = await run("../api/gratis", { query: { curso: "python", lang: "pt" } }); assert.match(r.headers.Location || r.headers.location, /Academia-Python-App-Gratis-Windows-PT\.zip$/);
    r = await run("../api/gratis", { query: { curso: "xl", lang: "fr" } }); assert.match(r.headers.Location || r.headers.location, /Academia-Excel-Gratis-Windows\.zip$/);
    llamadas.length = 1;
    r = await run("../api/gratis", { query: { curso: "otro" } }); assert.equal(r.statusCode, 404); assert.equal(llamadas.length, 1);
    global.fetch = async () => { throw new Error("caído"); }; r = await run("../api/gratis", { query: { curso: "git" } }); assert.equal(r.statusCode, 302);
    r = await run("../api/admin-descargas", { headers: {} }); assert.equal(r.statusCode, 401);
    global.fetch = f0; }
  // Compra desde el sitio en inglés o portugués: Mercado Pago vuelve a /en/gracias/ o /pt/gracias/
  global.modoSql = true; r = await run("../api/crear-pago", { method: "POST", body: { curso: "xl", nombre: "Ana", email: "ana@ejemplo.com", acepto: true, lang: "en" } }); global.modoSql = false;
  assert.equal(r.statusCode, 200); assert(/\/en\/gracias\/\?estado=ok$/.test(ultimaOrden.config.online.success_url)); assert(/\/en\/gracias\/\?estado=error$/.test(ultimaOrden.config.online.failure_url));
  global.modoSql = true; r = await run("../api/crear-pago", { method: "POST", body: { curso: "xl", nombre: "Ana", email: "ana@ejemplo.com", acepto: true, lang: "xx" } }); global.modoSql = false;
  assert(/[^n]\/gracias\/\?estado=ok$/.test(ultimaOrden.config.online.success_url) && !/\/(en|pt|xx)\//.test(ultimaOrden.config.online.success_url));
  console.log("OK: todas las pruebas pasaron");
})().catch(e => { console.error("FALLÓ", e); process.exit(1); });
