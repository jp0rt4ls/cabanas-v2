// Toda la lógica del sistema de reservas. No sabe dónde corre: la usan api/index.js (Vercel) y servidor-local.js.
// manejar({ metodo, ruta, query, cuerpo, cookie, ip, seguro }) -> { codigo, cuerpo, cookie?, archivo? }
'use strict';
const fs = require('fs');
const path = require('path');
const U = require('./util');
const S = require('./sesion');
const drive = require('./drive');
const correo = require('./correo');
const mails = require('./mails');
const pdf = require('./pdf');
// Dónde se guardan los datos:
// - con NOTION_TOKEN: Notion (producción);
// - con DATOS_DIR o MODO_LOCAL=1: un archivo JSON local (desarrollo y pruebas);
// - sin nada de eso: la DEMO pública, con datos inventados en memoria y sin guardar
//   nada de lo que mande un visitante.
const MODO_DEMO = !process.env.NOTION_TOKEN && !process.env.DATOS_DIR && process.env.MODO_LOCAL !== '1';
const AVISO_DEMO = 'Es una demo: podés recorrer todo, pero no se guardan cambios.';
const db = process.env.NOTION_TOKEN ? require('./store-notion') : MODO_DEMO ? require('./store-demo') : require('./store-local');

const WHATSAPP_NEGOCIO = '5490000000000';
const SITIO = process.env.SITIO_URL || 'https://cabanas-jp0rt4ls.vercel.app';
const EMAIL_OK = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i;
const MAX_FOTOS = 8;
const MAX_FOTO_BASE64 = 4e6; // ~3 MB por foto (el celular las achica a 1280 px: pesan ~300 KB)
const ESTADOS_CHECKIN = ['confirmada', 'checkin', 'estadia'];
const TEXTOS = {
  pendiente: 'Volvió a pendiente', confirmada: 'Seña recibida: reserva confirmada', checkin: 'Check-in marcado',
  estadia: 'Llegó el huésped', finalizada: 'El huésped se fue: estadía finalizada', cancelada: 'Reserva cancelada'
};

const ok = (cuerpo, extra = {}) => ({ codigo: 200, cuerpo, ...extra });
const mal = (codigo, error) => ({ codigo, cuerpo: { error } });
const fmt = (s) => s.split('-').reverse().join('/');
const nota = (texto) => ({ fecha: U.ahoraISO(), texto });

// ---------- reglas de ocupación ----------
// Una pendiente cuyo plazo de 24 h ya pasó cuenta como vencida aunque todavía no se haya escrito en la base.
const vencida = (r) => r.estado === 'pendiente' && r.vence && new Date(r.vence) < new Date();
const activa = (r) => U.ESTADOS_ACTIVOS.includes(r.estado) && !vencida(r);

async function marcarVencidas(lista) {
  for (const r of lista.filter(vencida)) {
    r.estado = 'vencida'; r.historial = [...(r.historial || []), nota('Venció: no se confirmó la seña en 24 horas')];
    await db.actualizarReserva(r.id, { estado: r.estado, historial: r.historial });
  }
  return lista;
}
// Regla de limpieza (pedido del dueño 15/10): la noche del día de salida queda para limpiar la cabaña.
// Si alguien sale el 26/12, el 26 a la noche no se alquila y la próxima llegada puede ser el 27.
// Los días cerrados a mano (Estado "cerrado") no llevan noche de limpieza.
const esCierre = (r) => r.estado === 'cerrado' || r.origen === 'cierre';
const nochesDe = (r) => U.noches(r.llegada, r.salida);
const limpiezaDe = (r) => (esCierre(r) ? [] : [r.salida]);
// Mapa noche -> 'reservado' | 'espera' | 'cerrado' | 'limpieza'
async function ocupacion(numero, desde, excluirId) {
  const mapa = {}; const prio = { reservado: 4, espera: 3, cerrado: 2, limpieza: 1 };
  const poner = (n, v) => { if (!mapa[n] || prio[v] > prio[mapa[n]]) mapa[n] = v; };
  (await db.reservasDeCabana(numero, U.sumarDias(desde, -1))).filter((r) => activa(r) && r.id !== excluirId).forEach((r) => {
    nochesDe(r).forEach((n) => poner(n, esCierre(r) ? 'cerrado' : r.estado === 'pendiente' ? 'espera' : 'reservado'));
    limpiezaDe(r).forEach((n) => poner(n, 'limpieza'));
  });
  return mapa;
}
// ¿Se pisa con algo? Una reserva necesita libres sus noches y además la noche de limpieza del día de salida
// (esa puede caer en un día cerrado o en otra noche de limpieza). Un cierre choca con noches de huéspedes y con otro cierre, no con una noche de limpieza.
async function choca(numero, llegada, salida, excluirId, cierre = false) {
  const ocup = await ocupacion(numero, llegada, excluirId);
  if (cierre) return U.noches(llegada, salida).some((n) => ['reservado', 'espera', 'cerrado'].includes(ocup[n]));
  return U.noches(llegada, salida).some((n) => ocup[n]) || ['reservado', 'espera'].includes(ocup[salida]);
}
// Mismo criterio entre dos reservas ya guardadas
function sePisan(a, b) {
  const na = new Set(nochesDe(a)), nb = new Set(nochesDe(b));
  if ([...na].some((n) => nb.has(n))) return true;
  if (!esCierre(a) && limpiezaDe(b).some((n) => na.has(n))) return true;
  if (!esCierre(b) && limpiezaDe(a).some((n) => nb.has(n))) return true;
  return false;
}
// Dos pedidos casi al mismo tiempo pueden pasar el control. Después de guardar, se vuelve a mirar:
// si hay otra reserva activa anterior que se pisa con esta, esta se borra y se avisa (gana la primera).
async function chequeoPosterior(r) {
  const otras = (await db.reservasDeCabana(r.cabana, U.sumarDias(r.llegada, -1))).filter((x) => x.id !== r.id && activa(x));
  const gana = otras.find((x) => sePisan(r, x) && (x.creada < r.creada || (x.creada === r.creada && x.id < r.id)));
  if (gana) { await db.borrarReserva(r.id); return false; }
  return true;
}

