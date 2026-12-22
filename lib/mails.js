// Mails al huésped. Solo arma el contenido (asunto, HTML y texto plano); el envío lo hace el puente de Google.
// Lo que todavía no definió el dueño NO va: horario de llegada/salida, llaves, recomendaciones, sorpresa de bienvenida, garantía.
'use strict';
const { etiquetaDescuento } = require('./pdf');

const SITIO = process.env.SITIO_URL || 'https://cabanas-jp0rt4ls.vercel.app';
const WA = '5490000000000';
const WA_TXT = '0000 000000';
const MAPS = 'https://www.google.com/maps/dir/?api=1&destination=0,0';
const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const DIAS = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pesos = (n) => '$' + Math.round(Number(n) || 0).toLocaleString('es-AR');
const fecha = (s) => { const d = new Date(s + 'T12:00:00'); return `${DIAS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}`; };
const noches = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 864e5);
const nombrePila = (n) => String(n || '').trim().split(/\s+/)[0] || '';

// Pileta habilitada de noviembre en adelante (el dueño, 11/10). El fin de temporada todavía no está definido.
const piletaAbierta = (llegada, salida) => { const m = (s) => Number(s.slice(5, 7)); return m(llegada) >= 11 || m(salida) >= 11 || m(llegada) <= 3; };

// ---------- piezas ----------
const C = { verde: '#1F3B57', rojo: '#C4622D', oro: '#3FA0A3', hueso: '#F1F0EB', papel: '#F9F8F4', tinta: '#1C1B19', gris: '#6B665C', linea: '#E3DCCB' };
const F = "'Nunito Sans','Century Gothic',Futura,Arial,sans-serif";
const FD = "Fraunces,'Trajan Pro',Georgia,serif";

const titulo = (t) => `<tr><td style="padding:26px 32px 8px"><h2 style="margin:0;font-family:${FD};font-size:19px;color:${C.verde};letter-spacing:.04em">${t}</h2></td></tr>`;
const parrafo = (t) => `<tr><td style="padding:4px 32px 8px;font-family:${F};font-size:16px;line-height:1.6;color:${C.tinta}">${t}</td></tr>`;
const lista = (items) => `<tr><td style="padding:2px 32px 6px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${items.map((i) =>
  `<tr><td width="22" valign="top" style="padding:5px 0;color:${C.oro};font-size:15px">◆</td><td style="padding:5px 0;font-family:${F};font-size:15.5px;line-height:1.5;color:${C.tinta}">${i}</td></tr>`).join('')}</table></td></tr>`;
const boton = (txt, url, color = C.rojo) => `<a href="${url}" style="display:inline-block;background:${color};color:#fff;text-decoration:none;font-family:${F};font-weight:700;font-size:15px;padding:13px 24px;border-radius:999px;margin:4px 8px 4px 0">${txt}</a>`;
const caja = (filas) => `<tr><td style="padding:10px 32px 6px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.hueso};border-radius:12px">${filas.map(([k, v, fuerte], i) =>
  `<tr><td style="padding:${i ? 8 : 16}px 18px ${i === filas.length - 1 ? 16 : 8}px;font-family:${F};font-size:15px;color:${C.gris}">${k}</td><td align="right" style="padding:${i ? 8 : 16}px 18px ${i === filas.length - 1 ? 16 : 8}px;font-family:${F};font-size:15.5px;color:${fuerte ? C.rojo : C.tinta};font-weight:${fuerte ? 700 : 600}">${v}</td></tr>`).join('')}</table></td></tr>`;
const separador = `<tr><td style="padding:18px 32px 0"><div style="height:1px;background:${C.linea}"></div></td></tr>`;

