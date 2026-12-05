// Descarga de las versiones gratuitas: cuenta la descarga (solo curso y fecha) y redirige al zip.
const ARCHIVOS = {
  python: "Academia-Python-App-Gratis-Windows.zip",
  sql: "Academia-SQL-Gratis-Windows.zip",
  da: "Academia-DataAnalyst-Gratis-Windows.zip",
  qa: "Academia-TestingQA-Gratis-Windows.zip",
  bi: "Academia-PowerBI-Gratis-Windows.zip",
  xl: "Academia-Excel-Gratis-Windows.zip",
  js: "Academia-JavaScript-App-Gratis-Windows.zip",
  git: "Academia-Git-App-Gratis-Windows.zip"
};
// Versiones traducidas (?lang=en|pt). Si un curso todavía no tiene su idioma, se entrega la versión en español.
const TRADUCIDOS = {
  en: { xl: "Academia-Excel-Gratis-Windows-EN.zip", bi: "Academia-PowerBI-Gratis-Windows-EN.zip", da: "Academia-DataAnalyst-Gratis-Windows-EN.zip", qa: "Academia-TestingQA-Gratis-Windows-EN.zip", js: "Academia-JavaScript-App-Gratis-Windows-EN.zip", git: "Academia-Git-App-Gratis-Windows-EN.zip", sql: "Academia-SQL-Gratis-Windows-EN.zip", python: "Academia-Python-App-Gratis-Windows-EN.zip" },
  pt: { xl: "Academia-Excel-Gratis-Windows-PT.zip", bi: "Academia-PowerBI-Gratis-Windows-PT.zip", da: "Academia-DataAnalyst-Gratis-Windows-PT.zip", qa: "Academia-TestingQA-Gratis-Windows-PT.zip", js: "Academia-JavaScript-App-Gratis-Windows-PT.zip", git: "Academia-Git-App-Gratis-Windows-PT.zip", sql: "Academia-SQL-Gratis-Windows-PT.zip", python: "Academia-Python-App-Gratis-Windows-PT.zip" }
};
const { rpc } = require("./_supabase");
module.exports = async (req, res) => {
  const curso = String((req.query || {}).curso || "").toLowerCase();
  const lang = String((req.query || {}).lang || "").toLowerCase();
  const archivo = (TRADUCIDOS[lang] || {})[curso] || ARCHIVOS[curso];
  if (!archivo) { res.statusCode = 404; res.setHeader("Content-Type", "text/plain; charset=utf-8"); return res.end("Descarga no encontrada."); }
  // Solo ubicación aproximada (país y provincia que informa Vercel) y sitio de origen; nunca la IP.
  const h = req.headers || {};
  const dec = v => { try { return decodeURIComponent(String(v || "")); } catch (e) { return String(v || ""); } };
  let origen = ""; try { origen = h.referer ? new URL(h.referer).hostname.replace(/^www\./, "") : ""; } catch (e) {}
  try { await rpc("registrar_descarga", { p_curso: curso, p_pais: dec(h["x-vercel-ip-country"]), p_region: dec(h["x-vercel-ip-country-region"]), p_ciudad: dec(h["x-vercel-ip-city"]), p_origen: origen }, 2500); } catch (e) { /* el contador nunca debe impedir la descarga */ }
  res.statusCode = 302;
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Location", "/descargas/" + archivo);
  res.end();
};
