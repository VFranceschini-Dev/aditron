const { PRODUCTO, siteUrl, faltan, precio, mp, responder } = require("./_lib");
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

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
    const monto = precio(), sitio = siteUrl();
    const pref = await mp("/checkout/preferences", {
      method: "POST",
      body: JSON.stringify({
        items: [{ id: PRODUCTO.id, title: PRODUCTO.nombre, quantity: 1, unit_price: monto, currency_id: "ARS" }],
        payer: { email, name: nombre },
        external_reference: PRODUCTO.id + ":" + Date.now(),
        metadata: { producto: PRODUCTO.id, email, nombre },
        notification_url: sitio + "/api/webhook-mp",
        back_urls: { success: sitio + "/gracias/?estado=ok", pending: sitio + "/gracias/?estado=pendiente", failure: sitio + "/gracias/?estado=error" },
        auto_return: "approved",
        statement_descriptor: "ADITRON"
      })
    });
    if (!pref.init_point) throw new Error("Mercado Pago no devolvió el link de pago.");
    responder(res, 200, { url: pref.init_point });
  } catch (e) {
    console.error("crear-pago:", e.message, e.body ? JSON.stringify(e.body) : "");
    responder(res, e.code === "CONFIG" ? 503 : 502, { error: e.code === "CONFIG" ? "La compra online todavía no está habilitada. Pagá por transferencia o escribinos." : "No pudimos iniciar el pago. Probá de nuevo en un momento." });
  }
};
