/* Diamond CUB · js/main.js · JS clásico en una IIFE, sin dependencias.
   Habla con Supabase por HTTP (fetch). Solo la clave PÚBLICA va aquí; la seguridad real
   la dan las reglas por usuario (RLS) y las funciones de la base de datos. */
(function () {
"use strict";

/* ===== Configuración (rellena solo lo que sea tuyo) ===== */
const CFG = {
  url: "https://gnqcackdgpbyyqsectrg.supabase.co",
  key: "sb_publishable_JeVMdYwJm1ymtEleMrRqbw_4y8dw3qS", // clave pública (publishable)
  telegram: "AleM3107",   // usuario de Telegram (sin @)
  whatsapp: "5356799321",   // código de país + número, solo dígitos
  consentVersion: "2026-12"
};

/* ===== Utilidades ===== */
const $ = (s, c) => (c || document).querySelector(s);
const $$ = (s, c) => [...(c || document).querySelectorAll(s)];
const safe = (fn, n) => { try { const r = fn(); if (r && r.catch) r.catch(e => console.warn("[" + n + "]", e)); } catch (e) { console.warn("[" + n + "]", e); } };
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
  del(k) { try { localStorage.removeItem(k); } catch (_) {} }
};
const ses = {
  get(k) { try { return sessionStorage.getItem(k); } catch (_) { return null; } },
  set(k, v) { try { sessionStorage.setItem(k, v); } catch (_) {} },
  del(k) { try { sessionStorage.removeItem(k); } catch (_) {} }
};
// Miles con punto y decimales con coma, siempre (en "es" el 1100 salía sin punto y el 11000 con punto)
const sepEs = t => t.replace(/,/g, "§").replace(/\./g, ",").replace(/§/g, ".");
const fmt = n => sepEs(Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 }));
const fmtD = (n, d) => sepEs(Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })); // decimales fijos (7,20)
const cup = n => fmt(n) + " CUP"; // solo lo usa el panel de gestión
// En pantalla todo se muestra en CRÉDITOS: 1 crédito = 1100 unidades internas (así 110 💎 = 1, 341 = 3, 572 = 5, 1166 = 10, 2398 = 20, 6160 = 50)
const CREDITO = 1100;
const cr = n => fmt(Number(n || 0) / CREDITO);
// "1 crédito", "3 créditos", "0,5 créditos": la palabra va siempre junto al número
const palabraCr = v => (v === 1 ? "crédito" : "créditos");
const credN = v => fmt(v) + " " + palabraCr(v);           // v ya está en créditos
const credTxt = n => credN(Number(n || 0) / CREDITO);     // n en unidades internas (price_cup)
const ico = html => { const t = document.createElement("template"); t.innerHTML = html; return t.content.firstChild; }; // solo con textos fijos del código
const fecha = s => { try { return new Date(s).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" }); } catch (_) { return ""; } };
// Crea nodos sin innerHTML: todo texto entra como texto (evita XSS con datos de la base).
const h = (tag, attrs, ...kids) => {
  const e = document.createElement(tag);
  for (const k in (attrs || {})) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  kids.flat().forEach(c => { if (c == null || c === false) return; e.append(c.nodeType ? c : document.createTextNode(String(c))); });
  return e;
};
const clear = el => { while (el.firstChild) el.removeChild(el.firstChild); };
let toastT = 0;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("on");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 3600);
}
function setMsg(el, msg, ok) {
  if (!msg) { el.hidden = true; el.textContent = ""; return; }
  el.hidden = false; el.textContent = msg; el.classList.toggle("ok", !!ok);
}
function amountParts(name) {
  const m = /^\s*([\d][\d.,]*)\s*(.*)$/.exec(name || "");
  return m ? { amt: m[1], unit: m[2] || "" } : { amt: name || "", unit: "" };
}

/* ===== HTTP + sesión ===== */
let S = null; // { access, refresh, exp, user }
function loadSession() { try { S = JSON.parse(store.get("dc_session") || "null"); } catch (_) { S = null; } }
function saveSession() { if (S) store.set("dc_session", JSON.stringify(S)); else store.del("dc_session"); }

