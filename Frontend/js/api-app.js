"use strict";

const API = "http://localhost:8080/api";
const $ = (selector) => document.querySelector(selector);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const money = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const labels = {
  RECEPCAO_CHECKIN: "Recepção / Check-in", DIAGNOSTICO: "Em diagnóstico",
  AGUARDANDO_APROVACAO: "Aguardando aprovação", AGUARDANDO_INICIO: "Aguardando início",
  EXECUCAO: "Em execução", AGUARDANDO_PECAS: "Aguardando peças",
  CONTROLE_QUALIDADE: "Controle de qualidade", PRONTO_ENTREGA: "Pronto para entrega",
};
let token = sessionStorage.getItem("armenguecar-token");
let user = null;
let currentView = "dashboard";
let orders = [], clients = [], vehicles = [], stock = [], notifications = [], users = [];

async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(API + path, {
      ...options,
      headers: { ...(options.body && !(options.body instanceof FormData) ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: "Bearer " + token } : {}), ...options.headers },
    });
  } catch {
    throw new Error("Não foi possível conectar à API. Verifique se o backend está em execução na porta 8080.");
  }
  if (response.status === 401 && path === "/auth/login") throw new Error("E-mail ou senha inválidos.");
  if (response.status === 401 || (response.status === 403 && token && path === "/me")) {
    logout();
    throw new Error("Sessão encerrada. Entre novamente.");
  }
  if (!response.ok) {
    let body;
    try { body = await response.json(); } catch { body = {}; }
    throw new Error(body.message || (response.status === 403 ? "Seu perfil não tem permissão para esta ação." : "Erro na API (" + response.status + ")."));
  }
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}
function request(method, body) { return { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }; }
function showError(error) { $("#error").textContent = error.message || String(error); }
function logout() {
  token = null; user = null; sessionStorage.removeItem("armenguecar-token");
  $("#shell").classList.add("hidden"); $("#login").classList.remove("hidden");
  $("#password").value = ""; $("#app").innerHTML = "";
}
async function start() {
  user = await api("/me");
  const isClient = user.role === "CLIENTE";
  document.querySelectorAll("[data-view]").forEach((button) => {
    button.hidden = isClient
      ? !["portal", "notifications"].includes(button.dataset.view)
      : button.dataset.view === "portal" || (["users", "audit"].includes(button.dataset.view) && user.role !== "ADMIN")
        || (button.dataset.view === "reports" && !["GERENTE", "ADMIN"].includes(user.role));
  });
  currentView = isClient ? "portal" : "dashboard";
  $("#login").classList.add("hidden"); $("#shell").classList.remove("hidden");
  $("#currentUser").textContent = user.name + " · " + user.role;
  $("#roleAvatar").textContent = user.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  document.querySelector('[data-view="users"]').hidden = user.role !== "ADMIN";
  await show(currentView);
}
$("#loginForm").addEventListener("submit", async (event) => {
  event.preventDefault(); $("#loginError").textContent = "";
  const button = event.submitter; button.disabled = true;
  try {
    token = null;
    const result = await api("/auth/login", request("POST", { email: $("#email").value.trim(), password: $("#password").value }));
    token = result.token;
    sessionStorage.setItem("armenguecar-token", token);
    $("#password").value = "";
    await start();
  } catch (error) { logout(); $("#loginError").textContent = error.message; }
  finally { button.disabled = false; }
});
$("#logoutBtn").addEventListener("click", logout);
function setMenuOpen(open) {
  $("#sidebar").classList.toggle("open", open);
  $("#mobileMenu").setAttribute("aria-expanded", String(open));
  $("#mobileMenu").setAttribute("aria-label", open ? "Fechar menu" : "Abrir menu");
  $("#sidebarBackdrop").hidden = !open;
}
$("#mobileMenu").addEventListener("click", () => setMenuOpen(!$("#sidebar").classList.contains("open")));
$("#sidebarBackdrop").addEventListener("click", () => setMenuOpen(false));
document.addEventListener("keydown", (event) => { if (event.key === "Escape") setMenuOpen(false); });
window.addEventListener("resize", () => { if (window.innerWidth > 760) setMenuOpen(false); });
document.querySelectorAll("[data-view]").forEach((button) => button.addEventListener("click", () => show(button.dataset.view)));

