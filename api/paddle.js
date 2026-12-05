// Datos públicos para abrir el checkout de Paddle (cobro en dólares desde /en/ y /pt/).
// Mientras falte alguna variable de Paddle, responde 404 y la página sigue solo con Mercado Pago.
const { producto, PRODUCTOS, responder } = require("./_lib");

function paddleListo(p) {
  const e = process.env;
  const archivos = (p.incluye || [p.clave]).every(k => e[PRODUCTOS[k].archivoEnv]);
  return !!(e.PADDLE_CLIENT_TOKEN && e.PADDLE_API_KEY && e.PADDLE_WEBHOOK_SECRET && /^pri_[a-z0-9]+$/i.test(e["PADDLE_PRICE_" + p.clave.toUpperCase()] || "") && archivos);
}

module.exports = (req, res) => {
  const p = producto((req.query || {}).curso);
  if (!paddleListo(p)) return responder(res, 404, { error: "Pago en dólares no habilitado." });
  responder(res, 200, {
    token: process.env.PADDLE_CLIENT_TOKEN,
    env: process.env.PADDLE_ENV === "sandbox" ? "sandbox" : "production",
    priceId: process.env["PADDLE_PRICE_" + p.clave.toUpperCase()]
  });
};
module.exports.paddleListo = paddleListo;
