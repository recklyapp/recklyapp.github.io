// Reckly · Motor de notificaciones (Web Push, sin servidor propio)
//
// Cómo funciona:
//  1. Este teléfono crea su propia llave (VAPID, P-256) y se suscribe a los avisos.
//  2. Reckly escribe los textos y los CIFRA aquí mismo (RFC 8291, aes128gcm). Solo este
//     teléfono puede abrirlos: ni Google ni Apple, que los entregan, pueden leerlos.
//  3. La bandeja del usuario (su propio Google Apps Script) los envía a la hora elegida.
//
// Las funciones terminadas en "Reckly" son autónomas (no usan nada de afuera): la bandeja
// lleva exactamente este mismo código.
(function(){
  'use strict';

  // ---------- Funciones que también usa la bandeja ----------

  // Firma ES256 (ECDSA P-256 + SHA-256, k determinista RFC 6979). Apps Script no la trae, y
  // su documentación no confirma BigInt: por eso va con aritmética normal en trozos de 16 bits.
  // d, hash: 32 bytes (0-255). hmac(clave, datos): HMAC-SHA256 → 32 bytes. Devuelve r||s (64).
  function firmaP256Reckly(d, hash, hmac){
    var L = 16;
    function num(hex){ var a = [], i; for(i = 0; i < L; i++) a.push(parseInt(hex.substr(60 - i * 4, 4), 16)); return a; }
    function deBytes(b){ var a = [], i; for(i = 0; i < L; i++) a.push(((b[30 - i * 2] & 255) << 8) | (b[31 - i * 2] & 255)); return a; }
    function aBytes(a){ var b = [], i; for(i = L - 1; i >= 0; i--) b.push(a[i] >> 8, a[i] & 255); return b; }
    function cmp(a, b){ for(var i = L - 1; i >= 0; i--) if(a[i] !== b[i]) return a[i] > b[i] ? 1 : -1; return 0; }
    function cero(a){ for(var i = 0; i < L; i++) if(a[i]) return false; return true; }
    function restar(a, b){ var r = [], c = 0, i, t; for(i = 0; i < L; i++){ t = a[i] - b[i] - c; c = t < 0 ? 1 : 0; r.push(t + c * 65536); } return r; }
    // Campo módulo m (impar, 256 bits) con multiplicación de Montgomery.
    function campo(m){
      var i, x = 1, inv, R, uno;
      for(i = 0; i < 4; i++) x = (x * ((2 - m[0] * x) & 65535)) & 65535;
      inv = (65536 - x) & 65535;
      function sumar(a, b){
        var r = [], c = 0, j, t;
        for(j = 0; j < L; j++){ t = a[j] + b[j] + c; c = t > 65535 ? 1 : 0; r.push(t & 65535); }
        return c || cmp(r, m) >= 0 ? restar(r, m) : r;
      }
      function quitar(a, b){ return cmp(a, b) >= 0 ? restar(a, b) : restar(sumarSin(a, m), b); }
      function sumarSin(a, b){ // puede pasar de 256 bits: el último trozo conserva el exceso
        var r = [], c = 0, j, t;
        for(j = 0; j < L; j++){ t = a[j] + b[j] + c; if(j < L - 1){ c = t > 65535 ? 1 : 0; r.push(t & 65535); } else r.push(t); }
        return r;
      }
      function mul(a, b){
        var t = [], j, k, c, s, q;
        for(j = 0; j < L + 2; j++) t.push(0);
        for(j = 0; j < L; j++){
          c = 0;
          for(k = 0; k < L; k++){ s = t[k] + a[j] * b[k] + c; t[k] = s % 65536; c = Math.floor(s / 65536); }
          s = t[L] + c; t[L] = s % 65536; t[L + 1] = Math.floor(s / 65536);
          q = (t[0] * inv) & 65535;
          c = Math.floor((t[0] + q * m[0]) / 65536);
          for(k = 1; k < L; k++){ s = t[k] + q * m[k] + c; t[k - 1] = s % 65536; c = Math.floor(s / 65536); }
          s = t[L] + c; t[L - 1] = s % 65536; t[L] = t[L + 1] + Math.floor(s / 65536);
        }
        k = t.slice(0, L);
        return t[L] || cmp(k, m) >= 0 ? restar(k, m) : k;
      }
      R = []; for(i = 0; i < L; i++) R.push(i ? 0 : 1);
      for(i = 0; i < 512; i++) R = sumar(R, R);           // 2^512 mod m
      uno = []; for(i = 0; i < L; i++) uno.push(i ? 0 : 1);
      function entrar(a){ return mul(cmp(a, m) >= 0 ? restar(a, m) : a, R); }
      function salir(a){ return mul(a, uno); }
      function invertir(a){ // a^(m-2)
        var e = m.slice(), r = entrar(uno), j;
        e[0] -= 2;
        for(j = 255; j >= 0; j--){ r = mul(r, r); if((e[j >> 4] >> (j & 15)) & 1) r = mul(r, a); }
        return r;
      }
      return { sumar: sumar, quitar: quitar, mul: mul, entrar: entrar, salir: salir, invertir: invertir };
    }
    var p = num('ffffffff00000001000000000000000000000000ffffffffffffffffffffffff');
    var n = num('ffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
    var P = campo(p), N = campo(n);
    var G = { x: P.entrar(num('6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296')),
      y: P.entrar(num('4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')), z: P.entrar(num(new Array(64).join('0') + '1')) };
    function doblar(a){ // coordenadas jacobianas, curva con a = -3
      if(!a) return null;
      var d1 = P.mul(a.z, a.z), g = P.mul(a.y, a.y), b = P.mul(a.x, g), t = P.mul(P.quitar(a.x, d1), P.sumar(a.x, d1));
      var al = P.sumar(P.sumar(t, t), t), b2 = P.sumar(b, b), b4 = P.sumar(b2, b2), b8 = P.sumar(b4, b4);
      var x = P.quitar(P.mul(al, al), b8), yz = P.sumar(a.y, a.z), z = P.quitar(P.quitar(P.mul(yz, yz), g), d1);
      var g2 = P.mul(g, g), h = P.sumar(g2, g2); h = P.sumar(h, h); h = P.sumar(h, h);
      return { x: x, y: P.quitar(P.mul(al, P.quitar(b4, x)), h), z: z };
    }
    function juntar(a, b){
      if(!a) return b; if(!b) return a;
      var z1 = P.mul(a.z, a.z), z2 = P.mul(b.z, b.z), u1 = P.mul(a.x, z2), u2 = P.mul(b.x, z1);
      var s1 = P.mul(P.mul(a.y, b.z), z2), s2 = P.mul(P.mul(b.y, a.z), z1), h = P.quitar(u2, u1), r = P.quitar(s2, s1);
      if(cero(h)) return cero(r) ? doblar(a) : null;
      var h2 = P.mul(h, h), h3 = P.mul(h2, h), v = P.mul(u1, h2);
      var x = P.quitar(P.quitar(P.mul(r, r), h3), P.sumar(v, v));
      return { x: x, y: P.quitar(P.mul(r, P.quitar(v, x)), P.mul(s1, h3)), z: P.mul(P.mul(a.z, b.z), h) };
    }
    function porG(k){ // siempre suma (y descarta) para no variar con los bits de k
      var q = null, i, t;
      for(i = 255; i >= 0; i--){ q = doblar(q); t = juntar(q, G); if((k[i >> 4] >> (i & 15)) & 1) q = t; }
      return q;
    }
    var dn = deBytes(d), e = deBytes(hash);
    if(cero(dn) || cmp(dn, n) >= 0) throw new Error('Llave de avisos inválida');
    if(cmp(e, n) >= 0) e = restar(e, n);
    // k determinista (RFC 6979): no depende de ningún generador de azar.
    var V = [], K = [], i, semilla = aBytes(dn).concat(aBytes(e));
    for(i = 0; i < 32; i++){ V.push(1); K.push(0); }
    K = hmac(K, V.concat([0], semilla)); V = hmac(K, V);
    K = hmac(K, V.concat([1], semilla)); V = hmac(K, V);
    for(i = 0; i < 20; i++){
      V = hmac(K, V);
      var k = deBytes(V);
      if(!cero(k) && cmp(k, n) < 0){
        var q = porG(k), zi = P.invertir(q.z), r = P.salir(P.mul(q.x, P.mul(zi, zi)));
        if(cmp(r, n) >= 0) r = restar(r, n);
        var s = N.salir(N.mul(N.invertir(N.entrar(k)), N.sumar(N.entrar(e), N.mul(N.entrar(r), N.entrar(dn)))));
        if(!cero(r) && !cero(s)) return aBytes(r).concat(aBytes(s));
      }
      K = hmac(K, V.concat([0])); V = hmac(K, V);
    }
    throw new Error('No se pudo firmar el aviso');
  }

  // ¿El día "hoy" (AAAA-MM-DD) corresponde al día del mes elegido? En meses más cortos vale
  // el último día. quincenal: también 15 días después (o antes), igual que el reporte.
  function tocaAvisoReckly(dia, hoy, quincenal){
    var x = String(hoy).split('-').map(Number), ultimo = new Date(Date.UTC(x[0], x[1], 0)).getUTCDate();
    function es(d){ return Math.min(d, ultimo) === x[2]; }
    dia = Number(dia);
    if(!(dia >= 1 && dia <= 31)) return false;
    return es(dia) || (!!quincenal && es(dia <= 15 ? dia + 15 : dia - 15));
  }

  // ---------- Parte de la bandeja (Apps Script) ----------
  function codigoBandeja(){
    return `
// ---------- Notificaciones ----------
// Cada teléfono guarda aquí su suscripción y los textos YA CIFRADOS (esta bandeja no puede
// leerlos). La bandeja solo decide cuándo toca enviarlos: un recordatorio por la noche y,
// por la mañana, el día del reporte y las fechas límite de pago.
const MAX_AVISOS = 6;              // teléfonos
const MAX_PAGOS_AVISO = 15;        // días de pago distintos por teléfono
const AVISO_ID_RE = /^[a-f0-9]{32}$/;
const AVISO_B64_RE = /^[A-Za-z0-9_-]+$/;
// Solo los servicios de notificaciones de los navegadores: la bandeja no llama a nadie más.
const AVISO_URL_RE = /^https:\\/\\/(fcm\\.googleapis\\.com|jmt17\\.google\\.com|updates\\.push\\.services\\.mozilla\\.com|[a-z0-9-]{1,60}\\.notify\\.windows\\.com|[a-z0-9-]{1,60}\\.push\\.apple\\.com)\\/[A-Za-z0-9_.~:%\\/?=&+-]{8,900}$/;

${[firmaP256Reckly, tocaAvisoReckly].map(f=>f.toString()).join('\n')}

function b64_(bytes) { return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, ''); }
function deB64_(s) { while (s.length % 4) s += '='; return Utilities.base64DecodeWebSafe(s); }
function conSigno_(b) { return b.map(function (x) { x &= 255; return x > 127 ? x - 256 : x; }); }
function sinSigno_(b) { return b.map(function (x) { return x & 255; }); }

function cifrado_(v) { v = String(v || ''); return AVISO_B64_RE.test(v) && v.length >= 100 && v.length <= 1400 ? v : ''; }

function guardarAviso_(p) {
  const id = String(p.id || ''), e = String(p.e || ''), d = String(p.d || ''), k = String(p.k || ''), tz = String(p.tz || '');
  if (!AVISO_ID_RE.test(id)) return salida_({ ok: false, error: 'Teléfono inválido' });
  if (!AVISO_URL_RE.test(e)) return salida_({ ok: false, error: 'Servicio de notificaciones no admitido' });
  if (!AVISO_B64_RE.test(d) || d.length !== 43 || !AVISO_B64_RE.test(k) || k.length !== 87) return salida_({ ok: false, error: 'Llave de notificaciones inválida' });
  if (!TZ_RE.test(tz)) return salida_({ ok: false, error: 'Zona horaria inválida' });
  const h = Number(p.h), a = { id: id, e: e, d: d, k: k, tz: tz, h: h >= 1 ? 20 : 0, n: cifrado_(p.n), z: cifrado_(p.z), r: null, t: [] };
  if (!a.n) a.h = 0;
  const dia = function (v) { v = Math.round(Number(v)); return v >= 1 && v <= 31 ? v : 0; };
  if (p.r && dia(p.r.d) && cifrado_(p.r.b)) a.r = { d: dia(p.r.d), q: p.r.q ? 1 : 0, b: cifrado_(p.r.b) };
  (Array.isArray(p.t) ? p.t.slice(0, MAX_PAGOS_AVISO) : []).forEach(function (x) {
    if (x && dia(x.d) && cifrado_(x.b)) a.t.push({ d: dia(x.d), b: cifrado_(x.b) });
  });
  const json = JSON.stringify(a);
  if (json.length > 9000) return salida_({ ok: false, error: 'Demasiados avisos para un solo teléfono' });
  const otros = avisos_().filter(function (o) { return o.id !== id; });
  otros.forEach(function (o) { if (o.e === e) borrarAviso_(o.id); });   // el mismo teléfono, reinstalado
  if (otros.length >= MAX_AVISOS) return salida_({ ok: false, error: 'Ya hay ' + MAX_AVISOS + ' teléfonos con notificaciones' });
  props_().setProperty('aviso_' + id, json);
  asegurarAvisos_();
  return salida_({ ok: true });
}

function avisos_() {
  const todo = props_().getProperties(), lista = [];
  Object.keys(todo).forEach(function (c) {
    if (c.indexOf('aviso_') !== 0) return;
    try { const a = JSON.parse(todo[c]); if (a && AVISO_ID_RE.test(a.id)) lista.push(a); } catch (err) {}
  });
  return lista;
}
function borrarAviso_(id) { props_().deleteProperty('aviso_' + id); props_().deleteProperty('avest_' + id); }
function quitarAviso_(p) {
  if (!AVISO_ID_RE.test(String(p.id || ''))) return salida_({ ok: false, error: 'Teléfono inválido' });
  borrarAviso_(p.id);
  asegurarAvisos_();
  return salida_({ ok: true });
}
function borrarAvisos_() {
  avisos_().forEach(function (a) { borrarAviso_(a.id); });
  asegurarAvisos_();
}
// Último envío de cada teléfono: n / m = último día avisado (noche / mañana), c = respuesta.
function estadoAviso_(id) {
  try { return JSON.parse(props_().getProperty('avest_' + id) || '{}') || {}; } catch (err) { return {}; }
}
function guardarEstadoAviso_(id, est) { props_().setProperty('avest_' + id, JSON.stringify(est)); }
function resumenAvisos_() {
  return avisos_().map(function (a) { const s = estadoAviso_(a.id); return { id: a.id, c: s.c || 0, f: s.f || '', x: s.x || '' }; });
}

// Activadores diarios, según lo que tenga encendido cada teléfono (hora local, ±15 min):
//   8:30 reporte · 17:00 fecha límite de pago · 18:30 sortea la hora del recordatorio de hoy
//   21:30 respaldo, por si el activador de la hora sorteada no se pudo crear.
function asegurarAvisos_() {
  const quiere = {};
  let noche = false;
  avisos_().forEach(function (a) {
    if (a.r) quiere[a.tz + '|8|30'] = 1;
    if (a.t.length) quiere[a.tz + '|17|0'] = 1;
    if (a.h) { noche = true; quiere[a.tz + '|18|30'] = 1; quiere[a.tz + '|21|30'] = 1; }
  });
  if (!noche) quitarSueltos_(null);
  const lista = Object.keys(quiere).sort(), firma = lista.join(',');
  const hay = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'enviarAvisos'; });
  if (hay.length === lista.length && (props_().getProperty('avisosHoras') || '') === firma) return;
  hay.forEach(function (t) { ScriptApp.deleteTrigger(t); });
  lista.forEach(function (x) {
    const y = x.split('|');
    ScriptApp.newTrigger('enviarAvisos').timeBased().everyDays(1).atHour(Number(y[1])).nearMinute(Number(y[2])).inTimezone(y[0]).create();
  });
  props_().setProperty('avisosHoras', firma);
}

// Recordatorio a una hora distinta cada noche. Se sortea entre las 7:15 y las 9:30 p. m.
// porque Google puede ejecutar el activador 15 minutos antes o después: así siempre cae
// entre las 7 y las 10. Todos los teléfonos de una misma zona horaria comparten la hora.
function sortearNoche_(lista, ahora) {
  const horas = {};
  lista.forEach(function (a) {
    if (!a.h) return;
    const hoy = Utilities.formatDate(ahora, a.tz, 'yyyy-MM-dd'), min = minutos_(ahora, a.tz), est = estadoAviso_(a.id);
    if (min < 1080 || min >= 1140 || est.n === hoy || est.pd === hoy) return;
    if (!horas[a.tz]) horas[a.tz] = ahora.getTime() + (1155 + Math.floor(Math.random() * 136) - min) * 60000;
    est.pd = hoy; est.p = horas[a.tz];
    guardarEstadoAviso_(a.id, est);
  });
  const nuevas = Object.keys(horas);
  if (!nuevas.length) return;
  quitarSueltos_(ahora.getTime() - 3600000);
  const mapa = sueltos_();
  nuevas.forEach(function (tz) {
    try { mapa[ScriptApp.newTrigger('avisoNoche').timeBased().at(new Date(horas[tz])).create().getUniqueId()] = horas[tz]; } catch (err) {} // queda el de respaldo
  });
  props_().setProperty('avisosSueltos', JSON.stringify(mapa));
}
function minutos_(ahora, tz) { return Number(Utilities.formatDate(ahora, tz, 'H')) * 60 + Number(Utilities.formatDate(ahora, tz, 'm')); }
function sueltos_() { try { return JSON.parse(props_().getProperty('avisosSueltos') || '{}') || {}; } catch (err) { return {}; } }
// Los activadores de una sola vez no se borran solos: se quitan los anteriores a "limite" (null = todos).
function quitarSueltos_(limite, uid) {
  const mapa = sueltos_(), quedan = {};
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() !== 'avisoNoche') return;
    const id = t.getUniqueId();
    if (limite !== null && id !== uid && mapa[id] > limite) quedan[id] = mapa[id]; else ScriptApp.deleteTrigger(t);
  });
  props_().setProperty('avisosSueltos', JSON.stringify(quedan));
}
function avisoNoche(e) {
  enviarAvisos();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return;
  try { quitarSueltos_(Date.now() - 3600000, e && e.triggerUid); } finally { lock.releaseLock(); }
}

// Lo ejecuta Google (activadores). Cada aviso sale como máximo una vez al día.
function enviarAvisos() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return;
  try {
    const ahora = new Date(), lista = avisos_();
    let borrado = false;
    lista.forEach(function (a) { if (revisarAviso_(a, ahora)) borrado = true; });
    sortearNoche_(borrado ? avisos_() : lista, ahora);
    if (borrado) asegurarAvisos_();
  } finally { lock.releaseLock(); }
}
function revisarAviso_(a, ahora) {
  const hoy = Utilities.formatDate(ahora, a.tz, 'yyyy-MM-dd'), min = minutos_(ahora, a.tz);
  const est = estadoAviso_(a.id), salen = [];
  if (min >= 420 && min < 780 && est.m !== hoy) {          // reporte: en la mañana
    est.m = hoy;
    if (a.r && tocaAvisoReckly(a.r.d, hoy, a.r.q)) salen.push(['m', a.r.b, 43200]);
  }
  if (min >= 990 && min < 1260 && est.t !== hoy) {         // fecha límite de pago: hacia las 5 p. m.
    est.t = hoy;
    a.t.forEach(function (x) { if (tocaAvisoReckly(x.d, hoy)) salen.push(['t', x.b, 21600]); });
  }
  // Recordatorio: a la hora sorteada (o en el respaldo). Si el teléfono está apagado, vence a las 10 p. m.
  const yaToca = est.pd === hoy && ahora.getTime() >= est.p - 960000;
  if (a.h && min >= 1140 && min < 1320 && est.n !== hoy && (yaToca || min >= 1270)) { est.n = hoy; salen.push(['n', a.n, Math.max(900, (1320 - min) * 60)]); }
  if (!salen.length) return false;
  guardarEstadoAviso_(a.id, est);     // antes de enviar: si Google corta la ejecución, no se repite
  let fuera = false, repetir = false;
  salen.forEach(function (s) {
    if (fuera) return;
    if (enviarAviso_(a, s[1], s[2], est)) { fuera = true; return; }
    // No salió (sin permiso, sin red o servicio caído): queda para el siguiente activador del día.
    if (!est.c || est.c === 429 || est.c >= 500) { delete est[s[0]]; repetir = true; }
  });
  if (repetir && !fuera) guardarEstadoAviso_(a.id, est);
  return fuera;
}
// Botón "Enviar una de prueba" de Reckly.
function probarAviso_(p) {
  const a = avisos_().filter(function (x) { return x.id === p.id; })[0];
  if (!a || !a.z) return salida_({ ok: false, error: 'Este teléfono no tiene notificaciones activas' });
  const est = estadoAviso_(a.id), fuera = enviarAviso_(a, a.z, 600, est);
  if (fuera) return salida_({ ok: false, error: 'La suscripción de este teléfono venció' });
  if (!est.c && sinPermiso_(est.x)) return salida_({ ok: false, error: 'Falta un permiso de Google para enviar los avisos' });
  if (!est.c) return salida_({ ok: false, error: 'No se pudo enviar: ' + est.x });
  if (est.c < 200 || est.c > 299) return salida_({ ok: false, error: 'El servicio de notificaciones respondió ' + est.c + (est.x ? ': ' + est.x : '') });
  return salida_({ ok: true });
}

// Devuelve true si el teléfono ya no recibe avisos (se desinstaló o quitó el permiso).
function enviarAviso_(a, cuerpo, segundos, est) {
  est.f = new Date().toISOString(); est.x = ''; est.c = 0;
  try {
    // Urgencia alta: con 'normal', Android puede retenerlo hasta que el teléfono despierte.
    const opciones = { method: 'post', contentType: 'application/octet-stream', payload: deB64_(cuerpo), muteHttpExceptions: true, followRedirects: false,
      headers: { 'Content-Encoding': 'aes128gcm', TTL: String(segundos), Urgency: 'high', Authorization: 'vapid t=' + jwtAviso_(a) + ', k=' + a.k } };
    for (let i = 0; i < 2; i++) {
      let r;
      try { r = UrlFetchApp.fetch(a.e, opciones); }
      catch (err) {
        if (i || sinPermiso_(err)) throw err;
        const m = String((err && err.message) || err);
        if (/Urgency/i.test(m)) delete opciones.headers.Urgency;
        // Si Google no admite la cabecera del cifrado, sale sin texto: el teléfono muestra uno general.
        else if (/header|encabezado|cabecera|Content-Encoding/i.test(m)) { delete opciones.headers['Content-Encoding']; delete opciones.payload; delete opciones.contentType; }
        else Utilities.sleep(2000);
        continue;
      }
      est.c = r.getResponseCode();
      if (est.c < 200 || est.c > 299) est.x = texto_(r.getContentText(), 120);
      if (est.c !== 429 && est.c < 500) break;
      if (!i) Utilities.sleep(2000);
    }
  } catch (err) { est.x = texto_((err && err.message) || err, 160); }
  if (est.c === 404 || est.c === 410) { borrarAviso_(a.id); return true; }
  guardarEstadoAviso_(a.id, est);
  return false;
}
// Credencial del envío (VAPID). Vale 12 horas y se reutiliza: Apple pide no renovarla a cada rato.
function jwtAviso_(a) {
  const cache = CacheService.getScriptCache(), guardado = cache.get('jwt_' + a.id + '_' + a.d.slice(0, 8));
  if (guardado) return guardado;
  const texto = b64_(Utilities.newBlob(JSON.stringify({ typ: 'JWT', alg: 'ES256' })).getBytes()) + '.' + b64_(Utilities.newBlob(JSON.stringify({
    aud: /^https:\\/\\/[^\\/]+/.exec(a.e)[0], exp: Math.floor(Date.now() / 1000) + 43200, sub: 'https://recklyapp.github.io/' })).getBytes());
  const hash = sinSigno_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, texto));
  const firma = firmaP256Reckly(sinSigno_(deB64_(a.d)), hash, function (clave, datos) {
    return sinSigno_(Utilities.computeHmacSha256Signature(conSigno_(datos), conSigno_(clave)));
  });
  const jwt = texto + '.' + b64_(conSigno_(firma));
  cache.put('jwt_' + a.id + '_' + a.d.slice(0, 8), jwt, 21600);
  return jwt;
}
`;
  }

  // ---------- En el teléfono ----------
  const enc = new TextEncoder();
  const aB64 = b => btoa(String.fromCharCode.apply(null, new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  const deB64 = s => Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')), c=>c.charCodeAt(0));
  const unir = (...p)=>{ const r = new Uint8Array(p.reduce((n, x)=>n + x.length, 0)); let i = 0; p.forEach(x=>{ r.set(x, i); i += x.length; }); return r; };

  // Llave propia de este teléfono: d = secreta, k = pública.
  async function crearLlave(){
    const par = await crypto.subtle.generateKey({ name:'ECDSA', namedCurve:'P-256' }, true, ['sign', 'verify']);
    const jwk = await crypto.subtle.exportKey('jwk', par.privateKey);
    return { d: jwk.d, k: aB64(await crypto.subtle.exportKey('raw', par.publicKey)) };
  }
  async function hkdf(sal, clave, info, n){
    const base = await crypto.subtle.importKey('raw', clave, 'HKDF', false, ['deriveBits']);
    return new Uint8Array(await crypto.subtle.deriveBits({ name:'HKDF', hash:'SHA-256', salt: sal, info }, base, n * 8));
  }
  // Cifra un texto para una suscripción (RFC 8291). p256dh y auth: los del navegador.
  async function cifrar(objeto, p256dh, auth){
    const ua = deB64(p256dh), secreto = deB64(auth), sal = crypto.getRandomValues(new Uint8Array(16));
    const par = await crypto.subtle.generateKey({ name:'ECDH', namedCurve:'P-256' }, true, ['deriveBits']);
    const publica = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey));
    const suya = await crypto.subtle.importKey('raw', ua, { name:'ECDH', namedCurve:'P-256' }, false, []);
    const comun = new Uint8Array(await crypto.subtle.deriveBits({ name:'ECDH', public: suya }, par.privateKey, 256));
    const ikm = await hkdf(secreto, comun, unir(enc.encode('WebPush: info\0'), ua, publica), 32);
    const llave = await hkdf(sal, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
    const nonce = await hkdf(sal, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
    const aes = await crypto.subtle.importKey('raw', llave, 'AES-GCM', false, ['encrypt']);
    const datos = new Uint8Array(await crypto.subtle.encrypt({ name:'AES-GCM', iv: nonce }, aes, unir(enc.encode(JSON.stringify(objeto)), new Uint8Array([2]))));
    return aB64(unir(sal, new Uint8Array([0, 0, 16, 0, 65]), publica, datos));
  }

  window.RecklyAvisos = { codigoBandeja, crearLlave, cifrar, deB64, aB64, tocaAviso: tocaAvisoReckly, firmar: firmaP256Reckly };
})();
