'use strict';
const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const fmt = (s) => { const [y,m,d] = s.split('-'); return `${Number(d)} de ${MESES[m-1].toLowerCase()}`; };
const pesos = (n) => '$' + Math.round(n).toLocaleString('es-AR');
const nochesEntre = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 864e5);
const sumar = (s, n) => { const d = new Date(s + 'T12:00'); d.setDate(d.getDate() + n); return iso(d); };
const S = { cabanas: [], fotos: [], cab: null, dias: {}, hoy: iso(new Date()), base: null, ini: null, fin: null, wa: '' };
const icono = (id) => `<svg class="ico"><use href="#${id}"/></svg>`;
$('#anio').textContent = new Date().getFullYear();

async function api(url, opts) {
  const r = await fetch(url, opts); const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'No se pudo conectar. Probá de nuevo.');
  return j;
}
const fotosDe = (n) => S.fotos.filter((f) => f.cabana === n);
const nombreCorto = (c) => c.nombre.replace('Cabaña ', '');

// ---------- Menú ----------
$('#hamb').onclick = () => { const a = $('#menu').classList.toggle('abierto'); $('#hamb').setAttribute('aria-expanded', String(a)); };
$$('#menu a').forEach((a) => a.addEventListener('click', () => { $('#menu').classList.remove('abierto'); $('#hamb').setAttribute('aria-expanded', 'false'); }));
const secciones = ['inicio','cabanas','predio','galeria','ubicacion'].map((id) => document.getElementById(id));

// ---------- Tarjetas de las cabañas ----------
function pintarTarjetas() {
  $('#tarjetas').innerHTML = S.cabanas.map((c) => {
    const fs = fotosDe(c.numero); const f = fs[0];
    return `<article class="tarjeta aparece">
      <button class="foto" data-cab="${c.numero}" aria-label="Ver las ${fs.length} fotos de ${esc(c.nombre)}">${f ? `<img src="${esc(f.archivo)}" alt="${esc(f.texto)}" loading="lazy">` : ''}
        <span class="cap">${icono('i-gente')}Hasta ${c.capacidad}${c.extra ? ` + ${c.extra}` : ''} personas</span>${fs.length ? `<span class="nfotos">${fs.length} fotos</span>` : ''}</button>
      <div class="cuerpo">
        <span class="num">CABAÑA N°${c.numero}</span>
        <h3>${esc(nombreCorto(c))}</h3>
        <p class="camas">${esc(c.camas)}${c.numero === 2 ? '. Dos plantas.' : ''}</p>
        <div class="equipo"><span>${icono('i-olla')}Cocina equipada</span><span>${icono('i-ducha')}Baño completo</span><span>${icono('i-parrilla')}Galería con parrilla</span></div>
        <div class="pie"><button class="btn btn-linea" data-vercab="${c.numero}">Ver fotos</button><button class="btn btn-acento" data-reservar="${c.numero}">Ver días libres</button></div>
      </div>
    </article>`;
  }).join('');
  $$('[data-vercab]').forEach((b) => b.onclick = () => b.closest('.tarjeta').querySelector('.foto').click());
  $$('.tarjeta .foto').forEach((b) => b.onclick = () => { const n = Number(b.dataset.cab); const c = S.cabanas.find((x) => x.numero === n); abrirVisor(fotosDe(n), 0, c ? `${c.nombre} N°${n}` : ''); });
  $$('[data-reservar]').forEach((b) => b.onclick = () => elegirCabana(Number(b.dataset.reservar), true));
  observar();
}

