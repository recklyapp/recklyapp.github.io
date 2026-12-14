// Reckly · Reporte mensual en PDF (una sola página, tamaño carta/A4)
// Se dibuja en el teléfono con primitivas PDF (texto, rectángulos y trazos vectoriales),
// sin librerías externas ni conexión: nada sale del dispositivo hasta que el usuario
// descarga o comparte el archivo.
(function(){
  'use strict';

  // ---------- Página y colores ----------
  const W = 595.28, H = 841.89, M = 34, CW = W - 2 * M; // A4 en puntos
  const C = { ink:[21,34,56], inkSoft:[60,74,99], gris:[107,122,147], linea:[228,232,240], papel:[246,248,251],
    menta:[45,212,167], mentaOsc:[21,154,128], mentaSuave:[234,251,245], subt:[191,239,224], rojo:[220,38,38],
    rojoSuave:[248,113,113], blanco:[255,255,255], azul:[79,124,255] };
  const hex = h => { const s = String(h || '').replace('#', ''); return /^[0-9a-f]{6}$/i.test(s) ? [0, 2, 4].map(i=>parseInt(s.substr(i, 2), 16)) : C.mentaOsc; };

  // ---------- Métrica de Helvetica (ancho por 1000 unidades) ----------
  const ANCHO = {
    n: ' 278!278"355#556$556%889&667\'191(333)333*389+584,278-333.278/278:278;278<584=584>584?556@1015[278\\278]278^469_556`333{334|260}334~584' +
       'A667B667C722D722E667F611G778H722I278J500K667L556M833N722O778P667Q778R722S667T611U722V667W944X667Y667Z611' +
       'a556b556c500d556e556f278g556h556i222j222k500l222m833n556o556p556q556r333s500t278u556v500w722x500y500z500',
    b: ' 278!333"474#556$556%889&722\'238(333)333*389+584,278-333.278/278:333;333<584=584>584?611@975[333\\278]333^584_556`333{389|280}389~584' +
       'A722B722C722D722E667F611G778H722I278J556K722L611M833N722O778P667Q778R722S667T611U722V667W944X667Y667Z611' +
       'a556b611c556d611e556f333g611h611i278j278k556l278m889n611o611p611q611r389s556t333u611v556w778x556y556z500'
  };
  const TABLA = {};
  Object.keys(ANCHO).forEach(k=>{
    const t = TABLA[k] = {}; const s = ANCHO[k];
    for(let i = 0; i < s.length;){ const ch = s[i]; let j = i + 1; while(j < s.length && /\d/.test(s[j])) j++; t[ch] = Number(s.slice(i + 1, j)); i = j; }
    for(let d = 0; d <= 9; d++) t[String(d)] = 556;
  });
  const BASE = { 'á':'a','é':'e','í':'i','ó':'o','ú':'u','ü':'u','ñ':'n','Á':'A','É':'E','Í':'I','Ó':'O','Ú':'U','Ü':'U','Ñ':'N','à':'a','è':'e','ç':'c' };
  const ESPECIAL = { '–':556, '—':1000, '•':350, '·':278, '…':1000, '¿':611, '¡':333, 'º':365, 'ª':370, '€':556, '“':333, '”':333, '‘':222, '’':222, '%':889 };
  // Convierte a WinAnsi (la codificación de las fuentes estándar del PDF). Lo que no existe
  // en ella (emojis, otros alfabetos) se omite para que el PDF siempre sea válido.
  const WIN = { '€':0x80, '‚':0x82, '…':0x85, '‘':0x91, '’':0x92, '“':0x93, '”':0x94, '•':0x95, '–':0x96, '—':0x97 };
  function limpiar(s){
    let out = '';
    for(const ch of String(s == null ? '' : s)){
      const c = ch.codePointAt(0);
      if(WIN[ch] || (c >= 32 && c < 127) || (c >= 0xA0 && c <= 0xFF)) out += ch;
      else if(c === 9 || c === 10 || c === 13) out += ' ';
    }
    return out.replace(/\s+/g, ' ').trim();
  }
  function ancho(s, tam, negrita){
    const t = TABLA[negrita ? 'b' : 'n']; let w = 0;
    for(const ch of s){ w += t[ch] || t[BASE[ch]] || ESPECIAL[ch] || 556; }
    return w * tam / 1000;
  }
  function recortar(s, tam, negrita, max){
    s = limpiar(s);
    if(ancho(s, tam, negrita) <= max) return s;
    while(s.length > 1 && ancho(s + '…', tam, negrita) > max) s = s.slice(0, -1);
    return s.trimEnd() + '…';
  }
  function cadenaPdf(s){
    let out = '(';
    for(const ch of s){
      const c = WIN[ch] || ch.codePointAt(0);
      if(ch === '(' || ch === ')' || ch === '\\') out += '\\' + ch;
      else if(c < 32 || c > 126) out += '\\' + c.toString(8).padStart(3, '0');
      else out += ch;
    }
    return out + ')';
  }

  // ---------- Números ----------
  function miles(n){ return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function dinero(v, opc){
    v = Math.round((Number(v) || 0) * 100) / 100;
    const neg = v < 0, a = Math.abs(v), ent = Math.floor(a), dec = Math.round((a - ent) * 100);
    const txt = '$ ' + miles(ent) + (dec && !(opc && opc.sinDecimales) ? ',' + String(dec).padStart(2, '0') : '');
    return (neg ? '-' : (opc && opc.signo && v > 0 ? '+' : '')) + txt;
  }
  function compacto(v){
    const a = Math.abs(v), s = v < 0 ? '-' : '';
    if(a >= 1e9) return s + '$' + (a / 1e9).toFixed(1).replace('.', ',') + ' mil M';
    if(a >= 1e6) return s + '$' + (a / 1e6).toFixed(1).replace('.', ',') + ' M';
    if(a >= 1e3) return s + '$' + Math.round(a / 1e3) + ' mil';
    return s + '$' + Math.round(a);
  }
  const pct = v => (Math.round(v * 1000) / 10).toFixed(1).replace('.', ',') + '%';
  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;

  // ---------- Lienzo (coordenadas desde arriba, en puntos) ----------
  function Lienzo(){ this.ops = []; }
  const L = Lienzo.prototype;
  const f3 = n => (Math.round(n * 100) / 100).toString();
  const col = rgb => rgb.map(v=>f3(v / 255)).join(' ');
  L.rect = function(x, y, w, h, relleno){ this.ops.push(`${col(relleno)} rg ${f3(x)} ${f3(H - y - h)} ${f3(w)} ${f3(h)} re f`); };
  L.redondo = function(x, y, w, h, r, relleno){
    const k = r * 0.5523, X = x, Y = H - y - h;
    this.ops.push(`${col(relleno)} rg ${f3(X + r)} ${f3(Y)} m ${f3(X + w - r)} ${f3(Y)} l ${f3(X + w - r + k)} ${f3(Y)} ${f3(X + w)} ${f3(Y + r - k)} ${f3(X + w)} ${f3(Y + r)} c ` +
      `${f3(X + w)} ${f3(Y + h - r)} l ${f3(X + w)} ${f3(Y + h - r + k)} ${f3(X + w - r + k)} ${f3(Y + h)} ${f3(X + w - r)} ${f3(Y + h)} c ` +
      `${f3(X + r)} ${f3(Y + h)} l ${f3(X + r - k)} ${f3(Y + h)} ${f3(X)} ${f3(Y + h - r + k)} ${f3(X)} ${f3(Y + h - r)} c ` +
      `${f3(X)} ${f3(Y + r)} l ${f3(X)} ${f3(Y + r - k)} ${f3(X + r - k)} ${f3(Y)} ${f3(X + r)} ${f3(Y)} c f`);
  };
  L.linea = function(x1, y1, x2, y2, color, grosor){ this.ops.push(`${col(color)} RG ${f3(grosor || 0.6)} w ${f3(x1)} ${f3(H - y1)} m ${f3(x2)} ${f3(H - y2)} l S`); };
  L.poli = function(puntos, color, grosor, relleno){
    const p = puntos.map(([x, y], i)=>`${f3(x)} ${f3(H - y)} ${i ? 'l' : 'm'}`).join(' ');
    this.ops.push(relleno ? `${col(relleno)} rg ${p} h f` : `${col(color)} RG ${f3(grosor)} w 1 J 1 j ${p} S`);
  };
  L.circulo = function(cx, cy, r, relleno){
    const k = r * 0.5523, Y = H - cy;
    this.ops.push(`${col(relleno)} rg ${f3(cx + r)} ${f3(Y)} m ${f3(cx + r)} ${f3(Y + k)} ${f3(cx + k)} ${f3(Y + r)} ${f3(cx)} ${f3(Y + r)} c ${f3(cx - k)} ${f3(Y + r)} ${f3(cx - r)} ${f3(Y + k)} ${f3(cx - r)} ${f3(Y)} c ` +
      `${f3(cx - r)} ${f3(Y - k)} ${f3(cx - k)} ${f3(Y - r)} ${f3(cx)} ${f3(Y - r)} c ${f3(cx + k)} ${f3(Y - r)} ${f3(cx + r)} ${f3(Y - k)} ${f3(cx + r)} ${f3(Y)} c f`);
  };
  // alin: 'i' izquierda, 'd' derecha, 'c' centro. "x" es el borde según la alineación.
  L.texto = function(s, x, y, tam, opc){
    opc = opc || {};
    const t = opc.max ? recortar(s, tam, opc.b, opc.max) : limpiar(s);
    if(!t) return 0;
    const w = ancho(t, tam, opc.b);
    const X = opc.alin === 'd' ? x - w : opc.alin === 'c' ? x - w / 2 : x;
    this.ops.push(`BT /${opc.b ? 'F2' : 'F1'} ${f3(tam)} Tf ${col(opc.color || C.ink)} rg ${f3(X)} ${f3(H - y)} Td ${cadenaPdf(t)} Tj ET`);
    return w;
  };
  // Texto que se achica hasta caber en "max".
  L.ajustado = function(s, x, y, tam, min, max, opc){
    let t = tam; while(t > min && ancho(limpiar(s), t, opc && opc.b) > max) t -= 0.5;
    return this.texto(s, x, y, t, Object.assign({}, opc, { max }));
  };

  // ---------- PDF ----------
  function armarPdf(contenido, titulo){
    const objetos = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
      `<< /Length ${contenido.length} >>\nstream\n${contenido}\nendstream`,
      `<< /Title ${cadenaPdf(limpiar(titulo))} /Producer (Reckly) /Creator (Reckly) >>`
    ];
    let pdf = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
    const offs = [];
    objetos.forEach((o, i)=>{ offs.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = pdf.length;
    pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n` + offs.map(o=>String(o).padStart(10, '0') + ' 00000 n \n').join('');
    pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    // Todo el contenido ya está en ASCII (los acentos van como \ooo), así que 1 carácter = 1 byte.
    const out = new Uint8Array(pdf.length);
    for(let i = 0; i < pdf.length; i++) out[i] = pdf.charCodeAt(i) & 0xFF;
    return out;
  }

  // ---------- Construcción del one page ----------
  // info: { periodoTexto, generadoTexto, cuentas, movimientos, tarjetas, movimientosTC, diario, categoriasColor }
  function construir(info){
    const g = new Lienzo();
    const movs = info.movimientos || [], cuentas = info.cuentas || [], diario = info.diario || [];
    const suma = (arr, f) => r2(arr.reduce((a, x)=>a + f(x), 0));
    const ingresos = movs.filter(m=>m.tipo === 'Ingreso'), egresos = movs.filter(m=>m.tipo === 'Egreso');
    const totIng = suma(ingresos, m=>m.monto), totEgr = suma(egresos, m=>m.monto);
    const sIni = suma(cuentas, c=>c.inicial), sFin = suma(cuentas, c=>c.final);
    const rend = suma(cuentas, c=>c.rendimientos), ajus = suma(cuentas, c=>c.ajustes);
    const variacion = sIni !== 0 ? (sFin - sIni) / Math.abs(sIni) : 0;
    const ahorro = totIng > 0 ? (totIng - totEgr) / totIng : 0;
    const colorCat = info.categoriasColor || {};
    function agrupar(lista){
      const t = {};
      lista.forEach(m=>{ const k = m.categoria || 'Sin categoría'; t[k] = (t[k] || 0) + m.monto; });
      return Object.keys(t).map(k=>({ nombre:k, total:r2(t[k]) })).sort((a, b)=>b.total - a.total);
    }
    function seccion(titulo, x, y, w, extra){
      g.texto(titulo, x, y, 10.5, { b:1, color:C.mentaOsc });
      if(extra) g.texto(extra, x + w, y, 7, { alin:'d', color:C.gris });
      g.linea(x, y + 5, x + w, y + 5, C.menta, 0.8);
    }

    // --- Encabezado ---
    g.rect(0, 0, W, 86, C.ink);
    g.rect(0, 86, W, 3, C.menta);
    g.texto(info.titulo || 'Reporte mensual', M, 40, 22, { b:1, color:C.blanco });
    g.texto(`Periodo: ${info.periodoTexto}`, M, 60, 9.5, { color:C.subt });
    g.texto(`Generado el ${info.generadoTexto}`, M, 73, 7.5, { color:[140, 160, 185] });
    g.texto('RECKLY', W - M, 40, 12, { b:1, alin:'d', color:C.menta });
    g.texto('Informe financiero personal', W - M, 53, 7.5, { alin:'d', color:[140, 160, 185] });

    // --- Indicadores ---
    let y = 106;
    const kw = (CW - 30) / 4, kh = 64;
    const kpis = [
      ['SALDO INICIAL', dinero(sIni), C.ink, `Rendimientos ${dinero(rend, { sinDecimales:1 })}`],
      ['INGRESOS', dinero(totIng), C.mentaOsc, `${ingresos.length} movimiento${ingresos.length === 1 ? '' : 's'}`],
      ['EGRESOS', dinero(totEgr), C.rojo, `Tasa de ahorro ${pct(ahorro)}`],
      ['SALDO FINAL', dinero(sFin), C.ink, `Variación ${variacion >= 0 ? '+' : ''}${pct(variacion)}`]
    ];
    kpis.forEach(([l, v, color, sub], i)=>{
      const x = M + i * (kw + 10);
      g.redondo(x, y, kw, kh, 6, C.papel);
      g.rect(x, y + 8, 3, kh - 16, i === 3 ? C.mentaOsc : C.menta);
      g.texto(l, x + 12, y + 18, 7, { b:1, color:C.gris });
      g.ajustado(v, x + 12, y + 38, 14, 9, kw - 20, { b:1, color });
      g.texto(sub, x + 12, y + 53, 7, { color:C.gris, max:kw - 20 });
    });
    y += kh + 12;
    // Franja: flujo neto y ajustes
    g.redondo(M, y, CW, 22, 5, C.mentaSuave);
    const neto = r2(totIng - totEgr);
    let xr = M + 12;
    xr += g.texto('Flujo neto del periodo:', xr, y + 14.5, 8, { color:C.inkSoft }) + 5;
    xr += g.texto(dinero(neto, { signo:1 }), xr, y + 14.5, 8, { b:1, color: neto >= 0 ? C.mentaOsc : C.rojo }) + 16;
    xr += g.texto('Movimientos registrados:', xr, y + 14.5, 8, { color:C.inkSoft }) + 5;
    xr += g.texto(String(movs.length), xr, y + 14.5, 8, { b:1 }) + 16;
    if(ajus !== 0){
      xr += g.texto('Ajustes manuales de saldo:', xr, y + 14.5, 8, { color:C.inkSoft }) + 5;
      g.texto(dinero(ajus, { signo:1 }), xr, y + 14.5, 8, { b:1 });
    }
    y += 22 + 20;

    // --- Estado de cuentas ---
    seccion('Estado de cuentas', M, y, CW, `${cuentas.length} cuenta${cuentas.length === 1 ? '' : 's'}`);
    y += 12;
    const cols = [ ['Cuenta', 148, 'i'], ['Saldo inicial', 70, 'd'], ['Ingresos', 64, 'd'], ['Egresos', 64, 'd'], ['Rend. / ajustes', 64, 'd'], ['Saldo final', 72, 'd'], ['Var.', 45, 'd'] ];
    function filaTabla(valores, yy, opc){
      let x = M;
      cols.forEach(([, w, al], i)=>{
        const v = valores[i]; if(v == null || v === '') { x += w; return; }
        const o = Object.assign({ alin:al === 'd' ? 'd' : 'i', max:w - 10 }, opc, (opc && opc.colores && opc.colores[i]) ? { color:opc.colores[i] } : {});
        g.texto(v, al === 'd' ? x + w - 6 : x + 6, yy, opc && opc.tam || 7.5, o);
        x += w;
      });
    }
    g.rect(M, y, CW, 16, C.mentaOsc);
    filaTabla(cols.map(c=>c[0]), y + 11, { b:1, color:C.blanco, tam:7.3 });
    y += 16;
    let listaC = cuentas.slice();
    if(listaC.length > 7){ // las más grandes y el resto agrupado
      listaC.sort((a, b)=>Math.abs(b.final) - Math.abs(a.final));
      const resto = listaC.slice(6);
      listaC = listaC.slice(0, 6).concat([{ nombre:`Otras ${resto.length} cuentas`, inicial:suma(resto, c=>c.inicial), ingresos:suma(resto, c=>c.ingresos), egresos:suma(resto, c=>c.egresos), rendimientos:suma(resto, c=>c.rendimientos), ajustes:suma(resto, c=>c.ajustes), final:suma(resto, c=>c.final), incluida:true }]);
    }
    const cel = v => v ? dinero(v) : '–';
    listaC.forEach((c, i)=>{
      if(i % 2) g.rect(M, y, CW, 15, C.papel);
      const v = c.inicial !== 0 ? (c.final - c.inicial) / Math.abs(c.inicial) : 0;
      filaTabla([c.nombre + (c.incluida ? '' : ' (fuera del total)'), cel(c.inicial), cel(c.ingresos), cel(c.egresos), cel(r2(c.rendimientos + c.ajustes)), cel(c.final), c.inicial ? pct(v) : '–'], y + 10.5,
        { colores:[C.ink, C.inkSoft, C.mentaOsc, C.rojo, C.inkSoft, C.ink, v < 0 ? C.rojo : C.inkSoft], b:0 });
      y += 15;
    });
    if(!listaC.length){ g.texto('No hay cuentas registradas.', M + 6, y + 10.5, 7.5, { color:C.gris }); y += 15; }
    g.rect(M, y, CW, 17, C.mentaSuave); g.linea(M, y, M + CW, y, C.mentaOsc, 1);
    filaTabla(['Total', cel(sIni), cel(suma(cuentas, c=>c.ingresos)), cel(suma(cuentas, c=>c.egresos)), cel(r2(rend + ajus)), cel(sFin), sIni ? pct(variacion) : '–'], y + 11.5, { b:1 });
    y += 17 + 22;

    // --- Gráficos: egresos por categoría (izq.) y evolución del saldo (der.) ---
    const wl = 292, wr = CW - wl - 18, xr0 = M + wl + 18, yG = y;
    seccion('Egresos por categoría', M, y, wl, totEgr ? dinero(totEgr) : '');
    seccion('Evolución del saldo total', xr0, y, wr, '');
    let yl = y + 14;
    const cats = agrupar(egresos);
    let barras = cats.slice(0, 8);
    if(cats.length > 8) barras = cats.slice(0, 7).concat([{ nombre:`Otras (${cats.length - 7})`, total:suma(cats.slice(7), x=>x.total), color:[148, 163, 184] }]);
    const maxB = barras.reduce((a, x)=>Math.max(a, x.total), 0) || 1;
    const etq = 78, colMonto = 96, anchoB = wl - etq - colMonto - 4;
    if(!barras.length){ g.texto('Sin egresos en el periodo.', M, yl + 12, 8, { color:C.gris }); }
    barras.forEach(x=>{
      g.texto(x.nombre, M, yl + 9, 7.5, { max:etq - 6, color:C.inkSoft });
      g.redondo(M + etq, yl + 2, anchoB, 9, 2.5, C.papel);
      const wB = Math.max(2.5, anchoB * x.total / maxB);
      g.redondo(M + etq, yl + 2, wB, 9, 2.5, x.color || hex(colorCat[x.nombre]));
      g.texto(`${dinero(x.total, { sinDecimales:1 })}  ·  ${totEgr ? Math.round(x.total / totEgr * 100) : 0}%`, M + wl, yl + 9.5, 7.3, { alin:'d', color:C.ink });
      yl += 16;
    });

    // Línea del saldo total (área suave + línea)
    const ch = { x: xr0 + 40, y: y + 18, w: wr - 46, h: 92 };
    if(diario.length >= 2){
      const vals = diario.map(d=>d.saldo);
      let mn = Math.min(...vals), mx = Math.max(...vals);
      if(mx === mn){ mx += Math.abs(mx) * 0.05 || 1; mn -= Math.abs(mn) * 0.05 || 1; }
      const pad = (mx - mn) * 0.12; mn -= pad; mx += pad;
      const px = i => ch.x + ch.w * i / (vals.length - 1), py = v => ch.y + ch.h - (v - mn) / (mx - mn) * ch.h;
      for(let k = 0; k <= 3; k++){
        const v = mn + (mx - mn) * k / 3, yy = py(v);
        g.linea(ch.x, yy, ch.x + ch.w, yy, C.linea, 0.5);
        g.texto(compacto(v), ch.x - 5, yy + 2.5, 6.3, { alin:'d', color:C.gris });
      }
      const pts = vals.map((v, i)=>[px(i), py(v)]);
      g.poli([[ch.x, ch.y + ch.h]].concat(pts, [[ch.x + ch.w, ch.y + ch.h]]), null, 0, [214, 245, 235]);
      g.poli(pts, C.mentaOsc, 1.6);
      g.circulo(pts[pts.length - 1][0], pts[pts.length - 1][1], 2.6, C.mentaOsc);
      g.texto(diario[0].etiqueta, ch.x, ch.y + ch.h + 10, 6.5, { color:C.gris });
      g.texto(diario[diario.length - 1].etiqueta, ch.x + ch.w, ch.y + ch.h + 10, 6.5, { alin:'d', color:C.gris });
      // Máximo y mínimo del periodo
      const iMax = vals.indexOf(Math.max(...vals)), iMin = vals.indexOf(Math.min(...vals));
      g.texto(`Máximo ${dinero(vals[iMax], { sinDecimales:1 })} (${diario[iMax].etiqueta})   ·   Mínimo ${dinero(vals[iMin], { sinDecimales:1 })} (${diario[iMin].etiqueta})`, xr0, ch.y + ch.h + 22, 6.5, { color:C.inkSoft, max:wr });
    } else {
      g.texto('Sin datos suficientes para graficar.', xr0, y + 30, 8, { color:C.gris });
    }
    // Ingresos por categoría (las 3 principales) debajo de la línea
    let yi = ch.y + ch.h + 38;
    g.texto('Principales ingresos', xr0, yi, 8, { b:1, color:C.inkSoft });
    yi += 4;
    const cIng = agrupar(ingresos).slice(0, 3);
    if(!cIng.length){ g.texto('Sin ingresos en el periodo.', xr0, yi + 10, 7.3, { color:C.gris }); }
    cIng.forEach(x=>{
      yi += 11;
      g.circulo(xr0 + 3, yi - 2.5, 2.4, hex(colorCat[x.nombre]) || C.azul);
      g.texto(x.nombre, xr0 + 10, yi, 7.3, { color:C.inkSoft, max:wr - 100 });
      g.texto(`${dinero(x.total, { sinDecimales:1 })}  ·  ${totIng ? Math.round(x.total / totIng * 100) : 0}%`, xr0 + wr, yi, 7.3, { alin:'d' });
    });
    y = Math.max(yl, yi + 6, yG + 40) + 16;

    // --- Tarjetas de crédito (si hay) ---
    const tarjetas = info.tarjetas || [];
    if(tarjetas.length){
      const mtc = info.movimientosTC || [];
      seccion('Tarjetas de crédito', M, y, CW, `${mtc.length} movimiento${mtc.length === 1 ? '' : 's'}`);
      y += 12;
      const ct = [['Tarjeta', 170, 'i'], ['Cupo disponible inicial', 95, 'd'], ['Compras', 80, 'd'], ['Pagos', 80, 'd'], ['Cupo disponible final', 102, 'd']];
      let x = M;
      g.rect(M, y, CW, 15, C.mentaOsc);
      ct.forEach(([t, w, al])=>{ g.texto(t, al === 'd' ? x + w - 6 : x + 6, y + 10.5, 7.3, { b:1, color:C.blanco, alin:al === 'd' ? 'd' : 'i' }); x += w; });
      y += 15;
      tarjetas.slice(0, 4).forEach((t, i)=>{
        if(i % 2) g.rect(M, y, CW, 14, C.papel);
        let xx = M;
        [[t.nombre, C.ink], [dinero(t.inicial), C.inkSoft], [t.compras ? dinero(t.compras) : '–', C.rojo], [t.pagos ? dinero(t.pagos) : '–', C.mentaOsc], [dinero(t.final), C.ink]].forEach(([v, color], j)=>{
          const [, w, al] = ct[j];
          g.texto(v, al === 'd' ? xx + w - 6 : xx + 6, y + 10, 7.5, { color, alin:al === 'd' ? 'd' : 'i', max:w - 10 }); xx += w;
        });
        y += 14;
      });
      y += 18;
    }

    // --- Movimientos ---
    const limite = H - 50;
    const filasDisp = Math.max(0, Math.floor((limite - (y + 28)) / 13));
    let lista = movs.slice(), nota;
    if(lista.length > filasDisp){
      lista = lista.slice().sort((a, b)=>b.monto - a.monto).slice(0, filasDisp).sort((a, b)=>a.fecha - b.fecha);
      nota = `Los ${lista.length} más importantes de ${movs.length}`;
    } else nota = `${movs.length} movimiento${movs.length === 1 ? '' : 's'}`;
    seccion('Movimientos del periodo', M, y, CW, nota);
    y += 12;
    const cm = [['Fecha', 50, 'i'], ['Cuenta', 92, 'i'], ['Categoría', 94, 'i'], ['Descripción', 196, 'i'], ['Monto', 95, 'd']];
    let x = M;
    g.rect(M, y, CW, 15, C.mentaOsc);
    cm.forEach(([t, w, al])=>{ g.texto(t, al === 'd' ? x + w - 6 : x + 6, y + 10.5, 7.3, { b:1, color:C.blanco, alin:al === 'd' ? 'd' : 'i' }); x += w; });
    y += 15;
    if(!lista.length){ g.texto('No hay movimientos en este periodo.', M + 6, y + 10, 7.5, { color:C.gris }); y += 13; }
    const dd = f => `${String(f.getDate()).padStart(2, '0')}/${String(f.getMonth() + 1).padStart(2, '0')}`;
    lista.forEach((m, i)=>{
      if(i % 2) g.rect(M, y, CW, 13, C.papel);
      const esIng = m.tipo === 'Ingreso';
      const vals = [[dd(m.fecha), C.inkSoft], [m.cuenta, C.ink], [m.categoria || 'Sin categoría', C.inkSoft], [m.descripcion || '—', C.inkSoft], [(esIng ? '+' : '-') + dinero(m.monto), esIng ? C.mentaOsc : C.rojo]];
      let xx = M;
      vals.forEach(([v, color], j)=>{
        const [, w, al] = cm[j];
        g.texto(v, al === 'd' ? xx + w - 6 : xx + 6, y + 9.3, 7.2, { color, alin:al === 'd' ? 'd' : 'i', max:w - 10, b: j === 4 ? 1 : 0 }); xx += w;
      });
      y += 13;
    });

    // --- Pie de página ---
    g.linea(M, H - 34, W - M, H - 34, C.linea, 0.6);
    g.texto('Reckly · Los rendimientos se suman al saldo cada día y no se cuentan como ingresos. Los pagos de tarjeta figuran como egresos de la cuenta que pagó.', M, H - 22, 6.3, { color:C.gris, max:CW - 70 });
    g.texto('Página 1 de 1', W - M, H - 22, 6.3, { alin:'d', color:C.gris });

    return armarPdf(g.ops.join('\n'), 'Reckly · ' + (info.titulo || 'Reporte mensual') + ' · ' + info.periodoTexto);
  }

  window.RecklyReporte = Object.freeze({ construir, tipo: 'application/pdf', extension: 'pdf' });
})();
