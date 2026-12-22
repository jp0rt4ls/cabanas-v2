// Función de Vercel: todas las rutas /api/* llegan acá (ver vercel.json). La lógica está en lib/rutas.js.
'use strict';
const { manejar } = require('../lib/rutas');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const { ruta: r, ...query } = req.query || {};
    const ruta = '/api/' + (Array.isArray(r) ? r.join('/') : String(r || ''));
    let cuerpo = req.body || {};
    if (typeof cuerpo === 'string') { try { cuerpo = JSON.parse(cuerpo); } catch { cuerpo = {}; } }
    // IP del visitante según Vercel (x-real-ip la pone la plataforma; el cliente no la puede falsear).
    const ip = String(req.headers['x-real-ip'] || req.headers['x-vercel-forwarded-for'] || '').split(',')[0].trim() || String(req.headers['x-forwarded-for'] || '').split(',').pop().trim();
    const out = await manejar({ metodo: req.method, ruta, query, cuerpo, cookie: req.headers.cookie, ip, seguro: true, autorizacion: String(req.headers.authorization || '') });
    if (out.cookie) res.setHeader('Set-Cookie', out.cookie);
    if (out.archivo) return res.status(404).json({ error: 'No existe' }); // en Vercel no hay archivos locales
    if (out.binario) { res.statusCode = 200; res.setHeader('Content-Type', out.tipo); res.setHeader('Content-Disposition', `attachment; filename="${out.nombre}"`); return res.end(out.binario); }
    res.status(out.codigo).json(out.cuerpo);
  } catch (e) {
    console.error('[api]', req.method, req.url, e);
    res.status(500).json({ error: 'Tuvimos un problema. Probá de nuevo en un minuto.' });
  }
};