// ---------- Galería ----------
const G = { filtro: 9, todas: false };
function pintarGaleria() {
  const ops = [[9, 'Todas'], [0, 'El predio'], ...S.cabanas.map((c) => [c.numero, nombreCorto(c)])];
  $('#filtros').innerHTML = ops.map(([n, t]) => `<button data-f="${n}" aria-pressed="${G.filtro === n}">${esc(t)}</button>`).join('');
  $$('#filtros button').forEach((b) => b.onclick = () => { G.filtro = Number(b.dataset.f); G.todas = false; pintarGaleria(); });
  const lista = G.filtro === 9 ? S.fotos : fotosDe(G.filtro);
  const ver = G.todas ? lista : lista.slice(0, 9);
  $('#grillaFotos').innerHTML = ver.map((f, i) => `<button data-i="${i}" data-t="${esc(f.texto)}" aria-label="Ampliar: ${esc(f.texto)}"><img src="${esc(i === 0 ? f.archivo : f.chica)}" alt="${esc(f.texto)}" loading="lazy"></button>`).join('');
  $$('#grillaFotos button').forEach((b) => b.onclick = () => abrirVisor(lista, Number(b.dataset.i), G.filtro === 9 ? 'Cabañas Ejemplo' : G.filtro === 0 ? 'El predio' : `Cabaña ${nombreCorto(S.cabanas.find((c) => c.numero === G.filtro))}`));
  $('#verTodas').hidden = G.todas || lista.length <= 9;
  $('#verTodas').textContent = `Ver las ${lista.length} fotos`;
}
$('#verTodas').onclick = () => { G.todas = true; pintarGaleria(); };

// ---------- Visor de fotos ----------
const V = { lista: [], i: 0 };
function abrirVisor(lista, i, titulo) {
  if (!lista.length) return;
  V.lista = lista; V.i = i; $('#vTitulo').textContent = titulo || '';
  mostrarFoto(); $('#visor').showModal();
}
function mostrarFoto() {
  const f = V.lista[V.i]; $('#vImg').src = f.archivo; $('#vImg').alt = f.texto;
  const c = S.cabanas.find((x) => x.numero === f.cabana);
  $('#vTexto').textContent = (c && !$('#vTitulo').textContent.includes(nombreCorto(c)) ? nombreCorto(c) + ' · ' : '') + f.texto;
  $('#vCuenta').textContent = `${V.i + 1} de ${V.lista.length}`;
  const sig = V.lista[(V.i + 1) % V.lista.length]; if (sig) new Image().src = sig.archivo;
}
const mover = (d) => { V.i = (V.i + d + V.lista.length) % V.lista.length; mostrarFoto(); };
$('#vAnt').onclick = () => mover(-1); $('#vSig').onclick = () => mover(1); $('#vCerrar').onclick = () => $('#visor').close();
$('#visor').addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') mover(-1); if (e.key === 'ArrowRight') mover(1); });
$('#visor').addEventListener('click', (e) => { if (e.target.id === 'vFoto') $('#visor').close(); });
let vx = null;
$('#vFoto').addEventListener('touchstart', (e) => { vx = e.touches[0].clientX; }, { passive: true });
$('#vFoto').addEventListener('touchend', (e) => { if (vx === null) return; const dx = e.changedTouches[0].clientX - vx; vx = null; if (Math.abs(dx) > 50) mover(dx < 0 ? 1 : -1); });