async function show(view) {
  clearPhotoUrls();
  currentView = view; $("#error").textContent = "";
  const selected = document.querySelector(`[data-view="${view}"]`);
  $("#pageTitle").textContent = selected ? selected.textContent.trim().replace(/^[▦▤▣♙▱◫◌◒⌁]\s*/, "") : "ArmengueCar";
  setMenuOpen(false);
  document.querySelectorAll("[data-view]").forEach((b) => b.setAttribute("aria-current", b.dataset.view === view ? "page" : "false"));
  $("#app").innerHTML = "<p>Carregando…</p>";
  try {
    if (view === "portal") {
      const ownOrders = await api("/portal/orders");
      $("#app").innerHTML = `<h2>Meus veículos</h2><p class="integration-note">O acompanhamento mostra apenas as ordens vinculadas à sua conta. Consulte os orçamentos e as evidências disponibilizadas pela oficina.</p>${ownOrders.map((o) => `<div class="integration-card"><h2>${escapeHtml(o.number)} · ${escapeHtml(o.plate)}</h2><p>${escapeHtml(o.vehicle)}</p><p>${escapeHtml(o.problem)}</p><p>Etapa: ${escapeHtml(labels[o.stage] || o.stage)} · Progresso: ${Number(o.progress)}%</p><button class="btn" data-action="portal-budgets" data-id="${escapeHtml(o.id)}">Ver orçamento</button> <button class="btn" data-action="portal-photos" data-id="${escapeHtml(o.id)}">Ver fotos</button> <button class="btn" data-action="portal-history" data-id="${escapeHtml(o.id)}">Histórico</button></div>`).join("") || "<p>Nenhuma ordem vinculada à sua conta. Se precisar, procure a oficina.</p>"}`;
    } else if (view === "dashboard") {
      const [data, allOrders, inventory] = await Promise.all([api("/dashboard"), api("/orders"), api("/stock")]);
      const active = allOrders.filter((o) => !o.closedAt);
      const counts = Object.fromEntries(Object.keys(labels).map((stage) => [stage, active.filter((o) => o.stage === stage).length]));
      const low = inventory.filter((item) => Number(item.quantity) - Number(item.reservedQuantity || 0) <= Number(item.reorderPoint)).length;
      $("#app").innerHTML = `<div class="page-head"><div><div class="eyebrow">Operação</div><h1>Tudo sob controle, ${escapeHtml(user.name.split(" ")[0])}.</h1><p>Acompanhe veículos, gargalos e decisões que precisam de atenção.</p></div><div class="actions"><button class="btn primary" data-action="new-order">+ Nova OS</button><button class="btn" data-action="open-kanban">Abrir Kanban</button></div></div>
        <div class="kpis"><div class="card kpi"><div class="kpi-top">Em andamento</div><strong>${data.activeOrders}</strong><span class="trend">fluxo ativo</span></div><div class="card kpi"><div class="kpi-top">Aguardando decisão</div><strong>${counts.AGUARDANDO_APROVACAO}</strong><span class="muted">orçamento pendente</span></div><div class="card kpi"><div class="kpi-top">Estoque crítico</div><strong>${low}</strong><span class="muted">itens no ponto de reposição</span></div><div class="card kpi"><div class="kpi-top">Prontas para entrega</div><strong>${counts.PRONTO_ENTREGA}</strong><span class="muted">checklist aprovado</span></div></div>
        <div class="card" style="margin-bottom:16px"><div class="card-head"><h2>Fluxo operacional</h2><small>8 ETAPAS</small></div><div class="card-body"><div class="status-strip">${Object.entries(labels).map(([stage,label]) => `<div class="status-chip"><b>${counts[stage]}</b><span>${escapeHtml(label)}</span></div>`).join("")}</div></div></div>
        <div class="card"><div class="card-head"><h2>Ordens que exigem atenção</h2></div><div class="card-body list">${active.filter((o) => ["AGUARDANDO_APROVACAO", "AGUARDANDO_PECAS", "CONTROLE_QUALIDADE"].includes(o.stage)).map((o) => `<div class="list-row"><div class="list-main"><div class="car-thumb">▱</div><div><strong>${escapeHtml(o.number)} · ${escapeHtml(o.plate)}</strong><span>${escapeHtml(o.vehicle)} · ${escapeHtml(labels[o.stage])}</span></div></div></div>`).join("") || "<p>Nenhuma ordem aguardando atenção.</p>"}</div></div>`;
    } else if (view === "kanban") {
      orders = await api("/orders");
      $("#app").innerHTML = officeViews.heading("Kanban operacional", "Acompanhe as ordens em cada etapa.",
        '<button class="btn primary" data-action="new-order">+ Nova OS</button>') +
        '<div class="card"><div class="card-body"><div class="filters"><input id="kanbanFilter" class="field" type="search" aria-label="Pesquisar no Kanban" placeholder="Buscar OS, veículo ou responsável"></div><div class="kanban" id="kanbanColumns"></div></div></div>';
      const render = () => { $("#kanbanColumns").innerHTML = officeViews.kanban(orders, $("#kanbanFilter").value); };
      $("#kanbanFilter").addEventListener("input", render);
      render();
    } else if (view === "orders") {
      orders = await api("/orders");
      const options = Object.entries(labels).map(([stage, label]) =>
        '<option value="' + stage + '">' + escapeHtml(label) + '</option>').join("");
      $("#app").innerHTML = officeViews.heading("Ordens de serviço", "Consulte e acompanhe os atendimentos da oficina.",
        '<button class="btn primary" data-action="new-order">+ Nova OS</button>') +
        '<div class="card"><div class="card-body"><div class="filters">' +
        '<input id="orderSearch" class="field" type="search" aria-label="Pesquisar ordens" placeholder="Buscar placa, OS ou cliente">' +
        '<select id="orderStage" class="field" aria-label="Filtrar situação"><option value="">Todas as situações</option>' +
        options + '<option value="ENCERRADA">Encerradas</option></select></div><div id="orderRows"></div></div></div>';
      const render = () => { $("#orderRows").innerHTML = officeViews.ordersTable(orders, $("#orderSearch").value, $("#orderStage").value); };
      $("#orderSearch").addEventListener("input", render);
      $("#orderStage").addEventListener("change", render);
      render();
    } else if (view === "reports") {
      const [orderList, initialReport, initialOperations] = await Promise.all([api("/orders"), api("/reports/deliveries"), api("/reports/operations")]);
      orders = orderList;
      $("#app").innerHTML = officeViews.heading("Indicadores", "Acompanhe gargalos atuais, tempo ativo da equipe e entregas confirmadas.") +
        '<div class="card"><div class="card-body"><div class="filters"><label>De <input id="reportFrom" class="field" type="date"></label>' +
        '<label>Até <input id="reportTo" class="field" type="date"></label></div><div id="reportOperations"></div><h2>Entregas confirmadas</h2><div id="reportRows"></div></div></div>';
      $("#reportOperations").innerHTML = officeViews.operations(initialOperations);
      $("#reportRows").innerHTML = officeViews.reports(initialReport);
      const render = async () => {
        $("#error").textContent = "";
        const params = new URLSearchParams();
        if ($("#reportFrom").value) params.set("from", $("#reportFrom").value);
        if ($("#reportTo").value) params.set("to", $("#reportTo").value);
        try {
          const [deliveries, operations] = await Promise.all([
            api("/reports/deliveries?" + params), api("/reports/operations?" + params),
          ]);
          $("#reportOperations").innerHTML = officeViews.operations(operations);
          $("#reportRows").innerHTML = officeViews.reports(deliveries);
        }
        catch (error) { showError(error); }
      };
      $("#reportFrom").addEventListener("change", render);
      $("#reportTo").addEventListener("change", render);
    } else if (view === "audit" && user.role === "ADMIN") {
      const [auditEntries, orderList] = await Promise.all([api("/audit"), api("/orders")]);
      orders = orderList;
      const entries = auditEntries.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      const orderNumbers = Object.fromEntries(orderList.map((order) => [order.id, order.number]));
      $("#app").innerHTML = officeViews.heading("Auditoria", "Consulte as ações registradas na oficina.") +
        '<div class="card"><div class="card-body"><div class="filters"><input id="auditSearch" class="field" type="search" aria-label="Pesquisar auditoria" placeholder="Buscar usuário, ação ou alvo">' +
        '<label>De <input id="auditFrom" class="field" type="date"></label><label>Até <input id="auditTo" class="field" type="date"></label></div><div id="auditRows"></div></div></div>';
      const render = () => { $("#auditRows").innerHTML = officeViews.auditTable(entries, $("#auditSearch").value, $("#auditFrom").value, $("#auditTo").value, orderNumbers); };
      $("#auditSearch").addEventListener("input", render);
      $("#auditFrom").addEventListener("change", render);
      $("#auditTo").addEventListener("change", render);
      render();
    } else if (view === "clients") {
      clients = await api("/clients");
      if (user.role === "ADMIN") users = await api("/users");
      $("#app").innerHTML = `<div class="integration-head"><h2>Clientes</h2><button class="btn primary" data-action="new-client">+ Novo cliente</button></div>
        <div class="integration-table table-wrap"><table class="data-table"><thead><tr><th>Nome</th><th>Telefone</th><th>E-mail</th><th>Veículo / placa</th>${user.role === "ADMIN" ? "<th>Conta</th>" : ""}</tr></thead><tbody>
        ${clients.map((c) => `<tr><td>${escapeHtml(c.name)}</td><td>${escapeHtml(c.phone)}</td><td>${escapeHtml(c.email)}</td><td>${escapeHtml(c.vehicle)} · ${escapeHtml(c.plate)}</td>${user.role === "ADMIN" ? `<td>${c.userId ? "Vinculada" : "Sem vínculo"} <button class="btn" data-action="link-client" data-id="${escapeHtml(c.id)}">Alterar vínculo</button></td>` : ""}</tr>`).join("") || '<tr><td colspan="5">Nenhum cliente cadastrado.</td></tr>'}</tbody></table></div>`;
    } else if (view === "vehicles") {
      [vehicles, clients] = await Promise.all([api("/vehicles"), api("/clients")]);
      $("#app").innerHTML = `<div class="integration-head"><h2>Veículos</h2><button class="btn primary" data-action="new-vehicle">+ Novo veículo</button></div>
        <div class="integration-table table-wrap"><table class="data-table"><thead><tr><th>Placa</th><th>Modelo</th><th>Marca / ano</th><th>Cliente</th><th></th></tr></thead><tbody>
        ${vehicles.map((v) => `<tr><td>${escapeHtml(v.plate)}</td><td>${escapeHtml(v.model)}</td><td>${escapeHtml(v.brand)} ${escapeHtml(v.modelYear)}</td><td>${escapeHtml(v.client.name)}</td><td><button class="btn" data-action="edit-vehicle" data-id="${escapeHtml(v.id)}">Editar</button></td></tr>`).join("") || '<tr><td colspan="5">Nenhum veículo cadastrado.</td></tr>'}</tbody></table></div>`;
    } else if (view === "stock") {
      stock = await api("/stock");
      $("#app").innerHTML = `<div class="integration-head"><h2>Estoque</h2><div class="integration-actions">${["GERENTE","ADMIN"].includes(user.role) ? `<button class="btn" data-action="restock-list">Solicitações de reposição</button><button class="btn primary" data-action="move-stock">+ Movimentar</button>` : ""}</div></div>
        <div class="integration-table table-wrap"><table class="data-table"><thead><tr><th>Item</th><th>Código</th><th>Saldo físico</th><th>Reservado</th><th>Disponível</th><th>Reposição</th><th></th></tr></thead><tbody>
        ${stock.map((s) => `<tr><td>${escapeHtml(s.name)}</td><td>${escapeHtml(s.code)}</td><td>${s.quantity} ${escapeHtml(s.unit)}</td><td>${s.reservedQuantity}</td><td>${Math.max(0, s.quantity - s.reservedQuantity).toFixed(2)}</td><td>${s.reorderPoint}</td><td>${["GERENTE","ADMIN"].includes(user.role) ? `<button class="btn" data-action="edit-stock" data-id="${escapeHtml(s.id)}">Editar</button>` : ""}</td></tr>`).join("") || '<tr><td colspan="5">Nenhum item cadastrado.</td></tr>'}</tbody></table></div>`;
    } else if (view === "notifications") {
      notifications = await api("/notifications");
      $("#app").innerHTML = `<div class="integration-head"><h2>Notificações</h2><button class="btn" data-action="read-all">Marcar todas como lidas</button></div>${notifications.map((n) => `<div class="integration-card"><strong>${escapeHtml(n.title)}</strong><p>${escapeHtml(n.message)}</p><small>${n.read ? "Lida" : "Não lida"}</small> ${n.read ? "" : `<button class="btn" data-action="read" data-id="${escapeHtml(n.id)}">Marcar lida</button>`} ${n.targetOrderId ? `<button class="btn" data-action="open-notification" data-id="${escapeHtml(n.id)}">Abrir ordem</button>` : ""}</div>`).join("") || "<p>Nenhuma notificação.</p>"}`;
    } else if (view === "users" && user.role === "ADMIN") {
      users = await api("/users");
      $("#app").innerHTML = `<div class="integration-head"><h2>Usuários</h2><button class="btn primary" data-action="new-user">+ Novo usuário</button></div><div class="integration-table table-wrap"><table class="data-table"><thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Situação</th><th></th></tr></thead><tbody>${users.map((u) => `<tr><td>${escapeHtml(u.name)}</td><td>${escapeHtml(u.email)}</td><td>${escapeHtml(u.role)}</td><td>${u.active ? "Ativo" : "Inativo"}</td><td><button class="btn" data-action="edit-user" data-id="${escapeHtml(u.id)}">Editar</button> <button class="btn" data-action="reset-password" data-id="${escapeHtml(u.id)}">Redefinir senha</button> <button class="btn" data-action="toggle-user" data-id="${escapeHtml(u.id)}" ${u.id === user.id ? "disabled" : ""}>${u.active ? "Desativar" : "Ativar"}</button></td></tr>`).join("")}</tbody></table></div>`;
    }
  } catch (error) { $("#app").innerHTML = ""; showError(error); }
}

