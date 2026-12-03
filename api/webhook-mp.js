const crypto = require("crypto");
const { PRODUCTOS, productoDeRef, siteUrl, faltan, precio, firmar, mp, enviarEmail, responder, esc } = require("./_lib");
const DIAS_VALIDEZ = 7;

// Mercado Pago avisa con type=order (API de Orders) y data.id = id de la orden.
function idDeOrden(req) {
  const q = req.query || {};
  const b = req.body && typeof req.body === "object" ? req.body : {};
  const tipo = String(q.type || q.topic || b.type || b.topic || "");
  if (tipo !== "order" && tipo !== "orders_v2") return null;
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

function armarEmail(prod, nombre, enlaces) {
  const enlace = enlaces[0].url, varios = enlaces.length > 1;
  const sitio = siteUrl();
  const html = '<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#0f172a;line-height:1.6">' +
    '<h2>¡Gracias por tu compra' + (nombre ? ', ' + esc(nombre) : '') + '!</h2>' +
    '<p>Ya podés descargar <strong>' + esc(prod.nombre) + '</strong>: los 10 módulos' + (prod.sinVideos ? ' y todo el material.</p>' : ' con videos, el proyecto final y todo el material.</p>') +
    enlaces.map(e => '<p><a href="' + esc(e.url) + '" style="display:inline-block;background:#10b981;color:#fff;text-decoration:none;font-weight:bold;padding:14px 26px;border-radius:10px">' + (varios ? 'Descargar ' + esc(e.corto) : 'Descargar el curso') + '</a></p>').join('') +
    '<p style="color:#55657a;font-size:14px">Este enlace es personal y vence en ' + DIAS_VALIDEZ + ' días. Si vence, escribinos y te mandamos otro.</p>' +
    '<h3>Cómo se instala</h3><ol><li>Si Windows bloquea el archivo: clic derecho sobre el zip &gt; Propiedades &gt; tildá “Desbloquear” &gt; Aceptar.</li><li>Descomprimí el zip (clic derecho &gt; Extraer todo).</li><li>Hacé doble clic en <em>Instalar-Icono.bat</em>.</li><li>Abrí el ícono “' + esc(prod.corto) + '” del escritorio.</li></ol>' +
    '<p style="font-size:14px;color:#55657a">Si Windows muestra un aviso de seguridad, elegí “Más información” y “Ejecutar de todas formas”. Hay una guía en el archivo LEEME.txt.</p>' +
    '<p style="font-size:14px;color:#55657a">Podés arrepentirte de la compra dentro de los 10 días corridos en <a href="' + sitio + '/arrepentimiento/">' + sitio.replace("https://", "") + '/arrepentimiento</a>. Términos: <a href="' + sitio + '/terminos/">' + sitio.replace("https://", "") + '/terminos</a>.</p>' +
    '<p>— Aditron</p></div>';
  const texto = "¡Gracias por tu compra!\n\nDescargá " + prod.nombre + " acá (vence en " + DIAS_VALIDEZ + " días):\n" + enlaces.map(e => (varios ? e.corto + ": " : "") + e.url).join("\n") +
    "\n\nInstalación: si Windows bloquea el archivo, clic derecho > Propiedades > Desbloquear. Después descomprimí el zip y hacé doble clic en Instalar-Icono.bat.\nArrepentimiento (10 días): " + sitio + "/arrepentimiento/\n— Aditron";
  return { html, texto };
}

module.exports = async (req, res) => {
  const id = idDeOrden(req);
  if (!id) return responder(res, 200, { ok: true, ignorado: true });
  try {
    faltan(["MP_ACCESS_TOKEN", "SIGNING_SECRET", "RESEND_API_KEY"]);
    if (!firmaValida(req, id)) return responder(res, 401, { error: "Firma inválida." });
    // La notificación solo avisa; el estado real se consulta a Mercado Pago.
    const orden = await mp("/v1/orders/" + encodeURIComponent(id));
    const pagada = orden.status === "processed" && orden.status_detail === "accredited";
    const prod = productoDeRef(orden.external_reference);
    if (!pagada || !prod) return responder(res, 200, { ok: true, estado: orden.status, detalle: orden.status_detail });
    const incluidos = (prod.incluye || [prod.clave]).map(k => PRODUCTOS[k]);
    faltan(incluidos.map(x => x.archivoEnv));
    if (Number(orden.total_paid_amount) < precio(prod)) { console.error("Monto pagado menor al precio. Orden", id); return responder(res, 200, { ok: true, monto: "menor" }); }
    const pagador = orden.payer || {};
    const pago0 = (orden.transactions && orden.transactions.payments && orden.transactions.payments[0]) || {};
    const deRef = (() => { try { const e = Buffer.from(String(orden.external_reference).slice(3), "base64url").toString(); return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) ? e : ""; } catch (x) { return ""; } })();
    const email = String(deRef || pagador.email || (pago0.payer && pago0.payer.email) || "").toLowerCase();
    const nombre = pagador.first_name || "";
    const copia = process.env.VENTAS_EMAIL || "aditron.tech@gmail.com";
    if (!email) {
      // Cobrada pero sin email del comprador: avisamos a Aditron para entregar a mano.
      console.error("VENTA SIN EMAIL. Orden", id);
      await enviarEmail({ para: copia, asunto: "Venta sin email: orden " + id, html: "<p>Se cobró la orden <b>" + esc(id) + "</b> pero Mercado Pago no informó el email del comprador. Buscala en tu panel de Mercado Pago y mandale el curso a mano.</p>", texto: "Se cobró la orden " + id + " pero no vino el email. Buscala en Mercado Pago y mandale el curso a mano.", clave: "sinmail-" + id });
      return responder(res, 200, { ok: true, aviso: "sin-email" });
    }
    const exp = Date.now() + DIAS_VALIDEZ * 864e5;
    const enlaces = incluidos.map(x => ({ corto: x.corto, url: siteUrl() + "/api/descargar?t=" + encodeURIComponent(firmar({ pid: id, p: x.clave, exp })) }));
    const m = armarEmail(prod, nombre, enlaces);
    await enviarEmail({ para: email, copia, asunto: (prod.incluye ? "Tu " : "Tu curso ") + prod.corto + " ya está listo para descargar", html: m.html, texto: m.texto, clave: "pago-" + id });
    console.log("VENTA", JSON.stringify({ curso: prod.clave, orden: id, email, nombre, monto: orden.total_paid_amount }));
    responder(res, 200, { ok: true, entregado: true });
  } catch (e) {
    console.error("webhook-mp:", e.message, e.body ? JSON.stringify(e.body) : "");
    responder(res, 500, { error: "No se pudo procesar; Mercado Pago reintentará." }); // 500 => Mercado Pago reintenta
  }
};
