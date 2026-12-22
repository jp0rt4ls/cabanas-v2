// Copia en Google Drive a través del "puente" (Google Apps Script que corre con la cuenta del dueño).
// Variables: DRIVE_PUENTE_URL (URL de la app web del script) y DRIVE_PUENTE_CLAVE (clave compartida).
// Ver drive-puente/Codigo.gs y docs/guia-F0.md.
'use strict';

const configurado = () => !!(process.env.DRIVE_PUENTE_URL && process.env.DRIVE_PUENTE_CLAVE);

async function enviar(cuerpo, msTope = 20000) {
  if (!configurado()) return { ok: false, sinConfigurar: true };
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), msTope);
  try {
    const r = await fetch(process.env.DRIVE_PUENTE_URL, {
      method: 'POST', redirect: 'follow', signal: ctrl.signal,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // Apps Script acepta texto sin "preflight"
      body: JSON.stringify({ clave: process.env.DRIVE_PUENTE_CLAVE, ...cuerpo })
    });
    const j = await r.json().catch(() => ({ ok: false, error: 'Respuesta inválida del puente (HTTP ' + r.status + ')' }));
    if (!j.ok) console.error('[drive] el puente respondió con error:', j.error);
    return j;
  } catch (e) {
    console.error('[drive] no se pudo conectar con el puente:', e.name === 'AbortError' ? 'tardó demasiado' : e.message);
    return { ok: false, error: e.message };
  } finally { clearTimeout(t); }
}

// Datos que viajan a Drive: lo necesario para la planilla y la ficha. Nunca el token del check-in.
function ficha(r, h, c) {
  return {
    codigo: r.codigo, estado: r.estado, origen: r.origen, creada: r.creada,
    cabana: c ? `${c.nombre} N°${c.numero}` : `Cabaña N°${r.cabana}`,
    llegada: r.llegada, salida: r.salida, personas: r.personas,
    huesped: h ? h.nombre : (r.huespedNombre || ''), telefono: h ? h.telefono : (r.telefono || ''), email: h ? h.email : '',
    mensaje: r.mensaje || '', sena: r.sena || '', total: r.total || '', notas: r.notas || '',
    checkin: r.checkin ? { horaLlegada: r.checkin.horaLlegada, personas: r.checkin.personas, patente: r.checkin.patente, comentario: r.checkin.comentario, fecha: r.checkin.fecha, fotos: (r.checkin.dni || []).length } : null,
    checkout: r.checkout || null,
    historial: (r.historial || []).slice(-30)
  };
}

function movDatos(m, codigo) {
  return { id: m.id, fecha: m.fecha, tipo: m.tipo, rubro: m.rubro, concepto: m.concepto, cabana: m.cabana, monto: m.monto, medio: m.medio,
    reserva: codigo || '', comprobante: m.comprobante || '', cargadoPor: m.cargadoPor || '', notas: m.notas || '' };
}

module.exports = {
  configurado,
  copiarReserva: (r, h, c) => enviar({ accion: 'reserva', reserva: ficha(r, h, c) }),
  subirDni: (r, h, c, fotos) => enviar({ accion: 'dni', reserva: ficha(r, h, c), fotos }, 45000),
  copiarMovimiento: (mov, codigo, borrado) => enviar({ accion: 'movimiento', movimiento: movDatos(mov, codigo), borrado }),
  subirComprobante: (mov, foto) => enviar({ accion: 'comprobante', movimiento: movDatos(mov, ''), foto }, 30000)
};
