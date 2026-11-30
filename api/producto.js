const { PRODUCTO, precio, precioRegular, responder } = require("./_lib");
module.exports = async (req, res) => {
  try { const p = precio(), r = precioRegular(); responder(res, 200, { nombre: PRODUCTO.nombre, precio: p, regular: r > p ? r : null }); }
  catch (e) { responder(res, 503, { error: e.code === "CONFIG" ? "Venta no habilitada todavía." : "Error inesperado." }); }
};
