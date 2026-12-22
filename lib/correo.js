// Mails al huésped a través del "puente de mail": un Google Apps Script que corre con el Gmail del complejo
// (drive-puente/Mail.gs). Variables: MAIL_PUENTE_URL y MAIL_PUENTE_CLAVE. Sin las dos, no se manda nada.
// Igual que la copia en Drive: nunca frena una reserva; si falla, queda anotado y se reintenta desde el panel.
'use strict';

const configurado = () => !!(process.env.MAIL_PUENTE_URL && process.env.MAIL_PUENTE_CLAVE);

async function enviar({ para, asunto, html, texto }, msTope = 20000) {
  if (!configurado()) return { ok: false, error: 'Los mails todavía no están configurados' };
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), msTope);
  try {
    const r = await fetch(process.env.MAIL_PUENTE_URL, {
      method: 'POST', redirect: 'follow', signal: ctrl.signal,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ clave: process.env.MAIL_PUENTE_CLAVE, accion: 'mail', para, asunto, html, texto })
    });
    const j = await r.json().catch(() => ({ ok: false, error: 'Respuesta inválida del puente de mail (HTTP ' + r.status + ')' }));
    if (!j.ok) console.error('[mail] el puente respondió con error:', j.error);
    return j;
  } catch (e) {
    console.error('[mail] no se pudo conectar con el puente:', e.name === 'AbortError' ? 'tardó demasiado' : e.message);
    return { ok: false, error: e.name === 'AbortError' ? 'El puente de mail tardó demasiado' : e.message };
  } finally { clearTimeout(t); }
}

module.exports = { configurado, enviar };
