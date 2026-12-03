const { rpc } = require("./_supabase");
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store"); res.setHeader("Content-Type", "application/json; charset=utf-8");
  const token = String(req.headers["x-admin-token"] || "");
  if (!token) { res.statusCode = 401; return res.end(JSON.stringify({ error: "Falta la clave." })); }
  try { const d = await rpc("resumen_descargas", { p_token: token }, 6000); res.statusCode = 200; res.end(JSON.stringify(d)); }
  catch (e) { res.statusCode = /autorizado/.test(e.message) ? 401 : 502; res.end(JSON.stringify({ error: res.statusCode === 401 ? "Clave incorrecta." : "No se pudo consultar el contador." })); }
};