async function raw(path, o) {
  o = o || {};
  const hd = { apikey: CFG.key };
  if (o.token) hd.Authorization = "Bearer " + o.token;
  if (o.body) hd["Content-Type"] = "application/json";
  if (o.prefer) hd.Prefer = o.prefer;
  const r = await fetch(CFG.url + path, { method: o.method || "GET", headers: hd, body: o.body ? JSON.stringify(o.body) : undefined });
  const t = await r.text(); let j = null;
  if (t) { try { j = JSON.parse(t); } catch (_) { j = t; } }
  if (!r.ok) {
    const e = new Error((j && (j.message || j.msg || j.error_description || j.error)) || ("Error " + r.status));
    e.status = r.status; throw e;
  }
  return j;
}
async function tokenValido() {
  if (!S) return null;
  if (S.exp - Date.now() > 60000) return S.access;
  try {
    const t = await raw("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: { refresh_token: S.refresh } });
    S = { access: t.access_token, refresh: t.refresh_token, exp: t.expires_at ? t.expires_at * 1000 : Date.now() + (t.expires_in || 3600) * 1000, user: t.user || S.user };
    saveSession(); return S.access;
  } catch (e) {
    if (e.status >= 400 && e.status < 500) cerrarLocal();
    return null;
  }
}
async function api(path, o) {
  o = o || {};
  if (o.auth !== false) { const t = await tokenValido(); if (t) o.token = t; }
  return raw(path, o);
}
const rpc = (fn, body) => api("/rest/v1/rpc/" + fn, { method: "POST", body: body || {} });
const uid = () => S && S.user && S.user.id;

function cerrarLocal() {
  S = null; saveSession(); render();
}
async function logout() {
  try { if (S) await raw("/auth/v1/logout", { method: "POST", token: S.access }); } catch (_) {}
  cerrarLocal(); go("inicio"); toast("Sesión cerrada");
}

/* Entrada con Google (flujo implícito: la sesión vuelve en el fragmento de la URL) */
function loginGoogle() {
  store.set("dc_consent_pending", $("#lg-consent").checked ? "1" : "0");
  guardarSeleccion();
  const back = location.origin + location.pathname;
  location.href = CFG.url + "/auth/v1/authorize?provider=google&redirect_to=" + encodeURIComponent(back);
}
async function absorberHash() {
  const hs = location.hash.slice(1);
  if (hs.indexOf("access_token=") < 0 && hs.indexOf("error") < 0) return false;
  const p = new URLSearchParams(hs);
  history.replaceState(null, "", location.pathname + location.search);
  if (p.get("error_description") || (p.get("error") && !p.get("access_token"))) {
    toast("No se pudo entrar: " + (p.get("error_description") || p.get("error")).replace(/\+/g, " "));
    return false;
  }
  if (!p.get("access_token")) return false;
  const exp = (+p.get("expires_at") || (Math.floor(Date.now() / 1000) + (+p.get("expires_in") || 3600))) * 1000;
  S = { access: p.get("access_token"), refresh: p.get("refresh_token"), exp, user: null };
  try { S.user = await raw("/auth/v1/user", { token: S.access }); } catch (_) { S = null; toast("No se pudo completar el acceso. Intenta de nuevo."); return false; }
  saveSession();
  return true;
}
async function loginPassword(email, pass) {
  const t = await raw("/auth/v1/token?grant_type=password", { method: "POST", body: { email, password: pass } });
  S = { access: t.access_token, refresh: t.refresh_token, exp: t.expires_at ? t.expires_at * 1000 : Date.now() + (t.expires_in || 3600) * 1000, user: t.user };
  saveSession();
}
// Registra al usuario como lead. Solo manda consentimiento = true si marcó la casilla; si no, no lo cambia.
async function registrarLead() {
  const c = store.get("dc_consent_pending"); store.del("dc_consent_pending");
  try { await rpc("registrar_lead", { p_consent: c === "1" ? true : null, p_version: CFG.consentVersion }); }
  catch (e) { console.warn("[lead]", e.message); }
}

/* ===== Movimiento (accesibilidad): respeta "reducir movimiento" y deja un botón de pausa ===== */
const sinMov = matchMedia("(prefers-reduced-motion: reduce)").matches;
let movPausado = false;

/* ===== Banner de novedades: se desliza con el dedo y avanza solo cada pocos segundos ===== */
function initBanner() {
  const box = $("#banner"), tr = $("#banner-track"), dots = $("#banner-dots"); if (!box || !tr || !dots) return;
  const slides = $$(".slide", tr);
  let idx = 0, timer = 0, tocando = false, encima = false, enfoque = false, hasta = 0;
  const ancho = () => tr.clientWidth || 1;
  const marcar = () => { $$(".dot", dots).forEach((d, i) => d.setAttribute("aria-current", i === idx ? "true" : "false")); slides.forEach((x, i) => x.classList.toggle("act", i === idx)); };
  const ir = i => { idx = (i + slides.length) % slides.length; hasta = Date.now() + 900; tr.scrollTo({ left: idx * ancho(), behavior: sinMov ? "auto" : "smooth" }); marcar(); };
  const parar = () => { clearInterval(timer); timer = 0; };
  const seguir = () => {
    parar();
    if (sinMov || movPausado || document.hidden || tocando || encima || enfoque || slides.length < 2) return;
    timer = setInterval(() => { if (tr.clientWidth) ir(idx + 1); }, 5500);
  };
  slides.forEach((s, i) => dots.append(h("button", { class: "dot", type: "button", "aria-label": "Ir a la diapositiva " + (i + 1), onclick: () => ir(i) })));
  marcar();
  tr.addEventListener("scroll", () => { if (Date.now() < hasta) return; const i = Math.round(tr.scrollLeft / ancho()); if (i !== idx) { idx = i; marcar(); } }, { passive: true });
  tr.addEventListener("touchstart", () => { tocando = true; parar(); }, { passive: true });
  ["touchend", "touchcancel"].forEach(ev => tr.addEventListener(ev, () => { tocando = false; seguir(); }, { passive: true }));
  box.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") { encima = true; parar(); } });
  box.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") { encima = false; seguir(); } });
  box.addEventListener("focusin", e => { let v = false; try { v = e.target.matches(":focus-visible"); } catch (_) {} if (v) { enfoque = true; parar(); } });
  box.addEventListener("focusout", () => { enfoque = false; seguir(); });
  box.addEventListener("click", e => {
    const b = e.target.closest("[data-ir]"); if (!b) return;
    const t = document.getElementById(b.dataset.ir); if (t) t.scrollIntoView({ block: "start" });
  });
  addEventListener("resize", () => tr.scrollTo({ left: idx * ancho(), behavior: "auto" }));
  document.addEventListener("visibilitychange", seguir);
  seguir();
}

/* ===== Carrusel de juegos: se mueve solo, se detiene al tocar o deslizar y sigue 2 s después ===== */
const carr = { box: null, W: 0, pos: 0, base: 2, visible: true, tocando: false, encima: false, enfoque: false, ultimo: 0, t0: 0, listo: false };
const VEL = 30, ESPERA = 2000; // píxeles por segundo · milisegundos sin tocar antes de seguir
function medirCarrusel() {
  const box = carr.box; if (!box) return;
  const a = box.querySelector(".game:not([data-clon])"), b = box.querySelector(".game[data-clon]");
  const W = (a && b) ? b.getBoundingClientRect().left - a.getBoundingClientRect().left : 0; // ancho de una vuelta completa
  if (W <= 0) { carr.W = 0; return; }
  const primera = !carr.W; carr.W = W;
  if (primera) { carr.pos = carr.base * W; box.scrollLeft = carr.pos; }
}
function carrusel() {
  const box = $("#games"); if (!box) return;
  carr.box = box; carr.W = 0; medirCarrusel();
  if (carr.listo) return; carr.listo = true;
  const poke = () => { carr.ultimo = performance.now(); };
  box.addEventListener("touchstart", () => { carr.tocando = true; poke(); }, { passive: true });
  ["touchend", "touchcancel"].forEach(ev => box.addEventListener(ev, () => { carr.tocando = false; poke(); }, { passive: true }));
  box.addEventListener("wheel", poke, { passive: true });
  box.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") carr.encima = true; });
  box.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") { carr.encima = false; poke(); } });
  box.addEventListener("focusin", e => { let v = false; try { v = e.target.matches(":focus-visible"); } catch (_) {} carr.enfoque = v; });
  box.addEventListener("focusout", () => { carr.enfoque = false; poke(); });
  // Si el movimiento no lo hicimos nosotros, lo hizo la persona: pausa y seguimos desde donde lo dejó.
  box.addEventListener("scroll", () => { if (Math.abs(box.scrollLeft - carr.pos) > 1.5) { carr.pos = box.scrollLeft; poke(); } }, { passive: true });
  if ("ResizeObserver" in window) new ResizeObserver(medirCarrusel).observe(box); else addEventListener("resize", medirCarrusel);
  if ("IntersectionObserver" in window) { carr.visible = false; new IntersectionObserver(es => { carr.visible = es[0].isIntersecting; }).observe(box); }
  if (!sinMov) requestAnimationFrame(function paso(ts) {
    requestAnimationFrame(paso);
    const dt = Math.min(ts - carr.t0, 64); carr.t0 = ts;
    if (!carr.W || !carr.visible || movPausado || document.hidden || carr.tocando || carr.encima || carr.enfoque || ts - carr.ultimo < ESPERA || !box.clientWidth) return;
    carr.pos += VEL * dt / 1000;
    const ini = carr.base * carr.W, fin = ini + carr.W; // la vuelta se normaliza dentro de una sola repetición
    while (carr.pos >= fin) carr.pos -= carr.W;
    while (carr.pos < ini) carr.pos += carr.W;
    box.scrollLeft = carr.pos;
  });
}

/* ===== Catálogo ===== */
let games = [], selGame = null, selPack = null;
const precio = p => (p.promo_price_cup != null && (!p.promo_ends_at || new Date(p.promo_ends_at) > new Date())) ? +p.promo_price_cup : +p.price_cup;
const enPromo = p => precio(p) < +p.price_cup;

async function cargarCatalogo() {
  const box = $("#games"), msg = $("#games-msg");
  try {
    const g = await api("/rest/v1/games?select=id,slug,name,id_label,zone_label,id_regex,server_options,image_url,products(id,name,price_cup,promo_price_cup,promo_ends_at,sort_order)&order=sort_order.asc", { auth: false });
    g.forEach(x => x.products = (x.products || []).sort((a, b) => a.sort_order - b.sort_order || a.price_cup - b.price_cup));
    games = g; store.set("dc_catalogo", JSON.stringify(g)); setMsg(msg, "");
  } catch (e) {
    const c = store.get("dc_catalogo");
    if (c) { try { games = JSON.parse(c); setMsg(msg, "Sin conexión: mostramos el último catálogo guardado. Los precios pueden haber cambiado."); } catch (_) { games = []; } }
    else { games = []; setMsg(msg, "No pudimos cargar los juegos. Revisa tu conexión e intenta de nuevo."); }
  }
  box.setAttribute("aria-busy", "false");
  renderJuegos();
  const pend = ses.get("dc_pending"); ses.del("dc_pending");
  if (pend) { try { restaurarSeleccion(JSON.parse(pend)); } catch (_) {} }
}
function renderJuegos() {
  const box = $("#games"); clear(box);
  if (!games.length) { box.append(h("button", { class: "btn btn-ghost", type: "button", onclick: cargarCatalogo }, "Reintentar")); return; }
  // Para que el carrusel dé la vuelta sin saltos se repiten las tarjetas; las copias no se leen ni se enfocan.
  const copias = (sinMov || games.length < 2) ? 1 : (games.length >= 8 ? 3 : Math.max(6, Math.ceil(2200 / (games.length * 160))));
  const tarjeta = (g, clon) => h("button", { class: "game", type: "button", "aria-pressed": selGame && selGame.id === g.id ? "true" : "false", "data-id": g.id,
      "data-clon": clon ? "1" : null, "aria-hidden": clon ? "true" : null, tabindex: clon ? "-1" : null, onclick: () => elegirJuego(g.id) },
    g.image_url ? h("img", { src: g.image_url, alt: "", decoding: "async", width: "600", height: "600", onerror: ev => ev.target.remove() }) : null,
    h("span", null, g.name));
  for (let k = 0; k < copias; k++) games.forEach(g => box.append(tarjeta(g, k > 0)));
  carr.base = copias >= 6 ? 2 : 1;
  carrusel();
}
function elegirJuego(id) {
  const g = games.find(x => x.id === id); if (!g) return;
  selGame = g; selPack = null;
  $$("#games .game").forEach(b => b.setAttribute("aria-pressed", b.dataset.id === id ? "true" : "false"));
  $("#player-id-label").textContent = g.id_label || "ID de jugador";
  const opts = (g.server_options || []).filter(Boolean), sel = $("#server");
  clear(sel); opts.forEach(o => sel.append(h("option", { value: o }, o)));
  $("#server-wrap").hidden = opts.length < 2;
  $("#zone-wrap").hidden = !g.zone_label; $("#zone").value = "";
  if (g.zone_label) $("#zone-label").textContent = g.zone_label;
  $("#step-id").hidden = false; $("#step-pack").hidden = false;
  renderPacks(); actualizarBuybar();
}
function renderPacks() {
  const box = $("#packs"); clear(box);
  if (!selGame.products.length) { box.append(h("p", { class: "empty" }, "Este juego aún no tiene paquetes disponibles.")); return; }
  selGame.products.forEach((p, i) => {
    const { amt, unit } = amountParts(p.name), t = Math.min(i, 3);
    const b = h("button", { class: "pack t" + t, type: "button", "aria-pressed": selPack && selPack.id === p.id ? "true" : "false", "data-id": p.id, onclick: () => elegirPack(p.id) },
      enPromo(p) ? h("span", { class: "promo" }, "Oferta") : null,
      h("span", { class: "amt" }, amt),
      h("span", { class: "unit" }, unit),
      h("span", { class: "price" }, enPromo(p) ? h("s", null, cr(p.price_cup)) : null,
        h("b", { class: "pn" }, cr(precio(p))), h("span", { class: "pu" }, " " + palabraCr(precio(p) / CREDITO))));
    box.append(b);
  });
}
function elegirPack(id) {
  selPack = selGame.products.find(p => p.id === id) || null;
  $$("#packs .pack").forEach(b => {
    const on = b.dataset.id === id; b.setAttribute("aria-pressed", on ? "true" : "false");
    b.classList.remove("glint"); if (on) { void b.offsetWidth; b.classList.add("glint"); const r = b.getBoundingClientRect(); chispas(r.left + r.width / 2, r.top + r.height / 2); }
  });
  actualizarBuybar();
}
const idValido = () => {
  const v = $("#player-id").value.trim();
  if (selGame && selGame.id_regex) { try { return new RegExp(selGame.id_regex).test(v); } catch (_) {} }
  return v.length >= 3 && v.length <= 40;
};
const zonaValida = () => !selGame || !selGame.zone_label || /^[0-9]{1,10}$/.test($("#zone").value.trim());
function actualizarBuybar() {
  const bar = $("#buybar");
  if (!selGame || !selPack) { bar.hidden = true; return; }
  bar.hidden = false;
  $("#buy-game").textContent = selGame.name;
  $("#buy-pack").textContent = selPack.name + " · " + credTxt(precio(selPack));
  $("#btn-buy").disabled = false;
}
function guardarSeleccion() {
  if (!selGame) return;
  ses.set("dc_pending", JSON.stringify({ g: selGame.id, p: selPack && selPack.id, pid: $("#player-id").value, sv: $("#server").value, zn: $("#zone").value }));
}
function restaurarSeleccion(o) {
  if (!o || !o.g) return;
  elegirJuego(o.g);
  if (o.pid) $("#player-id").value = o.pid;
  if (o.sv) $("#server").value = o.sv;
  if (o.zn) $("#zone").value = o.zn;
  if (o.p) elegirPack(o.p);
}

/* ===== Compra ===== */
function iniciarCompra() {
  if (!selGame || !selPack) return;
  const idEl = $("#player-id");
  if (!idValido()) {
    idEl.setAttribute("aria-invalid", "true"); idEl.focus(); toast("Revisa tu " + (selGame.id_label || "ID") + ": " + (selGame.id_regex ? "solo números." : "entre 3 y 40 caracteres."));
    $("#step-id").scrollIntoView({ block: "center", behavior: "smooth" }); return;
  }
  idEl.removeAttribute("aria-invalid");
  if (!zonaValida()) { $("#zone").setAttribute("aria-invalid", "true"); $("#zone").focus(); toast("Escribe el " + (selGame.zone_label || "ID de servidor") + " (solo números)."); return; }
  $("#zone").removeAttribute("aria-invalid");
  if (!S) { guardarSeleccion(); abrirLogin(); return; }
  abrirConfirmacion();
}
async function abrirConfirmacion() {
  const dl = $("#confirm-sum"); clear(dl);
  const saldo = await cargarSaldo();
  const precioP = precio(selPack), falta = saldo != null && saldo < precioP;
  [["Juego", selGame.name], [selGame.id_label || "ID", $("#player-id").value.trim()],
   selGame.server_options && selGame.server_options.length > 1 ? ["Servidor", $("#server").value] : null,
   selGame.zone_label ? [selGame.zone_label, $("#zone").value.trim()] : null,
   ["Paquete", selPack.name], ["Precio", credTxt(precioP)], ["Tu saldo", saldo == null ? "…" : credTxt(saldo)]]
    .filter(Boolean).forEach(([k, v]) => dl.append(h("dt", null, k), h("dd", null, v)));
  const m = $("#confirm-msg");
  setMsg(m, falta ? "Te faltan " + credTxt(precioP - saldo) + " para esta compra. Recarga tu saldo y vuelve." : "");
  $("#btn-topup").hidden = !falta; $("#btn-confirm").hidden = !!falta;
  $("#btn-confirm").disabled = false;
  $("#dlg-confirm").showModal();
}
/* Entrega automática (Free Fire, paquetes habilitados). Si no aplica o falla, el pedido queda en cola para entregarlo a mano. */
function enviarAlProveedor(orderId) {
  if (!orderId) return;
  tokenValido().then(t => {
    if (!t) return null;
    return fetch(CFG.url + "/functions/v1/provider-recharge", {
      method: "POST",
      headers: { apikey: CFG.key, Authorization: "Bearer " + t, "Content-Type": "application/json" },
      body: JSON.stringify({ order_id: orderId })
    });
  }).then(() => { if (S && vista === "pedidos") cargarPedidos(); }).catch(() => {});
}
async function confirmarCompra() {
  const btn = $("#btn-confirm"); btn.disabled = true; setMsg($("#confirm-msg"), "");
  try {
    const pedidoId = await rpc("create_order", { p_product_id: selPack.id, p_player_id: $("#player-id").value.trim(), p_server: selGame.zone_label ? $("#zone").value.trim() : ((selGame.server_options || []).length > 1 ? $("#server").value : ((selGame.server_options || [])[0] || null)) });
    enviarAlProveedor(pedidoId);
    $("#dlg-confirm").close(); toast("Pedido creado. Sigue su estado en Pedidos."); chispas(innerWidth / 2, innerHeight * 0.55, 16);
    selPack = null; $$("#packs .pack").forEach(b => b.setAttribute("aria-pressed", "false")); actualizarBuybar();
    cargarSaldo(); go("pedidos");
  } catch (e) {
    btn.disabled = false; setMsg($("#confirm-msg"), traducirError(e.message));
  }
}
function traducirError(m) {
  m = String(m || "");
  if (/insuficiente/i.test(m)) return "Saldo insuficiente. Recarga tu saldo en Wallet.";
  if (/suspend/i.test(m)) return "Tu cuenta está suspendida. Escríbenos para revisarla.";
  if (/JWT|expired|No autenticado/i.test(m)) return "Tu sesión expiró. Vuelve a entrar.";
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return "No hay conexión. Intenta de nuevo cuando tengas internet.";
  return m || "No se pudo completar. Intenta de nuevo.";
}

/* ===== Saldo, Wallet ===== */
async function cargarSaldo() {
  if (!S || !uid()) return null;
  try {
    const r = await api("/rest/v1/wallets?select=available,held&user_id=eq." + uid());
    const w = (r && r[0]) || { available: 0, held: 0 };
    contarA($("#saldo-top"), +w.available / CREDITO);
    contarA($("#wal-available"), +w.available / CREDITO); $("#wal-held").textContent = cr(w.held);
    return +w.available;
  } catch (e) { $("#saldo-top").textContent = "—"; return null; }
}
let methods = [], selMethod = null;
async function cargarWallet() {
  if (!S) return;
  cargarSaldo();
  try {
    if (!methods.length) methods = await api("/rest/v1/payment_methods?select=id,code,name,currency,rate_to_cup,min_amount,pay_to,instructions&enabled=eq.true&order=sort_order.asc");
    renderMetodos();
  } catch (e) { setMsg($("#dep-msg"), traducirError(e.message)); }
  try {
    const d = await api("/rest/v1/deposits?select=id,declared_amount,credited_cup,status,review_note,created_at,payment_methods(name,currency)&order=created_at.desc&limit=10");
    const ul = $("#list-deposits"); clear(ul);
    if (!d.length) ul.append(h("li", { class: "empty" }, "Aún no has enviado recargas."));
    d.forEach(x => ul.append(h("li", null,
      h("span", { class: "t" }, fmt(x.declared_amount) + " " + ((x.payment_methods && x.payment_methods.currency) || "")),
      h("span", { class: "badge " + x.status }, ({ pendiente: "En revisión", aprobado: "Acreditada", rechazado: "Rechazada" })[x.status] || x.status),
      h("span", { class: "s" }, ((x.payment_methods && x.payment_methods.name) || "") + " · " + fecha(x.created_at) + (x.review_note ? " · " + x.review_note : "")))));
  } catch (_) {}
  try {
    const t = await api("/rest/v1/wallet_transactions?select=type,amount,balance_after,note,created_at&order=created_at.desc&limit=20");
    const ul = $("#list-tx"); clear(ul);
    if (!t.length) ul.append(h("li", { class: "empty" }, "Todavía no hay movimientos."));
    const nombre = { deposito: "Recarga", compra: "Compra", reembolso: "Reembolso", ajuste: "Ajuste" };
    t.forEach(x => ul.append(h("li", null,
      h("span", { class: "t" }, nombre[x.type] || x.type),
      h("span", { class: "v " + (x.amount > 0 ? "pos" : "neg") }, (x.amount > 0 ? "+" : "") + cr(x.amount)),
      h("span", { class: "s" }, fecha(x.created_at) + (x.note ? " · " + x.note : "")),
      h("span", { class: "s", style: "text-align:right" }, "Saldo " + cr(x.balance_after)))));
  } catch (_) {}
}
function renderMetodos() {
  const box = $("#methods"); [...box.children].forEach(c => { if (c.tagName !== "LEGEND") c.remove(); });
  methods.forEach(m => box.append(h("button", { class: "method", type: "button", "aria-pressed": selMethod && selMethod.id === m.id ? "true" : "false", onclick: () => elegirMetodo(m.id) },
    h("span", null, m.name), h("span", { class: "muted" }, m.currency))));
}
/* Copiar al portapapeles (con plan B para navegadores viejos) */
async function copiar(txt) {
  try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(txt); return true; } } catch (_) {}
  try {
    const t = h("textarea", { readonly: "", "aria-hidden": "true", style: "position:fixed;top:0;left:0;opacity:0" }); t.value = txt;
    document.body.append(t); t.select(); t.setSelectionRange(0, txt.length);
    const ok = document.execCommand("copy"); t.remove(); return ok;
  } catch (_) { return false; }
}
const IC_COPIAR = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>';
const IC_OK = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
// Detecta enlaces, direcciones de billetera, números de tarjeta y teléfonos dentro de un texto
const RE_COPIA = /(https:\/\/[^\s]+)|(0x[a-fA-F0-9]{40})|(\b\d{4}[ -]\d{4}[ -]\d{4}[ -]\d{4}\b|\b\d{16}\b)|((?:\+\d{1,3}[ -]?)?\b\d{8,10}\b)/g;
function botonCopiar(valor, etiqueta, grande) {
  const b = h("button", { class: "btn btn-sm cp-btn" + (grande ? "" : " cp-mini"), type: "button", "aria-label": "Copiar " + etiqueta + " " + valor });
  const poner = (ok) => { clear(b); b.append(ico(ok ? IC_OK : IC_COPIAR), h("span", null, ok ? "¡Copiado!" : "Copiar")); b.classList.toggle("btn-ok", ok); };
  poner(false);
  b.addEventListener("click", async () => {
    const ok = await copiar(valor);
    if (!ok) { toast("No se pudo copiar. Mantén pulsado el texto para copiarlo."); return; }
    poner(true); toast("Copiado: " + etiqueta);
    clearTimeout(b._t); b._t = setTimeout(() => poner(false), 1800);
  });
  return b;
}
// Convierte un texto en nodos: el texto normal queda igual y cada dato copiable lleva su botón
function conCopia(texto, grande) {
  const out = []; let i = 0, m; RE_COPIA.lastIndex = 0;
  while ((m = RE_COPIA.exec(texto))) {
    if (m.index > i) out.push(texto.slice(i, m.index));
    let valor = m[0], etiqueta = "dato", vista = m[0];
    if (m[1]) etiqueta = "enlace";
    else if (m[2]) etiqueta = "dirección";
    else if (m[3]) { etiqueta = "número de tarjeta"; valor = m[0].replace(/\D/g, ""); }
    else { etiqueta = "número de teléfono"; valor = m[0].replace(/\D/g, ""); if (/^53\d{8}$/.test(valor)) valor = valor.slice(2); }
    const dato = m[1] ? h("a", { href: m[0], target: "_blank", rel: "noopener noreferrer" }, vista) : h("code", null, vista);
    out.push(h("span", { class: grande ? "cp-main" : "cp-chip" }, h("span", { class: "val" }, dato), botonCopiar(valor, etiqueta, grande)));
    i = m.index + m[0].length;
  }
  if (i < texto.length) out.push(texto.slice(i));
  return out;
}
function elegirMetodo(id) {
  selMethod = methods.find(m => m.id === id);
  $$("#methods .method").forEach((b, i) => b.setAttribute("aria-pressed", methods[i].id === id ? "true" : "false"));
  const pi = $("#pay-info"); clear(pi); pi.hidden = false;
  const dest = selMethod.pay_to || "";
  pi.append(h("span", { class: "lbl" }, "Envía tu pago a:"));
  pi.append(h("div", { class: "cp-dest" }, dest ? conCopia(dest, true) : "Te lo indicaremos por soporte"));
  if (selMethod.instructions) pi.append(h("p", { class: "cp-txt" }, conCopia(selMethod.instructions, false)));
  if (+selMethod.rate_to_cup > 0) {
    const pc = Math.round(CREDITO / +selMethod.rate_to_cup * 100) / 100, q = precios.find(x => x.code === selMethod.code);
    pi.append(h("span", { class: "pr-hint" }, "Precio: 1 crédito = " + fmtD(pc, Number.isInteger(pc) ? 0 : 2) + " " + (q ? q.unit : selMethod.currency)));
  }
  if (+selMethod.min_amount > 0) pi.append(h("span", { class: "muted" }, "Mínimo: " + fmt(selMethod.min_amount) + " " + selMethod.currency));
  $("#dep-amount-label").textContent = "Monto que enviaste (" + selMethod.currency + ")";
  eqDeposito();
}
function eqDeposito() {
  const el = $("#dep-eq"), v = parseFloat($("#dep-amount").value);
  if (!selMethod || !(v > 0)) { el.hidden = true; return; }
  el.hidden = false; el.textContent = "Equivale a unos " + cr(v * selMethod.rate_to_cup) + " créditos (la cifra final la confirma el equipo al revisar).";
}
async function enviarDeposito(ev) {
  ev.preventDefault(); const m = $("#dep-msg"); setMsg(m, "");
  const amount = parseFloat($("#dep-amount").value), ref = $("#dep-ref").value.trim();
  if (!selMethod) return setMsg(m, "Elige un método de pago.");
  if (!(amount > 0)) return setMsg(m, "Escribe el monto que enviaste.");
  if (amount < +selMethod.min_amount) return setMsg(m, "El mínimo para este método es " + fmt(selMethod.min_amount) + " " + selMethod.currency + ".");
  if (ref.length < 4) return setMsg(m, "Escribe la referencia de la transacción (mínimo 4 caracteres).");
  const btn = $("#dep-submit"); btn.disabled = true;
  try {
    await api("/rest/v1/deposits", { method: "POST", prefer: "return=minimal", body: { user_id: uid(), method_id: selMethod.id, declared_amount: amount, tx_reference: ref } });
    $("#dep-amount").value = ""; $("#dep-ref").value = ""; $("#dep-eq").hidden = true;
    setMsg(m, "Recarga enviada. La revisamos y se acredita en tu saldo.", true); cargarWallet();
  } catch (e) { setMsg(m, traducirError(e.message)); }
  btn.disabled = false;
}

