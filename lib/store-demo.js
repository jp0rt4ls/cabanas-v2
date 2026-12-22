// Almacenamiento de la DEMO pública: todo en memoria, cargado de demo/datos-demo.json.
// Misma interfaz que store-local.js y store-notion.js. Se usa cuando no hay NOTION_TOKEN
// ni DATOS_DIR (ver lib/rutas.js). Los datos son inventados y las fechas son relativas:
// "@+3" es "dentro de 3 días" y "@-10T14:30" es "hace 10 días a las 14:30", así la
// demo siempre muestra una temporada alrededor de hoy.
// Lo que se cambie queda solo en la memoria de esa instancia (la demo no deja guardar
// nada desde afuera: ver MODO_DEMO en lib/rutas.js).
'use strict';
const fs = require('fs');
const path = require('path');
const { token, ahoraISO } = require('./util');

const ARCHIVO = path.join(__dirname, '..', 'demo', 'datos-demo.json');

function hoyAR(dias = 0) {
  const d = new Date(Date.now() - 3 * 3600e3 + dias * 864e5);
  return d.toISOString().slice(0, 10);
}
function fecha(v) {
  if (typeof v !== 'string') return v;
  const m = /^@([+-]\d+)(?:T(\d\d:\d\d))?$/.exec(v);
  if (!m) return v;
  const dia = hoyAR(Number(m[1]));
  return m[2] ? new Date(`${dia}T${m[2]}:00-03:00`).toISOString() : dia;
}
function convertir(o) {
  if (Array.isArray(o)) return o.map(convertir);
  if (o && typeof o === 'object') return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, convertir(v)]));
  return fecha(o);
}

let db = null;
function cargar() {
  if (!db) db = convertir(JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')));
  return db;
}
const copia = (o) => (o ? JSON.parse(JSON.stringify(o)) : null);

module.exports = {
  tipo: 'demo',
  async cabanas() { return copia(cargar().cabanas); },
  async usuarios() { return copia(cargar().usuarios); },
  async crearUsuario(d) { const u = { id: token(6), ...d }; cargar().usuarios.push(u); return copia(u); },
  async actualizarUsuario(id, d) { const u = cargar().usuarios.find((x) => x.id === id); Object.assign(u, d); return copia(u); },
  async huespedes() { return copia(cargar().huespedes); },
  async huespedPorTel(tel) { return copia(cargar().huespedes.find((h) => h.telefono === tel) || null); },
  async huesped(id) { return copia(cargar().huespedes.find((h) => h.id === id) || null); },
  async crearHuesped(d) { const h = { id: token(6), notas: '', email: '', ...d, creado: ahoraISO() }; cargar().huespedes.push(h); return copia(h); },
  async actualizarHuesped(id, d) { const h = cargar().huespedes.find((x) => x.id === id); Object.assign(h, d); return copia(h); },
  async reservas() { return copia(cargar().reservas); },
  async reservasDeCabana(numero, desde) { return copia(cargar().reservas.filter((r) => r.cabana === numero && r.salida > desde)); },
  async reserva(id) { return copia(cargar().reservas.find((r) => r.id === id) || null); },
  async reservaPorToken(t) { return copia(cargar().reservas.find((r) => r.token === t) || null); },
  async ultimoNumero() { return cargar().reservas.reduce((m, r) => Math.max(m, Number(String(r.codigo).replace(/\D/g, '')) || 0), 0); },
  async crearReserva(d) { const r = { id: token(6), creada: ahoraISO(), ...d }; cargar().reservas.push(r); return copia(r); },
  async actualizarReserva(id, d) { const r = cargar().reservas.find((x) => x.id === id); Object.assign(r, d); return copia(r); },
  async borrarReserva(id) { const b = cargar(); b.reservas = b.reservas.filter((r) => r.id !== id); },
  async movimientos() { return copia(cargar().movimientos).sort((a, b) => b.fecha.localeCompare(a.fecha)); },
  async movimiento(id) { return copia(cargar().movimientos.find((x) => x.id === id) || null); },
  async crearMovimiento(d) { const x = { id: token(6), creado: ahoraISO(), ...d }; cargar().movimientos.push(x); return copia(x); },
  async actualizarMovimiento(id, d) { const x = cargar().movimientos.find((y) => y.id === id); Object.assign(x, d); return copia(x); },
  async borrarMovimiento(id) { const b = cargar(); b.movimientos = b.movimientos.filter((x) => x.id !== id); }
};
