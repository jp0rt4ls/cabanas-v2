// PDF de confirmación de reserva, armado a mano (sin dependencias): una hoja A4 con la marca de Cabañas Ejemplo.
// Fuentes estándar del PDF (Helvetica y Times) con codificación WinAnsi, así salen bien los acentos y la ñ.
'use strict';
const logo = require('./pdf-logo');

const A4 = { w: 595.28, h: 841.89 };
const COL = { verde: [0.137, 0.271, 0.165], rojo: [0.659, 0.137, 0.169], oro: [0.769, 0.604, 0.173], hueso: [0.957, 0.937, 0.894],
  tinta: [0.11, 0.106, 0.098], gris: [0.42, 0.4, 0.36], linea: [0.89, 0.863, 0.796], blanco: [1, 1, 1] };
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const fechaLarga = (s) => { const d = new Date(s + 'T12:00:00'); return `${DIAS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`; };
const fechaCorta = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
const pesos = (n) => '$' + Math.round(Number(n) || 0).toLocaleString('es-AR');

// Texto → bytes WinAnsi, escapado para un string literal de PDF
const WIN = { '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97 };
function lit(s) {
  let out = '';
  for (const ch of String(s ?? '').replace(/→/g, '>').normalize('NFC')) {
    let c = WIN[ch] ?? ch.codePointAt(0);
    if (c > 255) c = 0x3f; // "?"
    if (c === 0x28 || c === 0x29 || c === 0x5c) out += '\\' + String.fromCharCode(c);
    else if (c < 32 || c > 126) out += '\\' + c.toString(8).padStart(3, '0');
    else out += String.fromCharCode(c);
  }
  return '(' + out + ')';
}
// Ancho aproximado (Helvetica). Exacto para números y signos de plata, que es lo que se alinea a la derecha.
const ANCHO = { ' ': 278, '.': 278, ',': 278, '$': 556, '-': 333, ':': 278, '(': 333, ')': 333, '/': 278, '·': 278 };
const ancho = (s, tam, negrita) => [...String(s)].reduce((a, ch) => a + (/[0-9]/.test(ch) ? 556 : ANCHO[ch] ?? (/[A-ZÁÉÍÓÚÑ]/.test(ch) ? 680 : /[il]/.test(ch) ? 240 : /[mw]/.test(ch) ? 840 : 540) * (negrita ? 1.06 : 1)), 0) * tam / 1000;

function lienzo() {
  const ops = [];
  const color = (c, trazo) => `${c.map((v) => v.toFixed(3)).join(' ')} ${trazo ? 'RG' : 'rg'}`;
  return {
    ops,
    rect(x, y, w, h, c) { ops.push(`${color(c)} ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`); },
    linea(x1, y1, x2, y2, c, g = 0.8) { ops.push(`${color(c, true)} ${g} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`); },
    texto(x, y, s, { f = 'F1', tam = 11, c = COL.tinta, der = false, esp = 0 } = {}) {
      const xx = der ? x - ancho(s, tam, f === 'F2') : x;
      ops.push(`BT /${f} ${tam} Tf ${color(c)} ${esp ? esp + ' Tc ' : ''}${xx.toFixed(2)} ${y.toFixed(2)} Td ${lit(s)} Tj ${esp ? '0 Tc ' : ''}ET`);
    },
    imagen(x, y, w, h) { ops.push(`q ${w} 0 0 ${h} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im1 Do Q`); }
  };
}
// Corta un párrafo en renglones que entren en "max" puntos
function renglones(s, tam, max) {
  const out = []; let r = '';
  for (const p of String(s).split(/\s+/)) { const t = r ? r + ' ' + p : p; if (ancho(t, tam) > max && r) { out.push(r); r = p; } else r = t; }
  if (r) out.push(r);
  return out;
}

function armarPdf(ops) {
  const img = Buffer.from(logo.base64, 'base64');
  const contenido = Buffer.from(ops.join('\n'), 'latin1');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4.w} ${A4.h}] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R /F3 7 0 R >> /XObject << /Im1 8 0 R >> >> >>`,
    [`<< /Length ${contenido.length} >>\nstream\n`, contenido, '\nendstream'],
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>',
    [`<< /Type /XObject /Subtype /Image /Width ${logo.ancho} /Height ${logo.alto} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.length} >>\nstream\n`, img, '\nendstream']
  ];
  const partes = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')]; const offs = []; let largo = partes[0].length;
  objs.forEach((o, i) => {
    const trozos = [`${i + 1} 0 obj\n`, ...(Array.isArray(o) ? o : [o]), '\nendobj\n'].map((t) => (Buffer.isBuffer(t) ? t : Buffer.from(t, 'latin1')));
    offs.push(largo); trozos.forEach((t) => { partes.push(t); largo += t.length; });
  });
  const xref = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}` +
    `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info << /Title (Confirmacion de reserva) /Producer (Cabanas Ejemplo) >> >>\nstartxref\n${largo}\n%%EOF\n`;
  partes.push(Buffer.from(xref, 'latin1'));
  return Buffer.concat(partes);
}

