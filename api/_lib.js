// Utilidades compartidas de las funciones de cobro y entrega.
const crypto = require("crypto");

// Cursos a la venta. Cada uno tiene su precio y su archivo (variables de entorno propias).
// "prefijo" va en external_reference para saber qué curso se pagó cuando llega el webhook.
const PRODUCTOS = {
  python: { clave: "python", id: "academia-python", nombre: "Academia Python (curso completo)", corto: "Academia Python", prefijo: "ap_", precioEnv: "PRECIO_ARS", regularEnv: "PRECIO_REGULAR_ARS", archivoEnv: "ARCHIVO_URL" },
  sql: { clave: "sql", id: "academia-sql", nombre: "Academia SQL (curso completo)", corto: "Academia SQL", prefijo: "as_", precioEnv: "PRECIO_SQL_ARS", regularEnv: "PRECIO_REGULAR_SQL_ARS", archivoEnv: "ARCHIVO_URL_SQL" }
  ,da: { clave: "da", id: "academia-data-analyst", nombre: "Academia Data Analyst (curso completo)", corto: "Academia Data Analyst", prefijo: "ad_", precioEnv: "PRECIO_DA_ARS", regularEnv: "PRECIO_REGULAR_DA_ARS", archivoEnv: "ARCHIVO_URL_DA", regularDefecto: 97900, sinVideos: true }

  ,qa: { clave: "qa", id: "academia-testing-qa", nombre: "Academia Testing QA (curso completo)", corto: "Academia Testing QA", prefijo: "aq_", precioEnv: "PRECIO_QA_ARS", regularEnv: "PRECIO_REGULAR_QA_ARS", archivoEnv: "ARCHIVO_URL_QA", regularDefecto: 97900, sinVideos: true }
  ,bi: { clave: "bi", id: "academia-power-bi", nombre: "Academia Power BI (curso completo)", corto: "Academia Power BI", prefijo: "ab_", precioEnv: "PRECIO_BI_ARS", regularEnv: "PRECIO_REGULAR_BI_ARS", archivoEnv: "ARCHIVO_URL_BI", regularDefecto: 97900, sinVideos: true }
  ,xl: { clave: "xl", id: "academia-excel", nombre: "Academia Excel (curso completo)", corto: "Academia Excel", prefijo: "ax_", precioEnv: "PRECIO_XL_ARS", regularEnv: "PRECIO_REGULAR_XL_ARS", archivoEnv: "ARCHIVO_URL_XL", sinVideos: true, regularDefecto: 64900 }
  ,js: { clave: "js", id: "academia-javascript", nombre: "Academia JavaScript (curso completo)", corto: "Academia JavaScript", prefijo: "aj_", precioEnv: "PRECIO_JS_ARS", regularEnv: "PRECIO_REGULAR_JS_ARS", archivoEnv: "ARCHIVO_URL_JS", regularDefecto: 64900, sinVideos: true }
  ,git: { clave: "git", id: "academia-git", nombre: "Academia Git y GitHub (curso completo)", corto: "Academia Git y GitHub", prefijo: "ag_", precioEnv: "PRECIO_GIT_ARS", regularEnv: "PRECIO_REGULAR_GIT_ARS", archivoEnv: "ARCHIVO_URL_GIT", regularDefecto: 54900, sinVideos: true }
  ,pack: { clave: "pack", id: "pack-python-sql", nombre: "Pack Academia Python + Academia SQL (2 cursos completos)", corto: "Pack Python + SQL", prefijo: "ak_", precioEnv: "PRECIO_PACK_ARS", regularEnv: "PRECIO_REGULAR_PACK_ARS", regularDefecto: 179900, incluye: ["python", "sql"] }
};
function producto(clave) { return PRODUCTOS[String(clave || "").toLowerCase()] || PRODUCTOS.python; }
function productoDeRef(ref) { const r = String(ref || ""); return Object.keys(PRODUCTOS).map(k => PRODUCTOS[k]).find(p => r.startsWith(p.prefijo)) || null; }

// Precio regular de lista (solo informativo, se muestra tachado). El precio que se cobra es PRECIO_ARS.
function precioRegular(p) { return Number(process.env[(p || PRODUCTOS.python).regularEnv]) || (p && p.regularDefecto) || 99900; }

function siteUrl() { return (process.env.SITE_URL || "https://aditron.com.ar").replace(/\/$/, ""); }

function faltan(claves) {
  const f = claves.filter(k => !process.env[k]);
  if (f.length) { const e = new Error("Falta configurar: " + f.join(", ")); e.code = "CONFIG"; throw e; }
}

function precio(p) {
  const env = (p || PRODUCTOS.python).precioEnv;
  const n = Number(process.env[env]);
  if (!(n > 0)) { const e = new Error("Falta configurar: " + env); e.code = "CONFIG"; throw e; }
  return n;
}

// Token firmado (HMAC-SHA256) con vencimiento. No guarda nada en ninguna base de datos.
function firmar(payload) {
  const cuerpo = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const firma = crypto.createHmac("sha256", process.env.SIGNING_SECRET).update(cuerpo).digest("base64url");
  return cuerpo + "." + firma;
}
function verificar(token) {
  if (!token || typeof token !== "string" || !process.env.SIGNING_SECRET) return null;
  const [cuerpo, firma] = token.split(".");
  if (!cuerpo || !firma) return null;
  const esperada = crypto.createHmac("sha256", process.env.SIGNING_SECRET).update(cuerpo).digest("base64url");
  const a = Buffer.from(firma), b = Buffer.from(esperada);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(cuerpo, "base64url").toString());
    if (p.exp && Date.now() > p.exp) return null;
    return p;
  } catch (e) { return null; }
}

async function mp(ruta, opciones) {
  const o = opciones || {};
  const r = await fetch("https://api.mercadopago.com" + ruta, Object.assign({}, o, {
    headers: Object.assign({ Authorization: "Bearer " + process.env.MP_ACCESS_TOKEN, "Content-Type": "application/json" }, o.headers || {})
  }));
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch (e) { j = { raw: t }; }
  if (!r.ok) { const e = new Error("Mercado Pago respondió " + r.status); e.status = r.status; e.body = j; throw e; }
  return j;
}

async function enviarEmail(m) {
  faltan(["RESEND_API_KEY"]);
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json", "Idempotency-Key": m.clave },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || "Aditron <ventas@aditron.com.ar>",
      to: [m.para], bcc: m.copia ? [m.copia] : undefined, reply_to: process.env.VENTAS_EMAIL || "aditron.tech@gmail.com",
      subject: m.asunto, html: m.html, text: m.texto
    })
  });
  if (!r.ok) { const e = new Error("No se pudo enviar el email (" + r.status + ")"); e.status = r.status; throw e; }
}

function responder(res, codigo, obj) {
  res.statusCode = codigo;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(obj));
}
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

module.exports = { precioRegular, PRODUCTOS, producto, productoDeRef, siteUrl, faltan, precio, firmar, verificar, mp, enviarEmail, responder, esc };
