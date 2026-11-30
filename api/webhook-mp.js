const crypto = require("crypto");
const { PRODUCTO, siteUrl, faltan, precio, firmar, mp, enviarEmail, responder, esc } = require("./_lib");
const DIAS_VALIDEZ = 7;

function idDePago(req) {
  const q = req.query || {};
  const b = req.body && typeof req.body === "object" ? req.body : {};
  const tipo = q.type || q.topic || b.type || b.topic;
  if (tipo !== "payment") return null;
  const id = (q["data.id"] || q.id || (b.data && b.data.id) || b.id);
  return id ? String(id) : null;
}

// Si definiste MP_WEBHOOK_SECRET, se valida la firma que manda Mercado Pago.
function firmaValida(req, id) {
  const secreto = process.env.MP_WEBHOOK_SECRET;
  if (!secreto) return true;
  const cab = String(req.headers["x-signature"] || "");
  const ts = (cab.match(/ts=([^,]+)/) || [])[1], v1 = (cab.match(/v1=([^,]+)/) || [])[1];
  if (!ts || !v1) return false;
  const manifiesto = "id:" + String(id).toLowerCase() + ";request-id:" + (req.headers["x-request-id"] || "") + ";ts:" + ts + ";";
  const esperada = crypto.createHmac("sha256", secreto).update(manifiesto).digest("hex");
  const a = Buffer.from(v1), b = Buffer.from(esperada);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function armarEmail(nombre, enlace) {
  const sitio = siteUrl();
  const html = '<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#0f172a;line-height:1.6">' +
    '<h2>¡Gracias por tu compra, ' + esc(nombre || "") + '!</h2>' +
    '<p>Ya podés descargar <strong>' + esc(PRODUCTO.nombre) + '</strong>: los 10 módulos con videos, el proyecto final y todo el material.</p>' +
    '<p><a href="' + esc(enlace) + '" style="display:inline-block;background:#10b981;color:#fff;text-decoration:none;font-weight:bold;padding:14px 26px;border-radius:10px">Descargar el curso</a></p>' +
    '<p style="color:#55657a;font-size:14px">Este enlace es personal y vence en ' + DIAS_VALIDEZ + ' días. Si vence, escribinos y te mandamos otro.</p>' +
    '<h3>Cómo se instala</h3><ol><li>Descomprimí el zip (clic derecho &gt; Extraer todo).</li><li>Hacé doble clic en <em>Instalar-Icono.bat</em>.</li><li>Abrí el ícono “Academia Python” del escritorio.</li></ol>' +
    '<p style="font-size:14px;color:#55657a">Si Windows muestra un aviso de seguridad, elegí “Más información” y “Ejecutar de todas formas”. Hay una guía en el archivo LEEME.txt.</p>' +
    '<p style="font-size:14px;color:#55657a">Podés arrepentirte de la compra dentro de los 10 días corridos en <a href="' + sitio + '/arrepentimiento/">' + sitio.replace("https://", "") + '/arrepentimiento</a>. Términos: <a href="' + sitio + '/terminos/">' + sitio.replace("https://", "") + '/terminos</a>.</p>' +
    '<p>— Aditron</p></div>';
  const texto = "¡Gracias por tu compra!\n\nDescargá " + PRODUCTO.nombre + " acá (vence en " + DIAS_VALIDEZ + " días):\n" + enlace +
    "\n\nInstalación: descomprimí el zip y hacé doble clic en Instalar-Icono.bat.\nArrepentimiento (10 días): " + sitio + "/arrepentimiento/\n— Aditron";
  return { html, texto };
}

module.exports = async (req, res) => {
  const id = idDePago(req);
  if (!id) return responder(res, 200, { ok: true, ignorado: true });
  try {
    faltan(["MP_ACCESS_TOKEN", "SIGNING_SECRET", "RESEND_API_KEY", "ARCHIVO_URL"]);
    if (!firmaValida(req, id)) return responder(res, 401, { error: "Firma inválida." });
    // La notificación solo avisa; el estado real se consulta a Mercado Pago.
    const pago = await mp("/v1/payments/" + encodeURIComponent(id));
    const meta = pago.metadata || {};
    if (pago.status !== "approved" || meta.producto !== PRODUCTO.id) return responder(res, 200, { ok: true, estado: pago.status });
    if (Number(pago.transaction_amount) < precio()) { console.error("Monto menor al precio. Pago", id); return responder(res, 200, { ok: true, monto: "menor" }); }
    const email = String(meta.email || (pago.payer && pago.payer.email) || "").toLowerCase();
    if (!email) throw new Error("El pago " + id + " no trae email.");
    const nombre = meta.nombre || "";
    const enlace = siteUrl() + "/api/descargar?t=" + encodeURIComponent(firmar({ pid: id, exp: Date.now() + DIAS_VALIDEZ * 864e5 }));
    const m = armarEmail(nombre, enlace);
    await enviarEmail({ para: email, copia: process.env.VENTAS_EMAIL || "aditron.tech@gmail.com", asunto: "Tu curso Academia Python ya está listo para descargar", html: m.html, texto: m.texto, clave: "pago-" + id });
    console.log("VENTA", JSON.stringify({ pago: id, email, nombre, monto: pago.transaction_amount, medio: pago.payment_method_id }));
    responder(res, 200, { ok: true, entregado: true });
  } catch (e) {
    console.error("webhook-mp:", e.message, e.body ? JSON.stringify(e.body) : "");
    responder(res, 500, { error: "No se pudo procesar; Mercado Pago reintentará." }); // 500 => Mercado Pago reintenta
  }
};
