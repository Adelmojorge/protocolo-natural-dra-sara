import crypto from 'node:crypto';
import { cmd, getJSON, setJSON, redisConfigured } from './_lib/redis.js';
import { getSettings, saveSettings, publicSettings, maskSecrets, SECRET_PATHS } from './_lib/settings.js';
import {
  adminExists, createAdmin, verifyLogin, createSession, destroySession, currentAdmin,
  sessionCookie, loginRateLimited, changePassword,
} from './_lib/auth.js';
import {
  fireOrderEvent, sendWebhook, proxypayCreateReference, proxypayVerify, proxypayAck, logEvent,
} from './_lib/integrations.js';

// ---------------- utilidades ----------------
function send(res, status, data, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(data));
}

async function readRaw(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}

function parseJSON(raw) {
  try { return raw ? JSON.parse(raw) : {}; } catch { return {}; }
}

function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || '';
}

const clean = (v, max = 200) => String(v ?? '').replace(/[<>]/g, '').trim().slice(0, max);
const newId = () => 'XP' + Date.now().toString(36).toUpperCase().slice(-5) + crypto.randomBytes(3).toString('hex').toUpperCase();
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'src', 'sck', 'fbclid'];

async function loadOrder(id) {
  if (!/^XP[A-Z0-9]{5,20}$/.test(id)) return null;
  return getJSON(`pnds:order:${id}`);
}

async function saveOrder(order) {
  await setJSON(`pnds:order:${order.id}`, order);
}

function publicOrder(o, settings) {
  return {
    id: o.id, status: o.status, total: o.total, items: o.items, createdAt: o.createdAt,
    customer: { name: o.customer.name },
    payment: o.payment,
    deliveryUrl: o.status === 'paid' ? settings.product.deliveryUrl || null : null,
    whatsapp: settings.store.whatsapp,
  };
}

async function setStatus(order, status, by, note) {
  const settings = await getSettings();
  const now = new Date().toISOString();
  order.status = status;
  if (status === 'paid') order.paidAt = now;
  if (status === 'refunded') order.refundedAt = now;
  order.history = [...(order.history || []), { at: now, status, by, note: note ? clean(note, 300) : undefined }];
  await saveOrder(order);
  const event = { paid: 'order.paid', refused: 'order.refused', refunded: 'order.refunded', pending: 'order.pending' }[status];
  if (event) await fireOrderEvent(settings, event, order);
  return order;
}

// ---------------- rotas públicas ----------------
async function publicConfig(req, res) {
  const s = await getSettings();
  return send(res, 200, publicSettings(s));
}

