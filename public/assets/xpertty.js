(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var hideValues = false;
  try { hideValues = localStorage.getItem('xp_hide') === '1'; } catch (e) {}
  var kz = function (n) { return hideValues ? '•••• Kz' : Number(n || 0).toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ') + ' Kz'; };
  var dt = function (iso) { return iso ? new Date(iso).toLocaleString('pt-PT', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—'; };
  var STATUS = { paid: 'Aprovada', pending: 'Pendente', refused: 'Recusada', expired: 'Expirada', refunded: 'Reembolsada' };
  var badge = function (s) { return '<span class="badge b-' + s + '">' + (STATUS[s] || s) + '</span>'; };
  var EVENTS = [
    ['order.created', 'Pedido criado (referência gerada)'],
    ['order.paid', 'Pagamento aprovado'],
    ['order.refused', 'Pagamento recusado'],
    ['order.refunded', 'Reembolso'],
    ['order.pending', 'Voltou a pendente']
  ];

  // ---------------- API ----------------
  function api(path, opts) {
    opts = opts || {};
    return fetch('/api/' + path, {
      method: opts.method || 'GET',
      headers: opts.body ? { 'Content-Type': 'application/json' } : {},
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      credentials: 'same-origin'
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (r.status === 401 && path.indexOf('admin/login') < 0 && path.indexOf('admin/setup') < 0) { showAuth(true); throw new Error(d.error || 'Sessão expirada'); }
        if (!r.ok) throw new Error(d.error || 'Erro ' + r.status);
        return d;
      });
    });
  }

  function toast(msg, type) {
    var el = document.createElement('div');
    el.className = 'toast' + (type === 'error' ? ' error' : '');
    el.textContent = msg;
    $('#toasts').appendChild(el);
    setTimeout(function () { el.remove(); }, 3800);
  }

  function confirmBox(title, text, okLabel, danger, withNote) {
    return new Promise(function (resolve) {
      $('#modalBox').innerHTML = '<h3>' + esc(title) + '</h3><p>' + text + '</p>' +
        (withNote ? '<label>Observação (opcional)<input id="mNote" maxlength="300" placeholder="Ex.: comprovativo recebido no WhatsApp"></label>' : '') +
        '<div class="modal-actions"><button class="btn" data-a="0">Cancelar</button><button class="btn ' + (danger ? 'danger' : 'primary') + '" data-a="1">' + esc(okLabel) + '</button></div>';
      $('#modal').classList.remove('hidden');
      $('#modalBox').onclick = function (e) {
        var a = e.target.getAttribute('data-a');
        if (a === null) return;
        var note = $('#mNote') ? $('#mNote').value : '';
        $('#modal').classList.add('hidden');
        resolve(a === '1' ? { note: note } : null);
      };
    });
  }

  // ---------------- Auth ----------------
  var authMode = 'login';
  function showAuth(isSetupDone, noRedis) {
    $('#app').classList.add('hidden');
    $('#auth').classList.remove('hidden');
    $('#noRedis').classList.toggle('hidden', !noRedis);
    $('#authForm').classList.toggle('hidden', !!noRedis);
    authMode = isSetupDone ? 'login' : 'setup';
    $('#authTitle').textContent = isSetupDone ? 'Entrar no painel' : 'Criar acesso de administrador';
    $('#authSub').textContent = isSetupDone ? 'Acesse a sua conta para gerir vendas e integrações.' : 'Primeiro acesso: defina o email e a senha que vão proteger o painel.';
    $('#aPass2Wrap').classList.toggle('hidden', isSetupDone);
    $('#aPass').setAttribute('autocomplete', isSetupDone ? 'current-password' : 'new-password');
    $('#authBtn').textContent = isSetupDone ? 'Entrar' : 'Criar acesso';
  }

  $('#authForm').addEventListener('submit', function (e) {
    e.preventDefault();
    $('#authErr').textContent = '';
    var email = $('#aEmail').value, pass = $('#aPass').value;
    if (authMode === 'setup' && pass !== $('#aPass2').value) { $('#authErr').textContent = 'As senhas não coincidem.'; return; }
    $('#authBtn').disabled = true;
    api(authMode === 'setup' ? 'admin/setup' : 'admin/login', { method: 'POST', body: { email: email, password: pass } })
      .then(function () { $('#aPass').value = ''; $('#aPass2').value = ''; boot(); })
      .catch(function (err) { $('#authErr').textContent = err.message; })
      .then(function () { $('#authBtn').disabled = false; });
  });

  $('#logoutBtn').onclick = function () { api('admin/logout', { method: 'POST' }).catch(function () {}).then(function () { showAuth(true); }); };
  $('#menuBtn').onclick = function () { $('#sidebar').classList.toggle('open'); };
  $('#moreBtn').onclick = function (e) { e.preventDefault(); $('#sidebar').classList.toggle('open'); };
  document.addEventListener('click', function (e) {
    if ($('#sidebar').classList.contains('open') && !e.target.closest('#sidebar') && !e.target.closest('#menuBtn') && !e.target.closest('#moreBtn')) $('#sidebar').classList.remove('open');
    if (!e.target.closest('.me-menu')) $('#mePop').classList.add('hidden');
  });
  $('#meBtn').onclick = function () { $('#mePop').classList.toggle('hidden'); };
  function paintEye() {
    $('#eyeIc').innerHTML = hideValues
      ? '<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61M2 2l20 20"/>'
      : '<path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/>';
    $('#eyeBtn').title = hideValues ? 'Mostrar valores' : 'Ocultar valores';
  }
  paintEye();
  $('#eyeBtn').onclick = function () { hideValues = !hideValues; try { localStorage.setItem('xp_hide', hideValues ? '1' : '0'); } catch (e) {} paintEye(); route(); };
  $('#themeBtn').onclick = function () {
    var next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('xp_theme', next); } catch (e) {}
    var m = document.querySelector('meta[name=theme-color]'); if (m) m.content = next === 'dark' ? '#070b1a' : '#0033cc';
  };
  function greet() {
    var h = new Date().getHours();
    return (h < 12 ? 'Bom dia' : h < 19 ? 'Boa tarde' : 'Boa noite') + ' 👋';
  }

  function boot() {
    api('admin/status').then(function (s) {
      if (!s.redis) return showAuth(false, true);
      if (!s.admin) return showAuth(s.setup);
      $('#auth').classList.add('hidden');
      $('#app').classList.remove('hidden');
      $('#meEmail').textContent = s.admin.email;
      $('#meAvatar').textContent = s.admin.email.charAt(0).toUpperCase();
      route();
      refreshBadge();
    }).catch(function (e) { toast(e.message, 'error'); });
  }

  // ---------------- Router ----------------
  var TITLES = { dashboard: 'Dashboard', vendas: 'Vendas', produtos: 'Produtos', pagamentos: 'Pagamentos', integracoes: 'Integrações', webhooks: 'Webhooks', configuracoes: 'Configurações' };
  var settingsCache = null;
  var timers = [];
  function clearTimers() { timers.forEach(clearInterval); timers = []; }

  function route() {
    clearTimers();
    var r = (location.hash.replace(/^#\//, '') || 'dashboard').split('?')[0];
    if (!TITLES[r]) r = 'dashboard';
    $$('#sidebar nav a, #bottomNav a').forEach(function (a) { a.classList.toggle('active', a.getAttribute('data-r') === r); });
    $('#hello').textContent = greet();
    $('#pageTitle').textContent = TITLES[r];
    $('#topActions').innerHTML = '';
    $('#sidebar').classList.remove('open');
    $('#view').innerHTML = '<div class="spinner"></div>';
    VIEWS[r]();
  }
  window.addEventListener('hashchange', function () { if (!$('#app').classList.contains('hidden')) route(); });

  function refreshBadge() {
    api('admin/stats?days=7').then(function (s) { $('#pendingBadge').textContent = s.pendingCount || ''; }).catch(function () {});
  }

  function loadSettings() {
    return api('admin/settings').then(function (s) { settingsCache = s; return s; });
  }
  function saveSettings(patch) {
    return api('admin/settings', { method: 'PUT', body: patch }).then(function (s) { settingsCache = s; toast('Alterações guardadas'); return s; })
      .catch(function (e) { toast(e.message, 'error'); throw e; });
  }

  // ---------------- Dashboard ----------------
  var dashDays = 30;
  function chartSvg(data) {
    var W = 800, H = 220, pad = 28, n = data.length || 1;
    var max = Math.max.apply(null, data.map(function (d) { return d.revenue; }).concat([1]));
    var bw = (W - pad * 2) / n;
    var bars = data.map(function (d, i) {
      var h = (d.revenue / max) * (H - pad * 2);
      return '<rect class="bar" rx="3" x="' + (pad + i * bw + bw * 0.18) + '" y="' + (H - pad - h) + '" width="' + Math.max(2, bw * 0.64) + '" height="' + Math.max(h, d.revenue ? 2 : 0) + '"><title>' + d.date.split('-').reverse().join('/') + ' — ' + kz(d.revenue) + ' (' + d.paid + ' vendas)</title></rect>';
    }).join('');
    var lines = [0, 0.5, 1].map(function (f) {
      var y = H - pad - f * (H - pad * 2);
      return '<line class="gridl" x1="' + pad + '" x2="' + (W - pad) + '" y1="' + y + '" y2="' + y + '"/><text x="' + pad + '" y="' + (y - 4) + '" text-anchor="start">' + (f ? kz(Math.round(max * f)) : '') + '</text>';
    }).join('');
    var step = Math.ceil(n / 8);
    var labels = data.map(function (d, i) {
      return i % step === 0 ? '<text x="' + (pad + i * bw + bw / 2) + '" y="' + (H - 8) + '" text-anchor="middle">' + d.date.slice(8, 10) + '/' + d.date.slice(5, 7) + '</text>' : '';
    }).join('');
    var defs = '<defs><linearGradient id="xpGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#00cc00"/><stop offset="1" stop-color="#0033cc"/></linearGradient></defs>';
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" style="stroke:none">' + defs + lines + bars + labels + '</svg>';
  }

  function kpi(label, value, sub, icon, hl) {
    return '<div class="card kpi' + (hl ? ' hl' : '') + '"><div class="l"><span class="i">' + icon + '</span>' + label + '</div><div class="v">' + value + '</div><div class="s">' + sub + '</div></div>';
  }
  var IC = {
    money: '<svg viewBox="0 0 24 24"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>',
    bag: '<svg viewBox="0 0 24 24"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/></svg>',
    clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>',
    ticket: '<svg viewBox="0 0 24 24"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>'
  };

  function viewDashboard() {
    $('#topActions').innerHTML = '<div class="seg" id="seg">' + [[1, 'Hoje'], [7, '7 dias'], [30, '30 dias'], [90, '90 dias']].map(function (p) {
      return '<button data-d="' + p[0] + '" class="' + (p[0] === dashDays ? 'on' : '') + '">' + p[1] + '</button>';
    }).join('') + '</div>';
    $('#seg').onclick = function (e) { var d = e.target.getAttribute('data-d'); if (d) { dashDays = Number(d); route(); } };
    Promise.all([api('admin/stats?days=' + dashDays), api('admin/orders?days=' + dashDays)]).then(function (r) {
      var s = r[0], orders = r[1].orders.slice(0, 6);
      var bumps = Object.keys(s.bumpStats);
      var goals = [1e6, 1e7, 1e8, 1e9];
      var total = s.lifetimeRevenue || s.revenue;
      var goal = goals.filter(function (g) { return g > total; })[0] || goals[goals.length - 1];
      var gLabel = function (g) { return g >= 1e9 ? '1 B' : g >= 1e6 ? (g / 1e6) + ' M' : g; };
      var pct = Math.min(100, total / goal * 100);
      var funnel = [
        ['Referências geradas', s.totalCount, '#0033cc'],
        ['Pagamentos aprovados', s.paidCount, '#00cc00'],
        ['Pendentes', s.pendingCount, '#f5a524']
      ];
      var fMax = Math.max(1, s.totalCount);
      $('#view').innerHTML =
        '<div class="card journey"><div class="badge-plaque">' + gLabel(goal) + '</div><div class="grow"><div class="t"><span>Jornada Xpertty — próxima placa: <b>' + (hideValues ? '••••' : gLabel(goal) + ' Kz') + '</b></span><span><b>' + kz(total) + '</b> faturados</span></div><div class="bar"><div style="width:' + pct.toFixed(1) + '%"></div></div></div></div>' +
        '<div class="kpis">' +
        kpi('Faturamento aprovado', kz(s.revenue), s.paidCount + ' vendas aprovadas', IC.money, true) +
        kpi('Vendas aprovadas', s.paidCount, 'de ' + s.totalCount + ' pedidos gerados', IC.bag) +
        kpi('Aguardando pagamento', kz(s.pendingValue), s.pendingCount + ' referências pendentes', IC.clock) +
        kpi('Ticket médio', kz(s.ticket), 'Aprovação: ' + Math.round(s.conversion * 100) + '%', IC.ticket) +
        '</div>' +
        '<div class="grid" style="grid-template-columns:minmax(0,2fr) minmax(0,1fr);margin-top:16px" id="dashGrid">' +
        '<div class="card"><div class="card-h"><h3>Faturamento por dia</h3></div><div class="card-b">' + chartSvg(s.byDay) + '</div></div>' +
        '<div class="grid" style="align-content:start">' +
        '<div class="card"><div class="card-h"><h3>Funil de conversão</h3></div><div class="funnel">' + funnel.map(function (f) {
          return '<div class="step"><div class="row"><span>' + f[0] + '</span><span>' + f[1] + '</span></div><div class="track"><div style="width:' + (f[1] / fMax * 100) + '%;background:' + f[2] + '"></div></div></div>';
        }).join('') + '<div class="help">Taxa de aprovação: <b style="color:var(--fg)">' + Math.round(s.conversion * 100) + '%</b></div></div></div>' +
        '<div class="card"><div class="card-h"><h3>Order bumps aprovados</h3></div>' +
        (bumps.length ? bumps.map(function (b) { return '<div class="list-row"><span class="grow ellipsis">' + esc(b) + '</span><b>' + s.bumpStats[b] + '</b></div>'; }).join('') : '<div class="empty">Ainda sem order bumps vendidos.</div>') +
        '</div></div></div>' +
        '<div class="card" style="margin-top:16px"><div class="card-h"><h3>Últimas vendas</h3><div class="grow"></div><a class="btn sm" href="#/vendas">Ver todas</a></div>' +
        ordersTable(orders, true) + '</div>';
      if (window.innerWidth < 900) $('#dashGrid').style.gridTemplateColumns = '1fr';
      bindTable();
    }).catch(function (e) { $('#view').innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; });
  }

  // ---------------- Vendas ----------------
  var salesFilter = { status: '', q: '', days: 90 };
  var lastOrders = [];

  function ordersTable(orders, compact) {
    lastOrders = lastOrders.concat(orders);
    if (!orders.length) return '<div class="empty"><svg viewBox="0 0 24 24"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/></svg><div>Nenhuma venda encontrada.</div></div>';
    return '<div class="table-wrap"><table><thead><tr><th>Pedido</th><th>Cliente</th><th>Valor</th>' + (compact ? '' : '<th>Referência</th>') + '<th>Data</th><th>Status</th><th style="text-align:right">Ações</th></tr></thead><tbody>' +
      orders.map(function (o) {
        return '<tr data-id="' + o.id + '"><td class="mono c-id">' + o.id + '</td><td class="cust c-cust"><div class="n">' + esc(o.customer.name) + '</div><div class="e">' + esc(o.customer.phone) + '</div></td>' +
          '<td class="c-val"><b>' + kz(o.total) + '</b>' + (o.items.length > 1 ? '<div class="e muted" style="font-size:12px">+' + (o.items.length - 1) + ' bump(s)</div>' : '') + '</td>' +
          (compact ? '' : '<td class="mono c-ref">' + esc((o.payment && o.payment.reference) || '—') + '</td>') +
          '<td class="muted c-date">' + dt(o.createdAt) + '</td><td class="c-status">' + badge(o.status) + '</td><td class="c-act"><div class="row-actions">' +
          (o.status === 'pending' || o.status === 'expired' ? '<button class="btn sm success" data-act="paid">Aprovar</button><button class="btn sm danger" data-act="refused">Recusar</button>' : '') +
          '</div></td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function bindTable() {
    $$('tbody tr[data-id]').forEach(function (tr) {
      tr.onclick = function (e) {
        var act = e.target.getAttribute('data-act');
        var id = tr.getAttribute('data-id');
        if (act) { e.stopPropagation(); changeStatus(id, act); return; }
        openOrder(id);
      };
    });
  }

  function changeStatus(id, status) {
    var o = lastOrders.filter(function (x) { return x.id === id; })[0];
    var txt = {
      paid: ['Aprovar pagamento', 'Confirma que o pagamento de <b>' + (o ? kz(o.total) : '') + '</b> do pedido <b>' + id + '</b> foi recebido? O cliente recebe o acesso e os eventos de compra são enviados (Pixel, Utmify e webhooks).', 'Aprovar', false],
      refused: ['Recusar pagamento', 'O pedido <b>' + id + '</b> fica como recusado e o evento é enviado aos webhooks.', 'Recusar', true],
      refunded: ['Marcar como reembolsado', 'O pedido <b>' + id + '</b> fica como reembolsado e o evento é enviado.', 'Reembolsar', true],
      pending: ['Voltar a pendente', 'O pedido <b>' + id + '</b> volta a aguardar pagamento.', 'Confirmar', false]
    }[status];
    return confirmBox(txt[0], txt[1], txt[2], txt[3], true).then(function (ok) {
      if (!ok) return;
      return api('admin/orders/' + id + '/status', { method: 'POST', body: { status: status, note: ok.note } }).then(function (r) {
        toast(status === 'paid' ? 'Pagamento aprovado' : 'Pedido atualizado');
        refreshBadge();
        if (!$('#drawer').classList.contains('hidden')) renderDrawer(r.order);
        var current = (location.hash.replace(/^#\//, '') || 'dashboard');
        if (current === 'vendas') loadSales(); else route();
      }).catch(function (e) { toast(e.message, 'error'); });
    });
  }

  function viewVendas() {
    $('#topActions').innerHTML = '<button class="btn sm" id="exportBtn"><svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>Exportar CSV</button>';
    $('#view').innerHTML =
      '<div class="toolbar"><div class="tabs" id="stTabs">' + [['', 'Todas'], ['pending', 'Pendentes'], ['paid', 'Aprovadas'], ['refused', 'Recusadas'], ['expired', 'Expiradas'], ['refunded', 'Reembolsadas']].map(function (t) {
        return '<button data-s="' + t[0] + '" class="' + (salesFilter.status === t[0] ? 'on' : '') + '">' + t[1] + '</button>';
      }).join('') + '</div><div class="grow"></div>' +
      '<div class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg><input id="q" placeholder="Buscar nome, email, telefone, pedido…" value="' + esc(salesFilter.q) + '"></div>' +
      '<select id="days" style="width:auto">' + [[7, '7 dias'], [30, '30 dias'], [90, '90 dias'], [365, '12 meses'], [3650, 'Tudo']].map(function (d) {
        return '<option value="' + d[0] + '"' + (d[0] === salesFilter.days ? ' selected' : '') + '>' + d[1] + '</option>';
      }).join('') + '</select></div>' +
      '<div class="card" id="salesCard"><div class="spinner"></div></div>';
    $('#stTabs').onclick = function (e) { var s = e.target.getAttribute('data-s'); if (s === null) return; salesFilter.status = s; $$('#stTabs button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-s') === s); }); loadSales(); };
    var t; $('#q').oninput = function () { clearTimeout(t); t = setTimeout(function () { salesFilter.q = $('#q').value; loadSales(); }, 300); };
    $('#days').onchange = function () { salesFilter.days = Number($('#days').value); loadSales(); };
    $('#exportBtn').onclick = exportCsv;
    loadSales();
    timers.push(setInterval(function () { if ($('#drawer').classList.contains('hidden') && $('#modal').classList.contains('hidden')) loadSales(true); }, 30000));
  }

  var salesData = [];
  function loadSales(silent) {
    var qs = 'days=' + salesFilter.days + '&status=' + encodeURIComponent(salesFilter.status) + '&q=' + encodeURIComponent(salesFilter.q);
    return api('admin/orders?' + qs).then(function (r) {
      salesData = r.orders; lastOrders = [];
      if (!$('#salesCard')) return;
      $('#salesCard').innerHTML = ordersTable(r.orders) + (r.total > r.orders.length ? '<div class="empty" style="padding:14px">A mostrar ' + r.orders.length + ' de ' + r.total + '</div>' : '');
      bindTable();
      if (silent) refreshBadge();
    }).catch(function (e) { if (!silent) toast(e.message, 'error'); });
  }

  function exportCsv() {
    var rows = [['pedido', 'data', 'status', 'nome', 'email', 'telefone', 'total_kz', 'itens', 'referencia', 'utm_source', 'utm_campaign']].concat(salesData.map(function (o) {
      return [o.id, o.createdAt, o.status, o.customer.name, o.customer.email, o.customer.phone, o.total, o.items.map(function (i) { return i.name; }).join(' + '), (o.payment && o.payment.reference) || '', (o.utm && o.utm.utm_source) || '', (o.utm && o.utm.utm_campaign) || ''];
    }));
    var csv = rows.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(';'); }).join('\n');
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'vendas-xpertty.csv'; a.click();
  }

  // ---------------- Drawer do pedido ----------------
  function openOrder(id) {
    $('#drawer').classList.remove('hidden');
    $('#drawerPanel').innerHTML = '<div class="spinner"></div>';
    api('admin/orders/' + id).then(function (r) { renderDrawer(r.order); }).catch(function (e) { toast(e.message, 'error'); closeDrawer(); });
  }
  function closeDrawer() { $('#drawer').classList.add('hidden'); }
  $('#drawer').addEventListener('click', function (e) { if (e.target.hasAttribute('data-close')) closeDrawer(); });

  function renderDrawer(o) {
    lastOrders = lastOrders.filter(function (x) { return x.id !== o.id; }).concat([o]);
    var phone = String(o.customer.phone || '').replace(/\D/g, '');
    if (phone && phone.length === 9) phone = '244' + phone;
    var utm = o.utm || {};
    var utmKeys = Object.keys(utm);
    var waMsg = encodeURIComponent('Olá ' + o.customer.name.split(' ')[0] + '! Sobre o seu pedido ' + o.id + ' (' + kz(o.total) + ')…');
    $('#drawerPanel').innerHTML =
      '<div class="d-h"><div class="grow"><h2>Pedido <span class="mono">' + o.id + '</span></h2><div class="muted" style="font-size:12.5px;margin-top:2px">' + dt(o.createdAt) + '</div></div>' + badge(o.status) + '<button class="icon-btn" data-close><svg viewBox="0 0 24 24" data-close><path d="M18 6 6 18M6 6l12 12" data-close/></svg></button></div>' +
      '<div class="d-sec"><h4>Cliente</h4><dl class="kv"><dt>Nome</dt><dd>' + esc(o.customer.name) + '</dd><dt>Email</dt><dd>' + esc(o.customer.email) + '</dd><dt>Telefone</dt><dd>' + esc(o.customer.phone) + '</dd></dl></div>' +
      '<div class="d-sec"><h4>Itens</h4>' + o.items.map(function (i) { return '<div style="display:flex;justify-content:space-between;gap:10px;padding:4px 0"><span>' + esc(i.name) + (i.type === 'bump' ? ' <span class="muted" style="font-size:12px">(order bump)</span>' : '') + '</span><span>' + kz(i.price) + '</span></div>'; }).join('') +
      '<div style="display:flex;justify-content:space-between;padding-top:10px;margin-top:6px;border-top:1px solid var(--border);font-weight:700"><span>Total</span><span style="color:var(--accent)">' + kz(o.total) + '</span></div></div>' +
      '<div class="d-sec"><h4>Pagamento</h4><dl class="kv"><dt>Método</dt><dd>Referência Multicaixa</dd><dt>Modo</dt><dd>' + (o.payment.provider === 'proxypay' ? 'ProxyPay (automático)' : 'Manual') + '</dd><dt>Entidade</dt><dd class="mono">' + esc(o.payment.entity || '—') + '</dd><dt>Referência</dt><dd class="mono">' + esc(o.payment.reference || '—') + '</dd><dt>Validade</dt><dd>' + dt(o.payment.expiresAt) + '</dd>' + (o.paidAt ? '<dt>Aprovado em</dt><dd>' + dt(o.paidAt) + '</dd>' : '') + '</dl></div>' +
      (utmKeys.length ? '<div class="d-sec"><h4>Origem (UTM)</h4><dl class="kv">' + utmKeys.map(function (k) { return '<dt>' + esc(k) + '</dt><dd>' + esc(utm[k]) + '</dd>'; }).join('') + '</dl></div>' : '') +
      '<div class="d-sec"><h4>Histórico</h4><ul class="timeline">' + (o.history || []).map(function (h) {
        return '<li><span class="tdot"></span><div><b>' + (STATUS[h.status] || h.status) + '</b> <span class="muted">por ' + esc(h.by) + ' · ' + dt(h.at) + '</span>' + (h.note ? '<div class="muted">' + esc(h.note) + '</div>' : '') + '</div></li>';
      }).join('') + '</ul></div>' +
      '<div class="d-actions">' +
      (o.status === 'pending' || o.status === 'expired' ? '<button class="btn success" data-s="paid">Aprovar pagamento</button><button class="btn danger" data-s="refused">Recusar</button>' : '') +
      (o.status === 'paid' ? '<button class="btn danger" data-s="refunded">Marcar reembolso</button>' : '') +
      (o.status === 'refused' ? '<button class="btn" data-s="pending">Voltar a pendente</button>' : '') +
      '<button class="btn" id="resendBtn">Reenviar eventos</button>' +
      (phone ? '<a class="btn" target="_blank" rel="noopener" href="https://wa.me/' + phone + '?text=' + waMsg + '">WhatsApp do cliente</a>' : '') +
      '</div>';
    $$('#drawerPanel [data-s]').forEach(function (b) { b.onclick = function () { changeStatus(o.id, b.getAttribute('data-s')); }; });
    $('#resendBtn').onclick = function () {
      api('admin/orders/' + o.id + '/resend', { method: 'POST' }).then(function (r) { toast('Evento ' + r.event + ' reenviado'); }).catch(function (e) { toast(e.message, 'error'); });
    };
  }

  // ---------------- Produtos ----------------
  function viewProdutos() {
    loadSettings().then(function (s) {
      var p = s.product;
      $('#view').innerHTML =
        '<div class="card"><div class="card-h"><h3>Produto principal</h3></div><div class="card-b grid g2">' +
        '<label>Nome do produto<input id="pName" value="' + esc(p.name) + '"></label>' +
        '<label>Preço (Kz)<input id="pPrice" type="number" min="0" step="1" value="' + p.price + '"></label>' +
        '<label>Subtítulo<input id="pSub" value="' + esc(p.subtitle) + '"></label>' +
        '<label>Imagem (URL)<input id="pImg" value="' + esc(p.image) + '"></label>' +
        '<label style="grid-column:1/-1">Link de entrega (PDF / área de membros) — mostrado ao cliente quando o pagamento é aprovado<input id="pDel" placeholder="https://…" value="' + esc(p.deliveryUrl) + '"></label>' +
        '</div></div>' +
        '<div class="card" style="margin-top:16px"><div class="card-h"><h3>Order bumps (ofertas no checkout)</h3><div class="grow"></div><button class="btn sm" id="addBump">+ Adicionar oferta</button></div><div id="bumpList"></div></div>' +
        '<div class="save-bar"><button class="btn primary" id="saveProd">Guardar alterações</button></div>';
      var bumps = JSON.parse(JSON.stringify(s.bumps));
      function drawBumps() {
        $('#bumpList').innerHTML = bumps.length ? bumps.map(function (b, i) {
          return '<div class="card-b grid" style="grid-template-columns:auto minmax(0,2fr) minmax(0,3fr) 120px 130px auto;align-items:end;border-bottom:1px solid var(--border)" data-i="' + i + '">' +
            '<label class="switch" title="Ativo"><input type="checkbox" data-f="active"' + (b.active ? ' checked' : '') + '><span></span></label>' +
            '<label>Título<input data-f="title" value="' + esc(b.title) + '"></label>' +
            '<label>Descrição<input data-f="description" value="' + esc(b.description) + '"></label>' +
            '<label>Preço (Kz)<input data-f="price" type="number" min="0" value="' + b.price + '"></label>' +
            '<label>Ícone<select data-f="icon">' + [['whatsapp', 'WhatsApp'], ['vitalicio', 'Acesso vital.'], ['calendar', 'Calendário'], ['gift', 'Presente']].map(function (o) { return '<option value="' + o[0] + '"' + (b.icon === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
            '<button class="icon-btn" data-del title="Remover"><svg viewBox="0 0 24 24"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button></div>';
        }).join('') : '<div class="empty">Sem ofertas. O passo 3 do checkout fica oculto.</div>';
        $$('#bumpList [data-i]').forEach(function (row) {
          var i = Number(row.getAttribute('data-i'));
          $$('[data-f]', row).forEach(function (inp) {
            inp.oninput = inp.onchange = function () { var f = inp.getAttribute('data-f'); bumps[i][f] = inp.type === 'checkbox' ? inp.checked : inp.value; };
          });
          $('[data-del]', row).onclick = function () { bumps.splice(i, 1); drawBumps(); };
        });
      }
      drawBumps();
      $('#addBump').onclick = function () { bumps.push({ id: '', active: true, icon: 'gift', title: 'Nova oferta', description: '', price: 0 }); drawBumps(); };
      $('#saveProd').onclick = function () {
        saveSettings({ product: { name: $('#pName').value, price: Number($('#pPrice').value), subtitle: $('#pSub').value, image: $('#pImg').value, deliveryUrl: $('#pDel').value }, bumps: bumps })
          .then(function () { route(); }).catch(function () {});
      };
    });
  }

  // ---------------- Pagamentos ----------------
  function viewPagamentos() {
    loadSettings().then(function (s) {
      var p = s.payment;
      var cb = location.origin + '/api/proxypay/callback';
      $('#view').innerHTML =
        '<div class="card"><div class="card-h"><h3>Referência Multicaixa</h3></div><div class="card-b grid">' +
        '<div class="radio-cards" id="modes">' +
        '<label class="radio-card' + (p.mode === 'manual' ? ' on' : '') + '"><input type="radio" name="mode" value="manual"' + (p.mode === 'manual' ? ' checked' : '') + '><b>Manual</b><span>O checkout mostra a entidade e a referência da conta da clínica. O cliente envia o comprovativo e você aprova a venda em <em>Vendas</em>.</span></label>' +
        '<label class="radio-card' + (p.mode === 'proxypay' ? ' on' : '') + '"><input type="radio" name="mode" value="proxypay"' + (p.mode === 'proxypay' ? ' checked' : '') + '><b>Automático (ProxyPay)</b><span>Cada pedido recebe uma referência única via API ProxyPay. O pagamento é aprovado sozinho quando a ProxyPay avisa o Xpertty.</span></label>' +
        '</div>' +
        '<div id="manualBox" class="grid g3">' +
        '<label>Entidade<input id="mEnt" value="' + esc(p.entity) + '" placeholder="Ex.: 00123"></label>' +
        '<label>Referência<input id="mRef" value="' + esc(p.reference) + '" placeholder="Ex.: 123 456 789"></label>' +
        '<label>Validade (horas)<input id="mExp" type="number" min="1" value="' + p.expiresHours + '"></label>' +
        '<label style="grid-column:1/-1">Instrução extra no checkout<textarea id="mIns">' + esc(p.instructions) + '</textarea></label>' +
        '</div>' +
        '<div id="ppBox" class="grid g2">' +
        '<label>Ambiente<select id="ppEnv"><option value="production"' + (p.proxypayEnv !== 'sandbox' ? ' selected' : '') + '>Produção</option><option value="sandbox"' + (p.proxypayEnv === 'sandbox' ? ' selected' : '') + '>Sandbox (testes)</option></select></label>' +
        '<label>Entidade ProxyPay<input id="ppEnt" value="' + esc(p.proxypayEntity) + '"></label>' +
        '<label style="grid-column:1/-1">Chave de API ProxyPay<input id="ppKey" type="password" autocomplete="off" value="' + esc(p.proxypayApiKey) + '" placeholder="Cole a chave fornecida pela ProxyPay"></label>' +
        '<div style="grid-column:1/-1"><p class="help">URL de callback para configurar no painel da ProxyPay:</p><div class="codebox" style="margin-top:6px"><span class="grow">' + esc(cb) + '</span><button class="btn sm" id="copyCb">Copiar</button></div></div>' +
        '</div>' +
        '</div></div>' +
        '<div class="save-bar"><button class="btn primary" id="savePay">Guardar alterações</button></div>';
      function syncMode() {
        var m = ($('input[name=mode]:checked') || {}).value;
        $$('.radio-card').forEach(function (c) { c.classList.toggle('on', $('input', c).checked); });
        $('#ppBox').classList.toggle('hidden', m !== 'proxypay');
      }
      $('#modes').onchange = syncMode; syncMode();
      $('#copyCb').onclick = function () { navigator.clipboard.writeText(cb); toast('URL copiada'); };
      $('#savePay').onclick = function () {
        saveSettings({ payment: {
          mode: $('input[name=mode]:checked').value, entity: $('#mEnt').value.trim(), reference: $('#mRef').value.replace(/\s/g, ''),
          expiresHours: Number($('#mExp').value) || 48, instructions: $('#mIns').value,
          proxypayEnv: $('#ppEnv').value, proxypayEntity: $('#ppEnt').value.trim(), proxypayApiKey: $('#ppKey').value.trim()
        } }).then(function () { route(); }).catch(function () {});
      };
    });
  }

  // ---------------- Integrações ----------------
  function viewIntegracoes() {
    loadSettings().then(function (s) {
      var t = s.tracking;
      var on = function (v) { return v ? '<span class="badge b-paid status">Ativo</span>' : '<span class="badge b-expired status">Inativo</span>'; };
      $('#view').innerHTML =
        '<div class="grid g2">' +
        '<div class="card integ"><div class="integ-top"><span class="integ-logo" style="background:#1877f21f;color:#4c9bff">f</span><div><b>Meta Pixel</b><div class="muted" style="font-size:12.5px">Pixel no navegador + API de Conversões</div></div>' + on(t.metaPixelId) + '</div><div class="card-b">' +
        '<label>ID do Pixel<input id="mpId" value="' + esc(t.metaPixelId) + '" placeholder="Ex.: 1066925756024597"></label>' +
        '<label>Token da API de Conversões (opcional)<input id="mpTok" type="password" autocomplete="off" value="' + esc(t.metaCapiToken) + '" placeholder="Gerado no Gerenciador de Eventos"></label>' +
        '<label>Código de evento de teste (opcional)<input id="mpTest" value="' + esc(t.metaTestEventCode) + '" placeholder="TEST12345"></label>' +
        '<p class="help">Eventos enviados: <code>PageView</code>, <code>Lead</code> (clique no botão), <code>InitiateCheckout</code>, <code>AddPaymentInfo</code> (referência gerada) e <code>Purchase</code> (pagamento aprovado, também pelo servidor quando há token, com deduplicação).</p></div></div>' +
        '<div class="card integ"><div class="integ-top"><span class="integ-logo" style="background:#7c3aed22;color:#b48cff">U</span><div><b>Utmify</b><div class="muted" style="font-size:12.5px">Rastreamento de UTMs e vendas</div></div>' + on(t.utmifyPixelId || t.utmifyApiToken) + '</div><div class="card-b">' +
        '<label>ID do pixel Utmify<input id="uPix" value="' + esc(t.utmifyPixelId) + '"></label>' +
        '<label>Token da API Utmify (envio de vendas)<input id="uTok" type="password" autocomplete="off" value="' + esc(t.utmifyApiToken) + '" placeholder="Integrações → Webhooks → Credenciais de API"></label>' +
        '<label>Método de pagamento informado<select id="uPm">' + ['pix', 'boleto', 'credit_card'].map(function (m) { return '<option' + (t.utmifyPaymentMethod === m ? ' selected' : '') + '>' + m + '</option>'; }).join('') + '</select></label>' +
        '<p class="help">A Utmify não tem a opção "Multicaixa"; escolha o método que prefere ver nos relatórios. Cada pedido é enviado como <code>waiting_payment</code> e atualizado para <code>paid</code>/<code>refused</code>.</p></div></div>' +
        '</div>' +
        '<div class="card" style="margin-top:16px"><div class="card-h"><h3>Página de vendas</h3></div><div class="card-b grid g2">' +
        '<label style="grid-column:1/-1">Playback ID do vídeo Mux (tem prioridade; deixe vazio para usar o Bunny)<input id="sMux" value="' + esc(s.sales.muxPlaybackId || '') + '"></label>' +
        '<label style="grid-column:1/-1">URL do vídeo (embed Bunny Stream)<input id="sVid" value="' + esc(s.sales.videoUrl) + '"></label>' +
        '<label>Mostrar botão de compra após (segundos)<input id="sCta" type="number" min="0" value="' + s.sales.ctaSeconds + '"></label>' +
        '<p class="help" style="align-self:end">Use <code>0</code> para mostrar o botão logo ao abrir a página.</p>' +
        '</div></div>' +
        '<div class="save-bar"><button class="btn primary" id="saveInt">Guardar alterações</button></div>';
      $('#saveInt').onclick = function () {
        saveSettings({
          tracking: { metaPixelId: $('#mpId').value.trim(), metaCapiToken: $('#mpTok').value.trim(), metaTestEventCode: $('#mpTest').value.trim(), utmifyPixelId: $('#uPix').value.trim(), utmifyApiToken: $('#uTok').value.trim(), utmifyPaymentMethod: $('#uPm').value },
          sales: { muxPlaybackId: $('#sMux').value.trim(), videoUrl: $('#sVid').value.trim(), ctaSeconds: Number($('#sCta').value) || 0 }
        }).then(function () { route(); }).catch(function () {});
      };
    });
  }

  // ---------------- Webhooks ----------------
  function viewWebhooks() {
    $('#topActions').innerHTML = '<button class="btn sm primary" id="addHook">+ Novo webhook</button>';
    Promise.all([loadSettings(), api('admin/logs')]).then(function (r) {
      var hooks = JSON.parse(JSON.stringify(r[0].webhooks || []));
      var logs = r[1].logs;
      function draw() {
        $('#view').innerHTML =
          '<div class="card"><div class="card-h"><h3>Endpoints</h3><div class="grow"></div><span class="muted" style="font-size:12.5px">Envio por POST com JSON, assinado com HMAC-SHA256 no cabeçalho <code class="mono">X-Xpertty-Signature</code></span></div>' +
          (hooks.length ? hooks.map(function (h, i) {
            return '<div class="card-b grid" data-i="' + i + '" style="border-bottom:1px solid var(--border)">' +
              '<div style="display:flex;gap:12px;align-items:end;flex-wrap:wrap"><label class="switch" title="Ativo" style="margin-bottom:9px"><input type="checkbox" data-f="active"' + (h.active ? ' checked' : '') + '><span></span></label>' +
              '<label style="flex:1;min-width:140px">Nome<input data-f="name" value="' + esc(h.name || '') + '" placeholder="Ex.: Área de membros"></label>' +
              '<label style="flex:3;min-width:240px">URL (https)<input data-f="url" value="' + esc(h.url) + '" placeholder="https://…"></label>' +
              (h.id ? '<button class="btn sm" data-test style="margin-bottom:4px">Enviar teste</button>' : '') +
              '<button class="icon-btn" data-del title="Remover" style="margin-bottom:3px"><svg viewBox="0 0 24 24"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button></div>' +
              '<div style="display:flex;gap:16px;flex-wrap:wrap">' + EVENTS.map(function (e) {
                return '<label class="chk"><input type="checkbox" data-ev="' + e[0] + '"' + ((h.events || []).indexOf(e[0]) >= 0 ? ' checked' : '') + '>' + e[1] + '</label>';
              }).join('') + '</div>' +
              (h.secret ? '<div class="help">Segredo: <span class="codebox" style="display:inline-flex">' + esc(h.secret) + '</span></div>' : '<div class="help">O segredo de assinatura é gerado ao guardar.</div>') +
              '</div>';
          }).join('') : '<div class="empty">Nenhum webhook. Use “Novo webhook” para enviar vendas para a sua área de membros, CRM, Zapier, Make, n8n…</div>') + '</div>' +
          '<div class="save-bar"><button class="btn primary" id="saveHooks">Guardar webhooks</button></div>' +
          '<div class="card" style="margin-top:16px"><div class="card-h"><h3>Registo de envios</h3><div class="grow"></div><span class="muted" style="font-size:12.5px">Webhooks, Meta, Utmify e ProxyPay — últimos 200</span></div>' +
          (logs.length ? '<div class="table-wrap"><table><thead><tr><th>Data</th><th>Tipo</th><th>Evento</th><th>Pedido</th><th>Destino</th><th>Resultado</th></tr></thead><tbody>' + logs.map(function (l) {
            return '<tr style="cursor:default" title="' + esc(l.response || '') + '"><td class="muted">' + dt(l.at) + '</td><td>' + esc(l.type) + '</td><td class="mono">' + esc(l.event) + '</td><td class="mono">' + esc(l.orderId || '—') + '</td><td class="ellipsis" style="max-width:220px">' + esc(l.target || '') + '</td><td class="' + (l.ok ? 'log-ok' : 'log-bad') + '">' + (l.ok ? '✓ ' : '✕ ') + esc(l.status) + '</td></tr>';
          }).join('') + '</tbody></table></div>' : '<div class="empty">Ainda sem envios.</div>') + '</div>';
        $$('#view [data-i]').forEach(function (row) {
          var i = Number(row.getAttribute('data-i'));
          $$('[data-f]', row).forEach(function (inp) { inp.oninput = inp.onchange = function () { hooks[i][inp.getAttribute('data-f')] = inp.type === 'checkbox' ? inp.checked : inp.value; }; });
          $$('[data-ev]', row).forEach(function (inp) { inp.onchange = function () { hooks[i].events = $$('[data-ev]', row).filter(function (x) { return x.checked; }).map(function (x) { return x.getAttribute('data-ev'); }); }; });
          $('[data-del]', row).onclick = function () { hooks.splice(i, 1); draw(); };
          var tb = $('[data-test]', row);
          if (tb) tb.onclick = function () {
            tb.disabled = true;
            api('admin/webhooks/test', { method: 'POST', body: { id: hooks[i].id } }).then(function (res) {
              toast(res.ok ? 'Teste entregue (HTTP ' + res.status + ')' : 'Falhou: ' + (res.status || res.body), res.ok ? '' : 'error');
            }).catch(function (e) { toast(e.message, 'error'); }).then(function () { tb.disabled = false; });
          };
        });
        $('#saveHooks').onclick = function () {
          var bad = hooks.filter(function (h) { return !/^https:\/\//.test(h.url); });
          if (bad.length) { toast('Todas as URLs precisam começar com https://', 'error'); return; }
          saveSettings({ webhooks: hooks }).then(function () { route(); }).catch(function () {});
        };
      }
      $('#addHook').onclick = function () { hooks.push({ name: '', url: '', active: true, events: ['order.paid'] }); draw(); };
      draw();
    });
  }

  // ---------------- Configurações ----------------
  function viewConfiguracoes() {
    loadSettings().then(function (s) {
      $('#view').innerHTML =
        '<div class="card"><div class="card-h"><h3>Loja</h3></div><div class="card-b grid g2">' +
        '<label>Nome<input id="cName" value="' + esc(s.store.name) + '"></label>' +
        '<label>WhatsApp de suporte (com indicativo, só números)<input id="cWa" value="' + esc(s.store.whatsapp) + '" placeholder="244923349722"></label>' +
        '</div></div>' +
        '<div class="save-bar"><button class="btn primary" id="saveCfg">Guardar</button></div>' +
        '<div class="card" style="margin-top:16px"><div class="card-h"><h3>Segurança</h3></div><div class="card-b grid g3">' +
        '<label>Senha atual<input id="pwCur" type="password" autocomplete="current-password"></label>' +
        '<label>Nova senha<input id="pwNew" type="password" minlength="8" autocomplete="new-password"></label>' +
        '<label>&nbsp;<button class="btn" id="pwBtn">Alterar senha</button></label>' +
        '</div></div>';
      $('#saveCfg').onclick = function () { saveSettings({ store: { name: $('#cName').value, whatsapp: $('#cWa').value.replace(/\D/g, '') } }).catch(function () {}); };
      $('#pwBtn').onclick = function () {
        api('admin/password', { method: 'POST', body: { current: $('#pwCur').value, password: $('#pwNew').value } })
          .then(function () { toast('Senha alterada'); $('#pwCur').value = ''; $('#pwNew').value = ''; })
          .catch(function (e) { toast(e.message, 'error'); });
      };
    });
  }

  var VIEWS = { dashboard: viewDashboard, vendas: viewVendas, produtos: viewProdutos, pagamentos: viewPagamentos, integracoes: viewIntegracoes, webhooks: viewWebhooks, configuracoes: viewConfiguracoes };

  // ---------------- App instalável (PWA) ----------------
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('/xpertty-sw.js', { scope: '/xpertty' }).catch(function () {}); });
  }
  var deferredPrompt = null;
  var standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
  var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); deferredPrompt = e;
    if (!standalone) $('#installCard').classList.remove('hidden');
  });
  if (isIOS && !standalone) {
    $('#installCard').classList.remove('hidden');
    $('#installTxt').textContent = 'No iPhone: toque em Partilhar e depois em “Adicionar ao ecrã principal”.';
    $('#installBtn').classList.add('hidden');
  }
  $('#installBtn').onclick = function () {
    if (!deferredPrompt) { toast('No menu do navegador, escolha “Instalar app” ou “Adicionar ao ecrã principal”.'); return; }
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then(function () { deferredPrompt = null; $('#installCard').classList.add('hidden'); });
  };

  boot();
})();