/* ===== Pedidos ===== */
async function cargarPedidos() {
  if (!S) return;
  const ul = $("#list-orders");
  try {
    const o = await api("/rest/v1/orders?select=id,product_name,price_cup,player_id,server,status,operator_note,created_at&order=created_at.desc&limit=30");
    clear(ul);
    if (!o.length) ul.append(h("li", { class: "empty" }, "Todavía no tienes pedidos. Elige un juego en Inicio."));
    const et = { pendiente: "En cola", procesando: "Procesando", completado: "Entregado", reembolsado: "Reembolsado" };
    o.forEach(x => ul.append(h("li", null,
      h("span", { class: "t" }, x.product_name),
      h("span", { class: "badge " + x.status }, et[x.status] || x.status),
      h("span", { class: "s" }, "ID " + x.player_id + (x.server ? " · " + x.server : "") + " · " + cr(x.price_cup) + " · " + fecha(x.created_at) + (x.operator_note ? " · " + x.operator_note : "")))));
  } catch (e) { clear(ul); ul.append(h("li", { class: "empty" }, traducirError(e.message))); }
}

/* ===== Perfil ===== */
async function cargarPerfil() {
  if (!S) return;
  $("#perfil-email").textContent = (S.user && S.user.email) || "";
  try {
    const p = await api("/rest/v1/profiles?select=display_name,whatsapp,telegram&id=eq." + uid());
    const x = (p && p[0]) || {};
    $("#pf-name").value = x.display_name || ""; $("#pf-wa").value = x.whatsapp || ""; $("#pf-tg").value = x.telegram || "";
  } catch (_) {}
  try {
    const l = await api("/rest/v1/leads?select=marketing_consent&user_id=eq." + uid());
    $("#pf-consent").checked = !!(l && l[0] && l[0].marketing_consent);
  } catch (_) {}
}
async function guardarPerfil(ev) {
  ev.preventDefault(); const m = $("#pf-msg");
  try {
    await api("/rest/v1/profiles?id=eq." + uid(), { method: "PATCH", prefer: "return=minimal", body: {
      display_name: $("#pf-name").value.trim() || null, whatsapp: $("#pf-wa").value.trim() || null, telegram: $("#pf-tg").value.trim() || null } });
    setMsg(m, "Cambios guardados.", true);
  } catch (e) { setMsg(m, traducirError(e.message)); }
}
async function cambiarConsent() {
  const on = $("#pf-consent").checked;
  try { await rpc("registrar_lead", { p_consent: on, p_version: CFG.consentVersion }); toast(on ? "Listo: recibirás nuestras ofertas." : "Te diste de baja de las ofertas."); }
  catch (e) { $("#pf-consent").checked = !on; toast(traducirError(e.message)); }
}

