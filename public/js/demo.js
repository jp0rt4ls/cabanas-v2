// Demo pública: si el sitio corre con los datos de ejemplo (sin base real),
// muestra una franja arriba avisando que todo es inventado y que no se guarda nada.
(function () {
  fetch('/api/demo').then(function (r) { return r.ok ? r.json() : {}; }).then(function (j) {
    if (!j.demo) return;
    document.documentElement.classList.add('es-demo');
    var f = document.createElement('div');
    f.className = 'franja-demo';
    f.textContent = 'Demo con datos inventados: podés recorrer todo, pero no se guardan reservas ni cambios.';
    document.body.prepend(f);
  }).catch(function () {});
})();