async function createOrder(req, res) {
  const ip = clientIp(req);
  const rl = await cmd('INCR', `pnds:rl:order:${ip}`);
  if (rl === 1) await cmd('EXPIRE', `pnds:rl:order:${ip}`, 3600);
  if (rl > 20) return send(res, 429, { error: 'Muitas tentativas. Tente novamente mais tarde.' });

  const body = parseJSON(await readRaw(req));
  const name = clean(body.name, 100);
  const phone = clean(body.phone, 20);
  const email = clean(body.email, 255).toLowerCase();
  if (name.length < 3) return send(res, 400, { error: 'Informe o nome completo.' });
  if (phone.replace(/\D/g, '').length < 9) return send(res, 400, { error: 'Informe um telefone válido.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: 'Informe um email válido.' });

  const s = await getSettings();
  const chosen = new Set(Array.isArray(body.bumps) ? body.bumps.map(String) : []);
  const items = [
    { id: s.product.id, name: s.product.name, price: Number(s.product.price), type: 'product' },
    ...s.bumps.filter((b) => b.active && chosen.has(b.id)).map((b) => ({ id: b.id, name: b.title, price: Number(b.price), type: 'bump' })),
  ];
  const total = items.reduce((a, i) => a + i.price, 0);
  const utm = {};
  for (const k of UTM_KEYS) if (body.utm?.[k]) utm[k] = clean(body.utm[k], 300);

  const now = new Date();
  const order = {
    id: newId(),
    token: crypto.randomBytes(16).toString('hex'),
    status: 'pending',
    createdAt: now.toISOString(),
    customer: { name, phone, email },
    items, total, currency: 'AOA', utm,
    payment: { method: 'multicaixa_reference', provider: s.payment.mode, entity: null, reference: null, expiresAt: new Date(now.getTime() + (Number(s.payment.expiresHours) || 48) * 3600e3).toISOString() },
    meta: { ip, ua: clean(req.headers['user-agent'], 400), fbp: clean(body.fbp, 120) || undefined, fbc: clean(body.fbc, 300) || undefined, url: clean(body.url, 500) },
    history: [{ at: now.toISOString(), status: 'pending', by: 'checkout' }],
  };

  if (s.payment.mode === 'proxypay' && s.payment.proxypayApiKey) {
    try {
      const ref = await proxypayCreateReference(s.payment, order);
      order.payment.entity = ref.entity;
      order.payment.reference = ref.reference;
      await cmd('SET', `pnds:ref:${ref.reference}`, order.id, 'EX', 60 * 86400);
    } catch (e) {
      await logEvent({ type: 'proxypay', event: 'reference.error', orderId: order.id, ok: false, status: 0, response: String(e.message) });
      return send(res, 502, { error: 'Não foi possível gerar a referência agora. Tente novamente em instantes.' });
    }
  } else {
    order.payment.entity = s.payment.entity || null;
    order.payment.reference = s.payment.reference || null;
    order.payment.instructions = s.payment.instructions;
  }

  await saveOrder(order);
  await cmd('ZADD', 'pnds:orders', now.getTime(), order.id);
  await fireOrderEvent(s, 'order.created', order);
  return send(res, 201, { ...publicOrder(order, s), token: order.token });
}

async function getPublicOrder(req, res, id, url) {
  const order = await loadOrder(id);
  if (!order || order.token !== url.searchParams.get('t')) return send(res, 404, { error: 'Pedido não encontrado.' });
  return send(res, 200, publicOrder(order, await getSettings()));
}

async function proxypayCallback(req, res) {
  const raw = await readRaw(req);
  const s = await getSettings();
  if (!proxypayVerify(s.payment, raw, req.headers['x-signature'])) return send(res, 401, { error: 'assinatura inválida' });
  const p = parseJSON(raw);
  const ref = String(p.reference_id || '');
  const orderId = p.custom_fields?.order_id || (await cmd('GET', `pnds:ref:${ref}`));
  const order = orderId ? await loadOrder(orderId) : null;
  if (order && order.status !== 'paid') {
    order.payment.proxypayPaymentId = p.id;
    await setStatus(order, 'paid', 'proxypay', `Pagamento ${p.id} — ${p.amount} Kz`);
  }
  await logEvent({ type: 'proxypay', event: 'payment.received', orderId: order?.id, ok: Boolean(order), status: 200, response: `ref ${ref}, valor ${p.amount}` });
  if (p.id) await proxypayAck(s.payment, p.id);
  return send(res, 200, { ok: true });
}

// ---------------- rotas do painel ----------------
async function adminStatus(req, res) {
  if (!redisConfigured()) return send(res, 200, { redis: false, setup: false, admin: null });
  const [exists, admin] = await Promise.all([adminExists(), currentAdmin(req)]);
  return send(res, 200, { redis: true, setup: exists, admin: admin ? { email: admin.email } : null });
}

async function adminSetup(req, res) {
  if (await adminExists()) return send(res, 409, { error: 'O acesso já foi criado. Faça login.' });
  const b = parseJSON(await readRaw(req));
  const email = clean(b.email, 255).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: 'Email inválido.' });
  if (String(b.password || '').length < 8) return send(res, 400, { error: 'A senha precisa ter pelo menos 8 caracteres.' });
  if (!(await createAdmin(email, String(b.password)))) return send(res, 409, { error: 'O acesso já foi criado.' });
  const token = await createSession(email);
  return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(token) });
}

async function adminLogin(req, res) {
  if (await loginRateLimited(clientIp(req))) return send(res, 429, { error: 'Muitas tentativas. Aguarde 15 minutos.' });
  const b = parseJSON(await readRaw(req));
  if (!(await verifyLogin(b.email || '', String(b.password || '')))) return send(res, 401, { error: 'Email ou senha incorretos.' });
  const token = await createSession(String(b.email).toLowerCase());
  return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(token) });
}

async function listOrderIds(fromMs, toMs, limit = 3000) {
  return cmd('ZRANGE', 'pnds:orders', String(toMs), String(fromMs), 'BYSCORE', 'REV', 'LIMIT', 0, limit);
}

async function loadOrders(ids) {
  if (!ids.length) return [];
  const vals = await cmd('MGET', ...ids.map((id) => `pnds:order:${id}`));
  return vals.filter(Boolean).map((v) => JSON.parse(v));
}

function withExpiry(o) {
  if (o.status === 'pending' && o.payment?.expiresAt && new Date(o.payment.expiresAt) < new Date()) return { ...o, status: 'expired' };
  return o;
}

