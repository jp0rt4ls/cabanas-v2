'use strict';
const $ = (s, r = document) => r.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const fCorta = (s) => { const [y,m,d] = s.split('-'); return `${Number(d)}/${Number(m)}`; };
const fLarga = (s) => { const [y,m,d] = s.split('-'); return `${Number(d)} de ${MESES[m-1]}`; };
const noches = (r) => Math.round((new Date(r.salida + 'T12:00') - new Date(r.llegada + 'T12:00')) / 864e5);
const ESTADOS = { pendiente: 'Pendiente', confirmada: 'Confirmada', checkin: 'Check-in hecho', estadia: 'En estadía', finalizada: 'Finalizada', cancelada: 'Cancelada', vencida: 'Vencida' };
const COLOR = { pendiente: '#3FA0A3', confirmada: '#1F3B57', checkin: '#3B6EA8', estadia: '#3B6EA8', finalizada: '#8E887B' };
const chip = (e) => `<span class="chip e-${e}">${ESTADOS[e] || e}</span>`;
const S = { yo: null, vista: 'hoy', d: null, mes: null, filtro: 'activas', buscar: '' };

async function api(url, metodo = 'GET', cuerpo) {
  const r = await fetch(url, { method: metodo, headers: cuerpo ? { 'Content-Type': 'application/json' } : {}, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && !['/api/login', '/api/configurar'].includes(url)) { S.yo = null; pantallaLogin(); throw new Error('sesion'); }
  if (!r.ok) throw new Error(j.error || 'No se pudo guardar');
  return j;
}
const cab = (id) => S.d.cabanas.find((c) => c.id === id) || {};
const cabNom = (id) => { const c = cab(id); return c.nombre ? `${c.nombre.replace('Cabaña ', '')} N°${c.numero}` : ''; };
const hue = (id) => S.d.huespedes.find((h) => h.id === id) || { nombre: '(sin nombre)', telefono: '' };
const telLindo = (t) => t && t.startsWith('549') ? t.slice(3).replace(/^(\d{4})(\d+)/, '$1 $2') : (t || '');
const linkCheckin = (r) => `${location.origin}/checkin?t=${r.token}`;

async function inicio() {
  const j = await api('/api/yo'); S.yo = j.usuario;
  if (j.configurar) return pantallaAlta(j.pideCodigo);
  if (!S.yo) return pantallaLogin();
  await cargar(); pintar();
  setInterval(async () => { if (!$('#modal').innerHTML) { try { await cargar(); pintar(); } catch {} } }, 60000);
}
async function cargar() {
  S.d = await api('/api/admin/todo');
  // Los días cerrados viajan con las reservas pero se muestran aparte (no son clientes ni plata)
  S.d.cierres = S.d.reservas.filter((r) => r.origen === 'cierre' && r.estado === 'cerrado');
  S.d.reservas = S.d.reservas.filter((r) => r.origen !== 'cierre');
}

function pantallaLogin(err) {
  $('#app').innerHTML = `<div class="login"><form id="fl"><img src="img/sello.png" alt=""><h1>Panel de reservas</h1>
    <div class="campo"><label for="u">Usuario</label><input id="u" autocomplete="username" placeholder="dueno o encargada"></div>
    <div class="campo"><label for="c">Contraseña</label><input id="c" type="password" autocomplete="current-password"></div>
    <div id="le">${err ? `<div class="error">${esc(err)}</div>` : ''}</div>
    <button class="btn btn-primario" type="submit">Entrar</button></form></div>`;
  $('#fl').onsubmit = async (e) => {
    e.preventDefault();
    try { await api('/api/login', 'POST', { usuario: $('#u').value, clave: $('#c').value }); inicio(); }
    catch (x) { $('#le').innerHTML = `<div class="error">${esc(x.message)}</div>`; }
  };
  setTimeout(() => $('#u') && $('#u').focus(), 50);
}

// Primer uso: todavía no hay usuarios. el dueño elige las dos contraseñas y nadie más las conoce.
function pantallaAlta(pideCodigo) {
  $('#app').innerHTML = `<div class="login"><form id="fa"><img src="img/sello.png" alt=""><h1>Primer ingreso</h1>
    <p class="nota">Elegí las contraseñas de los dos usuarios del panel (mínimo 8 caracteres). Después cada uno la puede cambiar.</p>
    ${pideCodigo ? '<div class="campo"><label for="ac">Código de alta (el que cargaste en Vercel)</label><input id="ac" autocomplete="off"></div>' : ''}
    <div class="campo"><label for="aj">Contraseña del dueño</label><input id="aj" type="password" autocomplete="new-password"></div>
    <div class="campo"><label for="ag">Contraseña de la encargada</label><input id="ag" type="password" autocomplete="new-password"></div>
    <div id="le"></div>
    <button class="btn btn-primario" type="submit">Crear usuarios y entrar</button></form></div>`;
  $('#fa').onsubmit = async (e) => {
    e.preventDefault();
    try { await api('/api/configurar', 'POST', { codigo: $('#ac') ? $('#ac').value : '', claveJuan: $('#aj').value, claveAgos: $('#ag').value }); inicio(); }
    catch (x) { $('#le').innerHTML = `<div class="error">${esc(x.message)}</div>`; }
  };
}

function pintar() {
  const pend = S.d.reservas.filter((r) => r.estado === 'pendiente').length;
  const tab = (id, t, extra = '') => `<button data-v="${id}" ${S.vista === id ? 'aria-current="page"' : ''}>${t}${extra}</button>`;
  $('#app').innerHTML = `<div class="barra"><div class="in">
      <img src="img/sello.png" alt=""><div class="marca">Ejemplo<small>PANEL DE RESERVAS</small></div>
      <nav class="tabs">${tab('hoy', 'Hoy')}${tab('calendario', 'Calendario')}${tab('reservas', 'Reservas', pend ? `<span class="globo">${pend}</span>` : '')}${tab('huespedes', 'Huéspedes')}${tab('numeros', 'Números')}</nav>
      <button class="salir" id="clave" title="Cambiar contraseña">Contraseña</button><button class="salir" id="salir">Salir (${esc(S.yo.nombre)})</button></div></div>
    <main id="vista"></main>`;
  document.querySelectorAll('[data-v]').forEach((b) => b.onclick = () => { S.vista = b.dataset.v; pintar(); });
  $('#clave').onclick = formClave;
  $('#salir').onclick = async () => { await api('/api/logout', 'POST'); S.yo = null; pantallaLogin(); };
  ({ hoy: vHoy, calendario: vCal, reservas: vRes, huespedes: vHue, numeros: vNum })[S.vista]();
}

function cabecera(t, botones = '') {
  const sinCopia = S.d.drive ? S.d.reservas.filter((r) => r.driveEstado === 'pendiente').length : 0;
  return (sinCopia ? `<div class="aviso"><span>${sinCopia === 1 ? 'Hay 1 reserva' : `Hay ${sinCopia} reservas`} sin copia en Drive. Abrila y tocá "Copiar a Drive".</span></div>` : '') +
    `<div class="cab-titulo"><h1>${t}</h1><div class="acciones">${botones}<button class="btn btn-acento" id="nueva">+ Nueva reserva</button></div></div>`;
}
function enlazarCabecera() {
  $('#nueva').onclick = () => formNueva();
}
function filaRes(r, sub) {
  const h = hue(r.huesped);
  return `<div class="fila" data-r="${r.id}"><div><b>${esc(h.nombre)}</b><span class="sub">${cabNom(r.cabana)} · ${sub || `${fCorta(r.llegada)} → ${fCorta(r.salida)}`}</span></div>${chip(r.estado)}</div>`;
}
function enlazarFilas() { document.querySelectorAll('[data-r]').forEach((f) => f.onclick = (e) => { if (e.target.closest('a')) return; abrirReserva(f.dataset.r); }); }

function vHoy() {
  const hoy = iso(new Date()); const man = iso(new Date(Date.now() + 864e5));
  const R = S.d.reservas;
  const pend = R.filter((r) => r.estado === 'pendiente').sort((a, b) => a.vence.localeCompare(b.vence));
  const llegan = R.filter((r) => ['confirmada', 'checkin'].includes(r.estado) && (r.llegada === hoy || r.llegada === man)).sort((a, b) => a.llegada.localeCompare(b.llegada));
  const adentro = R.filter((r) => r.estado === 'estadia');
  const sevan = R.filter((r) => r.estado === 'estadia' && (r.salida === hoy || r.salida === man));
  const sinCk = R.filter((r) => r.estado === 'confirmada' && r.llegada >= hoy && !r.checkin).sort((a, b) => a.llegada.localeCompare(b.llegada));
  const resta = (v) => { const ms = new Date(v) - Date.now(); const h = Math.max(0, Math.floor(ms / 36e5)); const m = Math.max(0, Math.floor(ms % 36e5 / 6e4)); return `vence en ${h} h ${m} min`; };
  const caja = (t, lista, sub, vacio) => `<section class="tarjeta"><h2>${t}<span>${lista.length}</span></h2>${lista.length ? lista.map((r) => filaRes(r, sub && sub(r))).join('') : `<p class="vacio">${vacio}</p>`}</section>`;
  const d = new Date();
  $('#vista').innerHTML = cabecera(`${['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'][d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}`) +
    `<div class="grid g2">
      ${caja('Solicitudes por confirmar', pend, (r) => `${fCorta(r.llegada)} → ${fCorta(r.salida)} · ${resta(r.vence)}`, 'No hay solicitudes esperando seña.')}
      ${caja('Llegan hoy y mañana', llegan, (r) => `llega ${r.llegada === hoy ? 'hoy' : 'mañana'}${r.checkin ? ' a las ' + r.checkin.horaLlegada : ' · sin check-in'}`, 'Nadie llega hoy ni mañana.')}
      ${caja('En las cabañas ahora', adentro, (r) => `se va el ${fCorta(r.salida)}${r.checkout ? ' a las ' + r.checkout.hora : ''}`, 'No hay huéspedes ahora.')}
      ${caja('Se van hoy y mañana', sevan, (r) => `se va ${r.salida === hoy ? 'hoy' : 'mañana'}${r.checkout ? ' a las ' + r.checkout.hora : ' · no avisó hora'}`, 'Nadie se va hoy ni mañana.')}
      ${caja('Confirmadas sin check-in', sinCk, (r) => `llega el ${fCorta(r.llegada)} · mandale el link`, 'Todas las confirmadas tienen check-in.')}
    </div>`;
  enlazarCabecera(); enlazarFilas();
}

function vCal() {
  if (!S.mes) { const h = new Date(); S.mes = new Date(h.getFullYear(), h.getMonth(), 1); }
  const y = S.mes.getFullYear(), m = S.mes.getMonth(), dias = new Date(y, m + 1, 0).getDate(), hoy = iso(new Date());
  let head = '<tr><th class="nom"></th>';
  for (let d = 1; d <= dias; d++) { const f = new Date(y, m, d); const wd = f.getDay(); head += `<th class="${iso(f) === hoy ? 'hoy' : ''} ${wd === 0 || wd === 6 ? 'finde' : ''}">${'DLMMJVS'[wd]}<br>${d}</th>`; }
  head += '</tr>';
  const ocupa = {}; S.d.reservas.filter((r) => COLOR[r.estado]).forEach((r) => {
    const d = new Date(r.llegada + 'T12:00'), fin = new Date(r.salida + 'T12:00'); let primero = true;
    while (d < fin) { ocupa[r.cabana + '|' + iso(d)] = { r, primero }; primero = false; d.setDate(d.getDate() + 1); }
  });
  // Noche de limpieza: el día de salida de cada estadía activa no se alquila (regla del 15/10)
  const limpia = {}; S.d.reservas.filter((r) => COLOR[r.estado]).forEach((r) => { limpia[r.cabana + '|' + r.salida] = r; });
  const cerrado = {}; (S.d.cierres || []).forEach((r) => {
    const d = new Date(r.llegada + 'T12:00'), fin = new Date(r.salida + 'T12:00'); let primero = true;
    while (d < fin) { cerrado[r.cabana + '|' + iso(d)] = { r, primero }; primero = false; d.setDate(d.getDate() + 1); }
  });
  let body = '';
  S.d.cabanas.forEach((c) => {
    body += `<tr><th class="nom">${c.nombre.replace('Cabaña ', '')} N°${c.numero}</th>`;
    for (let d = 1; d <= dias; d++) {
      const f = iso(new Date(y, m, d)); const o = ocupa[c.id + '|' + f]; const ci = cerrado[c.id + '|' + f];
      if (ci) body += `<td data-cierre="${ci.r.id}" title="Cerrado: ${esc(ci.r.notas || 'Cerrado')} · tocá para abrir de nuevo"><div class="bloq cerrado"${ci.primero ? ' style="border-radius:8px 0 0 8px;margin-left:3px"' : ''}>${ci.primero || d === 1 ? esc((ci.r.notas || 'Cerrado').split(' · ')[0]) : ''}</div></td>`;
      else if (o) { const usada = o.r.estado === 'finalizada'; const ini = (o.primero || d === 1) ? (usada ? '✓ ' : '') + esc(hue(o.r.huesped).nombre.split(' ')[0]) : '';
        body += `<td data-r="${o.r.id}" title="${esc(hue(o.r.huesped).nombre)} · ${usada ? 'Ya se usó (finalizada)' : ESTADOS[o.r.estado]}"><div class="bloq${usada ? ' usada' : ''}" style="background:${COLOR[o.r.estado]};${o.primero ? 'border-radius:8px 0 0 8px;margin-left:3px' : ''}">${ini}</div></td>`; }
      else if (limpia[c.id + '|' + f]) { const lr = limpia[c.id + '|' + f]; body += `<td data-r="${lr.id}" title="Limpieza: sale ${esc(hue(lr.huesped).nombre)} · no se alquila esta noche"><div class="bloq limpieza">Limpieza</div></td>`; }
      else body += `<td data-libre="${c.id}|${f}" title="Libre · tocá para cargar una reserva"></td>`;
    }
    body += '</tr>';
  });
  $('#vista').innerHTML = cabecera('Calendario', `<button class="btn btn-linea" id="cerrarDias">Cerrar días</button><div class="calhead"><button id="mAnt" aria-label="Mes anterior">‹</button><b>${MESES[m][0].toUpperCase() + MESES[m].slice(1)} ${y}</b><button id="mSig" aria-label="Mes siguiente">›</button>${y !== new Date().getFullYear() || m !== new Date().getMonth() ? '<button id="mHoy" class="hoy-btn">Volver a hoy</button>' : ''}</div>`) +
    `<div class="calwrap"><table class="cal"><thead>${head}</thead><tbody>${body}</tbody></table></div>
     <p class="nota" style="margin-top:12px"><span class="chip e-pendiente">Pendiente</span> <span class="chip e-confirmada">Confirmada</span> <span class="chip e-estadia">Check-in / En estadía</span> <span class="chip e-usada">✓ Finalizada (ya se usó)</span> <span class="chip e-cerrado">Cerrado</span> <span class="chip e-limpieza">Limpieza (día de salida)</span> · Tocá un día libre para cargar una reserva o cerrarlo.</p>`;
  enlazarCabecera(); enlazarFilas();
  document.querySelectorAll('[data-libre]').forEach((td) => td.onclick = () => { const [c, f] = td.dataset.libre.split('|'); const s = new Date(f + 'T12:00'); s.setDate(s.getDate() + 1); formNueva({ cabana: Number(c), llegada: f, salida: iso(s) }); });
  $('#cerrarDias').onclick = () => formCierre();
  document.querySelectorAll('[data-cierre]').forEach((td) => td.onclick = () => verCierre(td.dataset.cierre));
  $('#mAnt').onclick = () => { S.mes = new Date(y, m - 1, 1); vCal(); };
  $('#mSig').onclick = () => { S.mes = new Date(y, m + 1, 1); vCal(); };
  const mh = $('#mHoy'); if (mh) mh.onclick = () => { const h = new Date(); S.mes = new Date(h.getFullYear(), h.getMonth(), 1); vCal(); };
}

function vRes() {
  const F = { activas: ['pendiente', 'confirmada', 'checkin', 'estadia'], pendiente: ['pendiente'], confirmada: ['confirmada', 'checkin'], estadia: ['estadia'], finalizada: ['finalizada'], baja: ['cancelada', 'vencida'], todas: null };
  const NOM = { activas: 'Activas', pendiente: 'Por confirmar', confirmada: 'Confirmadas', estadia: 'En estadía', finalizada: 'Finalizadas', baja: 'Canceladas y vencidas', todas: 'Todas' };
  const q = S.buscar.toLowerCase();
  const lista = S.d.reservas.filter((r) => (!F[S.filtro] || F[S.filtro].includes(r.estado)) && (!q || `${hue(r.huesped).nombre} ${r.codigo} ${hue(r.huesped).telefono}`.toLowerCase().includes(q)))
    .sort((a, b) => S.filtro === 'finalizada' || S.filtro === 'todas' ? b.llegada.localeCompare(a.llegada) : a.llegada.localeCompare(b.llegada));
  $('#vista').innerHTML = cabecera('Reservas', `<input class="buscar" id="buscar" type="search" placeholder="Buscar por nombre, código o teléfono" value="${esc(S.buscar)}">`) +
    `<div class="filtros">${Object.keys(F).map((k) => `<button data-f="${k}" aria-pressed="${S.filtro === k}">${NOM[k]}</button>`).join('')}</div>` +
    (lista.length ? lista.map((r) => { const h = hue(r.huesped); return `<div class="res" data-r="${r.id}"><span class="cod">${r.codigo}</span>
      <div class="que"><b>${esc(h.nombre)} · ${cabNom(r.cabana)}</b><span>${fLarga(r.llegada)} → ${fLarga(r.salida)} · ${noches(r)} noches · ${r.personas} personas · ${telLindo(h.telefono)}${r.origen === 'web' ? ' · desde la web' : ''}${senaDe(r) ? ` · <b class="pos" style="display:inline">seña ${pesos(senaDe(r))} recibida</b>` : ''}</span></div><div class="res-der">${chip(r.estado)}${pdfFila(r)}</div></div>`; }).join('') : '<p class="vacio">No hay reservas en esta lista.</p>');
  enlazarCabecera(); enlazarFilas();
  document.querySelectorAll('[data-f]').forEach((b) => b.onclick = () => { S.filtro = b.dataset.f; vRes(); });
  const bq = $('#buscar'); bq.oninput = () => { S.buscar = bq.value; const p = bq.selectionStart; vRes(); const n = $('#buscar'); n.focus(); n.setSelectionRange(p, p); };
}

function vHue() {
  const q = S.buscar.toLowerCase();
  const lista = S.d.huespedes.filter((h) => !q || `${h.nombre} ${h.telefono} ${h.email}`.toLowerCase().includes(q)).sort((a, b) => a.nombre.localeCompare(b.nombre));
  $('#vista').innerHTML = cabecera('Huéspedes', `<input class="buscar" id="buscar" type="search" placeholder="Buscar huésped" value="${esc(S.buscar)}">`) +
    `<div class="tarjeta">${lista.length ? lista.map((h) => { const rs = S.d.reservas.filter((r) => r.huesped === h.id); const ult = rs.map((r) => r.llegada).sort().pop();
      return `<div class="fila" data-h="${h.id}"><div><b>${esc(h.nombre)}</b><span class="sub">${telLindo(h.telefono)}${h.email ? ' · ' + esc(h.email) : ''}</span></div><span class="nota">${rs.length} ${rs.length === 1 ? 'reserva' : 'reservas'}${ult ? ' · última ' + fCorta(ult) : ''}</span></div>`; }).join('') : '<p class="vacio">Todavía no hay huéspedes. Se cargan solos cuando llega una reserva.</p>'}</div>`;
  enlazarCabecera();
  document.querySelectorAll('[data-h]').forEach((f) => f.onclick = () => abrirHuesped(f.dataset.h));
  const bq = $('#buscar'); bq.oninput = () => { S.buscar = bq.value; const p = bq.selectionStart; vHue(); const n = $('#buscar'); n.focus(); n.setSelectionRange(p, p); };
}

// ---------- modal ----------
function modal(html, alAbrir) {
  $('#modal').innerHTML = `<div class="velo" id="velo"><div class="hoja" role="dialog" aria-modal="true">${html}</div></div>`;
  $('#velo').onclick = (e) => { if (e.target.id === 'velo') cerrar(); };
  document.querySelectorAll('[data-cerrar]').forEach((b) => b.onclick = cerrar);
  if (alAbrir) alAbrir();
}
function cerrar() { $('#modal').innerHTML = ''; }
// Aviso abajo que se va solo (con botón para abrir la reserva recién guardada)
function avisoListo(texto, rid) {
  const viejo = document.getElementById('aviso-listo'); if (viejo) viejo.remove();
  const d = document.createElement('div'); d.id = 'aviso-listo'; d.className = 'aviso-listo'; d.setAttribute('role', 'status');
  d.innerHTML = `<span>✓ ${esc(texto)}</span>${rid ? '<button type="button">Ver reserva</button>' : ''}`;
  if (rid) d.querySelector('button').onclick = () => { d.remove(); abrirReserva(rid); };
  document.body.appendChild(d); setTimeout(() => d.remove(), 6000);
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#modal').innerHTML) cerrar(); });

function mensajes(r) {
  const h = hue(r.huesped); const n = h.nombre.split(' ')[0]; const c = cabNom(r.cabana);
  return {
    sena: { t: 'Pedir la seña', x: `¡Hola ${n}! Gracias por elegir Cabañas Ejemplo. Recibimos tu solicitud ${r.codigo} para la cabaña ${c}, del ${fLarga(r.llegada)} al ${fLarga(r.salida)}. ${importeDe(r) ? `El total es de ${pesos(importeDe(r))}. ` : ''}Para confirmarla te pedimos la seña de [MONTO] por transferencia al alias [ALIAS]. Cuando la hagas, mandanos el comprobante por acá. Los días quedan apartados por 24 horas.` },
    confirmada: { t: 'Seña recibida', x: `¡Hola ${n}! Recibimos la seña: tu reserva ${r.codigo} en la cabaña ${c} del ${fLarga(r.llegada)} al ${fLarga(r.salida)} está confirmada. Unos días antes te mandamos el link para hacer el check-in online.` },
    checkin: { t: 'Link de check-in', x: `¡Hola ${n}! Se acerca tu llegada a Cabañas Ejemplo (${fLarga(r.llegada)}). Para agilizar el ingreso, completá el check-in acá: ${linkCheckin(r)}\nTe pide hora de llegada, cantidad de personas, fotos de los DNI y la patente del auto.` },
    recordatorio: { t: 'Recordatorio de llegada', x: `¡Hola ${n}! Te esperamos mañana en la cabaña ${c}.${r.checkin ? ` Tenemos anotada tu llegada a las ${r.checkin.horaLlegada}.` : ` Si todavía no hiciste el check-in, lo podés hacer acá: ${linkCheckin(r)}`} Cualquier cosa, escribinos.` },
    checkout: { t: 'Avisar la salida', x: `¡Hola ${n}! Esperamos que estén disfrutando. Tu salida es el ${fLarga(r.salida)}. Cuando sepas la hora, avisanos acá: ${linkCheckin(r)}` },
    resena: { t: 'Pedir una reseña', x: `¡Hola ${n}! Gracias por quedarte en Cabañas Ejemplo. Si te gustó, nos ayudás muchísimo dejando una reseña en Google: https://www.google.com/maps/place/Caba%C3%B1as+Ejemplo/@0,0,17z ¡Te esperamos de nuevo!` },
    libre: { t: 'Mensaje libre', x: `¡Hola ${n}! ` }
  };
}
function abrirReserva(rid) {
  const r = S.d.reservas.find((x) => x.id === rid); if (!r) return;
  const h = hue(r.huesped); const M = mensajes(r);
  const sugerido = { pendiente: 'sena', confirmada: 'checkin', checkin: 'recordatorio', estadia: 'checkout', finalizada: 'resena' }[r.estado] || 'libre';
  const BOT = {
    pendiente: [['cobro', 'Seña recibida: confirmar', 'btn-primario'], ['cancelada', 'Cancelar', 'btn-linea']],
    confirmada: [['estadia', 'Llegó', 'btn-primario'], ['cancelada', 'Cancelar', 'btn-linea']],
    checkin: [['estadia', 'Llegó', 'btn-primario'], ['cancelada', 'Cancelar', 'btn-linea']],
    estadia: [['finalizada', 'Se fue: finalizar', 'btn-primario']],
    finalizada: [], cancelada: [['pendiente', 'Volver a pendiente', 'btn-linea']], vencida: [['pendiente', 'Volver a pendiente', 'btn-linea']]
  }[r.estado] || [];
  const BOTONES = r.llegada > S.d.hoy ? BOT.filter(([e]) => !['estadia', 'finalizada'].includes(e)) : BOT; // antes de la llegada no se puede marcar "Llegó"
  const ck = r.checkin;
  modal(`<div class="cierre"><div><div class="eyebrow">${r.codigo} · ${r.origen === 'web' ? 'pedida desde la web' : 'cargada a mano'}</div><h2>${esc(h.nombre)}</h2><div style="margin-top:6px">${chip(r.estado)}${r.estado === 'pendiente' ? ` <span class="nota">vence ${new Date(r.vence).toLocaleString('es-AR', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })} h</span>` : ''}</div></div><button data-cerrar aria-label="Cerrar">×</button></div>
    ${BOTONES.length ? `<div class="acciones">${BOTONES.map(([e, t, c]) => `<button class="btn ${c}" data-estado="${e}">${t}</button>`).join('')}</div>` : ''}
    <div id="err"></div>
    <div class="datos">
      <div class="dato"><small>Teléfono</small>${telLindo(h.telefono) || '—'}</div>
      <div class="dato"><small>Email</small>${h.email ? esc(h.email) : '<span class="nota">sin email</span>'}</div>
      <div class="dato"><small>Pedida</small>${new Date(r.creada).toLocaleDateString('es-AR')}</div>
      ${r.mensaje ? `<div class="dato ancho"><small>Mensaje del huésped</small>${esc(r.mensaje)}</div>` : ''}
      <div class="campo"><label for="eCab">Cabaña</label><select id="eCab">${S.d.cabanas.map((c) => `<option value="${c.id}" ${c.id === r.cabana ? 'selected' : ''}>${c.nombre} N°${c.numero}</option>`).join('')}</select></div>
      <div class="campo"><label for="ePer">Personas</label><input id="ePer" type="number" min="1" max="7" value="${r.personas}"></div>
      <div class="campo"><label for="eLle">Llegada</label><input id="eLle" type="date" value="${r.llegada}"></div>
      <div class="campo"><label for="eSal">Salida</label><input id="eSal" type="date" value="${r.salida}"></div>
      <div class="campo"><label for="eImp" id="eImpL">Total acordado ($)</label><input id="eImp" type="number" inputmode="numeric" min="0" step="1" value="${listaDe(r) || ''}"></div>
      ${camposDesc('e', r.descuento)}
      <div class="campo ancho"><label for="eNot">Notas internas</label><textarea id="eNot">${esc(r.notas)}</textarea></div>
    </div>
    <div class="acciones"><button class="btn btn-primario" id="guardar">Guardar cambios</button></div>
    <div class="tarjeta"><h2>Cobros<span>${importeDe(r) ? 'saldo ' + pesos(Math.max(0, importeDe(r) - cobradoDe(r))) : ''}</span></h2>
      <div class="cuenta-res" style="margin-bottom:8px"><span>Total ${importeDe(r) ? pesos(importeDe(r)) : 'sin definir'}${r.descuento ? ` <small class="nota">(${descCorto(r.descuento)}${r.descuento.motivo ? ' · ' + esc(r.descuento.motivo) : ''})</small>` : ''}</span><span>Cobrado ${pesos(cobradoDe(r))}</span></div>
      ${movsDe(r).map((x) => `<div class="fila" data-mov="${x.id}"><div><b>${esc(x.rubro)}</b><span class="sub">${fCorta(x.fecha)} · ${esc(x.medio)}</span></div><b class="${x.tipo === 'Gasto' ? 'neg' : 'pos'}">${pesos(x.monto)}</b></div>`).join('') || '<p class="vacio">Todavía no hay cobros.</p>'}
      ${['cancelada', 'vencida'].includes(r.estado) ? '' : `<div class="acciones" style="margin-top:10px"><button class="btn btn-linea" id="cobrar">Registrar cobro</button>${ECO.includes(r.estado) && cobradoDe(r) > 0 ? `<a class="btn btn-primario" href="/api/admin/reservas/${r.id}/confirmacion.pdf" download>Descargar confirmación (PDF)</a>` : ''}${ECO.includes(r.estado) && grupoDe(r).length > 1 && grupoDe(r).some((x) => cobradoDe(x) > 0) ? `<a class="btn ${cobradoDe(r) > 0 ? 'btn-linea' : 'btn-primario'}" href="/api/admin/reservas/${r.id}/confirmacion.pdf?todas=1" download>Confirmación de todas sus reservas (${grupoDe(r).length} cabañas, PDF)</a>` : ''}</div>`}</div>
    ${['confirmada', 'checkin', 'estadia'].includes(r.estado) ? `<div class="tarjeta"><h2>Check-in online</h2>
      ${ck ? `<div class="datos"><div class="dato"><small>Hora de llegada</small>${esc(ck.horaLlegada)}</div><div class="dato"><small>Personas</small>${ck.personas}</div><div class="dato"><small>Patente</small>${esc(ck.patente) || '—'}</div><div class="dato"><small>Completado</small>${new Date(ck.fecha).toLocaleDateString('es-AR')}</div>${ck.comentario ? `<div class="dato ancho"><small>Comentario</small>${esc(ck.comentario)}</div>` : ''}</div>
        <div class="dni" style="margin-top:12px">${(ck.dni || []).map((f, i) => typeof f === 'string'
          ? `<a href="/api/admin/archivo/${f}" target="_blank" rel="noopener"><img src="/api/admin/archivo/${f}" alt="Foto de DNI"></a>`
          : `<a class="btn btn-linea" href="${esc(f.url)}" target="_blank" rel="noopener">Ver DNI ${i + 1} en Drive</a>`).join('')}</div>` : '<p class="vacio">Todavía no lo completó.</p>'}
      ${r.checkout ? `<p class="ok" style="margin-top:12px">Avisó que se va a las ${esc(r.checkout.hora)}${r.checkout.comentario ? ': ' + esc(r.checkout.comentario) : ''}</p>` : ''}
      <div class="link" style="margin-top:12px"><code>${linkCheckin(r)}</code><button class="btn btn-linea" id="copiar">Copiar link</button></div></div>` : ''}
    ${['confirmada', 'checkin', 'estadia', 'finalizada'].includes(r.estado) ? `<div class="tarjeta"><h2>Mails al huésped</h2>
      ${!S.d.correo ? '<p class="nota" style="margin:0 0 10px">Los mails se activan cuando esté configurado el Gmail del complejo. Mientras tanto podés ver cómo quedan.</p>' : !h.email ? '<p class="nota" style="margin:0 0 10px"><b style="color:var(--acento)">Sin email:</b> cargalo en la ficha del huésped para poder mandarle los mails.</p>' : ''}
      ${[['confirmada', 'Reserva confirmada'], ['recordatorio', 'Recordatorio (2 días antes)']].map(([t, n]) => { const ml = r.mails || {}; const env = ml[t]; const e = ml[t + 'Error'];
        return `<div class="fila" style="cursor:default"><div><b>${n}</b><span class="sub">${env ? 'Enviado el ' + new Date(env).toLocaleString('es-AR', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' h' : e ? '<span style="color:var(--acento)">No salió: ' + esc(e) + '</span>' : t === 'recordatorio' ? 'Sale solo 2 días antes de la llegada' : 'Todavía no se mandó'}</span></div>
          <span style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn btn-linea" data-vermail="${t}">Ver</button>${S.d.correo && h.email && r.estado !== 'finalizada' ? `<button class="btn btn-linea" data-mail="${t}">${env ? 'Mandar de nuevo' : 'Mandar ahora'}</button>` : ''}</span></div>`; }).join('')}</div>` : ''}
    <div class="caja-wa"><b>Mensaje por WhatsApp</b>
      <select id="tipoWa" class="buscar" style="min-width:0">${Object.entries(M).map(([k, v]) => `<option value="${k}" ${k === sugerido ? 'selected' : ''}>${v.t}</option>`).join('')}</select>
      <textarea id="txtWa" class="buscar" style="border-radius:12px;min-height:130px">${esc(M[sugerido].x)}</textarea>
      <div class="acciones"><a class="btn btn-wa" id="abrirWa" href="#" target="_blank" rel="noopener">Abrir WhatsApp de ${esc(h.nombre.split(' ')[0])}</a></div>
      <span class="nota">Revisá el texto antes de mandarlo. Lo que está entre corchetes lo completás vos.</span></div>
    <div><b>Historial</b><ul class="historial">${r.historial.slice().reverse().map((x) => `<li>${new Date(x.fecha).toLocaleString('es-AR', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })} · ${esc(x.texto)}</li>`).join('')}</ul></div>
    ${S.d.drive ? `<div class="link"><span class="nota">${r.driveEstado === 'ok' ? 'Copia en Drive al día' : r.driveEstado === 'pendiente' ? '<b style="color:var(--acento)">Falta la copia en Drive</b>' : 'Sin copia en Drive todavía'}</span>${r.driveCarpeta ? `<a class="btn btn-linea" href="${esc(r.driveCarpeta)}" target="_blank" rel="noopener">Abrir carpeta</a>` : ''}${r.driveEstado !== 'ok' ? '<button class="btn btn-linea" id="aDrive">Copiar a Drive</button>' : ''}</div>` : ''}
    <button class="btn btn-linea" id="verHue">Ver ficha de ${esc(h.nombre.split(' ')[0])}</button>`, () => {
    const err = (m) => { $('#err').innerHTML = m ? `<div class="error">${esc(m)}</div>` : ''; };
    const wa = () => { $('#abrirWa').href = `https://wa.me/${h.telefono}?text=${encodeURIComponent($('#txtWa').value)}`; };
    $('#tipoWa').onchange = () => { $('#txtWa').value = M[$('#tipoWa').value].x; wa(); };
    $('#txtWa').oninput = wa; wa();
    document.querySelectorAll('[data-estado]').forEach((b) => b.onclick = async () => {
      if (b.dataset.estado === 'cobro') return formCobro(r, true);
      if (b.dataset.estado === 'cancelada' && b.dataset.seguro !== '1') { b.dataset.seguro = '1'; b.textContent = 'Tocá de nuevo para cancelar'; b.classList.add('btn-acento'); return; }
      try { await api('/api/admin/reservas/' + r.id, 'PUT', { estado: b.dataset.estado }); await cargar(); pintar(); abrirReserva(r.id); } catch (x) { if (x.message !== 'sesion') err(x.message); }
    });
    const pintaDesc = atarDesc('e', () => Number($('#eImp').value) || 0, () => nochesEntre($('#eLle').value, $('#eSal').value), (modo) => { $('#eImpL').textContent = modo ? 'Total sin descuento ($)' : 'Total acordado ($)'; });
    ['#eImp', '#eLle', '#eSal'].forEach((k) => $(k).addEventListener('input', pintaDesc));
    $('#guardar').onclick = async () => {
      try { await api('/api/admin/reservas/' + r.id, 'PUT', { cabana: Number($('#eCab').value), llegada: $('#eLle').value, salida: $('#eSal').value, personas: $('#ePer').value, importe: $('#eImp').value, descuento: leerDesc('e'), notas: $('#eNot').value });
        await cargar(); pintar(); abrirReserva(r.id); } catch (x) { if (x.message !== 'sesion') err(x.message); }
    };
    const cp = $('#copiar'); if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(linkCheckin(r)); cp.textContent = 'Copiado'; } catch { cp.textContent = 'Seleccioná y copiá el link'; } };
    $('#verHue').onclick = () => abrirHuesped(h.id);
    const cb = $('#cobrar'); if (cb) cb.onclick = () => formCobro(r, false);
    document.querySelectorAll('.hoja [data-mov]').forEach((f) => f.onclick = () => formMov(movsDe(r).find((x) => x.id === f.dataset.mov)));
    document.querySelectorAll('[data-vermail]').forEach((b) => b.onclick = async () => {
      const w = window.open('', '_blank'); if (w) w.document.write('<p style="font-family:sans-serif;padding:20px">Armando el mail…</p>');
      try { const j = await api('/api/admin/reservas/' + r.id + '/mail/' + b.dataset.vermail);
        if (w) { w.document.open(); w.document.write(j.html); w.document.title = j.asunto; w.document.close(); } }
      catch (x) { if (w) w.close(); if (x.message !== 'sesion') err(x.message); }
    });
    document.querySelectorAll('[data-mail]').forEach((b) => b.onclick = async () => {
      if (b.dataset.seguro !== '1') { b.dataset.seguro = '1'; b.textContent = 'Tocá de nuevo para mandar'; return; }
      b.disabled = true; b.textContent = 'Mandando…';
      try { await api('/api/admin/reservas/' + r.id + '/mail/' + b.dataset.mail, 'POST', {}); await cargar(); pintar(); abrirReserva(r.id); }
      catch (x) { b.disabled = false; b.textContent = 'Mandar de nuevo'; if (x.message !== 'sesion') err(x.message); }
    });
    const ad = $('#aDrive'); if (ad) ad.onclick = async () => { ad.disabled = true; ad.textContent = 'Copiando…'; try { await api('/api/admin/reservas/' + r.id + '/drive', 'POST', {}); await cargar(); pintar(); abrirReserva(r.id); } catch (x) { ad.disabled = false; ad.textContent = 'Copiar a Drive'; if (x.message !== 'sesion') err(x.message); } };
  });
}
function abrirHuesped(hid) {
  const h = S.d.huespedes.find((x) => x.id === hid); if (!h) return;
  const rs = S.d.reservas.filter((r) => r.huesped === h.id).sort((a, b) => b.llegada.localeCompare(a.llegada));
  modal(`<div class="cierre"><div><div class="eyebrow">Ficha de huésped</div><h2>${esc(h.nombre)}</h2></div><button data-cerrar aria-label="Cerrar">×</button></div>
    <div id="err"></div>
    <div class="datos"><div class="campo ancho"><label for="hNom">Nombre y apellido</label><input id="hNom" value="${esc(h.nombre)}"></div>
      <div class="campo"><label for="hTel">WhatsApp</label><input id="hTel" value="${esc(telLindo(h.telefono))}"></div>
      <div class="campo"><label for="hMail">Email</label><input id="hMail" value="${esc(h.email)}"></div>
      <div class="campo ancho"><label for="hNot">Notas (preferencias, mascotas, lo que sirva para la próxima)</label><textarea id="hNot">${esc(h.notas)}</textarea></div></div>
    <div class="acciones"><button class="btn btn-primario" id="gH">Guardar</button><a class="btn btn-wa" href="https://wa.me/${h.telefono}" target="_blank" rel="noopener">WhatsApp</a></div>
    <div class="tarjeta"><h2>Estadías<span>${rs.length}</span></h2>${rs.map((r) => filaRes(r)).join('') || '<p class="vacio">Sin reservas.</p>'}</div>`, () => {
    enlazarFilas();
    $('#gH').onclick = async () => { try { await api('/api/admin/huespedes/' + h.id, 'PUT', { nombre: $('#hNom').value, telefono: $('#hTel').value, email: $('#hMail').value, notas: $('#hNot').value }); await cargar(); pintar(); abrirHuesped(h.id); } catch (x) { if (x.message !== 'sesion') $('#err').innerHTML = `<div class="error">${esc(x.message)}</div>`; } };
  });
}
function formNueva(pre = {}) {
  const hoy = iso(new Date()); const man = iso(new Date(Date.now() + 864e5));
  modal(`<div class="cierre"><div><div class="eyebrow">Carga manual</div><h2>Nueva reserva</h2></div><button data-cerrar aria-label="Cerrar">×</button></div>
    <p class="nota">Para las reservas que llegan por teléfono o en persona. Elegí si es un cliente nuevo o uno que ya vino/reservó antes. ¿No es una reserva? <button type="button" class="link-btn" id="aCierre">Cerrar estos días (limpieza, arreglos)</button></p>
    <div id="err"></div>
    <form id="fn" class="datos">
      <div class="campo ancho"><label for="nCab">Cabaña</label><select id="nCab">${S.d.cabanas.map((c) => `<option value="${c.id}" ${c.id === pre.cabana ? 'selected' : ''}>${c.nombre} N°${c.numero} · hasta ${c.capacidad + c.extra}</option>`).join('')}</select></div>
      <div class="campo"><label for="nLle">Llegada</label><input id="nLle" type="date" value="${pre.llegada || hoy}" required></div>
      <div class="campo"><label for="nSal">Salida</label><input id="nSal" type="date" value="${pre.salida || man}" required></div>
      <div class="campo ancho"><label>Cliente</label><div class="seg" role="group"><button type="button" data-modo="nuevo" aria-pressed="true">Cliente nuevo</button><button type="button" data-modo="viejo" aria-pressed="false">Cliente ya cargado (${S.d.huespedes.length})</button></div></div>
      <div class="campo ancho" id="bViejo" hidden><label for="nBus">Buscar cliente</label><input id="nBus" type="search" placeholder="Nombre o teléfono" autocomplete="off"><div id="nRes" class="lista-hue"></div></div>
      <div class="ancho" id="nElegido" hidden></div>
      <div class="ancho" id="nYaExiste" hidden></div>
      <div class="sub-campos" id="bNuevo">
      <div class="campo ancho"><label for="nNom">Nombre y apellido</label><input id="nNom" required autocomplete="off"></div>
      <div class="campo"><label for="nTel">WhatsApp</label><input id="nTel" type="tel" placeholder="3444 123456"></div>
      <div class="campo"><label for="nMail">Email (para los mails de la reserva)</label><input id="nMail" type="email" inputmode="email" placeholder="opcional"></div>
      </div>
      <div class="campo"><label for="nPer">Personas</label><input id="nPer" type="number" min="1" max="7" value="2"></div>
      <div class="campo"><label for="nEst">Estado</label><select id="nEst"><option value="pendiente">Pendiente (espera seña 24 h)</option><option value="confirmada">Confirmada (ya pagó la seña)</option><option value="finalizada">Finalizada (ya se usó)</option></select></div>
      <div class="campo"><label for="nImp" id="nImpL">Total ($)</label><input id="nImp" type="number" inputmode="numeric" min="0" step="1" placeholder="Se calcula solo"></div>
      ${camposDesc('n', null)}
      <div class="campo"><label for="nSena">Seña cobrada ($)</label><input id="nSena" type="number" inputmode="numeric" min="0" step="1" placeholder="0"></div>
      <div class="campo"><label for="nMed">Medio de la seña</label><select id="nMed">${S.d.medios.map((x) => `<option>${x}</option>`).join('')}</select></div>
      <div class="campo ancho"><label for="nNot">Notas</label><textarea id="nNot"></textarea></div>
      <div class="acciones ancho"><button class="btn btn-acento" type="submit">Guardar reserva</button><button class="btn btn-linea" type="button" data-cerrar>Cancelar</button></div>
    </form>`, () => {
    document.querySelectorAll('[data-cerrar]').forEach((b) => b.onclick = cerrar);
    $('#aCierre').onclick = () => { const ll = $('#nLle').value, sa = $('#nSal').value; const h = new Date(sa + 'T12:00'); h.setDate(h.getDate() - 1); formCierre({ cabana: Number($('#nCab').value), desde: ll, hasta: sa > ll ? iso(h) : ll }); };
    const calc = () => { const c = S.d.cabanas.find((x) => x.id === Number($('#nCab').value)); const n = Math.round((new Date($('#nSal').value + 'T12:00') - new Date($('#nLle').value + 'T12:00')) / 864e5);
      $('#nImp').placeholder = c && c.precio && n > 0 ? `${pesos(n * c.precio)} (${n} × ${pesos(c.precio)})` : 'Se calcula solo'; };
    const cotiza = () => { const c = S.d.cabanas.find((x) => x.id === Number($('#nCab').value)); const n = nochesEntre($('#nLle').value, $('#nSal').value); return c && c.precio && n > 0 ? n * c.precio : 0; };
    const pintaDesc = atarDesc('n', () => Number($('#nImp').value) || cotiza(), () => nochesEntre($('#nLle').value, $('#nSal').value), (modo) => { $('#nImpL').textContent = modo ? 'Total sin descuento ($)' : 'Total ($)'; });
    ['#nCab', '#nLle', '#nSal'].forEach((k) => $(k).addEventListener('change', () => { calc(); pintaDesc(); })); $('#nImp').addEventListener('input', pintaDesc); calc();
    // Cliente nuevo / ya cargado
    let elegido = null; const llano = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const resDe = (h) => S.d.reservas.filter((r) => r.huesped === h.id && !['cancelada', 'vencida'].includes(r.estado));
    const fichaHue = (h) => { const rs = resDe(h); const ult = rs.map((r) => r.llegada).sort().pop();
      return `<b>${esc(h.nombre)}</b><span>${[telLindo(h.telefono), h.email].filter(Boolean).map(esc).join(' · ') || 'sin teléfono ni email'} · ${rs.length ? `${rs.length} ${rs.length === 1 ? 'reserva' : 'reservas'}${ult ? ', última ' + fLarga(ult) : ''}` : 'sin reservas'}</span>`; };
    const modo = (m) => { document.querySelectorAll('[data-modo]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.modo === m)));
      $('#bViejo').hidden = m !== 'viejo' || !!elegido; $('#bNuevo').hidden = m === 'viejo' && !elegido; $('#nYaExiste').hidden = true;
      if (m === 'nuevo') { elegido = null; $('#nElegido').hidden = true; ['#nNom', '#nTel', '#nMail'].forEach((k) => $(k).value = ''); }
      if (m === 'viejo' && !elegido) { buscar(); setTimeout(() => $('#nBus').focus(), 30); } };
    const elegir = (h) => { elegido = h; $('#nNom').value = h.nombre || ''; $('#nTel').value = h.telefono ? telLindo(h.telefono) : ''; $('#nMail').value = h.email || '';
      document.querySelectorAll('[data-modo]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.modo === 'viejo')));
      $('#nElegido').innerHTML = `<div class="hue-elegido"><div>✓ Cliente ya cargado<br>${fichaHue(h)}</div><button type="button" class="btn btn-linea" id="nCambiar">Cambiar</button></div>`;
      $('#nElegido').hidden = false; $('#bViejo').hidden = true; $('#bNuevo').hidden = false; $('#nYaExiste').hidden = true;
      $('#nCambiar').onclick = () => { elegido = null; $('#nElegido').hidden = true; modo('viejo'); }; };
    const buscar = () => { const q = llano($('#nBus').value).trim(); const qd = q.replace(/\D/g, '');
      const l = S.d.huespedes.filter((h) => !q || llano(h.nombre).includes(q) || (qd.length >= 3 && String(h.telefono || '').includes(qd)))
        .sort((a, b) => a.nombre.localeCompare(b.nombre)).slice(0, 8);
      $('#nRes').innerHTML = l.length ? l.map((h) => `<button type="button" data-h="${h.id}">${fichaHue(h)}</button>`).join('') : '<p class="vacio">No hay ningún cliente con ese nombre o teléfono. Cargalo como cliente nuevo.</p>';
      $('#nRes').querySelectorAll('[data-h]').forEach((b) => b.onclick = () => elegir(S.d.huespedes.find((h) => h.id === b.dataset.h))); };
    document.querySelectorAll('[data-modo]').forEach((b) => b.onclick = () => modo(b.dataset.modo));
    $('#nBus').oninput = buscar;
    // En "cliente nuevo": si el teléfono o el nombre ya existen, avisa y ofrece usar esa ficha
    const yaExiste = () => { if (elegido) return; const t = $('#nTel').value.replace(/\D/g, ''); const n = llano($('#nNom').value).trim();
      const h = S.d.huespedes.find((x) => (t.length >= 8 && String(x.telefono || '').endsWith(t.slice(-8))) || (n.length > 3 && llano(x.nombre).trim() === n));
      $('#nYaExiste').hidden = !h; if (!h) return;
      $('#nYaExiste').innerHTML = `<div class="hue-aviso"><div>Este cliente ya está cargado:<br>${fichaHue(h)}</div><button type="button" class="btn btn-primario" id="nUsar">Usar esa ficha</button></div>`;
      $('#nUsar').onclick = () => elegir(h); };
    ['#nTel', '#nNom'].forEach((k) => $(k).addEventListener('input', yaExiste));
    $('#fn').onsubmit = async (e) => {
      e.preventDefault();
      const bt = $('#fn button[type="submit"]'); if (bt.disabled) return; // evita guardar dos veces con doble clic
      bt.disabled = true; bt.textContent = 'Guardando…'; $('#err').innerHTML = '';
      try { const j = await api('/api/admin/reservas', 'POST', { huesped: elegido ? elegido.id : '', cabana: Number($('#nCab').value), llegada: $('#nLle').value, salida: $('#nSal').value, nombre: $('#nNom').value, telefono: $('#nTel').value, email: $('#nMail').value, personas: $('#nPer').value, estado: $('#nEst').value, importe: $('#nImp').value, descuento: leerDesc('n'), sena: $('#nSena').value, medio: $('#nMed').value, notas: $('#nNot').value });
        cerrar(); await cargar(); pintar(); avisoListo(`Reserva ${j.reserva.codigo} guardada`, j.reserva.id); } catch (x) { bt.disabled = false; bt.textContent = 'Guardar reserva'; if (x.message !== 'sesion') $('#err').innerHTML = `<div class="error">${esc(x.message)}</div>`; }
    };
    setTimeout(() => $('#nNom').focus(), 50);
  });
}
// ---------- días cerrados ----------
const MOTIVOS = ['Limpieza', 'Mantenimiento / arreglos', 'Uso propio', 'Cerrado'];
function formCierre(pre = {}) {
  const hoy = iso(new Date());
  modal(`<div class="cierre"><div><div class="eyebrow">Calendario</div><h2>Cerrar días</h2></div><button data-cerrar aria-label="Cerrar">×</button></div>
    <p class="nota">Para un día de limpieza entre reservas, arreglos o uso propio. Esos días quedan <b>no disponibles</b> en la web y nadie los puede reservar. Se abren de nuevo tocándolos en el calendario.</p>
    <div id="err"></div>
    <form id="fc" class="datos">
      <div class="campo ancho"><label>Cabañas</label><div class="seg">${S.d.cabanas.map((c) => `<label class="chk"><input type="checkbox" name="cab" value="${c.id}" ${!pre.cabana || pre.cabana === c.id ? 'checked' : ''}> ${c.nombre.replace('Cabaña ', '')} N°${c.numero}</label>`).join('')}</div></div>
      <div class="campo"><label for="cDes">Desde</label><input id="cDes" type="date" value="${pre.desde || hoy}" required></div>
      <div class="campo"><label for="cHas">Hasta (incluido)</label><input id="cHas" type="date" value="${pre.hasta || pre.desde || hoy}" required></div>
      <div class="campo ancho"><label for="cMot">Motivo</label><select id="cMot">${MOTIVOS.map((x) => `<option>${x}</option>`).join('')}</select></div>
      <div class="campo ancho"><label for="cNot">Nota (opcional)</label><input id="cNot" placeholder="Ej.: pintar la galería"></div>
      <div class="acciones ancho"><button class="btn btn-acento" type="submit">Cerrar estos días</button><button class="btn btn-linea" type="button" data-cerrar>Cancelar</button></div>
    </form>`, () => {
    $('#cDes').addEventListener('change', () => { if ($('#cHas').value < $('#cDes').value) $('#cHas').value = $('#cDes').value; });
    $('#fc').onsubmit = async (e) => {
      e.preventDefault(); const bt = $('#fc button[type="submit"]'); if (bt.disabled) return;
      const cabs = [...document.querySelectorAll('input[name="cab"]:checked')].map((x) => Number(x.value));
      if (!cabs.length) { $('#err').innerHTML = '<div class="error">Elegí al menos una cabaña.</div>'; return; }
      bt.disabled = true; bt.textContent = 'Guardando…';
      try { await api('/api/admin/cierres', 'POST', { cabanas: cabs, desde: $('#cDes').value, hasta: $('#cHas').value, motivo: $('#cMot').value, notas: $('#cNot').value });
        const des = new Date($('#cDes').value + 'T12:00'); cerrar(); await cargar(); S.vista = 'calendario'; S.mes = new Date(des.getFullYear(), des.getMonth(), 1); pintar(); avisoListo('Días cerrados'); }
      catch (x) { bt.disabled = false; bt.textContent = 'Cerrar estos días'; if (x.message !== 'sesion') $('#err').innerHTML = `<div class="error">${esc(x.message)}</div>`; }
    };
  });
}
function verCierre(id) {
  const r = (S.d.cierres || []).find((x) => x.id === id); if (!r) return;
  const h = new Date(r.salida + 'T12:00'); h.setDate(h.getDate() - 1); const hasta = iso(h);
  modal(`<div class="cierre"><div><div class="eyebrow">Días cerrados</div><h2>${esc((r.notas || 'Cerrado').split(' · ')[0])}</h2></div><button data-cerrar aria-label="Cerrar">×</button></div>
    <div class="datos"><div class="dato"><small>Cabaña</small>${cabNom(r.cabana)}</div><div class="dato"><small>Días</small>${r.llegada === hasta ? fLarga(r.llegada) : `${fLarga(r.llegada)} al ${fLarga(hasta)}`}</div>
    ${r.notas && r.notas.includes(' · ') ? `<div class="dato ancho"><small>Nota</small>${esc(r.notas.split(' · ').slice(1).join(' · '))}</div>` : ''}</div>
    <div id="err"></div>
    <div class="acciones"><button class="btn btn-primario" id="abrirDias">Abrir estos días de nuevo</button><button class="btn btn-linea" data-cerrar>Volver</button></div>`, () => {
    $('#abrirDias').onclick = async () => { const bt = $('#abrirDias'); bt.disabled = true; bt.textContent = 'Abriendo…';
      try { await api('/api/admin/cierres/' + r.id, 'DELETE'); cerrar(); await cargar(); pintar(); avisoListo('Días abiertos de nuevo'); }
      catch (x) { bt.disabled = false; bt.textContent = 'Abrir estos días de nuevo'; if (x.message !== 'sesion') $('#err').innerHTML = `<div class="error">${esc(x.message)}</div>`; } };
  });
}
// ---------- descuentos (solo en el panel; la web nunca los muestra) ----------
const DESC_MODOS = [['', 'Sin descuento'], ['porcentaje', '% de descuento'], ['monto', '$ de descuento'], ['noche', 'Precio especial por noche']];
const listaDe = (r) => r.descuento ? r.descuento.lista : importeDe(r); // total sin descuento
const nochesEntre = (ll, sa) => Math.round((new Date(sa + 'T12:00') - new Date(ll + 'T12:00')) / 864e5);
function camposDesc(p, d) {
  return `<div class="campo"><label for="${p}DMo">Descuento</label><select id="${p}DMo">${DESC_MODOS.map(([k, t]) => `<option value="${k}" ${(d ? d.modo : '') === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <div class="campo" id="${p}DVc" ${d ? '' : 'hidden'}><label for="${p}DVa" id="${p}DLa">Cuánto</label><input id="${p}DVa" type="number" inputmode="numeric" min="1" step="1" value="${d ? d.valor : ''}"></div>
    <div class="campo ancho" id="${p}DMc" ${d ? '' : 'hidden'}><label for="${p}DTx">Motivo del descuento (solo lo ven ustedes)</label><input id="${p}DTx" maxlength="120" placeholder="Ej.: 7 noches, cliente que vuelve" value="${d ? esc(d.motivo || '') : ''}"></div>
    <p class="nota ancho" id="${p}DRe" hidden></p>`;
}
// Mismo cálculo que el servidor (lib/rutas.js, aplicarDescuento): devuelve el total final o null si no hay descuento válido
function calcDesc(base, n, modo, v) {
  if (!modo || !(base > 0) || !(v > 0)) return null;
  if (modo === 'porcentaje') return v < 100 ? Math.round(base * (100 - v) / 100) : null;
  if (modo === 'monto') return v < base ? base - v : null;
  return n > 0 && v * n < base ? v * n : null;
}
function atarDesc(p, base, noches, etiquetaTotal) {
  const pinta = () => {
    const modo = $(`#${p}DMo`).value; $(`#${p}DVc`).hidden = $(`#${p}DMc`).hidden = !modo;
    $(`#${p}DLa`).textContent = modo === 'porcentaje' ? 'Porcentaje (%)' : modo === 'monto' ? 'Monto a descontar ($)' : 'Precio por noche ($)';
    if (etiquetaTotal) etiquetaTotal(modo);
    const b = base(), n = noches(), v = Number($(`#${p}DVa`).value), f = calcDesc(b, n, modo, v); const re = $(`#${p}DRe`);
    re.hidden = !modo; if (!modo) return;
    re.innerHTML = !(b > 0) ? 'Cargá el total para calcular el descuento.'
      : f === null ? (v > 0 ? `<b style="color:var(--acento)">Con ese valor no hay descuento</b> (sin descuento son ${pesos(b)}).` : `Sin descuento son ${pesos(b)}.`)
      : `Sin descuento ${pesos(b)} − ${pesos(b - f)} de descuento = <b>total ${pesos(f)}</b>`;
  };
  [`#${p}DMo`, `#${p}DVa`].forEach((k) => { $(k).addEventListener('input', pinta); $(k).addEventListener('change', pinta); });
  pinta(); return pinta;
}
const leerDesc = (p) => { const modo = $(`#${p}DMo`).value; return modo ? { modo, valor: Number($(`#${p}DVa`).value) || 0, motivo: $(`#${p}DTx`).value } : null; };
const descCorto = (d) => !d ? '' : d.modo === 'porcentaje' ? `${d.valor}% de descuento` : d.modo === 'noche' ? `precio especial ${pesos(d.valor)}/noche` : `${pesos(d.valor)} de descuento`;

// ---------- números del negocio ----------
const pesos = (n) => (n < 0 ? '-$' : '$') + Math.round(Math.abs(n)).toLocaleString('es-AR');
const ECO = ['confirmada', 'checkin', 'estadia', 'finalizada']; // reservas que cuentan para ocupación y cobros
const importeDe = (r) => r.importe || Number(String(r.total || '').split('(')[0].replace(/\D/g, '')) || 0;
const movsDe = (r) => (S.d.movimientos || []).filter((x) => x.reserva === r.id);
// Reservas vigentes del mismo huésped (para el PDF que junta todas sus cabañas)
const grupoDe = (r) => !r.huesped ? [r] : S.d.reservas.filter((x) => x.id === r.id || (x.huesped === r.huesped && ECO.includes(x.estado) && x.salida >= iso(new Date())));
// Seña cobrada (o lo cobrado, si no se marcó como seña) y botón del PDF en la lista
const senaDe = (r) => { const c = movsDe(r).filter((x) => x.tipo === 'Ingreso'); const s = c.filter((x) => x.rubro === 'Seña'); return (s.length ? s : c).reduce((a, x) => a + x.monto, 0); };
const pdfFila = (r) => !ECO.includes(r.estado) ? '' : cobradoDe(r) > 0
  ? `<a class="pdf-fila" href="/api/admin/reservas/${r.id}/confirmacion.pdf" download title="Descargar la confirmación con la seña recibida">⬇ PDF</a>`
  : (r.estado === 'confirmada' ? '<span class="sin-sena" title="Registrá la seña en la reserva para descargar el PDF">sin seña cargada</span>' : '');
const cobradoDe = (r) => movsDe(r).filter((x) => x.tipo === 'Ingreso').reduce((a, x) => a + x.monto, 0);
const mesNombre = (ym) => { const [y, m] = ym.split('-').map(Number); return `${MESES[m - 1][0].toUpperCase() + MESES[m - 1].slice(1)} ${y}`; };
const mesCorto = (ym) => MESES[Number(ym.slice(5)) - 1].slice(0, 3);
const sumarMes = (ym, k) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + k, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const diasMes = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };
// noches de una reserva que caen dentro del mes
function nochesEnMes(r, ym) {
  const ini = ym + '-01', fin = sumarMes(ym, 1) + '-01';
  const a = r.llegada > ini ? r.llegada : ini, b = r.salida < fin ? r.salida : fin;
  return b > a ? Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 864e5) : 0;
}
function cuentasMes(ym) {
  const movs = (S.d.movimientos || []).filter((x) => x.fecha.startsWith(ym));
  const ing = movs.filter((x) => x.tipo === 'Ingreso').reduce((a, x) => a + x.monto, 0);
  const gas = movs.filter((x) => x.tipo === 'Gasto').reduce((a, x) => a + x.monto, 0);
  return { movs, ing, gas, res: ing - gas };
}