function form(title, contents, action) {
  $("#app").innerHTML = `<h2>${title}</h2><form class="integration-form" id="editForm" data-submit="${action}">${contents}<div class="integration-actions"><button class="btn primary" type="submit">Salvar</button><button class="btn" type="button" data-action="back">Cancelar</button></div></form>`;
}
function orderDetail(id) {
  const o = orders.find((item) => item.id === id); if (!o) return;
  $("#app").innerHTML = `<div class="integration-card"><h2>${escapeHtml(o.number)} · ${escapeHtml(o.plate)}</h2>
    <p>${escapeHtml(o.client.name)} · ${escapeHtml(o.vehicle)}</p><p>${escapeHtml(o.problem)}</p>
    <p>${officeViews.badge(o)} · Orçamento: ${money(o.value)} · Aprovado: ${o.approved ? "Sim" : "Não"}</p>
    <div class="integration-actions">${!o.closedAt && ["RECEPCAO_CHECKIN","AGUARDANDO_INICIO","EXECUCAO"].includes(o.stage) ? `<button class="btn primary" data-action="order-patch" data-id="${id}" data-op="advance">Avançar etapa</button>` : ""}
    <button class="btn" data-action="diagnosis" data-id="${id}">${o.stage === "DIAGNOSTICO" && !o.closedAt ? "Editar diagnóstico" : "Ver diagnóstico"}</button>
    <button class="btn" data-action="planned" data-id="${id}">Peças e serviços previstos</button>
    <button class="btn" data-action="budgets" data-id="${id}">Orçamentos</button>
    <button class="btn" data-action="photos" data-id="${id}">Fotos</button>
    <button class="btn" data-action="history" data-id="${id}">Histórico</button>
    ${o.stage === "EXECUCAO" && !o.closedAt ? `<button class="btn" data-action="block-parts" data-id="${id}">Interromper por falta de peças</button>` : ""}
    ${o.stage === "AGUARDANDO_PECAS" && !o.closedAt && !o.interruptedStage && ["GERENTE","ADMIN"].includes(user.role) ? `<button class="btn" data-action="retry-reservation" data-id="${id}">Reavaliar reservas</button>` : ""}
    ${o.stage === "AGUARDANDO_PECAS" && o.interruptedStage && ["GERENTE","ADMIN"].includes(user.role) ? `<button class="btn" data-action="resume-parts" data-id="${id}">Confirmar regularização</button>` : ""}
    ${o.stage === "EXECUCAO" ? `<button class="btn" data-action="execution" data-id="${id}">Etapas de execução</button>` : ""}
    ${["CONTROLE_QUALIDADE", "PRONTO_ENTREGA"].includes(o.stage) || o.closedAt ? `<button class="btn" data-action="checklist" data-id="${id}">${o.stage === "CONTROLE_QUALIDADE" && !o.closedAt ? "Preencher checklist" : "Ver checklist"}</button>` : ""}
    ${o.stage === "CONTROLE_QUALIDADE" && !o.closedAt ? `<button class="btn" data-action="rework" data-id="${id}">Enviar para retrabalho</button>` : ""}
    ${o.stage === "PRONTO_ENTREGA" && !o.closedAt && ["GERENTE","ADMIN"].includes(user.role) ? `<button class="btn primary" data-action="delivery" data-id="${id}">Confirmar entrega</button>` : ""}</div>
    ${o.partsBlockReason ? `<p class="integration-note">Falta de peças: ${escapeHtml(o.partsBlockReason)}</p>` : ""}
    <p class="integration-note">Fotos só ficam visíveis ao cliente quando autorizadas pela equipe.</p>
    <button class="btn" data-action="back">Voltar</button></div>`;
}
let photoUrls = [];
function clearPhotoUrls() { photoUrls.forEach((url) => URL.revokeObjectURL(url)); photoUrls = []; }
async function showPhotos(id, portal) {
  clearPhotoUrls();
  const prefix = portal ? "/portal/orders/" : "/orders/";
  const path = prefix + id + "/photos";
  const photos = await api(path);
  $("#app").innerHTML = `<h2>Fotos do reparo</h2><p>As fotos são associadas à etapa atual da ordem.</p>
    ${portal || orders.find((order) => order.id === id)?.closedAt ? "" : `<form class="integration-form" data-submit="photo-upload"><input type="hidden" name="id" value="${escapeHtml(id)}"><label>Imagem JPEG ou PNG, até 5 MB<input type="file" name="file" accept="image/jpeg,image/png" required></label><label><span><input type="checkbox" name="visibleToClient"> Autorizar visualização pelo cliente</span></label><button class="btn primary" type="submit">Enviar foto</button></form>`}
    <div class="integration-grid" id="photoGallery">${photos.map((photo) => `<article class="integration-card"><img data-photo="${escapeHtml(photo.id)}" alt="Foto da etapa ${escapeHtml(labels[photo.stage] || photo.stage)}" style="width:100%;max-height:220px;object-fit:contain"><p>${escapeHtml(labels[photo.stage] || photo.stage)}${portal ? "" : (photo.visibleToClient ? " · Visível ao cliente" : " · Uso interno")}</p></article>`).join("") || "<p>Nenhuma foto disponível.</p>"}</div><button class="btn" data-action="back">Voltar</button>`;
  for (const img of document.querySelectorAll("[data-photo]")) {
    try { const response = await fetch(API + path + "/" + img.dataset.photo, { headers: { Authorization: "Bearer " + token } });
      if (!response.ok) throw new Error("Falha ao carregar imagem"); const url = URL.createObjectURL(await response.blob()); photoUrls.push(url); img.src = url;
    } catch { img.alt = "Não foi possível carregar a imagem"; }
  }
}
async function showRestocks() {
  const [requests, inventory] = await Promise.all([api("/stock/restock-requests"), api("/stock")]);
  stock = inventory;
  $("#app").innerHTML = `<div class="integration-head"><h2>Solicitações de reposição</h2><button class="btn primary" data-action="restock-new">+ Solicitar reposição</button></div>
    <p>Confirme o recebimento somente após a chegada das peças. O registro adiciona a quantidade solicitada ao estoque.</p>
    ${requests.map((r) => `<div class="integration-card"><strong>${escapeHtml(r.item.name)}</strong><p>Quantidade: ${escapeHtml(r.quantity)} ${escapeHtml(r.item.unit)} · Situação: ${escapeHtml(r.status)}</p>${r.note ? `<p>${escapeHtml(r.note)}</p>` : ""}${r.status === "ABERTA" ? `<button class="btn primary" data-action="restock-resolve" data-op="receive" data-id="${escapeHtml(r.id)}">Confirmar recebimento</button> <button class="btn" data-action="restock-resolve" data-op="cancel" data-id="${escapeHtml(r.id)}">Cancelar solicitação</button>` : ""}</div>`).join("") || "<p>Nenhuma solicitação registrada.</p>"}<button class="btn" data-action="back">Voltar ao estoque</button>`;
}
async function showExecution(id) {
  const steps = await api("/orders/" + id + "/execution-steps");
  const names = { FUNILARIA: "Funilaria", PINTURA: "Pintura", ESTRUTURA: "Estrutura", MONTAGEM: "Montagem", OUTRO: "Outro" };
  const statuses = { EM_ANDAMENTO: "Em andamento", PAUSADA: "Pausada", CONCLUIDA: "Concluída" };
  $("#app").innerHTML = `<h2>Etapas de execução</h2><p>O tempo é contabilizado enquanto a etapa está em andamento. Atualize a tela para consultar o tempo atual.</p>
    ${steps.map((step) => `<div class="integration-card"><strong>${escapeHtml(names[step.kind] || step.kind)}</strong><p>${escapeHtml(statuses[step.status])} · ${Math.floor(step.activeMillis / 60000)} min ${Math.floor(step.activeMillis / 1000) % 60} s</p><div class="integration-actions">
    ${step.status === "EM_ANDAMENTO" ? `<button class="btn" data-action="execution-transition" data-op="pause" data-id="${id}" data-step="${step.id}">Pausar</button>` : ""}
    ${step.status === "PAUSADA" ? `<button class="btn" data-action="execution-transition" data-op="resume" data-id="${id}" data-step="${step.id}">Retomar</button>` : ""}
    ${step.status !== "CONCLUIDA" ? `<button class="btn primary" data-action="execution-transition" data-op="finish" data-id="${id}" data-step="${step.id}">Concluir etapa</button>` : ""}</div></div>`).join("") || "<p>Nenhuma etapa registrada.</p>"}
    ${steps.some((step) => step.status !== "CONCLUIDA") ? "" : `<form class="integration-form" data-submit="execution-start"><input type="hidden" name="id" value="${escapeHtml(id)}"><label>Tipo de etapa<select name="kind">${Object.entries(names).map(([key,name]) => `<option value="${key}">${name}</option>`).join("")}</select></label><button class="btn primary" type="submit">Iniciar etapa</button></form>`}
    <div class="integration-actions"><button class="btn" data-action="back">Voltar</button></div>`;
}
async function showBudgets(orderId, portal) {
  const prefix = portal ? "/portal/orders/" : "/orders/";
  const all = await api(prefix + orderId + "/budgets");
  const order = orders.find((item) => item.id === orderId);
  const canPublish = !portal && order && !order.closedAt && (order.stage === "DIAGNOSTICO" ||
    (order.stage === "AGUARDANDO_APROVACAO" && all[0]?.status === "ALTERACAO_SOLICITADA")) &&
    ["GERENTE", "ADMIN"].includes(user.role);
  $("#app").innerHTML = `<div class="integration-head"><h2>Orçamentos</h2>${canPublish ? `<button class="btn primary" data-action="publish-budget" data-id="${escapeHtml(orderId)}">Publicar nova versão</button>` : ""}</div>
    ${all.map((budget, index) => `<div class="integration-card"><h2>Versão ${budget.version} · ${escapeHtml(budget.status)}</h2>
      <p>Total: ${money(budget.total)}</p><ul>${budget.items.map((line) => `<li>${escapeHtml(line.description)} · ${escapeHtml(line.quantity)} × ${money(line.unitPrice)}</li>`).join("")}</ul>
      ${portal && index === 0 && budget.status === "PENDENTE" ? `<div class="integration-actions">
        <button class="btn primary" data-action="portal-decision" data-id="${escapeHtml(orderId)}" data-budget="${escapeHtml(budget.id)}" data-decision="APROVAR">Aprovar</button>
        <button class="btn" data-action="portal-decision" data-id="${escapeHtml(orderId)}" data-budget="${escapeHtml(budget.id)}" data-decision="RECUSAR">Recusar</button>
        <button class="btn" data-action="portal-decision" data-id="${escapeHtml(orderId)}" data-budget="${escapeHtml(budget.id)}" data-decision="SOLICITAR_ALTERACAO">Solicitar alteração</button></div>` : ""}</div>`).join("") || "<p>Nenhuma versão publicada para esta ordem.</p>"}
    <button class="btn" data-action="back">Voltar</button>`;
}
async function plannedItems(orderId) {
  const [items, inventory, budgetsForOrder] = await Promise.all([
    api("/orders/" + orderId + "/planned-items"), api("/stock"), api("/orders/" + orderId + "/budgets"),
  ]);
  stock = inventory;
  const order = orders.find((item) => item.id === orderId);
  const editable = order && !order.closedAt && (order.stage === "DIAGNOSTICO" ||
    (order.stage === "AGUARDANDO_APROVACAO" && budgetsForOrder[0]?.status === "ALTERACAO_SOLICITADA"));
  $("#app").innerHTML = `<h2>Peças e serviços previstos</h2><p class="integration-note">Registrar previsões não reserva nem movimenta o estoque. A reserva ocorre após a aprovação do orçamento pelo cliente.</p>
    <div class="integration-table table-wrap"><table class="data-table"><thead><tr><th>Tipo</th><th>Descrição</th><th>Quantidade</th><th>Valor unitário</th><th></th></tr></thead><tbody>
    ${items.map((x) => `<tr><td>${escapeHtml(x.itemType)}</td><td>${escapeHtml(x.description)}</td><td>${escapeHtml(x.quantity)}</td><td>${money(x.unitPrice)}</td><td>${editable ? `<button class="btn" data-action="remove-planned" data-id="${escapeHtml(orderId)}" data-item="${escapeHtml(x.id)}">Remover</button>` : ""}</td></tr>`).join("") || '<tr><td colspan="5">Nenhum item previsto.</td></tr>'}</tbody></table></div>
    <div class="integration-actions">${editable ? `<button class="btn primary" data-action="add-planned" data-id="${escapeHtml(orderId)}">+ Adicionar item</button>` : ""}<button class="btn" data-action="order" data-id="${escapeHtml(orderId)}">Voltar à ordem</button></div>`;
}
$("#app").addEventListener("click", async (event) => {
  const b = event.target.closest("[data-action]"); if (!b) return;
  const action = b.dataset.action, id = b.dataset.id; $("#error").textContent = ""; b.disabled = true;
  try {
    if (action === "back") return await show(currentView);
    if (action === "new-vehicle" || action === "edit-vehicle") {
      const v = action === "edit-vehicle" ? vehicles.find((item) => item.id === id) : {};
      if (!clients.length) throw new Error("Cadastre um cliente antes do veículo.");
      return form(action === "new-vehicle" ? "Novo veículo" : "Editar veículo", `<input type="hidden" name="id" value="${escapeHtml(v.id || "")}"><label>Cliente<select name="clientId" required>${clients.map((c) => `<option value="${escapeHtml(c.id)}" ${v.client && v.client.id === c.id ? "selected" : ""}>${escapeHtml(c.name)}</option>`).join("")}</select></label><label>Placa<input name="plate" value="${escapeHtml(v.plate || "")}" required maxlength="255"></label><label>Modelo<input name="model" value="${escapeHtml(v.model || "")}" required maxlength="255"></label><label>Marca<input name="brand" value="${escapeHtml(v.brand || "")}" maxlength="255"></label><label>Ano<input name="modelYear" type="number" min="1886" max="2100" value="${escapeHtml(v.modelYear || "")}"></label>`, "vehicle");
    }
    if (action === "link-client") {
      const c = clients.find((item) => item.id === id);
      return form("Vincular conta ao cliente", `<p>Cliente: ${escapeHtml(c.name)}</p><input type="hidden" name="id" value="${escapeHtml(c.id)}"><label>Conta com perfil CLIENTE<select name="userId"><option value="">Sem conta vinculada</option>${users.filter((u) => u.role === "CLIENTE").map((u) => `<option value="${escapeHtml(u.id)}" ${u.id === c.userId ? "selected" : ""}>${escapeHtml(u.name)} · ${escapeHtml(u.email)}</option>`).join("")}</select></label>`, "link-client");
    }
    if (action === "new-user") return form("Novo usuário", '<label>Nome<input name="name" required maxlength="255"></label><label>E-mail<input name="email" type="email" required maxlength="255"></label><label>Senha inicial<input name="password" type="password" minlength="8" maxlength="72" autocomplete="new-password" required></label><label>Perfil<select name="role"><option value="MECANICO">Mecânico</option><option value="GERENTE">Gerente</option><option value="ADMIN">Administrador</option><option value="CLIENTE">Cliente (portal inicial)</option></select></label>', "create-user");
    if (action === "edit-user") {
      const u = users.find((item) => item.id === id);
      return form("Editar usuário", `<input type="hidden" name="id" value="${escapeHtml(u.id)}"><label>Nome<input name="name" value="${escapeHtml(u.name)}" required maxlength="255"></label><label>E-mail<input name="email" type="email" value="${escapeHtml(u.email)}" required maxlength="255"></label><label>Perfil<select name="role">${["MECANICO","GERENTE","ADMIN","CLIENTE"].map((role) => `<option value="${role}" ${u.role === role ? "selected" : ""}>${role}</option>`).join("")}</select></label>`, "update-user");
    }
    if (action === "reset-password") return form("Redefinir senha", `<input type="hidden" name="id" value="${escapeHtml(id)}"><label>Nova senha<input name="password" type="password" minlength="8" maxlength="72" autocomplete="new-password" required></label>`, "reset-password");
    if (action === "new-client") {
      form("Novo cliente", `<label>Nome<input name="name" required maxlength="255"></label><label>Telefone<input name="phone" required maxlength="255"></label><label>E-mail<input name="email" type="email" maxlength="255"></label><p>Para cadastrar um veículo agora, informe placa e modelo juntos.</p><label>Placa<input name="plate" maxlength="255"></label><label>Modelo do veículo<input name="vehicle" maxlength="255"></label>${user.role === "ADMIN" ? `<label><span><input type="checkbox" name="createAccount"> Criar acesso ao portal para este cliente</span></label><div id="portalAccessFields" class="hidden"><label>Senha inicial do portal<input name="password" type="password" minlength="8" maxlength="72" autocomplete="new-password"></label><p>O e-mail e a senha serão usados para entrar no portal.</p></div>` : ""}`, "client");
      const checkbox = document.querySelector('[name="createAccount"]');
      if (checkbox) checkbox.addEventListener("change", () => {
        $("#portalAccessFields").classList.toggle("hidden", !checkbox.checked);
        const password = document.querySelector('[name="password"]');
        password.required = checkbox.checked;
        document.querySelector('[name="email"]').required = checkbox.checked;
        if (!checkbox.checked) password.value = "";
      });
      return;
    }
    if (action === "new-order") {
      vehicles = await api("/vehicles");
      if (!vehicles.length) throw new Error("Cadastre um veículo antes de criar uma ordem.");
      return form("Nova ordem de serviço", `<label>Veículo e proprietário<select name="vehicleId" required>${vehicles.map((v) => `<option value="${escapeHtml(v.id)}">${escapeHtml(v.plate)} · ${escapeHtml(v.model)} · ${escapeHtml(v.client.name)}</option>`).join("")}</select></label><label>Problema<textarea name="problem" required></textarea></label>`, "order");
    }
    if (action === "order") return orderDetail(id);
    if (action === "delivery") {
      const reserved = await api("/orders/" + id + "/delivery");
      return form("Confirmar entrega", `<input type="hidden" name="id" value="${escapeHtml(id)}"><p>Informe o uso efetivo de cada peça; o restante da reserva será liberado.</p>${reserved.map((r) => `<label>${escapeHtml(r.name)} · reservado: ${escapeHtml(r.reserved)} ${escapeHtml(r.unit)}<input type="number" name="used.${escapeHtml(r.itemId)}" value="${escapeHtml(r.reserved)}" min="0" max="${escapeHtml(r.reserved)}" step="0.01" required></label>`).join("") || "<p>Esta ordem não possui peças reservadas.</p>"}`, "delivery");
    }
    if (action === "budgets") return await showBudgets(id, false);
    if (action === "history" || action === "portal-history") {
      const portal = action === "portal-history";
      const history = await api((portal ? "/portal/orders/" : "/orders/") + id + "/history");
      $("#app").innerHTML = officeViews.history(history);
      return;
    }
    if (action === "rework") return form("Enviar para retrabalho", `<input type="hidden" name="id" value="${escapeHtml(id)}"><label>Motivo<textarea name="reason" required maxlength="1000"></textarea></label>`, "rework");
    if (action === "block-parts") return form("Interromper por falta de peças", `<input type="hidden" name="id" value="${escapeHtml(id)}"><p>Descreva o problema. Uma etapa em andamento será pausada.</p><label>Motivo<textarea name="reason" required maxlength="1000"></textarea></label>`, "block-parts");
    if (action === "resume-parts") {
      if (!window.confirm("Confirma que a falta de peças foi regularizada? A etapa continuará pausada até ser retomada manualmente.")) return;
      await api("/orders/" + id + "/budgets/resume-after-parts", request("POST")); return await show(currentView);
    }
    if (action === "execution") return await showExecution(id);
    if (action === "execution-transition") { await api("/orders/" + id + "/execution-steps/" + b.dataset.step + "/" + b.dataset.op, request("POST")); return await showExecution(id); }
    if (action === "open-notification") {
      const n = notifications.find((item) => item.id === id);
      if (!n || !n.targetOrderId) throw new Error("Ordem não encontrada.");
      if (!n.read) await api("/notifications/" + id + "/read", request("PATCH"));
      if (user.role === "CLIENTE") {
        if (n.targetView === "budget") return await showBudgets(n.targetOrderId, true);
        const ownOrders = await api("/portal/orders");
        const order = ownOrders.find((o) => o.id === n.targetOrderId);
        if (!order) throw new Error("Ordem não disponível.");
        $("#app").innerHTML = `<div class="integration-card"><h2>${escapeHtml(order.number)} · ${escapeHtml(order.plate)}</h2><p>${escapeHtml(order.vehicle)}</p><p>${escapeHtml(order.problem)}</p><p>Etapa: ${escapeHtml(labels[order.stage] || order.stage)} · Progresso: ${Number(order.progress)}%</p><button class="btn" data-action="portal-budgets" data-id="${escapeHtml(order.id)}">Ver orçamento</button> <button class="btn" data-action="portal-photos" data-id="${escapeHtml(order.id)}">Ver fotos</button> <button class="btn" data-action="portal-history" data-id="${escapeHtml(order.id)}">Histórico</button> <button class="btn" data-action="back">Voltar</button></div>`;
        return;
      }
      orders = await api("/orders"); return orderDetail(n.targetOrderId);
    }
    if (action === "restock-list") return await showRestocks();
    if (action === "restock-new") return form("Solicitar reposição", `<label>Peça<select name="itemId" required>${stock.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)} · disponível ${escapeHtml(item.quantity - item.reservedQuantity)} ${escapeHtml(item.unit)}</option>`).join("")}</select></label><label>Quantidade<input name="quantity" type="number" min="0.01" max="9999999999.99" step="0.01" required></label><label>Observação<textarea name="note" maxlength="1000"></textarea></label>`, "restock-create");
    if (action === "restock-resolve") {
      if (!window.confirm(b.dataset.op === "receive" ? "Confirma o recebimento integral da quantidade solicitada? Ela será adicionada ao estoque." : "Confirma o cancelamento desta solicitação?")) return;
      await api("/stock/restock-requests/" + id + "/" + b.dataset.op, request("POST")); return await showRestocks();
    }
    if (action === "open-kanban") return await show("kanban");
    if (action === "photos" || action === "portal-photos") return await showPhotos(id, action === "portal-photos");
    if (action === "portal-budgets") return await showBudgets(id, true);
    if (action === "publish-budget") {
      await api("/orders/" + id + "/budgets", request("POST"));
      return await showBudgets(id, false);
    }
    if (action === "portal-decision") {
      const message = { APROVAR: "Confirma a aprovação deste orçamento?", RECUSAR: "Confirma a recusa? A ordem será encerrada.", SOLICITAR_ALTERACAO: "Confirma a solicitação de alteração deste orçamento?" }[b.dataset.decision];
      if (!message || !window.confirm(message)) return;
      await api("/portal/orders/" + id + "/budgets/" + b.dataset.budget + "/decision", request("POST", { decision: b.dataset.decision }));
      return await showBudgets(id, true);
    }
    if (action === "retry-reservation") {
      await api("/orders/" + id + "/budgets/retry-reservation", request("POST"));
      return await show(currentView);
    }
    if (action === "planned") return await plannedItems(id);
    if (action === "remove-planned") {
      await api("/orders/" + id + "/planned-items/" + b.dataset.item, request("DELETE"));
      return await plannedItems(id);
    }
    if (action === "add-planned") return form("Adicionar item previsto", `<input type="hidden" name="orderId" value="${escapeHtml(id)}">
      <label>Tipo<select name="itemType"><option value="PECA">Peça</option><option value="MAO_DE_OBRA">Mão de obra</option></select></label>
      <label>Peça cadastrada (somente para peça)<select name="stockItemId"><option value="">Selecione</option>${stock.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)} · saldo ${escapeHtml(s.quantity)} ${escapeHtml(s.unit)}</option>`).join("")}</select></label>
      <label>Descrição (somente mão de obra)<input name="description" maxlength="255"></label>
      <label>Quantidade<input name="quantity" type="number" min="0.01" step="0.01" required></label>
      <label>Valor unitário previsto<input name="unitPrice" type="number" min="0" step="0.01" required></label>`, "planned-item");
    if (action === "diagnosis") {
      const d = await api("/orders/" + id + "/diagnosis") || {};
      const order = orders.find((item) => item.id === id);
      if (order?.closedAt || order?.stage !== "DIAGNOSTICO") {
        $("#app").innerHTML = `<h2>Diagnóstico</h2><div class="integration-card"><p><strong>Avarias:</strong> ${escapeHtml(d.damages || "Não registradas")}</p><p><strong>Sintomas:</strong> ${escapeHtml(d.symptoms || "Não registrados")}</p><p><strong>Observações:</strong> ${escapeHtml(d.observations || "Nenhuma")}</p><p>${d.completed ? "Concluído" : "Não concluído"}</p></div><button class="btn" data-action="order" data-id="${escapeHtml(id)}">Voltar à ordem</button>`;
        return;
      }
      return form("Diagnóstico", `<input type="hidden" name="id" value="${escapeHtml(id)}"><label>Avarias<textarea name="damages" maxlength="2000">${escapeHtml(d.damages || "")}</textarea></label><label>Sintomas<textarea name="symptoms" maxlength="2000">${escapeHtml(d.symptoms || "")}</textarea></label><label>Observações técnicas<textarea name="observations" maxlength="2000">${escapeHtml(d.observations || "")}</textarea></label><label><span><input name="completed" type="checkbox" style="width:auto" ${d.completed ? "checked" : ""}> Diagnóstico concluído</span></label>`, "diagnosis");
    }
    if (action === "order-patch") await api("/orders/" + id + "/" + b.dataset.op, request("PATCH"));
    else if (action === "decision") await api("/orders/" + id + "/decision", request("PATCH", { approved: b.dataset.approved === "true" }));
    else if (action === "budget") return form("Orçamento", `<input type="hidden" name="id" value="${escapeHtml(id)}"><label>Valor<input type="number" name="value" min="0.01" step="0.01" required></label>`, "budget");
    else if (action === "checklist") {
      const order = orders.find((item) => item.id === id);
      let checks = [];
      try { checks = JSON.parse(order.checklist); } catch { checks = []; }
      if (order.closedAt || order.stage !== "CONTROLE_QUALIDADE") {
        $("#app").innerHTML = `<h2>Checklist de qualidade</h2><div class="integration-card">${["Estrutura e alinhamento", "Funilaria", "Pintura", "Montagem", "Limpeza e entrega técnica"].map((item, i) => `<p>${checks[i] ? "✓" : "○"} ${item}</p>`).join("")}</div><button class="btn" data-action="order" data-id="${escapeHtml(id)}">Voltar à ordem</button>`;
        return;
      }
      return form("Checklist de qualidade", `<input type="hidden" name="id" value="${escapeHtml(id)}">${["Estrutura e alinhamento", "Funilaria", "Pintura", "Montagem", "Limpeza e entrega técnica"].map((x, i) => `<label><span><input style="width:auto" type="checkbox" name="check" ${checks[i] ? "checked" : ""}> ${x}</span></label>`).join("")}`, "checklist");
    }
    else if (action === "move-stock") return form("Movimentar estoque", '<label>Item<input name="itemName" required></label><label>Tipo<select name="type"><option value="ENTRADA">Entrada</option><option value="SAIDA">Saída</option></select></label><label>Quantidade<input name="quantity" type="number" min="0.01" step="0.01" required></label><label>Unidade<input name="unit" value="un" required></label><label>Motivo<input name="reason"></label>', "movement");
    else if (action === "edit-stock") {
      const s = stock.find((item) => item.id === id);
      return form("Editar estoque", `<input type="hidden" name="id" value="${escapeHtml(s.id)}"><label>Nome<input name="name" value="${escapeHtml(s.name)}" required></label><label>Código<input name="code" value="${escapeHtml(s.code)}" required></label><p>Saldo físico: ${escapeHtml(s.quantity)} ${escapeHtml(s.unit)}. Para ajustá-lo, registre uma movimentação.</p><input type="hidden" name="quantity" value="${escapeHtml(s.quantity)}"><label>Ponto de reposição<input type="number" name="reorderPoint" min="0" step="0.01" value="${s.reorderPoint}" required></label><label>Unidade<input name="unit" value="${escapeHtml(s.unit)}" required></label>`, "stock");
    } else if (action === "read") await api("/notifications/" + id + "/read", request("PATCH"));
    else if (action === "read-all") await api("/notifications/read-all", request("POST"));
    else if (action === "toggle-user") await api("/users/" + id + "/toggle", request("PATCH"));
    await show(currentView);
  } catch (error) { showError(error); } finally { b.disabled = false; }
});
$("#app").addEventListener("submit", async (event) => {
  const f = event.target.closest("[data-submit]"); if (!f) return;
  event.preventDefault(); $("#error").textContent = ""; const button = f.querySelector('[type="submit"]'); button.disabled = true;
  const d = Object.fromEntries(new FormData(f)); const action = f.dataset.submit;
  try {
    if (action === "restock-create") {
      await api("/stock/restock-requests", request("POST", {itemId:d.itemId, quantity:Number(d.quantity), note:d.note})); return await showRestocks();
    }
    if (action === "photo-upload") {
      button.textContent = "Enviando…";
      const formData = new FormData(f); formData.set("visibleToClient", f.elements.visibleToClient.checked ? "true" : "false");
      await api("/orders/" + d.id + "/photos", {method:"POST", body:formData}); return await showPhotos(d.id, false);
    }
    if (action === "block-parts") {
      if (!d.reason.trim()) throw new Error("Informe o motivo da interrupção.");
      await api("/orders/" + d.id + "/budgets/block-for-parts", request("POST", {reason:d.reason})); return await show(currentView);
    }
    if (action === "execution-start") { await api("/orders/" + d.id + "/execution-steps", request("POST", { kind: d.kind })); return await showExecution(d.id); }
    if (action === "rework") {
      if (!d.reason.trim()) throw new Error("Informe o motivo do retrabalho.");
      await api("/orders/" + d.id + "/rework", request("POST", { reason: d.reason }));
      return await show(currentView);
    }
    if (action === "delivery") {
      if (!window.confirm("Confirma a entrega e a baixa das quantidades informadas?")) return;
      const items = [...f.querySelectorAll('[name^="used."]')].map((input) => ({ itemId: input.name.slice(5), usedQuantity: Number(input.value) }));
      await api("/orders/" + d.id + "/delivery", request("POST", { items }));
      return await show(currentView);
    }
    if (action === "planned-item") {
      await api("/orders/" + d.orderId + "/planned-items", request("POST", {
        itemType: d.itemType, stockItemId: d.itemType === "PECA" ? (d.stockItemId || null) : null,
        description: d.itemType === "MAO_DE_OBRA" ? d.description : null,
        quantity: Number(d.quantity), unitPrice: Number(d.unitPrice),
      }));
      return await plannedItems(d.orderId);
    }
    if (action === "diagnosis") await api("/orders/" + d.id + "/diagnosis", request("PUT", { damages: d.damages, symptoms: d.symptoms, observations: d.observations, completed: Boolean(d.completed) }));
    else if (action === "vehicle") await api("/vehicles" + (d.id ? "/" + d.id : ""), request(d.id ? "PUT" : "POST", { clientId: d.clientId, plate: d.plate, model: d.model, brand: d.brand, modelYear: d.modelYear ? Number(d.modelYear) : null }));
    else if (action === "link-client") await api("/clients/" + d.id + "/user", request("PATCH", { userId: d.userId || null }));
    else if (action === "create-user") await api("/users", request("POST", d));
    else if (action === "update-user") await api("/users/" + d.id, request("PUT", { name: d.name, email: d.email, role: d.role }));
    else if (action === "reset-password") await api("/users/" + d.id + "/password", request("PATCH", { password: d.password }));
    else if (action === "client") {
      const details = {name:d.name,phone:d.phone,email:d.email,plate:d.plate,vehicle:d.vehicle};
      if (d.createAccount) {
        if (!d.email || !d.password || d.password.length < 8) throw new Error("Informe e-mail e senha de pelo menos 8 caracteres para criar o acesso.");
        await api("/clients/with-account", request("POST", {...details,password:d.password}));
      } else await api("/clients", request("POST", details));
    }
    else if (action === "order") await api("/orders", request("POST", d));
    else if (action === "budget") await api("/orders/" + d.id + "/budget", request("PATCH", { value: Number(d.value) }));
    else if (action === "checklist") await api("/orders/" + d.id + "/checklist", request("PATCH", { checklist: [...f.querySelectorAll('[name="check"]')].map((x) => x.checked) }));
    else if (action === "movement") await api("/stock/movements", request("POST", { ...d, quantity: Number(d.quantity) }));
    else if (action === "stock") await api("/stock/" + d.id, request("PUT", { name: d.name, code: d.code, quantity: Number(d.quantity), reorderPoint: Number(d.reorderPoint), unit: d.unit }));
    await show(currentView);
  } catch (error) { showError(error); } finally { button.disabled = false; if (action === "photo-upload") button.textContent = "Enviar foto"; }
});
if (token) start().catch((error) => { logout(); $("#loginError").textContent = error.message; });
