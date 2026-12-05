const crypto = require("crypto");
const { PRODUCTOS, producto, siteUrl, faltan, precio, mp, responder } = require("./_lib");
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// external_reference (máx. 64, solo letras, números, - y _): "ap_" + email en base64url.
// Así el email del comprador vuelve en la orden sin necesidad de base de datos.
function referencia(email, prefijo) {
  const cod = Buffer.from(email).toString("base64url");
  return prefijo + (cod.length <= 61 ? cod : Date.now());
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return responder(res, 405, { error: "Método no permitido." });
  const b = req.body && typeof req.body === "object" ? req.body : {};
  const nombre = String(b.nombre || "").trim().slice(0, 80);
  const email = String(b.email || "").trim().toLowerCase().slice(0, 120);
  if (!nombre) return responder(res, 400, { error: "Escribí tu nombre." });
  if (!RE_EMAIL.test(email)) return responder(res, 400, { error: "Revisá el email: parece incompleto." });
  if (b.acepto !== true) return responder(res, 400, { error: "Tenés que aceptar los términos y condiciones." });
  try {
    faltan(["MP_ACCESS_TOKEN", "SIGNING_SECRET"]);
    const prod = producto(b.curso);
    // No se cobra un curso cuyo archivo de entrega todavía no está configurado.
    faltan((prod.incluye || [prod.clave]).map(k => PRODUCTOS[k].archivoEnv));
    const monto = precio(prod), sitio = siteUrl();
    // Versión del sitio en inglés o portugués: Mercado Pago vuelve a /en/gracias/ o /pt/gracias/.
    const gracias = sitio + (b.lang === "en" || b.lang === "pt" ? "/" + b.lang : "") + "/gracias/";
    const importe = monto.toFixed(2);
    const orden = await mp("/v1/orders", {
      method: "POST",
      headers: { "X-Idempotency-Key": crypto.randomUUID() },
      body: JSON.stringify({
        type: "online",
        processing_mode: "manual",
        total_amount: importe,
        external_reference: referencia(email, prod.prefijo),
        description: prod.nombre,
        payer: { email, first_name: nombre },
        items: [{ external_code: prod.id, title: prod.nombre, quantity: 1, unit_price: importe }],
        config: { online: { success_url: gracias + "?estado=ok", pending_url: gracias + "?estado=pendiente", failure_url: gracias + "?estado=error", auto_return: "approved" } }
      })
    });
    if (!orden.checkout_url) throw new Error("Mercado Pago no devolvió el link de pago.");
    responder(res, 200, { url: orden.checkout_url });
  } catch (e) {
    console.error("crear-pago:", e.message, e.body ? JSON.stringify(e.body) : "");
    responder(res, e.code === "CONFIG" ? 503 : 502, { error: e.code === "CONFIG" ? "La compra online todavía no está habilitada. Pagá por transferencia o escribinos." : "No pudimos iniciar el pago. Probá de nuevo en un momento." });
  }
};
