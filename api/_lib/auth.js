import crypto from 'node:crypto';
import { cmd, getJSON, setJSON } from './redis.js';

const SESSION_DAYS = 7;

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

export async function adminExists() {
  return Boolean(await cmd('EXISTS', 'pnds:admin'));
}

export async function createAdmin(email, password) {
  const salt = crypto.randomBytes(16).toString('hex');
  // NX: só cria se ainda não existir (evita dois cadastros ao mesmo tempo)
  const ok = await cmd('SET', 'pnds:admin', JSON.stringify({ email: email.toLowerCase(), salt, hash: hashPassword(password, salt) }), 'NX');
  return ok === 'OK';
}

export async function changePassword(password) {
  const admin = await getJSON('pnds:admin');
  const salt = crypto.randomBytes(16).toString('hex');
  await setJSON('pnds:admin', { ...admin, salt, hash: hashPassword(password, salt) });
}

export async function verifyLogin(email, password) {
  const admin = await getJSON('pnds:admin');
  if (!admin || admin.email !== String(email).toLowerCase()) return false;
  const a = Buffer.from(admin.hash, 'hex');
  const b = Buffer.from(hashPassword(password, admin.salt), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function createSession(email) {
  const token = crypto.randomBytes(32).toString('hex');
  await cmd('SET', `pnds:sess:${token}`, email, 'EX', SESSION_DAYS * 86400);
  return token;
}

export async function destroySession(token) {
  if (token) await cmd('DEL', `pnds:sess:${token}`);
}

export function readCookie(req, name) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

export async function currentAdmin(req) {
  const token = readCookie(req, 'xp_session');
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const email = await cmd('GET', `pnds:sess:${token}`);
  return email ? { email, token } : null;
}

export function sessionCookie(token, maxAge = SESSION_DAYS * 86400) {
  return `xp_session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

// Limite simples de tentativas de login por IP
export async function loginRateLimited(ip) {
  const key = `pnds:rl:login:${ip}`;
  const n = await cmd('INCR', key);
  if (n === 1) await cmd('EXPIRE', key, 900);
  return n > 10;
}
