// Almacenamiento LOCAL (desarrollo y modo prueba): un archivo JSON en ./datos/db.json.
// Misma interfaz que store-notion.js. No se usa en Vercel.
'use strict';
const fs = require('fs');
const path = require('path');
const { token, ahoraISO } = require('./util');

const DATOS = process.env.DATOS_DIR || path.join(__dirname, '..', 'datos');
const ARCHIVO = path.join(DATOS, 'db.json');
const CABANAS = [
  { numero: 1, nombre: 'Cabaña del Sauce', capacidad: 6, extra: 0, precio: 120000, camas: '1 cama matrimonial y 4 camas individuales (cuchetas)' },
  { numero: 2, nombre: 'Cabaña del Ceibo', capacidad: 4, extra: 1, precio: 100000, camas: '1 cama matrimonial, 2 camas individuales (marinera) y sillón cama' },
  { numero: 3, nombre: 'Cabaña del Aromo', capacidad: 6, extra: 0, precio: 120000, camas: '1 cama matrimonial y 4 camas individuales (cuchetas)' }
];

let db = null;
function cargar() {
  if (db) return db;
  fs.mkdirSync(DATOS, { recursive: true });
  try { db = JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')); }
  catch { db = { cabanas: CABANAS.map((c) => ({ id: 'c' + c.numero, ...c })), usuarios: [], huespedes: [], reservas: [], movimientos: [] }; guardar(); }
  if (!db.movimientos) db.movimientos = [];
  return db;
}
function guardar() {
  const tmp = ARCHIVO + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2)); fs.renameSync(tmp, ARCHIVO);
}
const copia = (o) => (o ? JSON.parse(JSON.stringify(o)) : null);

module.exports = {
  tipo: 'local',
  DATOS,
  async cabanas() { return copia(cargar().cabanas).map((c) => ({ precio: (CABANAS.find((x) => x.numero === c.numero) || {}).precio || 0, ...c })); },
  async usuarios() { return copia(cargar().usuarios); },
  async crearUsuario(d) { const u = { id: token(6), ...d }; cargar().usuarios.push(u); guardar(); return copia(u); },
  async actualizarUsuario(id, d) { const u = cargar().usuarios.find((x) => x.id === id); Object.assign(u, d); guardar(); return copia(u); },
  async huespedes() { return copia(cargar().huespedes); },
  async huespedPorTel(tel) { return copia(cargar().huespedes.find((h) => h.telefono === tel) || null); },
  async huesped(id) { return copia(cargar().huespedes.find((h) => h.id === id) || null); },
  async crearHuesped(d) { const h = { id: token(6), notas: '', email: '', ...d, creado: ahoraISO() }; cargar().huespedes.push(h); guardar(); return copia(h); },
  async actualizarHuesped(id, d) { const h = cargar().huespedes.find((x) => x.id === id); Object.assign(h, d); guardar(); return copia(h); },
  async reservas() { return copia(cargar().reservas); },
  async reservasDeCabana(numero, desde) { return copia(cargar().reservas.filter((r) => r.cabana === numero && r.salida > desde)); },
  async reserva(id) { return copia(cargar().reservas.find((r) => r.id === id) || null); },
  async reservaPorToken(t) { return copia(cargar().reservas.find((r) => r.token === t) || null); },
  async ultimoNumero() { return cargar().reservas.reduce((m, r) => Math.max(m, Number(String(r.codigo).replace(/\D/g, '')) || 0), 0); },
  async crearReserva(d) { const r = { id: token(6), creada: ahoraISO(), ...d }; cargar().reservas.push(r); guardar(); return copia(r); },
  async actualizarReserva(id, d) { const r = cargar().reservas.find((x) => x.id === id); Object.assign(r, d); guardar(); return copia(r); },
  async borrarReserva(id) { const b = cargar(); b.reservas = b.reservas.filter((r) => r.id !== id); guardar(); },
  async movimientos() { return copia(cargar().movimientos).sort((a, b) => b.fecha.localeCompare(a.fecha)); },
  async movimiento(id) { return copia(cargar().movimientos.find((x) => x.id === id) || null); },
  async crearMovimiento(d) { const x = { id: token(6), creado: ahoraISO(), ...d }; cargar().movimientos.push(x); guardar(); return copia(x); },
  async actualizarMovimiento(id, d) { const x = cargar().movimientos.find((y) => y.id === id); Object.assign(x, d); guardar(); return copia(x); },
  async borrarMovimiento(id) { const b = cargar(); b.movimientos = b.movimientos.filter((x) => x.id !== id); guardar(); }
};
