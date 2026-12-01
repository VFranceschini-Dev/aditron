const { siteUrl, verificar, esc, producto } = require("./_lib");
function pagina(res, codigo, titulo, texto) {
  res.statusCode = codigo; res.setHeader("Content-Type", "text/html; charset=utf-8"); res.setHeader("Cache-Control", "no-store");
  res.end('<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(titulo) + ' | Aditron</title>' +
    '<body style="font-family:Arial,sans-serif;max-width:560px;margin:12vh auto;padding:0 20px;line-height:1.6;color:#0f172a"><h1>' + esc(titulo) + '</h1><p>' + texto + '</p><p><a href="' + siteUrl() + '">Volver a Aditron</a></p></body>');
}
module.exports = async (req, res) => {
  const p = verificar((req.query || {}).t);
  if (!p) return pagina(res, 410, "El enlace venció o no es válido", "Escribinos a <a href=\"mailto:aditron.tech@gmail.com\">aditron.tech@gmail.com</a> con tu comprobante y te mandamos uno nuevo.");
  const prod = producto(p.p), destino = process.env[prod.archivoEnv];
  if (!destino) return pagina(res, 503, "Descarga no disponible", "Escribinos a aditron.tech@gmail.com y te la enviamos.");
  console.log("DESCARGA", prod.clave, p.pid);
  res.statusCode = 302; res.setHeader("Location", destino); res.setHeader("Cache-Control", "no-store"); res.end();
};
