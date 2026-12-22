'use strict';
const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const fLarga = (s) => { const [y,m,d] = s.split('-'); return `${Number(d)} de ${MESES[m-1]}`; };
const token = new URLSearchParams(location.search).get('t') || '';
let R = null; const fotos = [];

async function api(url, metodo = 'GET', cuerpo) {
  const r = await fetch(url, { method: metodo, headers: cuerpo ? { 'Content-Type': 'application/json' } : {}, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'No se pudo enviar. Probá de nuevo.'); return j;
}
function achicar(file) {
  return new Promise((ok, mal) => {
    const img = new Image(); const u = URL.createObjectURL(file);
    img.onload = () => { const max = 1280; let { width: w, height: h } = img; const k = Math.min(1, max / Math.max(w, h)); w = Math.round(w * k); h = Math.round(h * k);
      const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h); URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', 0.8)); };
    img.onerror = () => { URL.revokeObjectURL(u); mal(new Error('No pudimos leer esa foto. Probá con otra.')); };
    img.src = u;
  });
}
function resumen() {
  return `<div class="res"><div><small>Reserva</small>${esc(R.codigo)}</div><div><small>Cabaña</small>${esc(R.cabana)}</div>
    <div><small>Llegada</small>${fLarga(R.llegada)}</div><div><small>Salida</small>${fLarga(R.salida)}</div></div>`;
}
function pintar() {
  const nom = esc(R.nombre.split(' ')[0]);
  if (!['confirmada', 'checkin', 'estadia'].includes(R.estado)) {
    const t = R.estado === 'pendiente' ? 'Tu reserva todavía no está confirmada. Cuando recibamos la seña, vas a poder hacer el check-in desde este mismo link.' : 'Esta reserva ya terminó o fue cancelada. Si es un error, escribinos por WhatsApp.';
    $('#app').innerHTML = `<div class="tarjeta"><h1>Hola ${nom}</h1>${resumen()}<p>${t}</p></div>`; return;
  }
  let html = '';
  if (!R.checkinHecho) {
    html += `<form class="tarjeta" id="fck" novalidate><div class="eyebrow">Check-in online</div><h1>Hola ${nom}, te esperamos</h1>${resumen()}
      <p class="nota">Completalo antes de llegar y el ingreso es mucho más rápido.</p>
      <div class="campo"><label for="hora">¿A qué hora aproximada llegan?</label><input id="hora" type="time" value="14:00" required></div>
      <div class="campo"><label for="pers">¿Cuántas personas son?</label><input id="pers" type="number" min="1" max="7" value="${R.personas}"></div>
      <div class="campo"><label for="pat">Patente del auto (si vienen en auto)</label><input id="pat" placeholder="AB 123 CD" autocapitalize="characters"></div>
      <div class="campo"><label>Fotos de los DNI (frente y dorso de cada adulto)</label>
        <label class="subir" for="arch">+ Agregar fotos</label><input id="arch" type="file" accept="image/*" multiple hidden>
        <div class="fotos" id="fotos"></div></div>
      <div class="campo"><label for="com">¿Algo más que tengamos que saber? (opcional)</label><textarea id="com"></textarea></div>
      <div class="privacidad"><b>Aviso de privacidad.</b> Los datos y las fotos de los DNI los usamos solo para registrar el ingreso a las cabañas. Los guardan únicamente los responsables de Cabañas Ejemplo, no se comparten con nadie y podés pedir que los borremos cuando termine tu estadía (Ley 25.326 de Protección de Datos Personales).</div>
      <label class="check"><input type="checkbox" id="acepta"> Leí el aviso y acepto que guarden estos datos para mi estadía.</label>
      <div id="err"></div><button class="btn btn-acento" type="submit" id="env">Enviar check-in</button></form>`;
  } else {
    const c = R.checkin || {};
    html += `<div class="tarjeta"><div class="hecho"><span>✓</span><h2>Check-in completo</h2></div>${resumen()}<p class="nota">Llegada a las ${esc(c.horaLlegada)} · ${c.personas} personas${c.patente ? ' · patente ' + esc(c.patente) : ''}. ¡Gracias ${nom}!</p></div>`;
  }
  if (R.checkinHecho || R.estado === 'estadia') {
    html += R.checkoutHecho
      ? `<div class="tarjeta"><div class="hecho"><span>✓</span><h2>Ya nos avisaste tu salida</h2></div><p class="nota">¡Gracias por elegirnos! Buen regreso.</p></div>`
      : `<form class="tarjeta" id="fco" novalidate><div class="eyebrow">Durante la estadía</div><h2>Avisar mi salida</h2>
        <p class="nota">Tu salida es el ${fLarga(R.salida)}. Avisanos a qué hora dejan la cabaña.</p>
        <div class="campo"><label for="hs">Hora de salida</label><input id="hs" type="time" value="10:00"></div>
        <div class="campo"><label for="cs">Comentario (opcional)</label><textarea id="cs" placeholder="Dejamos la llave en…"></textarea></div>
        <div id="errS"></div><button class="btn btn-primario" type="submit">Avisar salida</button></form>`;
  }
  $('#app').innerHTML = html;
  const fck = $('#fck');
  if (fck) {
    $('#arch').onchange = async (e) => {
      for (const f of e.target.files) { if (fotos.length >= 8) { $('#err').innerHTML = '<div class="error">Podés subir hasta 8 fotos.</div>'; break; } try { fotos.push(await achicar(f)); } catch (x) { $('#err').innerHTML = `<div class="error">${esc(x.message)}</div>`; } }
      e.target.value = ''; verFotos();
    };
    fck.onsubmit = async (e) => {
      e.preventDefault(); const b = $('#env'); b.disabled = true; b.textContent = 'Enviando…'; $('#err').innerHTML = '';
      try { const j = await api('/api/checkin/' + token, 'POST', { horaLlegada: $('#hora').value, personas: $('#pers').value, patente: $('#pat').value, comentario: $('#com').value, acepta: $('#acepta').checked, dni: fotos });
        R = j.reserva; pintar(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
      catch (x) { $('#err').innerHTML = `<div class="error">${esc(x.message)}</div>`; b.disabled = false; b.textContent = 'Enviar check-in'; }
    };
    verFotos();
  }
  const fco = $('#fco');
  if (fco) fco.onsubmit = async (e) => {
    e.preventDefault();
    try { const j = await api('/api/checkout/' + token, 'POST', { hora: $('#hs').value, comentario: $('#cs').value }); R = j.reserva; pintar(); }
    catch (x) { $('#errS').innerHTML = `<div class="error">${esc(x.message)}</div>`; }
  };
}
function verFotos() {
  const c = $('#fotos'); if (!c) return;
  c.innerHTML = fotos.map((f, i) => `<figure><img src="${f}" alt="Foto ${i + 1}"><button type="button" data-i="${i}" aria-label="Quitar foto ${i + 1}">×</button></figure>`).join('');
  c.querySelectorAll('[data-i]').forEach((b) => b.onclick = () => { fotos.splice(Number(b.dataset.i), 1); verFotos(); });
}
(async () => {
  if (!/^[a-f0-9]{32}$/.test(token)) { $('#app').innerHTML = '<div class="tarjeta"><p class="error">El link no es válido. Pedinos uno nuevo por WhatsApp.</p></div>'; return; }
  try { R = (await api('/api/checkin/' + token)).reserva; pintar(); }
  catch (x) { $('#app').innerHTML = `<div class="tarjeta"><p class="error">${esc(x.message)}</p></div>`; }
})();