async function cabanas() {
  return (await db.cabanas()).map((c) => ({ id: c.numero, numero: c.numero, nombre: c.nombre, capacidad: c.capacidad, extra: c.extra, camas: c.camas, precio: Number(c.precio) || 0 }));
}
async function huespedPorTel(nombre, telefono, email) {
  // Mismo cliente = mismo teléfono. Si no se cargó teléfono, se reconoce por email y, si tampoco hay, por el nombre igual
  // (así 3 cabañas para la misma persona quedan en un solo huésped aunque se carguen sin teléfono).
  const tel = U.normTel(telefono);
  let h = tel ? await db.huespedPorTel(tel) : null;
  if (!h && !tel) {
    const lista = await db.huespedes(); const llano = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
    h = (email && lista.find((x) => llano(x.email) === llano(email))) || (!email && lista.find((x) => llano(x.nombre) === llano(nombre))) || null;
  }
  if (!h) return db.crearHuesped({ nombre, telefono: tel, email: email || '' });
  const cambios = {};
  if (tel && !h.telefono) cambios.telefono = tel;
  if (nombre && nombre !== h.nombre) cambios.nombre = nombre;
  if (email && email !== h.email) cambios.email = email;
  return Object.keys(cambios).length ? db.actualizarHuesped(h.id, cambios) : h;
}
// Total de la estadía con el precio por noche de la cabaña (se edita en Notion). Si no hay precio cargado, queda vacío.
function cotizar(cab, llegada, salida) {
  const n = U.noches(llegada, salida).length;
  if (!cab || !cab.precio) return { noches: n, total: 0, texto: '' };
  const total = n * cab.precio;
  return { noches: n, total, texto: `${U.pesos(total)} (${n} ${n === 1 ? 'noche' : 'noches'} × ${U.pesos(cab.precio)})` };
}
// Descuento interno (solo panel, nunca en la web): { modo: 'monto' | 'porcentaje' | 'noche', valor, motivo }.
// "noche" = precio especial por noche (ej.: baja por cantidad de noches). Se aplica sobre la base (total sin descuento).
// Devuelve { error } o { descuento, importe, total } con el total final ya descontado.
function aplicarDescuento(base, noches, d) {
  const modo = String((d && d.modo) || ''); const valor = Math.round(Number(d && d.valor) || 0);
  const motivo = String((d && d.motivo) || '').trim().slice(0, 120);
  if (!['monto', 'porcentaje', 'noche'].includes(modo)) return { error: 'Elegí el tipo de descuento.' };
  if (!(base > 0)) return { error: 'Para aplicar un descuento primero tiene que haber un total (cargá el precio de la cabaña o el total).' };
  if (!(valor > 0)) return { error: 'Poné cuánto es el descuento.' };
  let final, texto;
  if (modo === 'porcentaje') {
    if (valor >= 100) return { error: 'El porcentaje tiene que ser menor a 100.' };
    final = Math.round(base * (100 - valor) / 100); texto = `${valor}% de descuento`;
  } else if (modo === 'monto') {
    if (valor >= base) return { error: 'El descuento tiene que ser menor al total.' };
    final = base - valor; texto = `${U.pesos(valor)} de descuento`;
  } else {
    if (!(noches > 0)) return { error: 'Revisá las fechas.' };
    final = valor * noches; if (final >= base) return { error: `Con ${U.pesos(valor)} por noche no hay descuento: el total sin descuento es ${U.pesos(base)}.` };
    texto = `${noches} ${noches === 1 ? 'noche' : 'noches'} × ${U.pesos(valor)}, precio especial`;
  }
  return { importe: final, total: modo === 'noche' ? `${U.pesos(final)} (${texto})` : `${U.pesos(final)} (${U.pesos(base)} − ${texto})`,
    descuento: { modo, valor, motivo, lista: base, monto: base - final } };
}
const textoDescuento = (x) => `${x.modo === 'porcentaje' ? x.valor + '%' : x.modo === 'monto' ? U.pesos(x.valor) : 'precio especial ' + U.pesos(x.valor) + '/noche'} (${U.pesos(x.lista)} → ${U.pesos(x.lista - x.monto)})${x.motivo ? ' · ' + x.motivo : ''}`;
async function nuevaReserva(d, origen, usuario) {
  const estado = d.estado || 'pendiente';
  const cot = cotizar((await cabanas()).find((c) => c.numero === d.cabana), d.llegada, d.salida);
  if (d.descuento) { /* importe y total ya vienen con el descuento aplicado */ } else if (!(d.importe > 0)) { d.importe = cot.total; d.total = cot.texto; } else if (d.importe !== cot.total) d.total = U.pesos(d.importe); else d.total = cot.texto;
  const r = await db.crearReserva({
    codigo: 'CE-' + String((await db.ultimoNumero()) + 1).padStart(4, '0'), token: U.token(16),
    cabana: d.cabana, llegada: d.llegada, salida: d.salida, personas: d.personas, huesped: d.huesped,
    estado, origen, vence: estado === 'pendiente' ? new Date(Date.now() + U.HORAS_ESPERA * 3600e3).toISOString() : '',
    mensaje: d.mensaje || '', sena: d.sena || '', total: d.total || '', importe: d.importe || 0, notas: d.notas || '',
    checkin: null, checkout: null, ...(d.descuento ? { descuento: d.descuento } : {}),
    historial: [nota(origen === 'web' ? 'Solicitud enviada desde la web' : `Cargada a mano por ${usuario}`), ...(d.descuento ? [nota(`Descuento: ${textoDescuento(d.descuento)} (${usuario})`)] : [])]
  });
  if (!(await chequeoPosterior(r))) return null;
  return r;
}

// ---------- copia en Drive ----------
// Nunca frena la operación: si el puente falla, la reserva queda con "Copia en Drive: pendiente" y se reintenta desde el panel.
async function copiarADrive(r) {
  if (!drive.configurado()) return r;
  const [h, c] = await Promise.all([r.huesped ? db.huesped(r.huesped) : null, (await cabanas()).find((x) => x.numero === r.cabana)]);
  const j = await drive.copiarReserva(r, h, c);
  const cambios = j.ok ? { driveEstado: 'ok', driveCarpeta: j.carpeta || r.driveCarpeta || '' } : { driveEstado: 'pendiente' };
  if (cambios.driveEstado === r.driveEstado && cambios.driveCarpeta === r.driveCarpeta) return r;
  return db.actualizarReserva(r.id, cambios);
}

// ---------- vista pública de una reserva (link de check-in) ----------
async function reservaPublica(r) {
  const c = (await cabanas()).find((x) => x.numero === r.cabana); const h = r.huesped ? await db.huesped(r.huesped) : null;
  return {
    codigo: r.codigo, cabana: c ? `${c.nombre} N°${c.numero}` : '', llegada: r.llegada, salida: r.salida, personas: r.personas,
    nombre: h ? h.nombre : (r.huespedNombre || ''), estado: r.estado, checkinHecho: !!r.checkin, checkoutHecho: !!r.checkout,
    checkin: r.checkin ? { horaLlegada: r.checkin.horaLlegada, personas: r.checkin.personas, patente: r.checkin.patente } : null
  };
}

// ---------- fotos de DNI ----------
// Producción: van SOLO a Drive (la base guarda el link). Local sin Drive: quedan en datos/archivos.
const ARCHIVOS = path.join(process.env.DATOS_DIR || path.join(__dirname, '..', 'datos'), 'archivos');
async function guardarDni(r, fotos) {
  if (drive.configurado()) {
    const [h, c] = await Promise.all([r.huesped ? db.huesped(r.huesped) : null, (await cabanas()).find((x) => x.numero === r.cabana)]);
    const j = await drive.subirDni(r, h, c, fotos.map((f, i) => ({ nombre: `DNI ${i + 1}.${f.ext}`, tipo: f.tipo, base64: f.base64 })));
    if (!j.ok) return null;
    return { dni: j.archivos.map((a) => ({ nombre: a.nombre, url: a.url })), carpeta: j.carpeta };
  }
  if (db.tipo !== 'local') throw new Error('Falta configurar la copia en Drive (DRIVE_PUENTE_URL y DRIVE_PUENTE_CLAVE)');
  fs.mkdirSync(ARCHIVOS, { recursive: true });
  const dni = fotos.map((f) => { const n = `${r.codigo}-${U.token(6)}.${f.ext}`; fs.writeFileSync(path.join(ARCHIVOS, n), Buffer.from(f.base64, 'base64')); return n; });
  if (r.checkin) (r.checkin.dni || []).filter((n) => typeof n === 'string').forEach((n) => { try { fs.unlinkSync(path.join(ARCHIVOS, path.basename(n))); } catch {} });
  return { dni };
}

