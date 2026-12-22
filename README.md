# Cabañas — web de reservas y panel de gestión (v2, en desarrollo)

Copia de trabajo de la web y el sistema de reservas que desarrollé para un complejo de tres cabañas. El sistema original está en uso y es privado. Esta copia usa **solo datos inventados**, con nombre, logo, fotos y colores propios, y la sigo desarrollando.

**Demo:** https://cabanas-jp0rt4ls.vercel.app

- **Panel:** [/panel](https://cabanas-jp0rt4ls.vercel.app/panel). Se abre sin contraseña.
- **Check-in online de ejemplo:** [/checkin?t=cafe…](https://cabanas-jp0rt4ls.vercel.app/checkin?t=cafecafecafecafecafecafecafecafe).

Se puede recorrer todo, pero la demo no guarda reservas ni cambios.

![Portada de la web pública](docs/web.jpg)

## Qué problema resuelve

Antes las reservas se anotaban a mano y se coordinaban solo por WhatsApp, con riesgo de dar dos veces los mismos días. Con el sistema:

1. **El huésped pide la reserva en la web.** Elige cabaña y fechas en un calendario que muestra los días libres, en espera y reservados, y ve el precio total. La reserva queda **pendiente** 24 h y se abre WhatsApp con el pedido listo.
2. **El dueño la confirma desde el panel.** Pide la seña con una plantilla; cuando llega, **confirma** y los días pasan a reservados. Si no se confirma en 24 h, los días se liberan solos.
3. **El huésped hace el check-in online.** Unos días antes recibe un link para cargar la hora de llegada, las personas, el DNI y la patente.
4. **El panel sigue la estadía:** en estadía, aviso de salida, finalizada y pedido de reseña. Cada paso queda en el historial de la reserva.

Además, el panel tiene:

- **Calendario de las tres cabañas** y carga manual de reservas, con descuentos.
- **Días cerrados** para limpieza o arreglos.
- **Huéspedes** y su historial.
- **Ingresos y gastos** por rubro, con foto del comprobante.
- **PDF de confirmación** y **mails** de confirmación y recordatorio.
- **Copia en Google Drive** de cada reserva y una planilla resumen.

![Panel: solicitudes por confirmar y huéspedes en las cabañas](docs/panel.jpg)

## Cómo está hecho

- **Front:** HTML, CSS y JavaScript sin frameworks (`public/`). La Content-Security-Policy no permite scripts en línea.
- **API:** una función de Vercel en Node (`api/index.js`) con toda la lógica en `lib/rutas.js`. Valida reglas como no pisar días ocupados y dejar libre la noche de salida para limpiar.
- **Datos:** Notion (`lib/store-notion.js`), para que el dueño también pueda ver y corregir todo desde ahí. Hay dos almacenamientos más con la misma interfaz:
  - local, un archivo JSON (`lib/store-local.js`);
  - el de la demo, en memoria (`lib/store-demo.js`).
- **Drive y mails:** se manejan con dos "puentes" de Google Apps Script (`drive-puente/`). Las fotos de DNI van solo a Drive: no quedan en Notion, en Vercel ni en el repo.
- **Panel:** sesiones firmadas, contraseñas guardadas como hash scrypt y límite de intentos por IP.

## Cómo correrlo

Requisitos: Node 20 o más nuevo. No hay dependencias que instalar.

```bash
npm run local    # http://localhost:3000 · panel en /panel
npm test         # prueba completa: 268 controles con Notion y Drive simulados
```

Sin configuración arranca en **modo demo**: datos inventados en memoria, panel sin contraseña y nada se guarda.

Para desarrollar con un archivo local que sí guarda, usá `MODO_LOCAL=1 npm run local`. Para usarlo con Notion, copiá `.env.example` a `.env` y completá las variables.

## Datos de ejemplo

Todo lo que se ve en el repo y en la demo es inventado:

- **Nombres:** el complejo ("Cabañas Ejemplo"), la ciudad ("Villa Ejemplo"), las cabañas, los huéspedes, los teléfonos y los mails.
- **Precios:** son inventados.
- **La temporada:** 41 reservas en todos los estados, cobros y gastos (`demo/datos-demo.json`).
  - La genera `npm run demo:generar`.
  - Las fechas son relativas a hoy, así que la demo siempre se ve en temporada.
- **Fotos:** son ilustraciones dibujadas para esta copia, no fotos del lugar.
- **Mapa:** es un mapa ilustrado, sin la ubicación real.
- **Logo y colores:** son propios de esta copia, distintos de los del complejo original.

El repo no tiene claves, contraseñas ni direcciones de servicios reales: todo va por variables de entorno (ver `.env.example`). La demo publicada no tiene ninguna variable configurada ni se conecta a Notion, Drive o mail.
