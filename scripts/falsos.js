// Servidores FALSOS para probar sin tocar nada real: imitan la API de Notion (2025-09-03) y el puente de Drive.
// Solo para pruebas (scripts/prueba-completa.js). Guardan todo en memoria.
'use strict';
const http = require('http');
const crypto = require('crypto');

function leer(req) {
  return new Promise((ok) => { const p = []; req.on('data', (c) => p.push(c)); req.on('end', () => { const t = Buffer.concat(p).toString('utf8'); try { ok(t ? JSON.parse(t) : {}); } catch { ok({}); } }); });
}
const enviar = (res, cod, obj) => { res.writeHead(cod, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };

// ---------- Notion falso ----------
function notionFalso(token) {
  const PAGINA = 'pagina-sistema';
  const bases = { Cabañas: 'db-cab', Huéspedes: 'db-hue', Reservas: 'db-res', Usuarios: 'db-usu', Movimientos: 'db-mov' };
  const paginas = new Map(); // id -> { id, ds, properties, in_trash, created_time }
  const llamadas = [];
  const faltan = new Set(); // columnas que "no existen" en Notion (para probar columnas nuevas todavía no creadas)
  const noExiste = (props) => Object.keys(props || {}).find((k) => faltan.has(k));
  const nuevoId = () => crypto.randomUUID();
  const conPlano = (props) => {
    const out = {};
    for (const [k, v] of Object.entries(props)) {
      const c = JSON.parse(JSON.stringify(v));
      for (const campo of ['title', 'rich_text']) if (c[campo]) c[campo] = c[campo].map((t) => ({ ...t, plain_text: t.text.content }));
      out[k] = c;
    }
    return out;
  };
  const valor = (p, nombre) => {
    const v = p.properties[nombre]; if (!v) return undefined;
    if (v.title) return v.title.map((t) => t.plain_text).join('');
    if (v.rich_text) return v.rich_text.map((t) => t.plain_text).join('');
    if ('number' in v) return v.number;
    if ('date' in v) return v.date ? v.date.start : null;
    if ('select' in v) return v.select ? v.select.name : null;
    return undefined;
  };
  const cumple = (p, f) => {
    if (!f) return true;
    if (f.and) return f.and.every((x) => cumple(p, x));
    const v = valor(p, f.property);
    if (f.number) return v === f.number.equals;
    if (f.rich_text) return v === f.rich_text.equals;
    if (f.date) return v != null && v > f.date.after;
    throw new Error('filtro no soportado ' + JSON.stringify(f));
  };
  const crear = (ds, properties) => {
    const p = { object: 'page', id: nuevoId(), ds, properties: conPlano(properties), in_trash: false, created_time: new Date().toISOString() };
    paginas.set(p.id, p); return p;
  };
  // Cabañas cargadas como lo haría el dueño a mano en Notion
  [[1, 'Cabaña del Sauce', 6, 0, '1 cama matrimonial y 4 camas individuales (cuchetas)', 120000], [2, 'Cabaña del Ceibo', 4, 1, '1 cama matrimonial, 2 camas individuales (marinera) y sillón cama', 100000], [3, 'Cabaña del Aromo', 6, 0, '1 cama matrimonial y 4 camas individuales (cuchetas)', 120000]]
    .forEach(([n, nom, cap, ex, camas, precio]) => crear('ds-db-cab', { Nombre: { title: [{ text: { content: nom } }] }, Número: { number: n }, Capacidad: { number: cap }, Extra: { number: ex }, Camas: { rich_text: [{ text: { content: camas } }] }, 'Precio por noche': { number: precio },
      ...(n === 1 ? { 'Wifi red': { rich_text: [{ text: { content: 'Ejemplo-Sauce' } }] }, 'Wifi clave': { rich_text: [{ text: { content: 'clave-de-prueba' } }] } } : {}) }));

  const srv = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'); const ruta = u.pathname.replace(/^\/v1\//, '/'); const b = await leer(req);
    llamadas.push(req.method + ' ' + ruta);
    if (req.headers.authorization !== 'Bearer ' + token) return enviar(res, 401, { message: 'API token is invalid.' });
    if (req.headers['notion-version'] !== '2025-09-03') return enviar(res, 400, { message: 'versión incorrecta' });
    let m;
    if (req.method === 'GET' && ruta === `/blocks/${PAGINA}/children`) {
      return enviar(res, 200, { results: [{ type: 'paragraph', id: 'b0' }, ...Object.entries(bases).map(([t, id]) => ({ type: 'child_database', id, child_database: { title: t } }))], has_more: false });
    }
    if (req.method === 'GET' && (m = ruta.match(/^\/databases\/(.+)$/))) return enviar(res, 200, { id: m[1], data_sources: [{ id: 'ds-' + m[1] }] });
    if (req.method === 'POST' && (m = ruta.match(/^\/data_sources\/(.+)\/query$/))) {
      let lista = [...paginas.values()].filter((p) => p.ds === m[1] && !p.in_trash && cumple(p, b.filter));
      for (const s of (b.sorts || []).slice().reverse()) {
        lista.sort((x, y) => { const a = valor(x, s.property), c = valor(y, s.property); const r = a < c ? -1 : a > c ? 1 : 0; return s.direction === 'descending' ? -r : r; });
      }
      const ini = Number(b.start_cursor || 0); const tam = b.page_size || 100;
      const pag = lista.slice(ini, ini + tam);
      return enviar(res, 200, { results: pag, has_more: ini + tam < lista.length, next_cursor: ini + tam < lista.length ? String(ini + tam) : null });
    }
    if (req.method === 'POST' && ruta === '/pages') {
      if (noExiste(b.properties)) return enviar(res, 400, { message: `${noExiste(b.properties)} is not a property that exists.` });
      for (const [k, v] of Object.entries(b.properties)) for (const c of ['title', 'rich_text']) if (v[c] && v[c].some((t) => t.text.content.length > 2000)) return enviar(res, 400, { message: `${k} supera 2000 caracteres` });
      return enviar(res, 200, crear(b.parent.data_source_id, b.properties));
    }
    if ((m = ruta.match(/^\/pages\/(.+)$/))) {
      const p = paginas.get(m[1]); if (!p || (p.in_trash && req.method === 'GET')) return enviar(res, 404, { message: 'Could not find page' });
      if (req.method === 'PATCH' && noExiste(b.properties)) return enviar(res, 400, { message: `${noExiste(b.properties)} is not a property that exists.` });
      if (req.method === 'PATCH') { if (b.in_trash) p.in_trash = true; if (b.properties) Object.assign(p.properties, conPlano(b.properties)); }
      return enviar(res, 200, p);
    }
    enviar(res, 404, { message: 'ruta no simulada: ' + req.method + ' ' + ruta });
  });
  return { srv, PAGINA, paginas, llamadas, faltan };
}