// ---------- Buscador de la portada (usa la misma disponibilidad que el calendario) ----------
function prepararBuscador() {
  const h = S.hoy; $('#bLlegada').min = h; $('#bSalida').min = sumar(h, 1);
  $('#bLlegada').addEventListener('change', () => { const l = $('#bLlegada').value; if (!l) return; $('#bSalida').min = sumar(l, 1); if (!$('#bSalida').value || $('#bSalida').value <= l) $('#bSalida').value = sumar(l, 1); });
  const max = Math.max(...S.cabanas.map((c) => c.capacidad + c.extra));
  $('#bPersonas').innerHTML = Array.from({ length: max }, (_, i) => `<option value="${i + 1}">${i + 1} ${i ? 'huéspedes' : 'huésped'}</option>`).join('');
  $('#bPersonas').value = '2';
}
// La noche del día de salida queda para limpiar, así que también tiene que estar libre (f <= b)
const ocupadoEntre = (dias, a, b) => { for (let f = a; f <= b; f = sumar(f, 1)) if (dias[f]) return dias[f]; return null; };
$('#fBuscar').onsubmit = async (e) => {
  e.preventDefault(); const box = $('#resultados');
  const l = $('#bLlegada').value, s = $('#bSalida').value, p = Number($('#bPersonas').value);
  if (!l || !s) { box.innerHTML = '<div class="aviso">Elegí el día de llegada y el de salida.</div>'; return; }
  if (l < S.hoy) { box.innerHTML = '<div class="aviso">La llegada no puede ser un día que ya pasó.</div>'; return; }
  if (s <= l) { box.innerHTML = '<div class="aviso">La salida tiene que ser después de la llegada.</div>'; return; }
  box.innerHTML = '<div class="aviso nota">Buscando…</div>';
  try {
    const disp = await Promise.all(S.cabanas.map((c) => api('/api/disponibilidad?cabana=' + c.id)));
    const n = nochesEntre(l, s);
    const filas = S.cabanas.map((c, k) => {
      const f = fotosDe(c.numero)[0]; const entra = p <= c.capacidad + c.extra; const choque = ocupadoEntre(disp[k].dias, l, s);
      const ok = entra && !choque;
      const estado = !entra ? `Hasta ${c.capacidad + c.extra} personas` : choque ? 'No está libre en esas fechas' : (c.precio ? `${n} ${n === 1 ? 'noche' : 'noches'} · ${pesos(n * c.precio)} en total` : `${n} ${n === 1 ? 'noche' : 'noches'}`);
      return { ok, html: `<div class="res${ok ? '' : ' no'}">${f ? `<img src="${esc(f.chica)}" alt="">` : '<span></span>'}
        <div class="t"><b>${esc(nombreCorto(c))}</b><span>N°${c.numero} · del ${fmt(l)} al ${fmt(s)}</span><em>${esc(estado)}</em></div>
        ${ok ? `<button class="btn btn-acento" data-tomar="${c.id}">Reservar esta</button>` : '<span class="nota">Probá otras fechas</span>'}</div>` };
    });
    filas.sort((a, b) => b.ok - a.ok);
    const libres = filas.filter((x) => x.ok).length;
    box.innerHTML = `<div class="aviso">${libres ? `<b>${libres} ${libres === 1 ? 'cabaña libre' : 'cabañas libres'}</b> para ${p} ${p === 1 ? 'persona' : 'personas'}, del ${fmt(l)} al ${fmt(s)}.` : 'No hay cabañas libres en esas fechas. Probá moviendo un día o escribinos por WhatsApp.'}</div>` + filas.map((x) => x.html).join('');
    $$('[data-tomar]').forEach((b) => b.onclick = () => tomar(Number(b.dataset.tomar), l, s, p));
  } catch (x) { box.innerHTML = `<div class="error">${esc(x.message)}</div>`; }
};
async function tomar(id, l, s, p) { // pasa la búsqueda al flujo de reserva de siempre
  await elegirCabana(id, false, true);
  S.ini = l; S.fin = s; const d = new Date(l + 'T12:00'); S.base = new Date(d.getFullYear(), d.getMonth(), 1);
  pintar(); abrirDatos(p);
}

// ---------- Reserva (misma lógica que la web actual) ----------
async function inicio() {
  const [j, fotos] = await Promise.all([api('/api/cabanas'), fetch('fotos/fotos.json').then((r) => r.ok ? r.json() : []).catch(() => [])]);
  S.cabanas = j.cabanas; S.wa = j.whatsapp; S.fotos = Array.isArray(fotos) ? fotos : [];
  pintarTarjetas(); pintarGaleria(); prepararBuscador();
  $('#elegirCab').innerHTML = S.cabanas.map((c) => { const f = fotosDe(c.numero)[0];
    return `<button class="cab" aria-pressed="false" data-id="${c.id}">${f ? `<img src="${esc(f.chica)}" alt="" loading="lazy">` : '<span></span>'}
      <span class="t"><b>${esc(nombreCorto(c))}</b><span>N°${c.numero} · hasta ${c.capacidad}${c.extra ? ` (+${c.extra})` : ''} personas</span></span></button>`; }).join('');
  $$('.cab').forEach((b) => b.onclick = () => elegirCabana(Number(b.dataset.id)));
}