async function adminOrders(req, res, url) {
  const days = Math.min(Number(url.searchParams.get('days')) || 30, 3650);
  const status = url.searchParams.get('status') || '';
  const q = (url.searchParams.get('q') || '').toLowerCase();
  const now = Date.now();
  let orders = (await loadOrders(await listOrderIds(now - days * 86400e3, now + 60e3))).map(withExpiry);
  if (status) orders = orders.filter((o) => o.status === status);
  if (q) orders = orders.filter((o) => [o.id, o.customer.name, o.customer.email, o.customer.phone, o.payment?.reference].join(' ').toLowerCase().includes(q));
  return send(res, 200, { orders: orders.slice(0, 500).map(({ token, ...o }) => o), total: orders.length });
}

async function adminStats(req, res, url) {
  const days = Math.min(Number(url.searchParams.get('days')) || 30, 3650);
  const now = Date.now();
  const orders = (await loadOrders(await listOrderIds(now - days * 86400e3, now + 60e3))).map(withExpiry);
  const paid = orders.filter((o) => o.status === 'paid');
  const revenue = paid.reduce((a, o) => a + o.total, 0);
  const byDay = {};
  for (let i = days - 1; i >= 0 && i < 90; i--) {
    const d = new Date(now - i * 86400e3).toISOString().slice(0, 10);
    byDay[d] = { revenue: 0, paid: 0, created: 0 };
  }
  for (const o of orders) {
    const d = o.createdAt.slice(0, 10);
    if (byDay[d]) {
      byDay[d].created++;
      if (o.status === 'paid') { byDay[d].paid++; byDay[d].revenue += o.total; }
    }
  }
  const all = days >= 3650 ? orders : (await loadOrders(await listOrderIds(0, now + 60e3)));
  const lifetimeRevenue = all.filter((o) => o.status === 'paid').reduce((s, o) => s + o.total, 0);
  const bumpStats = {};
  for (const o of paid) for (const i of o.items) if (i.type === 'bump') bumpStats[i.name] = (bumpStats[i.name] || 0) + 1;
  return send(res, 200, {
    revenue, lifetimeRevenue, paidCount: paid.length, pendingCount: orders.filter((o) => o.status === 'pending').length,
    pendingValue: orders.filter((o) => o.status === 'pending').reduce((a, o) => a + o.total, 0),
    totalCount: orders.length, refusedCount: orders.filter((o) => o.status === 'refused').length,
    ticket: paid.length ? Math.round(revenue / paid.length) : 0,
    conversion: orders.length ? paid.length / orders.length : 0,
    byDay: Object.entries(byDay).map(([date, v]) => ({ date, ...v })), bumpStats,
  });
}

async function adminOrderAction(req, res, id, action) {
  const order = await loadOrder(id);
  if (!order) return send(res, 404, { error: 'Pedido não encontrado.' });
  const b = parseJSON(await readRaw(req));
  if (action === 'status') {
    const status = String(b.status);
    if (!['paid', 'refused', 'refunded', 'pending'].includes(status)) return send(res, 400, { error: 'Status inválido.' });
    const updated = await setStatus(order, status, 'admin', b.note);
    const { token, ...o } = updated;
    return send(res, 200, { order: o });
  }
  if (action === 'resend') {
    const event = { paid: 'order.paid', refused: 'order.refused', refunded: 'order.refunded' }[order.status] || 'order.created';
    await fireOrderEvent(await getSettings(), event, order);
    return send(res, 200, { ok: true, event });
  }
  return send(res, 404, { error: 'Ação desconhecida.' });
}

async function adminGetSettings(req, res) {
  return send(res, 200, maskSecrets(await getSettings()));
}

