// Utilidades compartidas de las funciones de cobro y entrega.
const crypto = require("crypto");

const PRODUCTO = { id: "academia-python", nombre: "Academia Python (curso completo)" };

// Precio regular de lista (solo informativo, se muestra tachado). El precio que se cobra es PRECIO_ARS.
function precioRegular() { const n = Number(process.env.PRECIO_REGULAR_ARS) || 28900; return n; }

function siteUrl() { return (process.env.SITE_URL || "https://aditron.com.ar").replace(/\/$/, ""); }

function faltan(claves) {
  const f = claves.filter(k => !process.env[k]);
  if (f.length) { const e = new Error("Falta configurar: " + f.join(", ")); e.code = "CONFIG"; throw e; }
}

function precio() {
  const n = Number(process.env.PRECIO_ARS);
  if (!(n > 0)) { const e = new Error("Falta configurar: PRECIO_ARS"); e.code = "CONFIG"; throw e; }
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

module.exports = { precioRegular, PRODUCTO, siteUrl, faltan, precio, firmar, verificar, mp, enviarEmail, responder, esc };
