/**
 * Puente de MAIL · Cabañas Ejemplo
 * Corre con el Gmail del complejo y manda los mails al huésped (reserva confirmada y recordatorio).
 * Va en un proyecto de Apps Script APARTE del puente de Drive, creado con la cuenta del Gmail del complejo.
 *
 * Propiedades del script (Configuración del proyecto → Propiedades del script):
 *   CLAVE  = la misma que MAIL_PUENTE_CLAVE en Vercel
 *
 * Implementar → Nueva implementación → Aplicación web · Ejecutar como: Yo · Acceso: Cualquier usuario.
 * La URL /exec va en Vercel como MAIL_PUENTE_URL.
 */

var NOMBRE = 'Cabañas Ejemplo';

function doGet() {
  return json_({ ok: true, servicio: 'Puente Mail · Cabañas Ejemplo' });
}

function doPost(e) {
  try {
    var d = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var clave = PropertiesService.getScriptProperties().getProperty('CLAVE');
    if (!clave || d.clave !== clave) return json_({ ok: false, error: 'Clave incorrecta' });
    if (d.accion !== 'mail') return json_({ ok: false, error: 'Acción desconocida' });
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(d.para || '')) return json_({ ok: false, error: 'Email inválido' });
    if (MailApp.getRemainingDailyQuota() < 1) return json_({ ok: false, error: 'Se llegó al límite diario de mails de Gmail. Se reintenta mañana.' });
    MailApp.sendEmail({
      to: d.para,
      subject: String(d.asunto || '').slice(0, 200),
      htmlBody: String(d.html || ''),
      body: String(d.texto || ''),
      name: NOMBRE
    });
    return json_({ ok: true });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

// Para probar desde el editor: se manda un mail de prueba a la misma cuenta del complejo.
function probarMail() {
  var clave = PropertiesService.getScriptProperties().getProperty('CLAVE');
  if (!clave) throw new Error('Falta la propiedad CLAVE (Configuración del proyecto → Propiedades del script)');
  var yo = Session.getEffectiveUser().getEmail();
  MailApp.sendEmail({ to: yo, subject: 'Prueba · Puente Mail Cabañas Ejemplo', htmlBody: '<p>Si te llegó este mail, el puente funciona.</p>', name: NOMBRE });
  Logger.log('Todo bien: mail de prueba enviado a ' + yo + '. Quedan ' + MailApp.getRemainingDailyQuota() + ' mails por hoy.');
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
