const { producto, precio, precioRegular, responder } = require("./_lib");
module.exports = async (req, res) => {
  const p = producto((req.query || {}).curso);
  try { const n = precio(p), r = precioRegular(p); responder(res, 200, { nombre: p.nombre, precio: n, regular: r > n ? r : null }); }
  catch (e) { responder(res, 503, { error: e.code === "CONFIG" ? "Venta no habilitada todavía." : "Error inesperado." }); }
};
