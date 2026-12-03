"use strict";

// Componentes do protótipo original alimentados pelas respostas da API.
const officeViews = (() => {
  const badgeColors = {
    RECEPCAO_CHECKIN: "blue", DIAGNOSTICO: "blue", AGUARDANDO_APROVACAO: "amber",
    AGUARDANDO_INICIO: "amber", EXECUCAO: "cyan", AGUARDANDO_PECAS: "red",
    CONTROLE_QUALIDADE: "green", PRONTO_ENTREGA: "green",
  };
  const searchKey = (value) => String(value ?? "").toLocaleLowerCase("pt-BR")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const date = (value) => value ? new Date(value).toLocaleString("pt-BR") : "—";

  function heading(title, description, actions = "") {
    return '<div class="page-head"><div><h1>' + escapeHtml(title) + '</h1><p>' +
      escapeHtml(description) + '</p></div><div class="actions">' + actions + '</div></div>';
  }
  function orderButton(order) {
    return '<button class="btn sm" data-action="order" data-id="' + escapeHtml(order.id) + '">Abrir ordem</button>';
  }
  function badge(order) {
    const label = order.closedAt
      ? (order.closedReason === "RECUSA" ? "Encerrada por recusa" : "Encerrada")
      : (labels[order.stage] || order.stage);
    const color = order.closedAt ? "blue" : (badgeColors[order.stage] || "blue");
    return '<span class="badge ' + color + '">' + escapeHtml(label) + '</span>';
  }
  function table(headers, rows) {
    return '<div class="table-wrap"><table class="data-table"><thead><tr>' +
      headers.map((h) => '<th scope="col">' + escapeHtml(h) + '</th>').join("") +
      '</tr></thead><tbody>' + (rows || '<tr><td colspan="' + headers.length +
      '">Nenhum registro encontrado.</td></tr>') + '</tbody></table></div>';
  }
  function kanban(orders, query) {
    const active = orders.filter((o) => !o.closedAt && searchKey([
      o.number, o.plate, o.vehicle, o.client?.name, o.ownerInitials,
    ].join(" ")).includes(searchKey(query.trim())));
    return Object.entries(labels).map(([stage, label]) => {
      const column = active.filter((o) => o.stage === stage);
      return '<section class="kanban-col"><div class="kanban-title"><strong>' + escapeHtml(label) +
        '</strong><span>' + column.length + '</span></div>' +
        (column.map((o) => '<article class="kanban-card"><span class="tag">' + escapeHtml(o.number) +
          ' · ' + escapeHtml(o.plate) + '</span><h4>' + escapeHtml(o.vehicle) + '</h4><p>' +
          escapeHtml(o.problem) + '</p><p>' + escapeHtml(o.client?.name) + '</p><div class="kanban-foot">' +
          '<span class="mini-avatar" title="Responsável">' + escapeHtml(o.ownerInitials) + '</span>' +
          orderButton(o) + '</div></article>').join("") || '<p class="empty">Nenhuma ordem</p>') + '</section>';
    }).join("");
  }
  function ordersTable(orders, query, stage) {
    const rows = orders.filter((o) => (!stage || (stage === "ENCERRADA" ? o.closedAt : !o.closedAt && o.stage === stage))
      && searchKey([o.number, o.plate, o.vehicle, o.client?.name].join(" ")).includes(searchKey(query.trim())));
    return table(["OS", "Cliente / veículo", "Problema", "Situação", "Valor", "Ações"],
      rows.map((o) => '<tr><td><strong>' + escapeHtml(o.number) + '</strong><div class="muted">' +
        escapeHtml(o.plate) + '</div></td><td><strong>' + escapeHtml(o.client?.name) +
        '</strong><div class="muted">' + escapeHtml(o.vehicle) + '</div></td><td>' +
        escapeHtml(o.problem) + '</td><td>' + badge(o) + '</td><td>' + money(o.value) +
        '</td><td>' + orderButton(o) + '</td></tr>').join(""));
  }
  function auditTable(entries, query, from, to, orderNumbers = {}) {
    const rows = entries.filter((entry) => {
      const localDate = new Date(entry.createdAt).toLocaleDateString("sv-SE");
      return (!from || localDate >= from) && (!to || localDate <= to) && searchKey([
        entry.user?.name, entry.action, entry.target, orderNumbers[entry.target], entry.detail,
      ].join(" ")).includes(searchKey(query.trim()));
    });
    const actionLabels = {
      OS_CRIADA: "OS criada", ETAPA_AVANCADA: "Etapa avançada",
      ETAPA_FINISH: "Etapa concluída", DIAGNOSTICO_CONCLUIDO: "Diagnóstico concluído",
      ORCAMENTO_PUBLICADO: "Orçamento publicado", ORCAMENTO_APROVADO: "Orçamento aprovado",
      ORCAMENTO_RECUSADO: "Orçamento recusado",
      ETAPA_INICIADA: "Etapa iniciada", ITEM_PREVISTO_CRIADO: "Item previsto criado",
    };
    const actionLabel = (action) => actionLabels[action] || action.replaceAll("_", " ").toLocaleLowerCase("pt-BR")
      .replace(/^./, (first) => first.toLocaleUpperCase("pt-BR"));
    return table(["Data", "Usuário", "Ação", "Alvo", "Detalhe"],
      rows.map((entry) => '<tr><td>' + date(entry.createdAt) + '</td><td>' +
        escapeHtml(entry.user?.name || "Sistema") + '</td><td><span title="' +
        escapeHtml(entry.action) + '">' + escapeHtml(actionLabel(entry.action)) +
        '</span></td><td>' + (orderNumbers[entry.target]
          ? '<button class="btn sm" data-action="order" data-id="' + escapeHtml(entry.target) +
            '">' + escapeHtml(orderNumbers[entry.target]) + '</button>'
          : escapeHtml(entry.target)) + '</td><td>' + escapeHtml(entry.detail) +
        '</td></tr>').join(""));
  }
  function reports(data) {
    return '<div class="kpis"><div class="card kpi"><div class="kpi-top">Entregas confirmadas</div><strong>' +
      data.count + '</strong></div><div class="card kpi"><div class="kpi-top">Valor orçado das OS entregues</div><strong>' +
      money(data.totalBudget) + '</strong></div><div class="card kpi"><div class="kpi-top">Valor médio por OS</div><strong>' +
      money(data.averageBudget) + '</strong></div></div>' +
      table(["OS", "Cliente / veículo", "Entrega", "Valor orçado", "Ações"], data.orders.map((order) =>
        '<tr><td>' + escapeHtml(order.number) + '</td><td>' + escapeHtml(order.client) +
        '<div class="muted">' + escapeHtml(order.vehicle) + ' · ' + escapeHtml(order.plate) +
        '</div></td><td>' + date(order.deliveredAt) + '</td><td>' + money(order.budgetValue) +
        '</td><td><button class="btn sm" data-action="order" data-id="' + escapeHtml(order.id) +
        '">Abrir ordem</button></td></tr>').join(""));
  }

  function operations(data) {
    const duration = (millis) => {
      const seconds = Math.floor(millis / 1000);
      const hours = Math.floor(seconds / 3600);
      const minutes = Math.floor((seconds % 3600) / 60);
      return (hours ? hours + ' h ' : '') + minutes + ' min ' + (seconds % 60) + ' s';
    };
    const stageRows = data.stages.filter((stage) => stage.count > 0).sort((a, b) => b.count - a.count)
      .map((stage) => '<tr><td>' + escapeHtml(labels[stage.stage] || stage.stage) +
        '</td><td>' + stage.count + '</td><td>' + stage.oldestOrderDays + ' dia(s)</td></tr>').join("");
    const staffRows = data.staff.map((person) => '<tr><td>' + escapeHtml(person.name) +
      '</td><td>' + person.completedSteps + '</td><td>' + duration(person.activeMillis) + '</td></tr>').join("");
    return '<div class="kpis"><div class="card kpi"><div class="kpi-top">OS em andamento</div><strong>' +
      data.activeOrders + '</strong></div><div class="card kpi"><div class="kpi-top">Aguardando decisão, início ou peças</div><strong>' +
      data.waitingOrders + '</strong></div><div class="card kpi"><div class="kpi-top">Etapas concluídas no período</div><strong>' +
      data.completedSteps + '</strong></div><div class="card kpi"><div class="kpi-top">Tempo ativo concluído no período</div><strong>' +
      duration(data.staff.reduce((sum, person) => sum + person.activeMillis, 0)) + '</strong></div></div>' +
      '<div class="report-panels"><section class="card"><div class="card-body"><h2>Gargalos atuais</h2>' +
      '<p class="muted">OS abertas por etapa. A idade mostra quantos dias tem a OS mais antiga, desde a abertura.</p>' +
      table(["Etapa", "OS", "OS mais antiga"], stageRows) + '</div></section>' +
      '<section class="card"><div class="card-body"><h2>Atividade por profissional</h2>' +
      '<p class="muted">Etapas concluídas no período, atribuídas a quem iniciou cada etapa. Pausas não contam como tempo ativo.</p>' +
      table(["Profissional", "Etapas", "Tempo ativo"], staffRows) + '</div></section></div>';
  }

  function history(data) {
    const events = data.events.map((event) => '<article class="integration-card"><strong>' +
      escapeHtml(event.title) + '</strong><p class="muted">' + date(event.at) +
      (event.actor ? ' · ' + escapeHtml(event.actor) : '') + '</p>' +
      (event.detail ? '<p>' + escapeHtml(event.action === 'ETAPA_AVANCADA' ? (labels[event.detail] || event.detail) : event.detail) + '</p>' : '') + '</article>').join("");
    return heading('Histórico da ' + data.number,
      'Etapa atual: ' + (labels[data.stage] || data.stage) +
      (data.closedReason ? ' · Encerrada' : '')) +
      (events || '<p>Nenhum evento registrado.</p>') +
      '<button class="btn" data-action="back">Voltar</button>';
  }

  return { heading, kanban, ordersTable, auditTable, reports, operations, history, badge };
})();
