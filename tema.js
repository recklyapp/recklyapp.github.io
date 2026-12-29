// Reckly · Tema (claro, oscuro o automático según el celular).
// Se carga en el <head> antes de pintar la página, para que la app nunca "parpadee"
// en blanco al abrirse en modo oscuro. Lee la preferencia guardada en los ajustes.
(function(){
  'use strict';
  var SETTINGS_KEY = 'finanzas-settings';
  var COLOR_BARRA = { claro: '#f0f3f7', oscuro: '#0e1522' };
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function preferencia(){
    // Primero la clave propia del tema (la escribe Ajustes › Tema); luego los ajustes generales.
    try {
      var propio = localStorage.getItem('reckly-tema');
      if (propio === 'claro' || propio === 'oscuro' || propio === 'sistema') return propio;
    } catch (e) {}
    try {
      var s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
      return (s && (s.tema === 'claro' || s.tema === 'oscuro')) ? s.tema : 'sistema';
    } catch (e) { return 'sistema'; }
  }
  function resolver(pref){
    if (pref === 'claro' || pref === 'oscuro') return pref;
    return (mq && mq.matches) ? 'oscuro' : 'claro';
  }
  function aplicar(pref){
    pref = pref || preferencia();
    var tema = resolver(pref);
    var raiz = document.documentElement;
    if (raiz.getAttribute('data-tema') === tema) return tema;
    raiz.setAttribute('data-tema', tema);
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < metas.length; i++) metas[i].setAttribute('content', COLOR_BARRA[tema]);
    try { window.dispatchEvent(new CustomEvent('reckly-tema', { detail: { tema: tema, pref: pref } })); } catch (e) {}
    return tema;
  }

  if (/SamsungBrowser/i.test(navigator.userAgent || '')) document.documentElement.classList.add('samsung');
  aplicar();
  // En "Automático", la app cambia sola cuando el celular pasa de claro a oscuro.
  if (mq) {
    var alCambiar = function(){ if (preferencia() === 'sistema') aplicar('sistema'); };
    if (mq.addEventListener) mq.addEventListener('change', alCambiar);
    else if (mq.addListener) mq.addListener(alCambiar);
  }
  // Respaldo: al volver a la app (por ejemplo, después de cambiar el tema en los ajustes del
  // celular) se revisa de nuevo, por si el sistema no avisó del cambio.
  document.addEventListener('visibilitychange', function(){ if (!document.hidden) aplicar(); });
  window.addEventListener('focus', function(){ aplicar(); });
  window.addEventListener('pageshow', function(){ aplicar(); });
  // Si otra pestaña o el registro rápido cambian el tema, se aplica aquí también.
  window.addEventListener('storage', function(e){ if (e.key === SETTINGS_KEY || e.key === 'reckly-tema') aplicar(); });

  window.RecklyTema = { aplicar: aplicar, preferencia: preferencia, resolver: resolver };
})();