/* ===== Rol y panel de gestión (se descarga solo si eres operador/admin) ===== */
let rol = null, adminPedido = false;
const esStaff = () => rol === "admin" || rol === "operador";
async function detectarRol() {
  try { const p = await api("/rest/v1/profiles?select=role&id=eq." + uid()); rol = (p && p[0] && p[0].role) || "cliente"; }
  catch (_) { rol = "cliente"; }
  $("#tab-admin").hidden = !esStaff(); posTab();
  if (vista === "admin") abrirAdmin();
}
function abrirAdmin() {
  if (!esStaff()) { if (rol !== null) go("inicio"); return; }
  if (window.DCAdmin) { window.DCAdmin.abrir(rol); return; }
  if (adminPedido) return;
  adminPedido = true;
  const sc = document.createElement("script");
  sc.src = "js/admin.js";
  sc.onload = () => window.DCAdmin && window.DCAdmin.abrir(rol);
  sc.onerror = () => { adminPedido = false; toast("No se pudo cargar el panel. Revisa tu conexión."); };
  document.head.appendChild(sc);
}
// Herramientas que comparte con js/admin.js
window.DC = { h, clear, $, $$, api, rpc, fmt, cup, fecha, toast, setMsg, traducirError };

/* ===== Precio del crédito y calculadora =====
   Los precios salen de la base de datos (función precios_credito). Si no responde, se usan estos valores de respaldo:
   cámbialos aquí si algún día cambian tus tasas y aún no has actualizado la base. */
