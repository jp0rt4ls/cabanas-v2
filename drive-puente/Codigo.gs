/**
 * Cabañas Ejemplo · Puente a Google Drive (JMG Studio)
 *
 * Corre con la cuenta del dueño. La web (Vercel) le manda cada reserva y este script:
 *   - actualiza la planilla "Registro de reservas" (una fila por reserva, se busca por código)
 *   - crea/actualiza la carpeta  Reservas/<temporada>/<código · huésped>/  con la "Ficha <código>"
 *   - guarda ahí las fotos de DNI del check-in (y SOLO acá: no quedan en Notion ni en Vercel)
 *   - copia cada ingreso y gasto en la hoja "Movimientos" de la misma planilla, y guarda las fotos de tickets
 *     en Reservas/Comprobantes/<año-mes>/
 *
 * Configuración (Proyecto > Configuración > Propiedades del script):
 *   CLAVE       = la misma clave larga que va en Vercel como DRIVE_PUENTE_CLAVE
 *   CARPETA_ID  = id de la carpeta "Cabañas Ejemplo — Web y Reservas (JMG Studio)"
 * Implementar > Nueva implementación > App web · Ejecutar como: Yo · Acceso: Cualquier usuario.
 * Ver docs/guia-F0.md, paso 3.
 */

var COLUMNAS = ['Código', 'Estado', 'Cabaña', 'Llegada', 'Salida', 'Noches', 'Personas', 'Huésped', 'Teléfono', 'Email',
  'Origen', 'Seña', 'Total', 'Check-in', 'Hora llegada', 'Patente', 'Fotos DNI', 'Salida avisada', 'Notas', 'Carpeta', 'Creada', 'Actualizada'];

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var b = JSON.parse(e.postData.contents);
    var props = PropertiesService.getScriptProperties();
    if (!b.clave || b.clave !== props.getProperty('CLAVE')) return salida({ ok: false, error: 'Clave incorrecta' });
    if (b.accion === 'movimiento' || b.accion === 'comprobante') {
      if (!b.movimiento || !b.movimiento.id || !/^\d{4}-\d{2}-\d{2}$/.test(b.movimiento.fecha || '')) return salida({ ok: false, error: 'Movimiento inválido' });
      lock.waitLock(25000);
      var raizM = DriveApp.getFolderById(props.getProperty('CARPETA_ID'));
      if (b.accion === 'comprobante') return salida({ ok: true, url: guardarComprobante(raizM, b.movimiento, b.foto || {}) });
      escribirMovimiento(raizM, b.movimiento, !!b.borrado);
      return salida({ ok: true });
    }
    if (!b.reserva || !/^CE-\d+$/.test(b.reserva.codigo || '')) return salida({ ok: false, error: 'Reserva inválida' });
    lock.waitLock(25000);
    var raiz = DriveApp.getFolderById(props.getProperty('CARPETA_ID'));
    var carpeta = carpetaReserva(raiz, b.reserva);
    var res = { ok: true, carpeta: carpeta.getUrl() };
    if (b.accion === 'dni') res.archivos = guardarDni(carpeta, b.reserva, b.fotos || []);
    else if (b.accion !== 'reserva') return salida({ ok: false, error: 'Acción desconocida' });
    escribirFicha(carpeta, b.reserva);
    escribirFila(raiz, b.reserva, carpeta.getUrl());
    return salida(res);
  } catch (err) {
    console.error(err);
    return salida({ ok: false, error: String(err && err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

// Para probar que está vivo desde el navegador (no muestra datos).
function doGet() { return salida({ ok: true, servicio: 'Puente Drive · Cabañas Ejemplo' }); }

function salida(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function subcarpeta(padre, nombre) {
  var it = padre.getFoldersByName(nombre);
  return it.hasNext() ? it.next() : padre.createFolder(nombre);
}

// Temporada de alquiler: de julio a junio ("2026-2027").
function temporada(fecha) {
  var p = fecha.split('-'); var y = Number(p[0]); var m = Number(p[1]);
  return m >= 7 ? y + '-' + (y + 1) : (y - 1) + '-' + y;
}

// Busca la carpeta de la reserva por su código (aunque cambie el nombre del huésped o la temporada) y la acomoda.
function carpetaReserva(raiz, r) {
  var reservas = subcarpeta(raiz, 'Reservas');
  var temp = subcarpeta(reservas, temporada(r.llegada));
  var nombre = r.codigo + ' · ' + limpiar(r.huesped || 'Sin nombre');
  var temporadas = reservas.getFolders();
  while (temporadas.hasNext()) {
    var t = temporadas.next(); var hijas = t.getFolders();
    while (hijas.hasNext()) {
      var c = hijas.next();
      if (c.getName().indexOf(r.codigo + ' ') === 0) {
        if (c.getName() !== nombre) c.setName(nombre);
        if (t.getId() !== temp.getId()) c.moveTo(temp);
        return c;
      }
    }
  }
  return temp.createFolder(nombre);
}

function limpiar(s) { return String(s).replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60); }
function fecha(s) { if (!s) return ''; var p = String(s).slice(0, 10).split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
function fechaHora(s) { return s ? Utilities.formatDate(new Date(s), 'America/Argentina/Buenos_Aires', 'dd/MM/yyyy HH:mm') : ''; }
function noches(a, b) { return Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 864e5); }

function guardarDni(carpeta, r, fotos) {
  if (!fotos.length || fotos.length > 8) throw new Error('Cantidad de fotos inválida');
  var viejas = carpeta.getFiles(); // si repite el check-in, las fotos anteriores van a la papelera de Drive (30 días)
  while (viejas.hasNext()) { var v = viejas.next(); if (v.getName().indexOf('DNI ') === 0) v.setTrashed(true); }
  return fotos.map(function (f, i) {
    if (['image/jpeg', 'image/png', 'image/webp'].indexOf(f.tipo) < 0) throw new Error('Tipo de foto inválido');
    var blob = Utilities.newBlob(Utilities.base64Decode(f.base64), f.tipo, 'DNI ' + (i + 1) + ' · ' + r.codigo + '.' + f.tipo.split('/')[1].replace('jpeg', 'jpg'));
    var a = carpeta.createFile(blob);
    return { nombre: a.getName(), url: a.getUrl() };
  });
}

function escribirFicha(carpeta, r) {
  var titulo = 'Ficha ' + r.codigo;
  var it = carpeta.getFilesByName(titulo); var doc;
  if (it.hasNext()) doc = DocumentApp.openById(it.next().getId());
  else { doc = DocumentApp.create(titulo); DriveApp.getFileById(doc.getId()).moveTo(carpeta); }
  var body = doc.getBody(); body.clear();
  body.appendParagraph('Cabañas Ejemplo · Reserva ' + r.codigo).setHeading(DocumentApp.ParagraphHeading.HEADING1);
  var filas = [
    ['Estado', r.estado], ['Cabaña', r.cabana], ['Llegada', fecha(r.llegada)], ['Salida', fecha(r.salida)],
    ['Noches', String(noches(r.llegada, r.salida))], ['Personas', String(r.personas)], ['Huésped', r.huesped],
    ['Teléfono', r.telefono ? '+' + r.telefono : ''], ['Email', r.email], ['Origen', r.origen === 'web' ? 'Web' : 'Carga manual'],
    ['Seña', r.sena], ['Total', r.total], ['Mensaje del huésped', r.mensaje], ['Notas internas', r.notas], ['Pedida', fechaHora(r.creada)]
  ];
  if (r.checkin) filas.push(['Check-in online', fechaHora(r.checkin.fecha)], ['Hora de llegada', r.checkin.horaLlegada], ['Personas (check-in)', String(r.checkin.personas)],
    ['Patente', r.checkin.patente], ['Fotos de DNI', String(r.checkin.fotos) + ' (en esta carpeta)'], ['Comentario', r.checkin.comentario]);
  if (r.checkout) filas.push(['Salida avisada', r.checkout.hora + (r.checkout.comentario ? ' · ' + r.checkout.comentario : '')]);
  body.appendTable(filas.map(function (f) { return [f[0], String(f[1] || '—')]; }));
  body.appendParagraph('Historial').setHeading(DocumentApp.ParagraphHeading.HEADING2);
  (r.historial || []).forEach(function (h) { body.appendListItem(fechaHora(h.fecha) + ' · ' + h.texto); });
  body.appendParagraph('Actualizada automáticamente desde el sistema de reservas: ' + fechaHora(new Date().toISOString())).setItalic(true);
  doc.saveAndClose();
}

function escribirFila(raiz, r, urlCarpeta) {
  var reservas = subcarpeta(raiz, 'Reservas');
  var it = reservas.getFilesByName('Registro de reservas'); var ss;
  if (it.hasNext()) ss = SpreadsheetApp.openById(it.next().getId());
  else {
    ss = SpreadsheetApp.create('Registro de reservas'); DriveApp.getFileById(ss.getId()).moveTo(reservas);
    var h = ss.getSheets()[0]; h.setName('Reservas'); h.appendRow(COLUMNAS); h.setFrozenRows(1);
    h.getRange(1, 1, 1, COLUMNAS.length).setFontWeight('bold').setBackground('#1F3B57').setFontColor('#FFFFFF');
  }
  var hoja = ss.getSheets()[0];
  var fila = [
    r.codigo, r.estado, r.cabana, fecha(r.llegada), fecha(r.salida), noches(r.llegada, r.salida), r.personas, r.huesped,
    r.telefono ? '+' + r.telefono : '', r.email || '', r.origen === 'web' ? 'Web' : 'Manual', r.sena || '', r.total || '',
    r.checkin ? 'Sí' : 'No', r.checkin ? r.checkin.horaLlegada : '', r.checkin ? r.checkin.patente : '', r.checkin ? r.checkin.fotos : 0,
    r.checkout ? r.checkout.hora : '', r.notas || '', urlCarpeta, fechaHora(r.creada), fechaHora(new Date().toISOString())
  ];
  var ultima = hoja.getLastRow();
  var codigos = ultima > 1 ? hoja.getRange(2, 1, ultima - 1, 1).getValues().map(function (x) { return x[0]; }) : [];
  var i = codigos.indexOf(r.codigo);
  if (i >= 0) hoja.getRange(i + 2, 1, 1, fila.length).setValues([fila]);
  else hoja.appendRow(fila);
}

var COLUMNAS_MOV = ['Id', 'Fecha', 'Tipo', 'Rubro', 'Concepto', 'Cabaña', 'Monto', 'Medio', 'Reserva', 'Comprobante', 'Cargado por', 'Notas', 'Actualizado'];

function hojaMovimientos(raiz) {
  var reservas = subcarpeta(raiz, 'Reservas');
  var it = reservas.getFilesByName('Registro de reservas'); var ss;
  if (it.hasNext()) ss = SpreadsheetApp.openById(it.next().getId());
  else {
    ss = SpreadsheetApp.create('Registro de reservas'); DriveApp.getFileById(ss.getId()).moveTo(reservas);
    var h0 = ss.getSheets()[0]; h0.setName('Reservas'); h0.appendRow(COLUMNAS); h0.setFrozenRows(1);
  }
  var hoja = ss.getSheetByName('Movimientos');
  if (!hoja) {
    hoja = ss.insertSheet('Movimientos'); hoja.appendRow(COLUMNAS_MOV); hoja.setFrozenRows(1);
    hoja.getRange(1, 1, 1, COLUMNAS_MOV.length).setFontWeight('bold').setBackground('#1F3B57').setFontColor('#FFFFFF');
    hoja.hideColumns(1);
  }
  return hoja;
}

// Una fila por ingreso o gasto (se busca por id). Si se borró en el panel, se borra la fila.
function escribirMovimiento(raiz, m, borrado) {
  var hoja = hojaMovimientos(raiz);
  var ultima = hoja.getLastRow();
  var ids = ultima > 1 ? hoja.getRange(2, 1, ultima - 1, 1).getValues().map(function (x) { return String(x[0]); }) : [];
  var i = ids.indexOf(String(m.id));
  if (borrado) { if (i >= 0) hoja.deleteRow(i + 2); return; }
  var fila = [m.id, fecha(m.fecha), m.tipo, m.rubro, m.concepto, m.cabana === 'General' ? 'General' : 'N°' + m.cabana,
    m.tipo === 'Gasto' ? -Math.abs(m.monto) : m.monto, m.medio, m.reserva || '', m.comprobante || '', m.cargadoPor || '', m.notas || '',
    fechaHora(new Date().toISOString())];
  if (i >= 0) hoja.getRange(i + 2, 1, 1, fila.length).setValues([fila]);
  else hoja.appendRow(fila);
  hoja.getRange(2, 7, Math.max(1, hoja.getLastRow() - 1), 1).setNumberFormat('$ #,##0;[Red]-$ #,##0');
}

function guardarComprobante(raiz, m, foto) {
  if (['image/jpeg', 'image/png', 'image/webp'].indexOf(foto.tipo) < 0 || !foto.base64) throw new Error('Foto inválida');
  var carpeta = subcarpeta(subcarpeta(subcarpeta(raiz, 'Reservas'), 'Comprobantes'), m.fecha.slice(0, 7));
  var nombre = m.fecha + ' · ' + limpiar(m.rubro + ' ' + (m.concepto || '')) + '.' + (foto.ext || 'jpg');
  var a = carpeta.createFile(Utilities.newBlob(Utilities.base64Decode(foto.base64), foto.tipo, nombre));
  return a.getUrl();
}

// Ejecutar UNA VEZ a mano desde el editor para dar permisos y comprobar la carpeta.
function probarConfiguracion() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('CLAVE')) throw new Error('Falta la propiedad CLAVE');
  var raiz = DriveApp.getFolderById(props.getProperty('CARPETA_ID'));
  subcarpeta(raiz, 'Reservas');
  Logger.log('Todo bien. Carpeta: ' + raiz.getName());
}