// ---------- Puente de Drive falso ----------
function puenteFalso(clave) {
  const estado = { fallar: false, recibidos: [], fotos: [] };
  const srv = http.createServer(async (req, res) => {
    if (req.url === '/exec' && req.method === 'POST') { res.writeHead(302, { Location: '/echo' }); estado.ultimo = await leer(req); return res.end(); }
    if (req.url !== '/echo') return enviar(res, 404, {});
    const b = estado.ultimo || {};
    if (b.clave !== clave) return enviar(res, 200, { ok: false, error: 'Clave incorrecta' });
    if (estado.fallar) return enviar(res, 200, { ok: false, error: 'Drive caído (simulado)' });
    estado.recibidos.push(b);
    if (b.accion === 'movimiento') { estado.movimientos = estado.movimientos || {}; if (b.borrado) delete estado.movimientos[b.movimiento.id]; else estado.movimientos[b.movimiento.id] = b.movimiento; return enviar(res, 200, { ok: true }); }
    if (b.accion === 'comprobante') return enviar(res, 200, { ok: true, url: 'https://drive.google.com/file/d/ticket-' + b.movimiento.id });
    const carpeta = 'https://drive.google.com/drive/folders/falsa-' + b.reserva.codigo;
    if (b.accion === 'dni') { estado.fotos.push(...b.fotos); return enviar(res, 200, { ok: true, carpeta, archivos: b.fotos.map((f, i) => ({ nombre: f.nombre, url: 'https://drive.google.com/file/d/falso-' + i })) }); }
    enviar(res, 200, { ok: true, carpeta });
  });
  return { srv, estado };
}

// ---------- Puente de mail falso (Gmail del complejo) ----------
function mailFalso(clave) {
  const estado = { fallar: false, enviados: [] };
  const srv = http.createServer(async (req, res) => {
    const b = await leer(req);
    if (b.clave !== clave) return enviar(res, 200, { ok: false, error: 'Clave incorrecta' });
    if (estado.fallar) return enviar(res, 200, { ok: false, error: 'Gmail caído (simulado)' });
    if (b.accion !== 'mail') return enviar(res, 200, { ok: false, error: 'Acción desconocida' });
    estado.enviados.push(b); enviar(res, 200, { ok: true });
  });
  return { srv, estado };
}

module.exports = { notionFalso, puenteFalso, mailFalso };
