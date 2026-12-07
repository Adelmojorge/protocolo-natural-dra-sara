import crypto from 'node:crypto';
import { cmd } from './redis.js';

const sha256 = (v) => crypto.createHash('sha256').update(String(v).trim().toLowerCase()).digest('hex');

async function logEvent(entry) {
  try {
    await cmd('LPUSH', 'pnds:logs', JSON.stringify({ at: new Date().toISOString(), ...entry }));
    await cmd('LTRIM', 'pnds:logs', 0, 199);
  } catch { /* log nunca deve derrubar o fluxo */ }
}

async function timedFetch(url, opts, ms = 8000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { ...opts, signal: ctrl.signal });
    const text = await r.text();
    return { ok: r.ok, status: r.status, body: text.slice(0, 500) };
  } catch (e) {
    return { ok: false, status: 0, body: String(e.message || e) };
  } finally {
    clearTimeout(t);
  }
}

export function orderPayload(order) {
  const { token, meta, ...rest } = order;
  return rest;
}

// ---------- Webhooks ----------
export async function sendWebhook(hook, event, order) {
  const body = JSON.stringify({ event, sentAt: new Date().toISOString(), data: orderPayload(order) });
  const headers = { 'Content-Type': 'application/json', 'User-Agent': 'Xpertty-Webhooks/1.0', 'X-Xpertty-Event': event };
  if (hook.secret) headers['X-Xpertty-Signature'] = crypto.createHmac('sha256', hook.secret).update(body).digest('hex');
  const res = await timedFetch(hook.url, { method: 'POST', headers, body });
  await logEvent({ type: 'webhook', event, target: hook.url, orderId: order.id, ok: res.ok, status: res.status, response: res.body });
  return res;
}

async function dispatchWebhooks(settings, event, order) {
  const hooks = (settings.webhooks || []).filter((h) => h.active && h.url && (h.events || []).includes(event));
  await Promise.all(hooks.map((h) => sendWebhook(h, event, order)));
}