// ---------- ingresos y gastos ----------
const RUBROS = {
  Ingreso: ['Seña', 'Saldo de estadía', 'Otro ingreso'],
  Gasto: ['Luz', 'Gas', 'Agua', 'Internet y TV', 'Limpieza y lavandería', 'Pileta', 'Jardín', 'Mantenimiento y arreglos', 'Insumos', 'Impuestos y tasas', 'Publicidad', 'Comisiones', 'Otro gasto']
};
const MEDIOS = ['Transferencia', 'Efectivo', 'Mercado Pago', 'Otro'];
function validarMovimiento(b) {
  const tipo = b.tipo === 'Ingreso' ? 'Ingreso' : b.tipo === 'Gasto' ? 'Gasto' : null;
  if (!tipo) return { error: 'Elegí si es un ingreso o un gasto.' };
  if (!RUBROS[tipo].includes(b.rubro)) return { error: 'Elegí el rubro.' };
  if (!U.esFecha(b.fecha)) return { error: 'Revisá la fecha.' };
  const monto = Math.round(Number(b.monto) || 0);
  if (!(monto > 0) || monto > 1e10) return { error: 'Poné un monto mayor a cero.' };
  const cabana = ['1', '2', '3'].includes(String(b.cabana)) ? String(b.cabana) : 'General';
  const datos = { tipo, rubro: b.rubro, fecha: b.fecha, monto, cabana, medio: MEDIOS.includes(b.medio) ? b.medio : 'Otro',
    concepto: String(b.concepto || b.rubro).trim().slice(0, 120) || b.rubro, notas: String(b.notas || '').slice(0, 1000) };
  if (b.reserva) datos.reserva = String(b.reserva);
  return { datos };
}
// Cobro de una reserva: crea el ingreso, lo anota en el historial y (si se pide) confirma la reserva.
async function registrarCobro(r, { monto, medio, rubro, fecha, confirmar }, usuario) {
  const nombre = r.huespedNombre || (r.huesped ? ((await db.huesped(r.huesped)) || {}).nombre : '') || '';
  const mov = await db.crearMovimiento({ tipo: 'Ingreso', rubro, fecha, monto, cabana: String(r.cabana), medio: MEDIOS.includes(medio) ? medio : 'Otro',
    concepto: `${rubro} ${r.codigo}${nombre ? ' · ' + nombre : ''}`.slice(0, 120), reserva: r.id, notas: '', cargadoPor: usuario });
  const cobrado = (await db.movimientos()).filter((x) => x.reserva === r.id && x.tipo === 'Ingreso').reduce((a, x) => a + x.monto, 0);
  const c = { sena: U.pesos(cobrado) + ' cobrado', historial: [...r.historial, nota(`${rubro} cobrada: ${U.pesos(monto)} (${MEDIOS.includes(medio) ? medio.toLowerCase() : 'otro medio'}, ${usuario})`)] };
  if (confirmar && r.estado !== 'confirmada' && ['pendiente', 'vencida', 'cancelada'].includes(r.estado)) {
    c.estado = 'confirmada'; c.vence = ''; c.historial.push(nota(`${TEXTOS.confirmada} (${usuario})`));
  }
  let r2 = await copiarADrive(await db.actualizarReserva(r.id, c));
  await copiarMovimiento(mov, false, r2.codigo);
  if (c.estado === 'confirmada') r2 = await alConfirmar(r2);
  return { reserva: r2, movimiento: mov };
}
// Foto del ticket o comprobante: a Drive (o a la PC en modo local). Devuelve la URL, '' si no se pudo, null si no es imagen.
async function guardarComprobante(mov, foto) {
  if (String(foto).length > MAX_FOTO_BASE64) return null;
  const mm = String(foto).match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!mm) return null;
  const ext = mm[1] === 'jpeg' ? 'jpg' : mm[1];
  if (drive.configurado()) { const j = await drive.subirComprobante(mov, { tipo: 'image/' + mm[1], base64: mm[2], ext }); return j.ok ? j.url : ''; }
  if (db.tipo !== 'local') return '';
  fs.mkdirSync(ARCHIVOS, { recursive: true });
  const n = `mov-${mov.fecha}-${U.token(6)}.${ext}`; fs.writeFileSync(path.join(ARCHIVOS, n), Buffer.from(mm[2], 'base64'));
  return '/api/admin/archivo/' + n;
}
async function copiarMovimiento(mov, borrado, codigo) {
  if (!drive.configurado()) return;
  if (!codigo && mov.reserva) { const r = await db.reserva(mov.reserva); codigo = r ? r.codigo : ''; }
  await drive.copiarMovimiento(mov, codigo || '', !!borrado);
}