const PRECIOS_BASE = [
  { code: "cup_transfer", label: "CUP (transferencia)", unit: "CUP", price: 1100 },
  { code: "usdt_bep20", label: "USDT", unit: "USDT", price: 0.85 },
  { code: "mobile_balance", label: "Saldo móvil", unit: "de saldo", price: 255 },
  { code: "mlc", label: "MLC", unit: "MLC", price: 7.2 },
  { code: "qvapay_qusd", label: "QvaPay", unit: "QUSD", price: 1.2 }
];
let precios = PRECIOS_BASE.map(x => Object.assign({}, x)), pSel = 0, ultimoCalc = "cred";
const dPrecio = p => (Number.isInteger(p.price) ? 0 : 2);
const r2 = x => Math.round(x * 100) / 100;
const fmtM = (m, p) => (dPrecio(p) === 0 ? fmt(m) : fmtD(m, 2)); // monto: 11.000 CUP · 8,50 USDT
async function cargarPrecios() {
  try {
    const r = await api("/rest/v1/rpc/precios_credito", { method: "POST", body: {}, auth: false });
    if (Array.isArray(r) && r.length) {
      const lista = r.filter(x => +x.price > 0).map(x => {
        const b = PRECIOS_BASE.find(y => y.code === x.code);
        return { code: x.code, label: b ? b.label : (x.name || x.code), unit: b ? b.unit : x.currency, price: +x.price };
      });
      if (lista.length) { const cod = precios[pSel] && precios[pSel].code; precios = lista; pSel = Math.max(0, precios.findIndex(x => x.code === cod)); }
    }
  } catch (_) { /* sin función o sin conexión: quedan los valores de respaldo */ }
  renderPrecios();
}
function renderPrecios() {
  const box = $("#pr-list"); if (!box) return; clear(box);
  precios.forEach((p, i) => box.append(h("button", { class: "pr-row", type: "button", "aria-pressed": i === pSel ? "true" : "false", onclick: () => elegirPrecio(i) },
    h("span", { class: "pr-m" }, p.label),
    h("span", { class: "pr-v" }, h("b", null, fmtD(p.price, dPrecio(p))), h("span", { class: "pr-u" }, p.unit)))));
  const p = precios[pSel]; if (!p) return;
  $("#cc-unit").textContent = p.unit === "de saldo" ? "saldo" : p.unit;
  $("#cc-pay-l").textContent = "Debo enviar (" + p.label.replace(/ \(.*\)$/, "") + ")";
  calcular(ultimoCalc);
}
function elegirPrecio(i) {
  pSel = i;
  const c = parseFloat($("#cc-cred").value);
  if (!(c > 0)) { $("#cc-pay").value = ""; ultimoCalc = "cred"; }
  else ultimoCalc = "cred";
  renderPrecios();
}
function calcular(desde) {
  const p = precios[pSel], cred = $("#cc-cred"), pay = $("#cc-pay"), out = $("#cc-res"); if (!p || !cred) return;
  ultimoCalc = desde; clear(out);
  const unidad = p.unit === "de saldo" ? "de saldo" : p.unit;
  if (desde === "cred") {
    const c = parseFloat(cred.value);
    if (!(c > 0 && c <= 100000)) { pay.value = ""; return; }
    const m = dPrecio(p) === 0 ? Math.ceil(c * p.price - 1e-9) : r2(c * p.price); pay.value = String(m); // CUP y saldo se envían en enteros
    out.append("Para tener ", h("b", null, credN(c)), " envía ", h("b", null, fmtM(m, p) + " " + unidad), ".");
  } else {
    const m = parseFloat(pay.value);
    if (!(m > 0 && m <= 1e9)) { cred.value = ""; return; }
    const c = Math.floor(m / p.price * 100) / 100; cred.value = String(c);
    out.append("Con ", h("b", null, fmtM(m, p) + " " + unidad), " recibes unos ", h("b", null, credN(c)), ".");
  }
}
function initPrecios() {
  if (!$("#pr-list")) return;
  const ch = $("#cc-chips");
  [1, 3, 5, 10, 20, 50].forEach(n => ch.append(h("button", { class: "pill", type: "button", onclick: () => { $("#cc-cred").value = String(n); calcular("cred"); } }, String(n))));
  $("#cc-cred").addEventListener("input", () => calcular("cred"));
  $("#cc-pay").addEventListener("input", () => calcular("pay"));
  renderPrecios();
  safe(cargarPrecios, "precios");
}