function marco(asunto, previa, cuerpo) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(asunto)}</title></head>
<body style="margin:0;padding:0;background:${C.hueso}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(previa)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.hueso}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:${C.papel};border-radius:16px;overflow:hidden;border:1px solid ${C.linea}">
  <tr><td style="background:${C.verde};padding:22px 32px" align="left">
    <table role="presentation" cellpadding="0" cellspacing="0"><tr>
      <td width="64" valign="middle"><img src="${SITIO}/img/sello.png" width="56" height="56" alt="" style="display:block;border-radius:50%;background:#fff"></td>
      <td valign="middle" style="font-family:${FD};color:#fff;line-height:1.1"><span style="font-size:12px;letter-spacing:.18em">CABAÑAS</span><br><span style="font-size:22px;font-weight:700;letter-spacing:.04em">EJEMPLO</span><br><span style="font-family:${F};font-size:10px;letter-spacing:.24em;color:#7CC3C4">VILLA EJEMPLO · PROVINCIA EJEMPLO</span></td>
    </tr></table>
  </td></tr>
  <tr><td style="height:5px;background:linear-gradient(90deg,${C.verde} 0 33%,${C.oro} 33% 67%,${C.rojo} 67%);background-color:${C.oro}"></td></tr>
  ${cuerpo}
  <tr><td style="padding:26px 32px 30px">
    <div style="font-family:${F};font-size:15px;color:${C.tinta};line-height:1.6">Cualquier cosa, escribinos por WhatsApp al <a href="https://wa.me/${WA}" style="color:${C.verde};font-weight:700">${WA_TXT}</a>. Para todo lo del día a día nos manejamos por ahí.</div>
    <div style="font-family:${F};font-size:15px;color:${C.tinta};margin-top:14px">¡Te esperamos!<br><b style="font-family:${FD};color:${C.verde}">Cabañas Ejemplo</b></div>
  </td></tr>
  <tr><td style="background:${C.verde};padding:16px 32px;font-family:${F};font-size:12.5px;color:#CFC8B6;line-height:1.6">
    Villa Ejemplo, Provincia Ejemplo · <a href="${SITIO}" style="color:#fff">cabanas-jp0rt4ls.vercel.app</a> · <a href="https://www.instagram.com/" style="color:#fff">Instagram</a><br>
    Recibís este mail porque reservaste en Cabañas Ejemplo.
  </td></tr>
