// Cliente mínimo de Supabase (solo llamadas a funciones RPC). La clave "publishable" es pública por diseño:
// las tablas están cerradas y solo se pueden ejecutar las dos funciones del contador.
const URL_BASE = (process.env.SUPABASE_URL || "https://dqglmiqdwugqknwrucex.supabase.co").replace(/\/$/, "");
const CLAVE = process.env.SUPABASE_KEY || "sb_publishable_xWn1kLDr9oQRVSp93H5_Pg_VVDwjnSV";
async function rpc(nombre, args, timeoutMs) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs || 5000);
  try {
    const r = await fetch(URL_BASE + "/rest/v1/rpc/" + nombre, { method: "POST", signal: ctl.signal, headers: { "Content-Type": "application/json", apikey: CLAVE, Authorization: "Bearer " + CLAVE }, body: JSON.stringify(args || {}) });
    const txt = await r.text(); let json = null; try { json = txt ? JSON.parse(txt) : null; } catch (e) {}
    if (!r.ok) { const e = new Error((json && json.message) || "Error " + r.status); e.status = r.status; throw e; }
    return json;
  } finally { clearTimeout(t); }
}
module.exports = { rpc };