/* ===== Compras recientes (solo compras REALES entregadas; la función compras_recientes oculta el nombre) =====
   FEED_MIN: cuántas compras reales hacen falta para mostrar la sección. Con menos, se oculta (mejor nada que una lista vacía). */
const FEED_MIN = 3;
let feedT = 0;
const hace = s => {
  const m = Math.max(0, Math.round((Date.now() - new Date(s).getTime()) / 60000));
  if (m < 1) return "ahora"; if (m < 60) return "hace " + m + " min";
  const hr = Math.round(m / 60); if (hr < 24) return "hace " + hr + " h";
  const d = Math.round(hr / 24); return d === 1 ? "ayer" : "hace " + d + " días";
};
async function cargarFeed() {
  const sec = $("#vivo"); if (!sec) return;
  try {
    const r = await api("/rest/v1/rpc/compras_recientes", { method: "POST", body: {}, auth: false });
    const items = (r && Array.isArray(r.items)) ? r.items : [];
    if (items.length < FEED_MIN) { sec.hidden = true; return; }
    const ul = $("#live-list"), nuevos = !ul.children.length;
    clear(ul);
    items.forEach((x, i) => {
      const nom = String(x.nombre || "Cliente"), ini = nom.charAt(0).toUpperCase(), k = nom.charCodeAt(0) % 3, cred = Number(x.creditos) || 0;
      ul.append(h("li", { class: nuevos ? "new" : null, style: nuevos ? "animation-delay:" + (i * 55) + "ms" : null },
        h("span", { class: "av a" + k, "aria-hidden": "true" }, ini),
        h("div", { class: "who" }, h("strong", null, nom), h("span", null, (x.juego && !String(x.paquete || "").startsWith(x.juego) ? x.juego + " · " : "") + (x.paquete || ""))),
        h("div", { class: "rt" }, h("b", { class: "amt" }, credN(cred)), h("time", { datetime: x.t }, hace(x.t)))));
    });
    $("#live-hoy").textContent = String(+r.hoy || 0);
    sec.hidden = false;
  } catch (_) { sec.hidden = true; } // si la función aún no existe, la sección simplemente no aparece
}
function initFeed() {
  safe(cargarFeed, "feed");
  clearInterval(feedT);
  feedT = setInterval(() => { if (!document.hidden && vista === "inicio") safe(cargarFeed, "feed"); }, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && vista === "inicio") safe(cargarFeed, "feed"); });
}