// ---------- mails al huésped ----------
// "confirmada": al pasar a confirmada (seña recibida). "recordatorio": 2 días antes de la llegada (lo dispara el cron de Vercel).
// Se anota en la reserva (columna Mails) cuándo salió cada uno, para no repetirlo. Nunca frena la operación.
const TIPOS_MAIL = { confirmada: 'Mail de reserva confirmada', recordatorio: 'Mail recordatorio (2 días antes)' };
async function armarMail(tipo, r) {
  const [h, cabs, movs] = await Promise.all([r.huesped ? db.huesped(r.huesped) : null, db.cabanas(), db.movimientos()]);
  const cab = cabs.find((c) => c.numero === r.cabana) || { nombre: 'Cabaña N°' + r.cabana, numero: r.cabana };
  const cobrado = movs.filter((x) => x.reserva === r.id && x.tipo === 'Ingreso').reduce((a, x) => a + x.monto, 0);
  const huesped = { nombre: h ? h.nombre : (r.huespedNombre || ''), email: h ? h.email : '' };
  const linkCheckin = `${SITIO}/checkin?t=${r.token}`;
  const m = tipo === 'confirmada'
    ? mails.confirmada({ reserva: r, huesped, cabana: cab, cobrado, linkCheckin })
    : mails.recordatorio({ reserva: r, huesped, cabana: cab, saldo: Math.max(0, (Number(r.importe) || 0) - cobrado), linkCheckin, checkinHecho: !!r.checkin });
  return { ...m, para: huesped.email };
}
async function mandarMail(tipo, r, quien) {
  const m = await armarMail(tipo, r);
  const reg = { ...(r.mails || {}) };
  let res;
  if (!EMAIL_OK.test(m.para || '')) res = { ok: false, error: 'La reserva no tiene un email válido' };
  else if (!correo.configurado()) res = { ok: false, error: 'Los mails todavía no están configurados' };
  else res = await correo.enviar({ para: m.para, asunto: m.asunto, html: m.html, texto: m.texto });
  if (res.ok) { reg[tipo] = U.ahoraISO(); delete reg[tipo + 'Error']; } else reg[tipo + 'Error'] = String(res.error || 'No se pudo mandar').slice(0, 200);
  const hist = res.ok ? [...(r.historial || []), nota(`${TIPOS_MAIL[tipo]} enviado a ${m.para}${quien ? ` (${quien})` : ''}`)] : r.historial;
  const r2 = await db.actualizarReserva(r.id, { mails: reg, ...(res.ok ? { historial: hist } : {}) });
  return { ok: !!res.ok, error: res.ok ? '' : reg[tipo + 'Error'], reserva: r2 };
}
// Al confirmar: manda el mail una sola vez. Si no hay email o los mails no están configurados, no hace nada (no ensucia la reserva).
async function alConfirmar(r) {
  if (r.estado !== 'confirmada' || (r.mails && r.mails.confirmada) || !correo.configurado()) return r;
  const h = r.huesped ? await db.huesped(r.huesped) : null;
  if (!h || !EMAIL_OK.test(h.email || '')) return r;
  return (await mandarMail('confirmada', r)).reserva;
}
// Recordatorios: reservas confirmadas que llegan en 1 o 2 días, sin recordatorio y cuyo mail de confirmación no salió hoy.
async function mandarRecordatorios() {
  const hoy = U.hoy(); const limite = U.sumarDias(hoy, 2); const out = { enviados: [], errores: [] };
  if (!correo.configurado()) return { ...out, sinConfigurar: true };
  const lista = (await db.reservas()).filter((r) => ['confirmada', 'checkin'].includes(r.estado) && r.llegada > hoy && r.llegada <= limite
    && !(r.mails && r.mails.recordatorio) && !(r.mails && r.mails.confirmada && U.hoy(r.mails.confirmada) >= hoy));
  for (const r of lista) {
    const h = r.huesped ? await db.huesped(r.huesped) : null;
    if (!h || !EMAIL_OK.test(h.email || '')) continue;
    const x = await mandarMail('recordatorio', r, 'automático');
    (x.ok ? out.enviados : out.errores).push(r.codigo);
  }
  return out;
}

// ---------- límite de pedidos (por instancia; alcanza para frenar abusos simples) ----------
const limites = new Map();
function limitar(ip, clave, maximo, ventanaMs) {
  const k = clave + '|' + ip; const t = Date.now();
  const l = (limites.get(k) || []).filter((x) => t - x < ventanaMs); l.push(t); limites.set(k, l);
  if (limites.size > 5000) limites.clear();
  return l.length > maximo;
}

