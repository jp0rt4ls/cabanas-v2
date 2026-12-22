// node scripts/generar-demo.js
//
// Arma demo/datos-demo.json: una temporada inventada para la demo pública
// (huéspedes, reservas en todos los estados, cobros y gastos). Las fechas se
// guardan relativas a hoy ("@+3" = dentro de 3 días) y lib/store-demo.js las
// convierte al cargar, así la demo siempre se ve "en temporada".
// Azar con semilla fija: correrlo dos veces da lo mismo.
'use strict';
const fs = require('fs');
const path = require('path');

let semilla = 20261222;
function azar() {
  semilla |= 0; semilla = (semilla + 0x6d2b79f5) | 0;
  let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const entre = (a, b) => a + Math.floor(azar() * (b - a + 1));
const uno = (xs) => xs[Math.floor(azar() * xs.length)];
const hex = (n) => Array.from({ length: n }, () => '0123456789abcdef'[entre(0, 15)]).join('');
const pesos = (n) => '$ ' + n.toLocaleString('es-AR');
// Código del link de check-in de una reserva de ejemplo: 32 caracteres hexadecimales como los
// reales, pero con un patrón a la vista ("c0dec0de…" + número) para que se note que es de la demo.
const tokenDemo = (n) => 'c0de'.repeat(6) + String(n).padStart(8, '0');
const d = (n, hora) => `@${n >= 0 ? '+' : ''}${n}${hora ? 'T' + hora : ''}`;

const CABANAS = [
  { id: 'c1', numero: 1, nombre: 'Cabaña del Sauce', capacidad: 6, extra: 0, precio: 120000, camas: '1 cama matrimonial y 4 camas individuales', wifiRed: 'Cabana1-Ejemplo', wifiClave: 'clave-de-ejemplo' },
  { id: 'c2', numero: 2, nombre: 'Cabaña del Ceibo', capacidad: 4, extra: 1, precio: 100000, camas: '1 cama matrimonial, 2 camas individuales y sillón cama', wifiRed: 'Cabana2-Ejemplo', wifiClave: 'clave-de-ejemplo' },
  { id: 'c3', numero: 3, nombre: 'Cabaña del Aromo', capacidad: 6, extra: 0, precio: 120000, camas: '1 cama matrimonial y 4 camas individuales', wifiRed: 'Cabana3-Ejemplo', wifiClave: 'clave-de-ejemplo' },
];
const NOMBRES = ['Laura', 'Martín', 'Sofía', 'Diego', 'Valeria', 'Pablo', 'Carla', 'Lucas', 'Florencia', 'Nicolás', 'Julieta', 'Matías', 'Romina', 'Gustavo', 'Paula', 'Andrés'];
const APELLIDOS = ['Gómez', 'Fernández', 'López', 'Díaz', 'Martínez', 'Pérez', 'Romero', 'Sosa', 'Torres', 'Ruiz', 'Acosta', 'Benítez'];

const huespedes = [];
function huesped() {
  const nombre = `${uno(NOMBRES)} ${uno(APELLIDOS)}`;
  const h = { id: hex(12), nombre, telefono: `11${entre(10000000, 99999999)}`, email: `${nombre.split(' ')[0].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')}${entre(10, 99)}@ejemplo.com`, notas: '', creado: d(-entre(20, 60), '10:00') };
  huespedes.push(h);
  return h;
}

const reservas = [];
const movimientos = [];
let numero = 0;
function reservar(cab, llegada, noches, estado, origen = uno(['web', 'web', 'panel'])) {
  const h = huesped();
  const total = cab.precio * noches;
  const personas = entre(2, cab.capacidad);
  const creada = Math.min(llegada - entre(5, 25), -1);
  const historial = [{ fecha: d(creada, '11:20'), texto: origen === 'web' ? 'Solicitud enviada desde la web' : 'Cargada a mano por el dueño' }];
  const r = {
    id: hex(12), creada: d(creada, '11:20'), codigo: 'CE-' + String(++numero).padStart(4, '0'), token: tokenDemo(numero),
    cabana: cab.numero, llegada: d(llegada), salida: d(llegada + noches), personas, huesped: h.id,
    estado, origen, vence: estado === 'pendiente' ? d(1, '11:20') : '', mensaje: origen === 'web' && azar() < 0.4 ? '¿Se puede llevar mascota?' : '',
    sena: '', total: `${pesos(total)} (${noches} ${noches === 1 ? 'noche' : 'noches'} × ${pesos(cab.precio)})`, importe: total, notas: '',
    checkin: null, checkout: null, historial,
  };
  const sena = Math.round(total * 0.3 / 1000) * 1000;
  const cobrar = (rubro, monto, dia) => movimientos.push({
    id: hex(12), creado: d(dia, '12:00'), tipo: 'Ingreso', rubro, fecha: d(dia), monto, cabana: String(cab.numero),
    medio: uno(['Transferencia', 'Transferencia', 'Mercado Pago', 'Efectivo']), concepto: `${rubro} ${r.codigo} · ${h.nombre}`, reserva: r.id, notas: '', cargadoPor: 'Dueño',
  });
  if (['confirmada', 'checkin', 'estadia', 'finalizada'].includes(estado)) {
    cobrar('Seña', sena, creada + 1);
    historial.push({ fecha: d(creada + 1, '18:05'), texto: 'Seña recibida: reserva confirmada (Dueño)' });
  }
  if (['checkin', 'estadia', 'finalizada'].includes(estado)) {
    r.checkin = { horaLlegada: uno(['14:00', '15:30', '17:00', '19:00']), personas, patente: `AB${entre(100, 999)}CD`, dni: [], comentario: '', fecha: d(llegada - 1, '20:10'), aceptoPrivacidad: true };
    historial.push({ fecha: d(llegada - 1, '20:10'), texto: `El huésped completó el check-in online (llega ${r.checkin.horaLlegada})` });
  }
  if (['estadia', 'finalizada'].includes(estado)) {
    cobrar('Saldo de estadía', total - sena, llegada);
    historial.push({ fecha: d(llegada, '16:00'), texto: 'Llegó el huésped (Dueño)' });
  }
  if (estado === 'finalizada') historial.push({ fecha: d(llegada + noches, '10:30'), texto: 'El huésped se fue: estadía finalizada (Dueño)' });
  if (estado === 'cancelada') historial.push({ fecha: d(creada + 2, '09:00'), texto: 'Reserva cancelada (Dueño)' });
  reservas.push(r);
}

// Temporada: cada cabaña va encadenando estadías desde hace 40 días hasta dentro de 45.
for (const cab of CABANAS) {
  let dia = -40 + entre(0, 4);
  while (dia < 45) {
    const noches = entre(2, 6);
    const fin = dia + noches;
    let estado;
    if (fin <= 0) estado = 'finalizada';
    else if (dia <= 0) estado = 'estadia';
    else if (dia <= 3) estado = 'checkin';
    else if (dia <= 30) estado = azar() < 0.85 ? 'confirmada' : 'pendiente';
    else estado = azar() < 0.5 ? 'confirmada' : 'pendiente';
    reservar(cab, dia, noches, estado);
    dia = fin + 1 + entre(0, 3);   // la noche del día de salida queda para limpiar
  }
}
// Algunas que no prosperaron (no ocupan días)
for (let i = 0; i < 3; i++) reservar(uno(CABANAS), entre(5, 30), 2, 'cancelada');
// Un día cerrado por mantenimiento
reservas.push({ id: hex(12), creada: d(-3, '09:00'), codigo: 'CE-' + String(++numero).padStart(4, '0'), token: tokenDemo(numero), cabana: 2, llegada: d(50), salida: d(52), personas: 0, huesped: '', estado: 'cerrado', origen: 'panel', vence: '', mensaje: '', sena: '', total: '', importe: 0, notas: 'Pintura de la galería', checkin: null, checkout: null, historial: [{ fecha: d(-3, '09:00'), texto: 'Días cerrados por el complejo (Dueño)' }] });

// La reserva del link de check-in que se muestra en el README: una confirmada que llega pronto.
const paraCheckin = reservas.find((r) => r.estado === 'confirmada');
paraCheckin.token = 'cafe'.repeat(8);

// Gastos del complejo
const gastos = [['Luz', 85000], ['Gas', 42000], ['Agua', 18000], ['Internet y TV', 36000], ['Limpieza y lavandería', 120000], ['Pileta', 65000], ['Jardín', 40000], ['Insumos', 55000], ['Publicidad', 30000]];
for (const [rubro, monto] of gastos) {
  for (const hace of [-35, -5]) {
    movimientos.push({ id: hex(12), creado: d(hace, '10:00'), tipo: 'Gasto', rubro, fecha: d(hace + entre(0, 3)), monto: Math.round(monto * (0.9 + azar() * 0.2) / 100) * 100, cabana: 'General', medio: uno(['Transferencia', 'Efectivo']), concepto: rubro, notas: '', cargadoPor: 'Dueño' });
  }
}
movimientos.push({ id: hex(12), creado: d(-12, '10:00'), tipo: 'Gasto', rubro: 'Mantenimiento y arreglos', fecha: d(-12), monto: 78000, cabana: '3', medio: 'Efectivo', concepto: 'Arreglo del aire acondicionado', notas: '', cargadoPor: 'Dueño' });

const datos = { cabanas: CABANAS, usuarios: [], huespedes, reservas, movimientos };
fs.mkdirSync(path.join(__dirname, '..', 'demo'), { recursive: true });
fs.writeFileSync(path.join(__dirname, '..', 'demo', 'datos-demo.json'), JSON.stringify(datos, null, 1));
console.log(`Listo: ${reservas.length} reservas, ${huespedes.length} huéspedes, ${movimientos.length} movimientos. Check-in de ejemplo: /checkin?t=${paraCheckin.token}`);