/* ===== Efectos ligeros (solo transform/opacity; se apagan con "reducir movimiento") ===== */
function contarA(el, to) {
  const desde = parseFloat(el.dataset.v);
  el.dataset.v = to;
  if (sinMov || !(desde >= 0) || desde === to) { el.textContent = fmt(to); return; }
  const t0 = performance.now(), D = 700;
  (function paso(t) { const p = Math.min((t - t0) / D, 1), e = 1 - Math.pow(1 - p, 3); el.textContent = fmt(desde + (to - desde) * e); if (p < 1) requestAnimationFrame(paso); })(t0);
}
function chispas(x, y, n) {
  if (sinMov) return; n = n || 10;
  const c = h("div", { class: "burst", "aria-hidden": "true", style: "left:" + x + "px;top:" + y + "px" });
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283 + Math.random() * .5, d = 36 + Math.random() * 38;
    c.append(h("i", { style: "--dx:" + Math.round(Math.cos(a) * d) + "px;--dy:" + Math.round(Math.sin(a) * d) + "px;--r:" + Math.round(Math.random() * 200) + "deg" }));
  }
  document.body.append(c); setTimeout(() => c.remove(), 950);
}
function initReveal() {
  const els = $$("[data-reveal]"); if (!els.length) return;
  if (!("IntersectionObserver" in window) || sinMov) { els.forEach(e => e.classList.add("on")); return; }
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("on"); io.unobserve(e.target); } }), { threshold: .01, rootMargin: "0px 0px -2% 0px" });
  els.forEach(e => io.observe(e));
  setTimeout(() => els.forEach(e => { if (e.getBoundingClientRect().top < innerHeight) e.classList.add("on"); }), 3000);
}
function posTab() {
  const nav = $(".tabbar"); if (!nav) return;
  const tabs = $$(".tabbar a").filter(a => !a.hidden), i = tabs.findIndex(a => a.dataset.go === vista);
  nav.style.setProperty("--n", tabs.length || 4); nav.style.setProperty("--i", Math.max(0, i));
}
// La ilustración de fondo (~50 KB) se descarga DESPUÉS de pintar la pantalla y solo si no hay ahorro de datos
function cargarFondo() {
  const f = new URLSearchParams(location.search).get("fx"), c = navigator.connection || {}, root = $("#bg-gem"), img = $("#bg-img");
  if (!root || !img || c.saveData || /2g/.test(c.effectiveType || "") || f === "lite") return; // queda el diamante del logo en CSS
  const go = () => { img.onload = () => root.classList.add("ready"); img.onerror = () => console.warn("[fondo]"); img.src = "img/fondo.webp"; };
  const run = () => ("requestIdleCallback" in window) ? requestIdleCallback(go, { timeout: 2500 }) : setTimeout(go, 700);
  document.readyState === "complete" ? run() : addEventListener("load", run, { once: true });
}

