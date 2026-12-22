// Utilidades compartidas: fechas en hora argentina, teléfonos, ids.
'use strict';
const crypto = require('crypto');

const ZONA = 'America/Argentina/Buenos_Aires';
const HORAS_ESPERA = 24;
const ESTADOS_ACTIVOS = ['pendiente', 'confirmada', 'checkin', 'estadia', 'finalizada', 'cerrado']; // 'cerrado' = días cerrados por el complejo (limpieza, arreglos)

// "Hoy" según la hora de Argentina, sin importar dónde corra el servidor (Vercel corre en UTC).
function hoy(fecha) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(fecha ? new Date(fecha) : new Date());
}
const esFecha = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(Date.parse(s + 'T12:00:00Z'));
function sumarDias(fecha, n) {
  const d = new Date(fecha + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
// Noches pagas: desde la llegada (incluida) hasta la salida (excluida). La noche de la salida es de limpieza (ver ocupacion() en rutas.js).
function noches(llegada, salida) {
  const out = []; let d = llegada;
  for (let i = 0; d < salida && i < 400; i++) { out.push(d); d = sumarDias(d, 1); }
  return out;
}
// Teléfono argentino a formato WhatsApp: 549 + área + número, sin 0 ni 15.
function normTel(t) {
  let d = String(t || '').replace(/\D/g, '');
  if (d.startsWith('549')) return d;
  if (d.startsWith('54')) d = d.slice(2);
  if (d.startsWith('0')) d = d.slice(1);
  d = d.replace(/^(\d{2,4})15(\d{6,8})$/, '$1$2');
  return d.length === 10 ? '549' + d : d;
}
const token = (bytes = 16) => crypto.randomBytes(bytes).toString('hex');
const ahoraISO = () => new Date().toISOString();
// Temporada de alquiler: de julio a junio ("2026-2027").
function temporada(fecha) {
  const [y, m] = fecha.split('-').map(Number);
  return m >= 7 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
}

// $150.000 (sin decimales, separador de miles con punto)
const pesos = (n) => '$' + Math.round(Number(n) || 0).toLocaleString('es-AR');

module.exports = { pesos, ZONA, HORAS_ESPERA, ESTADOS_ACTIVOS, hoy, esFecha, sumarDias, noches, normTel, token, ahoraISO, temporada };
