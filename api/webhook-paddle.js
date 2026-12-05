// Paddle avisa cada venta (transaction.completed). Se verifica la firma, se confirma que el precio
// pagado es el del curso y se manda por email el enlace de descarga, en el idioma de la compra.
const crypto = require("crypto");
const { PRODUCTOS, siteUrl, faltan, firmar, enviarEmail, responder, esc } = require("./_lib");
const DIAS_VALIDEZ = 7;

function leerCuerpo(req) {
  if (typeof req.rawBody === "string") return Promise.resolve(req.rawBody);
  if (Buffer.isBuffer(req.rawBody)) return Promise.resolve(req.rawBody.toString("utf8"));
  return new Promise((ok, mal) => {
    const partes = [];
    req.on("data", c => partes.push(Buffer.from(c)));
    req.on("end", () => ok(Buffer.concat(partes).toString("utf8")));
    req.on("error", mal);
  });
}

// Cabecera Paddle-Signature: "ts=...;h1=..." con HMAC-SHA256 de "ts:cuerpo" (puede traer varios h1).
function firmaValida(cuerpo, cab, secreto, ahora) {
  let ts; const h1 = [];
  String(cab || "").split(";").forEach(p => { const i = p.indexOf("="); const k = p.slice(0, i), v = p.slice(i + 1); if (k === "ts") ts = v; else if (k === "h1") h1.push(v); });
  if (!ts || !h1.length) return false;
  if (Math.abs((ahora || Date.now()) / 1000 - Number(ts)) > 300) return false;
  const esperada = crypto.createHmac("sha256", secreto).update(ts + ":" + cuerpo).digest();
  return h1.some(h => { const r = Buffer.from(h, "hex"); return r.length === esperada.length && crypto.timingSafeEqual(r, esperada); });
}

async function paddle(ruta) {
  const base = process.env.PADDLE_ENV === "sandbox" ? "https://sandbox-api.paddle.com" : "https://api.paddle.com";
  const r = await fetch(base + ruta, { headers: { Authorization: "Bearer " + process.env.PADDLE_API_KEY } });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = { raw: t }; }
  if (!r.ok) { const e = new Error("Paddle respondió " + r.status); e.body = j; throw e; }
  return j;
}

const TXT = {
  en: { asunto: n => "Your " + n + " is ready to download", hola: "Thanks for your purchase", listo: "You can now download", boton: "Download the course", bot2: "Download", vence: d => "This link is personal and expires in " + d + " days. If it expires, write to us and we’ll send you a new one.",
    inst: "How to install", pasos: ["If Windows blocks the file: right-click the zip &gt; Properties &gt; tick “Unblock” &gt; OK.", "Unzip it (right-click &gt; Extract All).", "Double-click <em>Instalar-Icono.bat</em>.", "Open the desktop icon"], aviso: "If Windows shows a security warning, choose “More info” and “Run anyway”. The course app is in Spanish for now; we’ll email you when the translated edition is available.", ref: "Cancellation within 10 calendar days:", firma: "— Aditron" },
  pt: { asunto: n => "Seu " + n + " está pronto para baixar", hola: "Obrigado pela sua compra", listo: "Você já pode baixar", boton: "Baixar o curso", bot2: "Baixar", vence: d => "Este link é pessoal e vence em " + d + " dias. Se vencer, escreva para a gente e enviamos outro.",
    inst: "Como instalar", pasos: ["Se o Windows bloquear o arquivo: clique direito no zip &gt; Propriedades &gt; marque “Desbloquear” &gt; OK.", "Descompacte (clique direito &gt; Extrair tudo).", "Dê dois cliques em <em>Instalar-Icono.bat</em>.", "Abra o ícone da área de trabalho"], aviso: "Se o Windows mostrar um aviso de segurança, escolha “Mais informações” e “Executar assim mesmo”. O app do curso está em espanhol por enquanto; avisaremos por e-mail quando a edição traduzida estiver disponível.", ref: "Arrependimento em até 10 dias corridos:", firma: "— Aditron" },
  es: { asunto: n => "Tu " + n + " ya está listo para descargar", hola: "¡Gracias por tu compra", listo: "Ya podés descargar", boton: "Descargar el curso", bot2: "Descargar", vence: d => "Este enlace es personal y vence en " + d + " días. Si vence, escribinos y te mandamos otro.",
    inst: "Cómo se instala", pasos: ["Si Windows bloquea el archivo: clic derecho sobre el zip &gt; Propiedades &gt; tildá “Desbloquear” &gt; Aceptar.", "Descomprimí el zip (clic derecho &gt; Extraer todo).", "Hacé doble clic en <em>Instalar-Icono.bat</em>.", "Abrí el ícono del escritorio"], aviso: "Si Windows muestra un aviso de seguridad, elegí “Más información” y “Ejecutar de todas formas”.", ref: "Arrepentimiento (10 días corridos):", firma: "— Aditron" }
};

