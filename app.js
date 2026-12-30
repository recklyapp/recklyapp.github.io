(function(){
  // Protección anti-clickjacking en JS: GitHub Pages no permite headers HTTP, y ni
  // X-Frame-Options ni "frame-ancestors" funcionan por <meta>. Si la página está dentro de
  // un marco ajeno NO arranca: se oculta y se detiene aquí mismo. (Antes solo intentaba salir
  // del marco; si el navegador lo impedía sin avisar, la app quedaba visible y usable dentro.)
  let enmarcada = true;
  try{ enmarcada = window.top !== window.self; }catch(e){}
  if(enmarcada){
    document.documentElement.style.display = 'none';
    try{ window.top.location.replace(window.self.location.href); }catch(e){}
    return;
  }

  const STORE_KEY = 'finanzas-data';
  const SETTINGS_KEY = 'finanzas-settings';
  const TOKEN_KEY = 'finanzas-google-token';
  // Filas pendientes de subir a Google Sheets. Se guardan en localStorage para que
  // un fallo de red, un token vencido o cerrar la app no hagan perder movimientos:
  // se reintentan en la siguiente sincronización.
  const PENDING_KEY = 'finanzas-pending-sync';
  const HARDCODED_CLIENT_ID = '612254024162-kejmqp9ecnnehmgpm9liib71bf7g3u2l.apps.googleusercontent.com';
  // Íconos por categoría para el selector. Todo ícono guardado se valida contra esta lista
  // (SAFE_EMOJIS), así que los de versiones anteriores tienen que seguir aquí.
  const EMOJI_GRUPOS = [
    { n:'Dinero',     e:['💰','💵','💶','💷','💴','🪙','💸','🤑','🏧','💲','💱','🧧','💌','📥','📤','🔄','✅','🆗'] },
    { n:'Bancos',     e:['🏦','💳','💼','👛','👜','🧾','🧮','🔒','🔐','🗝️','🏛️','📇','🗂️','📁','🛡️','📑','🖊️','🏷️'] },
    { n:'Tecnología', e:['📱','📲','💻','🖥️','⌨️','🖱️','🖨️','⌚','📡','🛰️','🔋','💾','💿','📀','🕹️','🤖','📟','☎️'] },
    { n:'Inversión',  e:['📈','📉','💹','📊','💎','🏆','🥇','🌱','🪴','🐷','🚀','🎰','🪜','⏳','🔮','🌳','🧭','🥈'] },
    { n:'Hogar',      e:['🏠','🏡','🏢','🛋️','💡','🔌','🚿','🧺','🔑','🛠️','🛏️','🪑','🧹','🧽','📦','🔥','💧','📶'] },
    { n:'Transporte', e:['🚗','🏍️','🚌','🚕','🚇','🚲','⛽','✈️','🚢','🛵','🚙','🚚','🚆','🛴','🅿️','🚦','🛞','🧳'] },
    { n:'Comida',     e:['🍽️','☕','🛒','🍔','🍕','🍎','🥗','🍺','🧁','🥖','🌮','🍣','🍗','🥩','🍜','🍦','🥤','🍷'] },
    { n:'Ocio',       e:['🎁','🎮','🎬','🎵','🎉','⚽','🏖️','🎯','📺','🎟️','🎤','🎨','📷','🎧','🏕️','🎳','🏋️','🎲'] },
    { n:'Salud',      e:['🏥','💊','🩺','💪','❤️','🐶','🐱','👶','👪','🧴','🦷','👓','💇','💅','🧘','🍼','🐾','🌿'] },
    { n:'Estudio',    e:['🎓','📚','🖍️','📏','📆','⭐','✏️','🧠','🌎','📝','🏫','🔬','🧪','📓','📖','🎒','📐','🗓️'] }
  ];
  const EMOJIS = EMOJI_GRUPOS.flatMap(g=>g.e);
  // Los 10 primeros son los de siempre (también son los colores por defecto de las gráficas).
  const COLORS = ['#2dd4a7','#38bdf8','#f59e0b','#a78bfa','#fb7185','#94a3b8','#34d399','#fbbf24','#60a5fa','#f472b6',
    '#10b981','#14b8a6','#06b6d4','#3b82f6','#6366f1','#8b5cf6','#d946ef','#ec4899','#f43f5e','#ef4444',
    '#f97316','#eab308','#84cc16','#22c55e','#0f766e','#1d4ed8','#7c3aed','#be185d','#b45309','#64748b','#0a0a0a'];
  const MAX_AMOUNT = 1000000000000;
  const MAX_RECORDS = 10000;
  const SAFE_COLORS = new Set(COLORS);
  const SAFE_EMOJIS = new Set(EMOJIS);
  const SAFE_FREQUENCIES = new Set(['una_vez','diaria','semanal','quincenal','mensual','anual']);

  // Categorías cortas (una o dos palabras). "c" es su color en la gráfica por categoría.
  // Si se cambian, actualizar también rapido.js (formulario del botón rápido).
  const CATEGORIAS_INGRESO = [
    {v:'Salario', e:'💼', c:'#159a80'}, {v:'Prima y bonos', e:'🎉', c:'#2dd4a7'}, {v:'Freelance', e:'💻', c:'#4f7cff'},
    {v:'Negocio', e:'🏪', c:'#f59e0b'}, {v:'Rendimientos', e:'📈', c:'#0ea5e9'}, {v:'Arriendos', e:'🏠', c:'#8b5cf6'},
    {v:'Ventas', e:'🛍️', c:'#ec4899'}, {v:'Reembolsos', e:'↩️', c:'#64748b'}, {v:'Regalos', e:'🎁', c:'#ef4444'},
    {v:'Otros', e:'📦', c:'#94a3b8'}
  ];
  const CATEGORIAS_EGRESO = [
    {v:'Mercado', e:'🛒', c:'#159a80'}, {v:'Comida fuera', e:'🍔', c:'#f97316'}, {v:'Salidas', e:'🍻', c:'#eab308'},
    {v:'Entretenimiento', e:'🎬', c:'#8b5cf6'}, {v:'Transporte', e:'🚌', c:'#3b82f6'}, {v:'Carro y moto', e:'⛽', c:'#1e40af'},
    {v:'Vivienda', e:'🏠', c:'#0f766e'}, {v:'Servicios', e:'💡', c:'#06b6d4'}, {v:'Suscripciones', e:'📺', c:'#a855f7'},
    {v:'Salud', e:'🏥', c:'#ef4444'}, {v:'Cuidado personal', e:'💇', c:'#ec4899'}, {v:'Ropa', e:'👕', c:'#f43f5e'},
    {v:'Educación', e:'🎓', c:'#6366f1'}, {v:'Viajes', e:'✈️', c:'#0ea5e9'}, {v:'Regalos', e:'🎁', c:'#d946ef'},
    {v:'Mascotas', e:'🐾', c:'#a16207'}, {v:'Deudas', e:'💳', c:'#475569'}, {v:'Otros', e:'📦', c:'#94a3b8'}
  ];
  // Nombres de la versión anterior → categoría nueva (los movimientos guardados se pasan solos).
  const CATEGORIAS_ANTES = {
    Ingreso: { 'Sueldo':'Salario', 'Freelance / Trabajo independiente':'Freelance', 'Negocio propio':'Negocio',
      'Arriendos recibidos':'Arriendos', 'Inversiones / Rendimientos':'Rendimientos', 'Regalo o ayuda familiar':'Regalos',
      'Devolución / Reembolso':'Reembolsos', 'Venta de artículos':'Ventas', 'Otro ingreso':'Otros' },
    Egreso: { 'Servicios públicos':'Servicios', 'Alimentación / Mercado':'Mercado', 'Ropa y calzado':'Ropa',
      'Regalos y donaciones':'Regalos', 'Tecnología':'Otros', 'Impuestos':'Otros', 'Otro gasto':'Otros' }
  };
  // Devuelve la categoría válida para ese tipo ('' si no hay o no existe). Las compras de
  // tarjeta usan las categorías de egresos.
  function categoriaValida(tipo, cat){
    const t = tipo === 'Ingreso' ? 'Ingreso' : 'Egreso';
    const s = String(cat || '');
    const v = hasOwn(CATEGORIAS_ANTES[t], s) ? CATEGORIAS_ANTES[t][s] : s;
    return (t === 'Ingreso' ? CATEGORIAS_INGRESO : CATEGORIAS_EGRESO).some(c=>c.v === v) ? v : '';
  }
  function poblarCategorias(selectId, tipo){
    const sel = document.getElementById(selectId);
    if(!sel) return;
    const lista = tipo === 'Ingreso' ? CATEGORIAS_INGRESO : CATEGORIAS_EGRESO;
    const actual = sel.value;
    sel.innerHTML = '<option value="">Sin categoría</option>' +
      lista.map(c=>`<option value="${c.v}">${c.e} ${c.v}</option>`).join('');
    if(lista.some(c=>c.v===actual)) sel.value = actual;
  }

  let data = { cuentas: [], movimientos: [], tarjetas: [], movimientosTC: [], planesCuotas: [] };
  let settings = { clientId: '', sheetId: '', ocultar: false, columnMap: {}, tcActivado: undefined, reporteDia: 1, reporteFrec: 'mensual', tema: 'sistema', reporteVisto: '', reportePendiente: '' };
  let tipoSel = 'Ingreso';
  let editingCuentaId = null;
  let editingTarjetaId = null;
  let tokenClient = null;
  let selectedEmoji = '';
  let selectedColor = '';
  let pendingAutomaticos = [];
  let autoTipoSel = 'Ingreso';
  let tcTipoSel = 'Compra';

  // Montos con hasta 2 decimales: se muestran solo si existen ($ 3.763 o $ 3.763,50).
  const redondear2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const numFmt = n => { const v = redondear2(n); return v.toLocaleString('es-CO', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 }); };
  const fmt = n => '$ ' + numFmt(n);
  // Iconos de línea para mostrar/ocultar saldos (mismo estilo que el encabezado).
  const ICONO_OJO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const ICONO_OJO_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.6 5.6A9.7 9.7 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.6 3.4"/><path d="M6.4 6.9C3.9 8.6 2.5 12 2.5 12s3.5 6.5 9.5 6.5a9.3 9.3 0 0 0 4.9-1.4"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="M3 3l18 18"/></svg>';
  const ICONO_LAPIZ = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
  const ICONO_PAPELERA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"/><path d="M9 7V4h6v3"/></svg>';
  function pintarOjo(btn, oculto){
    btn.innerHTML = oculto ? ICONO_OJO_OFF : ICONO_OJO;
    btn.setAttribute('aria-label', oculto ? 'Mostrar saldos' : 'Ocultar saldos');
    btn.title = oculto ? 'Mostrar saldos' : 'Ocultar saldos';
  }
  // ¿Alcanza el saldo para este monto? Se compara en centavos para evitar errores de redondeo.
  const alcanza = (saldo, monto) => Math.round(saldo * 100) >= Math.round(monto * 100);
  const todayLabel = () => new Date().toLocaleDateString('es-CO', {day:'2-digit', month:'short'});
  const uid = () => Date.now().toString(36) + Array.from(aleatorio(8), b => (b % 36).toString(36)).join('');
  const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  // Día calendario en hora LOCAL (AAAA-MM-DD). Usar toISOString() daría el día en UTC,
  // y en Colombia (UTC-5) un movimiento de las 8 p. m. aparecería al día siguiente.
  function dayKey(value){
    const d = value instanceof Date ? value : new Date(value);
    const pad = n => String(n).padStart(2,'0');
    return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
  }

  // ---------- Seguridad: escape de HTML y neutralización de fórmulas ----------
  function escapeHtml(str){
    if(str===null || str===undefined) return '';
    return String(str)
      .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
      .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  }
  // Evita inyección de fórmulas en Google Sheets: si un valor empieza por = + - @,
  // Sheets podría interpretarlo como fórmula al usar valueInputOption=USER_ENTERED.
  function sheetSafe(str){
    const s = (str===null || str===undefined) ? '' : String(str);
    // = + - @ inician fórmulas; tabulador y retorno de carro al inicio también se
    // neutralizan, igual que las versiones de ancho completo ＝＋－＠ (recomendación OWASP).
    return /^[=+\-@\t\r\n＝＋－＠]/.test(s) ? ("'" + s) : s;
  }
  function cleanText(value, max=200){
    return typeof value === 'string' ? value.trim().slice(0,max) : '';
  }
  function safeAmount(value, fallback=0){
    const number = Number(value);
    return Number.isFinite(number) && Math.abs(number) <= MAX_AMOUNT ? number : fallback;
  }
  function safePositiveAmount(value, fallback=0){
    const number = safeAmount(value, fallback);
    return number > 0 ? number : fallback;
  }
  function safeColor(value){ return SAFE_COLORS.has(value) ? value : ''; }
  function safeEmoji(value){ return SAFE_EMOJIS.has(value) ? value : ''; }
  // Defensa en profundidad: todo emoji que llega a innerHTML pasa otra vez por la lista blanca.
  function emojiPrefijo(value){ const e = safeEmoji(value); return e ? e + ' ' : ''; }
  function safeDate(value){
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toISOString() : new Date().toISOString();
  }
  function safeKey(value){
    const key = cleanText(value,60);
    return key && key !== '__proto__' && key !== 'constructor' && key !== 'prototype' ? key : '';
  }
  function readJson(value){
    try{ return value ? JSON.parse(value) : null; }catch(e){ return null; }
  }

  // ---------- Criptografía local (Web Crypto API) ----------
  // Todo se hace con la Web Crypto API nativa del navegador; nada de criptografía propia.
  const PBKDF2_ITER = 600000; // recomendación OWASP 2023+ para PBKDF2-HMAC-SHA256
  function b64(bytes){
    const a = new Uint8Array(bytes); let s = '';
    for(let i=0;i<a.length;i++) s += String.fromCharCode(a[i]);
    return btoa(s);
  }
  function b64url(bytes){ return b64(bytes).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''); }
  function deB64(str){
    if(typeof str !== 'string' || str.length > 8000000 || !/^[A-Za-z0-9+/]*={0,2}$/.test(str)) throw new Error('base64 inválido');
    const s = atob(str); const a = new Uint8Array(s.length);
    for(let i=0;i<s.length;i++) a[i] = s.charCodeAt(i);
    return a;
  }
  function aleatorio(n){ const a = new Uint8Array(n); crypto.getRandomValues(a); return a; }
  function igualesTiempoConstante(a, b){
    if(a.length !== b.length) return false;
    let d = 0; for(let i=0;i<a.length;i++) d |= a[i] ^ b[i];
    return d === 0;
  }
  async function baseClave(secreto){
    return crypto.subtle.importKey('raw', new TextEncoder().encode(secreto), 'PBKDF2', false, ['deriveBits','deriveKey']);
  }
  async function derivarBits(secreto, salt, iter){
    const base = await baseClave(secreto);
    return new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2', hash:'SHA-256', salt, iterations: iter}, base, 256));
  }
  async function derivarClaveAES(secreto, salt, iter){
    const base = await baseClave(secreto);
    return crypto.subtle.deriveKey({name:'PBKDF2', hash:'SHA-256', salt, iterations: iter}, base, {name:'AES-GCM', length:256}, false, ['encrypt','decrypt']);
  }

  // Copias de seguridad cifradas: AES-256-GCM, clave PBKDF2-SHA256 (600.000 iteraciones,
  // sal aleatoria de 16 bytes), IV aleatorio de 12 bytes. El encabezado va como "datos
  // adicionales autenticados": cambiar cualquier byte hace fallar el descifrado.
  const BACKUP_AAD = 'reckly-backup-cifrado:1';
  async function cifrarCopia(objeto, password){
    const salt = aleatorio(16), iv = aleatorio(12);
    const key = await derivarClaveAES(password, salt, PBKDF2_ITER);
    const ct = await crypto.subtle.encrypt({name:'AES-GCM', iv, additionalData: new TextEncoder().encode(BACKUP_AAD)}, key, new TextEncoder().encode(JSON.stringify(objeto)));
    return {
      formato:'reckly-backup-cifrado', version:1,
      kdf:{alg:'PBKDF2-SHA256', iteraciones:PBKDF2_ITER, salt:b64(salt)},
      cifrado:{alg:'AES-256-GCM', iv:b64(iv), datos:b64(ct)}
    };
  }
  async function descifrarCopia(env, password){
    if(!env || env.version !== 1 || !env.kdf || !env.cifrado || env.kdf.alg !== 'PBKDF2-SHA256' || env.cifrado.alg !== 'AES-256-GCM') throw new Error('Formato de copia cifrada no reconocido');
    const iter = env.kdf.iteraciones;
    if(!Number.isInteger(iter) || iter < 100000 || iter > 5000000) throw new Error('Parámetros de cifrado inválidos');
    const salt = deB64(env.kdf.salt), iv = deB64(env.cifrado.iv), datos = deB64(env.cifrado.datos);
    if(salt.length !== 16 || iv.length !== 12 || datos.length < 17) throw new Error('Parámetros de cifrado inválidos');
    const key = await derivarClaveAES(password, salt, iter);
    const pt = await crypto.subtle.decrypt({name:'AES-GCM', iv, additionalData: new TextEncoder().encode(BACKUP_AAD)}, key, datos);
    return JSON.parse(new TextDecoder().decode(pt));
  }

  // ---------- Ventana para pedir contraseñas / PIN ----------
  // Campo tipo password (no se ve en pantalla), a diferencia de prompt().
  function pedirSecreto(o){
    return new Promise(resolve=>{
      const ov = document.getElementById('overlaySecreto');
      const i1 = document.getElementById('secreto1'), i2 = document.getElementById('secreto2');
      const err = document.getElementById('secretoError');
      const ok = document.getElementById('secretoAceptar'), cancel = document.getElementById('secretoCancelar');
      document.getElementById('secretoTitulo').textContent = o.titulo || 'Contraseña';
      document.getElementById('secretoTexto').textContent = o.texto || '';
      document.getElementById('secreto2Campo').style.display = o.confirmar ? 'block' : 'none';
      [i1, i2].forEach(i=>{
        i.value = '';
        i.inputMode = o.digitos ? 'numeric' : 'text';
        i.setAttribute('autocomplete', o.nuevo ? 'new-password' : 'current-password');
        i.maxLength = o.maximo || 200;
      });
      err.textContent = '';
      const cerrar = (valor)=>{
        ov.classList.remove('show');
        ok.onclick = null; cancel.onclick = null; i1.onkeydown = null; i2.onkeydown = null;
        i1.value = ''; i2.value = '';
        resolve(valor);
      };
      ok.onclick = ()=>{
        const v = i1.value;
        if(o.digitos && !/^\d*$/.test(v)){ err.textContent = 'Usa solo números.'; return; }
        if(v.length < (o.minimo || 1)){ err.textContent = 'Debe tener al menos '+(o.minimo || 1)+' '+(o.digitos ? 'dígitos' : 'caracteres')+'.'; return; }
        if(o.maximo && v.length > o.maximo){ err.textContent = 'Es demasiado largo.'; return; }
        if(o.confirmar && v !== i2.value){ err.textContent = 'No coinciden. Escríbelo igual en los dos campos.'; return; }
        if(o.validar){ const e = o.validar(v); if(e){ err.textContent = e; return; } }
        cerrar(v);
      };
      cancel.onclick = ()=>cerrar(null);
      const enter = ev=>{ if(ev.key === 'Enter'){ ev.preventDefault(); ok.click(); } };
      i1.onkeydown = enter; i2.onkeydown = enter;
      ov.classList.add('show');
      setTimeout(()=>{ try{ i1.focus(); }catch(e){} }, 60);
    });
  }

  // ---------- Bloqueo de la app (PIN + Face ID / Touch ID) ----------
  // Protege frente a quien tenga el teléfono desbloqueado en la mano. El PIN nunca se
  // guarda: solo un hash PBKDF2-SHA256 con sal aleatoria. Tras 5 fallos hay esperas
  // crecientes (30 s, 60 s, 2 min… hasta 15 min) que sobreviven a cerrar la app.
  // Face ID / Touch ID usa WebAuthn (llave de acceso del dispositivo); el dato biométrico
  // nunca sale del sistema operativo.
  const LOCK_KEY = 'finanzas-lock';
  const AUTO_LOCK_OPCIONES = [0, 60000, 300000];
  let bloqueada = false;
  let ocultaDesde = 0;
  const trasDesbloqueo = new Map();
  const ESPERA_MAX = 15 * 60000;
  let pinEnCurso = false;        // un solo intento de PIN a la vez
  let bioConfirmadoHasta = 0;    // el PIN se confirmó hace poco: se puede activar Face ID

  function leerLock(){
    const c = readJson(localStorage.getItem(LOCK_KEY));
    if(!c || typeof c !== 'object' || c.v !== 1) return null;
    try{
      if(deB64(c.salt).length !== 16 || deB64(c.hash).length !== 32) return null;
    }catch(e){ return null; }
    return {
      v:1, salt:c.salt, hash:c.hash,
      iter: Number.isInteger(c.iter) && c.iter >= 100000 && c.iter <= 5000000 ? c.iter : PBKDF2_ITER,
      webauthnId: typeof c.webauthnId === 'string' && /^[A-Za-z0-9+/]{16,1400}={0,2}$/.test(c.webauthnId) ? c.webauthnId : null,
      autoMs: AUTO_LOCK_OPCIONES.includes(c.autoMs) ? c.autoMs : 60000,
      fallos: Number.isInteger(c.fallos) && c.fallos >= 0 ? Math.min(c.fallos, 1000) : 0,
      // Nunca más de la espera máxima, aunque se cambie la hora del teléfono.
      esperaHasta: Number.isFinite(c.esperaHasta) ? Math.min(c.esperaHasta, Date.now() + ESPERA_MAX) : 0
    };
  }
  function guardarLock(c){
    try{ if(c) localStorage.setItem(LOCK_KEY, JSON.stringify(c)); else localStorage.removeItem(LOCK_KEY); }catch(e){}
  }
  function pinDebil(p){
    if(/^(\d)\1+$/.test(p)) return true;
    const asc = '01234567890123456789', desc = '98765432109876543210';
    if(asc.includes(p) || desc.includes(p)) return true;
    return /^(\d{2})\1+$/.test(p) || /^(\d{3})\1+$/.test(p);
  }
  async function verificarPin(pin, c){
    const bits = await derivarBits(pin, deB64(c.salt), c.iter);
    return igualesTiempoConstante(bits, deB64(c.hash));
  }
  // El conteo de fallos y las esperas son los mismos en la pantalla de bloqueo y en Ajustes.
  // Se vuelve a leer lo guardado para no perder fallos anotados mientras se verificaba.
  function anotarFalloPin(){
    const c = leerLock();
    if(!c) return { fallos: 0, esperaHasta: 0 };
    c.fallos += 1;
    if(c.fallos >= 5) c.esperaHasta = Date.now() + Math.min(ESPERA_MAX, 30000 * Math.pow(2, c.fallos - 5));
    guardarLock(c);
    return c;
  }
  function olvidarFallosPin(){
    const c = leerLock();
    if(c && (c.fallos || c.esperaHasta)){ c.fallos = 0; c.esperaHasta = 0; guardarLock(c); }
  }
  const segundosEspera = c => Math.max(0, Math.ceil((c.esperaHasta - Date.now()) / 1000));
  async function crearLock(pin, anterior){
    const salt = aleatorio(16);
    const hash = await derivarBits(pin, salt, PBKDF2_ITER);
    const c = {
      v:1, salt:b64(salt), hash:b64(hash), iter:PBKDF2_ITER,
      webauthnId: anterior ? anterior.webauthnId : null,
      autoMs: anterior ? anterior.autoMs : 60000, fallos:0, esperaHasta:0
    };
    guardarLock(c);
    return c;
  }

  function actualizarLockUI(){
    const c = leerLock();
    document.getElementById('lockBio').style.display = (c && c.webauthnId) ? 'flex' : 'none';
    document.getElementById('btnLockNow').style.display = c ? 'flex' : 'none';
  }
  // Pase para actualizar: si Reckly estaba desbloqueada, la recarga de una actualización no
  // vuelve a pedir el PIN. Sirve una sola vez, dura 30 s, solo en esta misma ventana y se
  // anula al bloquear. No contiene el PIN ni nada derivado de él.
  const PASE_KEY = 'reckly-pase';
  function dejarPase(){
    try{ if(leerLock() && !bloqueada) sessionStorage.setItem(PASE_KEY, String(Date.now())); }catch(e){}
  }
  function quitarPase(){ try{ sessionStorage.removeItem(PASE_KEY); }catch(e){} }
  function usarPase(){
    let t = 0;
    try{ t = Number(sessionStorage.getItem(PASE_KEY)) || 0; }catch(e){}
    quitarPase();
    const edad = Date.now() - t;
    return t > 0 && edad >= 0 && edad < 30000 && document.visibilityState === 'visible'
      && new URLSearchParams(location.search).has('v');
  }
  function bloquear(){
    quitarPase();
    if(!leerLock()) return;
    bloqueada = true;
    bioConfirmadoHasta = 0;
    // Una ventana de contraseña o PIN que quedó abierta se cancela: si no, seguiría usable por
    // encima del bloqueo (permitiría cambiar el PIN o descargar una copia sin desbloquear).
    if(document.getElementById('overlaySecreto').classList.contains('show')) document.getElementById('secretoCancelar').click();
    document.documentElement.classList.add('bloqueada');
    const app = document.getElementById('app');
    if(app) app.inert = true;
    document.getElementById('lockPin').value = '';
    document.getElementById('lockMsg').textContent = '';
    actualizarLockUI();
  }
  function desbloquear(){
    bloqueada = false;
    document.documentElement.classList.remove('bloqueada');
    const app = document.getElementById('app');
    if(app) app.inert = false;
    document.getElementById('lockPin').value = '';
    olvidarFallosPin();
    const tareas = Array.from(trasDesbloqueo.values());
    trasDesbloqueo.clear();
    tareas.forEach(fn=>{ try{ fn(); }catch(e){} });
  }
  // Acciones que muestran o cambian datos (Atajo, bandeja) esperan al desbloqueo.
  function cuandoDesbloqueada(nombre, fn){
    if(bloqueada) trasDesbloqueo.set(nombre, fn); else fn();
  }

  async function intentarPin(){
    if(pinEnCurso) return;
    const c = leerLock();
    if(!c){ desbloquear(); return; }
    const msg = document.getElementById('lockMsg');
    const pinEl = document.getElementById('lockPin');
    if(segundosEspera(c)){
      msg.textContent = 'Demasiados intentos. Espera ' + segundosEspera(c) + ' s.';
      return;
    }
    const pin = pinEl.value;
    if(!/^\d{6,12}$/.test(pin)){ msg.textContent = 'El PIN tiene entre 6 y 12 dígitos.'; return; }
    const btn = document.getElementById('lockEntrar');
    btn.disabled = true;
    pinEnCurso = true;
    msg.textContent = 'Verificando…';
    try{
      if(await verificarPin(pin, c)){
        msg.textContent = '';
        logSecurityEvent('unlock_success', 'PIN');
        desbloquear();
        return;
      }
      const f = anotarFalloPin();
      logSecurityEvent('unlock_failure', 'PIN incorrecto (intento ' + f.fallos + ')');
      pinEl.value = '';
      msg.textContent = f.fallos >= 5
        ? 'PIN incorrecto. Espera ' + segundosEspera(f) + ' s para intentar de nuevo.'
        : 'PIN incorrecto. Te quedan ' + (5 - f.fallos) + ' intento(s) antes de tener que esperar.';
    }catch(e){
      msg.textContent = 'No se pudo verificar el PIN en este navegador.';
    }finally{
      btn.disabled = false;
      pinEnCurso = false;
    }
  }

  async function biometriaDisponible(){
    try{ return !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); }
    catch(e){ return false; }
  }
  async function registrarBiometria(){
    const cred = await navigator.credentials.create({publicKey:{
      challenge: aleatorio(32),
      rp: {name:'Reckly'},
      user: {id: aleatorio(16), name:'Reckly', displayName:'Reckly'},
      pubKeyCredParams: [{type:'public-key', alg:-7}, {type:'public-key', alg:-257}],
      authenticatorSelection: {authenticatorAttachment:'platform', userVerification:'required', residentKey:'discouraged'},
      timeout: 60000, attestation:'none'
    }});
    if(!cred || !cred.rawId) throw new Error('No se creó la llave');
    return b64(cred.rawId);
  }
  // Face ID automático: al abrir Reckly o al volver a ella, si está bloqueada, se lanza
  // Face ID / Touch ID solo (una vez por apertura), sin tener que tocar el botón.
  // Los navegadores solo permiten la biometría a una web mediante "llaves de acceso"
  // (WebAuthn); por eso la primera vez el sistema pide guardar una llave de acceso.
  let bioEnCurso = false, bioAutoHecho = false, bioFin = 0;
  function programarBioAuto(){
    // Si la propia ventana de Face ID ocultó y mostró la página, no se repite en bucle.
    if(bioEnCurso || Date.now() - bioFin < 2500) return;
    bioAutoHecho = false;
    setTimeout(()=>{
      const c = leerLock();
      if(!bloqueada || bioAutoHecho || bioEnCurso || !c || !c.webauthnId) return;
      if(document.visibilityState !== 'visible') return;
      if(c.esperaHasta > Date.now()) return;
      bioAutoHecho = true;
      desbloquearConBiometria({ automatico: true });
    }, 450);
  }
  async function desbloquearConBiometria(opts){
    const automatico = !!(opts && opts.automatico);
    const c = leerLock();
    if(!c || !c.webauthnId || bioEnCurso) return;
    const msg = document.getElementById('lockMsg');
    bioEnCurso = true;
    try{
      const challenge = aleatorio(32);
      const r = await navigator.credentials.get({publicKey:{
        challenge,
        // transports 'internal': solo la llave de ESTE teléfono (Face ID / Touch ID);
        // así el sistema no ofrece "usar otro dispositivo" ni códigos QR.
        allowCredentials:[{type:'public-key', id: deB64(c.webauthnId), transports:['internal']}],
        userVerification:'required', timeout:60000, hints:['client-device']
      }});
      if(!r || b64(r.rawId) !== c.webauthnId) throw new Error('Llave inesperada');
      // Se comprueba que la respuesta corresponde a ESTE reto, a ESTE origen y que el
      // sistema verificó al usuario (bandera UV del authenticatorData).
      const cd = JSON.parse(new TextDecoder().decode(r.response.clientDataJSON));
      if(cd.type !== 'webauthn.get' || cd.challenge !== b64url(challenge) || cd.origin !== location.origin) throw new Error('Respuesta inválida');
      const flags = new Uint8Array(r.response.authenticatorData)[32];
      if(!(flags & 0x04)) throw new Error('Sin verificación del usuario');
      logSecurityEvent('unlock_success', 'Face ID / Touch ID');
      desbloquear();
    }catch(e){
      // Si el intento automático no se pudo lanzar (el navegador a veces exige un toque)
      // o la persona lo canceló, no se muestra error: queda el botón y el PIN.
      if(automatico && e && (e.name === 'NotAllowedError' || e.name === 'AbortError' || e.name === 'SecurityError')){
        msg.textContent = '';
      } else {
        logSecurityEvent('unlock_failure', 'Biometría: ' + ((e && e.name) || 'error'));
        msg.textContent = 'No se pudo usar Face ID / Touch ID. Usa tu PIN.';
      }
    }finally{
      bioEnCurso = false;
      bioFin = Date.now();
    }
  }

  document.getElementById('lockEntrar').onclick = intentarPin;
  document.getElementById('lockPin').addEventListener('keydown', ev=>{ if(ev.key === 'Enter'){ ev.preventDefault(); intentarPin(); } });
  document.getElementById('lockBio').onclick = ()=>desbloquearConBiometria();
  document.getElementById('btnLockNow').onclick = ()=>{ bloquear(); };
  document.getElementById('lockOlvide').onclick = async ()=>{
    if(!confirm('Si olvidaste el PIN, la única salida es BORRAR todos los datos de Reckly en este dispositivo (cuentas, movimientos, tarjetas y ajustes).\n\nDespués podrás restaurar una copia de seguridad. Tu hoja de Google no se toca.\n\n¿Continuar?')) return;
    const t = prompt('Para confirmar, escribe BORRAR');
    if(t !== 'BORRAR'){ document.getElementById('lockMsg').textContent = 'No se borró nada.'; return; }
    // Todo lo de Reckly, también la cola del registro rápido (antes quedaba en el teléfono).
    try{
      Object.keys(localStorage).filter(k=>/^(finanzas-|reckly-)/.test(k) && k !== 'reckly-tema' && k !== 'reckly-app-android')
        .forEach(k=>localStorage.removeItem(k));
      sessionStorage.clear();
    }catch(e){}
    logSecurityEvent('lock_reset', 'Datos locales borrados por PIN olvidado');
    try{ await Promise.race([desuscribirAvisos(), espera(1500)]); }catch(e){}
    location.reload();
  };

  // Privacidad: al salir de la app el contenido se cubre con una pantalla de marca (la vista previa del
  // selector de apps no muestra saldos) y, si pasó el tiempo elegido, se bloquea.
  document.addEventListener('visibilitychange', ()=>{
    if(document.visibilityState === 'hidden'){
      ocultaDesde = Date.now();
      document.documentElement.classList.add('privacidad');
      const c = leerLock();
      if(c && c.autoMs === 0) bloquear();
    } else {
      document.documentElement.classList.remove('privacidad');
      const c = leerLock();
      if(c && !bloqueada && ocultaDesde && Date.now() - ocultaDesde >= c.autoMs) bloquear();
      // Al volver a Reckly bloqueada, Face ID se lanza solo.
      if(bloqueada) programarBioAuto();
    }
  });

  // ---------- Pantalla de ajustes del bloqueo ----------
  async function renderBloqueoAjustes(){
    const c = leerLock();
    document.getElementById('bloqueoEstado').textContent = c
      ? '🔒 Bloqueo activo. Reckly pide tu PIN' + (c.webauthnId ? ' o Face ID / Touch ID' : '') + ' al abrirse.'
      : 'Sin bloqueo: cualquiera con tu teléfono desbloqueado puede abrir Reckly.';
    document.getElementById('bloqueoEstado').className = 'atajo-estado' + (c ? ' on' : '');
    document.getElementById('btnBloqueoActivar').textContent = c ? 'Cambiar PIN' : 'Activar bloqueo con PIN';
    document.getElementById('bloqueoOpciones').style.display = c ? 'block' : 'none';
    if(c){
      document.getElementById('selAutoBloqueo').value = String(c.autoMs);
      setSwitch('swBiometria', !!c.webauthnId);
      document.getElementById('filaBiometria').style.display = (await biometriaDisponible()) ? 'flex' : 'none';
    }
    document.getElementById('bloqueoSettingsEstado').textContent = c ? 'Activo' : 'Desactivado';
  }
  async function pedirPinActual(c){
    if(segundosEspera(c)){ showToast('Demasiados intentos. Espera ' + segundosEspera(c) + ' s.'); return false; }
    const pin = await pedirSecreto({titulo:'PIN actual', texto:'Confirma tu PIN actual para continuar.', digitos:true, minimo:6, maximo:12});
    if(pin === null) return false;
    if(await verificarPin(pin, c)){ olvidarFallosPin(); return !bloqueada; }
    const f = anotarFalloPin();
    showToast(f.fallos >= 5 ? 'PIN incorrecto. Espera ' + segundosEspera(f) + ' s para intentar de nuevo.' : 'PIN incorrecto');
    logSecurityEvent('unlock_failure', 'PIN incorrecto en ajustes de bloqueo');
    return false;
  }
  document.getElementById('openBloqueo').onclick = ()=>{
    toggleOverlay('overlaySettings', false);
    renderBloqueoAjustes();
    toggleOverlay('overlayBloqueo', true);
  };
  document.getElementById('closeBloqueo').onclick = ()=>toggleOverlay('overlayBloqueo', false);
  document.getElementById('btnBloqueoActivar').onclick = async ()=>{
    const actual = leerLock();
    if(actual && !(await pedirPinActual(actual))) return;
    const pin = await pedirSecreto({
      titulo: actual ? 'Nuevo PIN' : 'Crea un PIN',
      texto: 'De 6 a 12 dígitos. Evita fechas de nacimiento y secuencias como 123456.',
      confirmar:true, digitos:true, minimo:6, maximo:12, nuevo:true,
      validar: p=> pinDebil(p) ? 'Ese PIN es muy fácil de adivinar. Elige otro.' : ''
    });
    if(pin === null) return;
    await crearLock(pin, actual ? leerLock() : null);
    bioConfirmadoHasta = Date.now() + 120000;
    logSecurityEvent(actual ? 'lock_pin_changed' : 'lock_enabled', 'Bloqueo con PIN');
    actualizarLockUI();
    renderBloqueoAjustes();
    showToast(actual ? 'PIN cambiado' : '🔒 Bloqueo activado' + ((await biometriaDisponible()) ? '. También puedes activar Face ID / Touch ID.' : ''));
  };
  document.getElementById('swBiometria').onclick = async ()=>{
    const c = leerLock();
    if(!c) return;
    if(c.webauthnId){
      c.webauthnId = null;
      guardarLock(c);
      logSecurityEvent('lock_bio_disabled', 'Face ID / Touch ID desactivado');
      renderBloqueoAjustes(); actualizarLockUI();
      return;
    }
    // Abre Reckly igual que el PIN: para activarlo hay que saber el PIN (vale 2 minutos).
    if(Date.now() > bioConfirmadoHasta){
      if(!(await pedirPinActual(c))) return;
      bioConfirmadoHasta = Date.now() + 120000;
    }
    try{
      const id = await registrarBiometria();
      const a = leerLock();
      if(!a) return;
      a.webauthnId = id;
      guardarLock(a);
      bioConfirmadoHasta = 0;
      logSecurityEvent('lock_bio_enabled', 'Face ID / Touch ID activado');
      showToast('Face ID / Touch ID activado');
    }catch(e){
      // Algunos navegadores exigen un toque justo antes: el PIN ya quedó confirmado.
      showToast(e && e.name === 'NotAllowedError' ? 'No se activó. Toca otra vez el interruptor para usar Face ID / Touch ID' : 'No se pudo activar Face ID / Touch ID en este dispositivo');
    }
    renderBloqueoAjustes(); actualizarLockUI();
  };
  document.getElementById('selAutoBloqueo').onchange = (ev)=>{
    const c = leerLock();
    if(!c) return;
    const v = Number(ev.target.value);
    c.autoMs = AUTO_LOCK_OPCIONES.includes(v) ? v : 60000;
    guardarLock(c);
  };
  document.getElementById('btnBloqueoDesactivar').onclick = async ()=>{
    const c = leerLock();
    if(!c || !(await pedirPinActual(c))) return;
    guardarLock(null);
    logSecurityEvent('lock_disabled', 'Bloqueo desactivado');
    actualizarLockUI();
    renderBloqueoAjustes();
    showToast('Bloqueo desactivado');
  };
  document.getElementById('btnBloqueoAhora').onclick = ()=>{ toggleOverlay('overlayBloqueo', false); bloquear(); };

  // Si el bloqueo está activo, la app arranca bloqueada (antes de mostrar cualquier dato).
  actualizarLockUI();
  // La única excepción es la recarga de una actualización con la app ya desbloqueada.
  if(leerLock()){
    if(usarPase()) logSecurityEvent('unlock_update', 'Sigue desbloqueada tras actualizar');
    else { bloquear(); programarBioAuto(); }
  }

  function sanitizeAutomaticos(items){
    if(!Array.isArray(items)) return [];
    return items.slice(0,MAX_RECORDS).flatMap(item=>{
      if(!item || typeof item !== 'object') return [];
      const tipo = item.tipo === 'Ingreso' ? 'Ingreso' : item.tipo === 'Egreso' ? 'Egreso' : '';
      const monto = safePositiveAmount(item.monto);
      const frecuencia = SAFE_FREQUENCIES.has(item.frecuencia) ? item.frecuencia : '';
      if(!tipo || !monto || !frecuencia) return [];
      return [{id:cleanText(item.id,40) || uid(), tipo, monto, descripcion:cleanText(item.descripcion), categoria:categoriaValida(tipo, cleanText(item.categoria,60)), frecuencia, inicio:safeDate(item.inicio), proxima:safeDate(item.proxima || item.inicio), activo:!!item.activo}];
    });
  }
  const DIA_RE = /^\d{4}-\d{2}-\d{2}$/;
  const MAX_REND_HIST = 4000; // ~11 años de abonos diarios por cuenta
  function sanitizeRendHist(items){
    if(!Array.isArray(items)) return [];
    return items.slice(-MAX_REND_HIST).flatMap(x=>{
      if(!Array.isArray(x) || !DIA_RE.test(String(x[0]))) return [];
      const v = Number(x[1]);
      return Number.isFinite(v) && v > 0 && v <= MAX_AMOUNT ? [[String(x[0]), v]] : [];
    });
  }
  // Día del mes de la fecha límite de pago (31 = último día; 0 = sin fecha).
  function sanitizeDiaMes(x){ const d = Math.round(Number(x)); return d >= 1 && d <= 31 ? d : 0; }
  // Cuota de manejo de una tarjeta: {monto, dia (1-31; 31 = último día), solo (solo en meses
  // con compras), desde (último día ya revisado, AAAA-MM-DD)}.
  function sanitizeManejo(x){
    if(!x || typeof x !== 'object') return null;
    const monto = safePositiveAmount(x.monto);
    if(!monto) return null;
    const dia = Math.round(Number(x.dia));
    return { monto, dia: dia >= 1 && dia <= 31 ? dia : 1, solo: !!x.solo, desde: DIA_RE.test(x.desde || '') ? x.desde : dayKey(new Date()) };
  }
  // Abono de un pago a una compra. Las versiones anteriores guardaban solo el id (= la paga toda).
  function sanitizeAbono(x){
    if(typeof x === 'string'){ const id = cleanText(x, 40); return id ? { id, c: null } : null; }
    if(!x || typeof x !== 'object') return null;
    const id = cleanText(x.id, 40);
    if(!id) return null;
    const c = safePositiveAmount(x.c);
    return { id, c: c || null };
  }

  // ---------- Frecuencia de abono de intereses ----------
  // El interés se gana cada día sobre el saldo de ese día; según la frecuencia elegida se
  // abona (se suma al saldo) cada día, cada semana, cada quincena, cada mes, etc.
  const REND_FRECUENCIAS = [
    {v:'diaria', t:'Cada día'}, {v:'semanal', t:'Cada semana'}, {v:'quincenal', t:'Cada quincena (15 y fin de mes)'},
    {v:'mensual', t:'Cada mes'}, {v:'trimestral', t:'Cada 3 meses'}, {v:'semestral', t:'Cada 6 meses'}, {v:'anual', t:'Cada año'}
  ];
  const REND_FREC_CORTA = {diaria:'diario', semanal:'semanal', quincenal:'quincenal', mensual:'mensual', trimestral:'trimestral', semestral:'semestral', anual:'anual'};
  const DIAS_SEMANA = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
  function sanitizeRendConfig(r){
    const ea = Number(r.ea);
    const frec = REND_FRECUENCIAS.some(f=>f.v === r.frec) ? r.frec : 'diaria';
    let dia = Math.round(Number(r.dia));
    if(frec === 'semanal') dia = dia >= 0 && dia <= 6 ? dia : 1;
    else dia = dia >= 1 && dia <= 31 ? dia : 1;
    // Retención: auto = según el tope legal (sumando las cuentas del mismo banco); si no, ret% siempre (0 = ninguna).
    const auto = r.auto === true;
    const ret = auto ? RET_LEGAL : Number(r.ret);
    return { ea, frec, dia, ancla: DIA_RE.test(r.ancla || '') ? r.ancla : '', ret: Number.isFinite(ret) && ret > 0 && ret <= 50 ? ret : 0,
      auto, banco: auto ? cleanText(r.banco, 30).trim() : '' };
  }
  const RET_LEGAL = 7; // % de retención sobre intereses de cuentas de ahorro en Colombia
  const claveBanco = r => r && r.auto && r.banco ? r.banco.toLowerCase() : '';
  // Punto de partida del cálculo de intereses: {d: día, p: ganado sin abonar, g: parte de p con retención}.
  function sanitizeRendBase(b){
    if(!b || typeof b !== 'object' || !DIA_RE.test(b.d || '')) return null;
    const n = v => { v = Number(v); return Number.isFinite(v) && v > 0 && v <= MAX_AMOUNT ? v : 0; };
    return { d: b.d, p: n(b.p), g: n(b.g) };
  }
  // --- Fórmulas autónomas: la bandeja usa exactamente este mismo código ---
  // Tasa de un día equivalente a la E.A., con 8 decimales como la aplica el banco (comprobado con saldos reales de Nu).
  function tasaDiaReckly(ea){ return Math.round((Math.pow(1 + ea / 100, 1 / 365) - 1) * 1e8) / 1e8; }
  // Interés diario desde el que hay retención en la fuente: 0,055 UVT del año del abono.
  function topeRetReckly(dia){
    var uvt = {2025: 49799, 2026: 52374, 2027: 55673}, y = Number(String(dia).slice(0, 4));
    return 0.055 * (uvt[y] || (y < 2025 ? uvt[2025] : uvt[2027]));
  }
  // Lo que llega a la cuenta: lo ganado menos la retención sobre la parte gravada.
  function abonoReckly(ganado, gravado, ret){
    var r = function(n){ return Math.round((Number(n) || 0) * 100) / 100; };
    return r(r(ganado) - (Number(ret) > 0 ? r(r(gravado) * ret / 100) : 0));
  }
  // Primer día de abono DESPUÉS de "desde" (AAAA-MM-DD). Función autónoma (sin variables
  // de afuera): la bandeja usa exactamente este mismo código para los intereses de cada noche.
  function proxAbonoReckly(desde, frec, dia, ancla){
    var p = String(desde).split('-').map(Number), y = p[0], m = p[1] - 1, d = p[2];
    function clave(t){ return new Date(t).toISOString().slice(0, 10); }
    function ultimo(yy, mm){ return new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate(); }
    var i, k;
    if(frec === 'semanal'){
      var w = Number(dia); if(!(w >= 0 && w <= 6)) w = 1;
      for(i = 1; i <= 7; i++){ var t = Date.UTC(y, m, d + i); if(new Date(t).getUTCDay() === w) return clave(t); }
    }
    if(frec === 'quincenal'){
      for(k = 0; k < 3; k++){
        var base = new Date(Date.UTC(y, m + k, 1)), by = base.getUTCFullYear(), bm = base.getUTCMonth();
        var c15 = clave(Date.UTC(by, bm, 15)), cfin = clave(Date.UTC(by, bm, ultimo(by, bm)));
        if(c15 > desde) return c15;
        if(cfin > desde) return cfin;
      }
    }
    var paso = {mensual:1, trimestral:3, semestral:6, anual:12}[frec];
    if(paso){
      var a = String(ancla || desde).split('-').map(Number);
      var origen = a[0] * 12 + (a[1] - 1);
      var dd = Math.min(31, Math.max(1, Math.round(Number(dia)) || 1));
      for(k = 0; k <= 13; k++){
        var tot = y * 12 + m + k;
        if(((tot - origen) % paso + paso) % paso !== 0) continue;
        var yy = Math.floor(tot / 12), mm = tot % 12;
        var c = clave(Date.UTC(yy, mm, Math.min(dd, ultimo(yy, mm))));
        if(c > desde) return c;
      }
    }
    return clave(Date.UTC(y, m, d + 1));
  }
  function sanitizeAjusteHist(items){
    if(!Array.isArray(items)) return [];
    return items.slice(-MAX_REND_HIST).flatMap(x=>{
      if(!Array.isArray(x) || !DIA_RE.test(String(x[0]))) return [];
      const v = Number(x[1]);
      return Number.isFinite(v) && v !== 0 && Math.abs(v) <= MAX_AMOUNT ? [[String(x[0]), v]] : [];
    });
  }
  function sanitizeData(parsed){
    const raw = parsed && typeof parsed === 'object' ? parsed : {};
    const cuentas = Array.isArray(raw.cuentas) ? raw.cuentas.slice(0,MAX_RECORDS).flatMap(c=>{
      const nombre = safeKey(c && c.nombre);
      if(!nombre) return [];
      const rendimiento = c.rendimiento && Number.isFinite(Number(c.rendimiento.ea)) && Number(c.rendimiento.ea) >= 0 && Number(c.rendimiento.ea) <= 100 ? sanitizeRendConfig(c.rendimiento) : null;
      const rendPend = Number(c.rendPend);
      return [{id:cleanText(c.id,40) || uid(), nombre, saldoBase:safeAmount(c.saldoBase), incluirTotal:!!c.incluirTotal, emoji:safeEmoji(c.emoji), color:safeColor(c.color), oculto:!!c.oculto, rendimiento, automaticos:sanitizeAutomaticos(c.automaticos), lastAccrual:safeDate(c.lastAccrual),
        // rendDia: último día cuyo interés ya se acreditó. Las cuentas de versiones anteriores lo toman de lastAccrual.
        rendDia: DIA_RE.test(c.rendDia || '') ? c.rendDia : dayKey(new Date(safeDate(c.lastAccrual))),
        // Interés ganado que todavía no se abona (frecuencias distintas de "cada día") y día del próximo abono.
        rendPend: Number.isFinite(rendPend) && rendPend > 0 && rendPend <= MAX_AMOUNT ? rendPend : 0,
        rendGrav: Number.isFinite(Number(c.rendGrav)) && Number(c.rendGrav) > 0 && Number(c.rendGrav) <= MAX_AMOUNT ? Number(c.rendGrav) : (c.rendGrav === undefined && rendimiento && rendimiento.ret && rendPend > 0 && rendPend <= MAX_AMOUNT ? rendPend : 0),
        rendBase: sanitizeRendBase(c.rendBase),
        rendProx: DIA_RE.test(c.rendProx || '') ? c.rendProx : '',
        rendHist: sanitizeRendHist(c.rendHist),
        // Correcciones del saldo actual hechas al editar la cuenta ([día, diferencia]).
        ajusteHist: sanitizeAjusteHist(c.ajusteHist)}];
    }) : [];
    const movimientos = Array.isArray(raw.movimientos) ? raw.movimientos.slice(0,MAX_RECORDS).flatMap(m=>{
      const cuenta = safeKey(m && m.cuenta), monto = safePositiveAmount(m && m.monto);
      if(!cuenta || !monto || !['Ingreso','Egreso'].includes(m.tipo)) return [];
      return [{id:cleanText(m.id,40) || uid(), tipo:m.tipo, cuenta, monto, descripcion:cleanText(m.descripcion), categoria:categoriaValida(m.tipo, cleanText(m.categoria,60)), groupId:cleanText(m.groupId,40) || null, fecha:safeDate(m.fecha), fechaLabel:cleanText(m.fechaLabel,20)}];
    }) : [];
    const tarjetas = Array.isArray(raw.tarjetas) ? raw.tarjetas.slice(0,MAX_RECORDS).flatMap(t=>{
      const nombre = safeKey(t && t.nombre);
      if(!nombre) return [];
      return [{id:cleanText(t.id,40) || uid(), nombre, cupoInicial:safeAmount(t.cupoInicial === undefined ? t.cupoActual : t.cupoInicial), incluirTotal:!!t.incluirTotal, emoji:safeEmoji(t.emoji), color:safeColor(t.color), oculto:!!t.oculto, manejo:sanitizeManejo(t.manejo), pagoDia:sanitizeDiaMes(t.pagoDia)}];
    }) : [];
    const movimientosTC = Array.isArray(raw.movimientosTC) ? raw.movimientosTC.slice(0,MAX_RECORDS).flatMap(m=>{
      const tarjeta = safeKey(m && m.tarjeta), monto = safePositiveAmount(m && m.monto);
      if(!tarjeta || !monto || !['Compra','Pago'].includes(m.tipo)) return [];
      return [{id:cleanText(m.id,40) || uid(), tipo:m.tipo, tarjeta, monto, descripcion:cleanText(m.descripcion), categoria:m.tipo === 'Compra' ? categoriaValida('Egreso', cleanText(m.categoria,60)) : '', cuentaRelacionada:safeKey(m.cuentaRelacionada) || null, groupId:cleanText(m.groupId,40) || null, fecha:safeDate(m.fecha), fechaLabel:cleanText(m.fechaLabel,20),
        // Compra: número de cuotas y su interés E.A.; manejo = la registró Reckly (cuota de manejo).
        cuotas: m.tipo === 'Compra' ? Math.min(120, Math.max(1, Math.round(Number(m.cuotas)) || 1)) : 1,
        ea: m.tipo === 'Compra' ? Math.min(200, Math.max(0, safeAmount(m.ea))) : 0,
        manejo: m.tipo === 'Compra' && !!m.manejo,
        // Pago: compras que el usuario eligió pagar con él ({id, c: capital que abonó}; c null = toda).
        compras: m.tipo === 'Pago' && Array.isArray(m.compras) ? m.compras.slice(0, 100).map(sanitizeAbono).filter(Boolean) : []}];
    }) : [];
    const planesCuotas = Array.isArray(raw.planesCuotas) ? raw.planesCuotas.slice(0,MAX_RECORDS).flatMap(p=>{
      const tarjeta = safeKey(p && p.tarjeta), cuenta = safeKey(p && p.cuenta), montoCuota = safePositiveAmount(p && p.montoCuota);
      const cuotasTotal = Math.round(Number(p && p.cuotasTotal));
      if(!tarjeta || !cuenta || !montoCuota || !Number.isFinite(cuotasTotal) || cuotasTotal < 1 || cuotasTotal > 120) return [];
      const interesEA = Math.min(200,Math.max(0,safeAmount(p.interesEA)));
      // capitalCuota = parte de cada cuota que es capital (libera cupo). Planes creados
      // antes de este campo lo reconstruyen a partir de la cuota y la tasa.
      const capitalCuota = Math.min(montoCuota, safePositiveAmount(p.capitalCuota) || capitalDesdeCuota(montoCuota, cuotasTotal, interesEA));
      return [{id:cleanText(p.id,40) || uid(), tarjeta, cuenta, cuotasTotal, cuotasPagadas:Math.min(cuotasTotal,Math.max(0,Math.round(safeAmount(p.cuotasPagadas)))), montoCuota, capitalCuota, compraId:cleanText(p.compraId,40) || null, descripcion:cleanText(p.descripcion), interesEA, inicio:safeDate(p.inicio), proxima:safeDate(p.proxima), activo:!!p.activo}];
    }) : [];
    return {cuentas,movimientos,tarjetas,movimientosTC,planesCuotas};
  }

  // ---------- Logging de eventos de seguridad ----------
  // Registro local únicamente (consola del navegador del propio usuario).
  // Nunca se envía a ningún servidor externo. Nunca incluye tokens, montos,
  // descripciones ni ningún otro dato financiero o credencial — solo el
  // tipo de evento, la hora, y un detalle mínimo no sensible.
  function logSecurityEvent(evento, detalle){
    try{
      console.info('[Reckly][seguridad]', new Date().toISOString(), evento, detalle||'');
    }catch(e){}
  }

  // Fusión segura de configuración: copia solo las claves esperadas, nunca
  // "__proto__"/"constructor"/"prototype" ni claves desconocidas — evita
  // contaminación del prototipo si algún día esta clave se escribe desde
  // fuera del propio código (defensa en profundidad).
  const SETTINGS_ALLOWED_KEYS = ['tema','bandejaPorAutorizar','rendHash','clientId','sheetId','ocultar','ocultarTC','ocultarGraficas','ocultarGraficasTC','columnMap','tcActivado','gridMov','gridSaldos','estiloVersion','syncActivo','saldosHeaderDirty','atajoUrl','atajoClave','atajoClaveApp','atajoCuentasHash','gridResumen','atajoScriptId','atajoDeploymentId','atajoLigada','reporteDia','reporteFrec','reporteVisto','reportePendiente','reporteUltimo'];
  const SHEET_ID_RE = /^[A-Za-z0-9_-]{20,100}$/;
  function safeMergeSettings(target, parsed){
    if(!parsed || typeof parsed !== 'object') return target;
    SETTINGS_ALLOWED_KEYS.forEach(k=>{
      if(Object.prototype.hasOwnProperty.call(parsed, k)) target[k] = parsed[k];
    });
    target.sheetId = SHEET_ID_RE.test(target.sheetId || '') ? target.sheetId : '';
    target.ocultar = !!target.ocultar;
    // ocultarTC (total de tarjetas) es independiente; si no existe aún, hereda el valor anterior.
    target.ocultarTC = target.ocultarTC === undefined ? target.ocultar : !!target.ocultarTC;
    // Las gráficas tienen su propio ojo; la primera vez heredan el estado del total.
    target.ocultarGraficas = target.ocultarGraficas === undefined ? target.ocultar : !!target.ocultarGraficas;
    target.ocultarGraficasTC = target.ocultarGraficasTC === undefined ? target.ocultarTC : !!target.ocultarGraficasTC;
    target.tcActivado = target.tcActivado === undefined ? undefined : !!target.tcActivado;
    // Instalaciones anteriores no tienen syncActivo: si ya tenían hoja, siguen conectadas.
    target.syncActivo = target.syncActivo === undefined ? !!target.sheetId : !!target.syncActivo;
    target.saldosHeaderDirty = !!target.saldosHeaderDirty;
    target.gridMov = Number.isInteger(target.gridMov) ? target.gridMov : undefined;
    target.gridSaldos = Number.isInteger(target.gridSaldos) ? target.gridSaldos : undefined;
    target.estiloVersion = Number.isInteger(target.estiloVersion) ? target.estiloVersion : undefined;
    target.gridResumen = Number.isInteger(target.gridResumen) ? target.gridResumen : undefined;
    // Atajo del iPhone: solo una URL de Apps Script (/exec) y una clave hex de 48 caracteres.
    target.atajoUrl = /^https:\/\/script\.google\.com\/(?:a\/macros\/[A-Za-z0-9.-]{1,100}\/|macros\/)s\/[A-Za-z0-9_-]{20,200}\/exec$/.test(target.atajoUrl || '') ? target.atajoUrl : '';
    target.atajoScriptId = /^[A-Za-z0-9_-]{20,120}$/.test(target.atajoScriptId || '') ? target.atajoScriptId : '';
    target.atajoDeploymentId = /^[A-Za-z0-9_-]{20,200}$/.test(target.atajoDeploymentId || '') ? target.atajoDeploymentId : '';
    // true = la bandeja vive dentro de la hoja de Reckly (permiso solo sobre esa hoja).
    target.atajoLigada = !!target.atajoLigada && !!target.atajoScriptId;
    target.atajoClave = /^[a-f0-9]{48}$/.test(target.atajoClave || '') ? target.atajoClave : '';
    target.atajoClaveApp = /^[a-f0-9]{48}$/.test(target.atajoClaveApp || '') ? target.atajoClaveApp : '';
    target.atajoCuentasHash = /^[a-z0-9]{1,16}$/.test(target.atajoCuentasHash || '') ? target.atajoCuentasHash : '';
    target.bandejaPorAutorizar = !!target.bandejaPorAutorizar;
    target.rendHash = /^[a-z0-9]{1,16}$/.test(target.rendHash || '') ? target.rendHash : '';
    // Reporte mensual: día 1 por defecto (0 = desactivado).
    target.reporteDia = Number.isInteger(target.reporteDia) && target.reporteDia >= 0 && target.reporteDia <= 31 ? target.reporteDia : 1;
    target.reporteFrec = target.reporteFrec === 'quincenal' ? 'quincenal' : 'mensual';
    target.tema = (target.tema === 'claro' || target.tema === 'oscuro') ? target.tema : 'sistema';
    target.reporteVisto = /^\d{4}-\d{2}-\d{2}$/.test(target.reporteVisto || '') ? target.reporteVisto : '';
    target.reportePendiente = /^\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}$/.test(target.reportePendiente || '') ? target.reportePendiente : '';
    // Último periodo que ya se cerró (el que se puede volver a descargar hasta el próximo corte).
    target.reporteUltimo = /^\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}$/.test(target.reporteUltimo || '') ? target.reporteUltimo : '';
    const columnMap = {};
    if(target.columnMap && typeof target.columnMap === 'object' && !Array.isArray(target.columnMap)){
      Object.keys(target.columnMap).slice(0,MAX_RECORDS).forEach(name=>{
        const key = safeKey(name), index = Number(target.columnMap[name]);
        if(key && Number.isInteger(index) && index >= 2 && index <= 1024) columnMap[key] = index;
      });
    }
    target.columnMap = columnMap;
    return target;
  }

  function loadAll(){
    const savedData = readJson(localStorage.getItem(STORE_KEY));
    const savedSettings = readJson(localStorage.getItem(SETTINGS_KEY));
    data = sanitizeData(savedData);
    settings = safeMergeSettings(settings, savedSettings);
    if(settings.tcActivado === undefined){
      settings.tcActivado = data.tarjetas.length > 0;
      saveSettingsLS();
    }
    // (La migración de cupoActual -> cupoInicial ya la hace sanitizeData.)
    pendingRows = loadPendingRows();
    readCachedToken(); // si el token guardado ya venció, lo borra
  }
  function save(){ localStorage.setItem(STORE_KEY, JSON.stringify(data)); }
  function saveSettingsLS(){ localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); }

  // ---------- Formato de moneda en inputs ----------
  // Formato colombiano: punto para miles y coma para decimales (máximo 2).
  // Se acepta escribir el decimal con coma o con punto: un punto recién escrito al final
  // se toma como decimal (los puntos de miles los pone la app sola).
  function formatearMonto(valor){
    let s = String(valor || '').replace(/[^\d.,]/g, '');
    if(/\.$/.test(s) && !s.includes(',')) s = s.slice(0, -1) + ',';
    const i = s.indexOf(',');
    let entero = (i >= 0 ? s.slice(0, i) : s).replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 13);
    const dec = i >= 0 ? s.slice(i + 1).replace(/\D/g, '').slice(0, 2) : null;
    if(!entero && dec !== null) entero = '0';
    const ent = entero ? Number(entero).toLocaleString('es-CO') : '';
    return dec === null ? ent : ent + ',' + dec;
  }
  function attachCurrencyInput(el){
    el.addEventListener('input', ()=>{ el.value = formatearMonto(el.value); });
  }
  function currencyValue(el){
    const s = formatearMonto(el.value);
    const i = s.indexOf(',');
    const entero = (i >= 0 ? s.slice(0, i) : s).replace(/\D/g, '');
    const dec = i >= 0 ? s.slice(i + 1) : '';
    const amount = Number((entero || '0') + '.' + (dec || '0'));
    return Number.isFinite(amount) && amount > 0 && amount <= MAX_AMOUNT ? redondear2(amount) : 0;
  }
  // ---------- Tasas en porcentaje (E.A.) ----------
  // Antes eran type="number": en un iPhone en español el teclado pone coma ("9,5")
  // y el navegador lo daba por inválido, así que la tasa se guardaba mal o se rechazaba.
  // Ahora son de texto con teclado decimal y se acepta coma o punto (máx. 2 decimales).
  function formatearTasa(valor){
    let s = String(valor == null ? '' : valor).replace(/\./g, ',').replace(/[^\d,]/g, '');
    const i = s.indexOf(',');
    let entero = (i >= 0 ? s.slice(0, i) : s).replace(/^0+(?=\d)/, '').slice(0, 3);
    const dec = i >= 0 ? s.slice(i + 1).replace(/\D/g, '').slice(0, 2) : null;
    if(!entero && dec !== null) entero = '0';
    return dec === null ? entero : entero + ',' + dec;
  }
  function tasaValue(el){
    const s = formatearTasa(el.value);
    if(!s) return 0;
    const n = Number(s.replace(',', '.'));
    return Number.isFinite(n) ? redondear2(n) : NaN;
  }
  function mostrarTasa(n){ return (Number(n) > 0) ? formatearTasa(String(redondear2(Number(n)))) : ''; }
  ['inEA','inCompraEA'].forEach(id=>{
    const el = document.getElementById(id);
    el.addEventListener('input', ()=>{ el.value = formatearTasa(el.value); });
  });
  // Muestra un monto guardado (p. ej. 3763.92) en el formato de los campos (3.763,92).
  function montoAInput(n){ n = Number(n); return n > 0 ? formatearMonto(String(redondear2(n)).replace('.', ',')) : ''; }
  attachCurrencyInput(document.getElementById('inCuentaSaldo'));
  attachCurrencyInput(document.getElementById('inMovMonto'));
  attachCurrencyInput(document.getElementById('inAutoMonto'));
  attachCurrencyInput(document.getElementById('inTarjetaCupo'));
  attachCurrencyInput(document.getElementById('inMovTCMonto'));

  // ---------- Cálculo de saldos ----------
  function saldoCuenta(nombre){
    const c = data.cuentas.find(c=>c.nombre===nombre);
    if(!c) return 0;
    let s = c.saldoBase;
    data.movimientos.forEach(m=>{
      if(m.cuenta!==nombre) return;
      s += m.tipo==='Ingreso' ? m.monto : -m.monto;
    });
    return s;
  }

  // Saldo de una cuenta al cierre del día "d" (AAAA-MM-DD). saldoBase ya incluye todos los
  // intereses y ajustes; se quitan los posteriores a "d" y se suman los movimientos hasta "d".
  function saldoCuentaAlDia(c, d){
    let s = c.saldoBase;
    (c.rendHist || []).forEach(([k, v])=>{ if(k > d) s -= v; });
    (c.ajusteHist || []).forEach(([k, v])=>{ if(k > d) s -= v; });
    data.movimientos.forEach(m=>{
      if(m.cuenta === c.nombre && dayKey(m.fecha) <= d) s += (m.tipo==='Ingreso' ? m.monto : -m.monto);
    });
    return redondear2(s);
  }

  function cupoDisponible(nombreTarjeta){
    const t = data.tarjetas.find(t=>t.nombre===nombreTarjeta);
    if(!t) return 0;
    let s = t.cupoInicial;
    data.movimientosTC.forEach(m=>{
      if(m.tarjeta!==nombreTarjeta) return;
      s += m.tipo==='Pago' ? m.monto : -m.monto;
    });
    return s;
  }

  // Cuota fija mensual (sistema francés): monto*i / (1-(1+i)^-cuotas)
  function calcularCuotaFija(monto, cuotas, eaPercent){
    if(!eaPercent || eaPercent<=0) return monto/cuotas;
    const i = Math.pow(1 + eaPercent/100, 1/12) - 1;
    return (monto * i) / (1 - Math.pow(1+i, -cuotas));
  }
  // Inverso de calcularCuotaFija: a partir de la cuota, cuánto capital paga cada una
  // en promedio (capital total / número de cuotas). Solo el capital libera cupo en la
  // tarjeta; el interés es un costo y no debe aumentar el cupo disponible.
  function capitalDesdeCuota(montoCuota, cuotas, eaPercent){
    if(!eaPercent || eaPercent<=0 || !cuotas) return montoCuota;
    const i = Math.pow(1 + eaPercent/100, 1/12) - 1;
    const capitalTotal = montoCuota * (1 - Math.pow(1+i, -cuotas)) / i;
    return capitalTotal / cuotas;
  }

  // ---------- Gráficas ----------
  let chartDonut = null, chartLine = null;
  let chartsStale = true;
  let lineRangeDays = 30; // por defecto: últimos 30 días
  let currentPageIndex = 1;

  function computeBalanceSeries(rangeDays){
    const dateSet = new Set();
    data.movimientos.forEach(m=> dateSet.add(dayKey(m.fecha)));
    // Cada día con abono de intereses también es un punto de la gráfica.
    data.cuentas.forEach(c=>(c.rendHist || []).concat(c.ajusteHist || []).forEach(([k])=>dateSet.add(k)));
    const hoy = dayKey(new Date());
    dateSet.add(hoy);
    let dateList = Array.from(dateSet).sort();
    if(rangeDays){
      const cutoff = dayKey(new Date(Date.now() - rangeDays*86400000));
      dateList = dateList.filter(d=>d>=cutoff);
      if(!dateList.length) dateList = [hoy];
    }
    const series = {};
    data.cuentas.forEach(c=>{
      // Intereses y ajustes se ven el día en que ocurrieron: la gráfica muestra la evolución real.
      series[c.nombre] = dateList.map(d=>Math.round(saldoCuentaAlDia(c, d)));
    });
    return { labels: dateList, series };
  }

  // Las gráficas solo obedecen a su propio ojo: ocultar el total o una cuenta en la
  // pantalla principal no las afecta (y al revés).
  function ocultaEnGrafica(){ return !!settings.ocultarGraficas; }
  function ocultaEnGraficaTC(){ return !!settings.ocultarGraficasTC; }
  function renderDonutChart(){
    pintarOjo(document.getElementById('btnEyeGraf'), !!settings.ocultarGraficas);
    if(typeof Chart === 'undefined'){ sinMotorGraficas('donutChart', 'donutEmpty'); return; }
    const incluidas = data.cuentas.filter(c=>c.incluirTotal);
    const valores = incluidas.map(c=>Math.max(0, saldoCuenta(c.nombre)));
    const colores = incluidas.map((c,i)=> safeColor(c.color) || COLORS[i % COLORS.length]);
    const total = valores.reduce((a,b)=>a+b,0);
    const canvas = document.getElementById('donutChart');
    const emptyBox = document.getElementById('donutEmpty');
    if(chartDonut){ chartDonut.destroy(); chartDonut = null; }

    if(!incluidas.length || total<=0){
      canvas.style.display = 'none';
      emptyBox.style.display = 'block';
      document.getElementById('donutLegend').innerHTML = '';
      return;
    }
    canvas.style.display = 'block';
    emptyBox.style.display = 'none';
    chartDonut = new Chart(canvas, {
      type: 'doughnut',
      data: { labels: incluidas.map(c=>c.nombre), datasets: [{ data: valores, backgroundColor: colores, borderWidth: 2, borderColor: colorTema('--card') }] },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: '62%',
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (ctx)=> ctx.label + ': ' + (ocultaEnGrafica(incluidas[ctx.dataIndex]) ? '' : fmt(ctx.parsed) + ' ') + '(' + Math.round(ctx.parsed/total*100) + '%)' } }
        }
      }
    });
    document.getElementById('donutLegend').innerHTML = incluidas.map((c,i)=>{
      const val = valores[i];
      // Una cuenta con saldo pero muy pequeña frente al total muestra "<1%" en vez de "0%".
      const pct = total>0 ? (val>0 && val/total<0.005 ? '<1' : Math.round(val/total*100)) : 0;
      return `<div class="legend-row"><span class="legend-dot" style="background:${colores[i]}"></span><span class="legend-name">${emojiPrefijo(c.emoji)}${escapeHtml(c.nombre)}</span><span class="legend-val num">${ocultaEnGrafica(c) ? '••••' : fmt(val)} · ${pct}%</span></div>`;
    }).join('');
  }

  function renderLineChart(){
    if(typeof Chart === 'undefined'){ sinMotorGraficas('lineChart', 'lineEmpty'); return; }
    const canvas = document.getElementById('lineChart');
    const emptyBox = document.getElementById('lineEmpty');
    if(chartLine){ chartLine.destroy(); chartLine = null; }

    if(!data.cuentas.length){
      canvas.style.display = 'none';
      emptyBox.style.display = 'block';
      return;
    }
    canvas.style.display = 'block';
    emptyBox.style.display = 'none';
    const { labels, series } = computeBalanceSeries(lineRangeDays || null);
    const ejeOculto = ocultaEnGrafica();
    const displayLabels = labels.map(d => new Date(d+'T00:00:00').toLocaleDateString('es-CO', {day:'2-digit', month:'short'}));
    const datasets = data.cuentas.map((c,i)=>({
      label: c.nombre,
      data: series[c.nombre],
      borderColor: safeColor(c.color) || COLORS[i % COLORS.length],
      backgroundColor: 'transparent',
      tension: 0.2, pointRadius: 2, pointHoverRadius: 4, borderWidth: 2
    }));
    chartLine = new Chart(canvas, {
      type: 'line',
      data: { labels: displayLabels, datasets },
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: true, position: 'bottom', labels: { boxWidth: 10, font: {size:10.5}, color: colorTema('--ink-soft') } },
          tooltip: { callbacks: { label: (ctx)=> ctx.dataset.label + ': ' + (ocultaEnGrafica(data.cuentas[ctx.datasetIndex]) ? '••••' : fmt(ctx.parsed.y)) } }
        },
        scales: {
          // Con el ojo de la gráfica cerrado, el eje tampoco muestra cifras (delataría los saldos).
          y: { ticks: { font:{size:10}, callback: (v)=> ejeOculto ? '' : ((v)=> '$'+(Math.abs(v)>=1000000 ? Math.round(v/1000000)+'M' : Math.abs(v)>=1000 ? Math.round(v/1000)+'k' : v))(v) }, grid: { color: colorTema('--line') } },
          x: { ticks: { font:{size:10}, maxRotation:0, autoSkip:true, maxTicksLimit:6 }, grid: { display:false } }
        }
      }
    });
  }

  // Chart.js se sirve SOLO desde vendor/chart.umd.min.js, con SRI. No hay copia de respaldo en
  // ningún CDN: así la CSP no tiene que confiar en servidores de terceros.
  function sinMotorGraficas(canvasId, vacioId){
    document.getElementById(canvasId).style.display = 'none';
    const eb = document.getElementById(vacioId);
    eb.style.display = 'block';
    eb.textContent = 'No se pudieron cargar las gráficas. Revisa tu conexión y toca Ajustes › Actualizar Reckly.';
  }

  // ---------- Gastos por categoría (cuentas y tarjetas) ----------
  let chartCat = null, chartCatTC = null;
  let catRango = '30', catRangoTC = '30'; // 'mes' | días ('0' = todo)
  function desdeRangoCat(r){
    if(r === 'mes'){ const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).getTime(); }
    const n = Number(r) || 0;
    return n ? Date.now() - n*86400000 : 0;
  }
  // items: [{cat, monto}] → grupos ordenados de mayor a menor, con su emoji y color.
  function agruparPorCategoria(items){
    const tot = {};
    items.forEach(x=>{ const k = x.cat || ''; tot[k] = (tot[k] || 0) + x.monto; });
    return Object.keys(tot).map(k=>{
      const c = CATEGORIAS_EGRESO.find(c=>c.v === k);
      return { nombre: k || 'Sin categoría', e: c ? c.e : '❔', color: c ? c.c : '#cbd5e1', v: redondear2(tot[k]) };
    }).filter(g=>g.v > 0).sort((a, b)=>b.v - a.v);
  }
  function dibujarCategorias(ids, grupos, oculto, anterior){
    if(anterior) anterior.destroy();
    const canvas = document.getElementById(ids.canvas);
    const vacio = document.getElementById(ids.vacio);
    const leyenda = document.getElementById(ids.leyenda);
    const total = grupos.reduce((a, g)=>a + g.v, 0);
    if(!grupos.length || total <= 0){
      canvas.style.display = 'none'; vacio.style.display = 'block'; leyenda.innerHTML = '';
      return null;
    }
    canvas.style.display = 'block'; vacio.style.display = 'none';
    const pctDe = v => v > 0 && v/total < 0.005 ? '<1' : Math.round(v/total*100);
    const chart = new Chart(canvas, {
      type: 'doughnut',
      data: { labels: grupos.map(g=>g.nombre), datasets: [{ data: grupos.map(g=>g.v), backgroundColor: grupos.map(g=>g.color), borderWidth: 2, borderColor: colorTema('--card') }] },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: '62%',
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: ctx=> ctx.label + ': ' + (oculto ? '' : fmt(ctx.parsed) + ' ') + '(' + pctDe(ctx.parsed) + '%)' } }
        }
      }
    });
    leyenda.innerHTML = grupos.map(g=>
      `<div class="legend-row"><span class="legend-dot" style="background:${g.color}"></span><span class="legend-name">${g.e} ${escapeHtml(g.nombre)}</span><span class="legend-val num">${oculto ? '••••' : fmt(g.v)} · ${pctDe(g.v)}%</span></div>`
    ).join('') + `<div class="legend-row"><span class="legend-dot" style="background:var(--ink)"></span><span class="legend-name"><b>Total</b></span><span class="legend-val num"><b>${oculto ? '••••' : fmt(total)}</b></span></div>`;
    return chart;
  }
  function renderCatChart(){
    if(typeof Chart === 'undefined'){ sinMotorGraficas('catChart', 'catEmpty'); return; }
    const desde = desdeRangoCat(catRango);
    // Los pagos de tarjeta (y sus cuotas) no son un gasto nuevo: las compras ya se
    // cuentan en la gráfica de tarjetas. Se reconocen por su grupo ligado a la tarjeta.
    const ligadosTC = new Set(data.movimientosTC.map(m=>m.groupId).filter(Boolean));
    const items = data.movimientos
      .filter(m=>m.tipo === 'Egreso' && !(m.groupId && ligadosTC.has(m.groupId)) && new Date(m.fecha).getTime() >= desde)
      .map(m=>({ cat: m.categoria, monto: m.monto }));
    chartCat = dibujarCategorias({ canvas:'catChart', vacio:'catEmpty', leyenda:'catLegend' }, agruparPorCategoria(items), ocultaEnGrafica(), chartCat);
  }
  function renderCatChartTC(){
    if(typeof Chart === 'undefined'){ sinMotorGraficas('catChartTC', 'catTCEmpty'); return; }
    const desde = desdeRangoCat(catRangoTC);
    const items = data.movimientosTC
      .filter(m=>m.tipo === 'Compra' && m.tarjeta === tcGraficaSeleccionada && new Date(m.fecha).getTime() >= desde)
      .map(m=>({ cat: m.categoria, monto: m.monto }));
    chartCatTC = dibujarCategorias({ canvas:'catChartTC', vacio:'catTCEmpty', leyenda:'catTCLegend' }, agruparPorCategoria(items), ocultaEnGraficaTC(), chartCatTC);
  }
  document.querySelectorAll('.range-tab-cat').forEach(btn=>{
    btn.onclick = ()=>{
      document.querySelectorAll('.range-tab-cat').forEach(b=>b.classList.remove('active'));
      btn.classList.add('active');
      catRango = btn.dataset.rangecat;
      renderCatChart();
    };
  });
  document.querySelectorAll('.range-tab-cattc').forEach(btn=>{
    btn.onclick = ()=>{
      document.querySelectorAll('.range-tab-cattc').forEach(b=>b.classList.remove('active'));
      btn.classList.add('active');
      catRangoTC = btn.dataset.rangecat;
      renderCatChartTC();
    };
  });

  // Lee un color del tema actual (claro u oscuro) para usarlo en las gráficas.
  function colorTema(nombre){
    try { return getComputedStyle(document.documentElement).getPropertyValue(nombre).trim() || '#888'; } catch(e){ return '#888'; }
  }
  function aplicarTemaGraficas(){
    if(typeof Chart === 'undefined') return;
    Chart.defaults.color = colorTema('--ink-soft');
    Chart.defaults.borderColor = colorTema('--line');
  }
  function renderGraficas(){
    aplicarTemaGraficas();
    chartsStale = false;
    renderDonutChart();
    renderLineChart();
    renderCatChart();
  }

  document.getElementById('btnEyeGraf').onclick = ()=>{
    settings.ocultarGraficas = !settings.ocultarGraficas;
    saveSettingsLS(); renderGraficas();
  };
  document.getElementById('btnEyeGrafTC').onclick = ()=>{
    settings.ocultarGraficasTC = !settings.ocultarGraficasTC;
    saveSettingsLS(); renderGraficasTC();
  };
  document.querySelectorAll('.range-tab').forEach(btn=>{
    btn.onclick = ()=>{
      document.querySelectorAll('.range-tab').forEach(b=>b.classList.remove('active'));
      btn.classList.add('active');
      lineRangeDays = parseInt(btn.dataset.range, 10) || 0;
      renderLineChart();
    };
  });

  // ---------- Gráficas de tarjetas de crédito ----------
  let chartDonutTC = null, chartLineTC = null;
  let chartsTCStale = true;
  let tcLineRangeDays = 30; // por defecto: últimos 30 días
  let tcGraficaSeleccionada = null;

  // Cupo utilizado = cupoInicial - cupoDisponible; por construcción, utilizado + disponible = cupoInicial (el "cupo total").
  function cupoUtilizadoTarjeta(nombre){
    const t = data.tarjetas.find(t=>t.nombre===nombre);
    if(!t) return 0;
    return Math.max(0, t.cupoInicial - cupoDisponible(nombre));
  }

  function computeCupoUtilizadoSeries(nombreTarjeta, rangeDays){
    const dateSet = new Set();
    data.movimientosTC.forEach(m=>{ if(m.tarjeta===nombreTarjeta) dateSet.add(dayKey(m.fecha)); });
    const hoy = dayKey(new Date());
    dateSet.add(hoy);
    let dateList = Array.from(dateSet).sort();
    if(rangeDays){
      const cutoff = dayKey(new Date(Date.now() - rangeDays*86400000));
      dateList = dateList.filter(d=>d>=cutoff);
      if(!dateList.length) dateList = [hoy];
    }
    const serie = dateList.map(d=>{
      let s = 0;
      data.movimientosTC.forEach(m=>{
        if(m.tarjeta!==nombreTarjeta) return;
        if(dayKey(m.fecha) <= d) s += (m.tipo==='Compra' ? m.monto : -m.monto);
      });
      return Math.round(Math.max(0, s));
    });
    return { labels: dateList, data: serie };
  }

  function poblarSelectorGraficaTC(){
    const sel = document.getElementById('graficaTCSelect');
    if(!data.tarjetas.some(t=>t.nombre===tcGraficaSeleccionada)){
      tcGraficaSeleccionada = data.tarjetas.length ? data.tarjetas[0].nombre : null;
    }
    sel.innerHTML = data.tarjetas.map(t=>`<option value="${escapeHtml(t.nombre)}" ${t.nombre===tcGraficaSeleccionada?'selected':''}>${emojiPrefijo(t.emoji)}${escapeHtml(t.nombre)}</option>`).join('');
  }

  function renderDonutChartTC(){
    if(typeof Chart === 'undefined'){ sinMotorGraficas('donutChartTC', 'donutTCEmpty'); return; }
    const canvas = document.getElementById('donutChartTC');
    const emptyBox = document.getElementById('donutTCEmpty');
    if(chartDonutTC){ chartDonutTC.destroy(); chartDonutTC = null; }
    const t = data.tarjetas.find(t=>t.nombre===tcGraficaSeleccionada);
    if(!t){
      canvas.style.display = 'none'; emptyBox.style.display = 'block';
      document.getElementById('donutTCLegend').innerHTML = '';
      return;
    }
    canvas.style.display = 'block'; emptyBox.style.display = 'none';
    const utilizado = cupoUtilizadoTarjeta(t.nombre);
    const disponible = Math.max(0, cupoDisponible(t.nombre));
    const total = utilizado + disponible;
    const pct = total>0 ? Math.round(utilizado/total*100) : 0;
    const oculto = ocultaEnGraficaTC(t);
    const m = n => oculto ? '••••' : fmt(n);
    chartDonutTC = new Chart(canvas, {
      type: 'doughnut',
      data: { labels: ['Cupo utilizado','Cupo disponible'], datasets: [{ data: [utilizado, disponible], backgroundColor: ['#c1443c','#159a80'], borderWidth: 2, borderColor: colorTema('--card') }] },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: '62%',
        plugins: {
          legend: { display:false },
          tooltip: { callbacks: { label:(ctx)=> ctx.label+': '+(oculto ? '••••' : fmt(ctx.parsed)) } }
        }
      }
    });
    document.getElementById('donutTCLegend').innerHTML = `
      <div class="legend-row"><span class="legend-dot" style="background:#c1443c"></span><span class="legend-name">Cupo utilizado</span><span class="legend-val num">${m(utilizado)} · ${pct}%</span></div>
      <div class="legend-row"><span class="legend-dot" style="background:#159a80"></span><span class="legend-name">Cupo disponible</span><span class="legend-val num">${m(disponible)} · ${100-pct}%</span></div>
      <div class="legend-row"><span class="legend-dot" style="background:var(--ink)"></span><span class="legend-name">Cupo total</span><span class="legend-val num">${m(total)}</span></div>
    `;
  }

  function renderLineChartTC(){
    if(typeof Chart === 'undefined'){ sinMotorGraficas('lineChartTC', 'lineTCEmpty'); return; }
    const canvas = document.getElementById('lineChartTC');
    const emptyBox = document.getElementById('lineTCEmpty');
    if(chartLineTC){ chartLineTC.destroy(); chartLineTC = null; }
    const t = data.tarjetas.find(t=>t.nombre===tcGraficaSeleccionada);
    if(!t){
      canvas.style.display = 'none'; emptyBox.style.display = 'block';
      return;
    }
    canvas.style.display = 'block'; emptyBox.style.display = 'none';
    const { labels, data: serie } = computeCupoUtilizadoSeries(t.nombre, tcLineRangeDays || null);
    const oculto = ocultaEnGraficaTC(t);
    const displayLabels = labels.map(d => new Date(d+'T00:00:00').toLocaleDateString('es-CO', {day:'2-digit', month:'short'}));
    chartLineTC = new Chart(canvas, {
      type: 'line',
      data: { labels: displayLabels, datasets: [{
        label: 'Cupo utilizado', data: serie,
        borderColor: '#c1443c', backgroundColor: 'rgba(193,68,60,.08)', fill: true,
        tension: 0.2, pointRadius: 2, pointHoverRadius: 4, borderWidth: 2
      }] },
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode:'index', intersect:false },
        plugins: {
          legend: { display:false },
          tooltip: { callbacks: { label:(ctx)=> 'Cupo utilizado: '+(oculto ? '••••' : fmt(ctx.parsed.y)) } }
        },
        scales: {
          y: { ticks: { font:{size:10}, callback:(v)=> oculto ? '' : ((v)=> '$'+(Math.abs(v)>=1000000?Math.round(v/1000000)+'M':Math.abs(v)>=1000?Math.round(v/1000)+'k':v))(v) }, grid:{color: colorTema('--line')} },
          x: { ticks: { font:{size:10}, maxRotation:0, autoSkip:true, maxTicksLimit:6 }, grid:{display:false} }
        }
      }
    });
  }

  function renderGraficasTC(){
    aplicarTemaGraficas();
    chartsTCStale = false;
    pintarOjo(document.getElementById('btnEyeGrafTC'), !!settings.ocultarGraficasTC);
    poblarSelectorGraficaTC();
    renderDonutChartTC();
    renderLineChartTC();
    renderCatChartTC();
  }

  document.getElementById('graficaTCSelect').addEventListener('change', (e)=>{
    tcGraficaSeleccionada = e.target.value;
    renderDonutChartTC();
    renderLineChartTC();
    renderCatChartTC();
  });

  document.querySelectorAll('.range-tab-tc').forEach(btn=>{
    btn.onclick = ()=>{
      document.querySelectorAll('.range-tab-tc').forEach(b=>b.classList.remove('active'));
      btn.classList.add('active');
      tcLineRangeDays = parseInt(btn.dataset.rangetc, 10) || 0;
      renderLineChartTC();
    };
  });

  // ---------- Rendimiento (interés compuesto diario) ----------
  // - Se acredita al comenzar cada día (medianoche, hora del teléfono), sin importar a
  //   qué hora se creó la cuenta o se activó el rendimiento.
  // - El interés de cada medianoche se calcula sobre el saldo con el que cerró el día
  //   anterior, con la tasa diaria equivalente a la E.A.: (1 + EA)^(1/365) − 1.
  // - No se registra como movimiento: se suma al saldo inicial (saldoBase). Cada abono se
  //   anota en rendHist ([día, monto]) para que la gráfica muestre la evolución día a día.
  // - Siempre se recalcula desde el punto de partida de cada cuenta (rendBase): si un
  //   movimiento llega tarde (atajo, automático), se edita o se borra, los intereses de
  //   esos días se corrigen solos. rendBase avanza al ajustar el saldo o cambiar la tasa,
  //   porque lo anterior ya quedó cerrado con las condiciones de entonces.
  // - Retención automática: un día se descuenta si los intereses de todas las cuentas del
  //   mismo banco llegan al tope legal de ese día.
  function sumarDias(key, n){
    const [y, m, d] = key.split('-').map(Number);
    return dayKey(new Date(y, m - 1, d + n));
  }
  const DIAS_RECALCULO = 400;
  function fijarBaseRend(c){ c.rendBase = { d: c.rendDia, p: c.rendPend || 0, g: c.rendGrav || 0 }; }
  function accrueInterest(){
    const hoy = dayKey(new Date());
    let cambio = false, abono = false;
    const lista = [];
    data.cuentas.forEach(c=>{
      if(!DIA_RE.test(c.rendDia || '')){ c.rendDia = hoy; cambio = true; }
      // Sin rendimiento, la fecha sigue a "hoy": si se activa después, cuenta desde ese día.
      if(!c.rendimiento){ if(c.rendDia !== hoy){ c.rendDia = hoy; cambio = true; } return; }
      if(c.rendDia > hoy) return; // el reloj del teléfono está atrasado: no se toca nada
      if(!c.rendBase || c.rendBase.d > c.rendDia){ fijarBaseRend(c); cambio = true; }
      const r = c.rendimiento, b = c.rendBase;
      lista.push({ c, r, b, banco: claveBanco(r), tasa: tasaDiaReckly(r.ea), porDia: {}, i: 0, mov: 0,
        base: redondear2(c.saldoBase - c.rendHist.reduce((s, [k, v])=>k > b.d ? s + v : s, 0)),
        hist: c.rendHist.filter(([k])=>k <= b.d), p: b.p, g: b.g, x: proxAbonoReckly(b.d, r.frec, r.dia, r.ancla), nb: b });
    });
    if(!lista.length){ if(cambio) save(); return false; }
    const porNombre = new Map(lista.map(x=>[x.c.nombre, x]));
    data.movimientos.forEach(m=>{
      const x = porNombre.get(m.cuenta);
      if(x){ const k = dayKey(m.fecha); x.porDia[k] = (x.porDia[k] || 0) + (m.tipo === 'Ingreso' ? m.monto : -m.monto); }
    });
    lista.forEach(x=>{ x.dias = Object.keys(x.porDia).sort(); });
    const corte = sumarDias(hoy, -DIAS_RECALCULO);
    let dia = lista.reduce((a, x)=>x.b.d < a ? x.b.d : a, hoy), vueltas = 0;
    while(dia < hoy && vueltas++ < 3700){
      const siguiente = sumarDias(dia, 1), tope = topeRetReckly(siguiente), bancos = {};
      lista.forEach(x=>{
        const activo = dia >= x.b.d;
        x.hoyGana = 0;
        if(!activo && !x.banco) return;
        while(x.i < x.dias.length && x.dias[x.i] <= dia){ x.mov += x.porDia[x.dias[x.i]]; x.i++; }
        // Saldo al cierre de "dia", sin lo ganado y aún no abonado. Antes de su punto de
        // partida, la cuenta solo cuenta para el tope de su banco.
        let saldo = x.mov + (activo ? x.base : x.c.saldoBase - x.c.rendHist.reduce((s, [k, v])=>k > dia ? s + v : s, 0));
        // Un ajuste hecho después de "dia" no existía ese día: no genera interés retroactivo.
        (x.c.ajusteHist || []).forEach(([k, v])=>{ if(k > dia) saldo -= v; });
        if(saldo > 0) x.hoyGana = saldo * x.tasa; // un saldo negativo no rinde
        if(x.banco) bancos[x.banco] = (bancos[x.banco] || 0) + x.hoyGana;
      });
      lista.forEach(x=>{
        if(dia < x.b.d) return;
        if(x.nb.d < corte && dia >= corte) x.nb = { d: dia, p: x.p, g: x.g };
        x.p += x.hoyGana;
        if(x.r.ret && (!x.r.auto || (x.banco ? bancos[x.banco] : x.hoyGana) >= tope)) x.g += x.hoyGana;
        if(siguiente >= x.x){
          const interes = abonoReckly(x.p, x.g, x.r.ret);
          if(interes > 0){
            x.base = redondear2(x.base + interes);
            x.hist.push([siguiente, interes]);
            x.p = 0; x.g = 0;
          }
          x.x = proxAbonoReckly(siguiente, x.r.frec, x.r.dia, x.r.ancla);
        }
      });
      dia = siguiente;
    }
    lista.forEach(x=>{
      const c = x.c;
      if(c.saldoBase !== x.base) abono = true;
      if(abono || c.rendDia !== hoy || c.rendPend !== x.p || c.rendGrav !== x.g || c.rendProx !== x.x || c.rendBase !== x.nb) cambio = true;
      c.saldoBase = x.base; c.rendHist = x.hist.slice(-MAX_REND_HIST);
      c.rendPend = x.p; c.rendGrav = x.g; c.rendProx = x.x; c.rendDia = hoy; c.rendBase = x.nb;
    });
    if(cambio) save();
    // La hoja de Google recibe los saldos nuevos en la próxima sincronización.
    if(abono) marcarSaldosSheet();
    return abono;
  }
  // Intereses de un día que ganan hoy las cuentas de un banco (para el tope de la retención).
  function interesDiaBanco(banco, exceptoId){
    const k = String(banco || '').trim().toLowerCase();
    let total = 0, n = 0;
    if(k) data.cuentas.forEach(c=>{
      if(c.id === exceptoId || claveBanco(c.rendimiento) !== k) return;
      total += Math.max(0, saldoCuenta(c.nombre)) * tasaDiaReckly(c.rendimiento.ea); n++;
    });
    return { total, n };
  }
  function retieneHoy(c){
    const r = c.rendimiento;
    if(!r || !r.ret) return false;
    if(!r.auto) return true;
    const total = r.banco ? interesDiaBanco(r.banco).total : Math.max(0, saldoCuenta(c.nombre)) * tasaDiaReckly(r.ea);
    return total >= topeRetReckly(sumarDias(dayKey(new Date()), 1));
  }
  // Si la app queda abierta al pasar la medianoche, el abono se hace en ese momento.
  setInterval(()=>{
    if(document.visibilityState !== 'visible') return;
    if(data.cuentas.some(c=>c.rendimiento && c.rendDia && c.rendDia < dayKey(new Date()))){
      if(accrueInterest()){ render(); renderGraficas(); }
    }
  }, 60000);
  document.addEventListener('visibilitychange', ()=>{
    if(document.visibilityState === 'visible' && accrueInterest()){ render(); renderGraficas(); }
  });

  // ---------- Movimientos automáticos programados ----------
  function addInterval(d, frecuencia){
    const nd = new Date(d);
    switch(frecuencia){
      case 'diaria': nd.setDate(nd.getDate()+1); break;
      case 'semanal': nd.setDate(nd.getDate()+7); break;
      case 'quincenal': nd.setDate(nd.getDate()+15); break;
      case 'mensual': {
        const day = nd.getDate();
        nd.setDate(1);
        nd.setMonth(nd.getMonth()+1);
        const lastDay = new Date(nd.getFullYear(), nd.getMonth()+1, 0).getDate();
        nd.setDate(Math.min(day, lastDay));
        break;
      }
      case 'anual': nd.setFullYear(nd.getFullYear()+1); break;
    }
    return nd;
  }

  function processAutomaticos(){
    const now = Date.now();
    let changed = false;
    let huboOmitidos = false;
    const nuevos = [];
    data.cuentas.forEach(c=>{
      let saldoProyectado = saldoCuenta(c.nombre);
      (c.automaticos||[]).forEach(rule=>{
        if(!rule.activo) return;
        let proxima = new Date(rule.proxima || rule.inicio).getTime();
        let guard = 0;
        while(proxima <= now && guard < 300){
          if(rule.tipo === 'Egreso' && !alcanza(saldoProyectado, rule.monto)){
            huboOmitidos = true;
            break; // sin saldo suficiente: queda pendiente, se reintenta en el próximo refresco
          }
          nuevos.push({
            id: uid(), tipo: rule.tipo, cuenta: c.nombre, monto: rule.monto,
            descripcion: rule.descripcion || ('Automático · '+rule.tipo), categoria: rule.categoria || '',
            fecha: new Date(proxima).toISOString(),
            fechaLabel: new Date(proxima).toLocaleDateString('es-CO', {day:'2-digit', month:'short'})
          });
          saldoProyectado += (rule.tipo === 'Ingreso' ? rule.monto : -rule.monto);
          changed = true;
          guard++;
          if(rule.frecuencia === 'una_vez'){ rule.activo = false; break; }
          proxima = addInterval(new Date(proxima), rule.frecuencia).getTime();
        }
        rule.proxima = new Date(proxima).toISOString();
      });
    });
    if(changed){
      nuevos.forEach(m=> data.movimientos.push(m));
      save();
      nuevos.forEach(m=> encolarMovimientoSheet(m));
      programarSync();
    } else if(huboOmitidos){
      save();
    }
    if(huboOmitidos) showToast('Un movimiento automático no se hizo por falta de saldo, queda pendiente');
    return changed;
  }

  function processPlanesCuotas(){
    const now = Date.now();
    let changed = false;
    let huboOmitidos = false;
    let huboHuerfanos = false;
    const saldoProyectado = {};
    const nuevasTC = [];
    const nuevasCuenta = [];
    data.planesCuotas.forEach(plan=>{
      if(!plan.activo) return;
      if(!data.cuentas.some(c=>c.nombre===plan.cuenta) || !data.tarjetas.some(t=>t.nombre===plan.tarjeta)){
        // La cuenta que paga o la tarjeta ya no existen (p. ej. copia restaurada incompleta).
        if(new Date(plan.proxima).getTime() <= now) huboHuerfanos = true;
        return;
      }
      if(saldoProyectado[plan.cuenta] === undefined) saldoProyectado[plan.cuenta] = saldoCuenta(plan.cuenta);
      let proxima = new Date(plan.proxima).getTime();
      let guard = 0;
      while(proxima <= now && plan.cuotasPagadas < plan.cuotasTotal && guard < 300){
        if(!alcanza(saldoProyectado[plan.cuenta], plan.montoCuota)){
          huboOmitidos = true;
          break; // sin saldo suficiente en la cuenta: la cuota queda pendiente, se reintenta después
        }
        const numCuota = plan.cuotasPagadas + 1;
        const linkId = uid();
        const fechaISO = new Date(proxima).toISOString();
        const fechaLabel = new Date(proxima).toLocaleDateString('es-CO', {day:'2-digit', month:'short'});
        const descBase = plan.descripcion ? plan.descripcion+' · ' : '';
        // A la tarjeta solo vuelve el capital (libera cupo); el interés sale de la
        // cuenta pero no aumenta el cupo por encima del cupo original.
        const capital = Math.min(plan.montoCuota, plan.capitalCuota || plan.montoCuota);
        const interes = plan.montoCuota - capital;
        nuevasTC.push({
          id: uid(), tipo:'Pago', tarjeta: plan.tarjeta, monto: capital,
          descripcion: descBase+'cuota '+numCuota+'/'+plan.cuotasTotal+(interes>0.5 ? ' (interés '+fmt(interes)+' aparte)' : ''), cuentaRelacionada: plan.cuenta,
          groupId: linkId, fecha: fechaISO, fechaLabel
        });
        nuevasCuenta.push({
          id: uid(), tipo:'Egreso', cuenta: plan.cuenta, monto: plan.montoCuota,
          descripcion: 'Cuota '+numCuota+'/'+plan.cuotasTotal+' tarjeta '+plan.tarjeta,
          groupId: linkId, fecha: fechaISO, fechaLabel
        });
        saldoProyectado[plan.cuenta] -= plan.montoCuota;
        plan.cuotasPagadas = numCuota;
        changed = true;
        guard++;
        if(plan.cuotasPagadas >= plan.cuotasTotal){ plan.activo = false; break; }
        proxima = addInterval(new Date(proxima), 'mensual').getTime();
      }
      plan.proxima = new Date(proxima).toISOString();
    });
    if(huboOmitidos) showToast('Una cuota de tarjeta no se pagó por falta de saldo, queda pendiente');
    else if(huboHuerfanos) showToast('Hay cuotas programadas cuya cuenta o tarjeta ya no existe; no se pagaron');
    if(changed){
      nuevasTC.forEach(m=> data.movimientosTC.push(m));
      nuevasCuenta.forEach(m=> data.movimientos.push(m));
      save();
      nuevasCuenta.forEach(m=> encolarMovimientoSheet(m));
      nuevasTC.forEach(m=> encolarMovimientoSheet({
        id: m.id, tipo: m.tipo, cuenta: 'TC: '+m.tarjeta, monto: m.monto,
        descripcion: m.descripcion + ' · Cuenta origen: ' + m.cuentaRelacionada,
        fecha: m.fecha
      }));
      programarSync();
    }
    return changed;
  }

  // ---------- Listas de movimientos: 5 a la vista y el resto deslizando dentro ----------
  // Así las cuentas y tarjetas de arriba no se pierden al revisar los movimientos.
  const MOVS_A_LA_VISTA = 5, MOVS_EN_LISTA = 100;
  function ajustarListaMovs(lista){
    const filas = lista.querySelectorAll('.mov-swipe');
    const barra = lista.parentElement.querySelector('.mov-barra');
    const hay = filas.length > MOVS_A_LA_VISTA;
    lista.classList.toggle('con-scroll', hay);
    barra.style.display = hay ? 'block' : 'none';
    // Si llegó un movimiento nuevo, se vuelve arriba para que se vea.
    const primero = filas.length ? filas[0].dataset.id : '';
    if(lista.dataset.primero !== primero){ lista.dataset.primero = primero; lista.scrollTop = 0; }
    if(!hay){ lista.style.maxHeight = ''; return; }
    const alto = filas[MOVS_A_LA_VISTA - 1].getBoundingClientRect().bottom - filas[0].getBoundingClientRect().top;
    if(alto > 0) lista.style.maxHeight = Math.ceil(alto) + 'px';
    pintarBarraMovs(lista);
  }
  // Barra fina a la derecha (el iPhone esconde la suya): indica que hay más y dónde vas.
  function pintarBarraMovs(lista){
    const barra = lista.parentElement.querySelector('.mov-barra'), pulgar = barra.firstElementChild;
    const total = lista.scrollHeight, visto = lista.clientHeight;
    if(!visto || total <= visto) return;
    const alto = Math.max(28, visto * visto / total);
    pulgar.style.height = alto + 'px';
    pulgar.style.transform = 'translateY(' + Math.min(1, Math.max(0, lista.scrollTop / (total - visto))) * (visto - alto) + 'px)';
  }
  ['movList', 'movListTC'].forEach(id=>{
    const lista = document.getElementById(id);
    lista.addEventListener('scroll', ()=>pintarBarraMovs(lista), { passive: true });
  });
  window.addEventListener('resize', ()=>['movList', 'movListTC'].forEach(id=>ajustarListaMovs(document.getElementById(id))));

  // ---------- Render ----------
  let suprimirClickReorden = false; // true justo después de soltar una cuenta arrastrada
  // Cada saldo se oculta por separado: el ojo del total solo oculta el total, y el ojo de
  // cada cuenta o tarjeta solo oculta esa cuenta o tarjeta. Los movimientos siempre se ven.
  // Próxima fecha límite de pago de una tarjeta: {k: AAAA-MM-DD, faltan: días} o null.
  function proximoPago(dia){
    if(!dia || !window.RecklyAvisos) return null;
    let k = dayKey(new Date());
    for(let i = 0; i <= 31; i++, k = sumarDias(k, 1)) if(window.RecklyAvisos.tocaAviso(dia, k)) return { k, faltan: i };
    return null;
  }
  // Renglón "Pagar hasta" de la tarjeta. Se resalta desde 3 días antes, solo si hay compras por pagar.
  function lineaPago(t){
    const p = proximoPago(t.pagoDia);
    if(!p) return '';
    const cerca = p.faltan <= 3 && cupoUtilizadoTarjeta(t.nombre) > 0;
    const cuando = p.faltan === 0 ? 'hoy' : p.faltan === 1 ? 'mañana' : 'el ' + fechaCorta(p.k);
    return `<div class="tc-pago${cerca ? ' cerca' : ''}">Pagar hasta ${escapeHtml(cuando)}</div>`;
  }
  function renderTarjetas(){
    const totalTC = data.tarjetas.filter(t=>t.incluirTotal).reduce((a,t)=>a+cupoDisponible(t.nombre),0);
    document.getElementById('totalTC').textContent = settings.ocultarTC ? '•••••••' : fmt(totalTC);
    // Cupo usado: compras que aún no se han pagado, de las mismas tarjetas que suman al total.
    const usadoTC = data.tarjetas.filter(t=>t.incluirTotal).reduce((a,t)=>a+cupoUtilizadoTarjeta(t.nombre),0);
    document.getElementById('usadoTC').textContent = settings.ocultarTC ? '•••••' : fmt(redondear2(usadoTC));
    document.getElementById('tarjetasCount').textContent =
      data.tarjetas.length ? data.tarjetas.length + ' tarjeta' + (data.tarjetas.length>1?'s':'') + ' · ' + data.tarjetas.filter(t=>t.incluirTotal).length + ' en el total' : 'Sin tarjetas todavía';
    pintarOjo(document.getElementById('btnEyeTC'), settings.ocultarTC);
    pintarOjo(document.getElementById('btnEyeGrafTC'), !!settings.ocultarGraficasTC);

    const grid = document.getElementById('tarjetasGrid');
    grid.innerHTML = '';
    data.tarjetas.forEach(t=>{
      const oculto = !!t.oculto;
      const color = safeColor(t.color);
      const cupo = cupoDisponible(t.nombre);
      const el = document.createElement('div');
      el.className = 'cuenta-card';
      el.dataset.id = t.id;
      if(color){
        el.style.background = color + '17';
        el.style.borderColor = color + '55';
      }
      el.innerHTML = `
        <div class="crow">
          <div class="cuenta-badge" style="background:${color?color+'30':'var(--paper)'};">${safeEmoji(t.emoji) || '💳'}</div>
          <button class="cuenta-eye" data-id="${escapeHtml(t.id)}" aria-label="${oculto?'Mostrar saldo':'Ocultar saldo'}">${oculto?ICONO_OJO_OFF:ICONO_OJO}</button>
        </div>
        <div class="nombre">${escapeHtml(t.nombre)}</div>
        <div class="saldo num" style="color:${cupo<0?'var(--down)':'var(--ink)'}">${oculto?'••••':fmt(cupo)}</div>${lineaPago(t)}
      `;
      el.onclick = ()=>{ if(!suprimirClickReorden) openEditTarjeta(t.id); };
      el.querySelector('.cuenta-eye').onclick = (ev)=>{
        ev.stopPropagation();
        const tt = data.tarjetas.find(x=>x.id===t.id);
        tt.oculto = !tt.oculto;
        save(); render();
      };
      grid.appendChild(el);
    });
    const addCard = document.createElement('div');
    addCard.className = 'cuenta-card add';
    addCard.textContent = '＋';
    addCard.onclick = ()=>openNewTarjeta();
    grid.appendChild(addCard);

    const movSelectTC = document.getElementById('inMovTCTarjeta');
    if(movSelectTC) movSelectTC.innerHTML = data.tarjetas.map(t=>`<option value="${escapeHtml(t.nombre)}">${emojiPrefijo(t.emoji)}${escapeHtml(t.nombre)}</option>`).join('');
    const cuentaSelectsTC = [document.getElementById('inMovTCCuentaPago'), document.getElementById('inCompraCuenta')];
    cuentaSelectsTC.forEach(sel=>{ if(sel) sel.innerHTML = data.cuentas.map(c=>`<option value="${escapeHtml(c.nombre)}">${emojiPrefijo(c.emoji)}${escapeHtml(c.nombre)}</option>`).join(''); });

    const listTC = document.getElementById('movListTC');
    if(listTC){
      const recientesTC = [...data.movimientosTC].reverse().slice(0, MOVS_EN_LISTA);
      if(!recientesTC.length){
        listTC.innerHTML = '<div class="empty">Todavía no has registrado movimientos de tarjetas.<br>Toca "Registrar movimiento" para empezar.</div>';
      } else {
        listTC.innerHTML = recientesTC.map(m=>{
          const cls = m.tipo==='Pago' ? 'in':'out';
          const sign = m.tipo==='Pago' ? '+':'−';
          return `<div class="mov-swipe" data-origen="tc" data-id="${escapeHtml(m.id)}"><button class="mov-edit" tabindex="-1" aria-label="Editar movimiento"><span class="mov-edit-lbl">${ICONO_LAPIZ}<span>Editar</span></span></button><button class="mov-del" tabindex="-1" aria-label="Eliminar movimiento"><span class="mov-del-lbl">${ICONO_PAPELERA}<span>Eliminar</span></span></button><div class="mov-item" role="button" tabindex="0">
            <div class="mov-icon ${cls}">${m.tipo==='Pago'?'↑':'↓'}</div>
            <div class="mov-mid">
              <div class="mov-desc">${escapeHtml(m.descripcion) || m.tipo}</div>
              <div class="mov-meta">${escapeHtml(m.tarjeta)} · ${escapeHtml(m.fechaLabel)}${m.categoria?' · '+escapeHtml(m.categoria):''}${(m.cuotas||1)>1?' · '+m.cuotas+' cuotas':''}</div>
            </div>
            <div class="mov-amt ${cls} num">${sign+' '+numFmt(m.monto)}</div>
          </div></div>`;
        }).join('');
      }
      ajustarListaMovs(listTC);
    }
  }

  function render(){
    accrueInterest(); // si cambió un movimiento de días anteriores, sus intereses se corrigen aquí
    const total = data.cuentas.filter(c=>c.incluirTotal).reduce((a,c)=>a+saldoCuenta(c.nombre),0);
    document.getElementById('totalSaldo').textContent = settings.ocultar ? '•••••••' : fmt(total);
    document.getElementById('cuentasCount').textContent =
      data.cuentas.length ? data.cuentas.length + ' cuenta' + (data.cuentas.length>1?'s':'') + ' · ' + data.cuentas.filter(c=>c.incluirTotal).length + ' en el total' : 'Sin cuentas todavía';
    pintarOjo(document.getElementById('btnEye'), settings.ocultar);
    pintarOjo(document.getElementById('btnEyeGraf'), !!settings.ocultarGraficas);

    const grid = document.getElementById('cuentasGrid');
    grid.innerHTML = '';
    data.cuentas.forEach(c=>{
      const s = saldoCuenta(c.nombre);
      const oculto = !!c.oculto;
      const color = safeColor(c.color);
      const el = document.createElement('div');
      el.className = 'cuenta-card';
      el.dataset.id = c.id;
      if(color){
        el.style.background = color + '17';
        el.style.borderColor = color + '55';
      }
      el.innerHTML = `
        <div class="crow">
          <div class="cuenta-badge" style="background:${color?color+'30':'var(--paper)'};">${safeEmoji(c.emoji) || '💼'}</div>
          <button class="cuenta-eye" data-id="${escapeHtml(c.id)}" aria-label="${oculto?'Mostrar saldo':'Ocultar saldo'}">${oculto?ICONO_OJO_OFF:ICONO_OJO}</button>
        </div>
        <div class="nombre">${escapeHtml(c.nombre)}</div>
        <div class="saldo num" style="color:${s<0?'var(--down)':'var(--ink)'}">${oculto?'••••':fmt(s)}</div>
        ${c.rendimiento?'<span class="badge">'+escapeHtml(mostrarTasa(c.rendimiento.ea) || '0')+'% EA'+(c.rendimiento.frec && c.rendimiento.frec !== 'diaria' ? ' · '+REND_FREC_CORTA[c.rendimiento.frec] : '')+'</span>':''}
      `;
      el.onclick = ()=>{ if(!suprimirClickReorden) openEditCuenta(c.id); };
      el.querySelector('.cuenta-eye').onclick = (ev)=>{
        ev.stopPropagation();
        const cc = data.cuentas.find(x=>x.id===c.id);
        cc.oculto = !cc.oculto;
        save(); render();
      };
      grid.appendChild(el);
    });
    const addCard = document.createElement('div');
    addCard.className = 'cuenta-card add';
    addCard.textContent = '＋';
    addCard.onclick = ()=>openNewCuenta();
    grid.appendChild(addCard);

    const movSelect = document.getElementById('inMovCuenta');
    movSelect.innerHTML = data.cuentas.map(c=>`<option value="${escapeHtml(c.nombre)}">${emojiPrefijo(c.emoji)}${escapeHtml(c.nombre)}</option>`).join('');

    const list = document.getElementById('movList');
    const recientes = [...data.movimientos].reverse().slice(0, MOVS_EN_LISTA);
    if(!recientes.length){
      list.innerHTML = '<div class="empty">Todavía no has registrado movimientos.<br>Toca "Registrar movimiento" para empezar.</div>';
    } else {
      list.innerHTML = recientes.map(m=>{
        const cls = m.tipo==='Ingreso' ? 'in':'out';
        const sign = m.tipo==='Ingreso' ? '+':'−';
        return `<div class="mov-swipe" data-origen="cuenta" data-id="${escapeHtml(m.id)}"><button class="mov-edit" tabindex="-1" aria-label="Editar movimiento"><span class="mov-edit-lbl">${ICONO_LAPIZ}<span>Editar</span></span></button><button class="mov-del" tabindex="-1" aria-label="Eliminar movimiento"><span class="mov-del-lbl">${ICONO_PAPELERA}<span>Eliminar</span></span></button><div class="mov-item" role="button" tabindex="0">
          <div class="mov-icon ${cls}">${m.tipo==='Ingreso'?'↑':'↓'}</div>
          <div class="mov-mid">
            <div class="mov-desc">${escapeHtml(m.descripcion) || m.tipo}</div>
            <div class="mov-meta">${escapeHtml(m.cuenta)} · ${escapeHtml(m.fechaLabel)}${m.categoria?' · '+escapeHtml(m.categoria):''}</div>
          </div>
          <div class="mov-amt ${cls} num">${sign+' '+numFmt(m.monto)}</div>
        </div></div>`;
      }).join('');
    }
    ajustarListaMovs(list);

    renderTarjetas();

    chartsStale = true;
    if(currentPageIndex === 0) renderGraficas();
    chartsTCStale = true;
    if(currentPageIndex === 3) renderGraficasTC();

    renderSyncStatus();
    programarSyncCuentas();
  }

  function renderSyncStatus(){
    const conectado = syncHabilitado();
    document.getElementById('banner').style.display = conectado ? 'none' : 'flex';
    document.getElementById('btnSheetLink').style.display = settings.sheetId ? 'flex' : 'none';
    const statusLine = document.getElementById('statusLine');
    const dot = document.getElementById('statusDot');
    const text = document.getElementById('statusText');
    if(!conectado){
      statusLine.style.display = 'none';
      return;
    }
    statusLine.style.display = 'flex';
    const pendientes = pendingRows.length + pendingBorrar.length;
    if(lastError && !syncEnCurso){
      statusLine.classList.add('err');
      dot.classList.remove('on');
      const sesion = /token-expired|sesión de google venció/i.test(lastError);
      text.textContent = sesion
        ? 'Sesión de Google vencida' + (pendientes ? ' · ' + pendientes + ' sin subir' : '') + ' · toca para subir'
        : (pendientes ? pendientes+' movimiento(s) sin subir' : 'No se pudo sincronizar') + ' · toca para reintentar';
      statusLine.onclick = ()=>reintentarSyncInteractivo();
    } else if(pendientes){
      // Solo se muestra "subiendo" mientras haya movimientos en cola. Los saldos y el
      // Resumen de la hoja se actualizan después, en segundo plano.
      statusLine.classList.remove('err');
      dot.classList.remove('on');
      text.textContent = pendientes === 1 ? 'Subiendo 1 movimiento a Google Sheets…' : 'Subiendo ' + pendientes + ' movimientos a Google Sheets…';
      statusLine.onclick = null;
    } else {
      statusLine.classList.remove('err');
      dot.classList.add('on');
      text.textContent = 'Sincronizado con Google Sheets';
      statusLine.onclick = null;
    }
  }

  function toggleOverlay(id, show){ document.getElementById(id).classList.toggle('show', show); }
  let toastTimer = null;
  function showToast(msg){
    const t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('show');
    const dur = msg.length > 40 ? 5000 : 2200;
    // Cancela el temporizador anterior: si no, un toast viejo escondía antes de tiempo al nuevo.
    clearTimeout(toastTimer);
    toastTimer = setTimeout(()=>t.classList.remove('show'), dur);
  }

  // ---------- Errores claros ----------
  let lastError = null;
  function friendlyError(raw){
    const s = (raw||'').toLowerCase();
    if(s.includes('no-client-id')) return 'Falta pegar tu Client ID de Google en Ajustes ⚙️ antes de conectar.';
    if(s.includes('access_denied') || s.includes('403') || s.includes('has not completed') || s.includes('verification')) return 'Tu cuenta de Google no está autorizada todavía para usar esta app. Ve a Google Cloud Console > APIs & Services > OAuth consent screen > sección "Test users", y agrega ahí tu correo de Gmail exacto.';
    if(s.includes('has not been used') || (s.includes('disabled') && s.includes('api'))) return 'La Google Sheets API no está habilitada (o Google todavía no terminó de activarla, puede tardar 2-3 minutos). Ve a APIs & Services > Library > busca "Google Sheets API" > Enable, espera un momento y vuelve a intentar.';
    if(s.includes('token-expired') || s.includes('sesión de google venció')) return 'Tu sesión con Google venció (dura aproximadamente 1 hora). Tus movimientos están guardados en el teléfono: toca la línea de estado o "Conectar" para volver a iniciar sesión y se subirán los pendientes.';
    if(s.includes('timeout')) return 'Google tardó demasiado en responder al inicio de sesión. Intenta de nuevo; tus movimientos pendientes no se pierden.';
    if(s.includes('popup') || s.includes('closed') || s.includes('cancel')) return 'Parece que cerraste la ventana de inicio de sesión de Google antes de terminar. Toca Conectar de nuevo y completa todo el proceso hasta el final (incluyendo el botón Continuar/Permitir).';
    if(s.includes('redirect_uri') || s.includes('origin') || s.includes('idpiframe') || s.includes('unregistered')) return 'El origen de esta página no está autorizado en tu Client ID de Google. Revisa en Google Cloud > Credentials que "Orígenes autorizados de JavaScript" tenga exactamente tu dominio de github.io, sin barra ni ruta al final.';
    if(s.includes('invalid_client') || s.includes('client')) return 'El Client ID pegado en Ajustes no parece válido. Revisa que lo copiaste completo, sin espacios, terminando en .apps.googleusercontent.com.';
    if(s.includes('failed to fetch') || s.includes('networkerror') || s.includes('load failed')) return 'No se pudo conectar a internet en este momento para hablar con Google. Revisa tu conexión e intenta de nuevo.';
    return 'Google devolvió un error que no reconozco automáticamente. Copia el detalle técnico de abajo y compártemelo para revisarlo juntos.';
  }
  function showError(raw, title, explicacion){
    document.getElementById('errorTitle').textContent = title || 'No se pudo conectar';
    document.getElementById('errorFriendly').textContent = explicacion || friendlyError(raw);
    document.getElementById('errorTech').textContent = (raw && raw.toString) ? raw.toString() : JSON.stringify(raw);
    toggleOverlay('errorOverlay', true);
  }
  document.getElementById('errorClose').onclick = ()=>toggleOverlay('errorOverlay', false);
  document.getElementById('errorCopy').onclick = async ()=>{
    try{
      await navigator.clipboard.writeText(document.getElementById('errorTech').textContent);
      showToast('Detalle copiado');
    }catch(e){ showToast('No se pudo copiar, selecciona el texto manualmente'); }
  };

  // ---------- Reordenar cuentas y tarjetas ----------
  // (suprimirClickReorden se declara arriba de render(), que lo usa.)
  // Mantener presionada una cuenta (≈0,4 s) la "levanta"; al arrastrarla, las demás se
  // reacomodan (arriba, abajo, a un lado o al otro). Al soltarla se guarda el nuevo orden.
  // Un toque normal sigue abriendo la cuenta, y desplazar la pantalla sigue funcionando
  // porque si el dedo se mueve antes de tiempo no se activa el arrastre.
  function activarReordenar(grid, obtenerLista, asignarLista){
    if(!grid) return;
    const ESPERA = 380, TOLERANCIA = 8;
    let timer = null, inicio = null, drag = null;
    const esCard = el => el && el.parentNode === grid && el.classList.contains('cuenta-card') && !el.classList.contains('add');
    function cancelarEspera(){ if(timer){ clearTimeout(timer); timer = null; } }
    function posicionar(x, y){
      const el = drag.el;
      el.style.transform = 'none';
      const r = el.getBoundingClientRect();
      el.style.transform = `translate(${x - drag.offX - r.left}px, ${y - drag.offY - r.top}px) scale(1.04)`;
    }
    grid.addEventListener('pointerdown', e=>{
      if(e.pointerType === 'mouse' && e.button !== 0) return;
      const card = e.target.closest('.cuenta-card');
      if(!esCard(card) || e.target.closest('.cuenta-eye')) return;
      cancelarEspera();
      inicio = { x: e.clientX, y: e.clientY, id: e.pointerId };
      timer = setTimeout(()=>{
        timer = null;
        if(!inicio) return;
        const r = card.getBoundingClientRect();
        drag = { el: card, offX: inicio.x - r.left, offY: inicio.y - r.top, cambio: false };
        card.classList.add('arrastrando');
        grid.classList.add('reordenando');
        posicionar(inicio.x, inicio.y);
        if(navigator.vibrate) navigator.vibrate(12);
      }, ESPERA);
    });
    window.addEventListener('pointermove', e=>{
      if(!inicio || e.pointerId !== inicio.id) return;
      if(!drag){
        // Se movió antes de tiempo: es un desplazamiento normal, no un arrastre.
        if(Math.abs(e.clientX - inicio.x) > TOLERANCIA || Math.abs(e.clientY - inicio.y) > TOLERANCIA){ cancelarEspera(); inicio = null; }
        return;
      }
      e.preventDefault();
      const bajo = document.elementFromPoint(e.clientX, e.clientY);
      const destino = bajo && bajo.closest('.cuenta-card');
      if(esCard(destino) && destino !== drag.el){
        const cards = [...grid.children].filter(esCard);
        if(cards.indexOf(drag.el) < cards.indexOf(destino)) destino.after(drag.el); else destino.before(drag.el);
        drag.cambio = true;
      }
      posicionar(e.clientX, e.clientY);
    }, { passive: false });
    function terminar(e){
      if(!inicio || (e && e.pointerId !== inicio.id)) return;
      cancelarEspera();
      inicio = null;
      if(!drag) return;
      const { el, cambio } = drag;
      drag = null;
      el.classList.remove('arrastrando');
      el.style.transform = '';
      grid.classList.remove('reordenando');
      // El "click" que llega al soltar no debe abrir la cuenta.
      suprimirClickReorden = true;
      setTimeout(()=>{ suprimirClickReorden = false; }, 350);
      if(!cambio) return;
      const lista = obtenerLista();
      const nueva = [...grid.children].filter(esCard).map(c=>lista.find(x=>x.id === c.dataset.id)).filter(Boolean);
      if(nueva.length === lista.length){ asignarLista(nueva); save(); render(); }
    }
    window.addEventListener('pointerup', terminar);
    window.addEventListener('pointercancel', terminar);
    // En el iPhone, mientras se arrastra, la página no debe desplazarse.
    grid.addEventListener('touchmove', e=>{ if(drag) e.preventDefault(); }, { passive: false });
    grid.addEventListener('click', e=>{ if(suprimirClickReorden){ e.stopPropagation(); e.preventDefault(); } }, true);
    grid.addEventListener('contextmenu', e=>{ if(drag || timer) e.preventDefault(); });
  }
  activarReordenar(document.getElementById('cuentasGrid'), ()=>data.cuentas, l=>{ data.cuentas = l; });
  activarReordenar(document.getElementById('tarjetasGrid'), ()=>data.tarjetas, l=>{ data.tarjetas = l; });

  // ---------- Ojo global ----------
  document.getElementById('btnEye').onclick = ()=>{
    settings.ocultar = !settings.ocultar;
    saveSettingsLS(); render();
  };
  document.getElementById('btnEyeTC').onclick = ()=>{
    settings.ocultarTC = !settings.ocultarTC;
    saveSettingsLS(); render();
  };

  // ---------- Qué cuentas suman al total ----------
  function renderTotalConfigList(){
    const box = document.getElementById('totalConfigList');
    if(!data.cuentas.length){
      box.innerHTML = '<div class="empty">Todavía no tienes cuentas creadas.</div>';
      return;
    }
    box.innerHTML = '';
    data.cuentas.forEach(c=>{
      const row = document.createElement('div');
      row.className = 'swrow';
      row.innerHTML = `<span class="swlabel">${emojiPrefijo(c.emoji)}${escapeHtml(c.nombre)}</span>
        <div class="swtoggle ${c.incluirTotal?'on':''}" data-id="${escapeHtml(c.id)}"><div class="knob"></div></div>`;
      row.querySelector('.swtoggle').onclick = ()=>{
        c.incluirTotal = !c.incluirTotal;
        save(); render(); renderTotalConfigList();
        marcarSaldosSheet();
      };
      box.appendChild(row);
    });
  }
  document.getElementById('tickerInfo').onclick = ()=>{
    renderTotalConfigList();
    toggleOverlay('overlayTotalConfig', true);
  };
  document.getElementById('closeTotalConfig').onclick = ()=>toggleOverlay('overlayTotalConfig', false);

  // ---------- Qué tarjetas suman al total ----------
  function renderTotalTCConfigList(){
    const box = document.getElementById('totalTCConfigList');
    if(!data.tarjetas.length){
      box.innerHTML = '<div class="empty">Todavía no tienes tarjetas creadas.</div>';
      return;
    }
    box.innerHTML = '';
    data.tarjetas.forEach(t=>{
      const row = document.createElement('div');
      row.className = 'swrow';
      row.innerHTML = `<span class="swlabel">${emojiPrefijo(t.emoji)}${escapeHtml(t.nombre)}</span>
        <div class="swtoggle ${t.incluirTotal?'on':''}" data-id="${escapeHtml(t.id)}"><div class="knob"></div></div>`;
      row.querySelector('.swtoggle').onclick = ()=>{
        t.incluirTotal = !t.incluirTotal;
        save(); render(); renderTotalTCConfigList();
      };
      box.appendChild(row);
    });
  }
  document.getElementById('tickerInfoTC').onclick = ()=>{
    renderTotalTCConfigList();
    toggleOverlay('overlayTotalTCConfig', true);
  };
  document.getElementById('closeTotalTCConfig').onclick = ()=>toggleOverlay('overlayTotalTCConfig', false);


  // ---------- Ajustes ----------
  // En rojo cuando la bandeja necesita algo del usuario (actualizarla o autorizarla).
  function pintarPillAtajo(){
    const pill = document.getElementById('atajoSettingsEstado');
    const vieja = bandejaVersionVista > 0 && bandejaVersionVista < BANDEJA_VERSION;
    pill.textContent = !atajoConfigurado() ? 'Configurar' : faltaAutorizar() ? 'Falta autorizar' : vieja ? 'Actualizar' : 'Activo';
    pill.classList.toggle('urgente', atajoConfigurado() && (faltaAutorizar() || vieja));
  }
  document.getElementById('btnSettings').onclick = ()=>{
    pintarPillAtajo();
    document.getElementById('bloqueoSettingsEstado').textContent = leerLock() ? 'Activo' : 'Desactivado';
    renderReporteAjustes();
    renderTemaAjustes();
    pintarPillAvisos();
    toggleOverlay('overlaySettings', true);
  };
  document.getElementById('cancelSettings').onclick = ()=>toggleOverlay('overlaySettings', false);

  // ---------- Reporte mensual (PDF de una página) ----------
  // El usuario elige un día del mes (1–31; en meses más cortos se usa el último día). Ese
  // día se cierra el periodo [mismo día del mes anterior, día anterior] y al abrir Reckly
  // aparece el aviso. Si lo deja para después, queda pendiente en Ajustes.
  // El archivo se arma en el teléfono (reporte.js) y no se envía a ningún servidor.
  const MESES_CORTOS = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
  const PERIODO_RE = /^(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})$/;
  function fechaReporte(key){ const [y, m, d] = key.split('-').map(Number); return `${d} ${MESES_CORTOS[m - 1]} ${y}`; }
  function corteDelMes(y, m, dia){ // m: mes 0-11 (puede salirse del rango, Date lo ajusta)
    const ultimo = new Date(y, m + 1, 0).getDate();
    return dayKey(new Date(y, m, Math.min(dia, ultimo)));
  }
  // Quincenal: dos cortes al mes, el día elegido y 15 días después (o antes, si el día
  // elegido pasa del 15). Ej.: día 2 → cortes el 2 y el 17 de cada mes.
  const frecReporte = () => settings.reporteFrec === 'quincenal' ? 'quincenal' : 'mensual';
  function diasDeCorte(dia, frec){
    if((frec || frecReporte()) !== 'quincenal') return [dia];
    return [dia, dia <= 15 ? dia + 15 : dia - 15].sort((a, b)=>a - b);
  }
  // Cortes (claves de día, ordenadas) de los meses m-2 … m+1 alrededor de una fecha.
  function cortesCerca(y, m, dia, frec){
    const lista = [];
    for(let i = -2; i <= 1; i++) diasDeCorte(dia, frec).forEach(d=>lista.push(corteDelMes(y, m + i, d)));
    return Array.from(new Set(lista)).sort();
  }
  function corteReciente(dia, frec){
    const hoy = new Date(), hk = dayKey(hoy);
    return cortesCerca(hoy.getFullYear(), hoy.getMonth(), dia, frec).filter(k=>k <= hk).pop();
  }
  function corteSiguiente(dia, frec){
    const hoy = new Date(), hk = dayKey(hoy);
    return cortesCerca(hoy.getFullYear(), hoy.getMonth(), dia, frec).find(k=>k > hk);
  }
  function periodoDeCorte(corte, dia, frec){
    const [y, m] = corte.split('-').map(Number);
    const previo = cortesCerca(y, m - 1, dia, frec).filter(k=>k < corte).pop();
    return { desde: previo, hasta: sumarDias(corte, -1) };
  }
  const periodoTexto = p => `${fechaReporte(p.desde)} – ${fechaReporte(p.hasta)}`;
  const periodoClave = p => p.desde + '_' + p.hasta;
  function periodoDeClave(k){ const m = PERIODO_RE.exec(k || ''); return m ? { desde: m[1], hasta: m[2] } : null; }

  function datosReporte(p){
    const enRango = k => k >= p.desde && k <= p.hasta;
    const antes = sumarDias(p.desde, -1);
    const ligadosTC = new Set(data.movimientosTC.map(m=>m.groupId).filter(Boolean));
    const movs = data.movimientos.filter(m=>enRango(dayKey(m.fecha)))
      .sort((a, b)=>new Date(a.fecha) - new Date(b.fecha))
      .map(m=>({ fecha: new Date(m.fecha), dia: dayKey(m.fecha), tipo: m.tipo, cuenta: m.cuenta,
        categoria: m.categoria || (m.tipo === 'Egreso' && m.groupId && ligadosTC.has(m.groupId) ? 'Pago de tarjeta' : ''),
        descripcion: m.descripcion || '', monto: m.monto }));
    const sumar = (lista, f) => redondear2(lista.reduce((a, x)=>a + f(x), 0));
    const enPeriodo = hist => redondear2((hist || []).filter(([k])=>enRango(k)).reduce((a, [, v])=>a + v, 0));
    const cuentas = data.cuentas.map(c=>{
      const mc = movs.filter(m=>m.cuenta === c.nombre);
      return { nombre: c.nombre, incluida: !!c.incluirTotal,
        inicial: saldoCuentaAlDia(c, antes), final: saldoCuentaAlDia(c, p.hasta),
        ingresos: sumar(mc.filter(m=>m.tipo === 'Ingreso'), m=>m.monto),
        egresos: sumar(mc.filter(m=>m.tipo === 'Egreso'), m=>m.monto),
        rendimientos: enPeriodo(c.rendHist), ajustes: enPeriodo(c.ajusteHist) };
    });
    const cupoAlDia = (t, d) => redondear2(data.movimientosTC.reduce((s, m)=>
      m.tarjeta === t.nombre && dayKey(m.fecha) <= d ? s + (m.tipo === 'Pago' ? m.monto : -m.monto) : s, t.cupoInicial));
    const movsTC = data.movimientosTC.filter(m=>enRango(dayKey(m.fecha)))
      .sort((a, b)=>new Date(a.fecha) - new Date(b.fecha))
      .map(m=>({ fecha: new Date(m.fecha), tarjeta: m.tarjeta, tipo: m.tipo, categoria: m.categoria || '', descripcion: m.descripcion || '', monto: m.monto }));
    const tarjetas = data.tarjetas.map(t=>({ nombre: t.nombre, inicial: cupoAlDia(t, antes), final: cupoAlDia(t, p.hasta),
      compras: sumar(movsTC.filter(m=>m.tarjeta === t.nombre && m.tipo === 'Compra'), m=>m.monto),
      pagos: sumar(movsTC.filter(m=>m.tarjeta === t.nombre && m.tipo === 'Pago'), m=>m.monto) }));
    const diario = [];
    for(let k = p.desde, n = 0; k <= p.hasta && n < 40; k = sumarDias(k, 1), n++){
      const md = movs.filter(m=>m.dia === k);
      const [y, mm, d] = k.split('-').map(Number);
      diario.push({ fecha: new Date(y, mm - 1, d), etiqueta: `${d} ${MESES_CORTOS[mm - 1]}`,
        ingresos: sumar(md.filter(m=>m.tipo === 'Ingreso'), m=>m.monto), egresos: sumar(md.filter(m=>m.tipo === 'Egreso'), m=>m.monto),
        saldo: redondear2(data.cuentas.reduce((s, c)=>s + saldoCuentaAlDia(c, k), 0)) });
    }
    const categoriasColor = { 'Pago de tarjeta': '#475569', 'Sin categoría': '#CBD5E1' };
    CATEGORIAS_INGRESO.concat(CATEGORIAS_EGRESO).forEach(c=>{ if(!categoriasColor[c.v]) categoriasColor[c.v] = c.c; });
    return { periodoTexto: periodoTexto(p), titulo: frecReporte() === 'quincenal' ? 'Reporte quincenal' : 'Reporte mensual',
      generadoTexto: new Date().toLocaleString('es-CO', { day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' }),
      cuentas, movimientos: movs, tarjetas, movimientosTC: movsTC, diario, categoriasColor };
  }

  async function descargarReporte(p){
    if(!window.RecklyReporte){ showToast('No se pudo preparar el reporte. Toca ⬇️ Actualizar Reckly e inténtalo de nuevo.'); return false; }
    let bytes;
    try{ bytes = window.RecklyReporte.construir(datosReporte(p)); }
    catch(e){ showError((e && e.message) || 'Error desconocido', 'No se pudo generar el reporte'); return false; }
    const nombre = `Reckly-reporte-${p.desde}_a_${p.hasta}.pdf`;
    const tipo = 'application/pdf';
    // En el iPhone (sobre todo con Reckly en la pantalla de inicio) una descarga directa no
    // siempre se guarda: se usa el menú Compartir del sistema (Guardar en Archivos, etc.).
    const esIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if(esIOS && navigator.canShare){
      const archivo = new File([bytes], nombre, { type: tipo });
      if(navigator.canShare({ files: [archivo] })){
        try{ await navigator.share({ files: [archivo], title: 'Reporte Reckly' }); return true; }
        catch(e){ if(e && e.name === 'AbortError') return false; }
      }
    }
    const url = URL.createObjectURL(new Blob([bytes], { type: tipo }));
    const a = document.createElement('a');
    a.href = url; a.download = nombre; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(()=>URL.revokeObjectURL(url), 4000);
    return true;
  }
  async function descargarYMarcar(p){
    const ok = await descargarReporte(p);
    if(!ok) return;
    if(settings.reportePendiente === periodoClave(p)){ settings.reportePendiente = ''; saveSettingsLS(); }
    renderReporteAjustes();
    showToast('Reporte descargado');
  }

  function renderReporteAjustes(){
    const dia = settings.reporteDia;
    const pill = document.getElementById('reporteSettingsEstado');
    const quin = frecReporte() === 'quincenal';
    const dq = diasDeCorte(dia, 'quincenal');
    pill.textContent = settings.reportePendiente ? 'Pendiente' : (!dia ? 'Desactivado' : (quin ? 'Días ' + dq[0] + ' y ' + dq[1] : 'Día ' + dia));
    document.querySelectorAll('#reporteFrecSeg button').forEach(b=>b.classList.toggle('sel', b.dataset.frec === frecReporte()));
    document.getElementById('lblReporteDia').textContent = quin ? 'Día del primer reporte de cada quincena' : 'Día del mes del reporte';
    pill.classList.toggle('pendiente', !!settings.reportePendiente);
    const sel = document.getElementById('selReporteDia');
    if(!sel.options.length){
      sel.innerHTML = '<option value="0">Desactivado</option>' + Array.from({ length: 31 }, (_, i)=>{
        const d = i + 1;
        return `<option value="${d}">Día ${d}${d >= 29 ? ' (o el último del mes)' : ''}</option>`;
      }).join('');
    }
    sel.value = String(dia);
    const estado = document.getElementById('reporteEstado');
    const pend = periodoDeClave(settings.reportePendiente);
    const ultimo = periodoDeClave(settings.reporteUltimo);
    if(dia){
      const sig = corteSiguiente(dia);
      // El reporte solo se puede descargar desde el día de corte: así cubre siempre el
      // periodo completo y cerrado, no "hasta el día en que se descargue".
      const cada = quin ? `Cada quincena: los días ${dq[0]} y ${dq[1]} de cada mes. ` : '';
      estado.textContent = `${cada}Próximo reporte: ${fechaReporte(sig)} · cubrirá del ${periodoTexto(periodoDeCorte(sig, dia)).replace(' – ', ' al ')}. Podrás descargarlo desde ese día.`;
      estado.classList.add('on');
    } else {
      estado.textContent = 'El reporte está desactivado. Elige un día para recibirlo.';
      estado.classList.remove('on');
    }
    document.getElementById('reportePendienteBox').style.display = pend ? 'block' : 'none';
    if(pend) document.getElementById('reportePendienteTxt').textContent = 'Periodo: ' + periodoTexto(pend);
    // "Descargar de nuevo": solo el último periodo ya cerrado, y solo si no hay uno pendiente.
    const btnU = document.getElementById('btnReporteUltimo');
    btnU.style.display = (!pend && ultimo) ? 'flex' : 'none';
    if(!pend && ultimo) btnU.innerHTML = '⬇️ Descargar de nuevo el último reporte (' + escapeHtml(periodoTexto(ultimo)) + ') <span>›</span>';
  }
  // Al abrir la app (ya desbloqueada): si se cumplió un nuevo día de reporte, se avisa una vez.
  function revisarReporte(intento){
    intento = intento || 0;
    const dia = settings.reporteDia;
    if(!dia) return;
    const corte = corteReciente(dia);
    if(!DIA_RE.test(settings.reporteVisto || '')){ settings.reporteVisto = corte; saveSettingsLS(); renderReporteAjustes(); return; }
    if(corte <= settings.reporteVisto) return;
    // No se interrumpe otra ventana abierta (formulario, configuración inicial…).
    if(document.querySelector('.sheet-overlay.show')){ if(intento < 40) setTimeout(()=>revisarReporte(intento + 1), 3000); return; }
    const p = periodoDeCorte(corte, dia);
    settings.reporteVisto = corte;
    settings.reportePendiente = periodoClave(p);
    settings.reporteUltimo = periodoClave(p);
    saveSettingsLS();
    renderReporteAjustes();
    document.getElementById('reporteListoPeriodo').textContent = periodoTexto(p);
    document.getElementById('reporteListoTitulo').textContent = frecReporte() === 'quincenal' ? 'Tu reporte quincenal está listo' : 'Tu reporte mensual está listo';
    toggleOverlay('overlayReporteListo', true);
  }
  document.getElementById('openReporte').onclick = ()=>{ renderReporteAjustes(); toggleOverlay('overlayReporte', true); };
  document.getElementById('cerrarReporte').onclick = ()=>toggleOverlay('overlayReporte', false);
  document.getElementById('selReporteDia').onchange = (e)=>{
    const v = Number(e.target.value);
    settings.reporteDia = Number.isInteger(v) && v >= 0 && v <= 31 ? v : 1;
    // El nuevo día empieza a contar desde el próximo corte: no dispara un aviso inmediato.
    settings.reporteVisto = settings.reporteDia ? corteReciente(settings.reporteDia) : '';
    saveSettingsLS();
    renderReporteAjustes();
    programarAvisos();
  };
  // ---------- Tema: claro, oscuro o automático (sigue al celular) ----------
  function renderTemaAjustes(){
    const pref = (settings.tema === 'claro' || settings.tema === 'oscuro') ? settings.tema : 'sistema';
    document.querySelectorAll('#temaSeg button').forEach(b=>{
      const on = b.dataset.tema === pref;
      b.classList.toggle('sel', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    // Solo en Samsung Internet, con tema claro y el teléfono en oscuro.
    const ayudaSam = document.getElementById('temaSamsung');
    if(ayudaSam) ayudaSam.hidden = !(document.documentElement.classList.contains('samsung')
      && document.documentElement.getAttribute('data-tema') === 'claro' && (pref === 'claro' || !matchMedia('(prefers-color-scheme: dark)').matches));
    const nota = document.getElementById('temaNota');
    if(nota){
      const actual = document.documentElement.getAttribute('data-tema') === 'oscuro' ? 'oscuro' : 'claro';
      nota.textContent = pref === 'sistema'
        ? `Sigue el tema de tu celular (ahora: ${actual}).`
        : `Siempre ${pref}, aunque tu celular use otro tema.`;
    }
  }
  document.querySelectorAll('#temaSeg button').forEach(b=>{
    b.onclick = ()=>{
      const v = b.dataset.tema;
      settings.tema = (v === 'claro' || v === 'oscuro') ? v : 'sistema';
      saveSettingsLS();
      try { localStorage.setItem('reckly-tema', settings.tema); } catch(e){}
      if(window.RecklyTema) window.RecklyTema.aplicar(settings.tema);
      renderTemaAjustes();
    };
  });
  // Al cambiar el tema (a mano o porque el celular cambió), se redibujan las gráficas con los colores nuevos.
  window.addEventListener('reckly-tema', ()=>{
    renderTemaAjustes();
    try { if(typeof renderGraficas === 'function') renderGraficas(); } catch(e){}
    try { if(typeof renderGraficasTC === 'function') renderGraficasTC(); } catch(e){}
  });
  renderTemaAjustes();

  document.querySelectorAll('#reporteFrecSeg button').forEach(b=>{
    b.onclick = ()=>{
      settings.reporteFrec = b.dataset.frec === 'quincenal' ? 'quincenal' : 'mensual';
      // Igual que al cambiar el día: empieza a contar desde el próximo corte.
      settings.reporteVisto = settings.reporteDia ? corteReciente(settings.reporteDia) : '';
      saveSettingsLS();
      renderReporteAjustes();
      programarAvisos();
    };
  });
  document.getElementById('btnReportePendiente').onclick = ()=>{
    const p = periodoDeClave(settings.reportePendiente);
    if(p) descargarYMarcar(p);
  };
  document.getElementById('btnReporteUltimo').onclick = ()=>{
    const p = periodoDeClave(settings.reporteUltimo);
    if(p) descargarYMarcar(p);
  };
  document.getElementById('reporteAhora').onclick = ()=>{
    toggleOverlay('overlayReporteListo', false);
    const p = periodoDeClave(settings.reportePendiente);
    if(p) descargarYMarcar(p);
  };
  document.getElementById('reporteLuego').onclick = ()=>{
    toggleOverlay('overlayReporteListo', false);
    showToast('Lo tienes pendiente en Ajustes › Reporte');
  };
  document.addEventListener('visibilitychange', ()=>{
    if(document.visibilityState === 'visible') cuandoDesbloqueada('reporte', ()=>revisarReporte());
  });
  // ---------- Notificaciones ----------
  // Un recordatorio cada noche, el día del reporte y la fecha límite de pago de las tarjetas.
  // Los envía la bandeja del usuario (avisos.js explica cómo). La configuración es de este
  // teléfono: va en su propia clave y no se incluye en las copias de seguridad.
  const AVISOS_KEY = 'reckly-avisos';
  const AVISOS_BANDEJA = 12; // versión de la bandeja que sabe enviarlas
  const AVISOS_PERMISO = 14; // … y que comprueba que Google le dio el permiso para hacerlo
  let avisosInfo = null;     // último envío según la bandeja: {c: respuesta, f: fecha, x: error}
  let avisosEnCurso = null, avisosTimer = null;
  function leerAvisos(){
    let a = null;
    try{ a = readJson(localStorage.getItem(AVISOS_KEY)); }catch(e){}
    if(!a || typeof a !== 'object') a = {};
    const bien = (v, re) => typeof v === 'string' && re.test(v) ? v : '';
    return { on: a.on === true, id: bien(a.id, /^[a-f0-9]{32}$/), d: bien(a.d, /^[A-Za-z0-9_-]{43}$/), k: bien(a.k, /^[A-Za-z0-9_-]{87}$/),
      pendiente: a.pendiente === true, diario: a.diario !== false, reporte: a.reporte !== false, pagos: a.pagos !== false,
      hash: bien(a.hash, /^[a-z0-9]{1,16}$/) };
  }
  function guardarAvisos(a){ try{ localStorage.setItem(AVISOS_KEY, JSON.stringify(a)); }catch(e){} }
  function avisosSoportados(){
    return !!(window.RecklyAvisos && window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && crypto.subtle);
  }
  function estadoAvisos(){
    if(!avisosSoportados()) return 'nosoporta';
    if(Notification.permission === 'denied') return 'bloqueado';
    // Primero el permiso: iPhone no muestra a Reckly en sus Ajustes hasta que la app lo pide.
    if(Notification.permission !== 'granted') return 'permiso';
    if(!atajoConfigurado()) return 'bandeja';
    if(settings.bandejaPorAutorizar || (permisoBandeja && permisoBandeja.avisos)) return 'autorizar';
    // Las bandejas anteriores a la 14 pueden estar sin el permiso y no saben decirlo.
    if(bandejaVersionVista && bandejaVersionVista < AVISOS_PERMISO) return 'actualizar';
    return leerAvisos().on ? 'activo' : 'apagado';
  }
  // Tarjetas con fecha límite, agrupadas por día (una sola notificación por día).
  function pagosPorDia(){
    if(!settings.tcActivado) return [];
    const dias = new Map();
    data.tarjetas.forEach(t=>{ if(t.pagoDia){ if(!dias.has(t.pagoDia)) dias.set(t.pagoDia, []); dias.get(t.pagoDia).push(t.nombre); } });
    return [...dias].sort((x, y)=>x[0] - y[0]).slice(0, 15).map(([d, nombres])=>({ d, nombres }));
  }
  const textoDiaMes = d => d === 31 ? 'último día del mes' : 'día ' + d;
  function planAvisos(a){
    return { tz: zonaHoraria(), h: a.diario ? 20 : 0,
      r: a.reporte && settings.reporteDia ? { d: settings.reporteDia, q: frecReporte() === 'quincenal' ? 1 : 0 } : null,
      t: a.pagos ? pagosPorDia() : [] };
  }
  // El navegador entrega a cada teléfono una dirección y unas llaves para cifrarle los avisos.
  async function registroAvisos(){
    const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    if(reg.active) return reg;
    return Promise.race([navigator.serviceWorker.ready, espera(15000).then(()=>{ throw new Error('El navegador no terminó de preparar las notificaciones'); })]);
  }
  async function asegurarLlaveAvisos(){
    const a = leerAvisos();
    if(!a.id) a.id = Array.from(aleatorio(16), b=>b.toString(16).padStart(2, '0')).join('');
    if(!a.d || !a.k) Object.assign(a, await window.RecklyAvisos.crearLlave());
    guardarAvisos(a);
    return a;
  }
  async function suscripcionAvisos(renovar){
    const a = await asegurarLlaveAvisos();
    const reg = await registroAvisos();
    let sub = await reg.pushManager.getSubscription();
    const llave = sub && sub.options && sub.options.applicationServerKey;
    if(sub && (renovar || (llave && window.RecklyAvisos.aB64(llave) !== a.k))){ await sub.unsubscribe(); sub = null; }
    if(!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: window.RecklyAvisos.deB64(a.k) });
    const j = sub.toJSON();
    if(!j.endpoint || !j.keys || !j.keys.p256dh || !j.keys.auth) throw new Error('El navegador no entregó una suscripción válida');
    return { e: j.endpoint, p: j.keys.p256dh, s: j.keys.auth };
  }
  // Envía a la bandeja los horarios y los textos ya cifrados. Solo si algo cambió.
  function sincronizarAvisos(forzar, enBandeja){
    if(avisosEnCurso) return avisosEnCurso.then(()=>sincronizarAvisos(forzar, enBandeja), ()=>sincronizarAvisos(forzar, enBandeja));
    avisosEnCurso = enviarAvisosBandeja(forzar, enBandeja).finally(()=>{ avisosEnCurso = null; });
    return avisosEnCurso;
  }
  async function enviarAvisosBandeja(forzar, enBandeja){
    const a = leerAvisos();
    if(!a.on || !avisosSoportados() || Notification.permission !== 'granted' || !atajoConfigurado() || bandejaVersionVista < AVISOS_BANDEJA) return false;
    let renovar = false;
    if(Array.isArray(enBandeja)){
      const yo = enBandeja.find(x=>x && x.id === a.id);
      avisosInfo = yo ? { c: Number(yo.c) || 0, f: String(yo.f || ''), x: cleanText(String(yo.x || ''), 160) } : null;
      // Ya estaba guardado y la bandeja lo quitó: la suscripción venció. Se pide una nueva.
      if(!yo && a.hash){ renovar = true; forzar = true; }
    }
    const sub = await suscripcionAvisos(renovar);
    const plan = planAvisos(a);
    const h = hashTexto(JSON.stringify([plan, sub.e, a.k, bandejaVersionVista]));
    if(!forzar && h === a.hash) return true;
    const cifrar = o => window.RecklyAvisos.cifrar(o, sub.p, sub.s);
    const cuerpo = { accion: 'guardarAviso', id: a.id, e: sub.e, d: a.d, k: a.k, tz: plan.tz, h: plan.h,
      n: await cifrar({ k: 'diario', t: '¿Qué gastaste hoy?', c: 'Tómate un momento para registrar tus movimientos del día.' }),
      z: await cifrar({ k: 'prueba', t: 'Así se verán tus avisos', c: 'Las notificaciones de Reckly están listas en este teléfono.' }), r: null, t: [] };
    if(plan.r) cuerpo.r = { d: plan.r.d, q: plan.r.q, b: await cifrar({ k: 'reporte', t: 'Tu reporte está listo', c: 'Abre Reckly y descarga tu reporte ' + (plan.r.q ? 'quincenal' : 'mensual') + ' en PDF.' }) };
    for(const x of plan.t) cuerpo.t.push({ d: x.d, b: await cifrar({ k: 'pago', t: x.nombres.length > 1 ? 'Paga hoy tus tarjetas' : 'Paga hoy tu tarjeta', c: 'Hoy es la fecha límite de pago de ' + cleanText(x.nombres.join(', '), 160) + '. Si ya pagaste, ignora este aviso.' }) });
    await llamarBandeja(cuerpo);
    const b = leerAvisos(); b.hash = h; guardarAvisos(b);
    return true;
  }
  // Tras cambiar una tarjeta, el reporte o las opciones: se actualiza la bandeja sin molestar.
  function programarAvisos(){
    clearTimeout(avisosTimer);
    if(!leerAvisos().on) return;
    avisosTimer = setTimeout(()=>sincronizarAvisos(false).catch(falloAvisos), 1200);
  }
  const ERROR_PERMISO_RE = /external_request|UrlFetchApp/i;
  function falloAvisos(e){
    logSecurityEvent('avisos_error', errorTexto(e));
    if(e && (e.name === 'NotAllowedError' || e.name === 'InvalidStateError')){
      // iPhone puede exigir un toque para volver a suscribirse.
      const a = leerAvisos(); a.on = false; a.hash = ''; guardarAvisos(a);
      showToast('🔔 Las notificaciones se apagaron. Actívalas otra vez en Ajustes');
    }
    if(document.getElementById('overlayAvisos').classList.contains('show')) renderAvisos();
  }
  const ultimoAvisoFallo = ()=> !!(avisosInfo && avisosInfo.f && !(avisosInfo.c >= 200 && avisosInfo.c < 300));
  function textoUltimoAviso(){
    if(!avisosInfo || !avisosInfo.f) return '';
    const f = new Date(avisosInfo.f);
    if(Number.isNaN(f.getTime())) return '';
    const cuando = f.toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
    return avisosInfo.c >= 200 && avisosInfo.c < 300 ? 'Último envío: ' + cuando.replace(/\.$/, '') + '.'
      : '⚠️ El último envío (' + cuando + ') falló' + (avisosInfo.x ? ': ' + (ERROR_PERMISO_RE.test(avisosInfo.x) ? 'faltaba el permiso de Google' : avisosInfo.x.replace(/[.\s]+$/, '')) : (avisosInfo.c ? ' con el código ' + avisosInfo.c : '')) + '.';
  }
  function renderAvisos(){
    const est = estadoAvisos(), a = leerAvisos(), ios = plataformaDetectada() === 'ios';
    const caja = document.getElementById('avisosEstado'), btn = document.getElementById('btnAvisosAccion');
    const textos = {
      nosoporta: ios ? 'En iPhone, las notificaciones solo funcionan si abres Reckly desde su ícono en la pantalla de inicio (iOS 16.4 o posterior). En Safari: Compartir › Agregar a inicio.'
        : 'Este navegador no admite notificaciones. Abre Reckly con Chrome o con la app de Reckly para Android.',
      bloqueado: ios ? 'Las notificaciones de Reckly están apagadas en tu iPhone. Para encenderlas:\n1. Abre Ajustes del iPhone › Notificaciones.\n2. Busca Reckly en la lista de apps y tócala.\n3. Enciende «Permitir notificaciones».\n4. Cierra Reckly y vuelve a abrirla.'
        : puedeAbrirAjustes() ? 'Las notificaciones de Reckly están apagadas en tu teléfono. Toca el botón y enciéndelas. Después cierra Reckly por completo y vuelve a abrirla.'
        : enAppAndroid() ? 'Las notificaciones de Reckly están apagadas. Para encenderlas:\n1. Sal al inicio y mantén presionado el ícono de Reckly.\n2. Toca «Site Settings» (ajustes del sitio).\n3. Entra a Notificaciones y permítelas.\n4. Vuelve a abrir Reckly.'
        : 'Las notificaciones de Reckly están apagadas. Toca el ícono a la izquierda de la dirección (arriba) › Permisos › Notificaciones, permítelas y recarga.',
      permiso: 'Reckly te avisará aunque esté cerrada. Toca el botón y elige «Permitir».',
      bandeja: 'Tu bandeja de Google es la que envía los avisos, aunque Reckly esté cerrada. Actívala primero.',
      autorizar: '⚠️ Falta un permiso de Google: sin él, tu bandeja no puede enviarte los avisos.\n1. Toca el botón y elige la misma cuenta que usas en Reckly.\n2. Marca todas las casillas y toca «Continuar».\n3. Vuelve aquí: te llega un aviso de prueba.',
      actualizar: '⚠️ Actualiza tu bandeja para que te lleguen los avisos. Al terminar, Google te pide aprobar el permiso para enviarlos.',
      apagado: 'Reckly te avisará aunque esté cerrada. Tú eliges cuáles avisos recibes.',
      activo: ['✅ Activas en este teléfono.', bandejaVersionVista > 0 && bandejaVersionVista < BANDEJA_VERSION ? 'Hay una versión nueva de tu bandeja.' : '', textoUltimoAviso()].filter(Boolean).join('\n')
    };
    caja.textContent = textos[est];
    caja.style.whiteSpace = 'pre-line';
    caja.className = 'atajo-estado' + (est === 'autorizar' || est === 'actualizar' || (est === 'activo' && ultimoAvisoFallo()) ? ' mal' : est === 'activo' ? ' on' : '');
    const viejaBandeja = bandejaVersionVista > 0 && bandejaVersionVista < BANDEJA_VERSION;
    const accion = { permiso: '🔔 Activar notificaciones', bloqueado: puedeAbrirAjustes() ? '⚙️ Abrir los ajustes de Reckly' : '', activo: viejaBandeja ? '🔄 Actualizar mi bandeja' : '', bandeja: '⚡ Activar mi bandeja', autorizar: '🔑 Autorizar en Google', actualizar: '🔄 Actualizar mi bandeja', apagado: '🔔 Activar notificaciones' }[est];
    btn.style.display = accion ? 'flex' : 'none';
    btn.textContent = accion || '';
    btn.disabled = false;
    document.getElementById('avisosOpciones').style.display = est === 'activo' ? 'block' : 'none';
    setSwitch('swAvisoDiario', a.diario); setSwitch('swAvisoReporte', a.reporte); setSwitch('swAvisoPagos', a.pagos);
    const dq = diasDeCorte(settings.reporteDia);
    document.getElementById('avisoReporteTxt').textContent = !settings.reporteDia ? 'Elige primero el día en Ajustes › Reporte'
      : (dq.length > 1 ? 'Los días ' + dq.join(' y ') : 'El ' + textoDiaMes(dq[0])) + ', en la mañana';
    const pagos = pagosPorDia();
    document.getElementById('avisoPagosTxt').textContent = pagos.length ? 'Hacia las 5 p. m. · ' + pagos.map(x=>x.nombres.join(', ') + ': ' + textoDiaMes(x.d)).join(' · ')
      : 'Pon la fecha límite al editar cada tarjeta';
    pintarPillAvisos(est);
    actualizarNotaPago();
  }
  // Android: la app de Reckly abre su pantalla de notificaciones. iPhone no permite que una app web
  // abra los Ajustes, así que allí se muestran los pasos.
  function puedeAbrirAjustes(){ return plataformaDetectada() === 'android' && versionAppAndroid() >= APK_AJUSTES; }
  let fueAAjustes = false;
  function abrirAjustesTelefono(){
    const a = leerAvisos(); a.pendiente = true; guardarAvisos(a);
    fueAAjustes = true;
    location.href = enlaceAgregar('avisos');
  }
  function pintarPillAvisos(est){
    est = est || estadoAvisos();
    const pill = document.getElementById('avisosSettingsEstado'), on = leerAvisos().on;
    pill.textContent = est === 'activo' ? 'Activas' : est === 'bloqueado' ? 'Bloqueadas' : est === 'nosoporta' ? 'No disponible'
      : on && est === 'autorizar' ? 'Falta un permiso' : on && est === 'actualizar' ? 'Actualizar' : 'Activar';
    pill.classList.toggle('urgente', on && (est === 'autorizar' || est === 'actualizar'));
  }
  function abrirAvisos(){
    renderAvisos();
    toggleOverlay('overlayAvisos', true);
    // Se prepara todo antes del toque: iPhone exige que el permiso se pida dentro de él.
    if(avisosSoportados() && Notification.permission !== 'denied') Promise.all([asegurarLlaveAvisos(), registroAvisos()]).catch(e=>logSecurityEvent('avisos_error', errorTexto(e)));
    if(atajoConfigurado() && !bandejaVersionVista) importarBandeja({ forzar: true, silencioso: true }).then(()=>renderAvisos());
  }
  // Se llama siempre dentro de un toque (iPhone lo exige). Devuelve true si quedó el permiso.
  // La bandeja puede activarse después: los avisos se le envían solos en cuanto responda.
  async function activarAvisos(alResponder){
    const btn = document.getElementById('btnAvisosAccion'), caja = document.getElementById('avisosEstado');
    btn.disabled = true;
    try{
      const permiso = await Notification.requestPermission();
      if(alResponder) alResponder();
      if(permiso !== 'granted'){ renderAvisos(); if(permiso === 'default') showToast('Para avisarte, Reckly necesita que toques "Permitir"'); return false; }
      caja.textContent = 'Activando… puede tardar unos segundos.';
      const a = await asegurarLlaveAvisos();
      a.on = true; a.hash = ''; a.pendiente = false; guardarAvisos(a);
      await suscripcionAvisos();
    }catch(e){
      const a = leerAvisos(); a.on = false; guardarAvisos(a);
      logSecurityEvent('avisos_error', errorTexto(e));
      renderAvisos();
      caja.textContent = '⚠️ No se pudieron activar: ' + cleanText(errorTexto(e), 200);
      return false;
    }
    try{
      if(atajoConfigurado() && !settings.bandejaPorAutorizar){
        if(!bandejaVersionVista){ const j = await llamarBandeja({ accion: 'leer' }); bandejaVersionVista = Number(j.version) || 1; leerPermisoBandeja(j); pintarPillAtajo(); }
        if(bandejaVersionVista >= AVISOS_BANDEJA){ await sincronizarAvisos(true); if(estadoAvisos() === 'activo') showToast('🔔 Notificaciones activas'); }
      }
      renderAvisos();
    }catch(e){ // el permiso quedó: Reckly lo intenta otra vez la próxima vez que se abra
      logSecurityEvent('avisos_error', errorTexto(e));
      renderAvisos();
      caja.textContent = '⚠️ Tu bandeja no respondió: ' + cleanText(errorTexto(e), 200) + '\nReckly lo intentará de nuevo al abrirse.';
    }
    return true;
  }
  // ---------- El permiso, la primera vez que se abre la app instalada ----------
  const PERMISO_KEY = 'reckly-avisos-pedido';
  function appInstalada(){
    try{ return navigator.standalone === true || enAppAndroid() || matchMedia('(display-mode: standalone)').matches; }catch(e){ return false; }
  }
  function pedirPermisoInicial(intento){
    intento = intento || 0;
    let visto = true;
    try{ visto = localStorage.getItem(PERMISO_KEY) === String(versionAppAndroid() || 1); }catch(e){}
    if(visto || !appInstalada() || !avisosSoportados() || Notification.permission !== 'default') return;
    if(document.querySelector('.sheet-overlay.show')){ if(intento < 40) setTimeout(()=>cuandoDesbloqueada('permiso', ()=>pedirPermisoInicial(intento + 1)), 3000); return; }
    // Se prepara antes del toque, para que iPhone acepte la petición dentro de él.
    Promise.all([asegurarLlaveAvisos(), registroAvisos()]).catch(e=>logSecurityEvent('avisos_error', errorTexto(e)));
    toggleOverlay('overlayPermiso', true);
  }
  function permisoVisto(){ try{ localStorage.setItem(PERMISO_KEY, String(versionAppAndroid() || 1)); }catch(e){} toggleOverlay('overlayPermiso', false); }
  document.getElementById('btnPermisoSi').onclick = async e=>{
    const btn = e.currentTarget;
    btn.disabled = true;
    // La pantalla se cierra apenas responde; la conexión con el servicio de avisos sigue detrás.
    const bien = await activarAvisos(()=>{ btn.disabled = false; permisoVisto(); });
    if(!bien) return;
    const est = estadoAvisos();
    if(est === 'autorizar' || est === 'actualizar') abrirAvisos(); // falta un toque en la bandeja
    else if(est === 'bandeja') showToast('🔔 Listo. Los avisos empiezan cuando conectes Google y actives tu bandeja');
  };
  document.getElementById('btnPermisoNo').onclick = ()=>{ permisoVisto(); showToast('Puedes activarlas cuando quieras en Ajustes › Notificaciones'); };
  // Al volver de los ajustes del teléfono: si ya están permitidas, se terminan de activar solas.
  // Android le informa el cambio a Reckly al abrirla de nuevo, así que también se revisa al arrancar.
  function retomarAvisos(){ if(avisosSoportados() && leerAvisos().pendiente && Notification.permission === 'granted') activarAvisos(); }
  document.addEventListener('visibilitychange', ()=>{
    if(document.visibilityState !== 'visible' || !avisosSoportados()) return;
    setTimeout(()=>{
      const volvio = fueAAjustes;
      fueAAjustes = false;
      if(volvio && Notification.permission === 'denied') showToast('Si ya las encendiste, cierra Reckly por completo y vuelve a abrirla para terminar');
      if(leerAvisos().pendiente && Notification.permission === 'granted') retomarAvisos();
      else { pintarPillAvisos(); if(document.getElementById('overlayAvisos').classList.contains('show')) renderAvisos(); else actualizarNotaPago(); }
    }, 300);
  });
  async function desuscribirAvisos(){
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
    const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
    if(sub) await sub.unsubscribe();
  }
  async function desactivarAvisos(){
    const a = leerAvisos();
    a.on = false; a.hash = ''; guardarAvisos(a);
    avisosInfo = null;
    try{ if(atajoConfigurado() && a.id && bandejaVersionVista >= AVISOS_BANDEJA) await llamarBandeja({ accion: 'quitarAviso', id: a.id }); }catch(e){ logSecurityEvent('avisos_error', errorTexto(e)); }
    try{ await desuscribirAvisos(); }catch(e){} // aunque la bandeja no responda, ya no puede llegar ninguno
  }
  document.getElementById('openAvisos').onclick = abrirAvisos;
  document.getElementById('cerrarAvisos').onclick = ()=>toggleOverlay('overlayAvisos', false);
  document.getElementById('btnAvisosAccion').onclick = ()=>{
    const est = estadoAvisos();
    if(est === 'apagado' || est === 'permiso'){ activarAvisos(); return; }
    if(est === 'bloqueado'){ abrirAjustesTelefono(); return; }
    if(est === 'autorizar'){ abrirAutorizacionBandeja('avisosEstado'); return; }
    toggleOverlay('overlayAvisos', false);
    abrirAtajo();
    // Actualizar o activar empieza en este mismo toque (Google exige abrir su ventana dentro de él).
    if(est === 'actualizar' || est === 'activo') document.getElementById(plataformaDetectada() === 'android' ? 'btnAndBandeja' : 'btnAtajoAuto').click();
  };
  [['swAvisoDiario', 'diario'], ['swAvisoReporte', 'reporte'], ['swAvisoPagos', 'pagos']].forEach(([id, clave])=>{
    document.getElementById(id).onclick = ()=>{ const a = leerAvisos(); a[clave] = !a[clave]; guardarAvisos(a); renderAvisos(); programarAvisos(); };
  });
  // Aviso de prueba: recorre todo el camino (bandeja → servicio de avisos → este teléfono).
  async function enviarPrueba(){
    const mostrar = ()=>{ if(document.getElementById('overlayAvisos').classList.contains('show')) renderAvisos(); else pintarPillAvisos(); };
    try{
      if(!bandejaVersionVista) await importarBandeja({ forzar: true, silencioso: true });
      await sincronizarAvisos(false);
      try{ await llamarBandeja({ accion: 'probarAviso', id: leerAvisos().id }); }
      catch(err){
        // La bandeja no conoce este teléfono o su suscripción venció: se registra de nuevo y se reintenta.
        if(!/no tiene notificaciones|venció/.test(errorTexto(err))) throw err;
        await suscripcionAvisos(true);
        await sincronizarAvisos(true);
        await llamarBandeja({ accion: 'probarAviso', id: leerAvisos().id });
      }
      avisosInfo = { c: 201, f: new Date().toISOString(), x: '' };
      mostrar();
      showToast('🔔 Enviada: debe llegarte en unos segundos');
      return true;
    }catch(err){
      const m = errorTexto(err);
      logSecurityEvent('avisos_error', m);
      // Si el motivo es el permiso, se pregunta a la bandeja y queda el botón para aprobarlo.
      if(ERROR_PERMISO_RE.test(m) || /permiso de Google/.test(m)) try{ leerPermisoBandeja(await llamarBandeja({ accion: 'leer' })); }catch(e){}
      mostrar();
      if(estadoAvisos() === 'activo'){
        const caja = document.getElementById('avisosEstado');
        caja.className = 'atajo-estado mal';
        caja.textContent = '⚠️ No se pudo enviar la prueba: ' + cleanText(m, 200);
      }
      return false;
    }
  }
  document.getElementById('btnAvisoPrueba').onclick = async e=>{
    const btn = e.currentTarget;
    btn.disabled = true;
    await enviarPrueba();
    btn.disabled = false;
  };
  document.getElementById('btnAvisosDesactivar').onclick = async ()=>{
    if(!confirm('¿Desactivar las notificaciones en este teléfono?')) return;
    await desactivarAvisos();
    renderAvisos();
    showToast('Notificaciones desactivadas');
  };
  // Al tocar una notificación: abre lo que corresponde (con Reckly ya desbloqueada).
  function abrirDesdeAviso(tipo){
    if(!['diario', 'reporte', 'pago', 'prueba'].includes(tipo)) return;
    cuandoDesbloqueada('aviso', ()=>{
      // Las pantallas de Ajustes se cierran; un formulario a medio llenar no se interrumpe.
      ['overlaySettings', 'overlayAvisos', 'overlayReporte', 'overlayAtajo'].forEach(id=>{ if(document.getElementById(id)) toggleOverlay(id, false); });
      if(document.querySelector('.sheet-overlay.show')) return;
      if(tipo === 'diario' && data.cuentas.length) document.getElementById('btnAddMov').click();
      else if(tipo === 'pago' && settings.tcActivado && data.tarjetas.length){
        document.getElementById('btnAddMovTC').click();
        document.getElementById('tcTipoPago').click();
      }
      else if(tipo === 'reporte'){
        revisarReporte();
        if(!document.querySelector('.sheet-overlay.show')){ renderReporteAjustes(); toggleOverlay('overlayReporte', true); }
      }
    });
  }
  function processAviso(){
    const v = new URLSearchParams(window.location.search).get('aviso');
    if(v === null) return;
    history.replaceState({}, '', window.location.pathname);
    abrirDesdeAviso(v);
  }
  if('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e=>{
    if(e.data && e.data.reckly === 'aviso') abrirDesdeAviso(String(e.data.tipo || ''));
  });

  // ---------- Copia de seguridad local (exportar / restaurar) ----------
  // Los datos de la app viven solo en localStorage de este dispositivo. La hoja de
  // Google guarda los movimientos, pero NO las cuentas, tarjetas, saldos iniciales
  // ni programaciones — por eso esta copia es la única vía real de recuperación
  // ante pérdida del teléfono o borrado del almacenamiento del navegador.
  document.getElementById('btnExportBackup').onclick = async ()=>{
    try{
      // Por defecto la copia se cifra (AES-256-GCM con clave derivada de una contraseña).
      // Una copia en texto plano expone todo el detalle financiero si el archivo se filtra.
      const cifrar = confirm('¿Proteger la copia con una contraseña? (Recomendado)\n\nAceptar: copia cifrada (AES-256). Necesitarás la contraseña para restaurarla; si la olvidas, la copia no se puede abrir.\nCancelar: copia sin cifrar (cualquiera que tenga el archivo puede leerla).');
      let password = null;
      if(cifrar){
        password = await pedirSecreto({
          titulo:'Contraseña de la copia', texto:'Mínimo 10 caracteres. Guárdala en un lugar seguro: sin ella la copia no se puede restaurar.',
          confirmar:true, minimo:10, maximo:200, nuevo:true
        });
        if(password === null) return;
      }
      const backup = {
        formato: 'reckly-backup',
        version: 1,
        exportado: new Date().toISOString(),
        data: data,
        preferencias: {
          ocultar: !!settings.ocultar,
          ocultarTC: !!settings.ocultarTC,
          ocultarGraficas: !!settings.ocultarGraficas,
          ocultarGraficasTC: !!settings.ocultarGraficasTC,
          tcActivado: !!settings.tcActivado,
          sheetId: settings.sheetId || null,
          columnMap: settings.columnMap || {}
        }
      };
      // Nunca se incluyen el token de Google, la clave del Atajo ni el PIN en la copia.
      showToast(password ? 'Cifrando la copia…' : 'Generando la copia…');
      const contenido = password ? await cifrarCopia(backup, password) : backup;
      password = null;
      const blob = new Blob([JSON.stringify(contenido, null, 2)], {type:'application/json'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const hoy = dayKey(new Date());
      a.href = url;
      a.download = cifrar ? `reckly-backup-cifrado-${hoy}.json` : `reckly-backup-${hoy}.json`;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(()=>URL.revokeObjectURL(url), 1000);
      logSecurityEvent('backup_exported', cifrar ? 'Copia cifrada generada' : 'Copia SIN cifrar generada');
      showToast(cifrar ? 'Copia cifrada descargada. Guarda la contraseña aparte.' : 'Copia descargada SIN cifrar. Guárdala en un lugar seguro.');
    }catch(e){
      showError((e && e.message) ? e.message : 'Error desconocido', 'No se pudo generar la copia');
    }
  };

  document.getElementById('btnImportBackup').onclick = ()=>{
    document.getElementById('fileImportBackup').click();
  };

  document.getElementById('fileImportBackup').addEventListener('change', (ev)=>{
    const file = ev.target.files && ev.target.files[0];
    ev.target.value = ''; // permite volver a elegir el mismo archivo después
    if(!file) return;
    // Validación de tipo y tamaño antes de leer nada.
    if(file.size > 5 * 1024 * 1024){
      showToast('El archivo es demasiado grande para ser una copia válida');
      return;
    }
    if(!/\.json$/i.test(file.name) && file.type !== 'application/json'){
      showToast('Selecciona un archivo .json de copia de Reckly');
      return;
    }
    const reader = new FileReader();
    reader.onerror = ()=> showToast('No se pudo leer el archivo');
    reader.onload = async ()=>{
      let parsed;
      try{ parsed = JSON.parse(reader.result); }
      catch(e){
        logSecurityEvent('backup_import_rejected', 'JSON inválido');
        showToast('El archivo no es una copia válida de Reckly');
        return;
      }
      // Copia cifrada: se pide la contraseña y se descifra. AES-GCM autentica el
      // contenido, así que una copia alterada o una contraseña incorrecta se rechazan.
      if(parsed && parsed.formato === 'reckly-backup-cifrado'){
        const password = await pedirSecreto({titulo:'Copia cifrada', texto:'Escribe la contraseña con la que protegiste esta copia.', minimo:1, maximo:200});
        if(password === null) return;
        try{
          showToast('Descifrando…');
          parsed = await descifrarCopia(parsed, password);
        }catch(e){
          logSecurityEvent('backup_import_rejected', 'No se pudo descifrar');
          showToast('Contraseña incorrecta o copia dañada');
          return;
        }
      }
      // Validación estricta del contenido: se valida la estructura real,
      // nunca se confía en el archivo solo por su nombre o extensión.
      if(!parsed || parsed.formato !== 'reckly-backup' || !parsed.data || typeof parsed.data !== 'object'){
        logSecurityEvent('backup_import_rejected', 'Estructura no reconocida');
        showToast('El archivo no es una copia válida de Reckly');
        return;
      }
      const d = parsed.data;
      if(!Array.isArray(d.cuentas) || !Array.isArray(d.movimientos)){
        logSecurityEvent('backup_import_rejected', 'Faltan colecciones obligatorias');
        showToast('La copia está incompleta o dañada');
        return;
      }
      // Validación por elemento: se usa EXACTAMENTE la misma función que valida los
      // datos guardados en el dispositivo (sanitizeData), con listas blancas de tipos,
      // emojis, colores y frecuencias, límites numéricos y longitudes máximas. Así una
      // copia manipulada no puede introducir nada que la app no aceptaría por sí misma.
      const limpio = sanitizeData(d);
      const descartados = (d.cuentas.length - limpio.cuentas.length) + (d.movimientos.length - limpio.movimientos.length);
      const resumen = `${limpio.cuentas.length} cuenta(s), ${limpio.movimientos.length} movimiento(s)`
        + (limpio.tarjetas.length ? `, ${limpio.tarjetas.length} tarjeta(s)` : '')
        + (descartados > 0 ? `\n(${descartados} registro(s) dañados se descartarán)` : '');
      if(!confirm(`Vas a restaurar: ${resumen}.\n\nEsto REEMPLAZA todos los datos actuales de este dispositivo. ¿Continuar?`)) return;

      data = limpio;
      const p = (parsed.preferencias && typeof parsed.preferencias === 'object') ? parsed.preferencias : {};
      const prefs = { ocultar: !!p.ocultar, ocultarTC: p.ocultarTC === undefined ? !!p.ocultar : !!p.ocultarTC, ocultarGraficas: p.ocultarGraficas === undefined ? !!p.ocultar : !!p.ocultarGraficas, ocultarGraficasTC: p.ocultarGraficasTC === undefined ? !!p.ocultar : !!p.ocultarGraficasTC, tcActivado: !!p.tcActivado || limpio.tarjetas.length > 0 };
      // Solo se acepta un sheetId con formato válido; si la copia no trae uno, se
      // conserva la hoja con la que este dispositivo ya estaba conectado.
      if(typeof p.sheetId === 'string' && SHEET_ID_RE.test(p.sheetId) && p.sheetId !== settings.sheetId){
        prefs.sheetId = p.sheetId;
        prefs.columnMap = (p.columnMap && typeof p.columnMap === 'object') ? p.columnMap : {};
        prefs.gridMov = undefined; prefs.gridSaldos = undefined; prefs.estiloVersion = undefined;
      } else if(p.sheetId === settings.sheetId && p.columnMap && typeof p.columnMap === 'object'){
        prefs.columnMap = p.columnMap;
      }
      settings = safeMergeSettings(settings, prefs);
      // Movimientos pendientes de subir del estado anterior ya no corresponden a estos datos.
      pendingRows = []; savePendingRows();
      save();
      saveSettingsLS();
      updatePagerVisibility();
      render();
      logSecurityEvent('backup_imported', resumen.replace(/\n/g,' '));
      showToast('Copia restaurada correctamente');
      toggleOverlay('overlaySettings', false);
    };
    reader.readAsText(file);
  });

  document.getElementById('btnDisconnectGoogle').onclick = ()=>{
    if(!localStorage.getItem(TOKEN_KEY) && !tokenMemoria && !syncHabilitado()){
      showToast('No hay ninguna sesión activa con Google en este dispositivo');
      return;
    }
    const cached = readCachedToken() || tokenMemoria;
    let hecho = false;
    const finalizar = (r)=>{
      if(hecho) return;
      hecho = true;
      localStorage.removeItem(TOKEN_KEY);
      tokenMemoria = null; tokenScript = null;
      tokenClient = null;
      // Se pausa la sincronización (si no, la siguiente operación volvería a pedir
      // iniciar sesión). Se conserva el sheetId para reutilizar la misma hoja al reconectar.
      settings.syncActivo = false;
      lastError = null;
      saveSettingsLS();
      render();
      toggleOverlay('overlaySettings', false);
      // Google solo confirma si la sesión seguía vigente (dura ~1 hora).
      const revocado = !!(r && r.successful);
      logSecurityEvent('logout', revocado ? 'Acceso a Google Drive revocado por el usuario' : 'Sesión borrada del teléfono; Google no confirmó la revocación');
      if(revocado) showToast('Acceso revocado. Tu hoja de Sheets y tus datos locales siguen intactos.');
      else showError('Google no confirmó la revocación (sesión vencida o sin internet).', 'Sesión cerrada', 'La sesión se borró de este teléfono, pero Google no confirmó que se quitara el permiso. Para quitarlo del todo entra a myaccount.google.com/permissions y elimina Reckly.');
    };
    if(cached && cached.access_token && typeof google !== 'undefined' && google.accounts && google.accounts.oauth2){
      try{
        google.accounts.oauth2.revoke(cached.access_token, finalizar);
        setTimeout(()=>finalizar(null), 5000); // por si Google nunca llama de vuelta (sin red)
      }
      catch(e){ finalizar(); }
    } else {
      finalizar();
    }
  };
  document.getElementById('btnSheetLink').onclick = ()=>{
    if(SHEET_ID_RE.test(settings.sheetId || '')) window.open('https://docs.google.com/spreadsheets/d/'+encodeURIComponent(settings.sheetId)+'/edit', '_blank', 'noopener');
  };

  // ---------- Refrescar / TC toggle en el header ----------
  // ---------- Cerrar ventanas tocando fuera ----------
  // Tocar el fondo oscuro (fuera de la ventana) cierra la ventana, como en la mayoría de
  // apps. Solo cuenta si el toque EMPIEZA y TERMINA en el fondo: así, seleccionar texto
  // dentro de la ventana y soltar fuera no la cierra por accidente.
  (function(){
    let inicioEnFondo = null;
    const cerrar = ov=>{
      if(ov.id === 'overlaySecreto'){ document.getElementById('secretoCancelar').click(); return; }
      if(ov.id === 'overlayPermiso'){ document.getElementById('btnPermisoNo').click(); return; }
      ov.classList.remove('show');
    };
    document.querySelectorAll('.sheet-overlay, .error-overlay').forEach(ov=>{
      ov.addEventListener('pointerdown', ev=>{ inicioEnFondo = ev.target === ov ? ov : null; });
      ov.addEventListener('click', ev=>{
        if(ev.target === ov && inicioEnFondo === ov) cerrar(ov);
        inicioEnFondo = null;
      });
    });
    // Tecla Escape (computador): cierra la ventana de más arriba.
    document.addEventListener('keydown', ev=>{
      if(ev.key !== 'Escape') return;
      const abiertas = [...document.querySelectorAll('.sheet-overlay.show, .error-overlay.show')];
      if(!abiertas.length) return;
      abiertas.sort((a, b)=> (parseInt(getComputedStyle(b).zIndex, 10) || 0) - (parseInt(getComputedStyle(a).zIndex, 10) || 0));
      cerrar(abiertas[0]);
    });
  })();

  document.getElementById('btnRefresh').onclick = ()=>{
    // Giro breve del icono como respuesta visual al toque.
    const btnR = document.getElementById('btnRefresh');
    btnR.classList.remove('girando'); void btnR.offsetWidth; btnR.classList.add('girando');
    setTimeout(()=>btnR.classList.remove('girando'), 750);
    accrueInterest();
    const a = processAutomaticos();
    const b = processPlanesCuotas();
    const cm = processManejo();
    render();
    renderGraficas();
    if(settings.tcActivado) renderGraficasTC();
    programarSync();
    showToast((a||b||cm) ? 'Se registraron movimientos programados ✅' : 'Ya está todo al día ✅');
    importarBandeja({forzar:true, silencioso:true});
  };
  document.getElementById('btnTC').onclick = ()=>{
    setSwitch('swTcActivado', settings.tcActivado);
    toggleOverlay('overlayTC', true);
  };
  document.getElementById('closeOverlayTC').onclick = ()=>toggleOverlay('overlayTC', false);

  // ---------- Atajo del iPhone: registrar sin abrir la app ----------
  // Cómo funciona:
  // 1) En la hoja Reckly del usuario vive un pequeño script de Google Apps Script
  //    (la "bandeja"), publicado como aplicación web y protegido con una clave secreta.
  // 2) El Atajo de iOS (Centro de Control / widget) le envía el movimiento a la
  //    bandeja con "Obtener contenido de URL", sin abrir Reckly.
  // 3) Cada vez que Reckly se abre o vuelve al frente, lee la bandeja, importa los
  //    movimientos y le confirma cuáles ya trajo para que los borre.
  // No usa el token OAuth de la app (que vence en ~1 hora): solo la clave del atajo.
  // En el iPhone la app de la pantalla de inicio y Safari no comparten datos, por eso
  // el atajo antiguo (?quickadd=...) no servía para la app instalada.
  // Dirección de la bandeja: cuentas personales (macros/s/…) o de Google Workspace (a/macros/dominio/s/…).
  const ATAJO_URL_RE = /^https:\/\/script\.google\.com\/(?:a\/macros\/[A-Za-z0-9.-]{1,100}\/|macros\/)s\/[A-Za-z0-9_-]{20,200}\/exec$/;
  const ATAJO_CLAVE_RE = /^[a-f0-9]{48}$/;
  const ATAJO_ID_RE = /^[A-Za-z0-9-]{8,60}$/;
  // Versión del código de la bandeja. Si la del usuario es más vieja, se le pide actualizarla.
  // v7: los intereses de cada noche van siempre incluidos (ya no es una opción aparte).
  // v8: respeta la frecuencia de abono de cada cuenta (diaria, semanal, mensual…).
  // v10: dos claves. La del enlace del atajo solo registra y ve la lista de cuentas; leer,
  // borrar y enviar saldos exige la clave de la app, que nunca sale de Reckly.
  // v11: retención automática según el tope legal, sumando las cuentas del mismo banco.
  // v12: envía las notificaciones (textos cifrados en el teléfono). Pide un permiso más: script.external_request.
  // v14: dice si a Google le falta aprobar un permiso y entrega el enlace para aprobarlo.
  const BANDEJA_VERSION = 14;
  let avisoVersionBandeja = false;
  let avisoAutorizarBandeja = false;
  // La bandeja responde, pero a Google le falta aprobar un permiso: { url, avisos } o null.
  let permisoBandeja = null;
  let intentosAutorizar = 0;
  const AUTORIZAR_URL_RE = /^https:\/\/(script|accounts)\.google\.com\/[\x21-\x7e]{1,4000}$/;
  function leerPermisoBandeja(j){
    const p = j && j.permiso;
    permisoBandeja = p && typeof p === 'object' && p.falta === true
      ? { url: AUTORIZAR_URL_RE.test(String(p.url || '')) ? String(p.url) : '', avisos: p.avisos === true } : null;
    if(!permisoBandeja) intentosAutorizar = 0;
  }
  const faltaAutorizar = ()=> !!(settings.bandejaPorAutorizar || permisoBandeja);

  function atajoConfigurado(){
    return ATAJO_URL_RE.test(settings.atajoUrl || '') && ATAJO_CLAVE_RE.test(settings.atajoClave || '');
  }
  function asegurarClave(cual){
    if(!ATAJO_CLAVE_RE.test(settings[cual] || '')){
      settings[cual] = Array.from(aleatorio(24), b=>b.toString(16).padStart(2,'0')).join('');
      saveSettingsLS();
    }
    return settings[cual];
  }
  const asegurarClaveAtajo = ()=>asegurarClave('atajoClave');       // va en el enlace del atajo
  const asegurarClaveApp = ()=>asegurarClave('atajoClaveApp');      // solo la usa Reckly

  // Parte nocturna de la bandeja (intereses de cada medianoche). Va siempre incluida.
  function codigoBandejaNocturno(){
    return `
const MAX_DIAS_REND = 400;     // días que se ponen al día como máximo en una ejecución
const MAX_REND_BYTES = 9000;   // límite de Google por propiedad (~9 KB)
const DIA_RE = /^\\d{4}-\\d{2}-\\d{2}$/;
const TZ_RE = /^[A-Za-z][A-Za-z0-9_+\\/-]{1,59}$/;
const FRECS_ = ['diaria', 'semanal', 'quincenal', 'mensual', 'trimestral', 'semestral', 'anual'];

// Próximo día de abono de intereses (mismo cálculo que hace Reckly en el teléfono).
${[proxAbonoReckly, tasaDiaReckly, topeRetReckly, abonoReckly].map(f=>f.toString()).join('\n')}

// Reckly envía el estado cada vez que cambia un saldo (y al menos una vez al día).
function guardarRend_(p) {
  const sheetId = String(p.sheetId || '');
  const tz = String(p.tz || '');
  const dia = String(p.dia || '');
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(sheetId)) return salida_({ ok: false, error: 'Hoja inválida' });
  if (!TZ_RE.test(tz)) return salida_({ ok: false, error: 'Zona horaria inválida' });
  if (!DIA_RE.test(dia)) return salida_({ ok: false, error: 'Fecha inválida' });
  if (!Array.isArray(p.cuentas) || p.cuentas.length > MAX_CUENTAS) return salida_({ ok: false, error: 'Lista de cuentas inválida' });
  const cuentas = [];
  for (let i = 0; i < p.cuentas.length; i++) {
    const c = p.cuentas[i] || {};
    const n = texto_(c.n, 60);
    const col = Number(c.c), s = Number(c.s), e = Number(c.e);
    if (!n) continue;
    if (!(Number.isInteger(col) && col >= 0 && col <= 1024)) return salida_({ ok: false, error: 'Columna inválida' });
    if (!isFinite(s) || Math.abs(s) > 1e12) return salida_({ ok: false, error: 'Saldo inválido' });
    if (!isFinite(e) || e < 0 || e > 100) return salida_({ ok: false, error: 'Tasa inválida' });
    const f = FRECS_.indexOf(String(c.f)) >= 0 ? String(c.f) : 'diaria';
    const d = Math.round(Number(c.d));
    const pe = Number(c.p);
    cuentas.push({ n: n, c: col, s: red_(s), t: !!c.t, e: e, f: f,
      d: isFinite(d) && d >= 0 && d <= 31 ? d : 1,
      k: DIA_RE.test(String(c.k || '')) ? String(c.k) : '',
      p: isFinite(pe) && pe > 0 && pe < 1e12 ? pe : 0,
      x: DIA_RE.test(String(c.x || '')) ? String(c.x) : '',
      r: isFinite(Number(c.r)) && Number(c.r) > 0 && Number(c.r) <= 50 ? Number(c.r) : 0,
      g: isFinite(Number(c.g)) && Number(c.g) > 0 && Number(c.g) < 1e12 ? Number(c.g) : 0,
      a: c.a === 1 ? 1 : 0, b: Number.isInteger(c.b) && c.b > 0 && c.b <= MAX_CUENTAS ? c.b : 0 });
  }
  const previo = rend_();
  const r = { activo: true, sheetId: sheetId, tz: tz, dia: dia, cuentas: cuentas, ultimo: previo ? previo.ultimo || null : null };
  const json = JSON.stringify(r);
  if (json.length > MAX_REND_BYTES) return salida_({ ok: false, error: 'Demasiadas cuentas para los intereses de cada noche' });
  props_().setProperty('rend', json);
  asegurarActivador_(tz);
  return salida_({ ok: true });
}

// "Desactivar los botones rápidos" en Reckly: la bandeja deja de responder con estas claves y
// borra lo que guardaba. Al volver a activarla, el código trae claves nuevas y funciona otra vez.
function desactivar_(p) {
  props_().setProperty('apagada', CLAVE_APP);
  props_().deleteProperty('rend');
  props_().deleteProperty('cuentas');
  if (p.borrar === true) {
    Object.keys(props_().getProperties()).forEach(function (k) { if (k.indexOf('mov_') === 0) props_().deleteProperty(k); });
  }
  quitarActivadores_();
  borrarAvisos_();
  return salida_({ ok: true });
}

function activadores_() {
  return ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'rendimientoDiario'; });
}
function quitarActivadores_() {
  activadores_().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  props_().deleteProperty('rendTz');
}
// Un solo activador diario, entre las 12 y la 1 de la mañana en la zona horaria del teléfono.
function asegurarActivador_(tz) {
  const lista = activadores_();
  if (lista.length === 1 && props_().getProperty('rendTz') === tz) return;
  lista.forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('rendimientoDiario').timeBased().everyDays(1).atHour(0).nearMinute(5).inTimezone(tz).create();
  props_().setProperty('rendTz', tz);
}
function activadorDesdeEnlace_() {
  const r = rend_();
  if (r && r.activo) { try { asegurarActivador_(r.tz); } catch (err) {} }
}

function diaMas_(dia) {
  const x = dia.split('-').map(Number);
  return Utilities.formatDate(new Date(Date.UTC(x[0], x[1] - 1, x[2] + 1, 12)), 'UTC', 'yyyy-MM-dd');
}

// Lo ejecuta Google cada medianoche (activador).
function rendimientoDiario() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return;
  try { procesarRend_(); } finally { lock.releaseLock(); }
}

function procesarRend_() {
  const r = rend_();
  if (!r || !r.activo || !TZ_RE.test(r.tz) || !DIA_RE.test(r.dia)) return;
  const hoy = Utilities.formatDate(new Date(), r.tz, 'yyyy-MM-dd');
  if (!(r.dia < hoy)) return;
  // Movimientos del botón rápido que Reckly todavía no importó: también cuentan.
  const pend = pendientes_().map(function (m) {
    return { n: m.cuenta, d: Utilities.formatDate(new Date(m.fecha), r.tz, 'yyyy-MM-dd'), v: m.tipo === 'Ingreso' ? m.monto : -m.monto };
  });
  let dia = r.dia, vueltas = 0, interes = 0;
  while (dia < hoy && vueltas++ < MAX_DIAS_REND) {
    const siguiente = diaMas_(dia), tope = topeRetReckly(siguiente), bancos = {};
    const gana = r.cuentas.map(function (c) {
      if (!(c.e > 0)) return 0;
      let saldo = c.s;                       // saldo al cierre de "dia" (sin lo ganado y aún no abonado)
      pend.forEach(function (m) { if (m.n === c.n && m.d <= dia) saldo += m.v; });
      const g = saldo > 0 ? saldo * tasaDiaReckly(c.e) : 0;
      if (c.b) bancos[c.b] = (bancos[c.b] || 0) + g;
      return g;
    });
    r.cuentas.forEach(function (c, i) {
      if (!(c.e > 0)) return;
      const f = c.f || 'diaria';
      if (!DIA_RE.test(c.x || '') || c.x <= dia) c.x = proxAbonoReckly(dia, f, c.d, c.k);
      c.p = (c.p || 0) + gana[i];
      // Retención: siempre, o solo si los intereses del día en ese banco llegan al tope legal.
      if (c.r > 0 && (!c.a || (c.b ? bancos[c.b] : gana[i]) >= tope)) c.g = (c.g || 0) + gana[i];
      if (siguiente >= c.x) {                // hoy toca abonar lo ganado
        const n = abonoReckly(c.p, c.g, c.r);
        if (n > 0) { c.s = red_(c.s + n); interes += n; c.p = 0; c.g = 0; }
        c.x = proxAbonoReckly(siguiente, f, c.d, c.k);
      }
    });
    dia = siguiente;
  }
  r.dia = hoy;
  let error = '';
  if (interes > 0) {
    try { escribirHoja_(r, pend); }
    catch (err) { error = String((err && err.message) || err).slice(0, 200); }
  }
  r.ultimo = { dia: hoy, interes: red_(interes), error: error };
  props_().setProperty('rend', JSON.stringify(r));
}

// Agrega una fila a "Saldos" y actualiza el saldo total de "Resumen".
function escribirHoja_(r, pend) {
  // Bandeja dentro de la hoja de Reckly: su hoja es la activa (permiso solo sobre ella).
  // Bandejas sueltas de versiones anteriores: se abre por su id.
  const libro = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(r.sheetId);
  const hoja = libro.getSheetByName('Saldos');
  if (!hoja) throw new Error('No se encontró la pestaña Saldos');
  let max = 1;
  r.cuentas.forEach(function (c) { if (c.c > max) max = c.c; });
  const fila = [];
  for (let i = 0; i <= max; i++) fila.push('');
  let total = 0;
  r.cuentas.forEach(function (c) {
    let s = c.s;
    pend.forEach(function (m) { if (m.n === c.n) s += m.v; });
    s = red_(s);
    if (c.t) total += s;
    if (c.c >= 2) fila[c.c] = s;
  });
  fila[0] = new Date();
  fila[1] = red_(total);
  hoja.appendRow(fila);
  const res = libro.getSheetByName('Resumen');
  if (res) {
    res.getRange(6, 2).setValue(red_(total));
    res.getRange(7, 2).setValue('Actualizado ' + Utilities.formatDate(new Date(), r.tz, 'dd/MM/yyyy HH:mm') + ' · intereses');
  }
}
`;
  }

  // Código de la bandeja que el usuario pega en Extensiones › Apps Script de su hoja.
  function codigoBandeja(clave, claveApp){
    if(!window.RecklyAvisos) throw new Error('Reckly no terminó de cargar: toca Ajustes › Actualizar Reckly e inténtalo de nuevo');
    return `// Reckly · Bandeja de los botones rápidos (iPhone y Android)
// Reckly la instala sola. Si la instalas a mano: pega este código en un proyecto de
// Apps Script y usa Implementar > Nueva implementación > Aplicación web
//   Ejecutar como: Yo   ·   Quién tiene acceso: Cualquier usuario
// También suma cada medianoche los intereses de tus cuentas con rendimiento en tu hoja
// de Reckly: por eso usa permiso para editar esa hoja y para ejecutarse sola cada día.
// Y envía tus notificaciones (recordatorio, reporte y pago de tarjetas): por eso usa permiso
// para conectarse a un servicio externo, que es solo el de notificaciones de tu navegador.
// Las claves de abajo son secretas: no compartas este código ni la URL.
const CLAVE = '${clave}';          // la del atajo: solo registrar y ver la lista de cuentas
const CLAVE_APP = '${claveApp}';   // la de Reckly: todo lo demás
const VERSION = ${BANDEJA_VERSION};
const NOCTURNO = true;
const MAX_PENDIENTES = 500;
const MAX_CUERPO = 65536;         // bytes máximos por petición
const MAX_AGREGAR_MINUTO = 20;    // movimientos nuevos por minuto
const MAX_CUENTAS = 200;
// No hay bloqueo por intentos fallidos a propósito: la clave tiene 192 bits (adivinarla
// es inviable) y un bloqueo global permitiría a cualquiera con la URL dejar sin servicio
// al dueño enviando claves falsas.

// GET: no entrega ningún dato. Abrir este enlace solo sirve para autorizar la bandeja.
function doGet() {
  // Con los intereses de cada noche, abrir este enlace es el paso de "Autorizar":
  // Google pide el permiso y luego se asegura el activador de medianoche.
  if (NOCTURNO) {
    activadorDesdeEnlace_();
    return ContentService.createTextOutput(permisos_().falta ? '⚠️ Falta aprobar un permiso. Vuelve a Reckly y toca "Autorizar en Google".' : '✅ Bandeja autorizada. Ya puedes volver a Reckly.');
  }
  return salida_({ ok: true });
}

function doPost(e) {
  const cuerpo = (e && e.postData && e.postData.contents) || '';
  if (cuerpo.length > MAX_CUERPO) return salida_({ ok: false, error: 'Solicitud demasiado grande' });
  let p;
  try { p = JSON.parse(cuerpo || '{}'); }
  catch (err) { return salida_({ ok: false, error: 'Datos inválidos' }); }
  const conClave = p && typeof p === 'object' && typeof p.clave === 'string';
  const esApp = conClave && igual_(p.clave, CLAVE_APP);
  if (!esApp && !(conClave && igual_(p.clave, CLAVE))) return salida_({ ok: false, error: 'Clave incorrecta' });
  // Mínimo privilegio: con la clave del atajo solo se registra y se ve la lista de cuentas.
  if (!esApp && p.accion !== 'agregar' && p.accion !== 'cuentas') return salida_({ ok: false, error: 'Clave incorrecta' });
  if (props_().getProperty('apagada') === CLAVE_APP) return salida_({ ok: false, error: 'Los botones rápidos están desactivados en Reckly' });
  const cache = CacheService.getScriptCache();
  const minuto = Math.floor(Date.now() / 60000);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return salida_({ ok: false, error: 'Ocupado, intenta de nuevo' });
  try {
    if (p.accion === 'agregar') {
      if (contador_(cache, 'agregar_' + minuto, 1) > MAX_AGREGAR_MINUTO) {
        return salida_({ ok: false, error: 'Demasiados movimientos seguidos, espera un minuto' });
      }
      return agregar_(p);
    }
    if (p.accion === 'leer') return leer_();
    if (p.accion === 'confirmar') return confirmar_(p);
    if (p.accion === 'cuentas') return salida_({ ok: true, cuentas: cuentas_() });
    if (p.accion === 'guardarCuentas') return guardarCuentas_(p);
    if (p.accion === 'guardarRend') return guardarRend_(p);
    if (p.accion === 'guardarAviso') return guardarAviso_(p);
    if (p.accion === 'quitarAviso') return quitarAviso_(p);
    if (p.accion === 'probarAviso') {
      if (contador_(cache, 'probar_' + minuto, 1) > 5) return salida_({ ok: false, error: 'Espera un minuto para enviar otra prueba' });
      return probarAviso_(p);
    }
    if (p.accion === 'renovarPermisos') return renovarPermisos_();
    if (p.accion === 'desactivar') return desactivar_(p);
    return salida_({ ok: false, error: 'Acción desconocida' });
  } finally {
    lock.releaseLock();
  }
}

// Comparación en tiempo constante (no revela por tiempos cuántos caracteres coinciden).
function igual_(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Contador por minuto en la caché del script (límite de frecuencia).
function contador_(cache, clave, suma) {
  const n = Number(cache.get(clave) || 0) + suma;
  if (suma) cache.put(clave, String(n), 120);
  return n;
}

// Los movimientos pendientes se guardan en el almacenamiento interno del script
// (Propiedades del script), NO en tu hoja: así la bandeja no necesita ningún permiso
// sobre tu cuenta de Google y funciona apenas se publica.
function props_() {
  return PropertiesService.getScriptProperties();
}

// Texto limpio (sin espacios sobrantes y con longitud máxima).
function texto_(v, max) {
  return String(v === null || v === undefined ? '' : v).trim().slice(0, max);
}

// Acepta 25000, "25000", "25.000" o "25000,50".
function monto_(v) {
  if (typeof v === 'number') return v;
  let s = String(v || '').replace(/[\\s$]/g, '');
  if (!/^\\d[\\d.,]*$/.test(s)) return NaN;
  if (s.indexOf(',') >= 0 && s.indexOf('.') >= 0) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (s.indexOf(',') >= 0) {
    s = /^\\d{1,3}(,\\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  } else if (/^\\d{1,3}(\\.\\d{3})+$/.test(s)) {
    s = s.replace(/\\./g, '');
  }
  return Math.round(Number(s) * 100) / 100;
}

function miles_(n) {
  const v = Math.round(n * 100) / 100;
  const ent = String(Math.trunc(v)).replace(/\\B(?=(\\d{3})+(?!\\d))/g, '.');
  const dec = Math.round((v - Math.trunc(v)) * 100);
  return dec ? ent + ',' + String(dec).padStart(2, '0') : ent;
}

function pendientes_() {
  const todo = props_().getProperties();
  const lista = [];
  Object.keys(todo).forEach(function (k) {
    if (k.indexOf('mov_') !== 0) return;
    try { lista.push(JSON.parse(todo[k])); } catch (err) {}
  });
  lista.sort(function (a, b) { return a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0; });
  return lista;
}

function agregar_(p) {
  const t = String(p.tipo || '').trim().toLowerCase();
  const tipo = t === 'ingreso' ? 'Ingreso' : t === 'egreso' ? 'Egreso' : '';
  let cuenta = texto_(p.cuenta, 60);
  const monto = monto_(p.monto);
  if (!tipo) return salida_({ ok: false, error: 'El tipo debe ser Ingreso o Egreso' });
  if (!cuenta) return salida_({ ok: false, error: 'Falta la cuenta' });
  // Si Reckly ya envió la lista de cuentas, solo se aceptan cuentas que existen
  // (sin distinguir mayúsculas), con su nombre exacto.
  const lista = cuentas_();
  if (lista.length) {
    const buscada = cuenta.toLowerCase();
    const exacta = lista.filter(function (c) { return c.toLowerCase() === buscada; })[0];
    if (!exacta) return salida_({ ok: false, error: 'La cuenta "' + cuenta + '" no existe en Reckly' });
    cuenta = exacta;
  }
  if (!isFinite(monto) || monto <= 0 || monto > 1e12) return salida_({ ok: false, error: 'Monto inválido' });
  if (pendientes_().length >= MAX_PENDIENTES) {
    return salida_({ ok: false, error: 'La bandeja está llena: abre Reckly para importar los movimientos' });
  }
  const id = Utilities.getUuid();
  props_().setProperty('mov_' + id, JSON.stringify({
    id: id, fecha: new Date().toISOString(), tipo: tipo, cuenta: cuenta, monto: monto, desc: texto_(p.desc, 200), cat: texto_(p.cat, 60)
  }));
  return salida_({ ok: true, mensaje: '✅ ' + tipo + ' de $ ' + miles_(monto) + ' en ' + cuenta + '. Se verá en Reckly al abrirla.' });
}

function leer_() {
  const r = rend_();
  return salida_({ ok: true, version: VERSION, movimientos: pendientes_(), nocturno: NOCTURNO,
    rend: r ? { activo: !!r.activo, ultimo: r.ultimo || null } : null, avisos: resumenAvisos_(), permiso: permisos_() });
}

// Google no vuelve a preguntar cuando una versión nueva de la bandeja usa un permiso más: la
// deja funcionar con los que ya tenía. Aquí se comprueba, y se entrega (solo a Reckly) el
// enlace de Google donde el dueño aprueba lo que falta.
//   falta: hay algún permiso sin aprobar · avisos: falta el de enviar notificaciones
const PERMISO_RED = 'https://www.googleapis.com/auth/script.external_request';
function sinPermiso_(err) { return /external_request|permis|autoriza|authoriz/i.test(String((err && err.message) || err)); }
function permisos_() {
  const r = { falta: false, avisos: false, url: '' };
  // getRequest solo arma la petición (no llama a nadie), pero exige el mismo permiso.
  try { UrlFetchApp.getRequest('https://fcm.googleapis.com/'); } catch (err) { if (sinPermiso_(err)) r.falta = r.avisos = true; }
  try {
    const i = ScriptApp.getAuthorizationInfo(ScriptApp.AuthMode.FULL);
    if (i.getAuthorizationStatus() === ScriptApp.AuthorizationStatus.REQUIRED) {
      r.falta = true;
      try { const ya = i.getAuthorizedScopes(); if (ya && ya.length && ya.indexOf(PERMISO_RED) < 0) r.avisos = true; } catch (err) {}
    }
    if (r.falta) r.url = String(i.getAuthorizationUrl() || '');
  } catch (err) {}
  return r;
}
// Último recurso: olvida la autorización para que Google la pida completa al abrir el enlace.
function renovarPermisos_() {
  try { ScriptApp.invalidateAuth(); return salida_({ ok: true }); }
  catch (err) { return salida_({ ok: false, error: 'Google no dejó reiniciar los permisos' }); }
}

function confirmar_(p) {
  const ids = Array.isArray(p.ids) ? p.ids.slice(0, MAX_PENDIENTES).map(String) : [];
  let borrados = 0;
  ids.forEach(function (id) {
    if (!/^[A-Za-z0-9-]{8,60}$/.test(id)) return;
    if (props_().getProperty('mov_' + id) !== null) { props_().deleteProperty('mov_' + id); borrados++; }
  });
  return salida_({ ok: true, borrados: borrados });
}

// Lista de cuentas que Reckly comparte con los atajos (para elegir de una lista).
function cuentas_() {
  try {
    const v = JSON.parse(PropertiesService.getScriptProperties().getProperty('cuentas') || '[]');
    return Array.isArray(v) ? v.filter(function (c) { return typeof c === 'string' && c; }).slice(0, MAX_CUENTAS) : [];
  } catch (err) { return []; }
}

function guardarCuentas_(p) {
  if (!Array.isArray(p.cuentas) || p.cuentas.length > MAX_CUENTAS) return salida_({ ok: false, error: 'Lista de cuentas inválida' });
  const limpias = [];
  for (let i = 0; i < p.cuentas.length; i++) {
    const c = String(p.cuentas[i] == null ? '' : p.cuentas[i]).trim().slice(0, 60);
    if (c && limpias.indexOf(c) < 0) limpias.push(c);
  }
  PropertiesService.getScriptProperties().setProperty('cuentas', JSON.stringify(limpias));
  return salida_({ ok: true, cuentas: limpias.length });
}

// ---------- Intereses de cada noche ----------
// Reckly guarda aquí (Propiedades del script) el saldo de cada cuenta, su tasa E.A. y la
// columna que ocupa en la pestaña Saldos. Cada medianoche se suma el interés del día
// con la misma fórmula de Reckly: interés compuesto diario, (1 + EA)^(1/365) − 1.
function red_(n) { return Math.round((Number(n) || 0) * 100) / 100; }

function rend_() {
  try {
    const r = JSON.parse(props_().getProperty('rend') || 'null');
    return r && typeof r === 'object' && Array.isArray(r.cuentas) ? r : null;
  } catch (err) { return null; }
}
${codigoBandejaNocturno()}${window.RecklyAvisos.codigoBandeja()}
function salida_(obj) {
  // Los atajos muestran "mensaje" en la notificación, también cuando hay un error.
  if (obj && obj.ok === false && !obj.mensaje) obj.mensaje = '❌ ' + obj.error;
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
`;
  }

  // Llamada a la bandeja. text/plain evita la "preflight" de CORS que Apps Script no
  // admite, y credentials:'omit' evita que Google redirija a una sesión de navegador.
  async function llamarBandeja(cuerpo, url){
    const destino = url || settings.atajoUrl;
    if(!ATAJO_URL_RE.test(destino || '')) throw new Error('La URL de la bandeja no es válida');
    // Primero la clave de la app. Si la bandeja publicada es anterior a la versión 10 (no la
    // conoce), se usa la del atajo, que en esas versiones servía para todo.
    const claves = [settings.atajoClaveApp, settings.atajoClave].filter(k=>ATAJO_CLAVE_RE.test(k || ''));
    let error = new Error('Clave incorrecta');
    for(const clave of claves){
      try{ return await pedirABandeja(destino, clave, cuerpo); }
      catch(e){ if(!e || e.message !== 'Clave incorrecta') throw e; error = e; }
    }
    throw error;
  }
  async function pedirABandeja(destino, clave, cuerpo){
    let res;
    try{
      res = await fetch(destino, {
        method:'POST', redirect:'follow', credentials:'omit',
        headers:{'Content-Type':'text/plain;charset=utf-8'},
        body: JSON.stringify(Object.assign({clave}, cuerpo))
      });
    }catch(e){
      throw new Error('No se pudo contactar la bandeja. Revisa tu conexión y que la implementación sea "Aplicación web" con acceso "Cualquier usuario".');
    }
    let j = null;
    try{ j = await res.json(); }catch(e){}
    if(!res.ok) throw new Error('La bandeja respondió HTTP '+res.status);
    if(!j || typeof j !== 'object') throw new Error('La bandeja respondió algo inesperado. Revisa que el acceso sea "Cualquier usuario" y que pegaste la URL que termina en /exec.');
    if(!j.ok) throw new Error(cleanText(String(j.error || 'Error de la bandeja'), 200));
    return j;
  }

  // ---------- Instalación automática de la bandeja (API de Apps Script) ----------
  // Un toque en Reckly crea el proyecto de Apps Script en la cuenta del usuario, sube el
  // código, crea una versión y lo publica como aplicación web. Sin abrir Apps Script.
  // Permisos que se piden SOLO al tocar el botón: crear/editar proyectos de Apps Script
  // y publicarlos. Ese token vive solo en memoria (nunca se guarda) y dura ~1 hora.
  const SCRIPT_API = 'https://script.googleapis.com/v1/';
  const SCRIPT_SCOPES = 'https://www.googleapis.com/auth/script.projects https://www.googleapis.com/auth/script.deployments';
  // Con varias cuentas en el teléfono, Google abre sus páginas en la PRIMERA cuenta, aunque
  // Reckly use otra: el interruptor quedaba encendido en la cuenta equivocada. El selector
  // de cuentas de Google obliga a elegir y lleva a la página ya con esa cuenta.
  const conSelectorDeCuenta = url => 'https://accounts.google.com/AccountChooser?continue=' + encodeURIComponent(url);
  const URL_AJUSTE_USUARIO = conSelectorDeCuenta('https://script.google.com/home/usersettings');
  const URL_API_CLOUD = 'https://console.cloud.google.com/apis/library/script.googleapis.com';
  let tokenScript = null; // { token, vence, drive } en memoria
  let tokenScriptCliente = null, onTokenScript = null, onTokenScriptError = null;
  let promptScript = '';        // cómo pedir el permiso la próxima vez ('' = sin preguntar si ya se dio)
  let pasoInstalacion = '';     // en qué paso va la instalación (para el detalle del error)
  let falloInstalacion = null;  // último fallo, sin claves ni datos personales

  // Android puede cerrar Reckly mientras el usuario está en la página del interruptor:
  // se recuerda (30 minutos) para retomar la configuración donde iba.
  const API_ABIERTA_KEY = 'reckly-api-abierta';
  function abrirInterruptorApi(){
    try{ localStorage.setItem(API_ABIERTA_KEY, String(Date.now())); }catch(e){}
    window.open(URL_AJUSTE_USUARIO, '_blank', 'noopener');
  }
  function interruptorAbierto(){
    try{ const t = Number(localStorage.getItem(API_ABIERTA_KEY)); return t > 0 && Date.now() - t < 30 * 60000; }catch(e){ return false; }
  }
  function olvidarInterruptor(){ try{ localStorage.removeItem(API_ABIERTA_KEY); }catch(e){} }
  const espera = ms => new Promise(r=>setTimeout(r, ms));

  function pedirTokenScript(){
    return new Promise((resolve, reject)=>{
      pasoInstalacion = 'permiso';
      if(tokenScript && tokenScript.vence > Date.now() + 60000){ resolve(tokenScript.token); return; }
      if(typeof google === 'undefined' || !google.accounts || !google.accounts.oauth2){ reject(new Error('No cargó el inicio de sesión de Google. Revisa tu conexión.')); return; }
      const oa = google.accounts.oauth2;
      if(!tokenScriptCliente){
        tokenScriptCliente = oa.initTokenClient({
          client_id: HARDCODED_CLIENT_ID,
          scope: SCRIPT_SCOPES + ' ' + DRIVE_SCOPE, // Drive ya está concedido: sirve para comprobar que es la misma cuenta
          callback: r=>{ recibirTokenScript(r); },
          error_callback: e=>{ if(onTokenScriptError) onTokenScriptError(e); }
        });
      }
      let listo = false, gracia = 0;
      const fin = (tok, err)=>{ if(listo) return; listo = true; clearTimeout(t); clearTimeout(gracia); onTokenScript = null; onTokenScriptError = null; err ? reject(err) : resolve(tok); };
      // Aceptar todo (aviso de app sin verificar, casillas…) toma tiempo: antes se cortaba a los 2 minutos.
      const t = setTimeout(()=>fin(null, new Error('Google no respondió al pedir el permiso. Intenta de nuevo.')), 600000);
      onTokenScript = (tok, err)=> fin(tok, err);
      // En Android el navegador a veces avisa "ventana cerrada" justo antes de entregar el
      // permiso: se espera un momento antes de darlo por cancelado.
      onTokenScriptError = e=>{
        const tipo = (e && e.type) || 'cancelado';
        const err = new Error(tipo === 'popup_failed_to_open'
          ? 'El navegador bloqueó la ventana de Google. Permite las ventanas emergentes para Reckly y vuelve a intentarlo.'
          : 'Se cerró la ventana de Google antes de terminar. Vuelve a intentarlo.');
        clearTimeout(gracia);
        gracia = setTimeout(()=>fin(null, err), tipo === 'popup_failed_to_open' ? 0 : 5000);
      };
      const p = promptScript; promptScript = '';
      tokenScriptCliente.requestAccessToken({ prompt: p });
    });
  }
  function recibirTokenScript(r){
    const oa = google.accounts.oauth2;
    let err = null;
    if(!r || r.error || !r.access_token) err = new Error(r && r.error === 'access_denied' ? 'No se concedió el permiso para crear la bandeja.' : ((r && (r.error_description || r.error)) || 'Permiso no concedido'));
    else if(!oa.hasGrantedAllScopes(r, ...SCRIPT_SCOPES.split(' '))){
      promptScript = 'consent'; // la próxima vez Google vuelve a mostrar las casillas
      err = new Error('Faltó marcar las casillas de Apps Script. Vuelve a intentarlo y, en la ventana de Google, toca "Seleccionar todo".');
    } else tokenScript = { token: r.access_token, vence: Date.now() + (Number(r.expires_in) || 3600) * 1000, drive: oa.hasGrantedAllScopes(r, DRIVE_SCOPE) };
    if(onTokenScript){ onTokenScript(err ? null : r.access_token, err); return; }
    // Llegó tarde (la espera ya había terminado): el permiso no se pierde, basta otro toque.
    if(!err) showToast('✅ Google dio el permiso. Toca el botón otra vez para seguir');
  }

  async function apiScript(token, metodo, ruta, cuerpo){
    for(let intento = 0; ; intento++){
      let res = null;
      try{
        res = await fetch(SCRIPT_API + ruta, {
          method: metodo,
          headers: Object.assign({ 'Authorization': 'Bearer ' + token }, cuerpo ? { 'Content-Type': 'application/json' } : {}),
          body: cuerpo ? JSON.stringify(cuerpo) : undefined
        });
      }catch(e){
        if(intento < 2){ await espera(1500 * (intento + 1)); continue; }
        throw new Error('No hay conexión con Google. Revisa tu internet y vuelve a intentarlo.');
      }
      let j = null;
      try{ j = await res.json(); }catch(e){}
      if(res.ok) return j || {};
      // Google ocupado: se reintenta solo.
      if((res.status === 429 || res.status >= 500) && intento < 2){ await espera(2000 * (intento + 1)); continue; }
      const err = new Error((j && j.error && j.error.message) ? String(j.error.message) : ('HTTP ' + res.status));
      err.status = res.status;
      if(res.status === 401) tokenScript = null; // venció: el próximo toque pide uno nuevo
      if(esFaltaDePermiso(err)){ tokenScript = null; promptScript = 'consent'; }
      throw err;
    }
  }
  const esApiUsuario = e => /has not enabled the Apps Script API|usersettings/i.test(errorTexto(e));
  const esApiCloud = e => /has not been used in project|SERVICE_DISABLED|is disabled|accessNotConfigured/i.test(errorTexto(e));
  const esFaltaDePermiso = e => /insufficient authentication scopes|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(errorTexto(e));
  const esDeCuenta = e => (e && e.status === 401) || esApiUsuario(e) || esApiCloud(e) || esFaltaDePermiso(e);

  // Traduce los errores conocidos de Google a instrucciones claras.
  function explicarErrorInstalacion(e){
    const m = errorTexto(e);
    falloInstalacion = { paso: pasoInstalacion, estado: (e && e.status) || 0, mensaje: m.replace(/\S+@\S+/g, '(correo)').slice(0, 300) };
    if(e && e.otraCuenta) return { tipo: 'cuenta', texto: m };
    if(esApiUsuario(e)) return { tipo: 'usuario', texto: 'Google dice que "API de Google Apps Script" está apagada en la cuenta que usa Reckly. Toca "Activar en mi cuenta" (abajo), elige la MISMA cuenta con la que conectaste Reckly, enciende el interruptor y vuelve. Si lo acabas de encender, espera unos minutos.' };
    if(esApiCloud(e)) return { tipo: 'cloud', texto: 'Falta activar "Apps Script API" en el proyecto de Google Cloud de Reckly (lo hace una sola vez el dueño del proyecto). Toca "Activar en Google Cloud" (abajo), luego "Habilitar", espera un minuto y vuelve a intentarlo.' };
    if(esFaltaDePermiso(e)) return { tipo: 'permiso', texto: 'Faltó un permiso de Google. Toca el botón otra vez y, en la ventana de Google, marca todas las casillas.' };
    if(e && e.status === 401) return { tipo: 'permiso', texto: 'El permiso de Google venció. Toca el botón otra vez.' };
    if(/administrator|admin|organization|policy|domain/i.test(m)) return { tipo: 'otro', texto: 'Tu cuenta es de trabajo o estudio y su administrador no permite Apps Script. Usa una cuenta personal de Gmail.' };
    return { tipo: 'otro', texto: m };
  }
  // Texto para pedir ayuda: dice qué falló, sin claves, correos ni datos de las cuentas.
  function detalleFallo(){
    const f = falloInstalacion || {};
    return 'Reckly ' + BUILD_ACTUAL + ' · bandeja v' + BANDEJA_VERSION + '\nPaso: ' + (f.paso || '?') + ' · código ' + (f.estado || 'sin código') + '\n' + (f.mensaje || '')
      + '\nHoja: ' + (settings.sheetId ? 'sí' : 'no') + ' · proyecto: ' + (settings.atajoScriptId ? 'sí' : 'no') + ' · ligada: ' + (settings.atajoLigada ? 'sí' : 'no') + '\n' + navigator.userAgent;
  }

  // El permiso debe ser de la misma cuenta dueña de la hoja; con otra, la bandeja se crearía
  // donde no puede escribir los intereses.
  async function comprobarMismaCuenta(token){
    if(!SHEET_ID_RE.test(settings.sheetId || '') || !tokenScript || !tokenScript.drive) return;
    let estado = 200;
    try{ estado = (await fetch(SHEETS_API + '/' + settings.sheetId + '?fields=spreadsheetId', { headers: { 'Authorization': 'Bearer ' + token } })).status; }catch(e){}
    if(estado !== 403 && estado !== 404) return;
    tokenScript = null; promptScript = 'select_account';
    const err = new Error('Elegiste una cuenta de Google distinta a la de tu hoja de Reckly. Toca el botón otra vez y elige la misma cuenta con la que conectaste Google Drive.');
    err.otraCuenta = true; err.status = estado;
    throw err;
  }
  // Google tarda en registrar el interruptor. Si el usuario ya fue a encenderlo, se insiste
  // solo durante minuto y medio antes de mostrar el error.
  async function conApiEncendida(avance, hacer){
    for(let i = 0; ; i++){
      try{ const r = await hacer(); olvidarInterruptor(); return r; }
      catch(e){
        if(!esApiUsuario(e) || !interruptorAbierto() || i >= 9) throw e;
        avance('Google todavía no registra el interruptor. Reintentando solo… (' + (i + 1) + ' de 9)');
        await espera(10000);
      }
    }
  }

  function manifiestoBandeja(ligada){
    return JSON.stringify(Object.assign({
      timeZone: 'America/Bogota',
      runtimeVersion: 'V8',
      exceptionLogging: 'STACKDRIVER',
      webapp: { access: 'ANYONE_ANONYMOUS', executeAs: 'USER_DEPLOYING' }
    }, {
      // Intereses de cada noche: editar la hoja de Reckly y ejecutarse sola a medianoche.
      // Dentro de la hoja basta con 'spreadsheets.currentonly': Google solo pide acceso a
      // ESA hoja. Las bandejas sueltas (versiones anteriores) conservan su permiso de siempre.
      oauthScopes: [ligada ? 'https://www.googleapis.com/auth/spreadsheets.currentonly' : 'https://www.googleapis.com/auth/spreadsheets',
        'https://www.googleapis.com/auth/script.scriptapp',
        'https://www.googleapis.com/auth/script.external_request'] // enviar las notificaciones
    }), null, 2);
  }

  // Devuelve { url, autorizar }: autorizar = true si Google pide al usuario aprobar los
  // permisos de la bandeja (pasa la primera vez); hasta entonces la bandeja no responde.
  async function instalarBandeja(token, mostrar, repetida){
    const avance = txt=>{ pasoInstalacion = txt.replace(/…$/, ''); mostrar(txt); };
    const clave = asegurarClaveAtajo(), claveApp = asegurarClaveApp();
    if(!repetida){ avance('Comprobando tu cuenta…'); await comprobarMismaCuenta(token); }
    // 1) Proyecto (se reutiliza si ya existe: así la URL no cambia al actualizar).
    let scriptId = settings.atajoScriptId, nuevo = false;
    const urlAntes = settings.atajoUrl;
    if(!scriptId){
      avance('Creando tu bandeja…');
      const titulo = 'Reckly · Bandeja de botones rápidos';
      let p = null, ligada = false;
      // Se crea dentro de la hoja de Reckly (si ya existe): así el permiso que Google pide
      // es solo sobre esa hoja y no sobre todas tus hojas de cálculo.
      if(SHEET_ID_RE.test(settings.sheetId || '')){
        try{
          p = await conApiEncendida(avance, ()=>apiScript(token, 'POST', 'projects', { title: titulo, parentId: settings.sheetId }));
          ligada = true;
        }catch(e){
          // Interruptor apagado o permiso vencido se informan; otro error (p. ej. la hoja ya
          // no existe) no impide crear la bandeja suelta.
          if(esDeCuenta(e) || !e.status) throw e;
          p = null;
        }
      }
      if(!p) p = await conApiEncendida(avance, ()=>apiScript(token, 'POST', 'projects', { title: titulo }));
      if(!/^[A-Za-z0-9_-]{20,120}$/.test(String(p.scriptId || ''))) throw new Error('Google no devolvió un proyecto válido');
      scriptId = p.scriptId; nuevo = true;
      settings.atajoScriptId = scriptId; settings.atajoDeploymentId = ''; settings.atajoLigada = ligada; saveSettingsLS();
    }
    let url = '';
    try{
      // 2) Código + manifiesto (reemplaza todo el contenido del proyecto). Un proyecto recién
      // creado puede tardar unos segundos en existir para el resto de Google.
      avance('Subiendo el código…');
      for(let i = 0; ; i++){
        try{
          await conApiEncendida(avance, ()=>apiScript(token, 'PUT', 'projects/' + scriptId + '/content', { files: [
            { name: 'appsscript', type: 'JSON', source: manifiestoBandeja(!!settings.atajoLigada) },
            { name: 'Bandeja', type: 'SERVER_JS', source: codigoBandeja(clave, claveApp) }
          ] }));
          break;
        }catch(e){
          if(!nuevo || i >= 3 || esDeCuenta(e) || (e.status !== 404 && e.status !== 403)) throw e;
          await espera(2000);
        }
      }
      // 3) Versión
      avance('Creando la versión…');
      const v = await apiScript(token, 'POST', 'projects/' + scriptId + '/versions', { description: 'Reckly · bandeja v' + BANDEJA_VERSION });
      if(!Number.isInteger(v.versionNumber)) throw new Error('Google no devolvió el número de versión');
      // 4) Publicación como aplicación web (se actualiza la existente para conservar la URL).
      avance('Publicando…');
      const conf = { versionNumber: v.versionNumber, manifestFileName: 'appsscript', description: 'Reckly · bandeja' };
      let dep = null;
      if(settings.atajoDeploymentId){
        try{
          dep = await apiScript(token, 'PUT', 'projects/' + scriptId + '/deployments/' + settings.atajoDeploymentId, { deploymentConfig: Object.assign({ scriptId }, conf) });
        }catch(e){ if(esDeCuenta(e) || ![400, 403, 404].includes(e.status)) throw e; } // publicación borrada: se crea otra
      }
      if(!dep) dep = await apiScript(token, 'POST', 'projects/' + scriptId + '/deployments', conf);
      const depId = String(dep.deploymentId || '');
      const web = (dep.entryPoints || []).find(ep=>ep && ep.entryPointType === 'WEB_APP' && ep.webApp && ep.webApp.url);
      url = web ? String(web.webApp.url) : 'https://script.google.com/macros/s/' + depId + '/exec';
      if(!ATAJO_URL_RE.test(url)) throw new Error('Google no devolvió la dirección de la bandeja');
      settings.atajoDeploymentId = depId;
    }catch(e){
      // El proyecto guardado ya no sirve (se borró, es de otra cuenta o llegó al límite de
      // versiones de Google): se olvida y se crea uno nuevo, una sola vez.
      const inservible = !esDeCuenta(e) && (e.status === 404 || e.status === 403 || /limit/i.test(errorTexto(e)));
      if(nuevo || repetida || !inservible) throw e;
      logSecurityEvent('atajo_bandeja_error', 'Proyecto anterior inservible (' + e.status + '): se crea otro');
      settings.atajoScriptId = ''; settings.atajoDeploymentId = ''; settings.atajoLigada = false; saveSettingsLS();
      return instalarBandeja(token, mostrar, true);
    }
    settings.atajoUrl = url;
    settings.rendHash = ''; settings.atajoCuentasHash = '';
    // Si la dirección cambió, el botón del iPhone (que la lleva dentro) hay que copiarlo otra vez.
    const cambioUrl = ATAJO_URL_RE.test(urlAntes || '') && urlAntes !== url;
    if(cambioUrl && plataformaDetectada() === 'ios') setTimeout(()=>showToast('Tu bandeja tiene una dirección nueva: copia otra vez el enlace del paso 2 en tu atajo'), 3500);
    // 5) Prueba real. Si los permisos ya estaban aprobados responde enseguida; si no,
    // Google no la deja responder hasta que el usuario la autoriza (un toque más).
    avance('Comprobando que responde…');
    const responde = await bandejaResponde(2, url);
    settings.bandejaPorAutorizar = !responde; saveSettingsLS();
    if(responde) bandejaVersionVista = Number(responde.version) || 1;
    // Responder no basta: al actualizar, Google la deja andar sin el permiso nuevo.
    intentosAutorizar = 0; leerPermisoBandeja(responde);
    return { url, autorizar: faltaAutorizar() };
  }
  async function bandejaResponde(intentos, url){ // con url: recién publicada (debe contestar ya la versión nueva)
    let viejas = 0;
    for(let i = 0; i < intentos; i++){
      if(i || viejas) await espera(2500);
      try{
        const j = await llamarBandeja({ accion: 'leer' }, url);
        if(j && (!url || Number(j.version) >= BANDEJA_VERSION)) return j;
        if(j && ++viejas < 8) i--; // Google todavía sirve la versión anterior: se espera un poco más
      }
      catch(e){ falloInstalacion = { paso: 'Comprobando que responde', estado: 0, mensaje: errorTexto(e).slice(0, 300) }; }
    }
    return null;
  }

  // Abre la bandeja en el navegador: Google muestra la pantalla de permisos y, al
  // aceptar, la bandeja crea su activador de medianoche. Al volver, Reckly comprueba sola.
  // Google solo deja autorizar a la cuenta dueña: con el selector no entra con otra.
  function urlAutorizacion(){
    const u = (permisoBandeja && permisoBandeja.url) || settings.atajoUrl;
    return /^https:\/\/accounts\./.test(u) ? u : conSelectorDeCuenta(u);
  }
  function abrirAutorizacionBandeja(idTexto){
    if(!ATAJO_URL_RE.test(settings.atajoUrl || '')) return;
    const txt = document.getElementById(idTexto || 'atajoAutoEstado');
    // Con el permiso a medias, si el enlace no llegó o ya se intentó dos veces sin éxito, se
    // reinician los permisos para que Google los pida todos desde cero.
    if(permisoBandeja && (!permisoBandeja.url || intentosAutorizar >= 2)){ reiniciarPermisos(txt); return; }
    intentosAutorizar++;
    window.open(urlAutorizacion(), '_blank', 'noopener');
    txt.textContent = 'Elige la misma cuenta con la que conectaste Reckly, marca todas las casillas (o "Seleccionar todo") y toca "Continuar" o "Permitir". Si sale "Google no verificó esta app", toca "Configuración avanzada" › "Ir a Reckly" (es normal: la bandeja es tuya). Luego vuelve a Reckly.';
    vigilarAutorizacion();
  }
  async function reiniciarPermisos(txt){
    if(!confirm('Google sigue sin dar el permiso. ¿Reiniciar los permisos de tu bandeja?\n\nNo se borra nada. Después tocas "Autorizar en Google" y apruebas todo de una vez; hasta entonces los botones rápidos no responden.')) return;
    txt.textContent = 'Reiniciando los permisos…';
    try{
      await llamarBandeja({ accion: 'renovarPermisos' });
      permisoBandeja = null; intentosAutorizar = 0;
      settings.bandejaPorAutorizar = true; saveSettingsLS();
      pintarAutorizacion(false);
      txt.textContent = 'Listo. Ahora toca "🔑 Autorizar en Google" y aprueba todos los permisos.';
    }catch(e){
      logSecurityEvent('atajo_bandeja_error', 'permisos: ' + errorTexto(e));
      txt.textContent = 'No se pudo reiniciar desde aquí. Entra a myaccount.google.com/connections, abre "Reckly · Bandeja de botones rápidos", toca "Eliminar todas las conexiones" y vuelve a tocar "Autorizar en Google".';
    }
  }
  // De vuelta de Google se comprueba sola: al volver a la app y, por si el teléfono no avisa el
  // regreso (pasa en iPhone), cada 6 segundos durante unos minutos.
  let vigilante = null, revisandoAutorizacion = false;
  function vigilarAutorizacion(){
    clearInterval(vigilante);
    let n = 0;
    vigilante = setInterval(()=>{
      if(++n > 50 || !faltaAutorizar()){ clearInterval(vigilante); return; }
      if(document.visibilityState === 'visible') revisarAutorizacion(1);
    }, 6000);
  }
  async function revisarAutorizacion(intentos){
    if(revisandoAutorizacion) return false;
    revisandoAutorizacion = true;
    let ok = false;
    try{ ok = await comprobarAutorizacionBandeja(intentos); }
    finally{ revisandoAutorizacion = false; }
    if(ok) clearInterval(vigilante);
    if(ok || intentos > 1) pintarAutorizacion(ok);
    return ok;
  }
  function pintarAutorizacion(ok){
    const sigue = permisoBandeja ? 'Google todavía no da el permiso. Toca "Autorizar en Google" otra vez y revisa que todas las casillas queden marcadas.'
      : 'Tu bandeja todavía no responde. Si ya autorizaste, espera unos segundos y toca "Autorizar en Google" otra vez.';
    const abierta = id=>document.getElementById(id).classList.contains('show');
    renderAtajoEstado();
    pintarPillAtajo(); pintarPillAvisos();
    if(abierta('overlayAtajo')) document.getElementById('atajoAutoEstado').textContent = ok ? '✅ Bandeja autorizada y funcionando.' : sigue;
    if(abierta('overlayInicio') && document.getElementById('inicioPaso').textContent === 'autorizar'){
      if(ok) pintarInicio('listo', '✅ Todo listo: tus botones rápidos y los intereses de cada noche están activos.');
      else document.getElementById('inicioProgreso').textContent = sigue;
    }
    if(abierta('overlayAvisos')){ renderAvisos(); if(!ok && estadoAvisos() === 'autorizar') document.getElementById('avisosEstado').textContent = '⚠️ ' + sigue; }
    if(ok) showToast('✅ Permisos listos');
  }

  // ---------- Configuración inicial (al conectar Google Drive por primera vez) ----------
  // Crea la bandeja sola con el permiso que se acaba de conceder y guía lo único que
  // Google obliga a hacer a mano: el interruptor de la API (si está apagado) y aprobar
  // los permisos de la propia bandeja.
  function pintarInicio(paso, texto){
    const est = document.getElementById('inicioEstado');
    const acc = document.getElementById('btnInicioAccion');
    const sec = document.getElementById('btnInicioSecundario');
    const cerrar = document.getElementById('closeInicio');
    document.getElementById('inicioProgreso').textContent = '';
    est.className = 'atajo-estado' + (paso === 'listo' ? ' on' : '');
    est.textContent = texto;
    acc.style.display = sec.style.display = 'none';
    acc.disabled = false;
    if(paso === 'api'){
      acc.textContent = '1. Abrir el interruptor de Google'; acc.style.display = 'flex'; acc.dataset.accion = 'api';
      sec.textContent = '2. Ya lo activé, continuar'; sec.style.display = 'flex'; sec.dataset.accion = 'continuar';
    } else if(paso === 'continuar'){
      // De vuelta del interruptor: un solo toque crea la bandeja y abre su ventana de permisos.
      acc.textContent = 'Continuar'; acc.style.display = 'flex'; acc.dataset.accion = 'continuar';
      sec.textContent = 'Abrir el interruptor otra vez'; sec.style.display = 'flex'; sec.dataset.accion = 'api';
    } else if(paso === 'autorizar'){
      acc.textContent = '🔑 Autorizar en Google'; acc.style.display = 'flex'; acc.dataset.accion = 'autorizar';
    } else if(paso === 'listo'){
      acc.textContent = '⚡ Poner el botón en mi teléfono'; acc.style.display = 'flex'; acc.dataset.accion = 'atajo';
      if(estadoAvisos() !== 'activo'){ sec.textContent = '🔔 Activar notificaciones'; sec.style.display = 'flex'; sec.dataset.accion = 'avisos'; }
    } else if(paso === 'error'){
      acc.textContent = 'Intentar de nuevo'; acc.style.display = 'flex'; acc.dataset.accion = 'reintentar';
      sec.textContent = '📋 Copiar detalle del error'; sec.style.display = 'flex'; sec.dataset.accion = 'detalle';
    } else if(paso === 'permiso'){
      acc.textContent = '🔑 Dar el permiso'; acc.style.display = 'flex'; acc.dataset.accion = 'reintentar';
    }
    cerrar.textContent = paso === 'listo' ? 'Listo' : 'Más tarde';
    document.getElementById('inicioPaso').textContent = paso;
  }
  // ventana: una ventana abierta de antemano dentro del toque del usuario (el navegador
  // no deja abrirla después de esperar). Cuando la bandeja está lista se lleva ahí a la
  // pantalla de permisos de Google, sin otro toque. Si no se pudo abrir, queda el botón.
  function cerrarVentana(v){ try{ if(v && !v.closed) v.close(); }catch(e){} }
  function instalarInicio(tokenP, ventana){
    pintarInicio('instalando', 'Preparando tus botones rápidos y los intereses de cada noche…');
    const prog = document.getElementById('inicioProgreso');
    return tokenP.then(token=> instalarBandeja(token, txt=>{ prog.textContent = txt; }))
      .then(res=>{
        logSecurityEvent('atajo_configurado', 'Bandeja instalada al conectar Google' + (res.autorizar ? ' (falta autorizar)' : ''));
        renderAtajoEstado();
        if(res.autorizar){
          let abierta = false;
          try{
            if(ventana && !ventana.closed && ATAJO_URL_RE.test(settings.atajoUrl || '')){ ventana.location.href = urlAutorizacion(); intentosAutorizar++; abierta = true; vigilarAutorizacion(); }
          }catch(e){}
          if(abierta){
            pintarInicio('autorizar', 'Se abrió la ventana de Google: elige tu cuenta, marca todas las casillas y toca \"Continuar\". Si sale \"Google no verificó esta app\", toca \"Configuración avanzada\" › \"Ir a Reckly\" (es normal: la bandeja es tuya). Luego vuelve a Reckly. Si no la ves, toca el botón.');
          } else {
            cerrarVentana(ventana);
            pintarInicio('autorizar', 'Falta un último toque: Google pide que apruebes los permisos de tu bandeja (escribir los intereses en tu hoja, ejecutarse sola cada día y enviar tus notificaciones). Es una sola vez.');
          }
        } else {
          cerrarVentana(ventana);
          pintarInicio('listo', '✅ Todo listo: tus botones rápidos y los intereses de cada noche están activos.');
          importarBandeja({ forzar: true, silencioso: true });
        }
      })
      .catch(e=>{
        cerrarVentana(ventana);
        const x = explicarErrorInstalacion(e);
        logSecurityEvent('atajo_bandeja_error', 'Instalación inicial: ' + errorTexto(e));
        if(x.tipo === 'usuario') pintarInicio('api', interruptorAbierto()
          ? 'Google dice que el interruptor sigue apagado en la cuenta de Reckly. Ábrelo otra vez, elige la MISMA cuenta con la que conectaste Reckly y revisa que quede encendido. Si ya lo está, espera unos minutos y toca "continuar".'
          : 'Falta encender un interruptor de Google (una sola vez por cuenta): "API de Google Apps Script". Ábrelo abajo, elige la MISMA cuenta con la que conectaste Reckly, enciéndelo y vuelve aquí.');
        else if(x.tipo === 'cuenta' || x.tipo === 'permiso') pintarInicio('permiso', x.texto);
        else pintarInicio('error', x.tipo === 'cloud'
          ? 'Falta activar "Apps Script API" en el proyecto de Google Cloud de Reckly (lo hace una sola vez el dueño del proyecto). Puedes terminar después en Ajustes › ⚡.'
          : 'No se pudo preparar la bandeja: ' + x.texto + '. Puedes intentarlo de nuevo o terminar después en Ajustes › ⚡.');
      });
  }
  function configurarBandejaInicial(){
    toggleOverlay('overlayInicio', true);
    instalarInicio(pedirTokenScript());
  }
  document.getElementById('btnInicioAccion').onclick = e=>{
    const a = e.currentTarget.dataset.accion;
    if(a === 'api'){ abrirInterruptorApi(); return; }
    if(a === 'continuar'){ continuarInicio(); return; }
    if(a === 'reintentar'){ instalarInicio(pedirTokenScript()); return; }
    if(a === 'autorizar'){ abrirAutorizacionBandeja('inicioProgreso'); return; }
    if(a === 'atajo'){ toggleOverlay('overlayInicio', false); abrirAtajo(); }
  };
  // Crea la bandeja y, en el mismo toque, deja abierta la ventana donde Google pedirá
  // aprobarla. Si el permiso para crearla venció, hay que pedirlo primero (esa ventana de
  // Google usa el toque) y la aprobación queda con su botón, como antes.
  function continuarInicio(){
    if(tokenScript && tokenScript.vence > Date.now() + 60000){
      let v = null;
      // En Android esa ventana tapa a Reckly (y el sistema puede pausarla a mitad del proceso):
      // allí se crea la bandeja a la vista y después se toca "Autorizar en Google".
      if(plataformaDetectada() !== 'android') try{
        v = window.open('', '_blank');
        if(v){
          v.opener = null; // la página de Google no podrá tocar a Reckly
          try{ v.document.title = 'Reckly'; v.document.body.textContent = 'Preparando tu bandeja… En unos segundos aparece la ventana de Google para aprobarla.'; }catch(e){}
        }
      }catch(e){ v = null; }
      instalarInicio(Promise.resolve(tokenScript.token), v);
    } else {
      instalarInicio(pedirTokenScript());
    }
  }
  document.getElementById('btnInicioSecundario').onclick = e=>{
    const a = e.currentTarget.dataset.accion;
    if(a === 'api'){ abrirInterruptorApi(); return; }
    if(a === 'continuar'){ continuarInicio(); return; }
    if(a === 'detalle'){ copiarTexto(detalleFallo(), '📋 Detalle copiado'); return; }
    if(a === 'avisos'){ toggleOverlay('overlayInicio', false); abrirAvisos(); return; }
    // Reintentar tras un error: el permiso (si venció) se pide dentro del toque.
    instalarInicio(pedirTokenScript());
  };
  document.getElementById('closeInicio').onclick = ()=>{
    const paso = document.getElementById('inicioPaso').textContent;
    toggleOverlay('overlayInicio', false);
    if(paso !== 'listo') showToast('Puedes terminar cuando quieras en Ajustes › ⚡ Botones rápidos');
  };
  // ¿Ya está autorizada? Si responde, se quita el aviso y se envían los saldos de hoy.
  async function comprobarAutorizacionBandeja(intentos){
    if(!atajoConfigurado()) return false;
    let j = null;
    for(let i = 0; i < (intentos || 4); i++){ // Google tarda unos segundos en aplicar la autorización
      if(i) await espera(2500);
      j = await bandejaResponde(1);
      if(!j) continue;
      leerPermisoBandeja(j);
      if(!permisoBandeja) break;
    }
    if(!j) return false;
    bandejaVersionVista = Number(j.version) || 1;
    leerEstadoNocturno(j);
    if(settings.bandejaPorAutorizar){ settings.bandejaPorAutorizar = false; saveSettingsLS(); }
    pintarPillAtajo();
    if(permisoBandeja) return false;
    // Con todo aprobado: se envían los datos y, si los avisos están activos, uno de prueba.
    sincronizarCuentasBandeja(true).then(()=>sincronizarRendBandeja(true)).then(()=>sincronizarAvisos(true))
      .then(enviado=>{ if(enviado) return enviarPrueba(); }).catch(falloAvisos);
    return true;
  }
  // Al abrir: si Android cerró Reckly mientras se encendía el interruptor, se retoma.
  function retomarInicio(){
    if(!interruptorAbierto() || atajoConfigurado() || !settings.syncActivo) return;
    toggleOverlay('overlayInicio', true);
    pintarInicio('continuar', '¿Ya encendiste el interruptor de Google? Toca "Continuar" para crear tu bandeja.');
  }

  document.getElementById('btnAtajoAuto').onclick = ()=>{
    // Bandeja publicada pero sin autorizar: el botón es "Autorizar en Google".
    if(faltaAutorizar() && atajoConfigurado()){ abrirAutorizacionBandeja(); return; }
    // El permiso se pide dentro del toque (si no, el navegador bloquea la ventana de Google).
    const tokenP = pedirTokenScript();
    const btn = document.getElementById('btnAtajoAuto');
    const estado = document.getElementById('atajoAutoEstado');
    const ayuda = document.getElementById('atajoAutoAyuda');
    btn.disabled = true;
    ayuda.style.display = 'none';
    estado.textContent = 'Esperando el permiso de Google…';
    tokenP.then(token=> instalarBandeja(token, txt=>{ estado.textContent = txt; }))
      .then(res=>{
        if(res && res.autorizar){
          logSecurityEvent('atajo_configurado', 'Bandeja publicada, falta autorizar');
          renderAtajoEstado();
          estado.textContent = 'Falta un último paso: toca "🔑 Autorizar en Google".';
          return;
        }
        estado.textContent = '✅ Bandeja creada y funcionando.';
        logSecurityEvent('atajo_configurado', 'Bandeja instalada automáticamente');
        renderAtajoEstado();
        importarBandeja({ forzar: true, silencioso: true });
        sincronizarCuentasBandeja(true);
        showToast('✅ Bandeja lista. Sigue con el paso 2');
        setTimeout(()=>{ const pt = document.querySelector(plataformaActual === 'android' ? '#panelAndroid' : '#panelIos'); if(pt) pt.scrollIntoView({behavior:'smooth', block:'start'}); }, 300);
      })
      .catch(e=>{
        const x = explicarErrorInstalacion(e);
        estado.textContent = '';
        ayuda.style.display = 'block';
        // Si falta activar la API, se abre sola la ayuda con los dos botones.
        if(x.tipo === 'usuario' || x.tipo === 'cloud') document.getElementById('detallesApi').open = true;
        document.getElementById('atajoAutoAyudaTexto').textContent = x.texto;
        logSecurityEvent('atajo_bandeja_error', 'Instalación: ' + errorTexto(e));
      })
      .finally(()=>{ btn.disabled = false; });
  };
  document.getElementById('btnActivarApiUsuario').onclick = abrirInterruptorApi;
  document.getElementById('btnDetalleBandeja').onclick = ()=> copiarTexto(detalleFallo(), '📋 Detalle copiado');
  document.getElementById('btnActivarApiCloud').onclick = ()=> window.open(URL_API_CLOUD, '_blank', 'noopener');

  // ---------- Movimientos del registro rápido (bandeja del iPhone y cola de Android) ----------
  // Las tarjetas de crédito viajan en la misma lista que las cuentas, con el prefijo "TC: ":
  //   Egreso en "TC: tarjeta"  → compra (cat = categoría)
  //   Ingreso en "TC: tarjeta" → pago de la tarjeta (cat = cuenta de la que sale el dinero)
  // Así funciona con cualquier bandeja ya instalada. rapido.js usa el mismo prefijo.
  const claveTarjetaRapido = nombre => ('TC: ' + nombre).trim().slice(0, 60);
  function nombresRapido(){
    const l = data.cuentas.map(c=>c.nombre);
    if(settings.tcActivado) data.tarjetas.forEach(x=>{ const k = claveTarjetaRapido(x.nombre); if(!l.includes(k)) l.push(k); });
    return l.slice(0, 200);
  }
  // Valida y agrega un movimiento. Devuelve { ok, descartar, falta, cuenta, tarjeta }:
  // ok = agregado ahora; descartar = dañado o ya importado; falta = nombre que no existe (se queda en espera).
  function agregarDesdeRapido(r, movId){
    if([data.movimientos, data.movimientosTC].some(l=>l.some(m=>m.id === movId))) return { descartar: true };
    const tipo = r.tipo === 'Ingreso' || r.tipo === 'Egreso' ? r.tipo : '';
    const monto = safePositiveAmount(r.monto);
    if(!tipo || !monto) return { descartar: true };
    const buscar = (lista, nombre, clave)=> lista.find(x=>clave(x) === nombre) || lista.find(x=>clave(x).toLowerCase() === nombre.toLowerCase());
    const nombre = cleanText(String(r.cuenta || ''), 60);
    if(!nombre) return { descartar: true };
    let fecha = safeDate(r.fecha);
    if(new Date(fecha).getTime() > Date.now() + 60000) fecha = new Date().toISOString();
    const fechaLabel = new Date(fecha).toLocaleDateString('es-CO', {day:'2-digit', month:'short'});
    const desc = cleanText(String(r.desc || '')), cat = cleanText(String(r.cat || ''), 60);
    const cuenta = buscar(data.cuentas, nombre, c=>c.nombre);
    if(cuenta){
      const m = { id: movId, tipo, cuenta: cuenta.nombre, monto, descripcion: desc, categoria: categoriaValida(tipo, cat), groupId: null, fecha, fechaLabel };
      data.movimientos.push(m);
      encolarMovimientoSheet(m);
      return { ok: true, cuenta: cuenta.nombre };
    }
    const tj = buscar(data.tarjetas, nombre, x=>claveTarjetaRapido(x.nombre));
    if(!tj) return { falta: nombre };
    const base = { id: movId, tarjeta: tj.nombre, monto, descripcion: desc, groupId: null, fecha, fechaLabel, cuotas: 1, ea: 0, manejo: false, compras: [] };
    if(tipo === 'Egreso'){
      const m = Object.assign(base, { tipo: 'Compra', categoria: categoriaValida('Egreso', cat), cuentaRelacionada: null });
      data.movimientosTC.push(m);
      encolarMovimientoTCSheet(m);
      return { ok: true, tarjeta: tj.nombre };
    }
    // Pago: libera cupo en la tarjeta y sale de la cuenta, ligados como un pago hecho en Reckly.
    const origen = cat ? buscar(data.cuentas, cat, c=>c.nombre) : null;
    if(!origen){
      if(cat) return { falta: cat };
      // Sin cuenta de origen (atajos antiguos hechos a mano): solo libera el cupo.
      const m = Object.assign(base, { tipo: 'Pago', categoria: '', cuentaRelacionada: null });
      data.movimientosTC.push(m);
      encolarMovimientoTCSheet(m);
      return { ok: true, tarjeta: tj.nombre };
    }
    const grupo = (movId + 'g').slice(0, 40);
    const eg = { id: (movId + 'c').slice(0, 40), tipo: 'Egreso', cuenta: origen.nombre, monto, descripcion: ('Pago tarjeta ' + tj.nombre + (desc ? ' · ' + desc : '')).slice(0, 200),
      categoria: '', groupId: grupo, fecha, fechaLabel };
    const pg = Object.assign(base, { tipo: 'Pago', categoria: '', cuentaRelacionada: origen.nombre, groupId: grupo });
    data.movimientos.push(eg);
    data.movimientosTC.push(pg);
    encolarMovimientoSheet(eg);
    encolarMovimientoTCSheet(pg);
    return { ok: true, cuenta: origen.nombre, tarjeta: tj.nombre };
  }
  // Avisos si algo quedó por debajo de cero (se registra igual: el gasto ya ocurrió).
  function avisosRapido(hechos){
    const unicos = k => [...new Set(hechos.map(x=>x[k]).filter(Boolean))];
    const avisos = [];
    const neg = unicos('cuenta').filter(n=>saldoCuenta(n) < 0), sin = unicos('tarjeta').filter(n=>cupoDisponible(n) < 0);
    if(neg.length) avisos.push('quedó saldo negativo en ' + neg.join(', '));
    if(sin.length) avisos.push('se pasó del cupo de ' + sin.join(', '));
    return avisos;
  }

  let bandejaEnCurso = false;
  let bandejaUltima = 0;
  async function importarBandeja(opciones){
    const o = opciones || {};
    if(!atajoConfigurado()) return null;
    // Con la app bloqueada no se importa ni se muestra nada: se hace al desbloquear.
    if(bloqueada){ cuandoDesbloqueada('bandeja', ()=>importarBandeja({forzar:true, silencioso:true})); return null; }
    if(bandejaEnCurso) return null;
    if(!o.forzar && Date.now() - bandejaUltima < 15000) return null;
    bandejaEnCurso = true;
    bandejaUltima = Date.now();
    try{
      const j = await llamarBandeja({accion:'leer'});
      bandejaVersionVista = Number(j.version) || 1;
      leerPermisoBandeja(j);
      if(bandejaVersionVista < BANDEJA_VERSION && !avisoVersionBandeja){
        avisoVersionBandeja = true;
        setTimeout(()=>showToast('⚡ Tu bandeja tiene una mejora: entra a Ajustes › ⚡ Botones rápidos y toca "Actualizar mi bandeja"'), 2600);
      }
      if(settings.bandejaPorAutorizar){ settings.bandejaPorAutorizar = false; saveSettingsLS(); }
      pintarPillAtajo(); pintarPillAvisos();
      if(permisoBandeja && !avisoAutorizarBandeja){
        avisoAutorizarBandeja = true;
        setTimeout(()=>showToast('🔔 Falta un permiso de Google para que te lleguen los avisos: entra a Ajustes › Notificaciones'), 2600);
      }
      leerEstadoNocturno(j);
      if(bandejaVersionVista >= 3) sincronizarCuentasBandeja(false).then(()=>sincronizarRendBandeja(false)).then(()=>sincronizarAvisos(false, j.avisos)).catch(falloAvisos);
      const lista = Array.isArray(j.movimientos) ? j.movimientos.slice(0, 500) : [];
      const procesados = [];
      const sinCuenta = new Set();
      const nuevos = [];
      lista.forEach(r=>{
        if(!r || typeof r !== 'object') return;
        const id = String(r.id || '');
        if(!ATAJO_ID_RE.test(id)) return;
        // Id corto y estable (≤ 40 caracteres, el máximo que conserva sanitizeData):
        // evita importar dos veces el mismo movimiento si la confirmación falla.
        const movId = ('a' + id.replace(/-/g,'')).slice(0, 40);
        const x = agregarDesdeRapido(r, movId);
        if(x.falta){ sinCuenta.add(x.falta); return; } // se queda en la bandeja
        if(x.ok) nuevos.push(x);
        procesados.push(id);
      });
      if(nuevos.length){
        save();
        render();
        programarSync();
      }
      if(procesados.length){
        try{ await llamarBandeja({accion:'confirmar', ids: procesados}); }
        catch(e){ logSecurityEvent('atajo_bandeja_error', 'confirmar: '+errorTexto(e)); }
      }
      const avisos = [];
      if(nuevos.length){
        avisos.push('⚡ ' + nuevos.length + ' movimiento(s) del atajo importados');
        avisos.push(...avisosRapido(nuevos));
      }
      if(sinCuenta.size) avisos.push('hay movimientos del atajo para una cuenta o tarjeta que no existe (' + [...sinCuenta].join(', ') + '): crea o renombra la cuenta y toca 🔄');
      if(avisos.length) showToast(avisos.join(' · '));
      if(nuevos.length) logSecurityEvent('atajo_importado', nuevos.length + ' movimiento(s)');
      return { nuevos: nuevos.length, sinCuenta: [...sinCuenta] };
    }catch(e){
      logSecurityEvent('atajo_bandeja_error', errorTexto(e));
      // Publicada pero sin autorizar: se recuerda una vez por sesión dónde terminarla.
      if(settings.bandejaPorAutorizar && !avisoAutorizarBandeja){
        avisoAutorizarBandeja = true;
        setTimeout(()=>showToast('⚡ Falta autorizar tu bandeja: Ajustes › ⚡ › "Autorizar en Google"'), 2600);
      }
      if(!o.silencioso) throw e;
      return null;
    }finally{
      bandejaEnCurso = false;
    }
  }

  // Al volver a Reckly (por ejemplo después de usar el atajo) se revisa la bandeja.
  document.addEventListener('visibilitychange', ()=>{
    if(document.visibilityState !== 'visible') return;
    // De vuelta de autorizar la bandeja en Google: se comprueba sola.
    const abiertaConTexto = [['overlayAtajo', 'atajoAutoEstado'], ['overlayAvisos', 'avisosEstado']].find(x=>document.getElementById(x[0]).classList.contains('show'));
    if(faltaAutorizar() && atajoConfigurado() && abiertaConTexto){
      if(intentosAutorizar || settings.bandejaPorAutorizar) document.getElementById(abiertaConTexto[1]).textContent = 'Comprobando…';
      setTimeout(()=>revisarAutorizacion(4), 1200);
      return;
    }
    // Lo mismo desde la configuración inicial.
    if(document.getElementById('overlayInicio').classList.contains('show')){
      const paso = document.getElementById('inicioPaso').textContent;
      if(paso === 'autorizar' && faltaAutorizar()){
        document.getElementById('inicioProgreso').textContent = 'Comprobando…';
        setTimeout(()=>revisarAutorizacion(4), 1200);
        return;
      }
      // De vuelta del interruptor de la API: queda un solo botón, Continuar, que crea la
      // bandeja y abre de una vez la ventana de Google para aprobarla.
      if(paso === 'api'){
        pintarInicio('continuar', '¿Ya encendiste el interruptor? Toca \"Continuar\": Reckly crea tu bandeja y abre la ventana de Google para aprobarla (es el último paso).');
        return;
      }
    }
    importarBandeja({silencioso:true});
  });

  // ---------- Cuentas compartidas con los atajos ----------
  // Los atajos (iPhone y Android) piden la lista de cuentas a la bandeja, así no hay
  // que escribirlas a mano ni rehacer el atajo cuando se crea o renombra una cuenta.
  let bandejaVersionVista = 0;
  let cuentasSyncTimer = null;
  function hashTexto(s){
    let h = 5381;
    for(let i=0;i<s.length;i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }
  async function sincronizarCuentasBandeja(forzar){
    if(!atajoConfigurado() || bloqueada) return false;
    const nombres = nombresRapido(); // cuentas y, si están activas, tarjetas de crédito
    const h = hashTexto(nombres.join('\n'));
    if(!forzar && h === settings.atajoCuentasHash) return true;
    try{
      await llamarBandeja({accion:'guardarCuentas', cuentas: nombres});
      settings.atajoCuentasHash = h;
      saveSettingsLS();
      return true;
    }catch(e){
      logSecurityEvent('atajo_bandeja_error', 'guardarCuentas: ' + errorTexto(e));
      return false;
    }
  }
  // Se llama después de cada render: solo envía algo si la lista de cuentas cambió.
  function programarSyncCuentas(){
    if(!atajoConfigurado() || bandejaVersionVista < 3) return;
    clearTimeout(cuentasSyncTimer);
    cuentasSyncTimer = setTimeout(async ()=>{ await sincronizarCuentasBandeja(false); sincronizarRendBandeja(false); }, 1500);
  }

  // ---------- Intereses de cada noche ----------
  // La bandeja (en la cuenta de Google del usuario) tiene un activador que corre cada
  // medianoche: suma el interés del día a las cuentas con rendimiento y lo anota en la
  // hoja (Saldos y Resumen), aunque Reckly esté cerrada. Para eso Reckly le envía el
  // saldo, la tasa y la columna de cada cuenta cada vez que cambian. Al abrir Reckly, la
  // app hace el mismo cálculo (misma fórmula y redondeo) y vuelve a enviar su estado.
  // Es automático: no hay nada que activar aparte de la bandeja de ⚡ Botones rápidos.
  const TZ_RE = /^[A-Za-z][A-Za-z0-9_+\/-]{1,59}$/;
  let bandejaNocturnoVista = false;  // el código instalado incluye la parte nocturna
  let bandejaRendInfo = null;        // { activo, ultimo:{dia, interes, error} }
  function leerEstadoNocturno(j){
    bandejaNocturnoVista = !!(j && j.nocturno);
    bandejaRendInfo = j && j.rend && typeof j.rend === 'object' ? j.rend : null;
  }
  function zonaHoraria(){
    let tz = '';
    try{ tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; }catch(e){}
    return TZ_RE.test(tz) ? tz : 'America/Bogota';
  }
  function nocturnoListo(){
    return atajoConfigurado() && bandejaNocturnoVista && bandejaVersionVista >= 6
      && !!settings.syncActivo && SHEET_ID_RE.test(settings.sheetId || '');
  }
  function estadoRend(){
    if(accrueInterest()) render(); // el estado siempre sale con los intereses de hoy ya sumados
    const bancos = [...new Set(data.cuentas.map(c=>claveBanco(c.rendimiento)).filter(Boolean))];
    return {
      sheetId: settings.sheetId, tz: zonaHoraria(), dia: dayKey(new Date()),
      cuentas: data.cuentas.slice(0, 200).map(c=>({
        n: c.nombre,
        c: hasOwn(settings.columnMap, c.nombre) ? settings.columnMap[c.nombre] : 0,
        s: redondear2(saldoCuenta(c.nombre)),
        t: !!c.incluirTotal,
        e: c.rendimiento ? Number(c.rendimiento.ea) || 0 : 0,
        // Frecuencia de abono (bandeja v8): f = frecuencia, d = día, k = ancla,
        // p = interés ganado sin abonar, x = día del próximo abono.
        f: c.rendimiento ? c.rendimiento.frec : 'diaria',
        d: c.rendimiento ? c.rendimiento.dia : 1,
        k: c.rendimiento ? (c.rendimiento.ancla || '') : '',
        p: Math.round((c.rendPend || 0) * 1e6) / 1e6,
        x: DIA_RE.test(c.rendProx || '') ? c.rendProx : '',
        // Retención (bandeja v9). v11: g = parte ya gravada de p, a = automática, b = número del
        // banco (no su nombre). Una bandeja anterior no conoce el tope: recibe lo que toca hoy.
        r: c.rendimiento && (bandejaVersionVista >= 11 || retieneHoy(c)) ? Number(c.rendimiento.ret) || 0 : 0,
        g: Math.round((c.rendGrav || 0) * 1e6) / 1e6,
        a: c.rendimiento && c.rendimiento.auto ? 1 : 0,
        b: bancos.indexOf(claveBanco(c.rendimiento)) + 1
      }))
    };
  }
  async function sincronizarRendBandeja(forzar){
    if(!nocturnoListo() || bloqueada) return false;
    const estado = estadoRend();
    const h = hashTexto(JSON.stringify(estado));
    if(!forzar && h === settings.rendHash) return true;
    try{
      await llamarBandeja(Object.assign({accion:'guardarRend'}, estado));
      settings.rendHash = h;
      saveSettingsLS();
      if(bandejaRendInfo) bandejaRendInfo.activo = true; else bandejaRendInfo = { activo: true, ultimo: null };
      return true;
    }catch(e){
      logSecurityEvent('atajo_bandeja_error', 'guardarRend: ' + errorTexto(e));
      return false;
    }
  }
  function fechaCorta(dia){
    const x = String(dia || '').split('-').map(Number);
    return x.length === 3 ? new Date(x[0], x[1] - 1, x[2]).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }) : '';
  }
  // Línea de estado de los intereses de cada noche en ⚡ Botones rápidos ('' = nada que decir).
  function textoNocturno(){
    if(!nocturnoListo() || !data.cuentas.some(c=>c.rendimiento)) return '';
    const u = bandejaRendInfo && bandejaRendInfo.ultimo;
    if(u && u.error) return '⚠️ La noche del ' + fechaCorta(u.dia) + ' no se pudieron sumar los intereses en tu hoja: ' + cleanText(String(u.error), 160);
    if(u && u.dia) return '🌙 Intereses en tu hoja al día: ' + fechaCorta(u.dia) + (u.interes > 0 ? ' (+' + fmt(u.interes) + ')' : '') + '.';
    return '🌙 Cada medianoche se sumarán los intereses de tus cuentas en tu hoja.';
  }
  // ---------- App de Reckly para Android (widget y Ajustes rápidos) ----------
  // La app de Android (com.reckly.app) abre esta misma página. Al arrancar, Android la
  // marca con document.referrer = "android-app://com.reckly.app/"; se recuerda en el
  // teléfono para mostrar los botones que piden al sistema agregar el widget o el mosaico
  // (enlaces reckly://agregar/…, que solo abre esa app).
  const APP_ANDROID_KEY = 'reckly-app-android';
  const APP_ANDROID_PAQUETE = 'com.reckly.app';
  (function(){
    try{
      if(!String(document.referrer || '').startsWith('android-app://' + APP_ANDROID_PAQUETE)) return;
      const q = new URLSearchParams(location.search), v = q.get('apk');
      localStorage.setItem(APP_ANDROID_KEY, /^\d{1,4}$/.test(v || '') ? v : (localStorage.getItem(APP_ANDROID_KEY) || '1'));
      if(v !== null){ q.delete('apk'); history.replaceState({}, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash); }
    }catch(e){}
  })();
  const versionAppAndroid = ()=>{ try{ return Number(localStorage.getItem(APP_ANDROID_KEY)) || 0; }catch(e){ return 0; } };
  const enAppAndroid = ()=> versionAppAndroid() > 0;
  const APK_AJUSTES = 7; // desde esta versión, la app sabe abrir los ajustes de notificaciones
  function enlaceAgregar(que){
    return 'intent://agregar/' + que + '#Intent;scheme=reckly;package=' + APP_ANDROID_PAQUETE + ';end';
  }
  // ---------- Botón rápido de Android (rapido.html dentro de la app instalada) ----------
  // El formulario rápido deja los movimientos en una cola del mismo teléfono; aquí se
  // validan igual que los de la bandeja y se agregan. Los de una cuenta que no existe se
  // quedan en la cola hasta que la cuenta exista.
  const COLA_RAPIDO_KEY = 'reckly-rapido-cola';
  const RAPIDO_ID_RE = /^[a-f0-9-]{8,40}$/;
  function importarRapidoLocal(){
    if(bloqueada){ cuandoDesbloqueada('rapidoLocal', importarRapidoLocal); return; }
    let lista = readJson(localStorage.getItem(COLA_RAPIDO_KEY));
    if(!Array.isArray(lista) || !lista.length) return;
    lista = lista.slice(0, 100);
    const quedan = [], nuevos = [], sinCuenta = new Set();
    lista.forEach(r=>{
      if(!r || typeof r !== 'object') return;
      const id = String(r.id || '').toLowerCase();
      if(!RAPIDO_ID_RE.test(id)) return;
      const movId = ('r' + id.replace(/-/g, '')).slice(0, 40);
      const x = agregarDesdeRapido(r, movId);
      if(x.falta){ sinCuenta.add(x.falta); quedan.push(r); return; }
      if(x.ok) nuevos.push(x);
    });
    if(nuevos.length){
      save();
      render();
      programarSync();
      logSecurityEvent('rapido_importado', nuevos.length + ' movimiento(s)');
    }
    try{
      if(quedan.length) localStorage.setItem(COLA_RAPIDO_KEY, JSON.stringify(quedan));
      else localStorage.removeItem(COLA_RAPIDO_KEY);
    }catch(e){}
    const avisos = [];
    if(nuevos.length){
      avisos.push(nuevos.length === 1 ? '⚡ Movimiento del botón rápido agregado' : '⚡ ' + nuevos.length + ' movimientos del botón rápido agregados');
      avisos.push(...avisosRapido(nuevos));
    }
    if(sinCuenta.size) avisos.push('hay movimientos del botón rápido para una cuenta o tarjeta que no existe (' + [...sinCuenta].join(', ') + ')');
    if(avisos.length) showToast(avisos.join(' · '));
  }
  document.addEventListener('visibilitychange', ()=>{ if(document.visibilityState === 'visible') importarRapidoLocal(); });
  // Si el formulario rápido se usó en otra pestaña con Reckly abierta.
  window.addEventListener('storage', e=>{ if(e.key === COLA_RAPIDO_KEY && e.newValue) importarRapidoLocal(); });

  // ---------- Accesos directos del ícono (Android) y ?nuevo= ----------
  // manifest.json declara "Registrar egreso" / "Registrar ingreso"; abren Reckly con
  // el formulario listo. Solo se acepta exactamente "egreso" o "ingreso".
  function processNuevoMovimiento(){
    const p = new URLSearchParams(window.location.search);
    const v = p.get('nuevo');
    if(v === null) return;
    history.replaceState({}, '', window.location.pathname);
    if(v !== 'egreso' && v !== 'ingreso' && v !== 'compra') return;
    if(v === 'compra'){
      if(!settings.tcActivado || !data.tarjetas.length){ showToast('Primero activa y agrega una tarjeta de crédito'); return; }
      document.getElementById('btnAddMovTC').click();
      document.getElementById('tcTipoCompra').click();
      setTimeout(()=>{ try{ document.getElementById('inMovTCMonto').focus(); }catch(e){} }, 300);
      return;
    }
    if(!data.cuentas.length){ showToast('Primero agrega una cuenta'); return; }
    document.getElementById(v === 'egreso' ? 'tipoEgreso' : 'tipoIngreso').click();
    document.getElementById('btnAddMov').click();
    setTimeout(()=>{ try{ document.getElementById('inMovMonto').focus(); }catch(e){} }, 300);
  }

  // ---------- Android: app, widget y Ajustes rápidos ----------
  function renderInstalarAndroid(){
    const app = enAppAndroid();
    const num = document.getElementById('andNum1');
    num.textContent = app ? '✓' : 'A';
    num.classList.toggle('hecho', app);
    document.getElementById('andAppTxt').textContent = app
      ? 'Ya estás usando la app. Agrega el widget y el botón de Ajustes rápidos con un toque.'
      : 'El widget y el botón de Ajustes rápidos vienen dentro de la app. Tus datos y tu hoja siguen siendo los mismos.';
    document.getElementById('lnkDescargarApk').style.display = app ? 'none' : 'flex';
    document.getElementById('andApkNota').style.display = app ? 'none' : 'block';
    document.querySelectorAll('.solo-app-android').forEach(el=>{ el.style.display = app ? 'flex' : 'none'; });
  }
  document.getElementById('lnkAgregarWidget').href = enlaceAgregar('widget');
  document.getElementById('lnkWidgetRegistrar').href = enlaceAgregar('widget-registrar');
  document.getElementById('lnkWidgetPanel').href = enlaceAgregar('widget-panel');
  document.getElementById('lnkAgregarMosaico').href = enlaceAgregar('mosaico');
  document.getElementById('btnProbarRapidoAndroid').onclick = ()=>{ location.href = 'rapido.html?origen=prueba'; };
  // ---------- Pestañas iPhone / Android ----------
  function plataformaDetectada(){
    const ua = navigator.userAgent || '';
    if(/android/i.test(ua)) return 'android';
    return 'ios';
  }
  let plataformaActual = 'ios';
  function mostrarPlataforma(p){
    plataformaActual = p;
    // En Android los botones no necesitan la bandeja: su paso se guarda oculto. En iPhone vuelve a ser el paso 1.
    const paso1 = document.getElementById('paso1');
    const and = p === 'android';
    if(and){
      document.getElementById('andBandejaLugar').appendChild(paso1);
      // Al entrar se ve la tarjeta corta de la bandeja; el paso completo solo al tocar su botón.
      document.getElementById('andBandejaLugar').hidden = true;
      document.getElementById('andBandejaCard').hidden = false;
    } else document.getElementById('atajoEstado').after(paso1);
    document.getElementById('atajoEstado').style.display = and ? 'none' : '';
    document.getElementById('atajoIntro').textContent = and
      ? 'Registra un gasto o un ingreso con un widget o desde los Ajustes rápidos, sin buscar la app. No hace falta ninguna otra app.'
      : 'Registra un gasto o un ingreso en segundos desde el Centro de Control, un widget o la pantalla bloqueada, sin abrir Reckly.';
    if(and) renderInstalarAndroid();
    document.querySelectorAll('.plat-tab').forEach(b=>{
      const on = b.dataset.plat === p;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.getElementById('panelIos').style.display = p === 'ios' ? 'block' : 'none';
    document.getElementById('panelAndroid').style.display = p === 'android' ? 'block' : 'none';
  }
  document.querySelectorAll('.plat-tab').forEach(b=>{ b.onclick = ()=>mostrarPlataforma(b.dataset.plat); });

  // ---------- Pantalla de configuración del atajo ----------
  async function copiarTexto(texto, mensaje){
    try{ await navigator.clipboard.writeText(texto); showToast(mensaje); }
    catch(e){ showToast('No se pudo copiar, intenta de nuevo'); }
  }
  function renderAtajoEstado(){
    const est = document.getElementById('atajoEstado');
    const conectado = atajoConfigurado();
    const porAutorizar = conectado && faltaAutorizar();
    const listo = conectado && !porAutorizar;
    est.className = 'atajo-estado' + (listo ? ' on' : '');
    const noche = listo ? textoNocturno() : '';
    est.textContent = porAutorizar
      ? (settings.bandejaPorAutorizar ? '⚠️ Falta autorizar tu bandeja en Google (paso 1). Mientras tanto, los botones rápidos no funcionan.'
        : '⚠️ Falta aprobar un permiso en Google (paso 1). Tus botones funcionan, pero no te llegan las notificaciones.')
      : conectado
        ? '✅ Bandeja lista. Reckly la revisa cada vez que la abres.' + (noche ? '\n' + noche : '')
        : 'Empieza por el paso 1. Después solo te faltan los pasos 2 y 3.';
    est.style.whiteSpace = 'pre-line';
    const btnAuto = document.getElementById('btnAtajoAuto');
    const desactualizada = listo && bandejaVersionVista && bandejaVersionVista < BANDEJA_VERSION;
    btnAuto.textContent = !conectado ? '⚡ Activar mi bandeja'
      : porAutorizar ? '🔑 Autorizar en Google'
      : (desactualizada ? '🔄 Actualizar mi bandeja' : '✓ Bandeja activa · reinstalar');
    btnAuto.className = 'btn btn-ancho ' + (!listo || desactualizada ? 'primary' : 'ghost');
    // Con la bandeja ya activa, el paso 1 se compacta para que lo primero que se vea sea el paso 2.
    document.getElementById('paso1').classList.toggle('compacto', listo && !desactualizada);
    const num1 = document.getElementById('paso1Num');
    num1.textContent = listo ? '✓' : '1';
    num1.classList.toggle('hecho', listo);
    document.getElementById('atajoAutoEstado').textContent = '';
    document.getElementById('atajoAutoAyuda').style.display = 'none';
    document.getElementById('inAtajoUrl').value = settings.atajoUrl || '';
    document.querySelectorAll('.requiere-bandeja').forEach(el=>{ el.style.opacity = conectado ? '1' : '.55'; });
    document.getElementById('btnAtajoDesactivar').style.display = (settings.atajoUrl || settings.atajoClave) ? 'flex' : 'none';
    renderBandejaAndroid(conectado, porAutorizar, desactualizada, noche);
  }
  // Tarjeta de la bandeja en la pestaña Android: actualizar, autorizar o activar sin ir a la de iPhone.
  function renderBandejaAndroid(conectado, porAutorizar, desactualizada, noche){
    const card = document.getElementById('andBandejaCard');
    const txt = document.getElementById('andBandejaTexto');
    const btn = document.getElementById('btnAndBandeja');
    const titulo = document.getElementById('andBandejaTitulo');
    const pendiente = !conectado || porAutorizar || desactualizada;
    if(desactualizada){
      titulo.textContent = 'Actualiza tu bandeja';
      txt.textContent = 'Hay una versión nueva. Es un solo toque: no pierdes nada y tus botones siguen funcionando igual.';
      btn.textContent = '🔄 Actualizar mi bandeja';
    } else if(porAutorizar){
      titulo.textContent = 'Autoriza tu bandeja';
      txt.textContent = settings.bandejaPorAutorizar ? 'Falta un permiso en Google para que tu bandeja funcione.' : 'Falta aprobar un permiso en Google para que te lleguen las notificaciones.';
      btn.textContent = '🔑 Autorizar en Google';
    } else if(conectado){
      titulo.textContent = 'Bandeja activa';
      txt.textContent = 'Suma los intereses de tus cuentas cada noche en tu hoja, aunque no abras Reckly.' + (noche ? '\n' + noche : '');
      btn.textContent = 'Reinstalar bandeja';
    } else {
      titulo.textContent = 'Intereses automáticos (opcional)';
      txt.textContent = 'Activa tu bandeja para que los intereses de tus cuentas se sumen solos cada noche en tu hoja de Google, aunque no abras Reckly. Los botones rápidos de Android no la necesitan.';
      btn.textContent = '⚡ Activar mi bandeja';
    }
    txt.style.whiteSpace = 'pre-line';
    btn.className = 'btn btn-ancho ' + (pendiente && conectado ? 'primary' : 'ghost');
  }
  // Usa el mismo proceso del paso 1 y lo muestra aquí para ver el avance y las ayudas.
  document.getElementById('btnAndBandeja').onclick = ()=>{
    const lugar = document.getElementById('andBandejaLugar');
    lugar.hidden = false;
    document.getElementById('andBandejaCard').hidden = true;
    document.getElementById('paso1').classList.remove('compacto');
    document.getElementById('btnAtajoAuto').click();
  };
  function abrirAtajo(){
    toggleOverlay('overlaySettings', false);
    renderAtajoEstado();
    mostrarPlataforma(plataformaDetectada());
    toggleOverlay('overlayAtajo', true);
  }
  document.getElementById('openAtajo').onclick = abrirAtajo;
  document.getElementById('closeAtajo').onclick = ()=>toggleOverlay('overlayAtajo', false);
  document.getElementById('btnAtajoCopiarCodigo').onclick = ()=>{
    copiarTexto(codigoBandeja(asegurarClaveAtajo(), asegurarClaveApp()), 'Código copiado. Pégalo en Apps Script');
  };
  // Abre un proyecto nuevo de Apps Script (instalación manual).
  document.getElementById('btnAtajoAbrirHoja').onclick = ()=>{ window.open('https://script.new', '_blank', 'noopener'); };
  document.getElementById('btnAtajoGuardarUrl').onclick = async ()=>{
    const url = document.getElementById('inAtajoUrl').value.trim();
    if(!ATAJO_URL_RE.test(url)){
      showToast('Pega la "URL de la aplicación web": empieza por https://script.google.com/ y termina en /exec');
      return;
    }
    if(!ATAJO_CLAVE_RE.test(settings.atajoClave || '')){
      showToast('Primero copia el código del paso 1 y publícalo; la clave va dentro de ese código');
      return;
    }
    const btn = document.getElementById('btnAtajoGuardarUrl');
    btn.disabled = true; btn.textContent = 'Probando…';
    try{
      await llamarBandeja({accion:'leer'}, url);
      settings.atajoUrl = url;
      saveSettingsLS();
      renderAtajoEstado();
      logSecurityEvent('atajo_configurado', 'Bandeja del atajo verificada');
      showToast('✅ Bandeja conectada. Sigue con el paso 4');
      importarBandeja({forzar:true, silencioso:true});
    }catch(e){
      showError(errorTexto(e), 'La bandeja no respondió bien');
    }finally{
      btn.disabled = false; btn.textContent = 'Guardar y probar';
    }
  };
  document.getElementById('btnAtajoAbrirAtajos').onclick = ()=>{
    if(!atajoConfigurado()){ showToast('Primero activa tu bandeja (paso 1)'); return; }
    copiarTexto(enlaceRapido(), '📋 Enlace copiado. Pégalo en la acción URL');
  };
  // Enlace personal al formulario rápido (rapido.html). La dirección de la bandeja y su
  // clave van en el fragmento (#c=…), que el navegador nunca envía a ningún servidor.
  function enlaceRapido(){
    const datos = new TextEncoder().encode(JSON.stringify({ u: settings.atajoUrl, k: settings.atajoClave }));
    return location.origin + location.pathname.replace(/[^/]*$/, '') + 'rapido.html#c=' + b64url(datos);
  }
  // Un solo toque: copia el enlace personal y abre la app Atajos en un atajo nuevo.
  // (Apple no permite que una página web cree el atajo por sí sola.)
  document.getElementById('btnCopiarEnlaceRapido').onclick = async ()=>{
    if(!atajoConfigurado()){ showToast('Primero activa tu bandeja (paso 1)'); return; }
    let copiado = false;
    try{ await navigator.clipboard.writeText(enlaceRapido()); copiado = true; }catch(e){}
    if(!copiado){ showToast('No se pudo copiar el enlace. Toca "Copiar enlace otra vez"'); return; }
    if(plataformaDetectada() !== 'ios'){
      showToast('📋 Enlace copiado. Abre Atajos en tu iPhone para crear el botón');
      return;
    }
    showToast('📋 Enlace copiado. Abriendo Atajos…');
    setTimeout(()=>{ window.location.href = 'shortcuts://create-shortcut'; }, 700);
  };
  document.getElementById('btnProbarEnlaceRapido').onclick = ()=>{
    if(!atajoConfigurado()){ showToast('Primero activa tu bandeja (paso 1)'); return; }
    window.open(enlaceRapido(), '_blank', 'noopener');
  };
  document.getElementById('btnAtajoDesactivar').onclick = async ()=>{
    if(!confirm('¿Desactivar los botones rápidos?\n\nReckly dejará de leer la bandeja, los intereses ya no se sumarán solos en tu hoja cada noche, no te llegarán notificaciones y se generará una clave nueva: tendrías que volver a activar la bandeja y volver a crear tus atajos (iPhone y Android).')) return;
    // Primero se traen los movimientos pendientes; después la bandeja se apaga del todo (deja de
    // aceptar las claves y borra lo que guardaba) y Reckly olvida las claves.
    try{
      if(atajoConfigurado() && !settings.bandejaPorAutorizar){
        const r = await importarBandeja({forzar:true, silencioso:true});
        await llamarBandeja(bandejaVersionVista >= 10 ? {accion:'desactivar', borrar: !!(r && !r.sinCuenta.length)} : {accion:'apagarRend'});
      }
    }
    catch(e){ logSecurityEvent('atajo_bandeja_error', 'desactivar: ' + errorTexto(e)); }
    await desactivarAvisos();
    settings.atajoUrl = '';
    settings.atajoClave = '';
    settings.atajoClaveApp = '';
    settings.atajoCuentasHash = '';
    settings.rendHash = '';
    settings.bandejaPorAutorizar = false; permisoBandeja = null; clearInterval(vigilante);
    bandejaNocturnoVista = false; bandejaRendInfo = null;
    saveSettingsLS();
    renderAtajoEstado();
    logSecurityEvent('atajo_desactivado', 'Bandeja del atajo desactivada por el usuario');
    showToast('Atajo desactivado');
  };

  // ---------- Selector de ícono y color ----------
  // Va plegado en un solo renglón (vista previa + "Elegir ícono y color"); al tocarlo se
  // despliega con los íconos por categoría y la paleta de colores. Sirve para cuentas ('')
  // y para tarjetas ('TC').
  const grupoEmoji = { '':0, TC:0 };
  function grupoDe(e){ const i = EMOJI_GRUPOS.findIndex(g=>g.e.includes(e)); return i < 0 ? 0 : i; }
  function buildPickers(opts){
    ['', 'TC'].forEach(suf=>{
      const panel = document.getElementById('aparienciaPanel'+suf);
      const btn = document.getElementById('aparienciaBtn'+suf);
      if(!panel || !btn) return;
      if(opts && opts.reiniciar){
        panel.hidden = true; btn.setAttribute('aria-expanded', 'false');
        grupoEmoji[suf] = grupoDe(selectedEmoji);
      }
      // Vista previa
      const prev = document.getElementById('aparienciaPrev'+suf);
      prev.textContent = selectedEmoji || '';
      prev.classList.toggle('vacia', !selectedEmoji && !selectedColor);
      prev.style.background = selectedColor ? selectedColor + '30' : '';
      prev.style.borderColor = selectedColor || '';
      document.getElementById('aparienciaTxt'+suf).textContent =
        (selectedEmoji || selectedColor) ? 'Cambiar ícono y color' : 'Elegir ícono y color';
      // Categorías
      const tabs = document.getElementById('emojiTabs'+suf);
      tabs.innerHTML = '';
      EMOJI_GRUPOS.forEach((g, i)=>{
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'emoji-tab' + (grupoEmoji[suf] === i ? ' sel' : '');
        b.textContent = g.n;
        b.onclick = ()=>{ grupoEmoji[suf] = i; buildPickers(); };
        tabs.appendChild(b);
      });
      // Íconos de la categoría elegida
      const ep = document.getElementById('emojiPicker'+suf);
      ep.innerHTML = '';
      EMOJI_GRUPOS[grupoEmoji[suf]].e.forEach(e=>{
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'emoji-opt' + (selectedEmoji===e ? ' sel':'');
        b.textContent = e;
        b.onclick = ()=>{ selectedEmoji = (selectedEmoji===e ? '' : e); buildPickers(); };
        ep.appendChild(b);
      });
      // Colores
      const cp = document.getElementById('colorPicker'+suf);
      cp.innerHTML = '';
      COLORS.forEach(col=>{
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'color-opt' + (selectedColor===col ? ' sel':'');
        b.style.background = col;
        b.setAttribute('aria-label', 'Color ' + col);
        b.onclick = ()=>{ selectedColor = (selectedColor===col ? '' : col); buildPickers(); };
        cp.appendChild(b);
      });
    });
  }
  ['', 'TC'].forEach(suf=>{
    const btn = document.getElementById('aparienciaBtn'+suf);
    const panel = document.getElementById('aparienciaPanel'+suf);
    if(btn && panel){
      btn.onclick = ()=>{
        panel.hidden = !panel.hidden;
        btn.setAttribute('aria-expanded', String(!panel.hidden));
      };
    }
    const quitar = document.getElementById('aparienciaQuitar'+suf);
    if(quitar) quitar.onclick = ()=>{ selectedEmoji = ''; selectedColor = ''; buildPickers(); };
  });

  // ---------- Cuentas: crear / editar ----------
  function resetCuentaForm(){
    document.getElementById('inCuentaNombre').value = '';
    document.getElementById('inCuentaSaldo').value = '';
    document.getElementById('inEA').value = '';
    selectedEmoji = ''; selectedColor = '';
    pendingAutomaticos = [];
    setSwitch('swIncluir', true);
    setSwitch('swRendimiento', false);
    setSwitch('swProgramar', false);
    document.getElementById('fieldEA').style.display = 'none';
    ponerRetencion(null);
    ponerFrecuenciaRend('diaria', 1);
    document.getElementById('rendNota').textContent = '';
    document.getElementById('automaticosSection').style.display = 'none';
    buildPickers({ reiniciar: true });
    renderAutomaticosList();
  }
  function setSwitch(id, on){ document.getElementById(id).classList.toggle('on', on); }
  function isOn(id){ return document.getElementById(id).classList.contains('on'); }

  document.getElementById('swIncluir').onclick = ()=>setSwitch('swIncluir', !isOn('swIncluir'));
  document.getElementById('swRendimiento').onclick = ()=>{
    const on = !isOn('swRendimiento');
    setSwitch('swRendimiento', on);
    document.getElementById('fieldEA').style.display = on ? 'block' : 'none';
    actualizarNotaRend();
  };

  // --- Retención en la fuente sobre los intereses (solo con rendimiento activo) ---
  // Automática (según el tope legal) · Siempre (un % fijo) · Sin retención.
  let retModo = 'auto';
  function pintarRetencion(){
    document.querySelectorAll('#retSeg button').forEach(b=>{
      const on = b.dataset.ret === retModo;
      b.classList.toggle('sel', on); b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    document.getElementById('retWrap').style.display = retModo === 'siempre' ? 'block' : 'none';
    document.getElementById('retBancoWrap').style.display = retModo === 'auto' ? 'block' : 'none';
    // Bancos ya usados en otras cuentas: se eligen con un toque.
    const actual = document.getElementById('inRetBanco').value.trim().toLowerCase();
    const bancos = new Map();
    data.cuentas.forEach(c=>{ const k = claveBanco(c.rendimiento); if(k && !bancos.has(k)) bancos.set(k, c.rendimiento.banco); });
    const box = document.getElementById('retBancos');
    box.innerHTML = '';
    bancos.forEach((nombre, k)=>{
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = nombre; b.className = k === actual ? 'sel' : '';
      b.onclick = ()=>{ document.getElementById('inRetBanco').value = nombre; pintarRetencion(); actualizarNotaRend(); };
      box.appendChild(b);
    });
  }
  function ponerRetencion(r){
    retModo = !r || r.auto ? 'auto' : (r.ret > 0 ? 'siempre' : 'no');
    document.getElementById('inRet').value = retModo === 'siempre' ? mostrarTasa(r.ret) : String(RET_LEGAL);
    document.getElementById('inRetBanco').value = r && r.auto ? r.banco || '' : '';
    pintarRetencion();
  }
  document.querySelectorAll('#retSeg button').forEach(b=>{
    b.onclick = ()=>{ retModo = b.dataset.ret; pintarRetencion(); actualizarNotaRend(); };
  });
  document.getElementById('inRet').addEventListener('input', actualizarNotaRend);
  document.getElementById('inRetBanco').addEventListener('input', ()=>{ pintarRetencion(); actualizarNotaRend(); });
  document.getElementById('inEA').addEventListener('input', actualizarNotaRend);
  document.getElementById('inCuentaSaldo').addEventListener('input', actualizarNotaRend);
  // Explica en una frase qué pasará con la retención de esta cuenta.
  function textoRetencion(){
    if(retModo === 'no') return '';
    if(retModo === 'siempre'){
      const ret = tasaValue(document.getElementById('inRet'));
      return isFinite(ret) && ret > 0 && ret <= 50 ? 'A cada abono se le descuenta el ' + formatearTasa(String(redondear2(ret))) + '% de retención.' : '';
    }
    const ea = tasaValue(document.getElementById('inEA'));
    const banco = cleanText(document.getElementById('inRetBanco').value, 30).trim();
    const tope = topeRetReckly(sumarDias(dayKey(new Date()), 1));
    const otras = interesDiaBanco(banco, editingCuentaId);
    const total = otras.total + (isFinite(ea) && ea > 0 ? Math.max(0, currencyValue(document.getElementById('inCuentaSaldo')) || 0) * tasaDiaReckly(ea) : 0);
    return 'Se descuenta el ' + RET_LEGAL + '% solo los días en que ' + (otras.n ? 'tus ' + (otras.n + 1) + ' cuentas de ' + banco + ' ganan juntas ' : 'esta cuenta gana ')
      + fmt(Math.round(tope)) + ' o más de intereses (tope legal). Hoy: ' + fmt(Math.round(total)) + ', ' + (total >= tope ? 'sí se descuenta.' : 'no se descuenta.');
  }

  // --- Frecuencia de abono de intereses en el formulario de la cuenta ---
  document.getElementById('inRendFrec').innerHTML = REND_FRECUENCIAS.map(f=>`<option value="${f.v}">${f.t}</option>`).join('');
  function diaRendPorDefecto(frec){
    const hoy = new Date();
    // Semanal: el día de hoy. Mensual en adelante: el día de hoy del mes (29, 30 y 31 → último día).
    return frec === 'semanal' ? hoy.getDay() : (hoy.getDate() <= 28 ? hoy.getDate() : 31);
  }
  function ponerFrecuenciaRend(frec, dia){
    document.getElementById('inRendFrec').value = frec;
    const wrap = document.getElementById('rendDiaWrap');
    const sel = document.getElementById('inRendDia');
    const lbl = document.getElementById('lblRendDia');
    if(frec === 'semanal'){
      // Lunes primero, como en el calendario.
      sel.innerHTML = [1,2,3,4,5,6,0].map(i=>`<option value="${i}">Cada ${DIAS_SEMANA[i]}</option>`).join('');
      lbl.textContent = 'Día de la semana';
      wrap.style.display = 'block';
    } else if(['mensual','trimestral','semestral','anual'].includes(frec)){
      sel.innerHTML = Array.from({length:31}, (_, i)=>i + 1).map(n=>`<option value="${n}">${n === 31 ? 'Último día del mes' : 'Día ' + n}</option>`).join('');
      lbl.textContent = 'Día del abono';
      wrap.style.display = 'block';
    } else {
      sel.innerHTML = '';
      wrap.style.display = 'none';
    }
    if(sel.options.length) sel.value = String(dia);
    if(sel.options.length && sel.selectedIndex < 0) sel.selectedIndex = 0;
  }
  function leerFrecuenciaRend(){
    const frec = document.getElementById('inRendFrec').value || 'diaria';
    const sel = document.getElementById('inRendDia');
    const dia = sel.options.length ? Number(sel.value) : 1;
    return { frec, dia };
  }
  function fechaLargaDia(k){
    const [y, m, d] = k.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('es-CO', { weekday:'long', day:'numeric', month:'long' });
  }
  // Muestra cuándo será el próximo abono (y lo ganado que falta por abonar, al editar).
  function actualizarNotaRend(){
    const nota = document.getElementById('rendNota');
    document.getElementById('retNota').textContent = isOn('swRendimiento') ? textoRetencion() : '';
    if(!isOn('swRendimiento')){ nota.textContent = ''; return; }
    const { frec, dia } = leerFrecuenciaRend();
    const hoy = dayKey(new Date());
    const c = editingCuentaId ? data.cuentas.find(x=>x.id === editingCuentaId) : null;
    const r = c && c.rendimiento;
    const mismo = r && r.frec === frec && r.dia === dia;
    const prox = mismo && DIA_RE.test(c.rendProx || '') && c.rendProx > hoy ? c.rendProx : proxAbonoReckly(hoy, frec, dia, mismo ? (r.ancla || hoy) : hoy);
    let txt = frec === 'diaria'
      ? 'Los intereses se suman cada medianoche.'
      : 'Cada día ganas intereses sobre tu saldo y se suman juntos el día del abono. Próximo abono: ' + fechaLargaDia(prox) + '.';
    const pend = c && r ? abonoReckly(c.rendPend, c.rendGrav, r.ret) : 0;
    if(pend > 0) txt += mismo
      ? ' Llevas ' + fmt(pend) + ' ganados que aún no se han sumado.'
      : ' Al guardar, los ' + fmt(pend) + ' que llevas ganados se suman hoy.';
    nota.textContent = txt;
  }
  document.getElementById('inRendFrec').addEventListener('change', e=>{
    ponerFrecuenciaRend(e.target.value, diaRendPorDefecto(e.target.value));
    actualizarNotaRend();
  });
  document.getElementById('inRendDia').addEventListener('change', actualizarNotaRend);
  document.getElementById('swProgramar').onclick = ()=>{
    const on = !isOn('swProgramar');
    setSwitch('swProgramar', on);
    document.getElementById('automaticosSection').style.display = on ? 'block' : 'none';
  };

  const FREQ_LABELS = {una_vez:'Solo una vez', diaria:'Diaria', semanal:'Semanal', quincenal:'Cada 15 días', mensual:'Mensual', anual:'Anual'};
  function renderAutomaticosList(){
    const box = document.getElementById('automaticosList');
    if(!pendingAutomaticos.length){
      box.innerHTML = '<div class="empty" style="margin-bottom:10px;">Todavía no tienes movimientos programados en esta cuenta.</div>';
      return;
    }
    box.innerHTML = '';
    pendingAutomaticos.forEach(r=>{
      const proxima = new Date(r.proxima || r.inicio);
      const row = document.createElement('div');
      row.className = 'auto-item';
      row.innerHTML = `<div class="auto-mid">
          <div class="auto-title">${r.tipo==='Ingreso'?'↑':'↓'} ${fmt(r.monto)} ${r.descripcion?'· '+escapeHtml(r.descripcion):''}</div>
          <div class="auto-meta">${FREQ_LABELS[r.frecuencia]}${r.categoria?' · '+escapeHtml(r.categoria):''} · próxima: ${proxima.toLocaleDateString('es-CO')} ${proxima.toLocaleTimeString('es-CO',{hour:'2-digit',minute:'2-digit'})}</div>
        </div>
        <button class="auto-del" data-id="${escapeHtml(r.id)}">✕</button>`;
      row.querySelector('.auto-del').onclick = ()=>{
        pendingAutomaticos = pendingAutomaticos.filter(x=>x.id!==r.id);
        renderAutomaticosList();
      };
      box.appendChild(row);
    });
  }

  document.getElementById('btnAddAutomatico').onclick = ()=>{
    autoTipoSel = 'Ingreso';
    document.getElementById('autoTipoIngreso').classList.add('sel','in');
    document.getElementById('autoTipoEgreso').classList.remove('sel','out');
    document.getElementById('inAutoMonto').value = '';
    document.getElementById('inAutoDesc').value = '';
    document.getElementById('inAutoFecha').value = '';
    document.getElementById('selAutoFrecuencia').value = 'mensual';
    poblarCategorias('inAutoCategoria', autoTipoSel);
    toggleOverlay('overlayAutomatico', true);
  };
  document.getElementById('cancelAutomatico').onclick = ()=>toggleOverlay('overlayAutomatico', false);
  document.getElementById('autoTipoIngreso').onclick = ()=>{
    autoTipoSel='Ingreso';
    document.getElementById('autoTipoIngreso').classList.add('sel','in');
    document.getElementById('autoTipoEgreso').classList.remove('sel','out');
    poblarCategorias('inAutoCategoria', autoTipoSel);
  };
  document.getElementById('autoTipoEgreso').onclick = ()=>{
    autoTipoSel='Egreso';
    document.getElementById('autoTipoEgreso').classList.add('sel','out');
    document.getElementById('autoTipoIngreso').classList.remove('sel','in');
    poblarCategorias('inAutoCategoria', autoTipoSel);
  };
  document.getElementById('saveAutomatico').onclick = ()=>{
    const monto = currencyValue(document.getElementById('inAutoMonto'));
    const categoria = document.getElementById('inAutoCategoria').value;
    const descripcion = document.getElementById('inAutoDesc').value.trim();
    const fechaVal = document.getElementById('inAutoFecha').value;
    const frecuencia = document.getElementById('selAutoFrecuencia').value;
    if(!monto || monto<=0){ showToast('Escribe un monto válido'); return; }
    if(!fechaVal){ showToast('Elige la fecha y hora del primer movimiento'); return; }
    const inicio = new Date(fechaVal).toISOString();
    pendingAutomaticos.push({
      id: uid(), tipo: autoTipoSel, monto, descripcion, categoria, frecuencia,
      inicio, proxima: inicio, activo: true
    });
    renderAutomaticosList();
    toggleOverlay('overlayAutomatico', false);
    showToast('Programación agregada');
  };

  function openNewCuenta(){
    editingCuentaId = null;
    document.getElementById('cuentaTitulo').textContent = 'Agregar cuenta';
    document.getElementById('fieldSaldoInicial').style.display = 'block';
    document.getElementById('lblCuentaSaldo').textContent = 'Saldo inicial';
    document.getElementById('notaSaldoInicial').style.display = 'none';
    document.getElementById('deleteRow').style.display = 'none';
    resetCuentaForm();
    toggleOverlay('overlayCuenta', true);
  }
  function openEditCuenta(id){
    const c = data.cuentas.find(c=>c.id===id);
    if(!c) return;
    editingCuentaId = id;
    document.getElementById('cuentaTitulo').textContent = 'Editar cuenta';
    // Al editar se corrige el saldo ACTUAL: los movimientos ya hechos no cambian.
    accrueInterest();
    document.getElementById('fieldSaldoInicial').style.display = 'block';
    document.getElementById('lblCuentaSaldo').textContent = 'Saldo actual';
    document.getElementById('notaSaldoInicial').style.display = 'block';
    const inSaldo = document.getElementById('inCuentaSaldo');
    inSaldo.value = montoAInput(saldoCuenta(c.nombre));
    // Un saldo en cero o negativo se muestra vacío: si no se toca el campo, no se ajusta nada.
    inSaldo.dataset.orig = inSaldo.value;
    document.getElementById('deleteRow').style.display = 'flex';
    document.getElementById('inCuentaNombre').value = c.nombre;
    selectedEmoji = c.emoji || ''; selectedColor = c.color || '';
    setSwitch('swIncluir', c.incluirTotal);
    setSwitch('swRendimiento', !!c.rendimiento);
    document.getElementById('fieldEA').style.display = c.rendimiento ? 'block' : 'none';
    document.getElementById('inEA').value = c.rendimiento ? mostrarTasa(c.rendimiento.ea) : '';
    ponerRetencion(c.rendimiento);
    ponerFrecuenciaRend(c.rendimiento ? c.rendimiento.frec : 'diaria', c.rendimiento ? c.rendimiento.dia : 1);
    actualizarNotaRend();
    pendingAutomaticos = JSON.parse(JSON.stringify(c.automaticos || []));
    const hayAuto = pendingAutomaticos.length > 0;
    setSwitch('swProgramar', hayAuto);
    document.getElementById('automaticosSection').style.display = hayAuto ? 'block' : 'none';
    renderAutomaticosList();
    buildPickers({ reiniciar: true });
    toggleOverlay('overlayCuenta', true);
  }
  document.getElementById('cancelCuenta').onclick = ()=>toggleOverlay('overlayCuenta', false);

  // Las cuentas con retención automática dependen unas de otras: si cambia una, lo ya
  // calculado de las demás queda cerrado con las condiciones que tenían.
  function fijarBasesAuto(){ data.cuentas.forEach(o=>{ if(o.rendimiento && o.rendimiento.auto) fijarBaseRend(o); }); }

  document.getElementById('saveCuenta').onclick = ()=>{
    const nombre = document.getElementById('inCuentaNombre').value.trim();
    if(!nombre){ showToast('Escribe un nombre de cuenta'); return; }
    // Mismo criterio que al cargar los datos: un nombre que safeKey rechaza
    // ("constructor", "__proto__"...) haría desaparecer la cuenta al reabrir la app.
    if(safeKey(nombre) !== nombre){ showToast('Ese nombre de cuenta no está permitido, usa otro'); return; }
    const incluirTotal = isOn('swIncluir');
    const tieneRend = isOn('swRendimiento');
    let ea = tasaValue(document.getElementById('inEA'));
    if(tieneRend){
      if(!isFinite(ea) || ea < 0 || ea > 100){
        showToast('La tasa E.A. debe estar entre 0% y 100%');
        return;
      }
    } else {
      ea = 0;
    }
    const { frec: rendFrec, dia: rendDiaAbono } = leerFrecuenciaRend();
    const hoyRend = dayKey(new Date());
    let retencion = 0;
    const retAuto = tieneRend && retModo === 'auto';
    const retBanco = retAuto ? cleanText(document.getElementById('inRetBanco').value, 30).trim() : '';
    if(retAuto) retencion = RET_LEGAL;
    else if(tieneRend && retModo === 'siempre'){
      retencion = tasaValue(document.getElementById('inRet'));
      if(!isFinite(retencion) || retencion <= 0 || retencion > 50){ showToast('La retención debe estar entre 0,01% y 50%'); return; }
    }

    // Si el interruptor de programación está apagado, no se guardan programaciones
    // (antes seguían ejecutándose aunque el usuario lo hubiera desactivado).
    const automaticos = isOn('swProgramar') ? pendingAutomaticos : [];

    if(editingCuentaId){
      const c = data.cuentas.find(c=>c.id===editingCuentaId);
      if(!c) return;
      if(data.cuentas.some(o=>o.id!==editingCuentaId && o.nombre.toLowerCase()===nombre.toLowerCase())){ showToast('Ya existe otra cuenta con ese nombre'); return; }
      // Liquida el rendimiento pendiente con la tasa anterior antes de cambiarla.
      accrueInterest();
      const oldNombre = c.nombre;
      const teniaRend = !!c.rendimiento;
      // El campo es el saldo actual: la diferencia se registra como ajuste de hoy, así el
      // historial y los movimientos anteriores quedan como estaban.
      const inSaldo = document.getElementById('inCuentaSaldo');
      const diferencia = inSaldo.value === inSaldo.dataset.orig ? 0 : redondear2(currencyValue(inSaldo) - saldoCuenta(oldNombre));
      if(diferencia !== 0){
        c.saldoBase = redondear2(c.saldoBase + diferencia);
        c.ajusteHist = (c.ajusteHist || []).concat([[dayKey(new Date()), diferencia]]).slice(-MAX_REND_HIST);
      }
      c.nombre = nombre;
      c.incluirTotal = incluirTotal;
      c.emoji = selectedEmoji; c.color = selectedColor;
      const antes = c.rendimiento;
      const cambioFrec = !antes || antes.frec !== rendFrec || antes.dia !== rendDiaAbono;
      // Lo ganado y aún no abonado se suma hoy si se apaga el rendimiento o cambia la frecuencia.
      if((!tieneRend || cambioFrec) && redondear2(c.rendPend || 0) > 0){
        const interes = abonoReckly(c.rendPend, c.rendGrav, antes && antes.ret);
        c.saldoBase = redondear2(c.saldoBase + interes);
        c.rendHist = (c.rendHist || []).concat([[hoyRend, interes]]).slice(-MAX_REND_HIST);
      }
      if(!tieneRend || cambioFrec){ c.rendPend = 0; c.rendGrav = 0; c.rendProx = ''; }
      c.rendimiento = tieneRend ? {ea: ea, frec: rendFrec, dia: rendDiaAbono, ancla: (!cambioFrec && antes && antes.ancla) || hoyRend, ret: retencion, auto: retAuto, banco: retBanco} : null;
      // Al activar el rendimiento, empieza a contar desde hoy (no desde la creación de la cuenta).
      if(tieneRend && !teniaRend) c.rendDia = hoyRend;
      // Un saldo corregido a mano o unas condiciones nuevas cierran lo anterior: desde hoy se
      // calcula con lo nuevo. En la retención automática, también para las otras cuentas.
      const cambioCond = JSON.stringify(antes || null) !== JSON.stringify(c.rendimiento);
      if(!tieneRend) c.rendBase = null;
      else if(diferencia !== 0 || cambioCond || !c.rendBase) fijarBaseRend(c);
      if(cambioCond) fijarBasesAuto();
      c.automaticos = automaticos;
      if(oldNombre !== nombre){
        // El nombre es la "llave" de la cuenta en todos los datos: se actualiza en todos lados.
        data.movimientos.forEach(m=>{ if(m.cuenta===oldNombre) m.cuenta = nombre; });
        data.planesCuotas.forEach(p=>{ if(p.cuenta===oldNombre) p.cuenta = nombre; });
        data.movimientosTC.forEach(m=>{ if(m.cuentaRelacionada===oldNombre) m.cuentaRelacionada = nombre; });
        // La columna de esta cuenta en la hoja Saldos se conserva y solo cambia su encabezado.
        if(hasOwn(settings.columnMap, oldNombre) && !hasOwn(settings.columnMap, nombre)){
          settings.columnMap[nombre] = settings.columnMap[oldNombre];
          delete settings.columnMap[oldNombre];
          settings.saldosHeaderDirty = true;
          saveSettingsLS();
        }
      }
    } else {
      if(data.cuentas.some(c=>c.nombre.toLowerCase()===nombre.toLowerCase())){ showToast('Esa cuenta ya existe'); return; }
      accrueInterest();
      fijarBasesAuto();
      const saldo = currencyValue(document.getElementById('inCuentaSaldo'));
      data.cuentas.push({
        id: uid(), nombre, saldoBase: saldo, incluirTotal,
        emoji: selectedEmoji, color: selectedColor, oculto: false,
        rendimiento: tieneRend ? {ea: ea, frec: rendFrec, dia: rendDiaAbono, ancla: hoyRend, ret: retencion, auto: retAuto, banco: retBanco} : null,
        automaticos,
        lastAccrual: new Date().toISOString(),
        rendDia: hoyRend, rendPend: 0, rendGrav: 0, rendBase: tieneRend ? {d: hoyRend, p: 0, g: 0} : null, rendProx: '', rendHist: [], ajusteHist: []
      });
    }
    save();
    toggleOverlay('overlayCuenta', false);
    render();
    marcarSaldosSheet();
    showToast('Cuenta guardada');
  };

  document.getElementById('deleteCuenta').onclick = ()=>{
    if(!editingCuentaId) return;
    const c = data.cuentas.find(c=>c.id===editingCuentaId);
    if(!c) return;
    const nMov = data.movimientos.filter(m=>m.cuenta===c.nombre).length;
    const nPlanes = data.planesCuotas.filter(p=>p.cuenta===c.nombre && p.activo).length;
    const aviso = `¿Eliminar la cuenta "${c.nombre}"?\n\nSe borrarán también sus ${nMov} movimiento(s)`
      + (nPlanes ? ` y se cancelarán ${nPlanes} pago(s) de cuotas de tarjeta que se cobraban de esta cuenta` : '')
      + '.\n\nEsta acción no se puede deshacer (salvo restaurando una copia de seguridad).';
    if(!confirm(aviso)) return;
    accrueInterest();
    fijarBasesAuto();
    data.cuentas = data.cuentas.filter(x=>x.id!==editingCuentaId);
    data.movimientos = data.movimientos.filter(m=>m.cuenta!==c.nombre);
    // Los planes de cuotas que pagaba esta cuenta ya no tienen de dónde cobrar.
    data.planesCuotas = data.planesCuotas.filter(p=>p.cuenta!==c.nombre);
    save();
    toggleOverlay('overlayCuenta', false);
    render();
    marcarSaldosSheet();
    showToast('Cuenta eliminada');
  };

  // ---------- Tarjetas de crédito: crear / editar ----------
  function openNewTarjeta(){
    editingTarjetaId = null;
    document.getElementById('tarjetaTitulo').textContent = 'Agregar tarjeta';
    document.getElementById('fieldCupoInicial').style.display = 'block';
    document.getElementById('deleteRowTC').style.display = 'none';
    document.getElementById('inTarjetaNombre').value = '';
    document.getElementById('inTarjetaCupo').value = '';
    selectedEmoji = ''; selectedColor = '';
    setSwitch('swIncluirTC', true);
    ponerManejoForm(null);
    ponerPagoForm(0);
    buildPickers({ reiniciar: true });
    toggleOverlay('overlayTarjeta', true);
  }
  function openEditTarjeta(id){
    const t = data.tarjetas.find(t=>t.id===id);
    if(!t) return;
    editingTarjetaId = id;
    document.getElementById('tarjetaTitulo').textContent = 'Editar tarjeta';
    document.getElementById('fieldCupoInicial').style.display = 'block';
    document.getElementById('inTarjetaCupo').value = montoAInput(t.cupoInicial);
    document.getElementById('deleteRowTC').style.display = 'flex';
    document.getElementById('inTarjetaNombre').value = t.nombre;
    selectedEmoji = t.emoji || ''; selectedColor = t.color || '';
    setSwitch('swIncluirTC', t.incluirTotal);
    ponerManejoForm(t.manejo);
    ponerPagoForm(t.pagoDia);
    buildPickers({ reiniciar: true });
    toggleOverlay('overlayTarjeta', true);
  }
  document.getElementById('cancelTarjeta').onclick = ()=>toggleOverlay('overlayTarjeta', false);
  document.getElementById('swIncluirTC').onclick = ()=>setSwitch('swIncluirTC', !isOn('swIncluirTC'));

  // --- Fecha límite de pago en el formulario de la tarjeta ---
  document.getElementById('inTarjetaPago').innerHTML = '<option value="0">Sin fecha</option>' + Array.from({length:31}, (_, i)=>i + 1)
    .map(n=>`<option value="${n}">${n === 31 ? 'Último día del mes' : 'Día ' + n + ' de cada mes'}</option>`).join('');
  function ponerPagoForm(dia){
    document.getElementById('inTarjetaPago').value = String(sanitizeDiaMes(dia));
    actualizarNotaPago();
  }
  function actualizarNotaPago(){
    const p = proximoPago(Number(document.getElementById('inTarjetaPago').value));
    document.getElementById('pagoNota').textContent = p ? 'Próxima fecha límite: ' + (p.faltan ? fechaLargaDia(p.k) : 'hoy') + '.' : '';
    // Solo si el aviso de ese día no va a llegar: un atajo a lo que falta.
    const est = estadoAvisos(), lnk = document.getElementById('pagoAviso');
    const falta = est === 'activo' ? (leerAvisos().pagos ? '' : 'El aviso de pago está apagado · Encenderlo')
      : est === 'permiso' || est === 'apagado' ? 'Activar notificaciones para que Reckly te avise ese día'
      : est === 'bloqueado' ? 'Las notificaciones están apagadas · ' + (puedeAbrirAjustes() ? 'Abrir ajustes' : 'Cómo encenderlas')
      : est === 'nosoporta' ? 'Cómo recibir el aviso ese día'
      : 'Falta un paso para que te llegue el aviso';
    lnk.style.display = p && falta ? 'block' : 'none';
    lnk.textContent = '🔔 ' + falta + ' ›';
  }
  document.getElementById('pagoAviso').onclick = async ()=>{
    const est = estadoAvisos();
    if(est === 'bloqueado' && puedeAbrirAjustes()){ abrirAjustesTelefono(); return; }
    if(est === 'permiso' || est === 'apagado'){ if(!await activarAvisos() || estadoAvisos() === 'activo') return; }
    abrirAvisos();
  };
  document.getElementById('inTarjetaPago').addEventListener('change', actualizarNotaPago);

  // --- Cuota de manejo en el formulario de la tarjeta ---
  document.getElementById('inManejoDia').innerHTML = Array.from({length:31}, (_, i)=>i + 1)
    .map(n=>`<option value="${n}">${n === 31 ? 'Último día del mes' : 'Día ' + n}</option>`).join('');
  attachCurrencyInput(document.getElementById('inManejoMonto'));
  function ponerManejoForm(mj){
    setSwitch('swManejo', !!mj);
    document.getElementById('manejoFields').style.display = mj ? 'block' : 'none';
    document.getElementById('inManejoMonto').value = mj ? montoAInput(mj.monto) : '';
    document.getElementById('inManejoDia').value = String(mj ? mj.dia : Math.min(new Date().getDate(), 28));
    setSwitch('swManejoSolo', !!(mj && mj.solo));
    actualizarNotaManejo();
  }
  function actualizarNotaManejo(){
    const dia = Number(document.getElementById('inManejoDia').value) || 1;
    const prox = proxAbonoReckly(dayKey(new Date()), 'mensual', dia, dayKey(new Date()));
    document.getElementById('manejoNota').textContent = 'Ese día Reckly la registra como una compra de la tarjeta, para que la tengas presente al pagar. Próximo cobro: ' + fechaLargaDia(prox) + '.'
      + (isOn('swManejoSolo') ? ' Si ese mes no hiciste compras con la tarjeta, no se registra.' : '');
  }
  document.getElementById('swManejo').onclick = ()=>{
    const on = !isOn('swManejo');
    setSwitch('swManejo', on);
    document.getElementById('manejoFields').style.display = on ? 'block' : 'none';
    actualizarNotaManejo();
  };
  document.getElementById('swManejoSolo').onclick = ()=>{ setSwitch('swManejoSolo', !isOn('swManejoSolo')); actualizarNotaManejo(); };
  document.getElementById('inManejoDia').addEventListener('change', actualizarNotaManejo);
  // Devuelve la configuración leída del formulario, null si no tiene, o false si falta el valor.
  function leerManejoForm(anterior){
    if(!isOn('swManejo')) return null;
    const monto = currencyValue(document.getElementById('inManejoMonto'));
    if(!monto || monto <= 0) return false;
    const dia = Number(document.getElementById('inManejoDia').value) || 1;
    // Empieza a contar desde hoy: no se cobran meses anteriores.
    return { monto, dia, solo: isOn('swManejoSolo'), desde: anterior && anterior.desde ? anterior.desde : dayKey(new Date()) };
  }

  document.getElementById('saveTarjeta').onclick = ()=>{
    const nombre = document.getElementById('inTarjetaNombre').value.trim();
    if(!nombre){ showToast('Escribe un nombre de tarjeta'); return; }
    if(safeKey(nombre) !== nombre){ showToast('Ese nombre de tarjeta no está permitido, usa otro'); return; }
    const incluirTotal = isOn('swIncluirTC');
    const tAnterior = editingTarjetaId ? data.tarjetas.find(t=>t.id===editingTarjetaId) : null;
    const manejo = leerManejoForm(tAnterior && tAnterior.manejo);
    if(manejo === false){ showToast('Escribe el valor de la cuota de manejo'); return; }
    const pagoDia = sanitizeDiaMes(document.getElementById('inTarjetaPago').value);

    if(editingTarjetaId){
      const t = data.tarjetas.find(t=>t.id===editingTarjetaId);
      if(!t) return;
      if(data.tarjetas.some(o=>o.id!==editingTarjetaId && o.nombre.toLowerCase()===nombre.toLowerCase())){ showToast('Ya existe otra tarjeta con ese nombre'); return; }
      const oldNombre = t.nombre;
      t.nombre = nombre;
      t.cupoInicial = currencyValue(document.getElementById('inTarjetaCupo'));
      t.incluirTotal = incluirTotal;
      t.emoji = selectedEmoji; t.color = selectedColor;
      t.manejo = manejo;
      t.pagoDia = pagoDia;
      if(oldNombre !== nombre){
        data.movimientosTC.forEach(m=>{ if(m.tarjeta===oldNombre) m.tarjeta = nombre; });
        data.planesCuotas.forEach(p=>{ if(p.tarjeta===oldNombre) p.tarjeta = nombre; });
        if(tcGraficaSeleccionada === oldNombre) tcGraficaSeleccionada = nombre;
      }
    } else {
      if(data.tarjetas.some(t=>t.nombre.toLowerCase()===nombre.toLowerCase())){ showToast('Esa tarjeta ya existe'); return; }
      const cupoInicial = currencyValue(document.getElementById('inTarjetaCupo'));
      data.tarjetas.push({
        id: uid(), nombre, cupoInicial, incluirTotal,
        emoji: selectedEmoji, color: selectedColor, oculto: false, manejo, pagoDia
      });
    }
    save();
    toggleOverlay('overlayTarjeta', false);
    render();
    showToast('Tarjeta guardada');
    programarAvisos();
  };

  document.getElementById('deleteTarjeta').onclick = ()=>{
    if(!editingTarjetaId) return;
    const tActual = data.tarjetas.find(t=>t.id===editingTarjetaId);
    if(!tActual) return;
    const tarjetaNombre = tActual.nombre;
    const nMovTC = data.movimientosTC.filter(m=>m.tarjeta===tarjetaNombre).length;
    const nPlanesTC = data.planesCuotas.filter(p=>p.tarjeta===tarjetaNombre && p.activo).length;
    const avisoTC = `¿Eliminar la tarjeta "${tarjetaNombre}"?\n\nSe borrarán también sus ${nMovTC} movimiento(s)`
      + (nPlanesTC ? ` y se cancelarán ${nPlanesTC} pago(s) automático(s) de cuotas` : '')
      + '.\n\nEsta acción no se puede deshacer (salvo restaurando una copia de seguridad).';
    if(!confirm(avisoTC)) return;
    data.tarjetas =data.tarjetas.filter(t=>t.id!==editingTarjetaId);
    data.movimientosTC = data.movimientosTC.filter(m=>m.tarjeta!==tarjetaNombre);
    data.planesCuotas = data.planesCuotas.filter(p=>p.tarjeta!==tarjetaNombre);
    save();
    toggleOverlay('overlayTarjeta', false);
    render();
    showToast('Tarjeta eliminada');
    programarAvisos();
  };

  // ---------- Movimientos ----------
  document.getElementById('btnAddMov').onclick = ()=>{
    if(!data.cuentas.length){ showToast('Primero agrega una cuenta'); return; }
    poblarCategorias('inMovCategoria', tipoSel);
    toggleOverlay('overlayMov', true);
  };
  document.getElementById('cancelMov').onclick = ()=>toggleOverlay('overlayMov', false);
  document.getElementById('tipoIngreso').onclick = ()=>{
    tipoSel='Ingreso';
    document.getElementById('tipoIngreso').classList.add('sel','in');
    document.getElementById('tipoEgreso').classList.remove('sel','out');
    poblarCategorias('inMovCategoria', tipoSel);
  };
  document.getElementById('tipoEgreso').onclick = ()=>{
    tipoSel='Egreso';
    document.getElementById('tipoEgreso').classList.add('sel','out');
    document.getElementById('tipoIngreso').classList.remove('sel','in');
    poblarCategorias('inMovCategoria', tipoSel);
  };

  function registrarMovimiento(tipo, cuenta, monto, descripcion, groupId, categoria){
    const now = new Date();
    const m = { id: uid(), tipo, cuenta, monto, descripcion: descripcion||'', categoria: categoria||'', groupId: groupId||null, fecha: now.toISOString(), fechaLabel: todayLabel() };
    data.movimientos.push(m);
    save();
    encolarMovimientoSheet(m);
    render();
    programarSync();
    return m;
  }

  document.getElementById('saveMov').onclick = ()=>{
    const cuenta = document.getElementById('inMovCuenta').value;
    const categoria = document.getElementById('inMovCategoria').value;
    const monto = currencyValue(document.getElementById('inMovMonto'));
    const descripcion = document.getElementById('inMovDesc').value.trim();
    if(!cuenta){ showToast('Selecciona una cuenta'); return; }
    if(!monto || monto<=0){ showToast('Escribe un monto válido'); return; }
    if(tipoSel === 'Egreso' && !alcanza(saldoCuenta(cuenta), monto)){
      showToast('No hay saldo suficiente en '+cuenta+' (disponible: '+fmt(saldoCuenta(cuenta))+')');
      return;
    }
    registrarMovimiento(tipoSel, cuenta, monto, descripcion, undefined, categoria);
    document.getElementById('inMovMonto').value=''; document.getElementById('inMovDesc').value='';
    toggleOverlay('overlayMov', false);
    showToast('Movimiento guardado');
  };

  // ---------- Movimientos de tarjetas de crédito ----------
  function registrarMovimientoTC(tipo, tarjeta, monto, descripcion, cuentaRelacionada, groupId, categoria, compras){
    const now = new Date();
    const m = { id: uid(), tipo, tarjeta, monto, descripcion: descripcion||'', categoria: tipo === 'Compra' ? categoriaValida('Egreso', categoria) : '', cuentaRelacionada: cuentaRelacionada||null, groupId: groupId||null, fecha: now.toISOString(), fechaLabel: todayLabel(), cuotas: 1, ea: 0, manejo: false, compras: tipo === 'Pago' && Array.isArray(compras) ? compras.slice(0, 100) : [] };
    data.movimientosTC.push(m);
    save();
    encolarMovimientoSheet({ id: m.id, tipo: m.tipo, cuenta: 'TC: '+tarjeta, monto: m.monto,
      descripcion: m.descripcion + (cuentaRelacionada ? ' · Cuenta origen: '+cuentaRelacionada : ''),
      categoria: m.categoria, fecha: m.fecha });
    render();
    programarSync();
    return m;
  }

  // ---------- Compras por pagar de una tarjeta ----------
  // Cada pago puede abonar capital a compras elegidas en la lista. Los pagos hechos solo por
  // monto (y lo que sobre de un pago con compras elegidas) cubren las compras más antiguas
  // primero, así las compras de antes de esta función no aparecen como pendientes.
  // Las compras con pago automático de cuotas no entran: se pagan solas con su plan.
  // Una compra a cuotas libera monto/cuotas de capital por cuota; el interés es aparte.
  function tasaMensual(ea){ return ea > 0 ? Math.pow(1 + ea / 100, 1 / 12) - 1 : 0; }
  function comprasPendientes(tarjeta){
    const movs = data.movimientosTC.filter(m=>m.tarjeta === tarjeta);
    const conPlan = new Set(data.planesCuotas.filter(p=>p.tarjeta === tarjeta && p.compraId).map(p=>p.compraId));
    const compras = movs.filter(m=>m.tipo === 'Compra' && !conPlan.has(m.id));
    const porId = new Map(compras.map(m=>[m.id, m]));
    const pagado = new Map(); // capital ya abonado a cada compra
    let bolsa = 0;
    movs.filter(m=>m.tipo === 'Pago').forEach(pg=>{
      let usado = 0;
      (pg.compras || []).forEach(a=>{
        const c = porId.get(a.id);
        if(!c) return;
        const ya = pagado.get(c.id) || 0;
        const abono = Math.min(c.monto - ya, a.c === null || a.c === undefined ? c.monto : a.c);
        if(abono <= 0) return;
        pagado.set(c.id, ya + abono);
        usado += abono;
      });
      bolsa += Math.max(0, pg.monto - usado);
    });
    // Lo que las cuotas automáticas ya pagaron no cubre compras sueltas.
    data.planesCuotas.filter(p=>p.tarjeta === tarjeta).forEach(p=>{
      const compra = data.movimientosTC.find(m=>m.id === p.compraId);
      const capital = (p.capitalCuota || p.montoCuota) * p.cuotasPagadas;
      bolsa -= compra ? Math.min(compra.monto, capital) : capital;
    });
    bolsa = Math.max(0, redondear2(bolsa));
    const pendientes = [];
    compras.slice().sort((a, b)=>new Date(a.fecha) - new Date(b.fecha)).forEach(m=>{
      let falta = redondear2(m.monto - (pagado.get(m.id) || 0));
      if(falta <= 0.005) return;
      const cubre = Math.min(bolsa, falta);
      falta = redondear2(falta - cubre);
      bolsa = redondear2(bolsa - cubre);
      if(falta <= 0.005) return;
      const cuotas = m.cuotas || 1;
      const capCuota = m.monto / cuotas;
      const pagadas = Math.min(cuotas - 1, Math.floor((m.monto - falta + 0.005) / capCuota));
      pendientes.push({ m, falta, cuotas, capCuota, pagadas,
        cuotaValor: calcularCuotaFija(m.monto, cuotas, m.ea || 0) });
    });
    return pendientes.reverse().slice(0, 100); // las más recientes primero
  }
  // Lo que se paga de una compra según el modo: una cuota (capital + su interés) o todo lo que falta.
  function abonoDe(x, modo){
    if(x.cuotas > 1 && modo !== 'total'){
      const c = redondear2(Math.min(x.capCuota, x.falta));
      const interes = (x.m.ea || 0) > 0 ? redondear2((x.cuotaValor - x.capCuota) * (c / x.capCuota)) : 0;
      return { c, pagar: redondear2(c + interes), interes };
    }
    // Total: lo que falta de capital más el interés del mes en curso.
    const interes = x.cuotas > 1 ? redondear2(x.falta * tasaMensual(x.m.ea || 0)) : 0;
    return { c: x.falta, pagar: redondear2(x.falta + interes), interes };
  }

  const pendSel = new Map(); // id de compra → 'cuota' | 'total'
  let pendLista = [];
  function sumaPendSel(){
    let pagar = 0, capital = 0, interes = 0;
    pendLista.forEach(x=>{
      if(!pendSel.has(x.m.id)) return;
      const a = abonoDe(x, pendSel.get(x.m.id));
      pagar += a.pagar; capital += a.c; interes += a.interes;
    });
    return { pagar: redondear2(pagar), capital: redondear2(capital), interes: redondear2(interes) };
  }
  function ponerMontoPend(){
    const s = sumaPendSel();
    // Con centavos se muestran siempre los dos decimales ($ 1.221.705,10).
    document.getElementById('inMovTCMonto').value = s.pagar <= 0 ? ''
      : Number.isInteger(s.pagar) ? montoAInput(s.pagar) : formatearMonto(s.pagar.toFixed(2).replace('.', ','));
  }
  function pintarComprasPendientes(){
    const field = document.getElementById('fieldComprasPend');
    if(tcTipoSel !== 'Pago'){ field.style.display = 'none'; pendSel.clear(); pendLista = []; return; }
    const tarjeta = document.getElementById('inMovTCTarjeta').value;
    pendLista = tarjeta ? comprasPendientes(tarjeta) : [];
    // Si cambió la tarjeta, se olvidan las compras elegidas de la otra.
    const ids = new Set(pendLista.map(x=>x.m.id));
    [...pendSel.keys()].forEach(id=>{ if(!ids.has(id)) pendSel.delete(id); });
    field.style.display = 'block';
    const box = document.getElementById('pendLista');
    box.textContent = '';
    box.style.display = pendLista.length ? '' : 'none';
    pendLista.forEach(x=>{
      const m = x.m;
      const sel = pendSel.has(m.id);
      const modo = pendSel.get(m.id) || 'cuota';
      const row = document.createElement('div');
      row.className = 'pend-row' + (sel ? ' sel' : '');
      row.setAttribute('role', 'checkbox');
      row.setAttribute('aria-checked', sel ? 'true' : 'false');
      row.tabIndex = 0;
      const cat = CATEGORIAS_EGRESO.find(c=>c.v === m.categoria);
      let meta = escapeHtml(m.fechaLabel || dayKey(m.fecha));
      if(x.cuotas > 1) meta += ' · Cuota ' + (x.pagadas + 1) + ' de ' + x.cuotas + ((m.ea || 0) > 0 ? ' · ' + escapeHtml(mostrarTasa(m.ea)) + '% E.A.' : '');
      else if(x.falta < m.monto - 0.005) meta += ' · abonada, de ' + fmt(m.monto);
      const cuota = abonoDe(x, 'cuota'), total = abonoDe(x, 'total');
      const mostrado = x.cuotas > 1 ? (sel ? abonoDe(x, modo).pagar : cuota.pagar) : x.falta;
      const variasCuotas = x.cuotas > 1 && x.falta > x.capCuota + 0.005;
      row.innerHTML = `<span class="pend-check" aria-hidden="true">${sel ? '✓' : ''}</span>
        <div class="pend-mid">
          <div class="pend-desc">${cat ? cat.e + ' ' : ''}${escapeHtml(m.descripcion) || 'Compra'}</div>
          <div class="pend-meta">${meta}</div>
          ${sel && variasCuotas ? `<div class="pend-modo">
            <button type="button" data-modo="cuota" class="${modo === 'cuota' ? 'on' : ''}">Cuota ${fmt(cuota.pagar)}</button>
            <button type="button" data-modo="total" class="${modo === 'total' ? 'on' : ''}">Total ${fmt(total.pagar)}</button>
          </div>` : ''}
        </div>
        <div class="pend-monto">${fmt(mostrado)}${x.cuotas > 1 ? `<small>${sel && modo === 'total' ? 'todo lo que falta' : 'esta cuota'}</small>` : ''}</div>`;
      const alternar = ()=>{
        if(pendSel.has(m.id)) pendSel.delete(m.id); else pendSel.set(m.id, 'cuota');
        ponerMontoPend();
        pintarComprasPendientes();
      };
      row.onclick = alternar;
      row.onkeydown = e=>{ if(e.key === ' ' || e.key === 'Enter'){ e.preventDefault(); alternar(); } };
      row.querySelectorAll('.pend-modo button').forEach(b=>{
        b.onclick = e=>{
          e.stopPropagation();
          pendSel.set(m.id, b.dataset.modo);
          ponerMontoPend();
          pintarComprasPendientes();
        };
      });
      box.appendChild(row);
    });
    pintarResumenPend();
  }
  function pintarResumenPend(){
    const res = document.getElementById('pendResumen');
    res.textContent = '';
    const txt = document.createElement('span');
    if(!pendLista.length){
      txt.textContent = 'Esta tarjeta no tiene compras por pagar. Escribe el monto del pago.';
      res.appendChild(txt);
      return;
    }
    const n = pendSel.size;
    if(!n){
      txt.textContent = 'Toca las compras que vas a pagar, o escribe el monto.';
      res.appendChild(txt);
      return;
    }
    const s = sumaPendSel();
    txt.textContent = (n === 1 ? '1 compra' : n + ' compras') + ' · ' + fmt(s.pagar) + (s.interes > 0 ? ' (incluye ' + fmt(s.interes) + ' de interés)' : '');
    const quitar = document.createElement('button');
    quitar.type = 'button';
    quitar.textContent = 'Quitar selección';
    quitar.onclick = ()=>{ pendSel.clear(); document.getElementById('inMovTCMonto').value = ''; pintarComprasPendientes(); };
    res.append(txt, quitar);
  }
  document.getElementById('inMovTCTarjeta').addEventListener('change', pintarComprasPendientes);
  // Si el monto escrito ya no es la suma de las compras elegidas, se quita la selección.
  document.getElementById('inMovTCMonto').addEventListener('input', ()=>{
    if(!pendSel.size) return;
    if(Math.abs(currencyValue(document.getElementById('inMovTCMonto')) - sumaPendSel().pagar) > 0.005){
      pendSel.clear();
      pintarComprasPendientes();
    }
  });

  // ---------- Cuota de manejo ----------
  // El día del cobro se registra como una compra de la tarjeta (queda por pagar en la lista).
  // Con "solo en meses con compras", se cobra solo si hubo compras desde el cobro anterior.
  function processManejo(){
    const hoy = dayKey(new Date());
    const avisos = [];
    let cambio = false;
    data.tarjetas.forEach(t=>{
      const mj = t.manejo;
      if(!mj) return;
      let desde = mj.desde, vueltas = 0;
      while(vueltas++ < 24){
        const cobro = proxAbonoReckly(desde, 'mensual', mj.dia, desde);
        if(cobro > hoy) break;
        const huboCompras = data.movimientosTC.some(m=>m.tarjeta === t.nombre && m.tipo === 'Compra' && !m.manejo
          && dayKey(m.fecha) > desde && dayKey(m.fecha) <= cobro);
        if(!mj.solo || huboCompras){
          const [y, mo, d] = cobro.split('-').map(Number);
          const f = new Date(y, mo - 1, d, 8, 0, 0);
          const m = { id: uid(), tipo: 'Compra', tarjeta: t.nombre, monto: mj.monto, descripcion: 'Cuota de manejo',
            categoria: 'Deudas', cuentaRelacionada: null, groupId: null, fecha: f.toISOString(),
            fechaLabel: f.toLocaleDateString('es-CO', {day:'2-digit', month:'short'}), cuotas: 1, ea: 0, manejo: true, compras: [] };
          data.movimientosTC.push(m);
          encolarMovimientoTCSheet(m);
          avisos.push(t.nombre);
        }
        desde = cobro;
        cambio = true;
      }
      mj.desde = desde;
    });
    if(cambio){ save(); programarSync(); }
    if(avisos.length) setTimeout(()=>showToast('💳 Se registró la cuota de manejo de ' + [...new Set(avisos)].join(', ') + ': ya aparece por pagar'), 1200);
    return avisos.length > 0;
  }

  function actualizarCuotaPreview(){
    const monto = currencyValue(document.getElementById('inMovTCMonto'));
    const cuotas = cuotasCompra();
    const conInteres = isOn('swCompraInteres');
    const ea = tasaValue(document.getElementById('inCompraEA'));
    const prev = document.getElementById('cuotaPreview');
    if(!monto || !Number.isFinite(cuotas) || cuotas < 2){ prev.textContent = ''; return; }
    const valorCuota = calcularCuotaFija(monto, cuotas, conInteres ? ea : 0);
    const intereses = valorCuota*cuotas - monto;
    prev.textContent = `Cada cuota quedaría en ${fmt(valorCuota)} × ${cuotas} = ${fmt(valorCuota*cuotas)} en total`
      + (intereses > 0.5 ? ` (${fmt(intereses)} son intereses).` : '.');
  }

  document.getElementById('btnAddMovTC').onclick = ()=>{
    if(!data.tarjetas.length){ showToast('Primero agrega una tarjeta'); return; }
    tcTipoSel = 'Compra';
    document.getElementById('tcTipoCompra').classList.add('sel','out');
    document.getElementById('tcTipoPago').classList.remove('sel','in');
    document.getElementById('inMovTCMonto').value = '';
    document.getElementById('inMovTCDesc').value = '';
    poblarCategorias('inMovTCCategoria', 'Egreso');
    document.getElementById('inMovTCCategoria').value = '';
    document.getElementById('fieldCategoriaTC').style.display = 'block';
    document.getElementById('fieldPagoCuenta').style.display = 'none';
    document.getElementById('compraCuotasBlock').style.display = 'block';
    document.getElementById('compraInteresBlock').style.display = 'none';
    document.getElementById('compraProgramarBlock').style.display = data.cuentas.length ? 'block' : 'none';
    setSwitch('swProgramarCompra', false);
    document.getElementById('programarCompraFields').style.display = 'none';
    setSwitch('swCompraInteres', false);
    document.getElementById('fieldCompraEA').style.display = 'none';
    document.getElementById('inCompraCuotas').value = '';
    document.getElementById('inCompraFecha').value = '';
    document.getElementById('inCompraEA').value = '';
    document.getElementById('cuotaPreview').textContent = '';
    pendSel.clear();
    pintarComprasPendientes();
    toggleOverlay('overlayMovTC', true);
  };
  document.getElementById('cancelMovTC').onclick = ()=>toggleOverlay('overlayMovTC', false);

  document.getElementById('tcTipoCompra').onclick = ()=>{
    tcTipoSel = 'Compra';
    document.getElementById('tcTipoCompra').classList.add('sel','out');
    document.getElementById('tcTipoPago').classList.remove('sel','in');
    document.getElementById('fieldPagoCuenta').style.display = 'none';
    document.getElementById('fieldCategoriaTC').style.display = 'block';
    document.getElementById('compraCuotasBlock').style.display = 'block';
    document.getElementById('compraProgramarBlock').style.display = data.cuentas.length ? 'block' : 'none';
    pintarComprasPendientes();
  };
  document.getElementById('tcTipoPago').onclick = ()=>{
    tcTipoSel = 'Pago';
    document.getElementById('tcTipoPago').classList.add('sel','in');
    document.getElementById('tcTipoCompra').classList.remove('sel','out');
    document.getElementById('compraCuotasBlock').style.display = 'none';
    document.getElementById('fieldCategoriaTC').style.display = 'none'; // los pagos no tienen categoría
    document.getElementById('fieldPagoCuenta').style.display = data.cuentas.length ? 'block' : 'none';
    if(!data.cuentas.length) showToast('Necesitas al menos una cuenta creada para registrar un pago');
    pintarComprasPendientes();
  };
  document.getElementById('swProgramarCompra').onclick = ()=>{
    const on = !isOn('swProgramarCompra');
    setSwitch('swProgramarCompra', on);
    document.getElementById('programarCompraFields').style.display = on ? 'block' : 'none';
  };
  document.getElementById('swCompraInteres').onclick = ()=>{
    const on = !isOn('swCompraInteres');
    setSwitch('swCompraInteres', on);
    document.getElementById('fieldCompraEA').style.display = on ? 'block' : 'none';
    actualizarCuotaPreview();
  };
  ['inMovTCMonto','inCompraEA'].forEach(id=>{
    document.getElementById(id).addEventListener('input', actualizarCuotaPreview);
  });

  // Número de cuotas de la compra (1 si está vacío). NaN si no es válido.
  function cuotasCompra(){
    const v = document.getElementById('inCompraCuotas').value.trim();
    if(!v) return 1;
    const n = Number(v);
    return Number.isInteger(n) && n >= 1 && n <= 120 ? n : NaN;
  }
  // Con más de una cuota se puede indicar el interés; con una sola no aplica.
  function pintarBloqueCuotas(){
    const n = cuotasCompra();
    const varias = n > 1;
    document.getElementById('compraInteresBlock').style.display = varias ? 'block' : 'none';
    if(!varias){ setSwitch('swCompraInteres', false); document.getElementById('fieldCompraEA').style.display = 'none'; }
    actualizarCuotaPreview();
  }
  document.getElementById('inCompraCuotas').addEventListener('input', pintarBloqueCuotas);

  document.getElementById('saveMovTC').onclick = ()=>{
    const tarjeta = document.getElementById('inMovTCTarjeta').value;
    const monto = currencyValue(document.getElementById('inMovTCMonto'));
    const descripcion = document.getElementById('inMovTCDesc').value.trim();
    if(!tarjeta){ showToast('Selecciona una tarjeta'); return; }
    if(!monto || monto<=0){ showToast('Escribe un monto válido'); return; }

    if(tcTipoSel === 'Pago'){
      const cuentaPago = document.getElementById('inMovTCCuentaPago').value;
      if(!cuentaPago){ showToast('Selecciona desde qué cuenta se paga'); return; }
      if(!alcanza(saldoCuenta(cuentaPago), monto)){
        showToast('No hay saldo suficiente en '+cuentaPago+' (disponible: '+fmt(saldoCuenta(cuentaPago))+')');
        return;
      }
      const linkId = uid();
      // Compras elegidas en la lista (solo las que siguen pendientes en esta tarjeta).
      pendLista = comprasPendientes(tarjeta);
      const elegidas = pendLista.filter(x=>pendSel.has(x.m.id));
      const abonos = elegidas.map(x=>({ x, a: abonoDe(x, pendSel.get(x.m.id)) }));
      const s = sumaPendSel();
      // Con compras elegidas el monto es su suma (si se cambió, la selección ya se quitó).
      const usarSeleccion = abonos.length && Math.abs(s.pagar - monto) <= 0.005;
      const compras = usarSeleccion ? abonos.map(({ x, a })=>({ id: x.m.id, c: a.c })) : [];
      // A la tarjeta solo vuelve el capital (libera cupo); el interés sale de la cuenta.
      const interes = usarSeleccion ? s.interes : 0;
      const alaTarjeta = redondear2(monto - interes);
      const nombres = usarSeleccion ? abonos.map(({ x, a })=>{
        const n = x.m.descripcion || 'compra';
        if(x.cuotas <= 1) return n;
        return a.c >= x.falta - 0.005 ? n + ' (total)' : n + ' (cuota ' + (x.pagadas + 1) + '/' + x.cuotas + ')';
      }) : [];
      const desc = descripcion || (nombres.length ? ('Pago de ' + nombres.join(', ')).slice(0, 200) : '');
      registrarMovimiento('Egreso', cuentaPago, monto, 'Pago tarjeta ' + tarjeta + (desc ? ' · '+desc : '') + (interes > 0 ? ' (incluye ' + fmt(interes) + ' de interés)' : ''), linkId);
      registrarMovimientoTC('Pago', tarjeta, alaTarjeta, desc, cuentaPago, linkId, '', compras);
      pendSel.clear();
      toggleOverlay('overlayMovTC', false);
      showToast(compras.length
        ? 'Pago registrado: ' + (compras.length === 1 ? '1 compra' : compras.length + ' compras') + ' abonada' + (compras.length === 1 ? '' : 's') + ' y descontado de ' + cuentaPago
        : 'Pago registrado: cupo liberado y descontado de ' + cuentaPago);
      return;
    }

    // Compra
    if(!alcanza(cupoDisponible(tarjeta), monto)){
      showToast('No hay cupo suficiente en '+tarjeta+' (disponible: '+fmt(cupoDisponible(tarjeta))+')');
      return;
    }
    const cuotas = cuotasCompra();
    if(!Number.isFinite(cuotas)){ showToast('El número de cuotas debe estar entre 1 y 120'); return; }
    const conInteres = cuotas > 1 && isOn('swCompraInteres');
    const ea = conInteres ? tasaValue(document.getElementById('inCompraEA')) : 0;
    if(conInteres && (!isFinite(ea) || ea<=0 || ea>200)){ showToast('Escribe la tasa E.A. de las cuotas (entre 0% y 200%)'); return; }
    // Se valida la programación ANTES de guardar la compra: antes la compra se
    // guardaba aunque las cuotas estuvieran mal, y al corregir y reintentar quedaba duplicada.
    const programar = isOn('swProgramarCompra');
    let plan = null;
    if(programar){
      const fechaVal = document.getElementById('inCompraFecha').value;
      const cuentaCuotas = document.getElementById('inCompraCuenta').value;
      if(!fechaVal || !Number.isFinite(new Date(fechaVal).getTime())){ showToast('Falta la fecha del primer pago para programarlo'); return; }
      if(!cuentaCuotas || !data.cuentas.some(c=>c.nombre===cuentaCuotas)){ showToast('Falta la cuenta que pagará las cuotas'); return; }
      const inicio = new Date(fechaVal).toISOString();
      plan = {
        id: uid(), tarjeta, cuenta: cuentaCuotas, cuotasTotal: cuotas, cuotasPagadas: 0,
        montoCuota: calcularCuotaFija(monto, cuotas, ea),
        capitalCuota: monto / cuotas, // solo el capital libera cupo en la tarjeta
        descripcion, interesEA: ea,
        inicio, proxima: inicio, activo: true
      };
    }

    const compra = registrarMovimientoTC('Compra', tarjeta, monto, descripcion, null, null, document.getElementById('inMovTCCategoria').value);
    compra.cuotas = cuotas;
    compra.ea = ea;
    // Se liga el plan a su compra: si la compra se elimina, también se cancelan sus cuotas.
    if(plan){
      plan.compraId = compra.id;
      data.planesCuotas.push(plan);
    }
    save();
    render();
    showToast(plan ? 'Compra guardada y pago automático programado a ' + cuotas + ' cuota' + (cuotas === 1 ? '' : 's')
      : cuotas > 1 ? 'Compra registrada a ' + cuotas + ' cuotas de ' + fmt(calcularCuotaFija(monto, cuotas, ea)) : 'Compra registrada');
    toggleOverlay('overlayMovTC', false);
  };
  // ---------- Eliminar movimientos (cuentas y tarjetas) ----------
  // El saldo de cada cuenta y el cupo de cada tarjeta se calculan sumando sus
  // movimientos, así que al borrar uno el saldo se corrige solo.
  // Movimientos ligados (mismo groupId): el pago de una tarjeta crea un egreso en la
  // cuenta y un pago en la tarjeta. Se borran juntos para que nada quede descuadrado.
  function relacionadosDe(origen, m){
    const cuenta = [], tc = [];
    (origen === 'tc' ? tc : cuenta).push(m);
    if(m.groupId){
      data.movimientos.forEach(x=>{ if(x.groupId === m.groupId && !cuenta.includes(x)) cuenta.push(x); });
      data.movimientosTC.forEach(x=>{ if(x.groupId === m.groupId && !tc.includes(x)) tc.push(x); });
    }
    // Compra a cuotas: el plan que nació con esta compra se cancela con ella.
    const plan = (origen === 'tc' && m.tipo === 'Compra') ? data.planesCuotas.find(p=>p.compraId === m.id) || null : null;
    return { cuenta, tc, plan };
  }
  function buscarMovimiento(origen, id){
    return (origen === 'tc' ? data.movimientosTC : data.movimientos).find(x=>x.id === id) || null;
  }
  function eliminarMovimiento(origen, id){
    const m = buscarMovimiento(origen, id);
    if(!m) return false;
    const rel = relacionadosDe(origen, m);
    const donde = origen === 'tc' ? 'la tarjeta ' + m.tarjeta : 'la cuenta ' + m.cuenta;
    let aviso = `¿Eliminar este ${m.tipo.toLowerCase()} de ${fmt(m.monto)} en ${donde}?`;
    if(m.descripcion) aviso += `\n“${m.descripcion}”`;
    const ligados = rel.cuenta.length + rel.tc.length - 1;
    if(ligados > 0) aviso += `\n\nEstá ligado a ${ligados === 1 ? 'otro movimiento' : ligados + ' movimientos'} (pago de tarjeta): también se eliminará, para que la cuenta y la tarjeta queden cuadradas.`;
    if(rel.plan && rel.plan.activo && rel.plan.cuotasPagadas < rel.plan.cuotasTotal){
      aviso += `\n\nTambién se cancelarán las ${rel.plan.cuotasTotal - rel.plan.cuotasPagadas} cuota(s) automáticas que faltan de esta compra.`;
    }
    aviso += origen === 'tc' ? '\n\nEl cupo disponible se ajusta solo.' : '\n\nEl saldo se ajusta solo.';
    aviso += ' No se puede deshacer.';
    if(!confirm(aviso)) return false;

    const idsCuenta = new Set(rel.cuenta.map(x=>x.id));
    const idsTC = new Set(rel.tc.map(x=>x.id));
    data.movimientos = data.movimientos.filter(x=>!idsCuenta.has(x.id));
    data.movimientosTC = data.movimientosTC.filter(x=>!idsTC.has(x.id));
    if(rel.plan) data.planesCuotas = data.planesCuotas.filter(p=>p !== rel.plan);
    save();
    // También fuera de la hoja de Google (o de la cola, si aún no se había subido).
    [...idsCuenta, ...idsTC].forEach(quitarDeSheet);
    saldosPendiente = true;
    savePendingRows();
    render();
    programarSync();
    const total = idsCuenta.size + idsTC.size;
    logSecurityEvent('movimiento_eliminado', total + ' movimiento(s)');
    showToast(total > 1 ? `🗑 ${total} movimientos eliminados` : '🗑 Movimiento eliminado');
    return true;
  }

  // ---------- Detalle de un movimiento (al tocarlo) ----------
  let detalleActual = null;
  function abrirDetalleMovimiento(origen, id){
    const m = buscarMovimiento(origen, id);
    if(!m) return;
    detalleActual = { origen, id };
    const esEntrada = m.tipo === 'Ingreso' || m.tipo === 'Pago';
    document.getElementById('detTitulo').textContent = m.tipo + (origen === 'tc' ? ' de tarjeta' : '');
    const monto = document.getElementById('detMonto');
    // Los montos de los movimientos siempre se ven: el ojo solo oculta los saldos de las cuentas.
    monto.textContent = (esEntrada ? '+ ' : '− ') + fmt(m.monto);
    monto.className = 'det-monto num ' + (esEntrada ? 'in' : 'out');
    const filas = [
      [origen === 'tc' ? 'Tarjeta' : 'Cuenta', origen === 'tc' ? m.tarjeta : m.cuenta],
      ['Fecha', new Date(m.fecha).toLocaleString('es-CO', {day:'2-digit', month:'long', year:'numeric', hour:'2-digit', minute:'2-digit'})],
      ['Categoría', m.categoria || ''],
      ['Descripción', m.descripcion || ''],
      ['Cuenta origen', m.cuentaRelacionada || ''],
      ['Compras pagadas', origen === 'tc' && m.tipo === 'Pago' && m.compras && m.compras.length
        ? m.compras.map(a=>{ const c = data.movimientosTC.find(x=>x.id === a.id); return c ? (c.descripcion || 'Compra') + ' (' + fmt(a.c || c.monto) + ')' : null; }).filter(Boolean).join(', ') : ''],
      ['Cuotas', origen === 'tc' && m.tipo === 'Compra' && (m.cuotas || 1) > 1
        ? m.cuotas + ' cuotas de ' + fmt(calcularCuotaFija(m.monto, m.cuotas, m.ea || 0)) + ((m.ea || 0) > 0 ? ' · ' + mostrarTasa(m.ea) + '% E.A.' : ' · sin interés') : '']
    ].filter(f=>f[1]);
    const box = document.getElementById('detFilas');
    box.textContent = '';
    filas.forEach(([k, v])=>{
      const row = document.createElement('div'); row.className = 'det-fila';
      const a = document.createElement('span'); a.textContent = k;
      const b = document.createElement('span'); b.textContent = v;
      row.append(a, b); box.appendChild(row);
    });
    const rel = relacionadosDe(origen, m);
    const ligados = rel.cuenta.length + rel.tc.length - 1;
    document.getElementById('detNota').textContent = ligados > 0
      ? 'Este movimiento está ligado a un pago de tarjeta: si lo eliminas, también se elimina su pareja.'
      : 'Consejo: desliza el movimiento a la derecha para editarlo o a la izquierda para eliminarlo.';
    toggleOverlay('overlayMovDetalle', true);
  }
  document.getElementById('detCerrar').onclick = ()=>toggleOverlay('overlayMovDetalle', false);
  document.getElementById('detEliminar').onclick = ()=>{
    if(!detalleActual) return;
    if(eliminarMovimiento(detalleActual.origen, detalleActual.id)){
      toggleOverlay('overlayMovDetalle', false);
      detalleActual = null;
    }
  };

  document.getElementById('detEditar').onclick = ()=>{
    if(!detalleActual) return;
    const d = detalleActual;
    toggleOverlay('overlayMovDetalle', false);
    setTimeout(()=>abrirEdicion(d.origen, d.id), 120);
  };

  // ---------- Editar un movimiento (cuentas y tarjetas) ----------
  // Se puede cambiar todo: tipo, cuenta/tarjeta, categoría, monto, fecha y descripción.
  // Movimientos ligados (pago de tarjeta = egreso en la cuenta + pago en la tarjeta):
  // el tipo y la cuenta/tarjeta quedan fijos, y el monto y la fecha se cambian en los
  // dos para que nada quede descuadrado. Las cuotas automáticas (monto distinto en cada
  // lado) y las compras con cuotas programadas no cambian de monto.
  // En la hoja de Google, la fila vieja se borra y se agrega la nueva (con id nuevo).
  let edicion = null; // { origen, id, tipo }
  function fechaLocalInput(iso){
    const d = new Date(iso);
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  function restriccionesEdicion(origen, m){
    const rel = relacionadosDe(origen, m);
    const todos = [...rel.cuenta, ...rel.tc];
    const ligado = todos.length > 1;
    const montosIguales = todos.every(x=>Math.abs(x.monto - m.monto) < 0.005);
    const conCuotas = !!(rel.plan);
    return { rel, ligado, montoFijo: (ligado && !montosIguales) || conCuotas, conCuotas };
  }
  function pintarTipoEdicion(){
    const tc = edicion.origen === 'tc';
    const a = document.getElementById('edTipoA'), b = document.getElementById('edTipoB');
    a.textContent = tc ? 'Compra' : 'Ingreso';
    b.textContent = tc ? 'Pago' : 'Egreso';
    const t = edicion.tipo;
    a.className = t === a.textContent ? (tc ? 'sel out' : 'sel in') : '';
    b.className = t === b.textContent ? (tc ? 'sel in' : 'sel out') : '';
    // Categorías: ingresos o egresos; las compras de tarjeta usan las de egresos; los pagos no tienen.
    const sinCat = tc && t === 'Pago';
    document.getElementById('edCatField').style.display = sinCat ? 'none' : 'block';
    if(!sinCat) poblarCategorias('edCategoria', t === 'Ingreso' ? 'Ingreso' : 'Egreso');
  }
  function abrirEdicion(origen, id){
    const m = buscarMovimiento(origen, id);
    if(!m) return;
    const r = restriccionesEdicion(origen, m);
    edicion = { origen, id, tipo: m.tipo, r };
    const tc = origen === 'tc';
    document.getElementById('edTitulo').textContent = tc ? 'Editar movimiento de tarjeta' : 'Editar movimiento';
    document.getElementById('edDondeLbl').textContent = tc ? 'Tarjeta' : 'Cuenta';
    const sel = document.getElementById('edDonde');
    const lista = tc ? data.tarjetas : data.cuentas;
    sel.innerHTML = lista.map(x=>`<option value="${escapeHtml(x.nombre)}">${emojiPrefijo(x.emoji)}${escapeHtml(x.nombre)}</option>`).join('');
    sel.value = tc ? m.tarjeta : m.cuenta;
    pintarTipoEdicion();
    document.getElementById('edCategoria').value = categoriaValida(m.tipo === 'Ingreso' ? 'Ingreso' : 'Egreso', m.categoria) || '';
    document.getElementById('edMonto').value = montoAInput(m.monto);
    const f = document.getElementById('edFecha');
    f.value = fechaLocalInput(m.fecha);
    f.max = fechaLocalInput(new Date().toISOString());
    document.getElementById('edDesc').value = m.descripcion || '';
    // Lo que no se puede cambiar queda bloqueado, con la razón.
    document.getElementById('edTipoA').disabled = document.getElementById('edTipoB').disabled = r.ligado;
    sel.disabled = r.ligado;
    document.getElementById('edMonto').disabled = r.montoFijo;
    const notas = [];
    if(r.ligado) notas.push('Está ligado a un pago de tarjeta: el tipo y la ' + (tc ? 'tarjeta' : 'cuenta') + ' no se cambian, y el monto y la fecha se actualizan también en su pareja.');
    if(r.conCuotas) notas.push('Esta compra tiene cuotas programadas: su monto no se puede cambiar (elimínala y regístrala de nuevo si el monto está mal).');
    else if(r.montoFijo) notas.push('Es una cuota automática: su monto no se puede cambiar.');
    document.getElementById('edNota').textContent = notas.join(' ');
    document.getElementById('edNota').style.display = notas.length ? 'block' : 'none';
    toggleOverlay('overlayEditMov', true);
  }
  attachCurrencyInput(document.getElementById('edMonto'));
  document.getElementById('edTipoA').onclick = ()=>{ if(!edicion || edicion.r.ligado) return; edicion.tipo = edicion.origen === 'tc' ? 'Compra' : 'Ingreso'; pintarTipoEdicion(); };
  document.getElementById('edTipoB').onclick = ()=>{ if(!edicion || edicion.r.ligado) return; edicion.tipo = edicion.origen === 'tc' ? 'Pago' : 'Egreso'; pintarTipoEdicion(); };
  document.getElementById('edCancelar').onclick = ()=>{ toggleOverlay('overlayEditMov', false); edicion = null; };

  // Fila de la hoja para un movimiento de tarjeta (igual que al registrarlo).
  function encolarMovimientoTCSheet(m){
    encolarMovimientoSheet({ id: m.id, tipo: m.tipo, cuenta: 'TC: ' + m.tarjeta, monto: m.monto,
      descripcion: m.descripcion + (m.cuentaRelacionada ? ' · Cuenta origen: ' + m.cuentaRelacionada : ''),
      categoria: m.categoria || '', fecha: m.fecha });
  }
  // Cambia el id (para la hoja: se borra la fila vieja y se agrega la nueva) y reencola.
  function reemplazarEnHoja(m, esTC){
    const viejo = m.id;
    m.id = uid();
    data.planesCuotas.forEach(p=>{ if(p.compraId === viejo) p.compraId = m.id; });
    data.movimientosTC.forEach(x=>{ if(x.tipo === 'Pago' && x.compras) x.compras.forEach(a=>{ if(a.id === viejo) a.id = m.id; }); });
    quitarDeSheet(viejo);
    if(esTC) encolarMovimientoTCSheet(m); else encolarMovimientoSheet(m);
  }

  document.getElementById('edGuardar').onclick = ()=>{
    if(!edicion) return;
    const { origen, id, r } = edicion;
    const m = buscarMovimiento(origen, id);
    if(!m){ toggleOverlay('overlayEditMov', false); return; }
    const tc = origen === 'tc';
    const tipo = edicion.tipo;
    const donde = document.getElementById('edDonde').value;
    const monto = r.montoFijo ? m.monto : currencyValue(document.getElementById('edMonto'));
    const fechaVal = document.getElementById('edFecha').value;
    const fecha = new Date(fechaVal);
    const descripcion = cleanText(document.getElementById('edDesc').value.trim());
    const categoria = (tc && tipo === 'Pago') ? '' : categoriaValida(tipo === 'Ingreso' ? 'Ingreso' : 'Egreso', document.getElementById('edCategoria').value);
    if(!(tc ? data.tarjetas : data.cuentas).some(x=>x.nombre === donde)){ showToast(tc ? 'Selecciona una tarjeta' : 'Selecciona una cuenta'); return; }
    if(!monto || monto <= 0){ showToast('Escribe un monto válido'); return; }
    if(!fechaVal || !Number.isFinite(fecha.getTime())){ showToast('Escribe una fecha válida'); return; }
    if(fecha.getTime() > Date.now() + 60000){ showToast('La fecha no puede ser en el futuro'); return; }

    // Saldo / cupo: se revisa como si el movimiento original no existiera.
    if(!tc){
      const efectoViejo = m.cuenta === donde ? (m.tipo === 'Ingreso' ? m.monto : -m.monto) : 0;
      const base = saldoCuenta(donde) - efectoViejo;
      if(tipo === 'Egreso' && !alcanza(base, monto)){ showToast('No hay saldo suficiente en ' + donde + ' (disponible: ' + fmt(base) + ')'); return; }
    } else {
      const efectoViejo = m.tarjeta === donde ? (m.tipo === 'Pago' ? m.monto : -m.monto) : 0;
      const base = cupoDisponible(donde) - efectoViejo;
      if(tipo === 'Compra' && !alcanza(base, monto)){ showToast('No hay cupo suficiente en ' + donde + ' (disponible: ' + fmt(base) + ')'); return; }
    }
    // Pareja ligada (pago de tarjeta): el egreso de la cuenta también debe alcanzar.
    if(r.ligado && !r.montoFijo){
      for(const x of r.rel.cuenta){
        if(x === m || x.tipo !== 'Egreso') continue;
        const base = saldoCuenta(x.cuenta) + x.monto;
        if(!alcanza(base, monto)){ showToast('No hay saldo suficiente en ' + x.cuenta + ' para ese pago (disponible: ' + fmt(base) + ')'); return; }
      }
    }

    const iso = fecha.toISOString();
    const etiqueta = fecha.toLocaleDateString('es-CO', {day:'2-digit', month:'short'});
    // El movimiento editado
    m.tipo = tipo;
    if(tc) m.tarjeta = donde; else m.cuenta = donde;
    m.monto = monto; m.fecha = iso; m.fechaLabel = etiqueta;
    m.descripcion = descripcion; m.categoria = categoria;
    reemplazarEnHoja(m, tc);
    // Su pareja ligada: mismo monto (si se puede) y misma fecha.
    if(r.ligado){
      r.rel.cuenta.forEach(x=>{ if(x === m) return; if(!r.montoFijo) x.monto = monto; x.fecha = iso; x.fechaLabel = etiqueta; reemplazarEnHoja(x, false); });
      r.rel.tc.forEach(x=>{ if(x === m) return; if(!r.montoFijo) x.monto = monto; x.fecha = iso; x.fechaLabel = etiqueta; reemplazarEnHoja(x, true); });
    }
    save();
    saldosPendiente = true;
    savePendingRows();
    render();
    programarSync();
    toggleOverlay('overlayEditMov', false);
    edicion = null;
    logSecurityEvent('movimiento_editado', (tc ? 'tarjeta' : 'cuenta'));
    showToast('✏️ Movimiento actualizado');
  };

  // ---------- Deslizar para eliminar ----------
  // Deslizar un movimiento de derecha a izquierda deja ver el botón rojo "Eliminar".
  // - El movimiento sigue al dedo cuadro a cuadro (requestAnimationFrame) y, al soltar,
  //   se acomoda con una animación suave según la distancia y la velocidad del gesto.
  // - Un deslizamiento largo (más de media fila) pide eliminar de una vez.
  // - Deslizar a la derecha o tocar fuera cierra el que esté abierto.
  // Con touch-action: pan-y el desplazamiento vertical de la lista sigue siendo nativo.
  function activarDeslizar(lista){
    if(!lista) return;
    const ABIERTO = 96;                 // ancho del botón rojo cuando queda abierto
    const CURVA = 'transform .32s cubic-bezier(.22,.9,.3,1)';
    let act = null, abierto = null, ultimoArrastre = 0, raf = 0;
    const itemDe = w => w.querySelector('.mov-item');
    const EDITAR = 80;                  // distancia hacia la derecha para abrir la edición
    function pintar(w, x, animar){
      const item = itemDe(w);
      if(!item) return;
      item.style.transition = animar ? CURVA : 'none';
      item.style.transform = x ? `translate3d(${x}px,0,0)` : '';
      w.style.setProperty('--p', String(Math.min(1, Math.max(0, -x / ABIERTO))));
      w.style.setProperty('--pe', String(Math.min(1, Math.max(0, x / EDITAR))));
      w.classList.toggle('completo', -x > (w.clientWidth || 300) * 0.55);
      // Hacia la derecha se ve el botón azul de editar (y no el rojo de eliminar).
      if(x > 0) w.classList.add('editando'); else if(!animar) w.classList.remove('editando');
      w.classList.toggle('listo-editar', x >= EDITAR);
    }
    function cerrar(w){
      if(!w) return;
      pintar(w, 0, true);
      w.classList.remove('abierto', 'completo', 'listo-editar');
      w.classList.add('cerrando');
      setTimeout(()=>w.classList.remove('cerrando', 'editando'), 340);
      delete w.dataset.offset;
      if(abierto === w) abierto = null;
    }
    function abrir(w){
      pintar(w, -ABIERTO, true);
      w.classList.add('abierto');
      w.dataset.offset = String(-ABIERTO);
      abierto = w;
    }
    function borrar(w){
      pintar(w, -(w.clientWidth || 300), true);
      setTimeout(()=>{
        if(eliminarMovimiento(w.dataset.origen, w.dataset.id)) abierto = null; else cerrar(w);
      }, 230);
    }
    lista.addEventListener('pointerdown', ev=>{
      const item = ev.target.closest('.mov-item');
      if(!item || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
      const w = item.parentElement;
      if(abierto && abierto !== w) cerrar(abierto);
      act = { w, item, x0: ev.clientX, y0: ev.clientY, base: Number(w.dataset.offset) || 0, x: Number(w.dataset.offset) || 0,
              horizontal: null, pid: ev.pointerId, vx: 0, lastX: ev.clientX, lastT: ev.timeStamp };
    });
    lista.addEventListener('pointermove', ev=>{
      if(!act || ev.pointerId !== act.pid) return;
      const dx = ev.clientX - act.x0, dy = ev.clientY - act.y0;
      if(act.horizontal === null){
        if(Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        act.horizontal = Math.abs(dx) > Math.abs(dy) * 1.2;
        // Izquierda: eliminar. Derecha: editar (o cerrar uno que tenga abierto el botón de eliminar).
        if(!act.horizontal){ act = null; return; }
        act.editar = dx > 0 && !act.base;
        act.w.classList.add('arrastrando');
        try{ act.item.setPointerCapture(ev.pointerId); }catch(e){}
      }
      const dt = ev.timeStamp - act.lastT;
      if(dt > 0) act.vx = 0.7 * ((ev.clientX - act.lastX) / dt) + 0.3 * act.vx;
      act.lastX = ev.clientX; act.lastT = ev.timeStamp;
      const ancho = act.w.clientWidth || 300;
      // Al editar, el movimiento sigue al dedo hasta el umbral y después avanza con resistencia.
      act.x = act.editar
        ? (dx <= EDITAR ? Math.max(0, dx) : EDITAR + (dx - EDITAR) * 0.35)
        : Math.max(-ancho, Math.min(0, act.base + dx));
      if(!raf) raf = requestAnimationFrame(()=>{ raf = 0; if(act && act.horizontal) pintar(act.w, act.x, false); });
    });
    const soltar = ev=>{
      if(!act || ev.pointerId !== act.pid) return;
      const a = act; act = null;
      if(raf){ cancelAnimationFrame(raf); raf = 0; }
      a.w.classList.remove('arrastrando');
      if(!a.horizontal) return;
      ultimoArrastre = Date.now();
      const ancho = a.w.clientWidth || 300;
      if(ev.type === 'pointercancel'){ if(a.base) abrir(a.w); else cerrar(a.w); return; }
      if(a.editar){
        const ir = a.x >= EDITAR || (a.vx > 0.5 && a.x > EDITAR * 0.4);
        cerrar(a.w);
        if(ir) setTimeout(()=>abrirEdicion(a.w.dataset.origen, a.w.dataset.id), 120);
        return;
      }
      // Eliminar de una vez solo con un deslizamiento largo (más de media fila); uno rápido pero corto solo abre el botón.
      if(-a.x > ancho * 0.55){ borrar(a.w); return; }
      if(a.vx > 0.3) { cerrar(a.w); return; }
      if(a.vx < -0.3 || -a.x > ABIERTO * 0.45) abrir(a.w); else cerrar(a.w);
    };
    lista.addEventListener('pointerup', soltar);
    lista.addEventListener('pointercancel', soltar);
    // En el iPhone, una vez que el gesto es horizontal, la página no debe moverse.
    lista.addEventListener('touchmove', ev=>{ if(act && act.horizontal) ev.preventDefault(); }, { passive: false });
    // Tocar en cualquier otro lugar cierra el que esté abierto.
    document.addEventListener('pointerdown', ev=>{ if(abierto && !abierto.contains(ev.target)) cerrar(abierto); }, true);
    lista.addEventListener('click', ev=>{
      const w = ev.target.closest('.mov-swipe');
      if(!w) return;
      if(ev.target.closest('.mov-del')){ borrar(w); return; }
      if(ev.target.closest('.mov-edit')) return;
      if(Date.now() - ultimoArrastre < 350) return; // fue un arrastre, no un toque
      if(w.classList.contains('abierto')){ cerrar(w); return; }
      abrirDetalleMovimiento(w.dataset.origen, w.dataset.id);
    });
    lista.addEventListener('keydown', ev=>{
      if(ev.key !== 'Enter' && ev.key !== ' ') return;
      const w = ev.target.closest('.mov-swipe');
      if(!w) return;
      ev.preventDefault();
      abrirDetalleMovimiento(w.dataset.origen, w.dataset.id);
    });
  }  activarDeslizar(document.getElementById('movList'));
  activarDeslizar(document.getElementById('movListTC'));

  // ---------- Google Sheets ----------
  // Diseño de la sincronización:
  // - Cada movimiento se guarda primero en el teléfono y se agrega a una cola
  //   persistente (pendingRows, en localStorage). Nada se pierde si falla la red,
  //   si vence el token o si se cierra la app a mitad de camino.
  // - Una sola tarea sube la cola a la vez (queueSync), así nunca hay dos
  //   creaciones de hoja en paralelo ni carreras sobre columnMap.
  // - Toda respuesta de Google se revisa (sheetsFetch): un error HTTP ya no se
  //   muestra como "Sincronizado".
  // - Sin interacción del usuario nunca se abre la ventana de Google (el navegador
  //   la bloquearía y la promesa quedaba colgada para siempre). Si el token venció,
  //   la línea de estado lo indica y un toque la vuelve a pedir.
  const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';
  let pendingRows = [];
  let pendingBorrar = [];
  const MOV_ID_RE = /^[A-Za-z0-9]{1,40}$/;
  let saldosPendiente = false;
  let syncEnCurso = false;
  let estiloIntentadoEnSesion = false;

  function errorTexto(e){
    if(e && e.message) return String(e.message);
    if(typeof e === 'string') return e;
    try{ return JSON.stringify(e); }catch(_){ return 'Error desconocido'; }
  }

  function loadPendingRows(){
    const v = readJson(localStorage.getItem(PENDING_KEY));
    const rows = v && typeof v === 'object' && !Array.isArray(v) ? v.rows : v;
    saldosPendiente = !!(v && v.saldos);
    // Ids de movimientos eliminados que hay que quitar también de la hoja.
    pendingBorrar = (v && Array.isArray(v.borrar) ? v.borrar : []).map(String).filter(id=>MOV_ID_RE.test(id)).slice(-1000);
    if(!Array.isArray(rows)) return [];
    // Filas de 6 columnas (versiones anteriores, sin id) o de 7 (con id en la columna G).
    return rows.filter(r=>Array.isArray(r) && (r.length === 6 || r.length === 7)).slice(-MAX_RECORDS).map(r=>{
      const fila = r.slice(0, 6).map((x,i)=>{
        if(i === 2) return safeAmount(x);
        return sheetSafe(cleanText(String(x === null || x === undefined ? '' : x), 300));
      });
      fila.push(MOV_ID_RE.test(String(r[6] || '')) ? String(r[6]) : '');
      return fila;
    });
  }
  function savePendingRows(){
    try{ localStorage.setItem(PENDING_KEY, JSON.stringify({rows: pendingRows, saldos: saldosPendiente, borrar: pendingBorrar})); }catch(e){}
  }
  function encolarMovimientoSheet(m){
    pendingRows.push([
      fechaHoraSheets(new Date(m.fecha)), m.tipo, m.monto,
      sheetSafe(m.cuenta), sheetSafe(m.descripcion||''), sheetSafe(m.categoria||''),
      MOV_ID_RE.test(String(m.id || '')) ? String(m.id) : ''
    ]);
    if(pendingRows.length > MAX_RECORDS && !syncEnCurso) pendingRows.splice(0, pendingRows.length - MAX_RECORDS);
    saldosPendiente = true;
    savePendingRows();
  }
  function marcarSaldosSheet(){
    saldosPendiente = true;
    savePendingRows();
    programarSync();
  }
  function syncHabilitado(){ return !!settings.syncActivo && !!settings.sheetId; }
  function hayAlgoQueSubir(){ return pendingRows.length > 0 || pendingBorrar.length > 0 || saldosPendiente || !!settings.saldosHeaderDirty; }

  // Quita un movimiento eliminado de la hoja: si aún no se había subido, basta con
  // sacarlo de la cola; si ya está en la hoja, se anota su id para borrar su fila.
  function quitarDeSheet(id){
    if(!MOV_ID_RE.test(String(id || ''))) return;
    const i = pendingRows.findIndex(r=>r[6] === id);
    // Durante una subida no se toca la cola (se desordenaría el lote en curso).
    if(i >= 0 && !syncEnCurso){ pendingRows.splice(i, 1); return; }
    if(!pendingBorrar.includes(id)) pendingBorrar.push(id);
  }

  function programarSync(){
    clearTimeout(reintentoTimer);
    if(!settings.syncActivo || !hayAlgoQueSubir()) return Promise.resolve();
    return queueSync(()=>flushSheets());
  }

  // ---------- Subida inmediata ----------
  // La sesión de Google dura ~1 hora y Google no da forma de renovarla en silencio.
  // Antes, pasada esa hora, cada movimiento quedaba "sin subir" hasta tocar la línea de
  // estado. Ahora, al tocar cualquier botón de la app (por ejemplo "Guardar") con algo
  // pendiente y la sesión vencida, se renueva en ese mismo toque —el navegador solo deja
  // abrir la ventana de Google dentro de un toque— y se sube enseguida. Como el permiso
  // ya estaba dado, Google suele responder solo, sin pedir nada.
  let renovacionPausadaHasta = 0;
  function renovarSesionEnToque(ev){
    if(!settings.syncActivo || bloqueada || tokenVigente() || tokenInteractivoP) return;
    if(!hayAlgoQueSubir() || Date.now() < renovacionPausadaHasta) return;
    if(!navigator.onLine) return;
    const t = ev && ev.target && ev.target.closest ? ev.target : null;
    // La línea de estado y "Conectar" ya piden la sesión por su cuenta.
    if(t && t.closest('#statusLine, #btnConnect, #lockScreen')) return;
    if(typeof google === 'undefined' || !google.accounts || !google.accounts.oauth2) return;
    getToken(true).then(()=>{
      lastError = null;
      return programarSync();
    }).catch(e=>{
      // Si la persona cerró la ventana o el navegador la bloqueó, no se insiste en cada
      // toque: se vuelve a intentar en 10 minutos (o al tocar la línea de estado).
      renovacionPausadaHasta = Date.now() + 10 * 60000;
      lastError = errorTexto(e);
      renderSyncStatus();
    });
  }
  // Fase de "burbuja" en el documento: corre DESPUÉS del botón tocado, cuando el
  // movimiento ya está en la cola, y todavía dentro del mismo toque.
  document.addEventListener('click', renovarSesionEnToque);

  // Si falló por la red (sin señal, Google lento…), se reintenta solo, cada vez más
  // espaciado, y también apenas el teléfono recupera la conexión o se vuelve a la app.
  let reintentoTimer = null, reintentos = 0;
  function esErrorDeSesion(msg){ return /token-expired|sesión de google venció|popup|access_denied|no-client-id/i.test(String(msg || '')); }
  function programarReintento(){
    clearTimeout(reintentoTimer);
    if(!lastError || esErrorDeSesion(lastError) || !hayAlgoQueSubir()) return;
    const espera = Math.min(5 * 60000, 5000 * Math.pow(2, Math.min(reintentos, 6)));
    reintentos++;
    reintentoTimer = setTimeout(()=>programarSync(), espera);
  }
  window.addEventListener('online', ()=>{ reintentos = 0; programarSync(); });
  document.addEventListener('visibilitychange', ()=>{
    if(document.visibilityState === 'visible' && tokenVigente()) programarSync();
  });

  let syncQueue = Promise.resolve();
  function queueSync(taskFn){
    syncQueue = syncQueue.then(taskFn).catch(()=>{}).then(()=> new Promise(r=>setTimeout(r,150)));
    return syncQueue;
  }

  // Lo llama el toque en la línea de estado. getToken(true) se invoca de forma
  // síncrona dentro del gesto del usuario para que el navegador permita la ventana de Google.
  function reintentarSyncInteractivo(){
    const tokenP = getToken(true);
    tokenP.then(()=>{
      settings.syncActivo = true; saveSettingsLS();
      return queueSync(()=>flushSheets());
    }).then(()=>{
      if(lastError) showError(lastError, 'No se pudo sincronizar');
      else showToast('Sincronizado con Google Sheets ✅');
    }).catch(e=>{
      lastError = errorTexto(e);
      renderSyncStatus();
      showError(lastError, 'No se pudo sincronizar');
    });
  }

  function readCachedToken(){
    const c = readJson(localStorage.getItem(TOKEN_KEY));
    if(!c || typeof c.access_token !== 'string' || !Number.isFinite(c.expires_at)) return null;
    // Vencido: se borra el token y queda solo la marca de que ya hubo sesión (para renovar sin
    // volver a elegir la cuenta).
    if(c.access_token && c.expires_at <= Date.now()){
      c.access_token = '';
      try{ localStorage.setItem(TOKEN_KEY, JSON.stringify({access_token: '', expires_at: c.expires_at})); }catch(e){}
    }
    return c;
  }

  let onTokenResponse = null, onTokenError = null;
  // Token de la primera conexión cuando incluye los permisos de Apps Script: vive solo en
  // memoria (nunca en localStorage) y vence en una hora.
  let tokenMemoria = null; // { access_token, expires_at }
  const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
  function getTokenClient(){
    if(!HARDCODED_CLIENT_ID || HARDCODED_CLIENT_ID.indexOf('PEGA_AQUI') === 0 || typeof google === 'undefined' || !google.accounts || !google.accounts.oauth2) return null;
    if(!tokenClient){
      tokenClient = google.accounts.oauth2.initTokenClient({
        client_id: HARDCODED_CLIENT_ID,
        scope: 'https://www.googleapis.com/auth/drive.file',
        callback: (resp)=>{ if(onTokenResponse) onTokenResponse(resp); },
        // Sin esto, si la ventana se bloquea o el usuario la cierra, Google no avisa
        // por "callback" y la promesa de getToken nunca terminaba.
        error_callback: (err)=>{ if(onTokenError) onTokenError(err); }
      });
    }
    return tokenClient;
  }

  // conScript: en la primera conexión se piden en UNA sola ventana Drive y los permisos
  // para crear la bandeja (botones rápidos + intereses de cada noche).
  function tokenVigente(){
    const c = readCachedToken();
    if(c && c.expires_at > Date.now() + 60000) return true;
    return !!(tokenMemoria && tokenMemoria.expires_at > Date.now() + 60000);
  }
  // Una sola ventana de Google a la vez: si ya hay una abierta (por ejemplo, la renovación
  // automática al tocar "Guardar"), las demás peticiones esperan esa misma respuesta.
  let tokenInteractivoP = null;
  function getToken(interactive, conScript){
    if(interactive && !conScript && !tokenVigente()){
      if(tokenInteractivoP) return tokenInteractivoP;
      tokenInteractivoP = pedirToken(true, false);
      const limpiar = ()=>{ tokenInteractivoP = null; };
      tokenInteractivoP.then(limpiar, limpiar);
      return tokenInteractivoP;
    }
    return pedirToken(interactive, conScript);
  }
  function pedirToken(interactive, conScript){
    return new Promise((resolve,reject)=>{
      const cached = readCachedToken();
      if(!conScript && cached && cached.expires_at > Date.now()+60000){ resolve(cached.access_token); return; }
      if(!conScript && tokenMemoria && tokenMemoria.expires_at > Date.now()+60000){ resolve(tokenMemoria.access_token); return; }
      if(!interactive){ reject(new Error('token-expired: la sesión de Google venció, toca para volver a iniciar sesión')); return; }
      const tc = getTokenClient();
      if(!tc){ reject(new Error(typeof google === 'undefined' ? 'failed to fetch: no cargó el inicio de sesión de Google' : 'no-client-id')); return; }
      let terminado = false;
      const fin = (token, err)=>{
        if(terminado) return;
        terminado = true;
        clearTimeout(timer);
        onTokenResponse = null; onTokenError = null;
        if(err) reject(err); else resolve(token);
      };
      const timer = setTimeout(()=>fin(null, new Error('timeout: Google no respondió al inicio de sesión')), 120000);
      onTokenResponse = (resp)=>{
        if(!resp || resp.error || !resp.access_token){
          fin(null, new Error((resp && (resp.error_description || resp.error)) || 'access_denied'));
          return;
        }
        const expires_at = Date.now() + (Number(resp.expires_in) || 3600)*1000;
        const oa = google.accounts.oauth2;
        if(conScript && oa.hasGrantedAnyScope && !oa.hasGrantedAnyScope(resp, DRIVE_SCOPE)){
          fin(null, new Error('access_denied: falta el permiso de Google Drive'));
          return;
        }
        if(conScript && oa.hasGrantedAllScopes && oa.hasGrantedAllScopes(resp, ...SCRIPT_SCOPES.split(' '))){
          // Con permisos de Apps Script: solo en memoria, también para crear la bandeja.
          tokenMemoria = { access_token: resp.access_token, expires_at };
          tokenScript = { token: resp.access_token, vence: expires_at, drive: true };
          try{ localStorage.removeItem(TOKEN_KEY); }catch(e){}
        } else {
          try{ localStorage.setItem(TOKEN_KEY, JSON.stringify({access_token: resp.access_token, expires_at})); }catch(e){}
        }
        fin(resp.access_token);
      };
      onTokenError = (err)=> fin(null, new Error('popup ' + ((err && err.type) || 'closed')));
      // Primera conexión: siempre el selector de cuentas de Google (select_account), para que
      // cada persona elija su propia cuenta y no entre directo a la que ya tiene el navegador.
      // Las renovaciones usan prompt '' y siguen con la misma cuenta.
      tc.requestAccessToken(conScript
        ? { prompt: 'select_account consent', scope: DRIVE_SCOPE + ' ' + SCRIPT_SCOPES }
        : { prompt: cached ? '' : 'select_account consent' });
    });
  }

  async function sheetsFetch(token, url, opts){
    const o = opts || {};
    const headers = {'Authorization':'Bearer '+token};
    if(o.body) headers['Content-Type'] = 'application/json';
    const res = await fetch(url, {method: o.method || 'GET', headers, body: o.body});
    let j = null;
    try{ j = await res.json(); }catch(e){}
    if(!res.ok){
      const msg = (j && j.error && j.error.message) ? j.error.message : ('HTTP '+res.status);
      let err;
      if(res.status === 401){
        try{ localStorage.removeItem(TOKEN_KEY); }catch(e){}
        tokenMemoria = null;
        err = new Error('token-expired: ' + msg);
      } else {
        err = new Error(msg);
      }
      err.status = res.status;
      throw err;
    }
    return j || {};
  }

  function colLetter(idx0){
    let n = idx0 + 1, s = '';
    while(n>0){ const m=(n-1)%26; s = String.fromCharCode(65+m)+s; n=Math.floor((n-1)/26); }
    return s;
  }

  // ---------- Diseño de la hoja de Google (tonos claros, colores de Reckly) ----------
  // Paleta clara basada en la app: menta para ingresos, coral suave para egresos, azul
  // grisáceo para lo neutro, fondos casi blancos y texto tinta. Sin bordes pesados:
  // filas con bandas suaves, encabezados claros y líneas finas, como un panel moderno.
  const xlRgb = hex => ({red: parseInt(hex.slice(1,3),16)/255, green: parseInt(hex.slice(3,5),16)/255, blue: parseInt(hex.slice(5,7),16)/255});
  const XL = {
    tinta: xlRgb('#152238'), tintaSuave: xlRgb('#3C4A63'), gris: xlRgb('#7A8699'),
    linea: xlRgb('#E4E8F0'), blanco: xlRgb('#FFFFFF'), banda: xlRgb('#F7FAFC'),
    encabezado: xlRgb('#EAF6F1'), encabezadoTexto: xlRgb('#0E6E5C'),
    menta: xlRgb('#159A80'), mentaViva: xlRgb('#2DD4A7'), mentaClara: xlRgb('#E6F7F1'), mentaTexto: xlRgb('#0E6E5C'),
    coral: xlRgb('#E0786F'), rojo: xlRgb('#C1443C'), rojoClaro: xlRgb('#FDEEEC'), rojoTexto: xlRgb('#A8352E'),
    azulClaro: xlRgb('#EEF3FA'), azulTexto: xlRgb('#2B4A7A'), azulTab: xlRgb('#8FB3E0'),
    lilaClaro: xlRgb('#F3F0FD'), lilaTexto: xlRgb('#5B45A8'), grisTab: xlRgb('#C9D1DC')
  };
  const XL_FUENTE = 'Roboto';
  const XL_MONEDA = '"$ "#,##0.00;"-$ "#,##0.00';
  const XL_FECHA_HORA = 'dd mmm yyyy  hh:mm';

  async function sheetsBatchUpdate(token, sheetId, requests){
    if(!requests.length) return;
    await sheetsFetch(token, `${SHEETS_API}/${sheetId}:batchUpdate`, {method:'POST', body: JSON.stringify({requests})});
  }

  // Formato de celda a partir de opciones simples (los campos sin valor no se envían).
  function xlFmt(o){
    const f = {
      // La API exige tamaño de letra ENTERO: un 9.5 hacía rechazar todo el diseño.
      textFormat: { fontFamily: XL_FUENTE, fontSize: Math.round(o.size || 10), bold: !!o.bold, italic: !!o.italic, foregroundColorStyle: { rgbColor: o.color || XL.tintaSuave } },
      horizontalAlignment: o.align || 'LEFT',
      verticalAlignment: 'MIDDLE',
      wrapStrategy: o.wrap || 'OVERFLOW_CELL',
      padding: { left: 8, right: 8, top: 2, bottom: 2 }
    };
    if(o.bg) f.backgroundColorStyle = { rgbColor: o.bg };
    if(o.num) f.numberFormat = { type: o.numType || 'NUMBER', pattern: o.num };
    return f;
  }
  const XL_CAMPOS_FMT = 'userEnteredFormat(backgroundColorStyle,textFormat,horizontalAlignment,verticalAlignment,wrapStrategy,padding,numberFormat)';
  function xlRango(gid, r0, r1, c0, c1){
    const g = { sheetId: gid };
    if(r0 !== null && r0 !== undefined) g.startRowIndex = r0;
    if(r1 !== null && r1 !== undefined) g.endRowIndex = r1;
    if(c0 !== null && c0 !== undefined) g.startColumnIndex = c0;
    if(c1 !== null && c1 !== undefined) g.endColumnIndex = c1;
    return g;
  }
  function xlFormato(rango, o){
    return { repeatCell: { range: rango, cell: { userEnteredFormat: xlFmt(o) }, fields: XL_CAMPOS_FMT } };
  }
  // Una celda con valor (texto, número o fórmula) y su formato.
  function xlCelda(gid, r, c, valor, o){
    const v = typeof valor === 'number' ? { numberValue: valor }
      : (String(valor).charAt(0) === '=' ? { formulaValue: String(valor) } : { stringValue: String(valor) });
    return { updateCells: {
      start: { sheetId: gid, rowIndex: r, columnIndex: c },
      rows: [{ values: [{ userEnteredValue: v, userEnteredFormat: xlFmt(o || {}) }] }],
      fields: 'userEnteredValue,' + XL_CAMPOS_FMT
    }};
  }
  function xlUnir(gid, r0, r1, c0, c1){ return { mergeCells: { range: xlRango(gid, r0, r1, c0, c1), mergeType: 'MERGE_ALL' } }; }
  function xlColWidth(gridId, startIndex, endIndex, pixelSize){
    return { updateDimensionProperties: { range: {sheetId:gridId, dimension:'COLUMNS', startIndex, endIndex}, properties: {pixelSize}, fields: 'pixelSize' } };
  }
  function xlRowHeight(gridId, startIndex, endIndex, pixelSize){
    return { updateDimensionProperties: { range: {sheetId:gridId, dimension:'ROWS', startIndex, endIndex}, properties: {pixelSize}, fields: 'pixelSize' } };
  }
  function xlReglaColor(rango, formula, o){
    const format = { textFormat: { foregroundColorStyle: { rgbColor: o.color }, bold: !!o.bold } };
    if(o.bg) format.backgroundColorStyle = { rgbColor: o.bg };
    return { addConditionalFormatRule: { index: 0, rule: { ranges: [rango], booleanRule: {
      condition: { type: 'CUSTOM_FORMULA', values: [{ userEnteredValue: formula }] }, format
    }}}};
  }
  function xlReglaNumero(rango, tipo, valor, color){
    return { addConditionalFormatRule: { index: 0, rule: { ranges: [rango], booleanRule: {
      condition: { type: tipo, values: [{ userEnteredValue: String(valor) }] },
      format: { textFormat: { foregroundColorStyle: { rgbColor: color } } }
    }}}};
  }

  // Encabezado claro: fondo menta muy suave, texto menta oscuro, línea menta debajo.
  function xlHeaderRequest(gridId, endColumnIndex){
    return { repeatCell: {
      range: xlRango(gridId, 0, 1, 0, endColumnIndex),
      cell: { userEnteredFormat: Object.assign(xlFmt({ bg: XL.encabezado, color: XL.encabezadoTexto, bold: true, size: 10, align: 'CENTER', wrap: 'CLIP' }),
        { borders: { bottom: { style: 'SOLID_MEDIUM', colorStyle: { rgbColor: XL.menta } } } }) },
      fields: XL_CAMPOS_FMT.replace(')', ',borders)')
    }};
  }
  function xlBodyFontRequest(gridId, endColumnIndex){
    return xlFormato(xlRango(gridId, 1, null, 0, endColumnIndex), { size: 10, color: XL.tintaSuave });
  }
  function xlCurrencyRequest(gridId, startColumnIndex, endColumnIndex){
    return xlFormato(xlRango(gridId, 1, null, startColumnIndex, endColumnIndex), { num: XL_MONEDA, numType: 'CURRENCY', align: 'RIGHT', color: XL.tinta });
  }
  function xlBanda(gid, c1){
    return { addBanding: { bandedRange: { range: xlRango(gid, 1, null, 0, c1),
      rowProperties: { firstBandColorStyle: { rgbColor: XL.blanco }, secondBandColorStyle: { rgbColor: XL.banda } } } } };
  }

  // ----- Pestaña "Resumen": indicadores del mes, últimos 12 meses, categorías y saldo -----
  // SIN FÓRMULAS: Reckly calcula los totales con sus propios datos y los escribe como
  // valores (números y texto). Así funciona igual en cualquier idioma o país: las
  // fórmulas dependen del idioma regional de la hoja (coma o punto y coma) y fallaban.
  // Los valores se actualizan en cada sincronización (actualizarResumen).
  const RES_FILA_MESES = 10, RES_FILA_CATS = 26;
  const RES_CATEGORIAS = CATEGORIAS_EGRESO.map(c=>c.v).concat(['Sin categoría']);

  function datosResumen(){
    const ahora = new Date();
    const y = ahora.getFullYear(), m = ahora.getMonth();
    const movs = data.movimientos.map(x=>({ t: new Date(x.fecha).getTime(), tipo: x.tipo, monto: Number(x.monto) || 0, cat: x.categoria || '' }));
    const meses = [];
    for(let k = 11; k >= 0; k--){
      const ini = new Date(y, m - k, 1).getTime(), fin = new Date(y, m - k + 1, 1).getTime();
      let ing = 0, egr = 0;
      movs.forEach(x=>{ if(x.t >= ini && x.t < fin){ if(x.tipo === 'Ingreso') ing += x.monto; else if(x.tipo === 'Egreso') egr += x.monto; } });
      const nombre = new Date(y, m - k, 1).toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
      meses.push({ nombre: nombre.charAt(0).toUpperCase() + nombre.slice(1), ing: redondear2(ing), egr: redondear2(egr), bal: redondear2(ing - egr) });
    }
    const iniMes = new Date(y, m, 1).getTime();
    const porCat = {};
    RES_CATEGORIAS.forEach(c=>{ porCat[c] = 0; });
    movs.forEach(x=>{
      if(x.tipo !== 'Egreso' || x.t < iniMes) return;
      const c = hasOwn(porCat, x.cat) && x.cat !== 'Sin categoría' ? x.cat : 'Sin categoría';
      porCat[c] += x.monto;
    });
    const totalCat = Object.keys(porCat).reduce((a, c)=>a + porCat[c], 0);
    // De mayor a menor gasto; las categorías sin gastos quedan al final.
    const cats = RES_CATEGORIAS.map((c, i)=>({ c, v: redondear2(porCat[c]), i }))
      .sort((a, b)=> (b.v - a.v) || (a.i - b.i))
      .map(o=>({ nombre: o.c, monto: o.v, pct: totalCat > 0 ? o.v / totalCat : 0 }));
    const actual = meses[11];
    const pad = n=>String(n).padStart(2, '0');
    return {
      saldo: redondear2(data.cuentas.filter(c=>c.incluirTotal).reduce((a, c)=>a + saldoCuenta(c.nombre), 0)),
      notaSaldo: `Actualizado ${pad(ahora.getDate())}/${pad(ahora.getMonth() + 1)}/${ahora.getFullYear()} ${pad(ahora.getHours())}:${pad(ahora.getMinutes())}`,
      notaMes: 'Desde el 1 de ' + ahora.toLocaleDateString('es-CO', { month: 'long' }),
      ingMes: actual.ing, egrMes: actual.egr, balMes: actual.bal,
      meses, cats,
      totIng: meses.reduce((a, x)=>a + x.ing, 0), totEgr: meses.reduce((a, x)=>a + x.egr, 0)
    };
  }

  // Escribe solo VALORES (sin tocar el formato) en un bloque de celdas.
  function xlValores(gid, r0, c0, matriz){
    return { updateCells: {
      start: { sheetId: gid, rowIndex: r0, columnIndex: c0 },
      rows: matriz.map(fila=>({ values: fila.map(v=>({ userEnteredValue: typeof v === 'number' ? { numberValue: v } : { stringValue: String(v) } })) })),
      fields: 'userEnteredValue'
    }};
  }
  function solicitudesValoresResumen(idR){
    const d = datosResumen();
    const req = [
      xlValores(idR, 5, 1, [[d.saldo]]), xlValores(idR, 6, 1, [[d.notaSaldo]]),
      xlValores(idR, 5, 3, [[d.ingMes]]), xlValores(idR, 6, 3, [[d.notaMes]]),
      xlValores(idR, 5, 5, [[d.egrMes]]), xlValores(idR, 6, 5, [[d.notaMes]]),
      xlValores(idR, 5, 7, [[d.balMes]]),
      xlValores(idR, RES_FILA_MESES, 1, d.meses.map(x=>[x.nombre, x.ing, x.egr, x.bal])),
      xlValores(idR, RES_FILA_MESES + 12, 2, [[d.totIng, d.totEgr, d.totIng - d.totEgr]]),
      xlValores(idR, RES_FILA_CATS, 1, d.cats.map(x=>[x.nombre, x.monto, x.pct]))
    ];
    return req;
  }

  function solicitudesResumen(idR, gridSaldos){
    const req = [];

    // Rejilla: A y J son márgenes; B a I es el contenido.
    req.push(xlColWidth(idR, 0, 1, 18), xlColWidth(idR, 1, 2, 190), xlColWidth(idR, 2, 9, 128), xlColWidth(idR, 9, 10, 18));
    req.push(xlRowHeight(idR, 0, 70, 26), xlRowHeight(idR, 0, 1, 14), xlRowHeight(idR, 1, 2, 44), xlRowHeight(idR, 2, 3, 22));
    req.push(xlFormato(xlRango(idR, 0, 70, 0, 10), { bg: XL.blanco }));

    // Título
    req.push(xlCelda(idR, 1, 1, 'Resumen financiero', { size: 20, bold: true, color: XL.tinta }));
    req.push(xlUnir(idR, 1, 2, 1, 9));
    req.push(xlCelda(idR, 2, 1, 'Reckly · se actualiza solo cada vez que la app sincroniza · valores en pesos', { size: 10, color: XL.gris, italic: true }));
    req.push(xlUnir(idR, 2, 3, 1, 9));

    // Tarjetas de indicadores (filas 5 a 7)
    const tarjetas = [
      { titulo: 'SALDO TOTAL', color: XL.azulTexto, bg: XL.azulClaro },
      { titulo: 'INGRESOS DEL MES', color: XL.mentaTexto, bg: XL.mentaClara },
      { titulo: 'EGRESOS DEL MES', color: XL.rojoTexto, bg: XL.rojoClaro },
      { titulo: 'BALANCE DEL MES', color: XL.lilaTexto, bg: XL.lilaClaro, nota: 'Ingresos menos egresos' }
    ];
    req.push(xlRowHeight(idR, 3, 4, 12), xlRowHeight(idR, 4, 5, 28), xlRowHeight(idR, 5, 6, 46), xlRowHeight(idR, 6, 7, 26));
    tarjetas.forEach((t, i)=>{
      const c = 1 + i*2;
      req.push(xlFormato(xlRango(idR, 4, 7, c, c+2), { bg: t.bg }));
      req.push(xlCelda(idR, 4, c, t.titulo, { bg: t.bg, size: 9, bold: true, color: XL.gris }));
      req.push(xlCelda(idR, 5, c, 0, { bg: t.bg, size: 20, bold: true, color: t.color, num: XL_MONEDA, numType: 'CURRENCY' }));
      req.push(xlCelda(idR, 6, c, t.nota || '', { bg: t.bg, size: 9, color: XL.gris }));
      [4, 5, 6].forEach(r=> req.push(xlUnir(idR, r, r+1, c, c+2)));
      // Separación blanca entre tarjetas.
      req.push({ updateBorders: { range: xlRango(idR, 4, 7, c, c+2),
        left: { style: 'SOLID_THICK', colorStyle: { rgbColor: XL.blanco } }, right: { style: 'SOLID_THICK', colorStyle: { rgbColor: XL.blanco } },
        top: { style: 'SOLID', colorStyle: { rgbColor: t.bg } }, bottom: { style: 'SOLID', colorStyle: { rgbColor: t.bg } } } });
    });
    req.push(xlReglaNumero(xlRango(idR, 5, 6, 7, 9), 'NUMBER_LESS', 0, XL.rojo));

    const tituloSeccion = (r, texto)=>{
      req.push(xlRowHeight(idR, r, r+1, 34));
      req.push(xlCelda(idR, r, 1, texto, { size: 13, bold: true, color: XL.tinta }));
      req.push({ updateBorders: { range: xlRango(idR, r, r+1, 1, 9), bottom: { style: 'SOLID', colorStyle: { rgbColor: XL.linea } } } });
    };
    const encabezadoTabla = (r, c0, textos)=>{
      textos.forEach((tx, i)=> req.push(xlCelda(idR, r, c0+i, tx, { bg: XL.encabezado, bold: true, size: 10, color: XL.encabezadoTexto, align: i === 0 ? 'LEFT' : 'RIGHT' })));
      req.push({ updateBorders: { range: xlRango(idR, r, r+1, c0, c0+textos.length), bottom: { style: 'SOLID_MEDIUM', colorStyle: { rgbColor: XL.menta } } } });
    };

    // Sección: últimos 12 meses (tabla + gráfica de columnas a la derecha)
    tituloSeccion(8, 'Ingresos y egresos · últimos 12 meses');
    encabezadoTabla(9, 1, ['Mes', 'Ingresos', 'Egresos', 'Balance']);
    for(let k = 0; k < 12; k++){
      const r = RES_FILA_MESES + k;
      const bg = k % 2 ? XL.banda : XL.blanco;
      req.push(xlCelda(idR, r, 1, '', { bg, color: XL.tinta }));
      req.push(xlCelda(idR, r, 2, 0, { bg, num: XL_MONEDA, numType: 'CURRENCY', align: 'RIGHT', color: XL.mentaTexto }));
      req.push(xlCelda(idR, r, 3, 0, { bg, num: XL_MONEDA, numType: 'CURRENCY', align: 'RIGHT', color: XL.rojoTexto }));
      req.push(xlCelda(idR, r, 4, 0, { bg, num: XL_MONEDA, numType: 'CURRENCY', align: 'RIGHT', bold: true, color: XL.tinta }));
    }
    req.push(xlReglaNumero(xlRango(idR, RES_FILA_MESES, RES_FILA_MESES + 13, 4, 5), 'NUMBER_LESS', 0, XL.rojo));
    req.push(xlReglaNumero(xlRango(idR, RES_FILA_MESES, RES_FILA_MESES + 12, 4, 5), 'NUMBER_GREATER', 0, XL.menta));
    // Fila de totales de los 12 meses
    req.push(xlCelda(idR, RES_FILA_MESES + 12, 1, 'Total 12 meses', { bold: true, color: XL.tinta, bg: XL.azulClaro }));
    [2, 3, 4].forEach(c=> req.push(xlCelda(idR, RES_FILA_MESES + 12, c, 0, { bold: true, bg: XL.azulClaro, num: XL_MONEDA, numType: 'CURRENCY', align: 'RIGHT', color: XL.tinta })));

    // Sección: egresos por categoría del mes (tabla + gráfica de dona)
    tituloSeccion(RES_FILA_CATS - 2, 'Egresos por categoría · este mes');
    encabezadoTabla(RES_FILA_CATS - 1, 1, ['Categoría', 'Monto', '% del total']);
    const finCat = RES_FILA_CATS + RES_CATEGORIAS.length;
    RES_CATEGORIAS.forEach((cat, k)=>{
      const r = RES_FILA_CATS + k;
      const bg = k % 2 ? XL.banda : XL.blanco;
      req.push(xlCelda(idR, r, 1, cat, { bg, color: XL.tinta }));
      req.push(xlCelda(idR, r, 2, 0, { bg, num: XL_MONEDA, numType: 'CURRENCY', align: 'RIGHT', color: XL.tinta }));
      req.push(xlCelda(idR, r, 3, 0, { bg, num: '0%', numType: 'PERCENT', align: 'RIGHT', color: XL.gris }));
    });
    // Las categorías sin gastos se ven en gris tenue (fórmula sin separadores: vale en cualquier idioma).
    req.push(xlReglaColor(xlRango(idR, RES_FILA_CATS, finCat, 1, 4), `=$C${RES_FILA_CATS + 1}=0`, { color: xlRgb('#B8C0CC') }));

    // Sección: evolución del saldo total (gráfica a lo ancho)
    tituloSeccion(finCat + 2, 'Evolución del saldo total');

    // Gráficas
    const fuente = (r0, r1, c0, c1, gid)=>({ sourceRange: { sources: [xlRango(gid === undefined ? idR : gid, r0, r1, c0, c1)] } });
    const tituloGraf = { fontFamily: XL_FUENTE, fontSize: 12, bold: true, foregroundColorStyle: { rgbColor: XL.tinta } };
    const posicion = (r, c, w, h)=>({ overlayPosition: { anchorCell: { sheetId: idR, rowIndex: r, columnIndex: c }, offsetXPixels: 10, offsetYPixels: 4, widthPixels: w, heightPixels: h } });
    req.push({ addChart: { chart: {
      spec: { title: 'Ingresos y egresos por mes', titleTextFormat: tituloGraf, fontName: XL_FUENTE, backgroundColorStyle: { rgbColor: XL.blanco },
        basicChart: { chartType: 'COLUMN', legendPosition: 'BOTTOM_LEGEND', headerCount: 1,
          domains: [{ domain: fuente(9, RES_FILA_MESES + 12, 1, 2) }],
          series: [
            { series: fuente(9, RES_FILA_MESES + 12, 2, 3), targetAxis: 'LEFT_AXIS', colorStyle: { rgbColor: XL.mentaViva } },
            { series: fuente(9, RES_FILA_MESES + 12, 3, 4), targetAxis: 'LEFT_AXIS', colorStyle: { rgbColor: XL.coral } }
          ] } },
      position: posicion(9, 5, 500, 340) } } });
    req.push({ addChart: { chart: {
      spec: { title: 'Egresos por categoría', titleTextFormat: tituloGraf, fontName: XL_FUENTE, backgroundColorStyle: { rgbColor: XL.blanco },
        pieChart: { legendPosition: 'RIGHT_LEGEND', pieHole: 0.55, domain: fuente(RES_FILA_CATS, finCat, 1, 2), series: fuente(RES_FILA_CATS, finCat, 2, 3) } },
      position: posicion(RES_FILA_CATS - 1, 5, 500, 440) } } });
    req.push({ addChart: { chart: {
      spec: { title: 'Saldo total disponible', titleTextFormat: tituloGraf, fontName: XL_FUENTE, backgroundColorStyle: { rgbColor: XL.blanco },
        basicChart: { chartType: 'AREA', legendPosition: 'NO_LEGEND', headerCount: 1,
          domains: [{ domain: fuente(0, null, 0, 1, gridSaldos) }],
          series: [{ series: fuente(0, null, 1, 2, gridSaldos), targetAxis: 'LEFT_AXIS', colorStyle: { rgbColor: XL.menta } }] } },
      position: posicion(finCat + 3, 1, 1060, 320) } } });

    // Aviso (no bloquea) si alguien intenta editar a mano: la pestaña la genera Reckly.
    req.push({ addProtectedRange: { protectedRange: { range: { sheetId: idR }, warningOnly: true, description: 'Generado por Reckly: se reconstruye solo' } } });

    // Datos actuales desde el primer momento.
    return req.concat(solicitudesValoresResumen(idR));
  }

  // Actualiza los valores del Resumen en cada sincronización (una sola petición).
  async function actualizarResumen(token, sheetId){
    if(!Number.isInteger(settings.gridResumen)) return;
    try{
      await sheetsBatchUpdate(token, sheetId, solicitudesValoresResumen(settings.gridResumen));
    }catch(e){
      if(e && e.status === 404) throw e;
      // La pestaña Resumen ya no existe o cambió: se recrea con el diseño en la próxima sesión.
      settings.gridResumen = undefined;
      settings.estiloVersion = undefined;
      saveSettingsLS();
      logSecurityEvent('sync_call_failed', 'Resumen: ' + errorTexto(e));
    }
  }

  async function aplicarFormatoHoja(token, spreadsheetId, gridMov, gridSaldos){
    const info = await sheetsFetch(token, `${SHEETS_API}/${spreadsheetId}?fields=sheets(properties(sheetId,title,gridProperties(columnCount)),bandedRanges(bandedRangeId),conditionalFormats(ranges),basicFilter)`);
    const hojas = info.sheets || [];
    const colsSaldos = Math.max(12, maxColumnIndex() + 1);

    // 1) Movimientos y Saldos. Primero se borran bandas y reglas anteriores: Google
    //    rechaza "addBanding" sobre un rango que ya tiene bandas, y el lote es atómico.
    const limpiar = [];
    hojas.forEach(s=>{
      const gid = s.properties && s.properties.sheetId;
      if(gid !== gridMov && gid !== gridSaldos) return;
      (s.bandedRanges || []).forEach(b=> limpiar.push({ deleteBanding: { bandedRangeId: b.bandedRangeId } }));
      for(let i = (s.conditionalFormats || []).length - 1; i >= 0; i--) limpiar.push({ deleteConditionalFormatRule: { sheetId: gid, index: i } });
    });
    // Fórmulas SIN separadores de argumentos (ni coma ni punto y coma): Google las acepta
    // en cualquier idioma regional. Antes OR(..,..) fallaba con la hoja en español.
    const esEgreso = '=($B2="Egreso")+($B2="Compra")';
    const esIngreso = '=($B2="Ingreso")+($B2="Pago")';
    const bandeja = hojas.find(s=>s.properties && s.properties.title === 'Bandeja');


    // El diseño se aplica por PARTES independientes: si Google rechaza una, las demás
    // se aplican igual (antes un solo valor inválido dejaba toda la hoja sin diseño).
    const partes = [
      ['limpieza', limpiar],
      ['idioma', [
        // Idioma/formato regional: fechas DD/MM y nombres de meses en español.
        { updateSpreadsheetProperties: { properties: { locale: 'es_CO' }, fields: 'locale' } }
      ]],
      ['Movimientos', [
        { updateSheetProperties: { properties: { sheetId: gridMov, gridProperties: { frozenRowCount: 1, hideGridlines: true }, tabColorStyle: { rgbColor: XL.mentaViva } },
          fields: 'gridProperties.frozenRowCount,gridProperties.hideGridlines,tabColorStyle' } },
        xlHeaderRequest(gridMov, 7),
        xlBodyFontRequest(gridMov, 6),
        xlRowHeight(gridMov, 0, 1, 36),
        xlRowHeight(gridMov, 1, 1000, 28),
        xlFormato(xlRango(gridMov, 1, null, 0, 1), { num: XL_FECHA_HORA, numType: 'DATE_TIME', align: 'LEFT', color: XL.gris }),
        xlFormato(xlRango(gridMov, 1, null, 1, 2), { align: 'CENTER', bold: true, size: 10, color: XL.tintaSuave }),
        xlCurrencyRequest(gridMov, 2, 3),
        xlFormato(xlRango(gridMov, 1, null, 3, 4), { color: XL.tinta, bold: true }),
        xlFormato(xlRango(gridMov, 1, null, 4, 5), { color: XL.tintaSuave, wrap: 'WRAP' }),
        xlFormato(xlRango(gridMov, 1, null, 5, 6), { color: XL.gris }),
        xlColWidth(gridMov, 0, 1, 165), xlColWidth(gridMov, 1, 2, 100), xlColWidth(gridMov, 2, 3, 130),
        xlColWidth(gridMov, 3, 4, 180), xlColWidth(gridMov, 4, 5, 320), xlColWidth(gridMov, 5, 6, 200)
      ]],
      ['Movimientos: franjas', [ xlBanda(gridMov, 6) ]],
      ['Movimientos: colores por tipo', [
        // Tipo como "etiqueta" de color y monto en verde o coral según el tipo.
        xlReglaColor(xlRango(gridMov, 1, null, 1, 2), esEgreso, { color: XL.rojoTexto, bg: XL.rojoClaro, bold: true }),
        xlReglaColor(xlRango(gridMov, 1, null, 1, 2), esIngreso, { color: XL.mentaTexto, bg: XL.mentaClara, bold: true }),
        xlReglaColor(xlRango(gridMov, 1, null, 2, 3), esEgreso, { color: XL.rojo, bold: true }),
        xlReglaColor(xlRango(gridMov, 1, null, 2, 3), esIngreso, { color: XL.menta, bold: true })
      ]],
      ['Movimientos: columna ID oculta', [
        // Columna G: id interno de cada movimiento (oculta; la usa Reckly para poder borrar filas).
        xlFormato(xlRango(gridMov, 1, null, 6, 7), { size: 8, color: XL.gris }),
        { updateDimensionProperties: { range: { sheetId: gridMov, dimension: 'COLUMNS', startIndex: 6, endIndex: 7 }, properties: { hiddenByUser: true }, fields: 'hiddenByUser' } }
      ]],
      ['Movimientos: filtros', [
        // Filtros en el encabezado para buscar por tipo, cuenta o categoría.
        { setBasicFilter: { filter: { range: xlRango(gridMov, 0, null, 0, 6) } } }
      ]],
      ['Saldos', [
        { updateSheetProperties: { properties: { sheetId: gridSaldos, gridProperties: { frozenRowCount: 1, frozenColumnCount: 2, hideGridlines: true }, tabColorStyle: { rgbColor: XL.azulTab } },
          fields: 'gridProperties.frozenRowCount,gridProperties.frozenColumnCount,gridProperties.hideGridlines,tabColorStyle' } },
        xlHeaderRequest(gridSaldos, colsSaldos),
        xlBodyFontRequest(gridSaldos, colsSaldos),
        xlRowHeight(gridSaldos, 0, 1, 36),
        xlRowHeight(gridSaldos, 1, 1000, 28),
        xlFormato(xlRango(gridSaldos, 1, null, 0, 1), { num: XL_FECHA_HORA, numType: 'DATE_TIME', align: 'LEFT', color: XL.gris }),
        xlCurrencyRequest(gridSaldos, 1, colsSaldos),
        // "Total disponible" destacado: es el dato más importante.
        xlFormato(xlRango(gridSaldos, 1, null, 1, 2), { num: XL_MONEDA, numType: 'CURRENCY', align: 'RIGHT', bold: true, color: XL.mentaTexto, bg: XL.mentaClara }),
        { updateBorders: { range: xlRango(gridSaldos, 0, 1000, 1, 2), right: { style: 'SOLID', colorStyle: { rgbColor: XL.linea } } } },
        xlColWidth(gridSaldos, 0, 1, 165), xlColWidth(gridSaldos, 1, 2, 160), xlColWidth(gridSaldos, 2, colsSaldos, 140)
      ]],
      ['Saldos: franjas', [ xlBanda(gridSaldos, colsSaldos) ]],
      ['Saldos: negativos en rojo', [ xlReglaNumero(xlRango(gridSaldos, 1, null, 1, colsSaldos), 'NUMBER_LESS', 0, XL.rojo) ]]
    ];
    if(bandeja){
      // Bandeja del Atajo (si existe): discreta.
      const gb = bandeja.properties.sheetId;
      partes.push(['Bandeja', [
        { updateSheetProperties: { properties: { sheetId: gb, gridProperties: { frozenRowCount: 1 }, tabColorStyle: { rgbColor: XL.grisTab } },
          fields: 'gridProperties.frozenRowCount,tabColorStyle' } },
        xlHeaderRequest(gb, 6), xlBodyFontRequest(gb, 6)
      ]]);
    }

    // Pestaña Resumen (se borra y se crea de nuevo, primera de la izquierda).
    const usados = new Set(hojas.map(s=>s.properties && s.properties.sheetId));
    let idR;
    do{ idR = 100000 + Math.floor(Math.random() * 800000000); }while(usados.has(idR));
    const previo = hojas.find(s=>s.properties && s.properties.title === 'Resumen');
    const reqR = [];
    if(previo) reqR.push({ deleteSheet: { sheetId: previo.properties.sheetId } });
    reqR.push({ addSheet: { properties: { sheetId: idR, title: 'Resumen', index: 0,
      gridProperties: { rowCount: 70, columnCount: 10, hideGridlines: true }, tabColorStyle: { rgbColor: XL.menta } } } });
    partes.push(['Resumen', reqR.concat(solicitudesResumen(idR, gridSaldos))]);

    // Tema de la hoja (fuente y colores de acento de Reckly, también en las gráficas).
    const par = (tipo, hex)=>({ colorType: tipo, color: { rgbColor: xlRgb(hex) } });
    partes.push(['tema', [{ updateSpreadsheetProperties: { properties: { spreadsheetTheme: {
      primaryFontFamily: XL_FUENTE,
      themeColors: [ par('TEXT', '#152238'), par('BACKGROUND', '#FFFFFF'), par('ACCENT1', '#2DD4A7'), par('ACCENT2', '#E0786F'),
        par('ACCENT3', '#8FB3E0'), par('ACCENT4', '#F5B971'), par('ACCENT5', '#B7A6F2'), par('ACCENT6', '#F49AC1'), par('LINK', '#159A80') ]
    } }, fields: 'spreadsheetTheme' } }]]);

    const fallos = [];
    for(const [nombre, reqs] of partes){
      if(!reqs.length) continue;
      try{ await sheetsBatchUpdate(token, spreadsheetId, reqs); }
      catch(e){
        if(e && e.status === 404) throw e; // la hoja ya no existe: lo maneja flushSheets
        fallos.push(nombre + ': ' + errorTexto(e));
      }
    }
    if(!fallos.some(f=>f.indexOf('Resumen:') === 0)){ settings.gridResumen = idR; saveSettingsLS(); }
    ultimoErrorFormato = fallos.join(' · ');
    if(fallos.length) logSecurityEvent('sync_call_failed', 'Diseño de la hoja: ' + ultimoErrorFormato);
    return fallos;
  }

  async function obtenerGridIds(token, spreadsheetId){
    const j = await sheetsFetch(token, `${SHEETS_API}/${spreadsheetId}?fields=sheets.properties`);
    const hojas = Array.isArray(j.sheets) ? j.sheets : [];
    const mov = hojas.find(s=>s.properties && s.properties.title==='Movimientos');
    const sal = hojas.find(s=>s.properties && s.properties.title==='Saldos');
    if(!mov || !sal) throw new Error('No se encontraron las hojas Movimientos/Saldos');
    return { gridMov: mov.properties.sheetId, gridSaldos: sal.properties.sheetId };
  }

  const ESTILO_HOJA_VERSION = 12; // 12: categorías nuevas (cambia el tamaño de la tabla del Resumen)
  let ultimoErrorFormato = '';
  // La columna G (oculta) guarda el id de cada movimiento: permite borrarlo también de la hoja.
  const ENCABEZADO_MOV = ['Fecha','Tipo','Monto','Cuenta','Descripción','Categoría','ID'];

  function olvidarHoja(){
    // Una bandeja que vivía dentro de la hoja desaparece con ella: la próxima vez que se
    // active se crea de nuevo dentro de la hoja nueva.
    if(settings.atajoLigada){ settings.atajoScriptId = ''; settings.atajoDeploymentId = ''; settings.atajoLigada = false; }
    settings.sheetId = '';
    settings.columnMap = {};
    settings.gridMov = undefined;
    settings.gridSaldos = undefined;
    settings.estiloVersion = undefined;
    settings.gridResumen = undefined;
    settings.saldosHeaderDirty = false;
    saveSettingsLS();
  }

  async function ensureSheet(token){
    if(settings.sheetId) return settings.sheetId;
    return crearHoja(token);
  }
  async function aplicarEstiloSiFalta(token){
    if(settings.sheetId){
      // El formato es cosmético: se intenta una vez por sesión y, si falla, no
      // bloquea la sincronización ni se reintenta en cada movimiento.
      if(settings.estiloVersion !== ESTILO_HOJA_VERSION && !estiloIntentadoEnSesion){
        estiloIntentadoEnSesion = true;
        try{
          const ids = (Number.isInteger(settings.gridMov) && Number.isInteger(settings.gridSaldos))
            ? { gridMov: settings.gridMov, gridSaldos: settings.gridSaldos }
            : await obtenerGridIds(token, settings.sheetId);
          settings.gridMov = ids.gridMov;
          settings.gridSaldos = ids.gridSaldos;
          // Asegura el encabezado "Categoría" en hojas creadas antes de esta función.
          await sheetsFetch(token, `${SHEETS_API}/${settings.sheetId}/values/Movimientos!A1:G1?valueInputOption=RAW`, {
            method:'PUT', body: JSON.stringify({values:[ENCABEZADO_MOV]})
          });
          const fallos = await aplicarFormatoHoja(token, settings.sheetId, ids.gridMov, ids.gridSaldos);
          // Solo se marca como aplicado si TODAS las partes funcionaron; si no, se reintenta.
          if(!fallos.length){ settings.estiloVersion = ESTILO_HOJA_VERSION; saveSettingsLS(); }
        }catch(e){
          if(e && e.status === 404) throw e; // la hoja ya no existe: lo maneja flushSheets
          logSecurityEvent('sync_call_failed', 'Formato de hoja: '+errorTexto(e));
        }
      }
    }
  }
  async function crearHoja(token){
    const j = await sheetsFetch(token, SHEETS_API, {
      method:'POST',
      body: JSON.stringify({
        properties: {title:'Reckly'},
        sheets: [{properties:{title:'Movimientos'}}, {properties:{title:'Saldos'}}]
      })
    });
    if(!j.spreadsheetId || !SHEET_ID_RE.test(j.spreadsheetId)) throw new Error('Google no devolvió un identificador de hoja válido');
    const hojas = Array.isArray(j.sheets) ? j.sheets : [];
    const mov = hojas.find(s=>s.properties && s.properties.title==='Movimientos') || hojas[0];
    const sal = hojas.find(s=>s.properties && s.properties.title==='Saldos') || hojas[1];
    settings.sheetId = j.spreadsheetId;
    settings.columnMap = {};
    settings.gridMov = mov ? mov.properties.sheetId : undefined;
    settings.gridSaldos = sal ? sal.properties.sheetId : undefined;
    settings.saldosHeaderDirty = true;
    saveSettingsLS();
    await sheetsFetch(token, `${SHEETS_API}/${settings.sheetId}/values/Movimientos!A1:G1?valueInputOption=RAW`, {
      method:'PUT', body: JSON.stringify({values:[ENCABEZADO_MOV]})
    });
    estiloIntentadoEnSesion = true;
    if(Number.isInteger(settings.gridMov) && Number.isInteger(settings.gridSaldos)){
      try{
        const fallos = await aplicarFormatoHoja(token, settings.sheetId, settings.gridMov, settings.gridSaldos);
        if(!fallos.length){ settings.estiloVersion = ESTILO_HOJA_VERSION; saveSettingsLS(); }
      }catch(e){ logSecurityEvent('sync_call_failed', 'Formato de hoja nueva: '+errorTexto(e)); }
    }
    saldosPendiente = true;
    savePendingRows();
    return settings.sheetId;
  }

  function maxColumnIndex(){
    const usados = Object.keys(settings.columnMap).map(k=>settings.columnMap[k]);
    return usados.length ? Math.max(...usados) : 1;
  }

  async function ensureColumnsForAccounts(token, sheetId){
    let changed = !!settings.saldosHeaderDirty;
    data.cuentas.forEach(c=>{
      // hasOwn en vez de "in": con "in", una cuenta llamada "toString" se
      // confundía con una propiedad heredada y nunca recibía su columna.
      if(!hasOwn(settings.columnMap, c.nombre)){
        settings.columnMap[c.nombre] = Math.max(1, maxColumnIndex()) + 1;
        changed = true;
      }
    });
    if(!changed) return;
    settings.saldosHeaderDirty = true; // se apaga solo si Google confirma el encabezado
    saveSettingsLS();
    const maxIndex = maxColumnIndex();
    const header = new Array(maxIndex+1).fill('');
    header[0] = 'Fecha'; header[1] = 'Total disponible';
    Object.keys(settings.columnMap).forEach(nombre=>{ header[settings.columnMap[nombre]] = sheetSafe(nombre); });
    const lastLetter = colLetter(maxIndex);
    await sheetsFetch(token, `${SHEETS_API}/${sheetId}/values/Saldos!A1:${lastLetter}1?valueInputOption=RAW`, {
      method:'PUT', body: JSON.stringify({values:[header]})
    });
    settings.saldosHeaderDirty = false;
    // Con más de 10 cuentas, Saldos crece a la derecha: se vuelve a aplicar el diseño
    // completo en la próxima sesión para que las columnas nuevas tengan bandas y formato.
    if(maxIndex + 1 > 12) settings.estiloVersion = undefined;
    saveSettingsLS();
    if(Number.isInteger(settings.gridSaldos)){
      try{
        await sheetsBatchUpdate(token, sheetId, [
          xlHeaderRequest(settings.gridSaldos, maxIndex+1),
          xlBodyFontRequest(settings.gridSaldos, maxIndex+1),
          xlCurrencyRequest(settings.gridSaldos, 1, maxIndex+1),
          xlColWidth(settings.gridSaldos, 2, maxIndex+1, 130)
        ]);
      }catch(e){ /* cosmético, no bloquea */ }
    }
  }

  // Fecha+hora en formato DD/MM/AAAA HH:mm (24h), sin AM/PM para que Sheets la reconozca
  // siempre como fecha real, sin depender de la configuración regional del dispositivo.
  function fechaHoraSheets(d){
    const pad = n => String(n).padStart(2,'0');
    return `${pad(d.getDate())}/${pad(d.getMonth()+1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  async function appendSaldosRow(token, sheetId){
    await ensureColumnsForAccounts(token, sheetId);
    const maxIndex = maxColumnIndex();
    const row = new Array(maxIndex+1).fill('');
    row[0] = fechaHoraSheets(new Date());
    const total = data.cuentas.filter(c=>c.incluirTotal).reduce((a,c)=>a+saldoCuenta(c.nombre),0);
    row[1] = redondear2(total);
    Object.keys(settings.columnMap).forEach(nombre=>{
      const cuenta = data.cuentas.find(c=>c.nombre===nombre);
      row[settings.columnMap[nombre]] = cuenta ? redondear2(saldoCuenta(nombre)) : '';
    });
    const lastLetter = colLetter(maxIndex);
    await sheetsFetch(token, `${SHEETS_API}/${sheetId}/values/Saldos!A:${lastLetter}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`, {
      method:'POST', body: JSON.stringify({values:[row]})
    });
  }

  // Busca en la columna G (id) las filas de los movimientos eliminados y las borra.
  // Las filas de antes de existir esa columna no tienen id y no se pueden ubicar con
  // seguridad: se dejan, pero la hoja Saldos sí refleja el saldo corregido.
  async function borrarFilasSheet(token, sheetId){
    const objetivo = new Set(pendingBorrar);
    const gid = Number.isInteger(settings.gridMov) ? settings.gridMov : (await obtenerGridIds(token, sheetId)).gridMov;
    const j = await sheetsFetch(token, `${SHEETS_API}/${sheetId}/values/Movimientos!G:G?majorDimension=COLUMNS`);
    const col = (Array.isArray(j.values) && Array.isArray(j.values[0])) ? j.values[0] : [];
    const filas = [];
    col.forEach((v, i)=>{ if(i > 0 && objetivo.has(String(v))) filas.push(i); });
    filas.sort((a, b)=>b - a); // de abajo hacia arriba, para no correr los índices
    if(filas.length){
      await sheetsBatchUpdate(token, sheetId, filas.map(i=>({ deleteDimension: { range: { sheetId: gid, dimension: 'ROWS', startIndex: i, endIndex: i + 1 } } })));
    }
    pendingBorrar = pendingBorrar.filter(id=>!objetivo.has(id));
    saldosPendiente = true;
    savePendingRows();
    if(filas.length) logSecurityEvent('movimiento_eliminado_hoja', filas.length + ' fila(s) borradas de la hoja');
  }

  async function subirPendientes(token, sheetId){
    while(pendingRows.length){
      const lote = pendingRows.slice(0, 500);
      await sheetsFetch(token, `${SHEETS_API}/${sheetId}/values/Movimientos!A:G:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`, {
        method:'POST', body: JSON.stringify({values: lote})
      });
      // Solo se quitan de la cola después de que Google confirmó que los recibió.
      pendingRows.splice(0, lote.length);
      saldosPendiente = true;
      savePendingRows();
      renderSyncStatus();
    }
    if(pendingBorrar.length) await borrarFilasSheet(token, sheetId);
    if(saldosPendiente || settings.saldosHeaderDirty){
      await appendSaldosRow(token, sheetId);
      saldosPendiente = false;
      savePendingRows();
      // Los indicadores de la pestaña Resumen se recalculan con cada cambio.
      await actualizarResumen(token, sheetId);
    }
  }

  async function flushSheets(){
    if(!settings.syncActivo) return;
    if(!hayAlgoQueSubir() && settings.sheetId){ lastError = null; renderSyncStatus(); return; }
    syncEnCurso = true;
    renderSyncStatus();
    try{
      // Si la sesión venció, se deja un instante para que el toque que guardó el
      // movimiento la renueve (renovarSesionEnToque) y se espera esa respuesta, en vez
      // de mostrar un error que se corrige medio segundo después.
      if(!tokenVigente()){
        await new Promise(r=>setTimeout(r, 0));
        if(tokenInteractivoP){ try{ await tokenInteractivoP; }catch(e){} }
      }
      const token = await getToken(false);
      let sheetId;
      try{
        sheetId = await ensureSheet(token);
        await subirPendientes(token, sheetId);
        // El diseño de la hoja (cosmético) va DESPUÉS de subir los movimientos.
        await aplicarEstiloSiFalta(token);
      }catch(e){
        // La hoja fue borrada definitivamente: se crea una nueva y se suben los pendientes.
        if(e && e.status === 404 && settings.sheetId){
          logSecurityEvent('sheet_missing', 'La hoja configurada ya no existe; se crea una nueva');
          olvidarHoja();
          sheetId = await ensureSheet(token);
          await subirPendientes(token, sheetId);
          showToast('Tu hoja anterior ya no existía: se creó una nueva en Google Drive');
        } else {
          throw e;
        }
      }
      lastError = null;
      reintentos = 0;
    }catch(e){
      lastError = errorTexto(e);
      logSecurityEvent('sync_call_failed', lastError);
    }finally{
      syncEnCurso = false;
      renderSyncStatus();
      programarReintento();
    }
  }

  document.getElementById('btnConnect').onclick = async ()=>{
    if(!HARDCODED_CLIENT_ID || HARDCODED_CLIENT_ID.indexOf('PEGA_AQUI') === 0){
      showToast('Falta configurar el Client ID de Google en el código de la app');
      return;
    }
    showToast('Conectando con Google...');
    // Sin bandeja todavía (instalación nueva): en la misma ventana se piden también los
    // permisos para crearla, así los botones rápidos y los intereses de cada noche
    // quedan activos desde el principio.
    const conBandeja = !atajoConfigurado();
    // getToken(true) se llama sin await previo: debe ocurrir dentro del toque del
    // usuario para que el navegador permita abrir la ventana de Google.
    const tokenP = getToken(true, conBandeja);
    try{
      await tokenP;
      settings.syncActivo = true;
      saveSettingsLS();
      saldosPendiente = true;
      savePendingRows();
      await queueSync(()=>flushSheets());
      if(lastError) throw new Error(lastError);
      render();
      logSecurityEvent('login_success', 'Conexión con Google Drive establecida');
      if(conBandeja && tokenScript && tokenScript.vence > Date.now() + 60000) configurarBandejaInicial();
      else if(conBandeja){
        // Drive quedó conectado, pero en Google no se marcaron las casillas de Apps Script.
        promptScript = 'consent';
        toggleOverlay('overlayInicio', true);
        pintarInicio('permiso', 'Tu hoja ya está conectada. Para tus botones rápidos e intereses de cada noche faltó marcar las casillas de Apps Script. Toca abajo y, en la ventana de Google, elige "Seleccionar todo".');
      }
      else showToast('Conectado y sincronizado ✅');
    }catch(e){
      const detalle = errorTexto(e);
      lastError = settings.syncActivo ? detalle : null;
      logSecurityEvent('login_failure', detalle);
      showError(detalle, 'No se pudo conectar con Google');
      render();
    }
  };

  // ---------- Quick add por URL (Atajos) ----------
  // Interpreta montos como los envía un Atajo con configuración regional colombiana:
  // "1.500" = mil quinientos, "1500,5" = mil quinientos y medio. Antes "1.500" se
  // leía como 1,5 y "12abc" se aceptaba como 12.
  function parseMontoAtajo(raw){
    let s = String(raw || '').trim().replace(/[\s$]/g,'');
    if(!/^\d[\d.,]*$/.test(s)) return NaN;
    if(s.includes(',') && s.includes('.')){
      if(s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g,'').replace(',', '.');
      else s = s.replace(/,/g,'');
    } else if(s.includes(',')){
      s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g,'') : s.replace(',', '.');
    } else if(/^\d{1,3}(\.\d{3})+$/.test(s)){
      s = s.replace(/\./g,'');
    }
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  }

  function processQuickAdd(){
    const p = new URLSearchParams(window.location.search);
    if(!p.has('quickadd')) return;
    history.replaceState({}, '', window.location.pathname);
    const tipoRaw = (p.get('tipo') || '').trim().toLowerCase();
    const tipo = tipoRaw === 'egreso' ? 'Egreso' : tipoRaw === 'ingreso' ? 'Ingreso' : '';
    const cuentaRaw = cleanText(p.get('cuenta') || '', 60);
    const cuentaObj = data.cuentas.find(c=>c.nombre===cuentaRaw) || data.cuentas.find(c=>c.nombre.toLowerCase()===cuentaRaw.toLowerCase());
    const monto = parseMontoAtajo(p.get('monto'));
    const desc = cleanText(p.get('desc') || '', 200);
    if(!tipo || !cuentaObj || !Number.isFinite(monto) || monto<=0 || monto>MAX_AMOUNT){
      logSecurityEvent('quickadd_rejected', 'Parámetros inválidos o cuenta inexistente en URL de Atajo');
      showToast('No se pudo registrar: revisa tipo (Ingreso/Egreso), cuenta y monto del Atajo');
      return;
    }
    const cuenta = cuentaObj.nombre;
    if(tipo === 'Egreso' && !alcanza(saldoCuenta(cuenta), monto)){
      logSecurityEvent('quickadd_rejected', 'Saldo insuficiente');
      showToast('No hay saldo suficiente en '+cuenta+' (disponible: '+fmt(saldoCuenta(cuenta))+')');
      return;
    }
    // Cualquier página o mensaje podría abrir este enlace: siempre se confirma con el usuario.
    const ok = confirm(`¿Registrar este movimiento del Atajo?\n\n${tipo}: ${fmt(monto)}\nCuenta: ${cuenta}${desc ? '\nDescripción: '+desc : ''}`);
    if(!ok){
      logSecurityEvent('quickadd_rejected', 'Cancelado por el usuario');
      showToast('Movimiento del Atajo cancelado');
      return;
    }
    registrarMovimiento(tipo, cuenta, monto, desc);
    logSecurityEvent('quickadd_success', 'Movimiento registrado vía Atajo');
    showToast('Movimiento agregado desde el Atajo ✅');
  }

  // ---------- Pager: Cuentas / Tarjetas ----------
  const PAGE_LABELS = ['Gráficas', 'Cuentas', 'Tarjetas de crédito', 'Gráficas de tarjetas'];

  function pageCount(){ return settings.tcActivado ? 4 : 2; }

  function updatePagerVisibility(){
    document.getElementById('pageTarjetas').style.display = settings.tcActivado ? '' : 'none';
    document.getElementById('pageGraficasTC').style.display = settings.tcActivado ? '' : 'none';
    document.getElementById('btnActivarTC').style.display = settings.tcActivado ? 'none' : 'block';
    const dots = document.querySelectorAll('.ind-dot');
    dots.forEach((d,i)=>{ d.style.display = i < pageCount() ? 'inline-block' : 'none'; });
    if(!settings.tcActivado && currentPageIndex >= 2){
      goToPage(1);
    }
  }

  function goToPage(idx){
    const vp = document.getElementById('pagerViewport');
    vp.scrollTo({left: idx * vp.clientWidth, behavior:'smooth'});
  }
  function setActivePage(idx){
    currentPageIndex = idx;
    document.querySelectorAll('.ind-dot').forEach(d=> d.classList.toggle('active', parseInt(d.dataset.i,10)===idx));
    document.getElementById('pageLabel').textContent = PAGE_LABELS[idx] || '';
    document.getElementById('btnAddMov').style.display = idx===1 ? 'flex' : 'none';
    document.getElementById('btnAddMovTC').style.display = idx===2 ? 'flex' : 'none';
    if(idx===0 && chartsStale) renderGraficas();
    if(idx===3 && chartsTCStale) renderGraficasTC();
    ajustarAltoPagina();
  }
  // El alto es el de la página que se ve (las de gráficas son más largas): así en Cuentas y
  // Tarjetas no se puede bajar a una zona vacía. Mientras se desliza, se muestran completas.
  function ajustarAltoPagina(){
    const vp = document.getElementById('pagerViewport');
    const pag = document.querySelectorAll('.pager-page')[currentPageIndex];
    if(!pag) return;
    const pantalla = window.innerHeight - (vp.getBoundingClientRect().top + window.scrollY);
    vp.style.height = Math.ceil(Math.max(pag.offsetHeight, pantalla * 0.7)) + 'px';
  }
  (function(){
    const vp = document.getElementById('pagerViewport');
    let scrollTimeout;
    if('ResizeObserver' in window){
      const ro = new ResizeObserver(()=>ajustarAltoPagina());
      document.querySelectorAll('.pager-page').forEach(x=>ro.observe(x));
    }
    window.addEventListener('resize', ajustarAltoPagina);
    vp.addEventListener('scroll', ()=>{
      vp.style.height = '';
      clearTimeout(scrollTimeout);
      scrollTimeout = setTimeout(()=>{
        const idx = Math.round(vp.scrollLeft / vp.clientWidth);
        setActivePage(idx);
      }, 80);
    });
  })();

  document.getElementById('btnActivarTC').onclick = ()=>{
    settings.tcActivado = true;
    saveSettingsLS();
    updatePagerVisibility();
    showToast('Tarjetas de crédito activadas · desliza a la izquierda para verlas');
  };
  document.getElementById('swTcActivado').onclick = ()=>{
    if(settings.tcActivado){
      if(data.tarjetas.length>0){
        showToast('Para desactivar, primero elimina todas tus tarjetas creadas');
        return;
      }
      settings.tcActivado = false;
    } else {
      settings.tcActivado = true;
    }
    saveSettingsLS();
    setSwitch('swTcActivado', settings.tcActivado);
    updatePagerVisibility();
  };

  // ---------- Actualizaciones automáticas desde GitHub ----------
  // Los datos viven en el teléfono (localStorage) y recargar la página NO los toca.
  // La versión publicada se lee del propio index.html de GitHub (data-build), pidiéndolo
  // sin caché. Si es más nueva, se recarga con "?v=versión": así el iPhone y GitHub no
  // sirven la copia vieja guardada en caché, y index.html carga app.js?v=versión nuevo.
  const BUILD_ACTUAL = (()=>{ const el = document.getElementById('appBuild'); return el ? String(el.dataset.build || '') : ''; })();
  const BUILD_RE = /data-build="(\d{4}-\d{2}-\d{2}-\d{2})"/;
  const RECARGA_KEY = 'reckly-recarga';
  let ultimaComprobacion = 0;
  let versionPendiente = '';

  async function buildPublicada(){
    const res = await fetch('./index.html?comprobar=' + Date.now(), { cache: 'no-store', credentials: 'same-origin' });
    if(!res.ok) throw new Error('HTTP ' + res.status);
    const m = (await res.text()).match(BUILD_RE);
    return m ? m[1] : '';
  }
  function recargarConVersion(build){
    dejarPase();
    try{ sessionStorage.setItem(RECARGA_KEY, JSON.stringify({ build: build || BUILD_ACTUAL, t: Date.now() })); }catch(e){}
    location.replace(location.pathname + '?v=' + encodeURIComponent(build || BUILD_ACTUAL) + '&t=' + Date.now());
  }
  function hayVentanaAbierta(){ return !!document.querySelector('.sheet-overlay.show, .error-overlay.show'); }
  function marcarVersionPendiente(build){
    versionPendiente = build;
    const pill = document.getElementById('actualizacionPill');
    if(pill){ pill.textContent = 'Actualizar'; pill.classList.add('urgente'); }
    const aviso = document.getElementById('avisoActualizacion');
    if(aviso) aviso.style.display = 'block';
  }
  document.getElementById('avisoActualizacion').onclick = ()=>{ document.getElementById('btnSettings').click(); };

  // Revisa si hay versión nueva y, si es un momento seguro, la aplica sola.
  async function comprobarActualizacion(opciones){
    const o = opciones || {};
    if(!o.forzar && Date.now() - ultimaComprobacion < 15 * 60000) return false;
    ultimaComprobacion = Date.now();
    let nueva = '';
    try{ nueva = await buildPublicada(); }catch(e){ return false; }
    if(!nueva || !BUILD_ACTUAL || nueva <= BUILD_ACTUAL) return false;
    // Si ya se recargó hacia esta versión hace poco y sigue llegando la vieja, GitHub aún
    // está publicando: no se insiste (evita recargas en bucle).
    let previa = null;
    try{ previa = readJson(sessionStorage.getItem(RECARGA_KEY)); }catch(e){}
    if(previa && previa.build === nueva && Date.now() - previa.t < 10 * 60000){ marcarVersionPendiente(nueva); return false; }
    return aplicarActualizacion(nueva, 0);
  }
  function aplicarActualizacion(nueva, intento){
    // Bloqueada: espera a que la persona entre, para no cortar Face ID ni el PIN a medias.
    if(bloqueada){ cuandoDesbloqueada('actualizar', ()=>aplicarActualizacion(nueva, 0)); return false; }
    // Nunca interrumpe: ni con una ventana abierta (formulario a medio llenar) ni sincronizando.
    if(hayVentanaAbierta()){ marcarVersionPendiente(nueva); return false; }
    if(syncEnCurso){
      marcarVersionPendiente(nueva);
      if(intento < 10) setTimeout(()=>aplicarActualizacion(nueva, intento + 1), 3000);
      return false;
    }
    logSecurityEvent('actualizacion', 'Actualizando de ' + BUILD_ACTUAL + ' a ' + nueva);
    showToast('⬇️ Actualizando Reckly a la versión nueva…');
    setTimeout(()=>recargarConVersion(nueva), 700);
    return true;
  }

  // Botón de Ajustes: busca la última versión y recarga (los datos no se borran).
  document.getElementById('btnActualizarApp').onclick = async ()=>{
    const btn = document.getElementById('btnActualizarApp');
    btn.disabled = true;
    showToast('Buscando actualizaciones…');
    let nueva = '';
    try{ nueva = await buildPublicada(); }catch(e){}
    if(nueva && nueva > BUILD_ACTUAL) showToast('⬇️ Instalando la versión ' + nueva + '…');
    else showToast('✅ Ya tienes la última versión. Recargando…');
    setTimeout(()=>recargarConVersion(nueva && nueva > BUILD_ACTUAL ? nueva : BUILD_ACTUAL), 800);
  };

  // Al volver a Reckly (desde otra app o desde la pantalla de inicio) también se revisa.
  document.addEventListener('visibilitychange', ()=>{
    if(document.visibilityState === 'visible') comprobarActualizacion();
  });

  // Tras una recarga por actualización, se limpia "?v=…&t=…" de la dirección.
  (function(){
    const p = new URLSearchParams(location.search);
    if((p.has('v') || p.has('t')) && !p.has('quickadd') && !p.has('nuevo')) history.replaceState({}, '', location.pathname);
    const info = document.getElementById('appBuildInfo');
    if(info && BUILD_ACTUAL) info.textContent = 'Versión ' + BUILD_ACTUAL + ' · busca la última y recarga · tus datos no se borran';
  })();

  // ---------- Init ----------
  loadAll();
  // El tema se guarda también en su propia clave: si una versión anterior de la app reescribió los
  // ajustes sin él, se recupera de ahí. Luego se aplica y se marca el botón correcto.
  (function(){
    let propio = '';
    try { propio = localStorage.getItem('reckly-tema') || ''; } catch(e){}
    if((propio === 'claro' || propio === 'oscuro' || propio === 'sistema') && propio !== settings.tema){ settings.tema = propio; saveSettingsLS(); }
    if(window.RecklyTema) window.RecklyTema.aplicar(settings.tema);
    renderTemaAjustes();
  })();
  accrueInterest();
  const huboAutomaticos = processAutomaticos();
  const huboCuotas = processPlanesCuotas();
  processManejo();
  buildPickers({ reiniciar: true });
  render();
  updatePagerVisibility();

  // Dibuja las gráficas siempre al abrir, sin depender de en qué página quede el usuario
  // (evita que queden en blanco si el salto inicial de página se desincroniza).
  renderGraficas();
  if(settings.tcActivado) renderGraficasTC();

  const vpInit = document.getElementById('pagerViewport');
  requestAnimationFrame(()=>{
    vpInit.scrollLeft = vpInit.clientWidth; // abre directo en Cuentas (página 1), sin animación
    // Verifica dónde quedó realmente el scroll en vez de asumirlo, para que el indicador
    // y el FAB nunca queden desincronizados con lo que se ve en pantalla.
    requestAnimationFrame(()=>{
      const idxReal = vpInit.clientWidth ? Math.round(vpInit.scrollLeft / vpInit.clientWidth) : 1;
      setActivePage(idxReal);
    });
  });

  if(huboAutomaticos || huboCuotas) showToast('Se registraron movimientos programados automáticos');
  // Sube lo que haya quedado pendiente de sesiones anteriores (si el token sigue vigente).
  programarSync();
  // Se deja pintar la pantalla antes de mostrar la confirmación del Atajo.
  setTimeout(()=>cuandoDesbloqueada('quickadd', processQuickAdd), 60);
  setTimeout(()=>cuandoDesbloqueada('nuevo', processNuevoMovimiento), 80);
  setTimeout(processAviso, 90);
  // Busca una versión nueva publicada en GitHub poco después de abrir la app.
  setTimeout(()=>comprobarActualizacion({ forzar: true }), 2500);
  // Trae los movimientos que el atajo del iPhone dejó en la bandeja.
  importarBandeja({forzar:true, silencioso:true});
  // Y los del botón rápido de Android (cola en este mismo teléfono).
  setTimeout(importarRapidoLocal, 120);
  setTimeout(()=>cuandoDesbloqueada('inicio', retomarInicio), 400);
  setTimeout(()=>cuandoDesbloqueada('permiso', ()=>{ pedirPermisoInicial(); retomarAvisos(); }), 700);
  setTimeout(()=>cuandoDesbloqueada('reporte', ()=>revisarReporte()), 900);
})();