</table></td></tr></table></body></html>`;
}

// ---------- lo que tiene cada cabaña (el dueño, 11/10) ----------
function equipamiento(cab) {
  const wifi = cab.wifiRed ? `Wifi: red <b>${esc(cab.wifiRed)}</b>, clave <b>${esc(cab.wifiClave || '')}</b>` : 'Wifi propio de la cabaña (te pasamos la red y la clave al llegar)';
  return [
    'Ropa de cama',
    'Cocina con horno, heladera con freezer, pava eléctrica, vajilla y utensilios',
    'Aire acondicionado frío / calor',
    'Tele con Roku: podés entrar con tu cuenta de Netflix, Disney+, Paramount+ y otras',
    wifi,
    'Parrilla',
    'Lugar para estacionar un auto o camioneta'
  ];
}

// ---------- Mail 1: reserva confirmada (al tocar "Seña recibida: confirmar") ----------
function confirmada({ reserva: r, huesped: h, cabana: cab, cobrado = 0, linkCheckin }) {
  const n = noches(r.llegada, r.salida); const total = Number(r.importe) || 0; const saldo = Math.max(0, total - cobrado);
  const asunto = `Reserva confirmada · ${cab.nombre} · ${fecha(r.llegada)}`;
  const pileta = piletaAbierta(r.llegada, r.salida);
  const cuerpo = [
    `<tr><td style="padding:30px 32px 6px"><div style="font-family:${F};font-size:13px;letter-spacing:.2em;color:${C.oro};font-weight:700">RESERVA ${esc(r.codigo)}</div>
      <h1 style="margin:8px 0 0;font-family:${FD};font-size:28px;line-height:1.15;color:${C.verde}">¡Listo, ${esc(nombrePila(h.nombre))}! Tu reserva está confirmada</h1></td></tr>`,
    parrafo('Recibimos la seña y los días ya son tuyos. Acá te dejamos todo lo que necesitás saber para tu estadía.'),
    caja([
      ['Cabaña', `${esc(cab.nombre)} N°${cab.numero}`],
      ['Llegada', fecha(r.llegada)],
      ['Salida', fecha(r.salida)],
      ['Noches', String(n)],
      ['Personas', String(r.personas)],
      ...(total && r.descuento && r.descuento.monto > 0 ? [['Precio sin descuento', pesos(total + r.descuento.monto)], [etiquetaDescuento(r.descuento), '- ' + pesos(r.descuento.monto)]] : []),
      ...(total ? [['Total de la estadía', pesos(total)], ['Seña recibida', pesos(cobrado)], ['Saldo', pesos(saldo), true]] : [])
    ]),
    titulo('Antes de llegar'),
    lista([
      'El <b>saldo</b> se abona al llegar o antes. Escribinos por WhatsApp y de paso <b>acordamos tu hora de llegada</b>.',
      ...(linkCheckin ? [`Hacé el <b>check-in online</b> desde el celular (hora de llegada, personas y DNI). Te lleva dos minutos.`] : [])
    ]),
    `<tr><td style="padding:6px 32px 4px">${linkCheckin ? boton('Hacer el check-in', linkCheckin) : ''}${boton('Cómo llegar', MAPS, C.verde)}</td></tr>`,
    separador,
    titulo('Tu cabaña tiene'),
    lista(equipamiento(cab)),
    titulo('Qué traer'),
    lista(['<b>Toallas</b> (también para la pileta): no están incluidas', 'Leña o carbón para la parrilla']),
    separador,
    titulo('La pileta'),
    parrafo(pileta ? 'Está habilitada de <b>10 a 22 h</b>. Para cuidarla entre todos:' : 'Se habilita desde <b>noviembre</b>, de 10 a 22 h. Para cuidarla entre todos:'),
    lista(['Los chicos, siempre con un adulto', 'Nada de vidrio', 'Lavarse los pies antes de entrar', 'No dejar basura']),
    titulo('Para convivir bien'),
    lista([
      'Horario de descanso de <b>00 a 08 h</b>. Si comparten el predio con otros huéspedes, se puede charlar entre todos.',
      'No se fuma adentro de las cabañas. Afuera sí, respetando a los demás.',
      'Si venís con <b>mascota</b>, avisanos antes. Cada dueño se hace cargo de que el lugar quede en buenas condiciones y de cuidar a las otras personas.'
    ]),
    titulo('El día que te vas'),
    lista(['Llevá la basura al basurero grande', 'Dejá apagados los electrodomésticos y el aire', 'Avisanos por WhatsApp cuando salgas']),
    separador,
    titulo('Si necesitás cambiar la fecha'),
    parrafo('La seña no tiene devolución, pero <b>te ofrecemos cambiar la fecha</b>. Escribinos por WhatsApp y lo vemos.')
  ].join('\n');
  return { asunto, html: marco(asunto, `Tu reserva ${r.codigo} está confirmada. Todo lo que necesitás saber para tu estadía.`, cuerpo), texto: textoPlano(cuerpo) };
}

// ---------- Mail 2: recordatorio (2 días antes de la llegada) ----------
function recordatorio({ reserva: r, huesped: h, cabana: cab, saldo = 0, linkCheckin, checkinHecho }) {
  const asunto = `Te esperamos el ${fecha(r.llegada)} · Cabañas Ejemplo`;
  const pileta = piletaAbierta(r.llegada, r.salida);
  const cuerpo = [
    `<tr><td style="padding:30px 32px 6px"><div style="font-family:${F};font-size:13px;letter-spacing:.2em;color:${C.oro};font-weight:700">FALTAN 2 DÍAS</div>
      <h1 style="margin:8px 0 0;font-family:${FD};font-size:28px;line-height:1.15;color:${C.verde}">${esc(nombrePila(h.nombre))}, ya casi estás acá</h1></td></tr>`,
    parrafo(`Te esperamos el <b>${fecha(r.llegada)}</b> en la cabaña <b>${esc(cab.nombre.replace('Cabaña ', ''))}</b> (N°${cab.numero}). Salís el ${fecha(r.salida)}.`),
    titulo('Para que llegues tranquilo'),
    lista([
      ...(checkinHecho ? [] : ['Si todavía no lo hiciste, completá el <b>check-in online</b>: así llegás y entrás.']),
      saldo ? `Recordá el <b>saldo de ${pesos(saldo)}</b>: se abona al llegar o antes.` : 'Tu estadía ya está paga.',
      'Escribinos por WhatsApp para <b>confirmar tu hora de llegada</b>.',
      'Traé <b>toallas</b> y, si vas a hacer asado, <b>leña o carbón</b>.',
      ...(pileta ? ['La pileta está habilitada de 10 a 22 h.'] : [])
    ]),
    `<tr><td style="padding:6px 32px 4px">${!checkinHecho && linkCheckin ? boton('Hacer el check-in', linkCheckin) : ''}${boton('Cómo llegar', MAPS, C.verde)}${boton('Escribinos', `https://wa.me/${WA}`, '#1F8F4E')}</td></tr>`,
    ...(cab.wifiRed ? [separador, titulo('Wifi de tu cabaña'), parrafo(`Red <b>${esc(cab.wifiRed)}</b> · Clave <b>${esc(cab.wifiClave || '')}</b>`)] : [])
  ].join('\n');
  return { asunto, html: marco(asunto, `Te esperamos el ${fecha(r.llegada)}. Check-in, cómo llegar y qué traer.`, cuerpo), texto: textoPlano(cuerpo) };
}

function textoPlano(html) {
  return html.replace(/<br\s*\/?>/g, '\n').replace(/<\/(tr|h1|h2|div)>/g, '\n').replace(/<td width="22"[^>]*>◆<\/td>/g, '- ')
    .replace(/<a [^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g, '$2: $1').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\n\s*\n\s*\n+/g, '\n\n').trim();
}

module.exports = { confirmada, recordatorio, piletaAbierta };