function vNum() {
  if (!S.numMes) S.numMes = S.d.hoy.slice(0, 7);
  const ym = S.numMes, D = diasMes(ym), C = cuentasMes(ym);
  const R = S.d.reservas.filter((r) => ECO.includes(r.estado));
  // ocupación y estadías del mes
  const porCab = S.d.cabanas.map((c) => {
    const rs = R.filter((r) => r.cabana === c.numero);
    const n = rs.reduce((a, r) => a + nochesEnMes(r, ym), 0);
    const fact = rs.reduce((a, r) => { const t = noches(r); return a + (t ? importeDe(r) * nochesEnMes(r, ym) / t : 0); }, 0);
    const movs = C.movs.filter((x) => x.cabana === String(c.numero));
    return { c, n, occ: n / D, fact, ing: movs.filter((x) => x.tipo === 'Ingreso').reduce((a, x) => a + x.monto, 0), gas: movs.filter((x) => x.tipo === 'Gasto').reduce((a, x) => a + x.monto, 0) };
  });
  const noc = porCab.reduce((a, x) => a + x.n, 0), fact = porCab.reduce((a, x) => a + x.fact, 0);
  const gasGeneral = C.movs.filter((x) => x.tipo === 'Gasto' && x.cabana === 'General').reduce((a, x) => a + x.monto, 0);
  // para cobrar: reservas vigentes con saldo
  const cobrar = R.filter((r) => r.estado !== 'finalizada' || r.salida >= sumarMes(S.d.hoy.slice(0, 7), -2) + '-01')
    .map((r) => ({ r, saldo: importeDe(r) - cobradoDe(r) })).filter((x) => x.saldo > 0).sort((a, b) => a.r.llegada.localeCompare(b.r.llegada));
  const totCobrar = cobrar.reduce((a, x) => a + x.saldo, 0);
  // reservas que llegan en el mes
  const delMes = S.d.reservas.filter((r) => r.llegada.startsWith(ym));
  const okMes = delMes.filter((r) => ECO.includes(r.estado));
  const bajas = delMes.filter((r) => ['cancelada', 'vencida'].includes(r.estado)).length;
  const web = okMes.filter((r) => r.origen === 'web').length;
  const antic = okMes.length ? Math.round(okMes.reduce((a, r) => a + Math.max(0, (new Date(r.llegada + 'T12:00') - new Date(r.creada)) / 864e5), 0) / okMes.length) : 0;
  const conDesc = okMes.filter((r) => r.descuento && r.descuento.monto > 0); const totDesc = conDesc.reduce((a, r) => a + r.descuento.monto, 0);
  const vuelven = okMes.filter((r) => S.d.reservas.some((o) => o.id !== r.id && o.huesped === r.huesped && ECO.includes(o.estado) && o.llegada < r.llegada)).length;
  // rubros de gasto
  const rub = {}; C.movs.filter((x) => x.tipo === 'Gasto').forEach((x) => { rub[x.rubro] = (rub[x.rubro] || 0) + x.monto; });
  const rubros = Object.entries(rub).sort((a, b) => b[1] - a[1]); const maxR = rubros.length ? rubros[0][1] : 1;
  const tile = (t, v, sub, cl = '') => `<div class="tile ${cl}"><small>${t}</small><b>${v}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;
  const fl = S.movFiltro || 'todos';
  const lista = C.movs.filter((x) => fl === 'todos' || x.tipo === fl).sort((a, b) => b.fecha.localeCompare(a.fecha) || (b.creado || '').localeCompare(a.creado || ''));
  $('#vista').innerHTML = cabecera('Números', `<div class="calhead"><button id="nAnt" aria-label="Mes anterior">‹</button><b>${mesNombre(ym)}</b><button id="nSig" aria-label="Mes siguiente">›</button></div>`) +
    `<div class="acciones" style="margin-bottom:16px"><button class="btn btn-linea" data-nuevo="Gasto">+ Gasto</button><button class="btn btn-linea" data-nuevo="Ingreso">+ Otro ingreso</button></div>
    <div class="tiles">
      ${tile('Ingresos cobrados', pesos(C.ing), `${C.movs.filter((x) => x.tipo === 'Ingreso').length} cobros`)}
      ${tile('Gastos', pesos(C.gas), `${C.movs.filter((x) => x.tipo === 'Gasto').length} gastos`)}
      ${tile('Resultado del mes', pesos(C.res), C.res >= 0 ? 'ingresos menos gastos' : 'gastos mayores que ingresos', C.res >= 0 ? 'bien' : 'mal')}
      ${tile('Por cobrar', pesos(totCobrar), `${cobrar.length} ${cobrar.length === 1 ? 'reserva' : 'reservas'} con saldo`)}
      ${tile('Ocupación', Math.round(noc / (D * S.d.cabanas.length) * 100) + '%', `${noc} de ${D * S.d.cabanas.length} noches`)}
      ${tile('Precio promedio', noc ? pesos(fact / noc) : '—', 'por noche vendida')}
    </div>
    <div class="grid g2" style="margin-top:16px">
      <section class="tarjeta"><h2>Ingresos y gastos<span>últimos 12 meses</span></h2>${grafico12(ym)}</section>
      <section class="tarjeta"><h2>Ocupación por cabaña<span>${mesNombre(ym)}</span></h2>
        ${porCab.map((x) => `<div class="barra-h"><span>${esc(x.c.nombre.replace('Cabaña ', ''))} N°${x.c.numero}</span><div class="pista"><i style="width:${Math.round(x.occ * 100)}%"></i></div><b>${Math.round(x.occ * 100)}%</b></div>`).join('')}
        <p class="nota" style="margin-top:8px">Cuenta las reservas confirmadas, en estadía y finalizadas.</p></section>
      <section class="tarjeta"><h2>Gastos por rubro<span>${pesos(C.gas)}</span></h2>
        ${rubros.length ? rubros.map(([k, v]) => `<div class="barra-h"><span>${esc(k)}</span><div class="pista"><i class="g" style="width:${Math.max(2, Math.round(v / maxR * 100))}%"></i></div><b>${pesos(v)}</b></div>`).join('') : '<p class="vacio">No hay gastos cargados este mes. Usá “+ Gasto”.</p>'}</section>
      <section class="tarjeta"><h2>Por cabaña<span>${mesNombre(ym)}</span></h2>
        <table class="tabla"><thead><tr><th>Cabaña</th><th>Noches</th><th>Estadías</th><th>Cobrado</th><th>Gastos</th></tr></thead><tbody>
        ${porCab.map((x) => `<tr><td>${esc(x.c.nombre.replace('Cabaña ', ''))} N°${x.c.numero}</td><td>${x.n}</td><td>${pesos(x.fact)}</td><td>${pesos(x.ing)}</td><td>${pesos(x.gas)}</td></tr>`).join('')}
        <tr><td>Generales</td><td></td><td></td><td></td><td>${pesos(gasGeneral)}</td></tr></tbody></table>
        <p class="nota" style="margin-top:8px">“Estadías” es lo que valen las noches del mes; “Cobrado” es la plata que entró.</p></section>
      <section class="tarjeta"><h2>Reservas que llegan<span>${mesNombre(ym)}</span></h2>
        <div class="tiles chicos">
          ${tile('Confirmadas', okMes.length)}${tile('Desde la web', okMes.length ? Math.round(web / okMes.length * 100) + '%' : '—')}
          ${tile('Anticipación', okMes.length ? `${antic} ${antic === 1 ? 'día' : 'días'}` : '—')}${tile('Vuelven', vuelven)}${tile('Con descuento', conDesc.length, conDesc.length ? pesos(totDesc) + ' descontados' : '')}${tile('Canceladas o vencidas', bajas)}
        </div></section>
      <section class="tarjeta"><h2>Para cobrar<span>${pesos(totCobrar)}</span></h2>
        ${cobrar.length ? cobrar.map(({ r, saldo }) => `<div class="fila" data-r="${r.id}"><div><b>${esc(hue(r.huesped).nombre)}</b><span class="sub">${cabNom(r.cabana)} · llega ${fCorta(r.llegada)} · total ${pesos(importeDe(r))}</span></div><b>${pesos(saldo)}</b></div>`).join('') : '<p class="vacio">No hay saldos pendientes.</p>'}</section>
    </div>
    <section class="tarjeta" style="margin-top:16px"><h2>Movimientos de ${mesNombre(ym).toLowerCase()}<span>${lista.length}</span></h2>
      <div class="filtros">${[['todos', 'Todos'], ['Ingreso', 'Ingresos'], ['Gasto', 'Gastos']].map(([k, t]) => `<button data-mf="${k}" aria-pressed="${fl === k}">${t}</button>`).join('')}</div>
      ${lista.length ? lista.map((x) => `<div class="fila" data-mov="${x.id}"><div><b>${esc(x.concepto)}</b><span class="sub">${fCorta(x.fecha)} · ${esc(x.rubro)} · ${x.cabana === 'General' ? 'general' : 'N°' + x.cabana} · ${esc(x.medio)}${x.comprobante ? ' · con comprobante' : ''}</span></div><b class="${x.tipo === 'Gasto' ? 'neg' : 'pos'}">${x.tipo === 'Gasto' ? '−' : '+'}${pesos(x.monto)}</b></div>`).join('') : '<p class="vacio">No hay movimientos en este mes.</p>'}
    </section>`;
  enlazarCabecera(); enlazarFilas();
  $('#nAnt').onclick = () => { S.numMes = sumarMes(ym, -1); vNum(); };
  $('#nSig').onclick = () => { S.numMes = sumarMes(ym, 1); vNum(); };
  document.querySelectorAll('[data-mf]').forEach((b) => b.onclick = () => { S.movFiltro = b.dataset.mf; vNum(); });
  document.querySelectorAll('[data-nuevo]').forEach((b) => b.onclick = () => formMov({ tipo: b.dataset.nuevo }));
  document.querySelectorAll('[data-mov]').forEach((f) => f.onclick = () => formMov((S.d.movimientos || []).find((x) => x.id === f.dataset.mov)));
  document.querySelectorAll('.g12 [data-ym]').forEach((g) => g.onclick = () => { S.numMes = g.dataset.ym; vNum(); });
}

// Barras agrupadas: ingresos (verde) y gastos (oro) por mes. Una sola escala.
function grafico12(ym) {
  const meses = Array.from({ length: 12 }, (_, i) => sumarMes(ym, i - 11));
  const datos = meses.map((m) => { const c = cuentasMes(m); return { m, ing: c.ing, gas: c.gas }; });
  const max = Math.max(1, ...datos.map((d) => Math.max(d.ing, d.gas)));
  const W = 600, H = 220, top = 14, base = 186, paso = W / 12, bw = Math.min(16, paso / 3);
  const y = (v) => base - (v / max) * (base - top);
  const barra = (x, v, color) => v > 0 ? `<path d="M${x},${base} V${y(v) + 4} q0,-4 4,-4 h${bw - 8} q4,0 4,4 V${base} Z" fill="${color}"/>` : '';
  let svg = `<svg class="g12" viewBox="0 0 ${W} ${H}" role="img" aria-label="Ingresos y gastos de los últimos 12 meses">`;
  [0.5, 1].forEach((f) => { svg += `<line x1="0" x2="${W}" y1="${y(max * f)}" y2="${y(max * f)}" class="guia"/><text x="0" y="${y(max * f) - 4}" class="eje">${pesos(max * f)}</text>`; });
  svg += `<line x1="0" x2="${W}" y1="${base}" y2="${base}" class="base"/>`;
  datos.forEach((d, i) => {
    const cx = i * paso + paso / 2;
    svg += `<g data-ym="${d.m}" class="${d.m === ym ? 'sel' : ''}"><title>${mesNombre(d.m)}: ingresos ${pesos(d.ing)}, gastos ${pesos(d.gas)}</title><rect x="${i * paso}" y="0" width="${paso}" height="${H}" fill="transparent"/>` +
      barra(cx - bw - 1, d.ing, '#2C6E8F') + barra(cx + 1, d.gas, '#2F8588') +
      `<text x="${cx}" y="${H - 14}" text-anchor="middle" class="mes">${mesCorto(d.m)}</text></g>`;
  });
  svg += '</svg>';
  return svg + `<div class="leyenda"><span><i style="background:#2C6E8F"></i>Ingresos</span><span><i style="background:#2F8588"></i>Gastos</span><span class="nota">Tocá un mes para verlo.</span></div>` +
    `<details class="nota"><summary>Ver en tabla</summary><table class="tabla"><thead><tr><th>Mes</th><th>Ingresos</th><th>Gastos</th><th>Resultado</th></tr></thead><tbody>${datos.map((d) => `<tr><td>${mesNombre(d.m)}</td><td>${pesos(d.ing)}</td><td>${pesos(d.gas)}</td><td>${pesos(d.ing - d.gas)}</td></tr>`).join('')}</tbody></table></details>`;
}

// Achica la foto del ticket en el celular antes de mandarla
function achicarFoto(file, max = 1400) {
  return new Promise((ok, mal) => {
    const img = new Image(); const u = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', 0.8)); };
    img.onerror = () => { URL.revokeObjectURL(u); mal(new Error('No se pudo leer la foto.')); };
    img.src = u;
  });
}

function formMov(mov) {
  const nuevo = !mov.id; const tipo = mov.tipo || 'Gasto';
  const rubros = S.d.rubros[tipo].filter((x) => nuevo ? !['Seña', 'Saldo de estadía'].includes(x) : true);
  const res = mov.reserva ? S.d.reservas.find((r) => r.id === mov.reserva) : null;
  modal(`<div class="cierre"><div><div class="eyebrow">${tipo === 'Gasto' ? 'Gasto' : 'Ingreso'}${mov.cargadoPor ? ' · cargado por ' + esc(mov.cargadoPor) : ''}</div><h2>${nuevo ? (tipo === 'Gasto' ? 'Cargar un gasto' : 'Cargar otro ingreso') : esc(mov.concepto)}</h2></div><button data-cerrar aria-label="Cerrar">×</button></div>
    <div id="err"></div>
    <form id="fm" class="datos">
      <div class="campo"><label for="mRub">Rubro</label><select id="mRub">${rubros.map((x) => `<option ${x === mov.rubro ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
      <div class="campo"><label for="mMon">Monto ($)</label><input id="mMon" type="number" inputmode="numeric" min="1" step="1" value="${mov.monto || ''}" required></div>
      <div class="campo"><label for="mFec">Fecha</label><input id="mFec" type="date" value="${mov.fecha || S.d.hoy}" required></div>
      <div class="campo"><label for="mCab">Cabaña</label><select id="mCab">${['General', '1', '2', '3'].map((x) => `<option value="${x}" ${x === (mov.cabana || 'General') ? 'selected' : ''}>${x === 'General' ? 'General (todo el predio)' : 'N°' + x}</option>`).join('')}</select></div>
      <div class="campo"><label for="mMed">Medio de pago</label><select id="mMed">${S.d.medios.map((x) => `<option ${x === (mov.medio || 'Transferencia') ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
      <div class="campo"><label for="mCon">Concepto</label><input id="mCon" value="${esc(mov.concepto || '')}" placeholder="Ej.: factura de luz de octubre"></div>
      <div class="campo ancho"><label for="mFoto">${mov.comprobante ? 'Reemplazar foto del comprobante' : 'Foto del ticket o comprobante (opcional)'}</label><input id="mFoto" type="file" accept="image/*"></div>
      ${mov.comprobante ? `<div class="ancho"><a class="btn btn-linea" href="${esc(mov.comprobante)}" target="_blank" rel="noopener">Ver comprobante</a></div>` : ''}
      ${res ? `<div class="dato ancho"><small>Reserva</small>${res.codigo} · ${esc(hue(res.huesped).nombre)}</div>` : ''}
      <div class="campo ancho"><label for="mNot">Notas</label><textarea id="mNot">${esc(mov.notas || '')}</textarea></div>
      <div class="acciones ancho"><button class="btn btn-primario" type="submit" id="mGuardar">${nuevo ? 'Guardar' : 'Guardar cambios'}</button>${nuevo ? '' : '<button class="btn btn-linea" type="button" id="mBorrar">Borrar</button>'}</div>
    </form>`, () => {
    const err = (m) => { $('#err').innerHTML = m ? `<div class="error">${esc(m)}</div>` : ''; };
    $('#fm').onsubmit = async (e) => {
      e.preventDefault(); const b = $('#mGuardar'); b.disabled = true; b.textContent = 'Guardando…';
      try {
        const f = $('#mFoto').files[0];
        const cuerpo = { tipo, rubro: $('#mRub').value, monto: $('#mMon').value, fecha: $('#mFec').value, cabana: $('#mCab').value, medio: $('#mMed').value, concepto: $('#mCon').value, notas: $('#mNot').value };
        if (f) cuerpo.foto = await achicarFoto(f);
        await api('/api/admin/movimientos' + (nuevo ? '' : '/' + mov.id), nuevo ? 'POST' : 'PUT', cuerpo);
        S.numMes = cuerpo.fecha.slice(0, 7); await cargar(); cerrar(); S.vista = 'numeros'; pintar();
      } catch (x) { b.disabled = false; b.textContent = nuevo ? 'Guardar' : 'Guardar cambios'; if (x.message !== 'sesion') err(x.message); }
    };
    const bb = $('#mBorrar'); if (bb) bb.onclick = async () => {
      if (bb.dataset.seguro !== '1') { bb.dataset.seguro = '1'; bb.textContent = 'Tocá de nuevo para borrar'; bb.classList.add('btn-acento'); return; }
      try { await api('/api/admin/movimientos/' + mov.id, 'DELETE'); await cargar(); cerrar(); pintar(); } catch (x) { if (x.message !== 'sesion') err(x.message); }
    };
    setTimeout(() => $('#mMon').focus(), 50);
  });
}

function formCobro(r, confirmar) {
  const total = importeDe(r), cobrado = cobradoDe(r), saldo = Math.max(0, total - cobrado);
  const primero = cobrado === 0;
  modal(`<div class="cierre"><div><div class="eyebrow">${r.codigo} · ${esc(hue(r.huesped).nombre)}</div><h2>${confirmar ? 'Seña recibida' : 'Registrar un cobro'}</h2></div><button data-cerrar aria-label="Cerrar">×</button></div>
    <div class="cuenta-res"><span>Total ${total ? pesos(total) : 'sin definir'}</span><span>Cobrado ${pesos(cobrado)}</span><b>Saldo ${pesos(saldo)}</b></div>
    <div id="err"></div>
    <form id="fc2" class="datos">
      ${confirmar && !primero ? `<p class="nota ancho">Ya hay ${pesos(cobrado)} cobrados. Si la seña ya está cargada, confirmá sin cargar otro cobro.</p><div class="acciones ancho"><button class="btn btn-primario" type="button" id="cSolo">Confirmar sin cobro nuevo</button></div>` : ''}
      <div class="campo"><label for="cRub">Qué se cobró</label><select id="cRub">${confirmar ? '<option selected>Seña</option>' : `<option ${primero ? 'selected' : ''}>Seña</option><option ${!primero ? 'selected' : ''}>Saldo de estadía</option><option>Otro ingreso</option>`}</select></div>
      <div class="campo"><label for="cMon">Monto ($)</label><input id="cMon" type="number" inputmode="numeric" min="1" step="1" value="" placeholder="${!confirmar && !primero && saldo ? 'Saldo: ' + pesos(saldo) : ''}" required></div>
      <div class="campo"><label for="cMed">Medio</label><select id="cMed">${S.d.medios.map((x) => `<option>${x}</option>`).join('')}</select></div>
      <div class="campo"><label for="cFec">Fecha</label><input id="cFec" type="date" value="${S.d.hoy}"></div>
      <div class="acciones ancho"><button class="btn ${confirmar && !primero ? 'btn-linea' : 'btn-primario'}" type="submit" id="cOk">${confirmar ? (primero ? 'Registrar seña y confirmar' : 'Registrar otra seña y confirmar') : 'Registrar cobro'}</button></div>
    </form>`, () => {
    $('#fc2').onsubmit = async (e) => {
      e.preventDefault(); const b = $('#cOk'); b.disabled = true;
      try { await api(`/api/admin/reservas/${r.id}/cobro`, 'POST', { rubro: $('#cRub').value, monto: $('#cMon').value, medio: $('#cMed').value, fecha: $('#cFec').value, confirmar: !!confirmar });
        await cargar(); pintar(); abrirReserva(r.id); } catch (x) { b.disabled = false; if (x.message !== 'sesion') $('#err').innerHTML = `<div class="error">${esc(x.message)}</div>`; }
    };
    const solo = $('#cSolo'); if (solo) solo.onclick = async () => {
      solo.disabled = true;
      try { await api('/api/admin/reservas/' + r.id, 'PUT', { estado: 'confirmada' }); await cargar(); pintar(); abrirReserva(r.id); } catch (x) { solo.disabled = false; if (x.message !== 'sesion') $('#err').innerHTML = `<div class="error">${esc(x.message)}</div>`; }
    };
    setTimeout(() => $('#cMon').focus(), 50);
  });
}
function formClave() {
  modal(`<div class="cierre"><div><div class="eyebrow">Tu usuario: ${esc(S.yo.nombre)}</div><h2>Cambiar contraseña</h2></div><button data-cerrar aria-label="Cerrar">×</button></div>
    <div id="err"></div><form id="fc" class="datos"><div class="campo ancho"><label for="ca">Contraseña actual</label><input id="ca" type="password" autocomplete="current-password"></div><div class="campo ancho"><label for="cn">Contraseña nueva (mínimo 8 caracteres)</label><input id="cn" type="password" autocomplete="new-password"></div>
    <div class="acciones ancho"><button class="btn btn-primario" type="submit">Guardar</button></div></form>`, () => {
    $('#fc').onsubmit = async (e) => { e.preventDefault(); try { await api('/api/admin/clave', 'POST', { actual: $('#ca').value, nueva: $('#cn').value }); cerrar(); pintar(); } catch (x) { if (x.message !== 'sesion') $('#err').innerHTML = `<div class="error">${esc(x.message)}</div>`; } };
  });
}
inicio().catch((e) => { if (e.message !== 'sesion') $('#app').innerHTML = `<div class="login"><div class="error">No se pudo conectar con el sistema. Revisá la conexión y recargá la página.</div></div>`; });