// ---------- rutas ----------
async function manejar({ metodo: m, ruta, query = {}, cuerpo: b = {}, cookie = '', ip = '', seguro = false, autorizacion = '' }) {
  b = b && typeof b === 'object' ? b : {};

  // Demo pública: se puede mirar todo, pero lo único que "se manda" es el pedido de
  // reserva, que se valida igual que siempre y se responde sin guardarlo.
  if (MODO_DEMO && m !== 'GET' && !['/api/solicitud', '/api/login', '/api/logout'].includes(ruta)) return mal(403, AVISO_DEMO);
  if (ruta === '/api/demo') return ok({ demo: MODO_DEMO });

  // --- públicas ---
  if (ruta === '/api/salud' && m === 'GET') return ok({ ok: true });

  if (ruta === '/api/cabanas' && m === 'GET') return ok({ cabanas: await cabanas(), whatsapp: WHATSAPP_NEGOCIO });

  if (ruta === '/api/disponibilidad' && m === 'GET') {
    const num = Number(query.cabana);
    if (!(await cabanas()).some((c) => c.numero === num)) return mal(400, 'Elegí una cabaña');
    const hoy = U.hoy();
    // La web solo distingue "en espera" de "no disponible"
    const dias = Object.fromEntries(Object.entries(await ocupacion(num, hoy)).filter(([n]) => n >= hoy).map(([n, v]) => [n, v === 'espera' ? 'espera' : 'reservado']));
    return ok({ dias, hoy });
  }

  if (ruta === '/api/solicitud' && m === 'POST') {
    if (limitar(ip, 'sol', 10, 3600e3)) return mal(429, 'Hiciste muchos pedidos seguidos. Probá en un rato o escribinos por WhatsApp.');
    if (b.sitio) return ok({ ok: true }); // trampa para robots: un campo oculto que una persona no completa
    const cab = (await cabanas()).find((c) => c.numero === Number(b.cabana));
    const nombre = String(b.nombre || '').trim().slice(0, 80); const tel = U.normTel(b.telefono); const personas = Number(b.personas);
    if (!cab) return mal(400, 'Elegí una cabaña.');
    if (!U.esFecha(b.llegada) || !U.esFecha(b.salida) || b.salida <= b.llegada) return mal(400, 'Revisá las fechas de llegada y salida.');
    if (b.llegada < U.hoy()) return mal(400, 'La llegada no puede ser un día que ya pasó.');
    if (U.noches(b.llegada, b.salida).length > 60) return mal(400, 'Para estadías de más de 60 noches escribinos por WhatsApp.');
    if (nombre.length < 3) return mal(400, 'Escribí tu nombre y apellido.');
    if (tel.length < 10) return mal(400, 'Revisá el teléfono: poné el código de área sin 0 y sin 15.');
    const email = String(b.email || '').trim().slice(0, 120);
    if (!EMAIL_OK.test(email)) return mal(400, 'Escribí un email válido: ahí te mandamos la confirmación.');
    if (!(personas >= 1 && personas <= cab.capacidad + cab.extra)) return mal(400, `Esta cabaña es para hasta ${cab.capacidad + cab.extra} personas.`);
    if (await choca(cab.numero, b.llegada, b.salida)) return mal(409, 'Alguien acaba de pedir esos días. Elegí otras fechas.');
    if (MODO_DEMO) {
      const cot = cotizar(cab, b.llegada, b.salida);
      return ok({ ok: true, demo: true, codigo: 'CE-DEMO', vence: new Date(Date.now() + U.HORAS_ESPERA * 3600e3).toISOString(), total: cot.total, totalTexto: cot.texto, whatsapp: '' });
    }
    const h = await huespedPorTel(nombre, tel, email);
    const r = await nuevaReserva({ cabana: cab.numero, llegada: b.llegada, salida: b.salida, personas, huesped: h.id, mensaje: String(b.mensaje || '').slice(0, 500) }, 'web');
    if (!r) return mal(409, 'Alguien acaba de pedir esos días. Elegí otras fechas.');
    await copiarADrive(r);
    const cot = cotizar(cab, r.llegada, r.salida);
    const texto = `Hola! Soy ${nombre}. Hice una solicitud de reserva (${r.codigo}) en la ${cab.nombre} N°${cab.numero}, del ${fmt(r.llegada)} al ${fmt(r.salida)}, para ${personas} personas${cot.total ? `. Total: ${cot.texto}` : ''}. ¿Cómo sigo con la seña?`;
    return ok({ ok: true, codigo: r.codigo, vence: r.vence, total: cot.total, totalTexto: cot.texto, whatsapp: `https://wa.me/${WHATSAPP_NEGOCIO}?text=${encodeURIComponent(texto)}` });
  }

  const mCk = ruta.match(/^\/api\/checkin\/([a-f0-9]{32})$/); const mCo = ruta.match(/^\/api\/checkout\/([a-f0-9]{32})$/);
  if (mCk || mCo) {
    if (limitar(ip, 'tok', 60, 3600e3)) return mal(429, 'Demasiados intentos. Probá en un rato.');
    const r = await db.reservaPorToken((mCk || mCo)[1]);
    if (!r) return mal(404, 'El link no es válido. Pedinos uno nuevo por WhatsApp.');
    if (m === 'GET') return ok({ reserva: await reservaPublica(r) });
    if (m !== 'POST') return mal(405, 'Método no permitido');
    if (!ESTADOS_CHECKIN.includes(r.estado)) return mal(400, 'Esta reserva todavía no está confirmada o ya terminó.');
    const cambios = {};
    if (mCk) {
      if (!b.acepta) return mal(400, 'Para seguir tenés que aceptar el aviso de privacidad.');
      if (!/^\d{2}:\d{2}$/.test(b.horaLlegada || '')) return mal(400, 'Indicá la hora aproximada de llegada.');
      const crudas = Array.isArray(b.dni) ? b.dni : [];
      if (!crudas.length) return mal(400, 'Subí al menos la foto del DNI del titular.');
      if (crudas.length > MAX_FOTOS) return mal(400, `Podés subir hasta ${MAX_FOTOS} fotos.`);
      const fotos = [];
      for (const f of crudas) {
        if (String(f).length > MAX_FOTO_BASE64) return mal(413, 'Alguna foto es demasiado pesada (máximo 3 MB). Sacala de nuevo o mandala por WhatsApp.');
        const mm = String(f).match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
        if (!mm) return mal(400, 'Alguna foto no es una imagen válida.');
        fotos.push({ ext: mm[1] === 'jpeg' ? 'jpg' : mm[1], tipo: 'image/' + mm[1], base64: mm[2] });
      }
      const g = await guardarDni(r, fotos);
      if (!g) return mal(502, 'No pudimos guardar las fotos. Probá de nuevo en un minuto; si sigue, escribinos por WhatsApp.');
      cambios.checkin = {
        horaLlegada: b.horaLlegada, personas: Number(b.personas) || r.personas, patente: String(b.patente || '').toUpperCase().slice(0, 12),
        dni: g.dni, comentario: String(b.comentario || '').slice(0, 500), fecha: U.ahoraISO(), aceptoPrivacidad: true
      };
      if (g.carpeta) cambios.driveCarpeta = g.carpeta;
      if (r.estado === 'confirmada') cambios.estado = 'checkin';
      cambios.historial = [...r.historial, nota(`El huésped completó el check-in online (llega ${b.horaLlegada})`)];
    } else {
      if (!/^\d{2}:\d{2}$/.test(b.hora || '')) return mal(400, 'Indicá a qué hora dejan la cabaña.');
      cambios.checkout = { hora: b.hora, comentario: String(b.comentario || '').slice(0, 500), fecha: U.ahoraISO() };
      cambios.historial = [...r.historial, nota(`El huésped avisó su salida (${b.hora})`)];
    }
    const r2 = await copiarADrive(await db.actualizarReserva(r.id, cambios));
    return ok({ ok: true, reserva: await reservaPublica(r2) });
  }

  // --- tarea diaria (Vercel Cron manda "Authorization: Bearer CRON_SECRET") ---
  if (ruta === '/api/cron/recordatorios' && m === 'GET') {
    if (!process.env.CRON_SECRET || autorizacion !== 'Bearer ' + process.env.CRON_SECRET) return mal(401, 'No autorizado');
    return ok({ ok: true, ...(await mandarRecordatorios()) });
  }

  // --- sesión ---
  if (ruta === '/api/login' && m === 'POST') {
    if (limitar(ip, 'login', 10, 900e3)) return mal(429, 'Demasiados intentos. Esperá 15 minutos.');
    const u = (await db.usuarios()).find((x) => x.usuario === String(b.usuario || '').trim().toLowerCase());
    if (!S.claveCorrecta(u, String(b.clave || ''))) return mal(401, 'Usuario o contraseña incorrectos.');
    return ok({ ok: true, nombre: u.nombre }, { cookie: S.crearCookie(u, seguro) });
  }
  if (ruta === '/api/logout' && m === 'POST') return ok({ ok: true }, { cookie: S.borrarCookie(seguro) });

  // Primer uso: si todavía no hay usuarios, el dueño pone las contraseñas de los dos (nadie más las conoce).
  // En Vercel pide además el CODIGO_ALTA que el dueño cargó en las variables, para que nadie se adelante.
  if (ruta === '/api/configurar' && m === 'POST') {
    if (limitar(ip, 'alta', 10, 900e3)) return mal(429, 'Demasiados intentos. Esperá 15 minutos.');
    if ((await db.usuarios()).length) return mal(400, 'El sistema ya tiene usuarios. Iniciá sesión.');
    if (process.env.CODIGO_ALTA && String(b.codigo || '') !== process.env.CODIGO_ALTA) return mal(401, 'El código de alta no es correcto.');
    if (!process.env.CODIGO_ALTA && db.tipo !== 'local') return mal(400, 'Falta CODIGO_ALTA en las variables de entorno de Vercel.');
    const lista = [{ usuario: 'dueno', nombre: 'Dueño', clave: b.claveJuan }, { usuario: 'encargada', nombre: 'Encargada', clave: b.claveAgos }];
    if (lista.some((x) => String(x.clave || '').length < 8)) return mal(400, 'Cada contraseña tiene que tener al menos 8 caracteres.');
    for (const x of lista) await db.crearUsuario({ usuario: x.usuario, nombre: x.nombre, ...S.hashClave(x.clave) });
    const u = (await db.usuarios()).find((x) => x.usuario === 'dueno');
    return ok({ ok: true, nombre: u.nombre }, { cookie: S.crearCookie(u, seguro) });
  }

  // --- panel (requiere sesión) ---
  const s = S.verificar(cookie);
  const usuarios = s || ruta === '/api/yo' ? await db.usuarios() : [];
  // Demo pública: el panel se abre sin usuario ni contraseña.
  const u = MODO_DEMO ? { usuario: 'demo', nombre: 'Visitante de la demo' } : s && usuarios.find((x) => x.usuario === s.u && x.hash.slice(0, 10) === s.h);
  if (ruta === '/api/yo') return ok({ usuario: u ? { nombre: u.nombre } : null, configurar: !MODO_DEMO && !usuarios.length, pideCodigo: !!process.env.CODIGO_ALTA });
  if (!u) return mal(401, 'Iniciá sesión');

  if (ruta === '/api/admin/todo' && m === 'GET') {
    const [cabs, huespedes, reservas, movimientos] = await Promise.all([cabanas(), db.huespedes(), db.reservas(), db.movimientos()]);
    await marcarVencidas(reservas);
    return ok({ cabanas: cabs, huespedes, reservas, movimientos, rubros: RUBROS, medios: MEDIOS, ahora: U.ahoraISO(), hoy: U.hoy(), base: db.tipo, drive: drive.configurado(), correo: correo.configurado() });
  }
  if (ruta === '/api/admin/clave' && m === 'POST') {
    if (String(b.nueva || '').length < 8) return mal(400, 'La contraseña nueva tiene que tener al menos 8 caracteres.');
    if (!S.claveCorrecta(u, String(b.actual || ''))) return mal(400, 'La contraseña actual no es correcta.');
    const u2 = await db.actualizarUsuario(u.id, S.hashClave(String(b.nueva)));
    return ok({ ok: true }, { cookie: S.crearCookie({ ...u, ...u2 }, seguro) });
  }
  // --- Días cerrados (limpieza, arreglos, uso propio): ocupan el calendario y la web los muestra no disponibles.
  // Se guardan en Reservas con Estado "cerrado" y Origen "cierre", sin huésped, sin plata y sin copia a Drive.
  if (ruta === '/api/admin/cierres' && m === 'POST') {
    const todas = await cabanas(); const nums = [...new Set((Array.isArray(b.cabanas) ? b.cabanas : [b.cabana]).map(Number))].filter((n) => todas.some((c) => c.numero === n));
    if (!nums.length) return mal(400, 'Elegí al menos una cabaña.');
    if (!U.esFecha(b.desde) || !U.esFecha(b.hasta) || b.hasta < b.desde) return mal(400, 'Revisá las fechas.');
    const llegada = b.desde, salida = U.sumarDias(b.hasta, 1); // "hasta" es el último día cerrado (incluido)
    if (U.noches(llegada, salida).length > 120) return mal(400, 'Como mucho 120 días seguidos.');
    const motivo = String(b.motivo || 'Cerrado').trim().slice(0, 60) || 'Cerrado';
    const ocupadas = []; for (const n of nums) if (await choca(n, llegada, salida, null, true)) ocupadas.push(n);
    if (ocupadas.length) return mal(409, `Esos días ya tienen reservas en ${ocupadas.map((n) => 'N°' + n).join(', ')}. Cerrá solo los días libres.`);
    const hechos = [];
    for (const n of nums) {
      const r = await db.crearReserva({ codigo: 'CERRADO', token: U.token(16), cabana: n, llegada, salida, personas: 0, huesped: null, estado: 'cerrado', origen: 'cierre', vence: '',
        mensaje: '', sena: '', total: '', importe: 0, notas: motivo + (b.notas ? ' · ' + String(b.notas).trim().slice(0, 300) : ''), checkin: null, checkout: null,
        historial: [nota(`Días cerrados (${motivo}) por ${u.nombre}`)] });
      if (await chequeoPosterior(r)) hechos.push(r);
    }
    return ok({ ok: true, cierres: hechos });
  }
  const mCi = ruta.match(/^\/api\/admin\/cierres\/([a-f0-9-]+)$/);
  if (mCi && m === 'DELETE') {
    const r = await db.reserva(mCi[1]); if (!r || r.estado !== 'cerrado') return mal(404, 'No existe ese cierre');
    await db.borrarReserva(r.id); return ok({ ok: true });
  }
  if (ruta === '/api/admin/reservas' && m === 'POST') {
    const cab = (await cabanas()).find((c) => c.numero === Number(b.cabana));
    if (!cab) return mal(400, 'Elegí una cabaña.');
    if (!U.esFecha(b.llegada) || !U.esFecha(b.salida) || b.salida <= b.llegada) return mal(400, 'Revisá las fechas.');
    if (String(b.nombre || '').trim().length < 2) return mal(400, 'Falta el nombre del huésped.');
    if (String(b.email || '').trim() && !EMAIL_OK.test(String(b.email).trim())) return mal(400, 'Revisá el email del huésped (o dejalo vacío).');
    if (await choca(cab.numero, b.llegada, b.salida)) return mal(409, 'Esos días ya están ocupados o en espera en esa cabaña (recordá que el día de salida de cada estadía queda para limpiar).');
    // Descuento (opcional): se valida antes de crear nada
    let desc = null;
    if (b.descuento && b.descuento.modo) {
      const imp = Math.max(0, Math.round(Number(b.importe) || 0));
      desc = aplicarDescuento(imp > 0 ? imp : cotizar(cab, b.llegada, b.salida).total, U.noches(b.llegada, b.salida).length, b.descuento);
      if (desc.error) return mal(400, desc.error);
    }
    // "Cliente ya cargado": viene el id del huésped elegido en el panel; si no, se busca/crea por teléfono, email o nombre
    let h = b.huesped ? await db.huesped(String(b.huesped)) : null;
    if (h) { const c = {}; const nom = String(b.nombre).trim().slice(0, 80), em = String(b.email || '').trim().slice(0, 120), tel = U.normTel(b.telefono);
      if (nom && nom !== h.nombre) c.nombre = nom; if (em && em !== h.email) c.email = em; if (tel && tel !== h.telefono) c.telefono = tel;
      if (Object.keys(c).length) h = await db.actualizarHuesped(h.id, c); }
    else h = await huespedPorTel(String(b.nombre).trim().slice(0, 80), b.telefono, String(b.email || '').trim().slice(0, 120));
    const r = await nuevaReserva({
      cabana: cab.numero, llegada: b.llegada, salida: b.salida, personas: Number(b.personas) || 1, huesped: h.id,
      estado: ['confirmada', 'finalizada'].includes(b.estado) ? b.estado : 'pendiente', importe: Math.max(0, Math.round(Number(b.importe) || 0)), notas: String(b.notas || '').slice(0, 4000),
      ...(desc ? { importe: desc.importe, total: desc.total, descuento: desc.descuento } : {})
    }, 'manual', u.nombre);
    if (!r) return mal(409, 'Esos días se ocuparon recién. Revisá el calendario.');
    const sena = Math.round(Number(b.sena) || 0);
    if (sena > 0) {
      const x = await registrarCobro(r, { monto: sena, medio: b.medio, rubro: 'Seña', fecha: U.hoy() }, u.nombre);
      return ok({ ok: true, reserva: await alConfirmar(x.reserva) });
    }
    return ok({ ok: true, reserva: await alConfirmar(await copiarADrive(r)) });
  }
  const mDr = ruta.match(/^\/api\/admin\/reservas\/([a-f0-9-]+)\/drive$/);
  if (mDr && m === 'POST') {
    if (!drive.configurado()) return mal(400, 'La copia en Drive no está configurada.');
    const r = await db.reserva(mDr[1]); if (!r) return mal(404, 'No existe la reserva');
    const r2 = await copiarADrive({ ...r, driveEstado: '' });
    if (r2.driveEstado !== 'ok') return mal(502, 'Drive no respondió. Probá de nuevo en un rato.');
    return ok({ ok: true, reserva: r2 });
  }
  const mR = ruta.match(/^\/api\/admin\/reservas\/([a-f0-9-]+)$/);
  if (mR && m === 'PUT') {
    const r = await db.reserva(mR[1]); if (!r) return mal(404, 'No existe la reserva');
    if (vencida(r)) r.estado = 'vencida';
    const c = {}; const hist = [...r.historial];
    if (b.estado && b.estado !== r.estado) {
      if (!TEXTOS[b.estado]) return mal(400, 'Estado inválido');
      // "Llegó" y "Se fue" no se pueden marcar antes del día de llegada (casos CE-0013 y CE-0014)
      if (['estadia', 'finalizada'].includes(b.estado) && r.llegada > U.hoy()) return mal(400, `Todavía no llegó: la llegada es el ${r.llegada.split('-').reverse().join('/')}.`);
      if (!activa(r) && U.ESTADOS_ACTIVOS.includes(b.estado) && (await choca(r.cabana, r.llegada, r.salida, r.id))) return mal(409, 'Esos días ya los tomó otra reserva.');
      c.estado = b.estado;
      c.vence = b.estado === 'pendiente' ? new Date(Date.now() + U.HORAS_ESPERA * 3600e3).toISOString() : '';
      hist.push(nota(`${TEXTOS[b.estado]} (${u.nombre})`));
    }
    if (b.cabana || b.llegada || b.salida) {
      const cab = Number(b.cabana || r.cabana), ll = b.llegada || r.llegada, sa = b.salida || r.salida;
      if (!(await cabanas()).some((x) => x.numero === cab)) return mal(400, 'Elegí una cabaña.');
      if (!U.esFecha(ll) || !U.esFecha(sa) || sa <= ll) return mal(400, 'Revisá las fechas.');
      if (cab !== r.cabana || ll !== r.llegada || sa !== r.salida) {
        if (U.ESTADOS_ACTIVOS.includes(c.estado || r.estado) && (await choca(cab, ll, sa, r.id))) return mal(409, 'Esos días ya están ocupados en esa cabaña.');
        Object.assign(c, { cabana: cab, llegada: ll, salida: sa }); hist.push(nota(`Fechas o cabaña cambiadas (${u.nombre})`));
        // Si el total era el calculado automáticamente (y no lo editaron a mano), se recalcula con las nuevas fechas.
        const cabs = await cabanas();
        const antes = cotizar(cabs.find((x) => x.numero === r.cabana), r.llegada, r.salida).texto;
        const antesNum = cotizar(cabs.find((x) => x.numero === r.cabana), r.llegada, r.salida).total;
        if (!('importe' in b) && !('total' in b) && !('descuento' in b) && (!r.importe || r.importe === antesNum) && (!r.total || r.total === antes)) {
          const nueva = cotizar(cabs.find((x) => x.numero === cab), ll, sa); c.importe = nueva.total; c.total = nueva.texto;
        } else if (!('importe' in b) && !('descuento' in b) && r.descuento && r.descuento.lista === antesNum) {
          // tenía descuento sobre el precio calculado: se recalcula la base con las fechas nuevas y se vuelve a aplicar
          const nueva = cotizar(cabs.find((x) => x.numero === cab), ll, sa); const x = aplicarDescuento(nueva.total, U.noches(ll, sa).length, r.descuento);
          if (!x.error) Object.assign(c, { importe: x.importe, total: x.total, descuento: x.descuento });
        }
      }
    }
    if ('descuento' in b) {
      // El panel manda la base (total sin descuento) en "importe" y el descuento aparte; se guarda el total ya descontado.
      const ll = c.llegada || r.llegada, sa = c.salida || r.salida, cabN = c.cabana || r.cabana;
      const baseAntes = r.descuento ? r.descuento.lista : (r.importe || 0);
      let base = 'importe' in b ? Math.max(0, Math.round(Number(b.importe) || 0)) : baseAntes;
      const d = b.descuento && b.descuento.modo ? b.descuento : null;
      if (!base && d) base = cotizar((await cabanas()).find((x) => x.numero === cabN), ll, sa).total;
      if (d) {
        const x = aplicarDescuento(base, U.noches(ll, sa).length, d); if (x.error) return mal(400, x.error);
        const ant = r.descuento;
        if (!ant || ant.modo !== x.descuento.modo || ant.valor !== x.descuento.valor || ant.lista !== x.descuento.lista || (ant.motivo || '') !== x.descuento.motivo) {
          Object.assign(c, { importe: x.importe, total: x.total, descuento: x.descuento }); hist.push(nota(`Descuento: ${textoDescuento(x.descuento)} (${u.nombre})`));
        }
      } else if (r.descuento || base !== (r.importe || 0)) {
        const cot = cotizar((await cabanas()).find((x) => x.numero === cabN), ll, sa);
        Object.assign(c, { importe: base, total: !base ? '' : base === cot.total ? cot.texto : U.pesos(base), descuento: null });
        if (r.descuento) hist.push(nota(`Descuento quitado: total ${U.pesos(base)} (${u.nombre})`));
        else hist.push(nota(`Total acordado: ${base ? U.pesos(base) : 'sin definir'} (${u.nombre})`));
      }
    } else if ('importe' in b) {
      const n = Math.max(0, Math.round(Number(b.importe) || 0));
      if (n !== (r.importe || 0)) { c.importe = n; c.total = n ? U.pesos(n) : ''; if (r.descuento) c.descuento = null; hist.push(nota(`Total acordado: ${n ? U.pesos(n) : 'sin definir'} (${u.nombre})`)); }
    }
    ['sena', 'total', 'notas'].forEach((k) => { if (k in b && String(b[k]) !== r[k]) c[k] = String(b[k]).slice(0, k === 'notas' ? 4000 : 200); });
    if ('personas' in b && Number(b.personas) && Number(b.personas) !== r.personas) c.personas = Number(b.personas);
    if (!Object.keys(c).length) return ok({ ok: true, reserva: r });
    if (hist.length !== r.historial.length) c.historial = hist;
    let r2 = await copiarADrive(await db.actualizarReserva(r.id, c));
    if (c.estado === 'confirmada') r2 = await alConfirmar(r2);
    return ok({ ok: true, reserva: r2 });
  }
  // PDF de confirmación: solo reservas confirmadas (o después) que tengan al menos un cobro registrado
  // PDF de confirmación. ?todas=1 junta las reservas vigentes del mismo huésped (ej.: una familia que reservó 2 o 3 cabañas)
  const mPdf = ruta.match(/^\/api\/admin\/reservas\/([a-f0-9-]+)\/confirmacion\.pdf$/);
  if (mPdf && m === 'GET') {
    const OK_PDF = ['confirmada', 'checkin', 'estadia', 'finalizada'];
    const r = await db.reserva(mPdf[1]); if (!r) return mal(404, 'No existe la reserva');
    if (!OK_PDF.includes(r.estado)) return mal(400, 'La confirmación se descarga cuando la reserva está confirmada.');
    const [h, cabs, todas, movs] = await Promise.all([r.huesped ? db.huesped(r.huesped) : null, db.cabanas(), db.reservas(), db.movimientos()]);
    const hoy = U.hoy();
    const grupo = (query.todas && r.huesped
      ? todas.filter((x) => x.id === r.id || (x.huesped === r.huesped && OK_PDF.includes(x.estado) && x.salida >= hoy))
      : [r]).sort((a, b) => a.llegada.localeCompare(b.llegada) || a.cabana - b.cabana);
    const ids = new Set(grupo.map((x) => x.id)); const codigoDe = Object.fromEntries(grupo.map((x) => [x.id, x.codigo]));
    const cobros = movs.filter((x) => ids.has(x.reserva) && x.tipo === 'Ingreso').sort((a, b) => a.fecha.localeCompare(b.fecha)).map((x) => ({ ...x, codigo: codigoDe[x.reserva] }));
    if (!cobros.length) return mal(400, 'Primero registrá la seña: el PDF muestra lo cobrado.');
    const cabanaDe = (x) => cabs.find((c) => c.numero === x.cabana) || { nombre: 'Cabaña', numero: x.cabana };
    const binario = pdf.confirmacion({ estadias: grupo.map((x) => ({ reserva: x, cabana: cabanaDe(x) })),
      huesped: { nombre: h ? h.nombre : (r.huespedNombre || ''), telefono: h ? h.telefono : '', email: h ? h.email : '' }, cobros, emitida: hoy });
    const nom = String(h ? h.nombre : '').normalize('NFD').replace(/[^A-Za-z ]/g, '').trim().replace(/\s+/g, '-');
    const cod = grupo.length > 1 ? grupo.map((x) => x.codigo).join('_') : r.codigo;
    return { codigo: 200, binario, tipo: 'application/pdf', nombre: `Confirmacion-${cod}${nom ? '-' + nom : ''}.pdf` };
  }
  // Mails: vista previa (sirve aunque no estén configurados) y envío manual (reenviar)
  const mMl = ruta.match(/^\/api\/admin\/reservas\/([a-f0-9-]+)\/mail\/(confirmada|recordatorio)$/);
  if (mMl && (m === 'GET' || m === 'POST')) {
    const r = await db.reserva(mMl[1]); if (!r) return mal(404, 'No existe la reserva');
    if (m === 'GET') { const x = await armarMail(mMl[2], r); return ok({ asunto: x.asunto, para: x.para, html: x.html }); }
    if (!['confirmada', 'checkin', 'estadia'].includes(r.estado)) return mal(400, 'Los mails se mandan a reservas confirmadas.');
    const x = await mandarMail(mMl[2], r, u.nombre);
    if (!x.ok) return mal(502, x.error);
    return ok({ ok: true, reserva: x.reserva });
  }
  const mCo2 = ruta.match(/^\/api\/admin\/reservas\/([a-f0-9-]+)\/cobro$/);
  if (mCo2 && m === 'POST') {
    const r = await db.reserva(mCo2[1]); if (!r) return mal(404, 'No existe la reserva');
    if (vencida(r)) r.estado = 'vencida';
    const monto = Math.round(Number(b.monto) || 0);
    if (!(monto > 0)) return mal(400, 'Poné el monto que se cobró.');
    if (!['Seña', 'Saldo de estadía', 'Otro ingreso'].includes(b.rubro)) return mal(400, 'Elegí si es seña o saldo.');
    // Confirmar la reserva va siempre con la seña: el saldo nunca se carga solo al confirmar (caso CE-0015, 08/12)
    if (b.confirmar && b.rubro !== 'Seña') return mal(400, 'Al confirmar se registra la seña. El saldo se carga aparte, cuando lo paguen.');
    if (b.confirmar && !activa(r) && (await choca(r.cabana, r.llegada, r.salida, r.id))) return mal(409, 'Esos días ya los tomó otra reserva.');
    const x = await registrarCobro(r, { monto, medio: b.medio, rubro: b.rubro, fecha: U.esFecha(b.fecha) ? b.fecha : U.hoy(), confirmar: !!b.confirmar }, u.nombre);
    return ok({ ok: true, reserva: x.reserva, movimiento: x.movimiento });
  }
  if (ruta === '/api/admin/movimientos' && m === 'GET') return ok({ movimientos: await db.movimientos() });
  if (ruta === '/api/admin/movimientos' && m === 'POST') {
    const v = validarMovimiento(b); if (v.error) return mal(400, v.error);
    let mov = await db.crearMovimiento({ ...v.datos, cargadoPor: u.nombre });
    if (b.foto) { const url = await guardarComprobante(mov, b.foto); if (url === null) return mal(400, 'La foto del comprobante no es una imagen válida.'); if (url) mov = await db.actualizarMovimiento(mov.id, { comprobante: url }); }
    await copiarMovimiento(mov);
    return ok({ ok: true, movimiento: mov });
  }
  const mMv = ruta.match(/^\/api\/admin\/movimientos\/([a-f0-9-]+)$/);
  if (mMv && (m === 'PUT' || m === 'DELETE')) {
    const mov = await db.movimiento(mMv[1]); if (!mov) return mal(404, 'No existe ese movimiento');
    if (m === 'DELETE') { await db.borrarMovimiento(mov.id); await copiarMovimiento(mov, true); return ok({ ok: true }); }
    const v = validarMovimiento({ ...mov, ...b }); if (v.error) return mal(400, v.error);
    let mov2 = await db.actualizarMovimiento(mov.id, v.datos);
    if (b.foto) { const url = await guardarComprobante(mov2, b.foto); if (url === null) return mal(400, 'La foto del comprobante no es una imagen válida.'); if (url) mov2 = await db.actualizarMovimiento(mov.id, { comprobante: url }); }
    await copiarMovimiento(mov2);
    return ok({ ok: true, movimiento: mov2 });
  }
  const mH = ruta.match(/^\/api\/admin\/huespedes\/([a-f0-9-]+)$/);
  if (mH && m === 'PUT') {
    const h = await db.huesped(mH[1]); if (!h) return mal(404, 'No existe el huésped');
    const c = {};
    if ('email' in b && String(b.email).trim() && !EMAIL_OK.test(String(b.email).trim())) return mal(400, 'Revisá el email.');
    ['nombre', 'email', 'notas'].forEach((k) => { if (k in b) c[k] = String(b[k]).trim().slice(0, 1000); });
    if ('telefono' in b) c.telefono = U.normTel(b.telefono);
    return ok({ ok: true, huesped: await db.actualizarHuesped(h.id, c) });
  }
  const mA = ruta.match(/^\/api\/admin\/archivo\/([A-Za-z0-9.\-]+)$/);
  if (mA && m === 'GET' && db.tipo === 'local') {
    const f = path.join(ARCHIVOS, path.basename(mA[1]));
    if (!fs.existsSync(f)) return mal(404, 'No existe');
    return { codigo: 200, archivo: f };
  }
  return mal(404, 'No existe');
}

module.exports = { manejar, db };
