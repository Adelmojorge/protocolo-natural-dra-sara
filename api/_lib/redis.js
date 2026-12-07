// Cliente mínimo para Upstash Redis (REST). Funciona com a integração
// "Upstash for Redis" da Vercel (KV_REST_API_*) ou com UPSTASH_REDIS_REST_*.
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

export function redisConfigured() {
  return Boolean(URL_ && TOKEN);
}

async function call(path, body) {
  if (!redisConfigured()) {
    const e = new Error('Banco de dados não configurado. Ligue o Upstash Redis ao projeto na Vercel (Storage).');
    e.status = 503;
    throw e;
  }
  const r = await fetch(URL_ + path, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok || data.error) throw new Error('Redis: ' + (data.error || r.status));
  return data;
}

export async function cmd(...args) {
  return (await call('', args)).result;
}

export async function pipeline(commands) {
  const res = await call('/pipeline', commands);
  return res.map((x) => x.result);
}

export async function getJSON(key) {
  const v = await cmd('GET', key);
  return v ? JSON.parse(v) : null;
}

export async function setJSON(key, value, ...extra) {
  return cmd('SET', key, JSON.stringify(value), ...extra);
}