// ---------- Meta Conversions API ----------
async function sendMetaCapi(settings, eventName, order) {
  const t = settings.tracking;
  if (!t.metaPixelId || !t.metaCapiToken) return;
  const [fn, ...ln] = (order.customer.name || '').split(' ');
  const user_data = {
    em: order.customer.email ? [sha256(order.customer.email)] : undefined,
    ph: order.customer.phone ? [sha256(order.customer.phone.replace(/\D/g, ''))] : undefined,
    fn: fn ? [sha256(fn)] : undefined,
    ln: ln.length ? [sha256(ln.join(' '))] : undefined,
    country: [sha256('ao')],
    client_ip_address: order.meta?.ip,
    client_user_agent: order.meta?.ua,
    fbp: order.meta?.fbp,
    fbc: order.meta?.fbc,
  };
  const payload = {
    data: [{
      event_name: eventName,
      event_time: Math.floor(Date.now() / 1000),
      event_id: `${eventName}-${order.id}`,
      action_source: 'website',
      event_source_url: order.meta?.url,
      user_data,
      custom_data: {
        currency: 'AOA', value: order.total, order_id: order.id,
        contents: order.items.map((i) => ({ id: i.id, quantity: 1, item_price: i.price })),
        content_type: 'product',
      },
    }],
    ...(t.metaTestEventCode ? { test_event_code: t.metaTestEventCode } : {}),
  };
  const res = await timedFetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(t.metaPixelId)}/events?access_token=${encodeURIComponent(t.metaCapiToken)}`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) },
  );
  await logEvent({ type: 'meta_capi', event: eventName, orderId: order.id, ok: res.ok, status: res.status, response: res.body });
}

// ---------- Utmify (API de pedidos) ----------
const fmtUtc = (iso) => (iso ? new Date(iso).toISOString().replace('T', ' ').slice(0, 19) : null);

async function sendUtmify(settings, order) {
  const t = settings.tracking;
  if (!t.utmifyApiToken) return;
  const status = { pending: 'waiting_payment', paid: 'paid', refused: 'refused', refunded: 'refunded', expired: 'refused' }[order.status] || 'waiting_payment';
  const u = order.utm || {};
  const cents = Math.round(order.total * 100);
  const payload = {
    orderId: order.id,
    platform: 'Xpertty',
    paymentMethod: t.utmifyPaymentMethod || 'pix',
    status,
    createdAt: fmtUtc(order.createdAt),
    approvedDate: fmtUtc(order.paidAt),
    refundedAt: fmtUtc(order.refundedAt),
    customer: {
      name: order.customer.name, email: order.customer.email, phone: order.customer.phone,
      document: null, country: 'AO', ip: order.meta?.ip || null,
    },
    products: order.items.map((i) => ({ id: i.id, name: i.name, planId: null, planName: null, quantity: 1, priceInCents: Math.round(i.price * 100) })),
    trackingParameters: {
      src: u.src || null, sck: u.sck || null, utm_source: u.utm_source || null, utm_campaign: u.utm_campaign || null,
      utm_medium: u.utm_medium || null, utm_content: u.utm_content || null, utm_term: u.utm_term || null,
    },
    commission: { totalPriceInCents: cents, gatewayFeeInCents: 0, userCommissionInCents: cents },
    isTest: false,
  };
  const res = await timedFetch('https://api.utmify.com.br/api-credentials/orders', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-token': t.utmifyApiToken }, body: JSON.stringify(payload),
  });
  await logEvent({ type: 'utmify', event: status, orderId: order.id, ok: res.ok, status: res.status, response: res.body });
}

// Disparo central: chamado em criação e em cada mudança de status
export async function fireOrderEvent(settings, event, order) {
  const tasks = [dispatchWebhooks(settings, event, order), sendUtmify(settings, order)];
  if (event === 'order.paid') tasks.push(sendMetaCapi(settings, 'Purchase', order));
  await Promise.allSettled(tasks);
}

// ---------- ProxyPay (referências Multicaixa automáticas) ----------
function proxypayBase(p) {
  return p.proxypayEnv === 'sandbox' ? 'https://api.sandbox.proxypay.co.ao' : 'https://api.proxypay.co.ao';
}
function proxypayHeaders(p) {
  return { Authorization: `Token ${p.proxypayApiKey}`, Accept: 'application/vnd.proxypay.v2+json', 'Content-Type': 'application/json' };
}

export async function proxypayCreateReference(p, order) {
  const base = proxypayBase(p);
  const idRes = await fetch(`${base}/reference_ids`, { method: 'POST', headers: proxypayHeaders(p) });
  if (!idRes.ok) throw new Error('ProxyPay: falha ao gerar referência (' + idRes.status + ')');
  const referenceId = String(await idRes.json()).replace(/\D/g, '');
  const end = new Date(Date.now() + (Number(p.expiresHours) || 48) * 3600e3).toISOString().slice(0, 10);
  const put = await fetch(`${base}/references/${referenceId}`, {
    method: 'PUT', headers: proxypayHeaders(p),
    body: JSON.stringify({ amount: order.total.toFixed(2), end_datetime: end, custom_fields: { order_id: order.id } }),
  });
  if (!put.ok) throw new Error('ProxyPay: falha ao registar referência (' + put.status + ')');
  await logEvent({ type: 'proxypay', event: 'reference.created', orderId: order.id, ok: true, status: put.status, response: referenceId });
  return { entity: p.proxypayEntity, reference: referenceId };
}

export function proxypayVerify(p, rawBody, signature) {
  if (!p.proxypayApiKey || !signature) return false;
  const expected = crypto.createHmac('sha256', p.proxypayApiKey).update(rawBody).digest('hex');
  try { return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(String(signature))); } catch { return false; }
}

export async function proxypayAck(p, paymentId) {
  await timedFetch(`${proxypayBase(p)}/payments/${encodeURIComponent(paymentId)}`, { method: 'DELETE', headers: proxypayHeaders(p) });
}

export { logEvent };
