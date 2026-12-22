// Prueba de punta a punta, sin tocar nada real.
// Levanta el servidor dos veces: con archivo local y con un Notion + Drive FALSOS (scripts/falsos.js).
//   node scripts/prueba-completa.js
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { notionFalso, puenteFalso, mailFalso } = require('./falsos');

let fallas = 0; let pasos = 0;
function check(cond, texto) { pasos++; if (cond) console.log('  ✓ ' + texto); else { fallas++; console.log('  ✗ ' + texto); } }
const escuchar = (srv) => new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok(srv.address().port)));
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
const fecha = (dias) => { const d = new Date(Date.now() + dias * 864e5); return d.toISOString().slice(0, 10); };
const fechaAR = (dias) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date(Date.now() + dias * 864e5));
// Una foto JPEG chiquita válida (1x1) para simular el DNI
const FOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';

async function correr(nombre, env, extra) {
  console.log(`\n== ${nombre} ==`);
  const datos = fs.mkdtempSync(path.join(os.tmpdir(), 'sj-'));
  const puerto = 3900 + Math.floor(Math.random() * 90);
  const hijo = spawn(process.execPath, [path.join(__dirname, '..', 'servidor-local.js')], { env: { ...process.env, NOTION_TOKEN: '', MODO_LOCAL: '1', PUERTO: String(puerto), DATOS_DIR: datos, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; hijo.stdout.on('data', (d) => { log += d; }); hijo.stderr.on('data', (d) => { log += d; });
  for (let i = 0; i < 50 && !log.includes('En esta PC'); i++) await esperar(100);
  const base = `http://127.0.0.1:${puerto}`;
  let galleta = '';
  async function api(ruta, metodo = 'GET', cuerpo, sinSesion) {
    const r = await fetch(base + ruta, { method: metodo, headers: { 'Content-Type': 'application/json', ...(galleta && !sinSesion ? { Cookie: galleta } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc && !sinSesion) galleta = sc.split(';')[0];
    return { codigo: r.status, j: await r.json().catch(() => ({})) };
  }
  try {
    let x = await api('/api/salud'); check(x.j.ok === true && !('base' in x.j) && !('drive' in x.j), '/api/salud no muestra qué base ni servicios usa');
    x = await api('/api/yo'); check(x.j.configurar === true && x.j.usuario === null, 'primer ingreso: pide crear usuarios');
    x = await api('/api/admin/todo'); check(x.codigo === 401, 'el panel sin sesión responde 401');
    x = await api('/api/configurar', 'POST', { codigo: env.CODIGO_ALTA, claveJuan: 'corta', claveAgos: 'otraclave123' }); check(x.codigo === 400, 'rechaza contraseñas de menos de 8');
    if (env.CODIGO_ALTA) { x = await api('/api/configurar', 'POST', { codigo: 'mal', claveJuan: 'claveuno123', claveAgos: 'clavedos123' }); check(x.codigo === 401, 'rechaza el código de alta equivocado'); }
    x = await api('/api/configurar', 'POST', { codigo: env.CODIGO_ALTA, claveJuan: 'claveuno123', claveAgos: 'clavedos123' }); check(x.codigo === 200 && galleta, 'crea el dueño y la encargada y entra');
    x = await api('/api/configurar', 'POST', { codigo: env.CODIGO_ALTA, claveJuan: 'xxxxxxxxxx', claveAgos: 'xxxxxxxxxx' }); check(x.codigo === 400, 'no deja volver a configurar');

    x = await api('/api/admin/todo'); check(x.j.base === env.__base, `usa la base "${env.__base}"`);
    x = await api('/api/cabanas'); check(x.j.cabanas.length === 3 && x.j.cabanas[1].numero === 2 && x.j.cabanas[1].extra === 1, 'lista las 3 cabañas');
    check(x.j.cabanas.map((c) => c.precio).join() === '120000,100000,120000', 'precios por noche: N°1 y N°3 $120.000, N°2 $100.000');
    const ll = fecha(20), sa = fecha(23);
    x = await api('/api/solicitud', 'POST', { cabana: 2, llegada: ll, salida: sa, nombre: 'Ana Prueba', telefono: '03444 15 123456', email: 'huesped@ejemplo.com', personas: 6 }, true); check(x.codigo === 400, 'no deja pedir más personas que la capacidad');
    x = await api('/api/solicitud', 'POST', { cabana: 2, llegada: fecha(-2), salida: fecha(1), nombre: 'Ana Prueba', telefono: '3444123456', email: 'huesped@ejemplo.com', personas: 2 }, true); check(x.codigo === 400, 'no deja pedir fechas pasadas');
    x = await api('/api/solicitud', 'POST', { cabana: 2, llegada: ll, salida: sa, nombre: 'Ana Prueba', telefono: '3444123456', personas: 2 }, true); check(x.codigo === 400 && /email/.test(x.j.error), 'sin email no deja pedir la reserva');
    x = await api('/api/solicitud', 'POST', { cabana: 2, llegada: ll, salida: sa, nombre: 'Ana Prueba', telefono: '3444123456', email: 'ana@', personas: 2 }, true); check(x.codigo === 400, 'un email mal escrito se rechaza');
    x = await api('/api/solicitud', 'POST', { cabana: 2, llegada: ll, salida: sa, nombre: 'Ana Prueba', telefono: '03444 15 123456', email: 'ana@ejemplo.com', personas: 5, mensaje: 'Llegamos tarde' }, true);
    check(x.codigo === 200 && x.j.codigo === 'CE-0001' && x.j.whatsapp.includes('5490000000000'), 'solicitud desde la web → CE-0001 y link de WhatsApp');
    check(x.j.total === 300000 && decodeURIComponent(x.j.whatsapp).includes('$300.000 (3 noches × $100.000)'), `calcula el total: 3 noches × $100.000 = ${x.j.totalTexto}`);
    x = await api('/api/disponibilidad?cabana=2', 'GET', null, true); check(x.j.dias[ll] === 'espera' && x.j.dias[fecha(22)] === 'espera' && x.j.dias[sa] === 'reservado' && !x.j.dias[fecha(24)], 'los días quedan "en espera" y la noche de salida queda para limpiar');
    x = await api('/api/solicitud', 'POST', { cabana: 2, llegada: fecha(22), salida: fecha(25), nombre: 'Beto Prueba', telefono: '3444999999', email: 'huesped@ejemplo.com', personas: 2 }, true); check(x.codigo === 409, 'otra solicitud que se pisa → 409');
    x = await api('/api/solicitud', 'POST', { cabana: 2, llegada: sa, salida: fecha(25), nombre: 'Beto Prueba', telefono: '3444999999', email: 'huesped@ejemplo.com', personas: 2 }, true); check(x.codigo === 409, 'el día que el otro sale no se puede entrar (es para limpiar)');
    x = await api('/api/solicitud', 'POST', { cabana: 2, llegada: fecha(24), salida: fecha(25), nombre: 'Beto Prueba', telefono: '3444999999', email: 'huesped@ejemplo.com', personas: 2 }, true); check(x.codigo === 200 && x.j.codigo === 'CE-0002', 'se puede entrar al día siguiente de la salida del otro');

    // dos pedidos al mismo tiempo por los mismos días: solo uno puede quedar
    const [a, b] = await Promise.all([1, 2].map((i) => api('/api/solicitud', 'POST', { cabana: 3, llegada: fecha(40), salida: fecha(42), nombre: 'Carrera ' + i, telefono: '344455500' + i, email: 'huesped@ejemplo.com', personas: 2 }, true)));
    x = await api('/api/admin/todo');
    const enC3 = x.j.reservas.filter((r) => r.cabana === 3 && r.llegada === fecha(40));
    check([a.codigo, b.codigo].sort().join() === '200,409' && enC3.length === 1, `pedidos simultáneos: queda uno solo (${a.codigo}/${b.codigo}, en base ${enC3.length})`);

    x = await api('/api/login', 'POST', { usuario: 'dueno', clave: 'mal' }, true); check(x.codigo === 401, 'login con contraseña equivocada → 401');
    x = await api('/api/login', 'POST', { usuario: 'encargada', clave: 'clavedos123' }); check(x.codigo === 200 && x.j.nombre === 'Encargada', 'login de la encargada');
    x = await api('/api/admin/todo');
    const r1 = x.j.reservas.find((r) => r.codigo === 'CE-0001'); const h1 = x.j.huespedes.find((h) => h.id === r1.huesped);
    check(r1.estado === 'pendiente' && h1.telefono === '5493444123456' && h1.nombre === 'Ana Prueba', 'panel: reserva pendiente con el huésped y el teléfono normalizado');
    if (extra) check(r1.driveEstado === 'ok' && r1.driveCarpeta.includes('CE-0001'), 'la reserva quedó copiada en Drive');

    x = await api('/api/admin/reservas/' + r1.id, 'PUT', { estado: 'confirmada' }); check(x.codigo === 200 && x.j.reserva.estado === 'confirmada', 'confirmar seña');
    if (extra) {
      const ms = extra.mail.estado.enviados.filter((q) => q.para === 'ana@ejemplo.com');
      check(ms.length === 1 && ms[0].asunto.startsWith('Reserva confirmada') && x.j.reserva.mails && x.j.reserva.mails.confirmada, 'al confirmar sale el mail "Reserva confirmada" al huésped y queda anotado');
      check(ms[0].html.includes('$300.000') && ms[0].html.includes('Cabaña del Ceibo') && ms[0].html.includes('/checkin?t=' + r1.token) && ms[0].texto.length > 200, 'el mail trae el total, la cabaña, el link de check-in y versión en texto');
      check(!/garant|sorpresa|dep[oó]sito/i.test(ms[0].html), 'el mail no nombra garantía, depósito ni sorpresa');
      x = await api('/api/admin/reservas/' + r1.id, 'PUT', { estado: 'pendiente' }); x = await api('/api/admin/reservas/' + r1.id, 'PUT', { estado: 'confirmada' });
      check(extra.mail.estado.enviados.filter((q) => q.para === 'ana@ejemplo.com').length === 1, 'si se vuelve a confirmar, el mail no se repite');
    } else {
      check(!(x.j.reserva.mails && x.j.reserva.mails.confirmada), 'sin Gmail configurado no se manda nada (y la reserva se confirma igual)');
    }
    x = await api(`/api/admin/reservas/${r1.id}/mail/confirmada`); check(x.codigo === 200 && x.j.para === 'ana@ejemplo.com' && x.j.html.includes('Tu reserva está confirmada'), 'vista previa del mail desde el panel');
    x = await api('/api/disponibilidad?cabana=2', 'GET', null, true); check(x.j.dias[ll] === 'reservado', 'en la web el día pasa a "reservado"');
    const largo = 'nota larga '.repeat(300);
    x = await api('/api/admin/reservas/' + r1.id, 'PUT', { sena: '$50.000 el 10/10', notas: largo }); check(x.codigo === 200 && x.j.reserva.notas === largo, 'guarda notas largas (más de 2000 caracteres) sin cortarlas');
    x = await api('/api/admin/reservas/' + r1.id, 'PUT', { llegada: fecha(24), salida: fecha(26) }); check(x.codigo === 409, 'mover fechas encima de otra reserva → 409');

    const tok = r1.token;
    x = await api('/api/checkin/' + tok, 'GET', null, true); check(x.j.reserva.nombre === 'Ana Prueba' && x.j.reserva.cabana === 'Cabaña del Ceibo N°2', 'link de check-in muestra la reserva');
    x = await api('/api/checkin/' + 'f'.repeat(32), 'GET', null, true); check(x.codigo === 404, 'link inventado → 404');
    x = await api('/api/checkin/' + tok, 'POST', { horaLlegada: '18:30', personas: 4, patente: 'ab123cd', dni: [FOTO] }, true); check(x.codigo === 400, 'sin aceptar el aviso de privacidad no deja seguir');
    x = await api('/api/checkin/' + tok, 'POST', { horaLlegada: '18:30', personas: 4, patente: 'ab123cd', acepta: true, dni: Array(9).fill(FOTO) }, true); check(x.codigo === 400, 'más de 8 fotos → rechazado');
    x = await api('/api/checkin/' + tok, 'POST', { horaLlegada: '18:30', personas: 4, patente: 'ab123cd', acepta: true, dni: ['data:image/jpeg;base64,' + 'A'.repeat(4.1e6)] }, true); check(x.codigo === 413, 'una foto de más de 3 MB → rechazada con mensaje claro');
    x = await api('/api/checkin/' + tok, 'POST', { horaLlegada: '18:30', personas: 4, patente: 'ab123cd', acepta: true, dni: ['data:text/html;base64,PHNjcmlwdD4='] }, true); check(x.codigo === 400, 'un archivo que no es imagen → rechazado');
    x = await api('/api/checkin/' + tok, 'POST', { horaLlegada: '18:30', personas: 4, patente: 'ab123cd', acepta: true, dni: [FOTO, FOTO] }, true);
    check(x.codigo === 200 && x.j.reserva.checkinHecho && x.j.reserva.estado === 'checkin' && !('dni' in (x.j.reserva.checkin || {})), 'check-in completo (la respuesta pública no devuelve las fotos)');
    x = await api('/api/admin/todo'); const r1b = x.j.reservas.find((r) => r.id === r1.id);
    if (extra) {
      check(r1b.checkin.dni.length === 2 && r1b.checkin.dni.every((d) => typeof d === 'object' && d.url.startsWith('https://drive.google.com/')), 'las fotos del DNI quedan como links a Drive');
      check(extra.puente.estado.fotos.length === 2 && fs.readdirSync(datos).every((f) => f !== 'archivos'), 'las fotos se mandaron al puente y NO se guardaron en el servidor');
      const pagina = [...extra.notion.paginas.values()].find((p) => p.id === r1.id);
      check(!JSON.stringify(pagina.properties).includes('base64'), 'en Notion no queda ninguna foto, solo los links');
    } else {
      check(r1b.checkin.dni.length === 2 && typeof r1b.checkin.dni[0] === 'string', 'modo local: fotos guardadas en la PC');
      const f = await fetch(`${base}/api/admin/archivo/${r1b.checkin.dni[0]}`); check(f.status === 404 || f.status === 401, 'una foto sin sesión no se puede ver');
      const g = await fetch(`${base}/api/admin/archivo/${r1b.checkin.dni[0]}`, { headers: { Cookie: galleta } }); check(g.status === 200 && (g.headers.get('content-type') || '').startsWith('image/'), 'con sesión se ve la foto');
    }
    x = await api('/api/checkout/' + tok, 'POST', { hora: '10:00', comentario: 'Llave en la mesa' }, true); check(x.codigo === 200 && x.j.reserva.checkoutHecho, 'aviso de salida');
    x = await api('/api/admin/reservas/' + r1.id, 'PUT', { estado: 'estadia' }); check(x.codigo === 400 && /Todavía no llegó/.test(x.j.error || ''), '"Llegó" antes del día de llegada → rechazado');
    x = await api('/api/admin/reservas/' + r1.id, 'PUT', { estado: 'finalizada' }); check(x.codigo === 400, '"Se fue" antes del día de llegada → rechazado');
    x = await api('/api/admin/reservas/' + r1.id, 'PUT', { llegada: fechaAR(0) }); check(x.codigo === 200, 'la llegada pasa a hoy');
    x = await api('/api/admin/reservas/' + r1.id, 'PUT', { estado: 'estadia' }); x = await api('/api/admin/reservas/' + r1.id, 'PUT', { estado: 'finalizada' });
    check(x.j.reserva.estado === 'finalizada' && x.j.reserva.historial.length >= 6, 'llegó → finalizada, con historial');

    x = await api('/api/admin/reservas', 'POST', { cabana: 1, llegada: fecha(5), salida: fecha(7), nombre: 'Carga Manual', telefono: '3444 111222', personas: 3, estado: 'confirmada', sena: '$30.000' });
    check(x.codigo === 200 && x.j.reserva.origen === 'manual' && x.j.reserva.estado === 'confirmada', 'reserva cargada a mano');
    check(x.j.reserva.total === '$240.000 (2 noches × $120.000)', 'la carga manual también calcula el total');
    x = await api('/api/admin/reservas/' + x.j.reserva.id, 'PUT', { salida: fecha(8) }); check(x.j.reserva.total === '$360.000 (3 noches × $120.000)', 'si cambian las fechas, el total se recalcula');
    x = await api('/api/admin/reservas', 'POST', { cabana: 2, llegada: fecha(-5), salida: fecha(-4), nombre: 'Estadia Pasada', telefono: '3444 505050', email: 'pasada@ejemplo.com', personas: 2, estado: 'finalizada' });
    check(x.codigo === 200 && x.j.reserva.estado === 'finalizada' && !(x.j.reserva.mails && x.j.reserva.mails.confirmada), 'cargar a mano una estadía que ya pasó como "finalizada" (sin mandar mails)');
    if (extra) {
      extra.puente.estado.fallar = true;
      x = await api('/api/admin/reservas', 'POST', { cabana: 1, llegada: fecha(10), salida: fecha(12), nombre: 'Drive Caido', telefono: '3444333444', personas: 2 });
      check(x.codigo === 200 && x.j.reserva.driveEstado === 'pendiente', 'si Drive falla, la reserva igual se guarda y queda "copia pendiente"');
      const id = x.j.reserva.id;
      x = await api(`/api/admin/reservas/${id}/drive`, 'POST', {}); check(x.codigo === 502, 'reintentar con Drive caído → avisa');
      extra.puente.estado.fallar = false;
      x = await api(`/api/admin/reservas/${id}/drive`, 'POST', {}); check(x.codigo === 200 && x.j.reserva.driveEstado === 'ok', 'reintentar con Drive andando → copia ok');
      // vencimiento: una pendiente con el plazo pasado libera los días
      const p = [...extra.notion.paginas.values()].find((pg) => pg.id === id);
      p.properties.Vence.rich_text = [{ type: 'text', text: { content: new Date(Date.now() - 1000).toISOString() }, plain_text: new Date(Date.now() - 1000).toISOString() }];
      x = await api('/api/disponibilidad?cabana=1', 'GET', null, true); check(!x.j.dias[fecha(10)], 'pendiente vencida: los días vuelven a estar libres en la web');
      x = await api('/api/admin/todo'); check(x.j.reservas.find((r) => r.id === id).estado === 'vencida', 'el panel la marca "vencida"');
      const ped = extra.puente.estado.recibidos.map((q) => q.reserva);
      check(ped.every((q) => !('token' in q)), 'a Drive nunca viaja el token del check-in');
    }

    // --- ingresos y gastos ---
    x = await api('/api/admin/reservas', 'POST', { cabana: 2, llegada: fecha(50), salida: fecha(54), nombre: 'Cobro Prueba', telefono: '3444777888', personas: 2 });
    const rc = x.j.reserva;
    check(rc.importe === 400000 && rc.total.startsWith('$400.000'), 'la reserva guarda el total como número (4 × $100.000)');
    { const q = await fetch(`${base}/api/admin/reservas/${rc.id}/confirmacion.pdf`, { headers: { Cookie: galleta } }); check(q.status === 400, 'sin seña cobrada no se puede descargar la confirmación'); }
    x = await api(`/api/admin/reservas/${rc.id}/cobro`, 'POST', { monto: 0, rubro: 'Seña' }); check(x.codigo === 400, 'cobro sin monto → rechazado');
    x = await api(`/api/admin/reservas/${rc.id}/cobro`, 'POST', { monto: 364000, medio: 'Transferencia', rubro: 'Saldo de estadía', confirmar: true });
    check(x.codigo === 400, 'confirmar nunca carga el saldo: solo con seña');
    x = await api('/api/admin/movimientos'); check(!x.j.movimientos.some((q) => q.reserva === rc.id), 'el saldo rechazado no dejó ningún cobro');
    x = await api(`/api/admin/reservas/${rc.id}/cobro`, 'POST', { monto: 156000, medio: 'Transferencia', rubro: 'Seña', confirmar: true });
    check(x.codigo === 200 && x.j.reserva.estado === 'confirmada' && x.j.movimiento.monto === 156000 && x.j.movimiento.tipo === 'Ingreso', 'registrar seña: crea el ingreso y confirma la reserva');
    { const q = await fetch(`${base}/api/admin/reservas/${rc.id}/confirmacion.pdf`, { headers: { Cookie: galleta } }); const buf = Buffer.from(await q.arrayBuffer());
      check(q.status === 200 && q.headers.get('content-type') === 'application/pdf' && /attachment; filename="Confirmacion-CE-\d{4}-Cobro-Prueba\.pdf"/.test(q.headers.get('content-disposition') || '') && buf.slice(0, 5).toString() === '%PDF-' && buf.slice(-6).toString().includes('%%EOF'), 'con seña cobrada se descarga el PDF de confirmación');
      check(buf.toString('latin1').includes(rc.codigo) && buf.toString('latin1').includes('$156.000'), 'el PDF trae el código y la seña cobrada');
      check(buf.toString('latin1').includes('RECIBIDA'), 'el PDF marca bien visible "SEÑA RECIBIDA"');
      const sin = await fetch(`${base}/api/admin/reservas/${rc.id}/confirmacion.pdf`); check(sin.status === 401, 'el PDF no se puede bajar sin sesión'); }
    // un mismo huésped (mismo teléfono) puede tener varias reservas: el PDF "de todas" las junta
    { const a = await api('/api/admin/reservas', 'POST', { cabana: 1, llegada: fecha(50), salida: fecha(54), nombre: 'Cobro Prueba', telefono: '3444777888', personas: 5, estado: 'confirmada' });
      const b2 = await api('/api/admin/reservas', 'POST', { cabana: 3, llegada: fecha(50), salida: fecha(54), nombre: 'Cobro Prueba', telefono: '3444777888', personas: 4, estado: 'confirmada' });
      check(a.codigo === 200 && b2.codigo === 200 && a.j.reserva.huesped === rc.huesped && b2.j.reserva.huesped === rc.huesped, 'un mismo cliente puede tomar varias cabañas: se reconoce por el teléfono y no se duplica');
      const q1 = await fetch(`${base}/api/admin/reservas/${a.j.reserva.id}/confirmacion.pdf`, { headers: { Cookie: galleta } }); check(q1.status === 400, 'reserva sin seña propia: el PDF individual pide la seña');
      const q = await fetch(`${base}/api/admin/reservas/${a.j.reserva.id}/confirmacion.pdf?todas=1`, { headers: { Cookie: galleta } }); const buf = Buffer.from(await q.arrayBuffer()); const t = buf.toString('latin1');
      check(q.status === 200 && [rc.codigo, a.j.reserva.codigo, b2.j.reserva.codigo].every((c) => t.includes(c)) && t.includes('$156.000') && t.includes('3 caba'), 'PDF de todas: junta las 3 cabañas del cliente y la seña cargada en una sola');
      const tot = rc.importe + a.j.reserva.importe + b2.j.reserva.importe;
      check(t.includes('$' + tot.toLocaleString('es-AR')) && t.includes('$' + (tot - 156000).toLocaleString('es-AR')), 'PDF de todas: suma los totales y descuenta lo cobrado');
      for (const z of [a, b2]) await api('/api/admin/reservas/' + z.j.reserva.id, 'PUT', { estado: 'cancelada' }); }
    // --- descuentos (solo en el panel): $, % o precio especial por noche, con motivo interno ---
    { const D = (d, extra = {}) => api('/api/admin/reservas', 'POST', { cabana: 1, llegada: fecha(120), salida: fecha(123), nombre: 'Marta Prueba', telefono: '3444666111', personas: 2, descuento: d, ...extra });
      let q = await D({ modo: 'porcentaje', valor: 100 }); check(q.codigo === 400, 'descuento: 100% o más se rechaza');
      q = await D({ modo: 'monto', valor: 450000 }); check(q.codigo === 400, 'descuento: un monto igual o mayor al total se rechaza');
      q = await D({ modo: 'noche', valor: 120000 }); check(q.codigo === 400, 'descuento: un precio especial que no baja el precio se rechaza');
      q = await D({ modo: 'raro', valor: 10 }); check(q.codigo === 400, 'descuento: tipo desconocido se rechaza');
      q = await D({ modo: 'porcentaje', valor: 0 }); check(q.codigo === 400, 'descuento: sin valor se rechaza');
      x = await api('/api/admin/todo'); check(!x.j.reservas.some((r) => r.llegada === fecha(120) && r.cabana === 1 && !['cancelada', 'vencida'].includes(r.estado)), 'un descuento inválido no deja ninguna reserva a medias');
      q = await D({ modo: 'porcentaje', valor: 10, motivo: 'Amigos de la encargada' }, { estado: 'confirmada', sena: 100000, medio: 'Transferencia' });
      const rd = q.j.reserva;
      check(q.codigo === 200 && rd.importe === 324000 && rd.descuento && rd.descuento.lista === 360000 && rd.descuento.monto === 36000 && rd.descuento.motivo === 'Amigos de la encargada', 'descuento 10%: 3 × $120.000 = $360.000 → total $405.000, guarda base y motivo');
      check(rd.total === '$324.000 ($360.000 − 10% de descuento)', 'descuento: el total escrito explica el descuento');
      check(rd.estado === 'confirmada' && rd.historial.some((h) => /Descuento: 10% .*Amigos de la encargada/.test(h.texto)), 'descuento: queda en el historial y la seña confirma igual');
      x = await api('/api/admin/todo'); const rdP = x.j.reservas.find((r) => r.id === rd.id); check(rdP.importe === 324000 && rdP.descuento.monto === 36000, 'descuento: el panel lo lee guardado (saldo = $324.000 − seña)');
      { const b = await fetch(`${base}/api/admin/reservas/${rd.id}/confirmacion.pdf`, { headers: { Cookie: galleta } }); const t = Buffer.from(await b.arrayBuffer()).toString('latin1');
        check(b.status === 200 && t.includes('$360.000') && t.includes('Descuento 10%') && t.includes('$36.000') && t.includes('$324.000') && t.includes('$224.000'), 'PDF: precio sin descuento, descuento, total con descuento y saldo ($405.000 − $100.000)');
        check(!t.includes('Amigos de la encargada'), 'PDF: el motivo del descuento es interno y no sale'); }
      { const ml = await api(`/api/admin/reservas/${rd.id}/mail/confirmada`); check(ml.codigo === 200 && ml.j.html.includes('Descuento 10%') && ml.j.html.includes('$324.000') && ml.j.html.includes('$224.000') && !ml.j.html.includes('Amigos de la encargada'), 'mail de confirmación: muestra el descuento y el saldo, sin el motivo'); }
      // cambiar a precio especial por noche (baja por cantidad de noches)
      q = await api('/api/admin/reservas/' + rd.id, 'PUT', { importe: 360000, descuento: { modo: 'noche', valor: 100000, motivo: '3 noches' } });
      check(q.codigo === 200 && q.j.reserva.importe === 300000 && q.j.reserva.descuento.monto === 60000 && q.j.reserva.total === '$300.000 (3 noches × $100.000, precio especial)', 'precio especial por noche: 3 × $100.000 = $300.000');
      q = await api('/api/admin/reservas/' + rd.id, 'PUT', { importe: 360000, descuento: { modo: 'monto', valor: 50000 } });
      check(q.codigo === 200 && q.j.reserva.importe === 310000 && q.j.reserva.descuento.modo === 'monto', 'descuento en pesos: $360.000 − $50.000 = $310.000');
      q = await api('/api/admin/reservas/' + rd.id, 'PUT', { importe: 360000, descuento: { modo: 'monto', valor: 999999 } }); check(q.codigo === 400, 'editar con un descuento inválido se rechaza');
      // si cambian las fechas, el descuento se vuelve a aplicar sobre el nuevo precio
      q = await api('/api/admin/reservas/' + rd.id, 'PUT', { salida: fecha(124) });
      check(q.codigo === 200 && q.j.reserva.descuento.lista === 480000 && q.j.reserva.importe === 430000, `cambian las fechas: se recalcula la base (4 noches) y se mantiene el descuento`);
      q = await api('/api/admin/reservas/' + rd.id, 'PUT', { importe: 600000, descuento: null });
      check(q.codigo === 200 && q.j.reserva.importe === 600000 && !q.j.reserva.descuento && q.j.reserva.historial.some((h) => /Descuento quitado/.test(h.texto)), 'quitar el descuento vuelve al total sin descuento');
      // el total cargado a mano también admite descuento
      q = await api('/api/admin/reservas', 'POST', { cabana: 3, llegada: fecha(120), salida: fecha(122), nombre: 'Marta Prueba', telefono: '3444666111', personas: 2, importe: 280000, descuento: { modo: 'porcentaje', valor: 15 } });
      check(q.codigo === 200 && q.j.reserva.importe === 238000 && q.j.reserva.descuento.lista === 280000, 'descuento sobre un total cargado a mano: $280.000 − 15% = $238.000');
      // la web pública no muestra nada del descuento
      const pub = await api('/api/checkin/' + (await api('/api/admin/todo')).j.reservas.find((r) => r.id === rd.id).token, 'GET', null, true);
      check(pub.codigo === 200 && !JSON.stringify(pub.j).includes('escuento') && !JSON.stringify(pub.j).includes('importe'), 'el link del huésped no muestra el descuento');
      if (extra && extra.notion) {
        extra.notion.faltan.add('Descuento');
        q = await D({ modo: 'porcentaje', valor: 10 }, { llegada: fecha(130), salida: fecha(132) });
        check(q.codigo === 200 && q.j.reserva.importe === 216000, 'sin la columna "Descuento" en Notion la reserva se guarda igual, con el total descontado');
        extra.notion.faltan.delete('Descuento');
        await api('/api/admin/reservas/' + q.j.reserva.id, 'PUT', { estado: 'cancelada' });
      }
      // se limpia lo de esta prueba (reservas canceladas y la seña borrada) para no tocar las cuentas de más abajo
      const td = (await api('/api/admin/todo')).j;
      for (const r of td.reservas.filter((r) => r.huesped === rd.huesped)) await api('/api/admin/reservas/' + r.id, 'PUT', { estado: 'cancelada' });
      for (const mv of td.movimientos.filter((mv) => mv.reserva === rd.id)) await api('/api/admin/movimientos/' + mv.id, 'DELETE'); }
    // cargadas a mano SIN teléfono: la misma persona no se duplica en Huéspedes
    { const a = await api('/api/admin/reservas', 'POST', { cabana: 1, llegada: fecha(90), salida: fecha(92), nombre: 'Sin Telefono Prueba', personas: 2 });
      const b2 = await api('/api/admin/reservas', 'POST', { cabana: 2, llegada: fecha(90), salida: fecha(92), nombre: 'sin teléfono  prueba', personas: 2 });
      check(a.codigo === 200 && b2.codigo === 200 && a.j.reserva.huesped === b2.j.reserva.huesped, 'sin teléfono: el mismo nombre queda como un solo huésped');
      const c3 = await api('/api/admin/reservas', 'POST', { cabana: 3, llegada: fecha(90), salida: fecha(92), nombre: 'Otra Persona', email: 'otra@mail.com', personas: 2 });
      check(c3.codigo === 200 && c3.j.reserva.huesped !== a.j.reserva.huesped, 'otra persona sin teléfono es otro huésped');
      for (const z of [a, b2, c3]) await api('/api/admin/reservas/' + z.j.reserva.id, 'PUT', { estado: 'cancelada' }); }
    // Días cerrados (limpieza entre reservas): bloquean la web y no se pueden reservar; se abren de nuevo
    { const des = fecha(100), has = fecha(101);
      let x2 = await api('/api/admin/cierres', 'POST', { cabanas: [1, 2], desde: des, hasta: has, motivo: 'Limpieza' });
      check(x2.codigo === 200 && x2.j.cierres.length === 2 && x2.j.cierres.every((c) => c.estado === 'cerrado' && !c.huesped), 'cerrar días en 2 cabañas');
      x2 = await api('/api/disponibilidad?cabana=1', 'GET', null, true); check(x2.j.dias[des] && x2.j.dias[has] && !x2.j.dias[fecha(102)], 'la web los muestra no disponibles (incluye el día "hasta")');
      x2 = await api('/api/admin/reservas', 'POST', { cabana: 1, llegada: des, salida: fecha(102), nombre: 'Choca Cierre', telefono: '3444000111', personas: 2 }); check(x2.codigo === 409, 'no se puede reservar un día cerrado');
      x2 = await api('/api/admin/cierres', 'POST', { cabanas: [1], desde: des, hasta: des }); check(x2.codigo === 409, 'no se puede cerrar dos veces el mismo día');
      x2 = await api('/api/admin/reservas', 'POST', { cabana: 2, llegada: fecha(98), salida: des, nombre: 'Sale En Cierre', telefono: '3444000222', personas: 2 }); check(x2.codigo === 200, 'una estadía puede terminar justo cuando empieza un cierre (limpian en el cierre)');
      await api('/api/admin/reservas/' + x2.j.reserva.id, 'PUT', { estado: 'cancelada' });
      const ci = (await api('/api/admin/todo')).j.reservas.filter((r) => r.estado === 'cerrado');
      for (const c of ci) await api('/api/admin/cierres/' + c.id, 'DELETE');
      x2 = await api('/api/disponibilidad?cabana=1', 'GET', null, true); check(!x2.j.dias[des], 'abrir de nuevo: el día vuelve a estar libre');
      x2 = await api('/api/admin/cierres', 'POST', { cabanas: [2], desde: fecha(51), hasta: fecha(51) }); check(x2.codigo === 409, 'no se puede cerrar un día que ya tiene una reserva'); }
    // seña cargada con "Registrar cobro" y después confirmada: confirmar no agrega cobros (caso CE-0015, 08/12)
    { const a = await api('/api/admin/reservas', 'POST', { cabana: 3, llegada: fecha(100), salida: fecha(103), nombre: 'Sena Antes', telefono: '3444777999', personas: 2 });
      const ida = a.j.reserva.id;
      await api(`/api/admin/reservas/${ida}/cobro`, 'POST', { monto: 50000, medio: 'Transferencia', rubro: 'Seña' });
      const c = await api('/api/admin/reservas/' + ida, 'PUT', { estado: 'confirmada' });
      const mv = (await api('/api/admin/movimientos')).j.movimientos.filter((q) => q.reserva === ida);
      check(c.codigo === 200 && c.j.reserva.estado === 'confirmada' && mv.length === 1 && mv[0].monto === 50000 && mv[0].rubro === 'Seña', 'seña ya cargada + confirmar: queda confirmada con un solo cobro de seña');
      await api('/api/admin/movimientos/' + mv[0].id, 'DELETE'); await api('/api/admin/reservas/' + ida, 'PUT', { estado: 'cancelada' }); }
    // "Cliente ya cargado": se elige la ficha existente y la reserva queda en ese huésped aunque cambie el nombre escrito
    { const a = await api('/api/admin/reservas', 'POST', { huesped: rc.huesped, cabana: 3, llegada: fecha(95), salida: fecha(97), nombre: 'Cobro Prueba', personas: 2 });
      check(a.codigo === 200 && a.j.reserva.huesped === rc.huesped, 'cliente ya cargado: la reserva nueva queda en su ficha');
      await api('/api/admin/reservas/' + a.j.reserva.id, 'PUT', { estado: 'cancelada' }); }
    x = await api(`/api/admin/reservas/${rc.id}/cobro`, 'POST', { monto: 364000, medio: 'Efectivo', rubro: 'Saldo de estadía' });
    check(x.codigo === 200 && x.j.reserva.sena.startsWith('$520.000'), 'registrar saldo: suma lo cobrado');
    x = await api('/api/admin/reservas/' + rc.id, 'PUT', { importe: 500000 }); check(x.j.reserva.importe === 500000 && x.j.reserva.total === '$500.000', 'editar el total acordado a mano');
    x = await api('/api/admin/movimientos', 'POST', { tipo: 'Gasto', rubro: 'Luz', fecha: fecha(-3), monto: 45000, cabana: 'General', medio: 'Transferencia', concepto: 'Factura de luz' });
    check(x.codigo === 200 && x.j.movimiento.cargadoPor, 'cargar un gasto');
    const gasto = x.j.movimiento;
    x = await api('/api/admin/movimientos', 'POST', { tipo: 'Gasto', rubro: 'Sueldos', fecha: fecha(-3), monto: 100 }); check(x.codigo === 400, 'rubro inexistente → rechazado');
    x = await api('/api/admin/movimientos', 'POST', { tipo: 'Gasto', rubro: 'Gas', fecha: fecha(-3), monto: -5 }); check(x.codigo === 400, 'monto negativo → rechazado');
    x = await api('/api/admin/movimientos', 'POST', { tipo: 'Gasto', rubro: 'Insumos', fecha: fecha(-1), monto: 12000, cabana: 1, foto: FOTO });
    check(x.codigo === 200 && x.j.movimiento.comprobante, 'gasto con foto del ticket');
    x = await api('/api/admin/movimientos/' + gasto.id, 'PUT', { monto: 47000 }); check(x.j.movimiento.monto === 47000, 'editar un gasto');
    x = await api('/api/admin/todo');
    const ings = x.j.movimientos.filter((q) => q.tipo === 'Ingreso').reduce((a, q) => a + q.monto, 0);
    const gas = x.j.movimientos.filter((q) => q.tipo === 'Gasto').reduce((a, q) => a + q.monto, 0);
    check(ings === 520000 && gas === 59000 && x.j.rubros.Gasto.includes('Luz'), `el panel recibe los movimientos (ingresos ${ings}, gastos ${gas})`);
    x = await api('/api/admin/movimientos/' + gasto.id, 'DELETE'); check(x.codigo === 200, 'borrar un gasto');
    x = await api('/api/admin/movimientos'); check(x.j.movimientos.length === 3, 'queda borrado');
    if (extra) {
      const mv = extra.puente.estado.movimientos || {};
      check(Object.keys(mv).length === 3 && !mv[gasto.id], 'Drive: la hoja Movimientos tiene los 3 que quedan (el borrado se sacó)');
    }

    // --- mails: recordatorio 2 días antes (cron) ---
    x = await api('/api/cron/recordatorios', 'GET', null, true); check(x.codigo === 401, 'el recordatorio automático sin la clave del cron → 401');
    x = await api('/api/admin/reservas', 'POST', { cabana: 1, llegada: fechaAR(2), salida: fechaAR(4), nombre: 'Mail Prueba', telefono: '3444 202020', email: 'mailprueba@ejemplo.com', personas: 2, estado: 'confirmada' });
    const rm = x.j.reserva; check(x.codigo === 200, 'reserva manual confirmada con email');
    x = await api('/api/admin/reservas', 'POST', { cabana: 3, llegada: fechaAR(2), salida: fechaAR(3), nombre: 'Recuerdo Prueba', telefono: '3444 303030', personas: 2, estado: 'confirmada' });
    const rr = x.j.reserva; check(!(rr.mails && rr.mails.confirmada), 'sin email no se intenta mandar nada');
    x = await api('/api/admin/reservas', 'POST', { cabana: 3, llegada: fechaAR(6), salida: fechaAR(8), nombre: 'Lejos Prueba', telefono: '3444 404040', email: 'lejos@ejemplo.com', personas: 2, estado: 'confirmada' });
    x = await api('/api/admin/todo'); const hr = x.j.huespedes.find((q) => q.id === rr.huesped);
    x = await api('/api/admin/huespedes/' + hr.id, 'PUT', { email: 'no-es-mail' }); check(x.codigo === 400, 'la ficha no acepta un email mal escrito');
    await api('/api/admin/huespedes/' + hr.id, 'PUT', { email: 'recuerdo@ejemplo.com' });
    const cron = () => fetch(base + '/api/cron/recordatorios', { headers: { Authorization: 'Bearer cron-prueba' } }).then((q) => q.json());
    let c1 = await cron();
    if (extra) {
      const conf = extra.mail.estado.enviados.find((q) => q.para === 'mailprueba@ejemplo.com');
      check(conf && conf.html.includes('Ejemplo-Sauce') && conf.html.includes('clave-de-prueba'), 'el mail de confirmación trae el wifi cargado en Notion');
      check(c1.enviados.join() === rr.codigo, `el cron manda el recordatorio solo a quien llega en 2 días y no recibió la confirmación hoy (${c1.enviados.join()})`);
      const rec = extra.mail.estado.enviados.find((q) => q.para === 'recuerdo@ejemplo.com');
      check(rec && rec.asunto.startsWith('Te esperamos') && rec.html.includes('check-in online') && !rec.html.includes('Wifi de tu'), 'recordatorio con check-in, sin wifi si la cabaña no lo tiene cargado');
      const c2 = await cron(); check(c2.enviados.length === 0, 'el recordatorio no se repite');
      check(!extra.mail.estado.enviados.some((q) => q.para === 'lejos@ejemplo.com' && q.asunto.startsWith('Te esperamos')), 'a quien llega en 6 días todavía no se le manda');
      extra.mail.estado.fallar = true;
      x = await api(`/api/admin/reservas/${rm.id}/mail/confirmada`, 'POST', {}); check(x.codigo === 502, 'si Gmail falla, el panel avisa');
      x = await api('/api/admin/todo'); check(/Gmail caído/.test((x.j.reservas.find((q) => q.id === rm.id).mails || {}).confirmadaError || ''), 'y queda anotado el error para reintentar');
      extra.mail.estado.fallar = false;
      x = await api(`/api/admin/reservas/${rm.id}/mail/confirmada`, 'POST', {}); check(x.codigo === 200 && !x.j.reserva.mails.confirmadaError, 'reenviar desde el panel con Gmail andando → sale');
      check(x.j.correo === undefined && (await api('/api/admin/todo')).j.correo === true, 'el panel sabe que los mails están activos');
    } else {
      check(c1.sinConfigurar === true, 'modo local: sin Gmail configurado el cron no manda nada');
      x = await api(`/api/admin/reservas/${rm.id}/mail/confirmada`, 'POST', {}); check(x.codigo === 502 && /configurad/.test(x.j.error), 'mandar a mano sin Gmail configurado → avisa');
    }
    x = await api(`/api/admin/reservas/${rc.id}/mail/recordatorio`, 'GET'); check(x.codigo === 200 && x.j.html.includes('Faltan') === false && x.j.html.includes('FALTAN 2 DÍAS'), 'vista previa del recordatorio');

    x = await api('/api/admin/huespedes/' + h1.id, 'PUT', { notas: 'Viene con perro', telefono: '3444 15 123456' }); check(x.j.huesped.notas === 'Viene con perro' && x.j.huesped.telefono === '5493444123456', 'editar ficha del huésped');

    x = await api('/api/admin/clave', 'POST', { actual: 'mal', nueva: 'nuevaclave99' }); check(x.codigo === 400, 'cambiar contraseña exige la actual');
    const vieja = galleta;
    x = await api('/api/admin/clave', 'POST', { actual: 'clavedos123', nueva: 'nuevaclave99' }); check(x.codigo === 200, 'cambio de contraseña');
    const r = await fetch(base + '/api/admin/todo', { headers: { Cookie: vieja } }); check(r.status === 401, 'la sesión vieja deja de valer después del cambio');
    x = await api('/api/admin/todo'); check(x.codigo === 200, 'la sesión nueva sigue andando');
    const cookieCruda = await fetch(base + '/api/admin/todo', { headers: { Cookie: 'sjs=' + Buffer.from(JSON.stringify({ u: 'dueno', h: 'x', exp: 9e15 })).toString('base64url') + '.firmafalsa' } });
    check(cookieCruda.status === 401, 'una cookie falsificada no entra');
    for (const pag of ['/', '/panel', '/checkin']) { const q = await fetch(base + pag); check(q.status === 200, `página ${pag} carga`); }
    { const q = await fetch(base + '/panel'); const csp = q.headers.get('content-security-policy') || ''; check(/script-src 'self'(;|$)/.test(csp) && /frame-ancestors 'none'/.test(csp), 'las páginas salen con Content-Security-Policy (sin scripts en línea)'); }
    for (const pag of ['/', '/panel', '/checkin']) { const t = await (await fetch(base + pag)).text(); check(!/<script>/.test(t), `${pag} no tiene scripts en línea (los bloquearía la CSP)`); }
    const priv = await fetch(base + '/../datos/db.json'); check(priv.status !== 200 || !(await priv.text()).includes('reservas'), 'no se puede leer la base desde afuera');
  } catch (e) { fallas++; console.log('  ✗ error: ' + e.stack); }
  if (/Error|error/.test(log) && !extra) console.log('  (log del servidor)\n' + log);
  hijo.kill();
}

(async () => {
  await correr('Modo local (archivo JSON)', { __base: 'local', CRON_SECRET: 'cron-prueba' });
  const notion = notionFalso('secret_prueba'); const puente = puenteFalso('clave-prueba'); const mail = mailFalso('clave-mail');
  const pN = await escuchar(notion.srv); const pP = await escuchar(puente.srv); const pM = await escuchar(mail.srv);
  await correr('Modo producción simulado (Notion + Drive falsos)', {
    __base: 'notion', NOTION_TOKEN: 'secret_prueba', NOTION_PAGINA: notion.PAGINA, NOTION_API: `http://127.0.0.1:${pN}/v1/`,
    DRIVE_PUENTE_URL: `http://127.0.0.1:${pP}/exec`, DRIVE_PUENTE_CLAVE: 'clave-prueba', SESSION_SECRET: 'secreto-de-prueba', CODIGO_ALTA: 'alta-123',
    MAIL_PUENTE_URL: `http://127.0.0.1:${pM}/`, MAIL_PUENTE_CLAVE: 'clave-mail', CRON_SECRET: 'cron-prueba'
  }, { notion, puente, mail });
  notion.srv.close(); puente.srv.close(); mail.srv.close();
  console.log(`\n${pasos - fallas}/${pasos} controles OK${fallas ? ` · ${fallas} FALLARON` : ''}\n`);
  process.exit(fallas ? 1 : 0);
})();
