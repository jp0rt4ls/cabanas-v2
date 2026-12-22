// Servidor para probar en la PC o en el wifi de casa. Sin dependencias: solo Node.js 20+.
//   node servidor-local.js            -> datos en ./datos (archivo JSON)
//   con NOTION_TOKEN y NOTION_PAGINA  -> usa Notion (igual que Vercel)
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { manejar, db } = require('./lib/rutas');

const PUERTO = Number(process.argv[2] || process.env.PUERTO || 3000);
const PUB = path.join(__dirname, 'public');
// Mismas cabeceras de seguridad que en Vercel (vercel.json), para probar la CSP en la PC.
const CABECERAS = (() => { try { return (JSON.parse(fs.readFileSync(path.join(__dirname, 'vercel.json'), 'utf8')).headers || []).find((h) => h.source === '/(.*)').headers.reduce((o, h) => ({ ...o, [h.key]: h.value }), {}); } catch { return {}; } })();
const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

function leerCuerpo(req, max = 4.5e6) { // mismo tope que Vercel
  return new Promise((ok, mal) => {
    let tam = 0; const partes = [];
    req.on('data', (c) => { tam += c.length; if (tam > max) { mal(Object.assign(new Error('El envío es demasiado grande'), { codigo: 413 })); req.destroy(); } else partes.push(c); });
    req.on('end', () => { try { ok(partes.length ? JSON.parse(Buffer.concat(partes).toString('utf8')) : {}); } catch { ok({}); } });
    req.on('error', mal);
  });
}
function estatico(res, ruta) {
  if (ruta === '/') ruta = '/index.html';
  else if (!path.extname(ruta)) ruta += '.html'; // igual que cleanUrls de Vercel: /panel -> panel.html
  const f = path.normalize(path.join(PUB, ruta));
  if (!f.startsWith(PUB)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('No encontrado'); }
    res.writeHead(200, { ...CABECERAS, 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://local');
  const ruta = decodeURIComponent(url.pathname);
  try {
    if (!ruta.startsWith('/api/')) return estatico(res, ruta);
    const cuerpo = ['POST', 'PUT'].includes(req.method) ? await leerCuerpo(req) : {};
    const out = await manejar({ metodo: req.method, ruta, query: Object.fromEntries(url.searchParams), cuerpo, cookie: req.headers.cookie, ip: req.socket.remoteAddress || '', autorizacion: String(req.headers.authorization || '') });
    const cab = { 'Cache-Control': 'no-store' }; if (out.cookie) cab['Set-Cookie'] = out.cookie;
    if (out.binario) { res.writeHead(200, { ...cab, 'Content-Type': out.tipo, 'Content-Disposition': `attachment; filename="${out.nombre}"` }); return res.end(out.binario); }
    if (out.archivo) { res.writeHead(200, { ...cab, 'Content-Type': TIPOS[path.extname(out.archivo)] || 'image/jpeg' }); return fs.createReadStream(out.archivo).pipe(res); }
    res.writeHead(out.codigo, { ...cab, 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(out.cuerpo));
  } catch (e) {
    console.error(e);
    if (!res.headersSent) { res.writeHead(e.codigo || 500, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ error: e.message || 'Error inesperado' })); }
  }
}).listen(PUERTO, '0.0.0.0', () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
  console.log(`\n  Cabañas Ejemplo · servidor local (datos: ${db.tipo})\n`);
  console.log(`  En esta PC:        http://localhost:${PUERTO}`);
  ips.forEach((ip) => console.log(`  Desde el celular:  http://${ip}:${PUERTO}   (mismo wifi)`));
  console.log('\n  Panel: /panel  ·  La primera vez te pide crear las contraseñas del dueño y la encargada.\n');
});