async function adminPutSettings(req, res) {
  const patch = parseJSON(await readRaw(req));
  const current = await getSettings();
  // Segredos mascarados (••••1234) ou vazios mantêm o valor atual, a não ser que se envie null para apagar
  for (const [a, b] of SECRET_PATHS) {
    if (patch[a] && b in patch[a]) {
      const v = patch[a][b];
      if (v === null) patch[a][b] = '';
      else if (typeof v === 'string' && (v.startsWith('••••') || v === '')) patch[a][b] = current[a][b];
    }
  }
  if (Array.isArray(patch.webhooks)) {
    patch.webhooks = patch.webhooks.map((h) => ({
      id: h.id || crypto.randomBytes(6).toString('hex'),
      name: clean(h.name, 80), url: clean(h.url, 500), active: Boolean(h.active),
      events: (h.events || []).filter((e) => ['order.created', 'order.paid', 'order.refused', 'order.refunded', 'order.pending'].includes(e)),
      secret: h.secret || crypto.randomBytes(16).toString('hex'),
    })).filter((h) => /^https:\/\//.test(h.url));
  }
  if (Array.isArray(patch.bumps)) {
    patch.bumps = patch.bumps.map((x) => ({
      id: clean(x.id, 40) || crypto.randomBytes(4).toString('hex'), active: Boolean(x.active), icon: clean(x.icon, 20) || 'gift',
      title: clean(x.title, 120), description: clean(x.description, 200), price: Math.max(0, Number(x.price) || 0),
    }));
  }
  if (patch.product?.price !== undefined) patch.product.price = Math.max(0, Number(patch.product.price) || 0);
  const saved = await saveSettings(patch);
  return send(res, 200, maskSecrets(saved));
}

async function adminTestWebhook(req, res) {
  const b = parseJSON(await readRaw(req));
  const s = await getSettings();
  const hook = s.webhooks.find((h) => h.id === b.id);
  if (!hook) return send(res, 404, { error: 'Webhook não encontrado. Guarde antes de testar.' });
  const fake = {
    id: 'XPTESTE000', status: 'paid', createdAt: new Date().toISOString(), paidAt: new Date().toISOString(),
    customer: { name: 'Cliente Teste', phone: '+244900000000', email: 'teste@exemplo.com' },
    items: [{ id: s.product.id, name: s.product.name, price: s.product.price, type: 'product' }], total: s.product.price, currency: 'AOA',
    utm: {}, payment: { method: 'multicaixa_reference', entity: '00000', reference: '000000000' }, history: [], test: true,
  };
  const r = await sendWebhook(hook, b.event || 'order.paid', fake);
  return send(res, 200, r);
}

async function adminLogs(req, res) {
  const raw = await cmd('LRANGE', 'pnds:logs', 0, 199);
  return send(res, 200, { logs: raw.map((x) => JSON.parse(x)) });
}

// ---------------- roteador ----------------
export default async function handler(req, res) {
  const url = new URL(req.url, 'http://x');
  const route = (url.searchParams.get('__route') || url.pathname.replace(/^\/api\/?/, '')).replace(/^\/+|\/+$/g, '');
  const parts = route.split('/');
  const m = req.method;
  try {
    if (route === 'config' && m === 'GET') return await publicConfig(req, res);
    if (route === 'orders' && m === 'POST') return await createOrder(req, res);
    if (parts[0] === 'orders' && parts.length === 2 && m === 'GET') return await getPublicOrder(req, res, parts[1], url);
    if (route === 'proxypay/callback' && m === 'POST') return await proxypayCallback(req, res);

    if (parts[0] === 'admin') {
      if (route === 'admin/status') return await adminStatus(req, res);
      if (route === 'admin/setup' && m === 'POST') return await adminSetup(req, res);
      if (route === 'admin/login' && m === 'POST') return await adminLogin(req, res);
      const admin = await currentAdmin(req);
      if (!admin) return send(res, 401, { error: 'Sessão expirada. Faça login novamente.' });
      // Proteção CSRF: pedidos que alteram dados precisam vir do próprio site
      if (m !== 'GET') {
        const origin = req.headers.origin;
        if (origin && new URL(origin).host !== req.headers.host) return send(res, 403, { error: 'Origem não permitida.' });
      }
      if (route === 'admin/logout' && m === 'POST') { await destroySession(admin.token); return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) }); }
      if (route === 'admin/stats') return await adminStats(req, res, url);
      if (route === 'admin/orders' && m === 'GET') return await adminOrders(req, res, url);
      if (parts[1] === 'orders' && parts[2] && !parts[3] && m === 'GET') {
        const o = await loadOrder(parts[2]);
        if (!o) return send(res, 404, { error: 'Pedido não encontrado.' });
        const { token, ...rest } = withExpiry(o);
        return send(res, 200, { order: rest });
      }
      if (parts[1] === 'orders' && parts[3] && m === 'POST') return await adminOrderAction(req, res, parts[2], parts[3]);
      if (route === 'admin/settings' && m === 'GET') return await adminGetSettings(req, res);
      if (route === 'admin/settings' && m === 'PUT') return await adminPutSettings(req, res);
      if (route === 'admin/webhooks/test' && m === 'POST') return await adminTestWebhook(req, res);
      if (route === 'admin/logs') return await adminLogs(req, res);
      if (route === 'admin/password' && m === 'POST') {
        const b = parseJSON(await readRaw(req));
        if (!(await verifyLogin(admin.email, String(b.current || '')))) return send(res, 401, { error: 'Senha atual incorreta.' });
        if (String(b.password || '').length < 8) return send(res, 400, { error: 'A nova senha precisa ter pelo menos 8 caracteres.' });
        await changePassword(String(b.password));
        return send(res, 200, { ok: true });
      }
    }
    return send(res, 404, { error: 'Rota não encontrada.' });
  } catch (e) {
    console.error(e);
    return send(res, e.status || 500, { error: e.status ? e.message : 'Erro interno. Tente novamente.' });
  }
}
