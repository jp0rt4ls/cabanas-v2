// Almacenamiento en NOTION (producción). API 2025-09-03, por data source, igual que el panel de JMG.
// Variables: NOTION_TOKEN y NOTION_PAGINA (id de la página "Cabañas Ejemplo · Sistema").
// Las bases se encuentran por nombre dentro de esa página: Cabañas, Huéspedes, Reservas, Usuarios.
// No renombrar bases ni columnas en Notion: ver docs/modelo-datos.md.
'use strict';
const { ahoraISO } = require('./util');

const VERSION = '2025-09-03';
const API = process.env.NOTION_API || 'https://api.notion.com/v1/';
const BASES = { cabanas: 'Cabañas', huespedes: 'Huéspedes', reservas: 'Reservas', usuarios: 'Usuarios', movimientos: 'Movimientos' };

// [columna en Notion, tipo]
const CAMPOS = {
  cabanas: { nombre: ['Nombre', 'title'], numero: ['Número', 'number'], capacidad: ['Capacidad', 'number'], extra: ['Extra', 'number'], camas: ['Camas', 'text'], precio: ['Precio por noche', 'number'],
    wifiRed: ['Wifi red', 'text'], wifiClave: ['Wifi clave', 'text'] },
  huespedes: { nombre: ['Nombre', 'title'], telefono: ['Teléfono', 'text'], email: ['Email', 'text'], notas: ['Notas', 'text'], creado: ['Creado', 'text'] },
  usuarios: { usuario: ['Usuario', 'title'], nombre: ['Nombre', 'text'], sal: ['Sal', 'text'], hash: ['Hash', 'text'] },
  movimientos: {
    concepto: ['Concepto', 'title'], fecha: ['Fecha', 'date'], tipo: ['Tipo', 'select'], rubro: ['Rubro', 'select'], cabana: ['Cabaña', 'select'],
    monto: ['Monto', 'number'], medio: ['Medio', 'select'], reserva: ['Reserva', 'rel'], comprobante: ['Comprobante', 'url'],
    cargadoPor: ['Cargado por', 'text'], notas: ['Notas', 'text'], creado: ['Creado', 'text']
  },
  reservas: {
    codigo: ['Código', 'title'], cabana: ['Cabaña', 'number'], huesped: ['Huésped', 'rel'], huespedNombre: ['Nombre del huésped', 'text'], telefono: ['Teléfono', 'text'],
    llegada: ['Llegada', 'date'], salida: ['Salida', 'date'], personas: ['Personas', 'number'], estado: ['Estado', 'select'], origen: ['Origen', 'select'],
    vence: ['Vence', 'text'], token: ['Token', 'text'], mensaje: ['Mensaje', 'text'], sena: ['Seña', 'text'], total: ['Total', 'text'], importe: ['Importe', 'number'], notas: ['Notas', 'text'],
    checkin: ['Check-in', 'json'], checkout: ['Check-out', 'json'], historial: ['Historial', 'json'], creada: ['Creada', 'text'],
    driveCarpeta: ['Carpeta en Drive', 'url'], driveEstado: ['Copia en Drive', 'select'], mails: ['Mails', 'json'],
    descuento: ['Descuento', 'json']
  }
};