function armarEmail(lang, prod, nombre, enlaces) {
  const T = TXT[lang] || TXT.es, sitio = siteUrl(), pre = lang === "en" || lang === "pt" ? "/" + lang : "", varios = enlaces.length > 1;
  const html = '<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#0f172a;line-height:1.6">' +
    '<h2>' + T.hola + (nombre ? ', ' + esc(nombre) : '') + (lang === "es" ? '!' : '!') + '</h2>' +
    '<p>' + T.listo + ' <strong>' + esc(prod.corto) + '</strong>.</p>' +
    enlaces.map(e => '<p><a href="' + esc(e.url) + '" style="display:inline-block;background:#10b981;color:#fff;text-decoration:none;font-weight:bold;padding:14px 26px;border-radius:10px">' + (varios ? T.bot2 + ' ' + esc(e.corto) : T.boton) + '</a></p>').join('') +
    '<p style="color:#55657a;font-size:14px">' + T.vence(DIAS_VALIDEZ) + '</p>' +
    '<h3>' + T.inst + '</h3><ol>' + T.pasos.map((p, i) => '<li>' + p + (i === 3 ? ' “' + esc(prod.corto) + '”.' : '') + '</li>').join('') + '</ol>' +
    '<p style="font-size:14px;color:#55657a">' + T.aviso + '</p>' +
    '<p style="font-size:14px;color:#55657a">' + T.ref + ' <a href="' + sitio + pre + '/arrepentimiento/">' + sitio.replace("https://", "") + pre + '/arrepentimiento</a></p>' +
    '<p>' + T.firma + '</p></div>';
  const texto = T.hola + "!\n\n" + T.listo + " " + prod.corto + ":\n" + enlaces.map(e => (varios ? e.corto + ": " : "") + e.url).join("\n") +
    "\n\n" + T.vence(DIAS_VALIDEZ).replace(/&gt;/g, ">") + "\n" + T.ref + " " + sitio + pre + "/arrepentimiento/\n" + T.firma;
  return { html, texto, asunto: T.asunto(prod.corto) };
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return responder(res, 405, { error: "Método no permitido." });
  try {
    faltan(["PADDLE_WEBHOOK_SECRET", "PADDLE_API_KEY", "SIGNING_SECRET", "RESEND_API_KEY"]);
    const cuerpo = await leerCuerpo(req);
    if (!firmaValida(cuerpo, req.headers["paddle-signature"], process.env.PADDLE_WEBHOOK_SECRET)) return responder(res, 401, { error: "Firma inválida." });
    const ev = JSON.parse(cuerpo), t = ev.data || {};
    if (ev.event_type !== "transaction.completed") return responder(res, 200, { ok: true, ignorado: ev.event_type });
    const cd = t.custom_data || {}, prod = PRODUCTOS[String(cd.curso || "").toLowerCase()];
    const precioOk = prod && (t.items || []).some(i => i.price && i.price.id === process.env["PADDLE_PRICE_" + prod.clave.toUpperCase()]);
    const id = String(t.id || ev.event_id || "");
    const copia = process.env.VENTAS_EMAIL || "aditron.tech@gmail.com";
    if (!precioOk) {
      console.error("PADDLE venta sin curso reconocible", id, JSON.stringify(cd));
      await enviarEmail({ para: copia, asunto: "Venta Paddle para revisar: " + id, html: "<p>Paddle cobró la transacción <b>" + esc(id) + "</b> pero no se pudo reconocer el curso. Revisala en el panel de Paddle y mandá el curso a mano.</p>", texto: "Revisar transacción Paddle " + id, clave: "paddle-revisar-" + id });
      return responder(res, 200, { ok: true, aviso: "revisar" });
    }
    const incluidos = (prod.incluye || [prod.clave]).map(k => PRODUCTOS[k]);
    faltan(incluidos.map(x => x.archivoEnv));
    const cliente = t.customer_id ? (await paddle("/customers/" + encodeURIComponent(t.customer_id))).data || {} : {};
    const email = String(cliente.email || "").toLowerCase();
    if (!email) throw new Error("Paddle no devolvió el email del cliente " + t.customer_id);
    const lang = ["en", "pt", "es"].indexOf(cd.lang) >= 0 ? cd.lang : "en";
    const nombre = String(cd.nombre || cliente.name || "").slice(0, 80);
    const exp = Date.now() + DIAS_VALIDEZ * 864e5;
    const enlaces = incluidos.map(x => ({ corto: x.corto, url: siteUrl() + "/api/descargar?t=" + encodeURIComponent(firmar({ pid: "pdl_" + id, p: x.clave, exp })) }));
    const m = armarEmail(lang, prod, nombre, enlaces);
    await enviarEmail({ para: email, copia, asunto: m.asunto, html: m.html, texto: m.texto, clave: "paddle-" + id });
    const tot = (t.details && t.details.totals) || {};
    console.log("VENTA PADDLE", JSON.stringify({ curso: prod.clave, transaccion: id, email, lang, total: tot.total, moneda: tot.currency_code || t.currency_code }));
    responder(res, 200, { ok: true, entregado: true });
  } catch (e) {
    console.error("webhook-paddle:", e.message, e.body ? JSON.stringify(e.body) : "");
    responder(res, e.code === "CONFIG" ? 503 : 500, { error: "No se pudo procesar; Paddle reintentará." });
  }
};
module.exports.firmaValida = firmaValida;
module.exports.armarEmail = armarEmail;