async function elegirCabana(id, desdeFicha, sinScroll) {
  S.cab = S.cabanas.find((c) => c.id === id); S.ini = S.fin = null;
  $$('.cab').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.id) === id)));
  $('#form').hidden = true; $('#listo').hidden = true; $('#bloqueCal').hidden = false;
  const h = new Date(); S.base = new Date(h.getFullYear(), h.getMonth(), 1);
  await cargarDias(); pintar();
  if (!sinScroll) (desdeFicha ? $('#reservar') : $('#bloqueCal')).scrollIntoView({ behavior: 'smooth', block: 'start' });
}
async function cargarDias() { const j = await api('/api/disponibilidad?cabana=' + S.cab.id); S.dias = j.dias; S.hoy = j.hoy; }

function cuenta() {
  const n = nochesEntre(S.ini, S.fin);
  return { n, total: S.cab.precio ? n * S.cab.precio : 0,
    html: `<span><b>${esc(S.cab.nombre)} N°${S.cab.numero}</b> · del ${fmt(S.ini)} al ${fmt(S.fin)}</span>` +
      (S.cab.precio ? `<span>${n} ${n === 1 ? 'noche' : 'noches'} × ${pesos(S.cab.precio)} = <b>${pesos(n * S.cab.precio)}</b></span>` : `<span>${n} ${n === 1 ? 'noche' : 'noches'}</span>`) };
}
function limiteSalida() {
  if (!S.ini) return null;
  // Última salida posible: el día anterior al próximo ocupado (la noche de salida es para limpiar)
  const d = new Date(S.ini + 'T12:00'); for (let i = 0; i < 400; i++) { d.setDate(d.getDate() + 1); if (S.dias[iso(d)]) { d.setDate(d.getDate() - 1); return iso(d); } }
  return null;
}
function pintar() {
  const lim = limiteSalida(); const cont = $('#meses'); let html = '';
  for (let k = 0; k < 2; k++) {
    const m0 = new Date(S.base.getFullYear(), S.base.getMonth() + k, 1);
    html += `<div class="mes"><h4>${MESES[m0.getMonth()]} ${m0.getFullYear()}</h4><div class="grilla">` + ['L','M','M','J','V','S','D'].map((x) => `<div class="dow">${x}</div>`).join('');
    const vacios = (m0.getDay() + 6) % 7; for (let i = 0; i < vacios; i++) html += '<span></span>';
    const dias = new Date(m0.getFullYear(), m0.getMonth() + 1, 0).getDate();
    for (let d = 1; d <= dias; d++) {
      const f = iso(new Date(m0.getFullYear(), m0.getMonth(), d)); const est = S.dias[f]; let cl = 'dia', dis = false, et = 'disponible';
      if (f < S.hoy) { cl += ' pasado'; dis = true; et = 'pasado'; }
      else if (S.ini && !S.fin) {
        if (f === S.ini) cl += ' sel';
        else if (f < S.ini || (lim && f > lim)) { cl += est ? (est === 'espera' ? ' espera' : ' ocupado') : ' fuera'; dis = true; et = 'no disponible'; }
      } else {
        if (est === 'espera') { cl += ' espera'; dis = true; et = 'en espera'; }
        else if (est) { cl += ' ocupado'; dis = true; et = 'reservado'; }
        else if (!S.ini && S.dias[sumar(f, 1)]) { cl += ' ocupado'; dis = true; et = 'sin lugar (el día siguiente está ocupado)'; }
        if (S.ini && S.fin && f >= S.ini && f <= S.fin) cl += (f === S.ini || f === S.fin) ? ' sel' : ' rango';
      }
      html += `<button class="${cl}" data-f="${f}" ${dis ? 'disabled' : ''} aria-label="${d} de ${MESES[m0.getMonth()]}, ${et}">${d}</button>`;
    }
    html += '</div></div>';
  }
  cont.innerHTML = html;
  cont.querySelectorAll('.dia:not([disabled])').forEach((b) => b.onclick = () => tocar(b.dataset.f));
  const h = new Date(); $('#ant').disabled = S.base <= new Date(h.getFullYear(), h.getMonth(), 1);
  const r = $('#resumen'), seguir = $('#seguir');
  if (!S.ini) { $('#ayuda').textContent = 'Tocá el día de llegada'; r.textContent = 'Todavía no elegiste fechas.'; seguir.disabled = true; $('#limpiar').hidden = true; }
  else if (!S.fin) { $('#ayuda').textContent = 'Ahora tocá el día de salida'; r.textContent = `Llegada: ${fmt(S.ini)}. Elegí el día de salida.`; seguir.disabled = true; $('#limpiar').hidden = false; }
  else {
    const c = cuenta();
    $('#ayuda').textContent = 'Fechas elegidas';
    r.innerHTML = `<span><b>${esc(S.cab.nombre)} N°${S.cab.numero}</b> · del ${fmt(S.ini)} al ${fmt(S.fin)} · ${c.n} ${c.n === 1 ? 'noche' : 'noches'}</span>` +
      (c.total ? `<span class="total">${pesos(c.total)}</span><span class="nota">${c.n} × ${pesos(S.cab.precio)} por noche</span>` : '');
    seguir.disabled = false; $('#limpiar').hidden = false;
  }
}
function tocar(f) {
  if (!S.ini || S.fin) { if (S.dias[f] || S.dias[sumar(f, 1)]) return; S.ini = f; S.fin = null; } // hace falta al menos una noche + la de limpieza
  else if (f === S.ini) { S.ini = null; }
  else S.fin = f;
  pintar();
}
$('#ant').onclick = () => { S.base = new Date(S.base.getFullYear(), S.base.getMonth() - 1, 1); pintar(); };
$('#sig').onclick = () => { S.base = new Date(S.base.getFullYear(), S.base.getMonth() + 1, 1); pintar(); };
$('#limpiar').onclick = () => { S.ini = S.fin = null; $('#form').hidden = true; pintar(); };
let x0 = null; const mz = $('#meses');
mz.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
mz.addEventListener('touchend', (e) => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 60) (dx < 0 ? $('#sig') : $('#ant')).click(); });

