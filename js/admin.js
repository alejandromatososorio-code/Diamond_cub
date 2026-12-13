/* Diamond CUB · js/admin.js · Panel de gestión (solo operador / admin).
   Se descarga únicamente cuando entra alguien con ese rol. La seguridad real está en la base de datos:
   aunque alguien abriera este archivo, las funciones del servidor rechazan a quien no sea staff/admin. */
(function () {
"use strict";
const D = window.DC; if (!D) return;
const { h, clear, $, api, rpc, fmt, cup, fecha, toast, setMsg, traducirError } = D;

let rol = null, montado = false, sub = "pedidos", panel = null, nav = null, tok = 0;
const SUBS = [["pedidos", "Pedidos", false], ["recargas", "Recargas", false], ["leads", "Leads", true], ["catalogo", "Catálogo", true]];
const ETQ = { pendiente: "En cola", procesando: "Procesando", completado: "Entregado", reembolsado: "Reembolsado", aprobado: "Acreditada", rechazado: "Rechazada" };

/* ===== Utilidades del panel ===== */
const nombre = p => (p && p.display_name) || "Cliente sin nombre";
async function copiar(t) {
  try { await navigator.clipboard.writeText(t); toast("Copiado"); } catch (_) { toast("No se pudo copiar. Mantén pulsado el texto para copiarlo."); }
}
async function perfiles(ids) {
  ids = [...new Set(ids)]; if (!ids.length) return {};
  const r = await api("/rest/v1/profiles?select=id,display_name,whatsapp,telegram&id=in.(" + ids.join(",") + ")");
  const m = {}; r.forEach(x => { m[x.id] = x; }); return m;
}
function enlacesContacto(p) {
  const out = [];
  const w = p && p.whatsapp ? String(p.whatsapp).replace(/\D/g, "") : "";
  const t = p && p.telegram ? String(p.telegram).replace(/^@/, "").replace(/[^\w]/g, "") : "";
  if (w) out.push(h("a", { class: "lnk", href: "https://wa.me/" + w, target: "_blank", rel: "noopener" }, "WhatsApp"));
  if (t) out.push(h("a", { class: "lnk", href: "https://t.me/" + t, target: "_blank", rel: "noopener" }, "Telegram"));
  return out;
}
async function patch(tabla, id, body) {
  const r = await api("/rest/v1/" + tabla + "?id=eq." + id, { method: "PATCH", prefer: "return=representation", body });
  if (!Array.isArray(r) || !r.length) throw new Error("No tienes permiso para cambiar esto.");
  return r[0];
}
function pintar(mi, nodos) { if (mi !== tok) return; clear(panel); nodos.forEach(n => n && panel.append(n)); }
function errPanel(e) {
  clear(panel);
  panel.append(h("p", { class: "msg" }, traducirError(e.message)), h("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: () => ir(sub) }, "Reintentar"));
}
function pills(opciones, actual, alElegir) {
  return h("div", { class: "seg" }, Object.keys(opciones).map(k =>
    h("button", { class: "pill", type: "button", "aria-pressed": k === actual ? "true" : "false", onclick: () => alElegir(k) }, opciones[k])));
}

// Ventana para pedir una nota y/o un monto. Devuelve {nota, monto} o null si cancelan.
function pedir(o) {
  return new Promise(res => {
    const d = $("#dlg-admin"), ok = $("#adm-ok"), ca = $("#adm-cancel"), msg = $("#adm-msg");
    $("#adm-title").textContent = o.titulo; $("#adm-text").textContent = o.texto || "";
    $("#adm-amount-wrap").hidden = o.monto == null;
    if (o.monto != null) { $("#adm-amount").value = o.monto; $("#adm-amount-label").textContent = o.montoEtiqueta || "Monto"; }
    $("#adm-note-label").textContent = o.notaEtiqueta || (o.notaObligatoria ? "Motivo" : "Nota (opcional)");
    $("#adm-note").value = ""; setMsg(msg, "");
    ok.textContent = o.boton || "Confirmar"; ok.className = "btn" + (o.peligro ? " btn-bad" : "");
    let hecho = false;
    const fin = v => { if (hecho) return; hecho = true; ok.removeEventListener("click", onOk); ca.removeEventListener("click", onCa); d.removeEventListener("close", onCa); if (d.open) d.close(); res(v); };
    const onCa = () => fin(null);
    const onOk = () => {
      const nota = $("#adm-note").value.trim(), monto = o.monto != null ? parseFloat($("#adm-amount").value) : null;
      if (o.monto != null && !(monto > 0)) return setMsg(msg, "Escribe un monto mayor que cero.");
      if (o.notaObligatoria && nota.length < 3) return setMsg(msg, "Escribe el motivo (mínimo 3 letras).");
      fin({ nota, monto });
    };
    ok.addEventListener("click", onOk); ca.addEventListener("click", onCa); d.addEventListener("close", onCa);
    d.showModal();
  });
}

/* ===== Navegación interna ===== */
function abrir(r) {
  rol = r;
  if (!montado) {
    const root = $("#admin-root"); clear(root);
    nav = h("div", { class: "seg", role: "group", "aria-label": "Secciones del panel" }); panel = h("div", { id: "admin-panel" });
    root.append(nav, panel); montado = true;
  }
  if (rol !== "admin" && SUBS.find(s => s[0] === sub)[2]) sub = "pedidos";
  ir(sub);
}
function ir(s) {
  sub = s; const mi = ++tok;
  clear(nav);
  SUBS.filter(x => !x[2] || rol === "admin").forEach(x =>
    nav.append(h("button", { class: "pill", type: "button", "aria-pressed": x[0] === sub ? "true" : "false", onclick: () => ir(x[0]) }, x[1])));
  clear(panel); panel.append(h("p", { class: "empty" }, "Cargando…"));
  ({ pedidos, recargas, leads, catalogo })[sub](mi).catch(e => { if (mi === tok) errPanel(e); });
}

/* ===== Pedidos ===== */
let fOrd = "pend";
const FILTROS_ORD = { pend: "Por entregar", ok: "Entregados", ref: "Reembolsados" };
const Q_ORD = { pend: "status=in.(pendiente,procesando)&order=created_at.asc", ok: "status=eq.completado&order=created_at.desc", ref: "status=eq.reembolsado&order=created_at.desc" };
async function pedidos(mi) {
  const o = await api("/rest/v1/orders?select=id,user_id,product_name,price_cup,player_id,server,status,operator_note,created_at,products(games(name,id_label))&" + Q_ORD[fOrd] + "&limit=50");
  const pf = await perfiles(o.map(x => x.user_id));
  let st = null; const ll = {};
  try { st = await rpc("provider_status"); } catch (_) {}
  try {
    const ids = o.filter(x => x.status === "pendiente" || x.status === "procesando").map(x => x.id);
    if (ids.length) {
      const c = await api("/rest/v1/provider_calls?select=order_id,outcome,mode,detail,created_at&order_id=in.(" + ids.join(",") + ")&order=created_at.asc");
      c.forEach(r => { ll[r.order_id] = r; });
    }
  } catch (_) {}
  pintar(mi, [
    fOrd === "pend" ? bannerProveedor(st) : null,
    pills(FILTROS_ORD, fOrd, k => { fOrd = k; ir("pedidos"); }),
    h("p", { class: "hint" }, fOrd === "pend"
      ? (o.length ? "Hay " + o.length + (o.length === 1 ? " pedido" : " pedidos") + " por entregar. Los más antiguos van primero." : "No hay pedidos por entregar. 🎉")
      : "Últimos " + o.length + " pedidos."),
    h("ul", { class: "rows" }, o.map(x => tarjetaPedido(x, pf, ll[x.id])))
  ]);
}
function tarjetaPedido(x, pf, llamada) {
  const g = x.products && x.products.games, p = pf[x.user_id], acc = [];
  if (x.status === "pendiente" && g) acc.push(h("button", { class: "btn btn-sm", type: "button", onclick: () => enviarProv(x) }, "Enviar al proveedor"));
  if (x.status === "pendiente") acc.push(h("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: () => procesar(x) }, "Estoy en ello"));
  if (x.status === "pendiente" || x.status === "procesando") {
    acc.push(h("button", { class: "btn btn-ok btn-sm", type: "button", onclick: () => entregar(x) }, "Marcar entregado"),
             h("button", { class: "btn btn-bad btn-sm", type: "button", onclick: () => reembolsar(x) }, "Reembolsar"));
  }
  return h("li", { class: "rc" },
    h("div", { class: "rc-head" }, h("strong", null, x.product_name + (g ? " · " + g.name : "")), h("span", { class: "badge " + x.status }, ETQ[x.status] || x.status)),
    h("div", { class: "idbox" }, h("span", { class: "muted" }, (g && g.id_label) || "ID"), h("code", null, x.player_id),
      h("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: () => copiar(x.player_id) }, "Copiar")),
    h("div", { class: "kv" }, x.server ? h("span", null, "Servidor: ", h("b", null, x.server)) : null, h("span", null, "Precio: ", h("b", null, cup(x.price_cup))), h("span", null, fecha(x.created_at))),
    h("div", { class: "kv" }, h("span", null, "Cliente: ", h("b", null, nombre(p))), enlacesContacto(p)),
    x.operator_note ? h("div", { class: "kv" }, h("span", null, "Nota: ", h("b", null, x.operator_note))) : null,
    llamada ? h("div", { class: "kv" }, h("span", null, "Proveedor: ", h("b", null, LBL_PROV[llamada.outcome] || llamada.outcome), llamada.detail && llamada.outcome !== "completado" ? " (" + llamada.detail + ")" : "")) : null,
    acc.length ? h("div", { class: "rc-actions" }, acc) : null);
}
/* ===== Proveedor (entrega automática) ===== */
const LBL_PROV = { enviando: "enviando…", completado: "entregado", procesando: "lo está procesando", rechazado: "rechazado", sin_confirmar: "SIN CONFIRMAR: no lo reenvíes sin revisar con el proveedor", no_enviado: "no se envió" };
const MSG_RAZON = {
  sin_clave: "Falta guardar la clave del proveedor en Supabase.",
  creditos_insuficientes: "No te alcanza el saldo del proveedor.",
  saldo_insuficiente: "No te alcanza el saldo USDT en LvlKey. Recárgalo y vuelve a intentar.",
  precio_bajo: "El precio de venta ya no deja margen frente al coste de LvlKey. Recalcula precios.",
  zona_invalida: "Falta el ID de servidor o no es válido. Revísalo con el cliente.",
  auto_apagado: "La entrega automática está apagada.",
  paquete_manual: "Este paquete se entrega a mano.",
  tope_diario: "Se alcanzó el tope diario de gasto automático.",
  sin_tasa: "Falta la tasa del método USDT.",
  id_invalido: "El ID no parece válido (solo números). Revísalo con el cliente.",
  pedido_no_pendiente: "Este pedido ya se envió o ya no está en cola.",
  ya_enviado: "Este pedido ya se envió al proveedor.",
  sin_proveedor: "Este paquete aún no está enlazado con LvlKey. Entrégalo a mano.",
  paquete_no_soportado: "Este paquete no está disponible en la API.",
  error_interno: "Error interno. Inténtalo de nuevo."
};
const MSG_RESULTADO = {
  completado: "Recarga entregada ✅",
  procesando: "El proveedor lo está procesando. Revisa en unos minutos.",
  rechazado: "El proveedor rechazó la recarga. Se devolvió el saldo al cliente.",
  sin_confirmar: "No hubo confirmación del proveedor. No lo reenvíes: revisa con él primero.",
  no_enviado: "LvlKey no aceptó el pedido (mira el detalle: ID, saldo o precio). Sigue en cola."
};
function bannerProveedor(st) {
  if (!st) return null;
  const bajo = st.last_credits != null && Number(st.last_credits) <= Number(st.low_credit_alert);
  const acc = [];
  if (rol === "admin") {
    acc.push(h("button", { class: "btn btn-sm" + (st.auto_enabled ? " btn-ghost" : ""), type: "button", onclick: () => cambiarAuto(st, !st.auto_enabled) }, st.auto_enabled ? "Apagar automático" : "Encender automático"),
             h("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: () => cambiarTope(st) }, "Tope diario"));
  }
  return h("div", { class: "rc" },
    h("p", null, h("strong", null, "Entrega automática (LvlKey): "), st.auto_enabled ? "ACTIVADA" : "APAGADA"),
    h("p", { class: "muted" }, "Saldo en LvlKey: ", h("b", null, st.last_credits == null ? "aún sin datos" : fmt(st.last_credits) + " USDT"),
      " · Hoy en automático: ", h("b", null, st.used_today + " de " + st.daily_credit_cap), " USDT."),
    bajo ? h("p", { class: "msg" }, "Te queda poco saldo en LvlKey. Recarga USDT pronto.") : null,
    !st.auto_enabled && st.last_error ? h("p", { class: "msg" }, "Último problema: " + st.last_error) : null,
    acc.length ? h("div", { class: "rc-actions" }, acc) : null);
}
async function cambiarAuto(st, on) {
  const r = await pedir({
    titulo: on ? "Encender entrega automática" : "Apagar entrega automática",
    texto: on ? "Los pedidos de todos los juegos enlazados con LvlKey se recargarán solos al comprarse, gastando tu saldo USDT de LvlKey."
              : "Los pedidos volverán a quedar en cola para que los entregues tú.",
    boton: on ? "Encender" : "Apagar", peligro: !on });
  if (!r) return;
  try { await rpc("set_provider_settings", { p_auto: on, p_cap: st.daily_credit_cap, p_low: st.low_credit_alert }); toast(on ? "Automático encendido" : "Automático apagado"); ir("pedidos"); }
  catch (e) { toast(traducirError(e.message)); }
}
async function cambiarTope(st) {
  const r = await pedir({ titulo: "Tope diario", texto: "Máximo de USDT que se pueden gastar en automático cada día.", monto: st.daily_credit_cap, montoEtiqueta: "USDT por día", boton: "Guardar" });
  if (!r) return;
  try { await rpc("set_provider_settings", { p_auto: st.auto_enabled, p_cap: Math.round(r.monto), p_low: st.low_credit_alert }); toast("Tope guardado"); ir("pedidos"); }
  catch (e) { toast(traducirError(e.message)); }
}
async function enviarProv(x) {
  const r = await pedir({ titulo: "Enviar al proveedor", texto: "Se recargará " + x.product_name + " al ID " + x.player_id + " y se gastará saldo USDT de LvlKey. Esto no se puede deshacer.", boton: "Enviar" });
  if (!r) return;
  try {
    const j = await api("/functions/v1/provider-recharge", { method: "POST", body: { order_id: x.id, manual: true } });
    toast(j && j.sent ? (MSG_RESULTADO[j.outcome] || "Enviado.") : (MSG_RAZON[j && j.reason] || "No se pudo enviar."));
  } catch (e) { toast(traducirError(e.message)); }
  ir("pedidos");
}
async function procesar(x) {
  try { await rpc("set_order_status", { p_order_id: x.id, p_status: "procesando", p_note: null }); toast("Pedido marcado como en proceso"); ir("pedidos"); }
  catch (e) { toast(traducirError(e.message)); }
}
async function entregar(x) {
  const r = await pedir({ titulo: "Marcar como entregado", texto: "Confirma que ya recargaste «" + x.product_name + "» al ID " + x.player_id + " dentro del juego.", boton: "Sí, ya lo entregué", notaEtiqueta: "Nota para el cliente (opcional)" });
  if (!r) return;
  try { await rpc("set_order_status", { p_order_id: x.id, p_status: "completado", p_note: r.nota || null }); toast("Pedido entregado"); ir("pedidos"); }
  catch (e) { toast(traducirError(e.message)); }
}
async function reembolsar(x) {
  const r = await pedir({ titulo: "Reembolsar pedido", texto: "Se devolverán " + cup(x.price_cup) + " al saldo del cliente. No se puede deshacer.", boton: "Reembolsar", peligro: true, notaObligatoria: true, notaEtiqueta: "Motivo (el cliente lo verá)" });
  if (!r) return;
  try { await rpc("refund_order", { p_order_id: x.id, p_note: r.nota }); toast("Pedido reembolsado"); ir("pedidos"); }
  catch (e) { toast(traducirError(e.message)); }
}

/* ===== Recargas de saldo ===== */
let fDep = "pend";
const FILTROS_DEP = { pend: "Por revisar", hist: "Historial" };
async function recargas(mi) {
  const q = fDep === "pend" ? "status=eq.pendiente&order=created_at.asc" : "status=in.(aprobado,rechazado)&order=created_at.desc";
  const d = await api("/rest/v1/deposits?select=id,user_id,declared_amount,credited_cup,tx_reference,status,review_note,created_at,payment_methods(name,currency,rate_to_cup)&" + q + "&limit=50");
  const pf = await perfiles(d.map(x => x.user_id));
  pintar(mi, [
    pills(FILTROS_DEP, fDep, k => { fDep = k; ir("recargas"); }),
    h("p", { class: "hint" }, fDep === "pend"
      ? (d.length ? "Antes de aprobar, comprueba en tu cuenta de pago que el dinero llegó de verdad." : "No hay recargas por revisar.")
      : "Últimas " + d.length + " recargas revisadas."),
    h("ul", { class: "rows" }, d.map(x => tarjetaRecarga(x, pf)))
  ]);
}
function tarjetaRecarga(x, pf) {
  const m = x.payment_methods || {}, p = pf[x.user_id];
  const sugerido = Math.round(x.declared_amount * (m.rate_to_cup || 1) * 100) / 100;
  const acc = x.status === "pendiente" ? [
    h("button", { class: "btn btn-ok btn-sm", type: "button", onclick: () => aprobar(x, m, sugerido) }, "Aprobar"),
    h("button", { class: "btn btn-bad btn-sm", type: "button", onclick: () => rechazar(x) }, "Rechazar")] : [];
  return h("li", { class: "rc" },
    h("div", { class: "rc-head" }, h("strong", null, fmt(x.declared_amount) + " " + (m.currency || "") + " · " + (m.name || "")), h("span", { class: "badge " + x.status }, ETQ[x.status] || x.status)),
    h("div", { class: "idbox" }, h("span", { class: "muted" }, "Referencia"), h("code", null, x.tx_reference), h("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: () => copiar(x.tx_reference) }, "Copiar")),
    h("div", { class: "kv" }, h("span", null, "Cliente: ", h("b", null, nombre(p))), enlacesContacto(p), h("span", null, fecha(x.created_at))),
    x.status === "pendiente" ? h("div", { class: "kv" }, h("span", null, "Equivale a unos ", h("b", null, cup(sugerido)))) : null,
    x.credited_cup != null ? h("div", { class: "kv" }, h("span", null, "Acreditado: ", h("b", null, cup(x.credited_cup)))) : null,
    x.review_note ? h("div", { class: "kv" }, h("span", null, "Nota: ", h("b", null, x.review_note))) : null,
    acc.length ? h("div", { class: "rc-actions" }, acc) : null);
}
async function aprobar(x, m, sugerido) {
  const r = await pedir({ titulo: "Aprobar recarga", texto: "Se sumará este monto al saldo del cliente. Puedes corregirlo si el pago real fue distinto.", monto: sugerido, montoEtiqueta: "CUP a acreditar", boton: "Acreditar saldo", notaEtiqueta: "Nota (opcional)" });
  if (!r) return;
  try { await rpc("approve_deposit", { p_deposit_id: x.id, p_credited_cup: r.monto }); toast("Saldo acreditado"); ir("recargas"); }
  catch (e) { toast(traducirError(e.message)); }
}
async function rechazar(x) {
  const r = await pedir({ titulo: "Rechazar recarga", texto: "El cliente verá el motivo.", boton: "Rechazar", peligro: true, notaObligatoria: true, notaEtiqueta: "Motivo" });
  if (!r) return;
  try { await rpc("reject_deposit", { p_deposit_id: x.id, p_note: r.nota }); toast("Recarga rechazada"); ir("recargas"); }
  catch (e) { toast(traducirError(e.message)); }
}

/* ===== Leads (solo admin) ===== */
const cel = v => { v = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
function descargarCSV(filas) {
  const lineas = [["correo", "nombre", "fecha_consentimiento"].join(",")].concat(filas.map(x => [cel(x.email), cel(x.display_name), cel(x.consent_at)].join(",")));
  const blob = new Blob(["\ufeff" + lineas.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = h("a", { href: URL.createObjectURL(blob), download: "leads-diamond-cub-" + new Date().toISOString().slice(0, 10) + ".csv" });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function leads(mi) {
  const l = await api("/rest/v1/leads?select=email,display_name,marketing_consent,consent_at,unsubscribed_at,created_at&order=created_at.desc&limit=1000");
  const ok = l.filter(x => x.marketing_consent && !x.unsubscribed_at);
  const est = x => x.unsubscribed_at ? ["De baja", "rechazado"] : x.marketing_consent ? ["Acepta ofertas", "aprobado"] : ["Sin ofertas", "pendiente"];
  pintar(mi, [
    h("div", { class: "stat" }, h("div", null, h("strong", null, l.length), "Cuentas registradas"), h("div", null, h("strong", null, ok.length), "Aceptaron ofertas")),
    h("div", { class: "toolbar" },
      h("button", { class: "btn btn-sm", type: "button", disabled: ok.length ? null : true, onclick: () => descargarCSV(ok) }, "Descargar CSV"),
      h("button", { class: "btn btn-ghost btn-sm", type: "button", disabled: ok.length ? null : true, onclick: () => copiar(ok.map(x => x.email).join(", ")) }, "Copiar correos")),
    h("p", { class: "hint" }, "El CSV incluye solo a quienes marcaron la casilla de ofertas y no se dieron de baja. Úsalo en una herramienta de email marketing que ponga un enlace para darse de baja en cada mensaje."),
    l.length >= 1000 ? h("p", { class: "msg" }, "Se muestran las 1000 cuentas más recientes. Avísame cuando llegues a ese número y añadimos páginas.") : null,
    h("ul", { class: "list" }, l.slice(0, 30).map(x => { const e = est(x);
      return h("li", null, h("span", { class: "t" }, x.email), h("span", { class: "badge " + e[1] }, e[0]), h("span", { class: "s" }, (x.display_name || "Sin nombre") + " · " + fecha(x.created_at))); }))
  ]);
}

/* ===== Catálogo (solo admin) ===== */
const rutaImagenOk = v => !v || /^(https:\/\/|\.?\/?img\/)/.test(v);
function campo(id, etiqueta, input, completo) { return h("div", { class: "field" + (completo ? " full" : "") }, h("label", { for: id }, etiqueta), input); }
async function catalogo(mi) {
  const g = await api("/rest/v1/games?select=id,name,image_url,active,sort_order,products(id,name,price_cup,promo_price_cup,active,sort_order,is_demo)&order=sort_order.asc");
  pintar(mi, [h("p", { class: "hint" }, "Aquí cambias precios, ofertas y qué se muestra en la tienda. Al guardar un paquete se quita su marca de «demo»."), ...g.map(tarjetaJuego)]);
}
function tarjetaJuego(g) {
  const img = h("input", { id: "gi-" + g.id, type: "text", value: g.image_url || "", placeholder: "img/free-fire.webp", maxlength: "300", autocomplete: "off" });
  const act = h("input", { type: "checkbox", id: "ga-" + g.id }); act.checked = !!g.active;
  const msg = h("p", { class: "msg", hidden: true });
  const guardar = h("button", { class: "btn btn-sm", type: "button", onclick: async () => {
    if (!rutaImagenOk(img.value.trim())) return setMsg(msg, "La imagen debe empezar con img/ o con https://");
    try { await patch("games", g.id, { image_url: img.value.trim() || null, active: act.checked }); setMsg(msg, "Juego guardado.", true); }
    catch (e) { setMsg(msg, traducirError(e.message)); } } }, "Guardar juego");
  const prods = (g.products || []).sort((a, b) => a.sort_order - b.sort_order || a.price_cup - b.price_cup);
  return h("section", { class: "game-card" },
    h("h3", null, g.name),
    campo("gi-" + g.id, "Imagen del juego (ruta como img/archivo.webp o enlace https)", img, true),
    h("label", { class: "check" }, act, h("span", null, "Visible en la tienda")),
    h("div", { class: "rc-actions" }, guardar), msg,
    prods.map(filaProducto),
    formNuevoProducto(g, prods));
}
function leerPrecios(nombreEl, precioEl, promoEl) {
  const n = nombreEl.value.trim(), p = parseFloat(precioEl.value), pr = promoEl.value.trim() === "" ? null : parseFloat(promoEl.value);
  if (n.length < 2) return { error: "Escribe el nombre del paquete (ej. 110 Diamantes)." };
  if (!(p > 0)) return { error: "El precio debe ser mayor que cero." };
  if (pr !== null && !(pr > 0 && pr < p)) return { error: "El precio de oferta debe ser menor que el precio normal." };
  return { n, p, pr };
}
function filaProducto(p) {
  const n = h("input", { id: "pn-" + p.id, type: "text", value: p.name, maxlength: "60" });
  const pc = h("input", { id: "pp-" + p.id, type: "number", inputmode: "decimal", min: "0", step: "any", value: p.price_cup });
  const po = h("input", { id: "po-" + p.id, type: "number", inputmode: "decimal", min: "0", step: "any", value: p.promo_price_cup == null ? "" : p.promo_price_cup });
  const ac = h("input", { type: "checkbox" }); ac.checked = !!p.active;
  const msg = h("p", { class: "msg full", hidden: true, style: "grid-column:1/-1" });
  const gb = h("button", { class: "btn btn-sm", type: "button", onclick: async () => {
    const v = leerPrecios(n, pc, po); if (v.error) return setMsg(msg, v.error);
    try { await patch("products", p.id, { name: v.n, price_cup: v.p, promo_price_cup: v.pr, active: ac.checked, is_demo: false }); setMsg(msg, "Paquete guardado.", true); }
    catch (e) { setMsg(msg, traducirError(e.message)); } } }, "Guardar");
  return h("div", { class: "pk" },
    campo("pn-" + p.id, "Nombre del paquete", n, true), campo("pp-" + p.id, "Precio (CUP)", pc), campo("po-" + p.id, "Oferta (CUP, opcional)", po),
    h("label", { class: "check" }, ac, h("span", null, "Visible")), gb, msg);
}
function formNuevoProducto(g, prods) {
  const n = h("input", { id: "nn-" + g.id, type: "text", placeholder: "110 Diamantes", maxlength: "60" });
  const pc = h("input", { id: "np-" + g.id, type: "number", inputmode: "decimal", min: "0", step: "any" });
  const po = h("input", { id: "no-" + g.id, type: "number", inputmode: "decimal", min: "0", step: "any" });
  const msg = h("p", { class: "msg", hidden: true, style: "grid-column:1/-1" });
  const ad = h("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: async () => {
    const v = leerPrecios(n, pc, po); if (v.error) return setMsg(msg, v.error);
    const orden = prods.reduce((m, x) => Math.max(m, x.sort_order || 0), 0) + 1;
    try {
      await api("/rest/v1/products", { method: "POST", prefer: "return=minimal", body: { game_id: g.id, name: v.n, price_cup: v.p, promo_price_cup: v.pr, sort_order: orden, active: true, is_demo: false } });
      toast("Paquete añadido"); ir("catalogo");
    } catch (e) { setMsg(msg, traducirError(e.message)); } } }, "Añadir paquete");
  return h("div", { class: "pk" }, h("strong", { style: "grid-column:1/-1" }, "Añadir un paquete nuevo"),
    campo("nn-" + g.id, "Nombre", n, true), campo("np-" + g.id, "Precio (CUP)", pc), campo("no-" + g.id, "Oferta (CUP, opcional)", po), ad, msg);
}

window.DCAdmin = { abrir };
})();