async function llamar(ruta, metodo = 'GET', cuerpo, intento = 0) {
  const tok = process.env.NOTION_TOKEN;
  if (!tok) throw new Error('Falta NOTION_TOKEN en las variables de entorno');
  const r = await fetch(API + ruta, {
    method: metodo,
    headers: { Authorization: 'Bearer ' + tok, 'Notion-Version': VERSION, 'Content-Type': 'application/json' },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined
  });
  if ((r.status === 429 || r.status >= 500) && intento < 3) { // límite de Notion: reintento con espera
    await new Promise((ok) => setTimeout(ok, 400 * (intento + 1) * (r.status === 429 ? 3 : 1)));
    return llamar(ruta, metodo, cuerpo, intento + 1);
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Notion: ' + (j.message || r.status));
  return j;
}

let ids = null;
async function idDe(col) {
  if (!ids) {
    const pagina = process.env.NOTION_PAGINA;
    if (!pagina) throw new Error('Falta NOTION_PAGINA en las variables de entorno');
    const encontrados = {}; let cursor;
    do {
      const j = await llamar(`blocks/${pagina}/children?page_size=100${cursor ? '&start_cursor=' + cursor : ''}`);
      for (const b of j.results) if (b.type === 'child_database') encontrados[b.child_database.title.trim()] = b.id;
      cursor = j.has_more ? j.next_cursor : null;
    } while (cursor);
    const out = {};
    for (const [k, titulo] of Object.entries(BASES)) {
      if (!encontrados[titulo]) throw new Error(`No encuentro la base "${titulo}" en la página de Notion`);
      const db = await llamar('databases/' + encontrados[titulo]);
      out[k] = db.data_sources[0].id;
    }
    ids = out;
  }
  return ids[col];
}

const texto = (arr) => (arr || []).map((t) => t.plain_text).join('');
function trozos(s) {
  s = String(s ?? ''); const out = [];
  for (let i = 0; i < s.length && out.length < 100; i += 1900) out.push({ type: 'text', text: { content: s.slice(i, i + 1900) } });
  return out;
}
function leer(col, p) {
  const o = { id: p.id };
  for (const [k, [nombre, tipo]] of Object.entries(CAMPOS[col])) {
    const v = p.properties[nombre]; if (!v) continue;
    switch (tipo) {
      case 'title': o[k] = texto(v.title); break;
      case 'text': o[k] = texto(v.rich_text); break;
      case 'json': { const s = texto(v.rich_text); try { o[k] = s ? JSON.parse(s) : null; } catch { o[k] = null; } break; }
      case 'select': o[k] = v.select ? v.select.name : ''; break;
      case 'number': o[k] = v.number ?? 0; break;
      case 'date': o[k] = v.date ? v.date.start.slice(0, 10) : ''; break;
      case 'url': o[k] = v.url || ''; break;
      case 'rel': o[k] = v.relation && v.relation[0] ? v.relation[0].id : ''; break;
    }
  }
  if (col === 'reservas') { o.historial = o.historial || []; if (!o.creada) o.creada = p.created_time; }
  return o;
}
function props(col, d) {
  const out = {};
  for (const [k, [nombre, tipo]] of Object.entries(CAMPOS[col])) {
    if (!(k in d)) continue;
    const v = d[k]; const vacio = v === '' || v === null || v === undefined;
    switch (tipo) {
      case 'title': out[nombre] = { title: trozos(v) }; break;
      case 'text': out[nombre] = { rich_text: trozos(vacio ? '' : v) }; break;
      case 'json': out[nombre] = { rich_text: trozos(vacio ? '' : JSON.stringify(v)) }; break;
      case 'select': out[nombre] = { select: vacio ? null : { name: String(v) } }; break;
      case 'number': out[nombre] = { number: vacio ? null : Number(v) }; break;
      case 'date': out[nombre] = { date: vacio ? null : { start: v } }; break;
      case 'url': out[nombre] = { url: vacio ? null : v }; break;
      case 'rel': out[nombre] = { relation: vacio ? [] : [{ id: v }] }; break;
    }
  }
  return out;
}
async function consultar(col, filtro, orden) {
  const res = []; let cursor;
  do {
    const cuerpo = { page_size: 100 };
    if (filtro) cuerpo.filter = filtro;
    if (orden) cuerpo.sorts = orden;
    if (cursor) cuerpo.start_cursor = cursor;
    const j = await llamar(`data_sources/${await idDe(col)}/query`, 'POST', cuerpo);
    j.results.forEach((p) => res.push(leer(col, p)));
    cursor = j.has_more ? j.next_cursor : null;
  } while (cursor);
  return res;
}
// Columnas nuevas y opcionales: si todavía no se crearon en Notion, se guarda igual sin ellas (no frena una reserva).
const OPCIONALES = { reservas: ['descuento'] };
async function sinOpcionales(col, d, fn) {
  try { return await fn(d); } catch (e) {
    const faltan = (OPCIONALES[col] || []).filter((k) => k in d && new RegExp(CAMPOS[col][k][0]).test(e.message));
    if (!faltan.length) throw e;
    const d2 = { ...d }; faltan.forEach((k) => delete d2[k]);
    console.warn(`Notion: falta la columna ${faltan.map((k) => CAMPOS[col][k][0]).join(', ')} en ${BASES[col]}; se guardó sin ella.`);
    return fn(d2);
  }
}
const crear = (col, d) => sinOpcionales(col, d, async (x) => leer(col, await llamar('pages', 'POST', { parent: { type: 'data_source_id', data_source_id: await idDe(col) }, properties: props(col, x) })));
const actualizar = (col, id, d) => sinOpcionales(col, d, async (x) => leer(col, await llamar('pages/' + id, 'PATCH', { properties: props(col, x) })));
const obtener = async (col, id) => { try { return leer(col, await llamar('pages/' + id)); } catch { return null; } };

// Los datos del huésped se copian en la reserva para que en Notion se lea sin abrir la relación.
async function conHuesped(d) {
  if (d.huesped && !('huespedNombre' in d)) {
    const h = await obtener('huespedes', d.huesped);
    if (h) { d.huespedNombre = h.nombre; d.telefono = h.telefono; }
  }
  return d;
}

module.exports = {
  tipo: 'notion',
  async cabanas() { return (await consultar('cabanas', null, [{ property: 'Número', direction: 'ascending' }])); },
  async usuarios() { return consultar('usuarios'); },
  async crearUsuario(d) { return crear('usuarios', d); },
  async actualizarUsuario(id, d) { return actualizar('usuarios', id, d); },
  async huespedes() { return consultar('huespedes'); },
  async huespedPorTel(tel) { return (await consultar('huespedes', { property: 'Teléfono', rich_text: { equals: tel } }))[0] || null; },
  async huesped(id) { return obtener('huespedes', id); },
  async crearHuesped(d) { return crear('huespedes', { notas: '', email: '', ...d, creado: ahoraISO() }); },
  async actualizarHuesped(id, d) { return actualizar('huespedes', id, d); },
  async reservas() { return consultar('reservas', null, [{ property: 'Llegada', direction: 'ascending' }]); },
  async reservasDeCabana(numero, desde) {
    return consultar('reservas', { and: [{ property: 'Cabaña', number: { equals: numero } }, { property: 'Salida', date: { after: desde } }] });
  },
  async reserva(id) { return obtener('reservas', id); },
  async reservaPorToken(t) { return (await consultar('reservas', { property: 'Token', rich_text: { equals: t } }))[0] || null; },
  async ultimoNumero() {
    const j = await llamar(`data_sources/${await idDe('reservas')}/query`, 'POST', { page_size: 1, sorts: [{ property: 'Código', direction: 'descending' }] });
    return j.results.length ? Number(texto(j.results[0].properties['Código'].title).replace(/\D/g, '')) || 0 : 0;
  },
  async crearReserva(d) { return crear('reservas', await conHuesped({ creada: ahoraISO(), ...d })); },
  async actualizarReserva(id, d) { return actualizar('reservas', id, await conHuesped({ ...d })); },
  async borrarReserva(id) { await llamar('pages/' + id, 'PATCH', { in_trash: true }); },
  async movimientos() { return consultar('movimientos', null, [{ property: 'Fecha', direction: 'descending' }]); },
  async movimiento(id) { return obtener('movimientos', id); },
  async crearMovimiento(d) { return crear('movimientos', { creado: ahoraISO(), ...d }); },
  async actualizarMovimiento(id, d) { return actualizar('movimientos', id, d); },
  async borrarMovimiento(id) { await llamar('pages/' + id, 'PATCH', { in_trash: true }); },
  _reiniciar() { ids = null; }
};