function abrirDatos(personas) {
  const max = S.cab.capacidad + S.cab.extra; const sel = $('#personas');
  sel.innerHTML = Array.from({ length: max }, (_, i) => `<option value="${i + 1}">${i + 1} ${i ? 'personas' : 'persona'}${i + 1 > S.cab.capacidad ? ' (con sillón cama)' : ''}</option>`).join('');
  sel.value = String(Math.min(personas || 2, max));
  $('#cuenta').innerHTML = cuenta().html;
  $('#form').hidden = false; $('#form').scrollIntoView({ behavior: 'smooth', block: 'start' }); setTimeout(() => $('#nombre').focus({ preventScroll: true }), 500);
}
$('#seguir').onclick = () => abrirDatos(2);
$('#form').onsubmit = async (e) => {
  e.preventDefault(); const err = $('#errForm'); err.hidden = true; const btn = $('#enviar'); btn.disabled = true; btn.textContent = 'Enviando…';
  try {
    const j = await api('/api/solicitud', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      cabana: S.cab.id, llegada: S.ini, salida: S.fin, nombre: $('#nombre').value, telefono: $('#telefono').value,
      personas: $('#personas').value, email: $('#email').value, mensaje: $('#mensaje').value, sitio: $('#sitio').value }) });
    $('#codigo').textContent = 'Tu código: ' + j.codigo;
    $('#cuentaListo').innerHTML = cuenta().html;
    const v = new Date(j.vence); $('#venceTxt').textContent = `Los días quedan apartados hasta el ${v.toLocaleDateString('es-AR')} a las ${v.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })} h.`;
    $('#waListo').href = j.whatsapp;
    if (j.demo) {   // demo pública: el pedido se validó pero no se guardó ni se envía
      $('#codigo').textContent = 'Pedido de ejemplo: en la demo no se guarda ni se envía nada.';
      $('#waListo').hidden = true;
    }
    $('#form').hidden = true; $('#bloqueCal').hidden = true; $('#listo').hidden = false; $('#listo').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (x) {
    err.innerHTML = `<div class="error">${esc(x.message)}</div>`; err.hidden = false;
    if (/acaba de pedir/.test(x.message)) { await cargarDias(); S.ini = S.fin = null; pintar(); }
  } finally { btn.disabled = false; btn.textContent = 'Pedir la reserva'; }
};
$('#otra').onclick = () => { $('#listo').hidden = true; $('#form').reset(); $$('.cab').forEach((b) => b.setAttribute('aria-pressed', 'false')); $('#reservar').scrollIntoView({ behavior: 'smooth' }); };

