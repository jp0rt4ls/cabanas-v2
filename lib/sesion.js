// Sesiones del panel: cookie firmada con HMAC (no se guarda nada en la base).
// En Vercel la clave sale de SESSION_SECRET. En local se genera una y queda en datos/secreto.txt.
// La cookie lleva un pedacito del hash de la contraseña: si alguien cambia su contraseña, las sesiones viejas dejan de valer.
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const COOKIE = 'sjs';
const DIAS = 30;

let secretoLocal = null;
function secreto() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (process.env.VERCEL) throw new Error('Falta SESSION_SECRET en las variables de entorno');
  if (!secretoLocal) {
    const f = path.join(process.env.DATOS_DIR || path.join(__dirname, '..', 'datos'), 'secreto.txt');
    try { secretoLocal = fs.readFileSync(f, 'utf8').trim(); }
    catch { secretoLocal = crypto.randomBytes(32).toString('hex'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, secretoLocal); }
  }
  return secretoLocal;
}

const b64 = (s) => Buffer.from(s).toString('base64url');
const firma = (datos) => crypto.createHmac('sha256', secreto()).update(datos).digest('base64url');

function hashClave(clave, sal) {
  sal = sal || crypto.randomBytes(16).toString('hex');
  return { sal, hash: crypto.scryptSync(String(clave), sal, 32).toString('hex') };
}
function claveCorrecta(u, clave) {
  if (!u || !u.sal || !u.hash) return false;
  const a = Buffer.from(hashClave(clave, u.sal).hash, 'hex'); const b = Buffer.from(u.hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function crearCookie(u, seguro) {
  const datos = b64(JSON.stringify({ u: u.usuario, h: u.hash.slice(0, 10), exp: Date.now() + DIAS * 864e5 }));
  return `${COOKIE}=${datos}.${firma(datos)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${DIAS * 86400}${seguro ? '; Secure' : ''}`;
}
const borrarCookie = (seguro) => `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${seguro ? '; Secure' : ''}`;

function leerCookies(cabecera) {
  return Object.fromEntries(String(cabecera || '').split(';').map((c) => c.trim()).filter(Boolean).map((c) => {
    const i = c.indexOf('='); return [c.slice(0, i), decodeURIComponent(c.slice(i + 1))];
  }));
}

// Devuelve { u, h } si la cookie es válida y no venció; si no, null.
function verificar(cabeceraCookie) {
  const v = leerCookies(cabeceraCookie)[COOKIE]; if (!v) return null;
  const [datos, sig] = v.split('.'); if (!datos || !sig) return null;
  const a = Buffer.from(firma(datos)); const b = Buffer.from(sig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { const s = JSON.parse(Buffer.from(datos, 'base64url').toString('utf8')); return s.exp > Date.now() ? s : null; } catch { return null; }
}

module.exports = { hashClave, claveCorrecta, crearCookie, borrarCookie, verificar, secreto };