/* ===== Router y render ===== */
const VISTAS = ["inicio", "wallet", "pedidos", "perfil", "admin"];
let vista = "inicio";
function go(v) { if (location.hash.slice(1) !== v) location.hash = v; else mostrar(); }
function mostrar() {
  const v = VISTAS.indexOf(location.hash.slice(1)) >= 0 ? location.hash.slice(1) : "inicio";
  vista = v;
  $$("[data-view]").forEach(s => { s.hidden = s.dataset.view !== v; });
  $$(".tabbar a").forEach(a => { if (a.dataset.go === v) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  $("#buybar").hidden = v !== "inicio" || !(selGame && selPack);
  scrollTo(0, 0);
  const sec = $("#view-" + v); if (sec && !sinMov) { sec.classList.remove("enter"); void sec.offsetWidth; sec.classList.add("enter"); }
  posTab();
  render();
  const hd = $("#view-" + v + " h1"); if (hd) hd.focus({ preventScroll: true });
}
function render() {
  const on = !!S;
  $("#btn-acceder").hidden = on; $("#chip-saldo").hidden = !on;
  $$(".view [data-gate]").forEach(g => { g.hidden = on; });
  $$(".view [data-private]").forEach(p => { p.hidden = !on; });
  if (!on) { rol = null; $("#tab-admin").hidden = true; return; }
  if (rol === null) safe(detectarRol, "rol"); else if (vista === "admin") abrirAdmin();
  if (vista === "wallet") safe(cargarWallet, "wallet");
  if (vista === "pedidos") safe(cargarPedidos, "pedidos");
  if (vista === "perfil") safe(cargarPerfil, "perfil");
  safe(cargarSaldo, "saldo");
}

/* ===== Diálogos ===== */
function abrirLogin() {
  setMsg($("#pw-msg"), ""); const d = $("#dlg-login"); if (!d.open) d.showModal();
}
async function enviarPassword(ev) {
  ev.preventDefault(); const m = $("#pw-msg"); setMsg(m, "");
  const email = $("#pw-email").value.trim(), pass = $("#pw-pass").value;
  if (!email || !pass) return setMsg(m, "Escribe tu correo y tu contraseña.");
  try {
    await loginPassword(email, pass); $("#dlg-login").close(); await registrarLead(); $("#pw-pass").value = "";
    toast("Sesión iniciada"); render();
    if (selGame && selPack && vista === "inicio") abrirConfirmacion();
  } catch (e) { setMsg(m, /invalid/i.test(e.message) ? "Correo o contraseña incorrectos." : traducirError(e.message)); }
}

/* ===== Instalación (PWA) ===== */
let evInstall = null;
const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const esIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
function mostrarInstalar() {
  if (standalone() || store.get("dc_install_off") === "1") return;
  if (!evInstall && !esIOS()) return;
  $("#install-card").hidden = false; $("#install-row").hidden = false;
}
async function instalar() {
  if (evInstall) {
    evInstall.prompt();
    const r = await evInstall.userChoice.catch(() => null);
    evInstall = null;
    if (r && r.outcome === "accepted") { $("#install-card").hidden = true; $("#install-row").hidden = true; toast("Instalando Diamond CUB…"); }
    else store.set("dc_install_off", "1"), $("#install-card").hidden = true;
  } else $("#dlg-ios").showModal();
}
addEventListener("beforeinstallprompt", e => { e.preventDefault(); evInstall = e; mostrarInstalar(); });
addEventListener("appinstalled", () => { $("#install-card").hidden = true; $("#install-row").hidden = true; });

/* ===== Arranque ===== */
function contacto() {
  const tg = CFG.telegram.replace(/^@/, ""), wa = CFG.whatsapp.replace(/\D/g, "");
  if (tg) { const a = $("#lnk-tg"); a.href = "https://t.me/" + encodeURIComponent(tg); a.hidden = false; }
  if (wa) { const a = $("#lnk-wa"); a.href = "https://wa.me/" + wa; a.hidden = false; }
  $("#contact").hidden = !(tg || wa);
}
function eventos() {
  document.addEventListener("click", e => {
    const g = e.target.closest("[data-go]"); if (g) { e.preventDefault(); go(g.dataset.go); return; }
    const sc = e.target.closest("[data-scroll]"); if (sc) { e.preventDefault(); const t = document.getElementById(sc.dataset.scroll); if (t) t.scrollIntoView({ block: "start", behavior: sinMov ? "auto" : "smooth" }); return; }
    if (e.target.closest("[data-login]")) { abrirLogin(); return; }
    if (e.target.closest("[data-install]")) { instalar(); }
  });
  addEventListener("hashchange", mostrar);
  $("#btn-acceder").addEventListener("click", abrirLogin);
  $("#btn-google").addEventListener("click", loginGoogle);
  $("#form-pw").addEventListener("submit", enviarPassword);
  $("#btn-buy").addEventListener("click", iniciarCompra);
  $("#btn-confirm").addEventListener("click", confirmarCompra);
  $("#btn-topup").addEventListener("click", () => { $("#dlg-confirm").close(); go("wallet"); });
  $("#player-id").addEventListener("input", e => e.target.removeAttribute("aria-invalid"));
  $("#form-deposit").addEventListener("submit", enviarDeposito);
  $("#dep-amount").addEventListener("input", eqDeposito);
  $("#form-perfil").addEventListener("submit", guardarPerfil);
  $("#pf-consent").addEventListener("change", cambiarConsent);
  $("#btn-logout").addEventListener("click", logout);
  $("#btn-refresh-orders").addEventListener("click", cargarPedidos);
  addEventListener("online", () => toast("Conexión recuperada"));
  addEventListener("offline", () => toast("Sin conexión: puedes ver el catálogo guardado"));
  document.addEventListener("visibilitychange", () => { if (!document.hidden && S && vista === "pedidos") cargarPedidos(); });
}
async function boot() {
  loadSession();
  eventos(); contacto();
  const vino = await absorberHash();
  if (vino) { await registrarLead(); toast("Sesión iniciada"); }
  mostrar();
  safe(initBanner, "banner"); safe(initReveal, "reveal"); safe(cargarFondo, "fondo");
  safe(cargarCatalogo, "catalogo");
  safe(initPrecios, "precios"); safe(initFeed, "feed");
  mostrarInstalar();
  if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(e => console.warn("[sw]", e)));
}
document.readyState === "loading" ? addEventListener("DOMContentLoaded", boot) : boot();
})();