// ---------- Botón fijo (celular): aparece pasada la portada, se esconde en Reservar y al escribir ----------
const vis = { portada: true, reservar: false, buscar: true }; let escribiendo = false;
const actualizarFijo = () => $('#fijo').classList.toggle('ver', !vis.portada && !vis.reservar && !vis.buscar && !escribiendo);
$('#inicio').dataset.v = 'portada'; $('#reservar').dataset.v = 'reservar'; $('#buscar').dataset.v = 'buscar';
const obsFijo = new IntersectionObserver((es) => { es.forEach((e) => { vis[e.target.dataset.v] = e.isIntersecting; }); actualizarFijo(); });
['inicio', 'reservar', 'buscar'].forEach((id) => obsFijo.observe(document.getElementById(id)));
document.addEventListener('focusin', (e) => { if (e.target.matches('input,select,textarea')) { escribiendo = true; actualizarFijo(); } });
document.addEventListener('focusout', () => { escribiendo = false; actualizarFijo(); });

// ---------- Menú activo y aparición suave ----------
const obsMenu = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) $$('#menu a').forEach((a) => a.classList.toggle('activo', a.getAttribute('href') === '#' + e.target.id)); }), { rootMargin: '-45% 0px -50% 0px' });
secciones.forEach((s) => s && obsMenu.observe(s));
const obsAp = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('visto'); obsAp.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' }) : null;
function observar() { $$('.aparece:not(.visto)').forEach((el) => obsAp ? obsAp.observe(el) : el.classList.add('visto')); }
observar();

// ---------- Portada con fotos que pasan ----------
(function () {
  const sl = [...document.querySelectorAll('.slide')]; const pts = $('#puntos'); let i = 0, t = null;
  const movil = matchMedia('(max-width: 760px)').matches, quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const src = (el) => `url(fotos/${el.dataset.f}${movil ? '-m' : ''}.jpg)`;
  sl[0].style.backgroundImage = src(sl[0]);
  sl.forEach((el, k) => { const b = document.createElement('button'); b.setAttribute('aria-label', 'Ver foto ' + (k + 1) + ': ' + el.dataset.t); b.onclick = () => { ir(k); arrancar(); }; pts.appendChild(b); });
  const botones = [...pts.querySelectorAll('button')];
  function ir(k) {
    const n = sl[k]; if (!n.style.backgroundImage) n.style.backgroundImage = src(n);
    sl.forEach((el, j) => { el.classList.toggle('on', j === k); if (j !== k) el.classList.remove('mueve'); });
    void n.offsetWidth; if (!quieto) n.classList.add('mueve');
    botones.forEach((b, j) => b.setAttribute('aria-current', String(j === k)));
    $('#slideTxt').textContent = n.dataset.t; i = k;
    const sig = sl[(k + 1) % sl.length]; if (!sig.style.backgroundImage) { const im = new Image(); im.src = `fotos/${sig.dataset.f}${movil ? '-m' : ''}.jpg`; im.onload = () => { sig.style.backgroundImage = src(sig); }; }
  }
  function arrancar() { clearInterval(t); t = setInterval(() => { if (!document.hidden) ir((i + 1) % sl.length); }, 6000); }
  ir(0); arrancar();
})();

inicio().catch((e) => { $('#tarjetas').innerHTML = `<div class="error">${esc(e.message)}</div>`; });
