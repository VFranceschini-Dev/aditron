const { PRODUCTO, precio, responder } = require("./_lib");
module.exports = async (req, res) => {
  try { responder(res, 200, { nombre: PRODUCTO.nombre, precio: precio() }); }
  catch (e) { responder(res, 503, { error: e.code === "CONFIG" ? "Venta no habilitada todavía." : "Error inesperado." }); }
};