// datos: { estadias:[{ reserva, cabana:{nombre,numero} }], huesped:{nombre,telefono,email}, cobros:[{fecha,medio,monto,rubro,codigo}], emitida:'YYYY-MM-DD' }
// Una sola estadía: ficha completa. Varias (un huésped que reservó más de una cabaña): tabla con todas y la plata sumada.
// "Descuento 10%", "Descuento", "Precio especial: $120.000 por noche" (sin el motivo, que es interno)
function etiquetaDescuento(d) {
  if (!d) return 'Descuentos';
  return d.modo === 'porcentaje' ? `Descuento ${d.valor}%` : d.modo === 'noche' ? `Precio especial: ${pesos(d.valor)} por noche` : 'Descuento';
}
function confirmacion({ estadias, huesped: h, cobros, emitida }) {
  const L = lienzo(); const M = 48; const W = A4.w - 2 * M;
  const varias = estadias.length > 1;
  const total = estadias.reduce((a, e) => a + (Number(e.reserva.importe) || 0), 0); const cobrado = cobros.reduce((a, x) => a + x.monto, 0); const saldo = Math.max(0, total - cobrado);
  const nochesDe = (r) => Math.round((new Date(r.salida + 'T12:00') - new Date(r.llegada + 'T12:00')) / 864e5);
  const r = estadias[0].reserva, c = estadias[0].cabana, noches = nochesDe(r);

  // Cabecera verde con sello y marca
  L.rect(0, A4.h - 120, A4.w, 120, COL.verde);
  L.imagen(M, A4.h - 104, 88, 88);
  L.texto(M + 104, A4.h - 50, 'CABAÑAS', { f: 'F3', tam: 12, c: COL.blanco, esp: 2 });
  L.texto(M + 104, A4.h - 76, 'EJEMPLO', { f: 'F3', tam: 26, c: COL.blanco, esp: 1 });
  L.texto(M + 104, A4.h - 94, 'VILLA EJEMPLO · PROVINCIA EJEMPLO', { f: 'F1', tam: 8.5, c: COL.oro, esp: 2 });
  L.texto(A4.w - M, A4.h - 56, varias ? 'CONFIRMACIÓN DE RESERVAS' : 'CONFIRMACIÓN DE RESERVA', { f: 'F2', tam: 9, c: COL.oro, der: true });
  L.texto(A4.w - M, A4.h - 80, varias ? `${estadias.length} cabañas` : r.codigo, { f: 'F3', tam: 22, c: COL.blanco, der: true });
  // Filete verde-oro-rojo
  L.rect(0, A4.h - 126, A4.w / 3, 6, COL.verde); L.rect(A4.w / 3, A4.h - 126, A4.w / 3, 6, COL.oro); L.rect(2 * A4.w / 3, A4.h - 126, A4.w / 3, 6, COL.rojo);

  let y = A4.h - 182;
  L.texto(M, y, varias ? 'Reservas confirmadas' : 'Reserva confirmada', { f: 'F3', tam: 24, c: COL.verde });
  // Sello "seña recibida": que se vea de un vistazo que la seña está paga
  { const senas = cobros.filter((x) => x.rubro === 'Seña'); const base = senas.length ? senas : cobros;
    const monto = base.reduce((a, x) => a + x.monto, 0); const ult = base[base.length - 1];
    const bw = 178, bx = A4.w - M - bw, by = y - 8;
    L.rect(bx, by, bw, 46, COL.verde); L.rect(bx, by, 5, 46, COL.oro);
    L.texto(bx + 16, by + 28, senas.length ? 'SEÑA RECIBIDA' : 'PAGO RECIBIDO', { f: 'F2', tam: 10, c: COL.oro, esp: 1.5 });
    L.texto(bx + 16, by + 11, `${pesos(monto)}  ·  ${fechaCorta(ult.fecha)}`, { f: 'F2', tam: 12, c: COL.blanco }); }
  y -= 24; L.texto(M, y, `Emitida el ${fechaLarga(emitida)}. Recibimos la seña y los días quedan reservados para vos.`, { tam: 10, c: COL.gris });
  const filaDato = (x, yy, k, v) => { L.texto(x, yy, k, { tam: 9, c: COL.gris }); L.texto(x, yy - 14, v, { f: 'F2', tam: 11 }); };
  const x1 = M + 16, x2 = M + W / 2 + 8;
  const contacto = [h.telefono ? '+' + h.telefono : '', h.email].filter(Boolean).join(' · ').slice(0, 52) || '—';

  if (!varias) {
    y -= 26; const altoDatos = 150;
    L.rect(M, y - altoDatos, W, altoDatos, COL.hueso);
    L.texto(M + 16, y - 22, 'DATOS DE LA ESTADÍA', { f: 'F2', tam: 9, c: COL.oro, esp: 1.5 });
    filaDato(x1, y - 44, 'Huésped', h.nombre || '—');
    filaDato(x2, y - 44, 'Cabaña', `${c.nombre} N°${c.numero}`);
    filaDato(x1, y - 80, 'Llegada', fechaLarga(r.llegada));
    filaDato(x2, y - 80, 'Salida', fechaLarga(r.salida));
    filaDato(x1, y - 116, 'Noches y personas', `${noches} ${noches === 1 ? 'noche' : 'noches'} · ${r.personas} ${Number(r.personas) === 1 ? 'persona' : 'personas'}`);
    filaDato(x2, y - 116, 'Contacto', contacto);
    y -= altoDatos + 26;
  } else {
    y -= 26; const alto = 78;
    L.rect(M, y - alto, W, alto, COL.hueso);
    L.texto(M + 16, y - 22, 'HUÉSPED', { f: 'F2', tam: 9, c: COL.oro, esp: 1.5 });
    filaDato(x1, y - 44, 'Nombre', h.nombre || '—');
    filaDato(x2, y - 44, 'Contacto', contacto);
    y -= alto + 26;
    L.texto(M, y, 'ESTADÍAS', { f: 'F2', tam: 9, c: COL.oro, esp: 1.5 }); y -= 18;
    const cols = [M, M + 62, M + 200, M + 360, M + W];
    [['Código', cols[0]], ['Cabaña', cols[1]], ['Fechas', cols[2]], ['Noches · personas', cols[3]]].forEach(([t, x]) => L.texto(x, y, t, { tam: 8.5, c: COL.gris }));
    L.texto(cols[4], y, 'Total', { tam: 8.5, c: COL.gris, der: true });
    L.linea(M, y - 6, M + W, y - 6, COL.linea, 0.6);
    for (const e of estadias) {
      const n = nochesDe(e.reserva); y -= 22;
      L.texto(cols[0], y, e.reserva.codigo, { f: 'F2', tam: 10 });
      L.texto(cols[1], y, `${e.cabana.nombre.replace('Cabaña ', '')} N°${e.cabana.numero}`, { tam: 10 });
      L.texto(cols[2], y, `${fechaCorta(e.reserva.llegada)} > ${fechaCorta(e.reserva.salida)}`, { tam: 10 });
      L.texto(cols[3], y, `${n} · ${e.reserva.personas}`, { tam: 10 });
      L.texto(cols[4], y, e.reserva.importe ? pesos(e.reserva.importe) : '—', { tam: 10, der: true });
      L.linea(M, y - 8, M + W, y - 8, COL.linea, 0.6);
    }
    y -= 34;
  }

  // Importes
  L.texto(M, y, 'IMPORTES', { f: 'F2', tam: 9, c: COL.oro, esp: 1.5 }); y -= 8;
  const filaPlata = (k, v, { negrita, color, sub } = {}) => {
    y -= 22; L.texto(M, y, k, { f: negrita ? 'F2' : 'F1', tam: sub ? 9.5 : 11, c: sub ? COL.gris : COL.tinta });
    L.texto(M + W, y, v, { f: negrita ? 'F2' : 'F1', tam: sub ? 9.5 : 11, c: color || (sub ? COL.gris : COL.tinta), der: true });
    L.linea(M, y - 8, M + W, y - 8, COL.linea, 0.6);
  };
  // Descuento acordado en el panel: se muestra el precio sin descuento y la rebaja (el motivo es interno y no sale)
  const conDesc = estadias.filter((e) => e.reserva.descuento && e.reserva.descuento.monto > 0); const rebaja = conDesc.reduce((a, e) => a + e.reserva.descuento.monto, 0);
  if (total && rebaja) {
    filaPlata('Precio sin descuento', pesos(total + rebaja), { sub: true });
    filaPlata(etiquetaDescuento(conDesc.length === 1 && !varias ? conDesc[0].reserva.descuento : null), '- ' + pesos(rebaja), { sub: true });
  }
  if (total) filaPlata(varias ? 'Total de las estadías' : 'Total de la estadía', pesos(total));
  cobros.forEach((x) => filaPlata(`${x.rubro === 'Seña' ? 'Seña recibida' : 'Pago recibido'} el ${fechaCorta(x.fecha)}${x.medio ? ' · ' + x.medio.toLowerCase() : ''}${varias && x.codigo ? ' (' + x.codigo + ')' : ''}`, '- ' + pesos(x.monto), { sub: true }));
  if (total) filaPlata('Saldo a pagar', pesos(saldo), { negrita: true, color: saldo ? COL.rojo : COL.verde });
  else filaPlata('Total cobrado', pesos(cobrado), { negrita: true });
  y -= 30;

  // Condiciones (las mismas que el mail de confirmación; ver docs y respuestas del dueño del 11/10)
  L.texto(M, y, 'PARA TENER EN CUENTA', { f: 'F2', tam: 9, c: COL.oro, esp: 1.5 }); y -= 6;
  const items = [
    saldo ? `El saldo de ${pesos(saldo)} se abona al llegar o antes. Escribinos por WhatsApp y acordamos tu hora de llegada.` : (varias ? 'Las estadías están pagas.' : 'La estadía está paga.') + ' Escribinos por WhatsApp para acordar tu hora de llegada.',
    'Antes de llegar te pasamos el link del check-in online (hora de llegada, personas y DNI).',
    'La seña no tiene devolución, pero te ofrecemos cambiar la fecha.',
    'Cada cabaña tiene ropa de cama. Traé toallas y, si vas a usar la parrilla, leña o carbón.'
  ];
  for (const it of items) {
    const rs = renglones(it, 10, W - 18); y -= 16;
    L.rect(M + 1, y + 2.5, 4.5, 4.5, COL.oro);
    rs.forEach((t, i) => { if (i) y -= 13; L.texto(M + 16, y, t, { tam: 10 }); });
  }

  // Pie
  L.rect(0, 0, A4.w, 64, COL.verde);
  L.texto(M, 38, 'WhatsApp 0000 000000  ·  cabanas-jp0rt4ls.vercel.app  ·  Instagram @cabanasejemplo', { tam: 9, c: COL.blanco });
  L.texto(M, 22, 'Villa Ejemplo, Provincia Ejemplo. Este comprobante confirma la reserva; no es una factura.', { tam: 8, c: [0.81, 0.78, 0.71] });
  return armarPdf(L.ops);
}

module.exports = { etiquetaDescuento, confirmacion };
