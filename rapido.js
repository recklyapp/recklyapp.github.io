// Reckly · Registro rápido. Dos formas de abrirlo:
// - iPhone (atajo "Mostrar página web"): recibe la URL de la bandeja y su clave en el
//   fragmento #c=<base64url(JSON)> (nunca viaja a ningún servidor) y envía el movimiento a
//   la bandeja del usuario; Reckly lo importa la próxima vez que se abra.
// - Android (botón "Registrar movimiento" de la app instalada, sin #c=): la página se abre
//   dentro de la propia Reckly y comparte su almacenamiento. Las cuentas se leen de ahí y
//   el movimiento queda en una cola local que Reckly importa al abrirse. Sin internet ni bandeja.
(function(){
  'use strict';
  // Dentro de un marco ajeno no arranca (evita que otra página la use como señuelo).
  let enmarcada = true;
  try{ enmarcada = window.top !== window.self; }catch(e){}
  if(enmarcada){ document.documentElement.style.display = 'none'; return; }
  const URL_RE = /^https:\/\/script\.google\.com\/(?:a\/macros\/[A-Za-z0-9.-]{1,100}\/|macros\/)s\/[A-Za-z0-9_-]{20,200}\/exec$/;
  const CLAVE_RE = /^[a-f0-9]{48}$/;
  const CATEGORIAS = {
    // Las mismas de Reckly (app.js, CATEGORIAS_INGRESO / CATEGORIAS_EGRESO).
    Ingreso: [['Salario','💼'],['Prima y bonos','🎉'],['Freelance','💻'],['Negocio','🏪'],['Rendimientos','📈'],['Arriendos','🏠'],['Ventas','🛍️'],['Reembolsos','↩️'],['Regalos','🎁'],['Otros','📦']],
    Egreso: [['Mercado','🛒'],['Comida fuera','🍔'],['Salidas','🍻'],['Entretenimiento','🎬'],['Transporte','🚌'],['Carro y moto','⛽'],['Vivienda','🏠'],['Servicios','💡'],['Suscripciones','📺'],['Salud','🏥'],['Cuidado personal','💇'],['Ropa','👕'],['Educación','🎓'],['Viajes','✈️'],['Regalos','🎁'],['Mascotas','🐾'],['Deudas','💳'],['Otros','📦']]
  };
  const $ = id => document.getElementById(id);
  let config = null;
  let local = false, cuentasLocales = [];
  // Las tarjetas de crédito viajan en la misma lista que las cuentas, con este prefijo
  // (igual que en la hoja de Google). app.js usa el mismo: claveTarjetaRapido().
  const PREFIJO_TC = 'TC: ';
  const esTarjeta = n => n.startsWith(PREFIJO_TC);
  let medio = 'cuenta';        // 'cuenta' | 'tarjeta'
  let entra = false;           // false: Egreso / Compra · true: Ingreso / Pago de la tarjeta
  let cuenta = '', tarjeta = '';
  let lista = null;            // null mientras carga
  const COLA = 'reckly-rapido-cola';
  // ---- Configuración desde el fragmento ----
  // Con "c=" en el fragmento es el enlace del iPhone; sin él, el botón de Android.
  const conEnlace = /(?:^#|&)c=/.test(location.hash);
  try{
    const m = /(?:^#|&)c=([A-Za-z0-9_-]{20,600})/.exec(location.hash);
    if(m){
      const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
      const bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
      const json = new TextDecoder().decode(Uint8Array.from(bin, ch => ch.charCodeAt(0)));
      const c = JSON.parse(json);
      if(c && URL_RE.test(c.u) && CLAVE_RE.test(c.k)) config = { url: c.u, clave: c.k };
    }
  }catch(e){ config = null; }
  if(!config && !conEnlace){
    // Modo Android: siempre se muestra el formulario; las cuentas salen de este teléfono.
    local = true;
    try{
      const d = JSON.parse(localStorage.getItem('finanzas-data') || 'null');
      if(d && Array.isArray(d.cuentas)) cuentasLocales = d.cuentas.map(c=>c && c.nombre).filter(n=>typeof n === 'string' && n).slice(0, 200);
      const aj = JSON.parse(localStorage.getItem('finanzas-settings') || 'null');
      if(aj && aj.tcActivado && d && Array.isArray(d.tarjetas)){
        d.tarjetas.forEach(t=>{
          if(!t || typeof t.nombre !== 'string' || !t.nombre) return;
          const clave = (PREFIJO_TC + t.nombre).trim().slice(0, 60);
          if(!cuentasLocales.includes(clave)) cuentasLocales.push(clave);
        });
      }
    }catch(e){ cuentasLocales = []; }
  }
  if(!config && !local){ $('vistaError').hidden = false; return; }
  if(local){
    $('nota').textContent = 'Se agrega a Reckly en cuanto la abras.';
    $('abrirReckly').hidden = false;
    $('abrirReckly').onclick = ()=>{ location.href = 'index.html'; };
  }
  $('vistaForm').hidden = false;

  // ---- Utilidades ----
  function guardarLocal(k, v){ try{ localStorage.setItem('reckly-rapido-' + k, v); }catch(e){} }
  function leerLocal(k){ try{ return localStorage.getItem('reckly-rapido-' + k) || ''; }catch(e){ return ''; } }
  // Formato colombiano: punto de miles, coma decimal (acepta coma o punto al escribir).
  function formatear(v){
    let s = String(v || '').replace(/[^\d.,]/g, '');
    if(/\.$/.test(s) && !s.includes(',')) s = s.slice(0, -1) + ',';
    const i = s.indexOf(',');
    let ent = (i >= 0 ? s.slice(0, i) : s).replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 13);
    const dec = i >= 0 ? s.slice(i + 1).replace(/\D/g, '').slice(0, 2) : null;
    if(!ent && dec !== null) ent = '0';
    const e = ent ? Number(ent).toLocaleString('es-CO') : '';
    return dec === null ? e : e + ',' + dec;
  }
  function valorMonto(){
    const s = formatear($('monto').value), i = s.indexOf(',');
    const n = Number(((i >= 0 ? s.slice(0, i) : s).replace(/\D/g, '') || '0') + '.' + (i >= 0 ? s.slice(i + 1) || '0' : '0'));
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
  }
  async function bandeja(cuerpo){
    let res;
    try{
      res = await fetch(config.url, { method: 'POST', redirect: 'follow', credentials: 'omit',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ clave: config.clave }, cuerpo)) });
    }catch(e){ throw new Error('No se pudo contactar tu bandeja. Revisa tu internet; si sigue fallando, abre Reckly › Ajustes › ⚡ Botones rápidos.'); }
    let j = null;
    try{ j = await res.json(); }catch(e){}
    if(!j) throw new Error('Tu bandeja no respondió bien. Ábrela en Reckly › Ajustes › ⚡ Botones rápidos.');
    if(!j.ok) throw new Error(String(j.error || 'No se pudo guardar'));
    return j;
  }

  // ---- Cuentas o tarjeta de crédito, y tipo de movimiento ----
  const conTarjeta = ()=> medio === 'tarjeta';
  const esPago = ()=> conTarjeta() && entra;
  const textoTipo = ()=> conTarjeta() ? (entra ? 'Pago' : 'Compra') : (entra ? 'Ingreso' : 'Egreso');
  function pintar(){
    const tc = conTarjeta();
    [['mCuenta', !tc], ['mTarjeta', tc], ['tIngreso', entra], ['tEgreso', !entra]].forEach(([id, on])=>{
      $(id).classList.toggle('on', on); $(id).setAttribute('aria-pressed', String(on));
    });
    $('tIngreso').textContent = tc ? 'Pago' : 'Ingreso';
    $('tEgreso').textContent = tc ? 'Compra' : 'Egreso';
    $('campoTarjeta').hidden = !tc;
    $('campoCuenta').hidden = tc && !entra;
    $('lblCuenta').textContent = tc ? '¿Desde qué cuenta pagas?' : 'Cuenta';
    $('campoCategoria').hidden = esPago(); // los pagos de tarjeta no llevan categoría
    $('desc').placeholder = esPago() ? 'Ej. Pago del mes' : 'Ej. Almuerzo';
    const g = $('guardar');
    g.classList.toggle('ingreso', entra);
    g.textContent = 'Guardar ' + textoTipo().toLowerCase();
    // Categorías: las compras con tarjeta usan las mismas de los egresos.
    const cats = CATEGORIAS[entra && !tc ? 'Ingreso' : 'Egreso'];
    const sel = $('categoria'), previa = sel.value;
    sel.textContent = '';
    const o0 = document.createElement('option'); o0.value = ''; o0.textContent = 'Sin categoría'; sel.appendChild(o0);
    cats.forEach(([v, e])=>{ const o = document.createElement('option'); o.value = v; o.textContent = e + ' ' + v; sel.appendChild(o); });
    if(cats.some(c=>c[0] === previa)) sel.value = previa;
  }
  function cambiar(m, e){ medio = m; entra = e; $('msg').textContent = ''; pintar(); }
  $('mCuenta').onclick = ()=>cambiar('cuenta', false);
  $('mTarjeta').onclick = ()=>cambiar('tarjeta', false);
  $('tEgreso').onclick = ()=>cambiar(medio, false);
  $('tIngreso').onclick = ()=>cambiar(medio, true);
  // El widget de Android abre ?tipo=Egreso o ?tipo=Ingreso.
  entra = new URLSearchParams(location.search).get('tipo') === 'Ingreso';
  // Si la última vez había tarjetas, el selector se muestra desde el inicio (sin saltos al cargar).
  $('medio').hidden = leerLocal('hay-tc') !== '1';
  pintar();

  // ---- Monto ----
  $('monto').addEventListener('input', ()=>{ $('monto').value = formatear($('monto').value); $('msg').textContent = ''; });
  setTimeout(()=>{ try{ $('monto').focus(); }catch(e){} }, 250);

  // ---- Cuentas y tarjetas (las comparte Reckly con la bandeja) ----
  function recibirLista(l){
    lista = l;
    const hay = lista.some(esTarjeta);
    guardarLocal('hay-tc', hay ? '1' : '0');
    $('medio').hidden = !hay;
    if(!hay && conTarjeta()) cambiar('cuenta', false);
    cuenta = pintarChips('cuentas', lista.filter(n=>!esTarjeta(n)), 'cuenta', n=>{ cuenta = n; });
    tarjeta = pintarChips('tarjetas', lista.filter(esTarjeta), 'tarjeta', n=>{ tarjeta = n; });
  }
  // Dibuja los botones y devuelve el elegido: el último usado o, si solo hay uno, ese.
  function pintarChips(id, nombres, recuerdo, elegir){
    const box = $(id);
    box.textContent = '';
    if(!nombres.length){
      const d = document.createElement('div'); d.className = 'cargando';
      d.textContent = local ? 'Todavía no hay cuentas en este teléfono. Abre Reckly y crea una.' : 'Abre Reckly una vez para que tus cuentas aparezcan aquí.';
      box.appendChild(d);
      if(local){
        const b = document.createElement('button'); b.type = 'button'; b.className = 'sec'; b.textContent = 'Abrir Reckly';
        b.style.marginTop = '8px'; b.onclick = ()=>{ location.href = 'index.html'; };
        box.appendChild(b);
      }
      return '';
    }
    const ultima = leerLocal(recuerdo);
    const inicial = nombres.includes(ultima) ? ultima : (nombres.length === 1 ? nombres[0] : '');
    nombres.forEach(nombre=>{
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = esTarjeta(nombre) ? nombre.slice(PREFIJO_TC.length) : nombre;
      b.classList.toggle('on', nombre === inicial);
      b.onclick = ()=>{ elegir(nombre); guardarLocal(recuerdo, nombre); [...box.children].forEach(x=>x.classList.toggle('on', x === b)); $('msg').textContent = ''; };
      box.appendChild(b);
    });
    return inicial;
  }
  function cargarCuentas(){
    if(local){ recibirLista(cuentasLocales); return; }
    bandeja({ accion: 'cuentas' })
      .then(j=> recibirLista(Array.isArray(j.cuentas) ? j.cuentas.filter(c=>typeof c === 'string').slice(0, 200) : []))
      .catch(e=>{
        ['cuentas', 'tarjetas'].forEach(id=>{
          const box = $(id); box.textContent = '';
          const d = document.createElement('div'); d.className = 'cargando'; d.textContent = e.message + ' ';
          const r = document.createElement('button'); r.type = 'button'; r.className = 'sec'; r.textContent = 'Reintentar';
          r.style.marginTop = '8px';
          r.onclick = ()=>{ ['cuentas', 'tarjetas'].forEach(x=>{ $(x).innerHTML = '<div class="cargando">Cargando…</div>'; }); cargarCuentas(); };
          box.append(d, r);
        });
      });
  }
  cargarCuentas();

  // ---- Guardar ----
  $('guardar').onclick = async ()=>{
    const monto = valorMonto();
    const msg = $('msg');
    const tc = conTarjeta(), pago = esPago(), que = textoTipo();
    if(!(monto > 0)){ msg.textContent = 'Escribe el monto.'; $('monto').focus(); return; }
    if(tc && !tarjeta){ msg.textContent = 'Elige la tarjeta.'; return; }
    if((!tc || pago) && !cuenta){ msg.textContent = pago ? 'Elige la cuenta con la que pagas.' : 'Elige la cuenta.'; return; }
    // Un enlace de otra persona enviaría tus movimientos a SU bandeja: si no es la que se usó
    // siempre en este teléfono, se pregunta antes de enviar nada.
    if(!local){
      const usada = leerLocal('bandeja');
      if(usada && usada !== config.url && !confirm('Este enlace usa una bandeja distinta a la de siempre.\n\nAcepta solo si acabas de reinstalar tus botones rápidos en Reckly. Si el enlace te lo envió otra persona, cancela.')){
        msg.textContent = 'No se envió nada.'; return;
      }
    }
    const g = $('guardar');
    g.disabled = true; g.textContent = 'Guardando…'; msg.textContent = '';
    try{
      // Formato que ya entiende cualquier bandeja instalada (no hay que actualizarla):
      //   compra con tarjeta → Egreso en "TC: tarjeta"
      //   pago de la tarjeta → Ingreso en "TC: tarjeta", con la cuenta de origen en "cat"
      const mov = { tipo: entra ? 'Ingreso' : 'Egreso', cuenta: tc ? tarjeta : cuenta, monto,
        desc: $('desc').value.trim().slice(0, 200), cat: pago ? cuenta : $('categoria').value };
      const nombreTC = tarjeta.slice(PREFIJO_TC.length);
      const resumen = que + ' de $ ' + monto.toLocaleString('es-CO', monto % 1 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 })
        + (pago ? ' a ' + nombreTC + ' desde ' + cuenta : tc ? ' con ' + nombreTC : ' en ' + cuenta) + '.';
      let texto;
      if(local){
        // Cola local que Reckly importa al abrirse (máximo 100 pendientes).
        let cola = [];
        try{ cola = JSON.parse(localStorage.getItem(COLA) || '[]'); }catch(e){ cola = []; }
        if(!Array.isArray(cola)) cola = [];
        if(cola.length >= 100) throw new Error('Hay muchos movimientos sin pasar a Reckly. Ábrela para que los agregue.');
        cola.push(Object.assign({ id: crypto.randomUUID(), fecha: new Date().toISOString() }, mov));
        try{ localStorage.setItem(COLA, JSON.stringify(cola)); }
        catch(e){ throw new Error('No se pudo guardar en este teléfono. Abre Reckly y regístralo desde ahí.'); }
        texto = resumen + ' Se agrega a Reckly en cuanto la abras.';
      } else {
        await bandeja(Object.assign({ accion: 'agregar' }, mov));
        guardarLocal('bandeja', config.url);
        texto = resumen + ' Se verá en Reckly al abrirla. Ya puedes cerrar esta ventana.';
      }
      if(tc) guardarLocal('tarjeta', tarjeta);
      if(!tc || pago) guardarLocal('cuenta', cuenta);
      $('vistaForm').hidden = true;
      $('vistaExito').hidden = false;
      $('exitoTitulo').textContent = que + (que === 'Compra' ? ' guardada' : ' guardado');
      $('exitoTexto').textContent = texto;
    }catch(e){
      msg.textContent = e.message;
    }finally{
      g.disabled = false; pintar();
    }
  };
  $('otro').onclick = ()=>{
    $('monto').value = ''; $('desc').value = ''; $('categoria').value = '';
    $('vistaExito').hidden = true; $('vistaForm').hidden = false;
    setTimeout(()=>{ try{ $('monto').focus(); }catch(e){} }, 100);
  };
})();
