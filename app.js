{
const CLP=new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP',maximumFractionDigits:0});
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>CLP.format(Math.round(+n||0));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const fdate=s=>s?s.split('-').reverse().join('/'):'';
/* RindeMás · app personal de rendición de gastos de jefatura */
/* Categoría → columna de Matriz Detalle (Peaje y Pasaje comparten la columna F "PEAJE/PASAJES") */
const CATS=[['Combustible','D'],['Estacionamiento','E'],['Peaje','F'],['Pasaje','F'],['Alimentación','G'],['Librería','H'],['Otros','I'],['Alojamiento','J']];
const catDir=c=>String(c||'Otros').replace(/[\/\\:*?"<>|#%]/g,'-').replace(/\s+/g,'_').trim();
const DEFCFG={cats:CATS.map(([n,col])=>({n,col})),dias:60};
const S={me:'yo',ui:{},perfil:null,gastos:{},cfg:DEFCFG,visitas:{},xcfg:{},gh:{repo:'',token:'',branch:'main'}};
let CART=null,COB=null;
let editId=null,draft=null;
const after={};
const VIEWS=[['inicio','Inicio'],['nueva','Subir boleta'],['mis','Mis gastos'],['visitas','Plan de visitas'],['planilla','Planilla Excel'],['perfil','Configuración']];
const toast=m=>{const t=$('#toast');t.textContent=m;t.style.display='block';clearTimeout(toast.h);toast.h=setTimeout(()=>t.style.display='none',3200)};
const num=v=>String(v??'').replace(/[^\d]/g,'');
const mesDe=f=>(f||'').slice(0,7);
const MESN=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const mesTxt=m=>m?MESN[+m.slice(5,7)-1]+' '+m.slice(0,4):'';
const finMes=m=>{const [y,mm]=m.split('-').map(Number);const d=new Date(Date.UTC(y,mm,0));return d.toISOString().slice(0,10)};

/* ---------- almacenamiento local: datos en localStorage, fotos y bases en IndexedDB ---------- */
const LS='rindemas_v1';
function save(){try{localStorage.setItem(LS,JSON.stringify({ui:S.ui,perfil:S.perfil,gastos:S.gastos,cfg:S.cfg,visitas:S.visitas,xcfg:S.xcfg,gh:S.gh}))}catch(e){toast('Memoria del navegador llena: exporta un respaldo')}}
function load(){try{const d=JSON.parse(localStorage.getItem(LS)||'null');if(d){S.ui=d.ui||{};S.perfil=d.perfil||null;S.gastos=d.gastos||{};S.visitas=d.visitas||{};S.xcfg=d.xcfg||{};S.gh=d.gh||S.gh;S.cfg={...DEFCFG,dias:d.cfg?.dias||60}}}catch{}
  const cy=new Date().getFullYear();for(const g of Object.values(S.gastos)){if(g.fecha&&+g.fecha.slice(0,4)>cy){g.fecha=cy+g.fecha.slice(4);g.gh=g.gh==='ok'?'':g.gh}g.uid='yo';if(g.cat==='Peaje / Pasajes')g.cat=/BUS|PULLMAN|LATAM|SKY|JETSMART|UBER|CABIFY|TAXI|DIDI|PASAJE/i.test(g.comercio+' '+(g.texto||''))?'Pasaje':'Peaje';if(!S.cfg.cats.some(c=>c.n===g.cat))g.cat='Otros'}}
let idbP=null;
function idb(){return idbP||(idbP=new Promise((res,rej)=>{const r=indexedDB.open('rindemas',2);r.onupgradeneeded=()=>{const d=r.result;if(!d.objectStoreNames.contains('imgs'))d.createObjectStore('imgs');if(!d.objectStoreNames.contains('files'))d.createObjectStore('files')};r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)}))}
async function imgPut(id,d){const db=await idb();return new Promise((res,rej)=>{const t=db.transaction('imgs','readwrite');t.objectStore('imgs').put(d,id);t.oncomplete=res;t.onerror=()=>rej(t.error)})}
async function imgGet(id){try{const db=await idb();return await new Promise(res=>{const r=db.transaction('imgs').objectStore('imgs').get(id);r.onsuccess=()=>res(r.result||null);r.onerror=()=>res(null)})}catch{return null}}
async function imgDel(id){try{const db=await idb();db.transaction('imgs','readwrite').objectStore('imgs').delete(id)}catch{}}
async function filePut(k,v){const db=await idb();return new Promise((res,rej)=>{const t=db.transaction('files','readwrite');t.objectStore('files').put(v,k);t.oncomplete=res;t.onerror=()=>rej(t.error)})}
async function fileGet(k){try{const db=await idb();return await new Promise(res=>{const r=db.transaction('files').objectStore('files').get(k);r.onsuccess=()=>res(r.result||null);r.onerror=()=>res(null)})}catch{return null}}
const nImg=g=>+g.nimg||0;
async function getImgs(id,g){const out=[];for(let i=0;i<nImg(g);i++){const d=await imgGet(id+'_'+i);if(d)out.push(d)}return out}
async function setImgs(id,arr,prevN){for(let i=0;i<arr.length;i++)await imgPut(id+'_'+i,arr[i]);for(let i=arr.length;i<(prevN||0);i++)imgDel(id+'_'+i)}
/* ---------- cartera y cobranza ---------- */
async function loadData(){CART=await fileGet('cartera');if(!CART){try{const r=await fetch('data/cartera.json',{cache:'no-cache'});if(r.ok)CART={...(await r.json()),origen:'incluida en la app'}}catch{}}COB=await fileGet('cob');_dm=null}
let _dm=null,_dmKey='';
function deudas(corte){corte=corte||today();if(_dm&&_dmKey===corte)return _dm;const m={};for(const d of COB?.docs||[]){const [cod,saldo,ven]=d;if(saldo<=0)continue;const x=m[cod]||(m[cod]={total:0,venc:0,docs:0,dias:0});x.total+=saldo;if(ven<corte){x.venc+=saldo;x.docs++;x.dias=Math.max(x.dias,Math.round((new Date(corte)-new Date(ven))/864e5))}}_dm=m;_dmKey=corte;return m}
const comunas=()=>[...new Set((CART?.clientes||[]).map(c=>c[4]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es'));

/* ---------- app Android (APK): el puente nativo guarda en Descargas y abre Compartir ---------- */
const NATIVO=!!(window.AndroidBridge&&window.AndroidBridge.shareFile);
const blob64=b=>new Promise((r,j)=>{const f=new FileReader();f.onload=()=>r(String(f.result).split(',')[1]||'');f.onerror=j;f.readAsDataURL(b)});
async function nativo(blob,fname,modo){const b=await blob64(blob);const mime=blob.type||(/\.xlsx$/i.test(fname)?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'application/octet-stream');
  if(modo==='guardar'){const e=window.AndroidBridge.saveFile(b,fname,mime);if(!e){toast('Guardado en Descargas/RindeMas');return true}toast('No pude guardarlo ('+e+'): usa Compartir')}
  window.AndroidBridge.shareFile(b,fname,mime);return true}
window._rmBack=()=>{const o=$('#ov');if(o&&o.classList.contains('on')){closeOv();return true}if(cur()!=='inicio'){location.hash='#inicio';return true}return false};
function dl(blob,fname){if(NATIVO){nativo(blob,fname,'guardar');return}const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=fname;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500)}
/* ---------- borrador: lo leído se guarda en el teléfono al instante, aunque salgas sin tocar Guardar ---------- */
let dT=null;
function draftSave(now){if(!draft)return;clearTimeout(dT);const w=()=>filePut('draft',{draft,editId,t:Date.now()}).catch(()=>{});if(now)w();else dT=setTimeout(w,600)}
function draftClear(){clearTimeout(dT);filePut('draft',null).catch(()=>{})}
async function draftLoad(){const d=await fileGet('draft');if(d&&d.draft&&!draft){draft=d.draft;editId=d.editId&&S.gastos[d.editId]?d.editId:null;if(!draft._imgs)draft._imgs=[]}}
const hayDraft=()=>draft&&((draft._imgs||[]).length||draft.monto||draft.comercio);
function vNueva(){
  const g=editId?S.gastos[editId]:null;draft=draft||(g?{...g,items:[...(g.items||[])]}:{fecha:today(),tipo:'Boleta',cat:'',monto:'',neto:'',iva:'',exento:'',comercio:'',rut:'',giro:'',dirE:'',folio:'',loc:'',desc:'',ant:'',items:[],texto:'',fuente:'',_imgs:[]});
  if(!draft._imgs)draft._imgs=[];
    const o=(arr,v)=>arr.map(x=>`<option ${x===v?'selected':''}>${esc(x)}</option>`).join('');
  const thumbs=draft._imgs.map((u,i)=>`<div class="th"><img src="${esc(u)}" alt="Foto ${i+1}"><button type="button" class="thx" data-rmimg="${i}" aria-label="Quitar foto">✕</button></div>`).join('');
  return `<div class="slipw"><form class="slip" id="fG"><h2>${editId?'Editar boleta':'Subir boleta'}</h2>
  <div class="dash"></div>
  <div class="stp">1 · Categoría</div>
  <div class="chips" role="radiogroup" aria-label="Categoría">${S.cfg.cats.map(c=>`<button type="button" class="chip ${draft.cat===c.n?'on':''}" data-cat="${esc(c.n)}" role="radio" aria-checked="${draft.cat===c.n}">${esc(c.n)}</button>`).join('')}</div>
  <input type="hidden" id="gK" value="${esc(draft.cat)}">
  <div class="dash"></div>
  <div class="stp">2 · Fotos de la boleta o factura</div>
  <div class="drop" id="drop">${thumbs||'<div class="ph">＋</div>'}<div><small>Toca <b>Escanear</b>: se detectan los bordes y la boleta queda recta y nítida, como un escáner. Que se vea entera, con el timbre (código de barras). Hasta 4 páginas.</small><div class="bar" style="margin-top:8px"><button type="button" class="btn" id="bCam" style="background:#0b1433;color:var(--y)">Escanear</button><button type="button" class="btn gh" id="bGal" style="color:var(--pink);border-color:#cfc9b8">Galería</button></div></div></div>
  <div class="ocr" id="ocr">${draft.fuente?esc(draft.fuente):''}</div>
  <div class="dash"></div>
  <div class="stp">3 · Datos del documento</div>
  <div class="f2"><div><label for="gT">Tipo de documento</label><select id="gT">${o(['Boleta','Factura','Factura exenta','Boleta exenta','Boleta de honorarios','Ticket / comprobante','Sin documento'],draft.tipo)}</select></div><div><label for="gF">Fecha</label><input type="date" id="gF" value="${esc(draft.fecha)}" required></div></div>
  <div class="f2"><div><label for="gC">Comercio (razón social)</label><input id="gC" value="${esc(draft.comercio)}" placeholder="Ej. Copec S.A." required></div><div><label for="gR">RUT emisor</label><input id="gR" value="${esc(draft.rut)}" placeholder="76.123.456-7"></div></div>
  <div class="f2"><div><label for="gG">Giro</label><input id="gG" value="${esc(draft.giro)}"></div><div><label for="gE">Dirección del emisor</label><input id="gE" value="${esc(draft.dirE)}"></div></div>
  <div class="f2"><div><label for="gN">Folio / N° documento</label><input id="gN" value="${esc(draft.folio)}" inputmode="numeric"></div><div><label for="gL">Localización (comuna)</label><input id="gL" value="${esc(draft.loc)}" list="dlCom" placeholder="Ej. Linares"></div></div>
  <div class="f2"><div><label for="gNe">Neto</label><input id="gNe" value="${esc(draft.neto)}" inputmode="numeric"></div><div><label for="gI">IVA</label><input id="gI" value="${esc(draft.iva)}" inputmode="numeric"></div></div>
  <div class="f2"><div><label for="gX0">Exento</label><input id="gX0" value="${esc(draft.exento)}" inputmode="numeric"></div><div><label for="gM">Monto total (CLP)</label><input id="gM" class="${draft.montoSrc&&!draft.montoOk?'chk-m':''}" value="${esc(draft.monto)}" inputmode="numeric" required></div></div>
  ${draft.montoSrc&&draft.montoSrc!=='timbre'&&!draft.montoOk?`<div class="warn" id="mWarn" style="margin:-4px 0 10px">No encontré el timbre del SII: el total salió del texto (${esc(draft.montoSrc)}). Confírmalo o toca el monto correcto:</div>`:draft.montoSrc==='timbre'?'<p class="note" style="color:#1f7a4d;margin:-4px 0 10px;font-weight:600">✓ Total exacto, leído del timbre del SII</p>':''}
  ${(draft.montos||[]).length>1&&draft.montoSrc!=='timbre'?`<div class="chips" style="margin:0 0 12px" aria-label="Montos encontrados">${draft.montos.map(m=>`<button type="button" class="chip ${+draft.monto===+m?'on':''}" data-monto="${m}">${money(m)}</button>`).join('')}</div>`:''}
  <div class="f1"><label for="gD">Motivo del gasto</label><textarea id="gD" placeholder="Ej. Visita a cliente en Linares">${esc(draft.desc)}</textarea></div>
  ${draft.items.length||draft.texto?`<details class="f1"><summary style="cursor:pointer;font-weight:600;color:#3b4fd8">Detalle leído del documento (${draft.items.length} ítems)</summary>${draft.items.length?`<table style="font-size:14px;margin-top:8px">${draft.items.map(it=>`<tr><td style="border-color:#e2dccb">${esc(it.d)}</td><td class="n" style="border-color:#e2dccb">${it.m?money(it.m):''}</td></tr>`).join('')}</table>`:''}${draft.texto?`<pre style="white-space:pre-wrap;font-size:12px;background:#fff;border:1px solid #e2dccb;border-radius:8px;padding:8px;max-height:220px;overflow:auto">${esc(draft.texto)}</pre>`:''}</details>`:''}
  <datalist id="dlCom">${comunas().map(c=>`<option value="${esc(c)}">`).join('')}</datalist>
  <div id="pol"></div>
  <div class="dash"></div>
  <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap"><div><div style="font-size:13px;color:#6b6f82">Total a rendir</div><div class="tot" id="gTot">${money(draft.monto)}</div></div><div class="bar"><button type="button" class="btn gh" id="gX" style="color:var(--pink);border-color:#cfc9b8">Descartar</button><button class="btn pri" id="gS" style="background:#0b1433;color:var(--y)">${editId?'Guardar cambios':'Guardar boleta'}</button></div></div>
  </form></div>`}
after.nueva=()=>{
  const f=$('#fG');const sync=()=>{draft.tipo=$('#gT').value;draft.fecha=$('#gF').value;draft.comercio=$('#gC').value.trim();draft.rut=$('#gR').value.trim();draft.giro=$('#gG').value.trim();draft.dirE=$('#gE').value.trim();draft.folio=$('#gN').value.trim();draft.loc=$('#gL').value.trim();
    draft.neto=num($('#gNe').value);draft.iva=num($('#gI').value);draft.exento=num($('#gX0').value);draft.monto=num($('#gM').value);draft.cat=$('#gK').value;draft.desc=$('#gD').value.trim();
    $('#gTot').textContent=money(draft.monto);draftSave();const al=alertas(editId||'_new',{...draft,nimg:draft._imgs.length});$('#pol').innerHTML=al.length&&draft.monto?`<div class="warn">${al.map(esc).join(' · ')}. Puedes guardarla igual.</div>`:''};
  f.addEventListener('input',sync);f.addEventListener('change',sync);sync();
  $('#gM').addEventListener('input',()=>{draft.montoOk=true;$('#gM').classList.remove('chk-m');const w=$('#mWarn');if(w)w.remove()});
  document.querySelectorAll('[data-monto]').forEach(b=>b.onclick=()=>{$('#gM').value=b.dataset.monto;draft.montoOk=true;sync();lastView='';render(true)});
  document.querySelectorAll('[data-cat]').forEach(b=>b.onclick=()=>{$('#gK').value=b.dataset.cat;document.querySelectorAll('[data-cat]').forEach(x=>{x.classList.toggle('on',x===b);x.setAttribute('aria-checked',x===b)});sync()});
  document.querySelectorAll('[data-rmimg]').forEach(b=>b.onclick=()=>{draft._imgs.splice(+b.dataset.rmimg,1);draftSave(true);lastView='';render(true)});
  $('#bCam').onclick=()=>$('#cam').click();$('#bGal').onclick=()=>$('#file').click();
  $('#drop').ondragover=e=>e.preventDefault();$('#drop').ondrop=e=>{e.preventDefault();const fl=e.dataTransfer.files[0];fl&&takeFile(fl)};
  $('#gX').onclick=()=>{const b=$('#gX');if(!b.dataset.c&&(draft._imgs.length||draft.monto)){b.dataset.c=1;b.textContent='¿Descartar? Toca de nuevo';return}draft=null;editId=null;draftClear();location.hash='#inicio'};
  f.onsubmit=async e=>{e.preventDefault();sync();if(!draft.cat){toast('Elige la categoría del gasto');return}if(!draft.monto||!draft.fecha||!draft.comercio){toast('Completa comercio, fecha y monto');return}
    if(draft.montoSrc&&!draft.montoOk){draft.montoOk=true;$('#gS').textContent='Confirmo '+money(draft.monto)+' · Guardar';$('#gM').focus();toast('Revisa el total: si está bien, toca de nuevo para guardar');return}
    const id=editId||uid();const prev=editId?S.gastos[editId]:null;$('#gS').disabled=true;
    try{await setImgs(id,draft._imgs,prev?nImg(prev):0)}catch{toast('No se pudo guardar la foto');$('#gS').disabled=false;return}
    const keep=['tipo','fecha','comercio','rut','giro','dirE','folio','loc','cat','desc','texto','fuente','montoSrc'];const obj={uid:'yo'};keep.forEach(k=>obj[k]=draft[k]||'');
    Object.assign(obj,{ghPath:prev?.ghPath||'',ghN:prev?.ghN||0,monto:+draft.monto,neto:+draft.neto||0,iva:+draft.iva||0,exento:+draft.exento||0,items:draft.items||[],nimg:draft._imgs.length,creado:prev?.creado||new Date().toISOString(),editado:prev?new Date().toISOString():'',gh:ghOn()?'pend':''});
    S.gastos[id]=obj;save();draft=null;editId=null;draftClear();toast(ghOn()?'Boleta guardada · subiendo a GitHub y al Excel del mes':'Boleta guardada en el teléfono');ghSync(id);location.hash='#inicio'}};

/* ---------- foto + lectura del documento: timbre PDF417 del SII + OCR (Tesseract) ---------- */
async function shrink(file,max,q){const bmp=await createImageBitmap(file);const k=Math.min(1,max/Math.max(bmp.width,bmp.height));const c=document.createElement('canvas');c.width=Math.round(bmp.width*k);c.height=Math.round(bmp.height*k);c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);
  return {url:c.toDataURL('image/jpeg',q),canvas:c}}
const TD={'33':'Factura','34':'Factura exenta','39':'Boleta','41':'Boleta exenta','46':'Factura','56':'Ticket / comprobante','61':'Ticket / comprobante'};
const fmtRut=r=>{const m=/^(\d+)-?([\dkK])$/.exec(String(r).replace(/[.\s]/g,''));if(!m)return String(r);return m[1].replace(/\B(?=(\d{3})+(?!\d))/g,'.')+'-'+m[2].toUpperCase()};
function readTimbre(canvas){/* Timbre electrónico SII (PDF417): <RE> RUT emisor, <TD> tipo, <F> folio, <FE> fecha, <MNT> total, <IT1> primer ítem */
  if(!window.ZXing)return null;
  try{const hints=new Map();hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS,[ZXing.BarcodeFormat.PDF_417]);hints.set(ZXing.DecodeHintType.TRY_HARDER,true);
    const rd=new ZXing.MultiFormatReader();rd.setHints(hints);
    const tryC=c=>{try{return rd.decode(new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(new ZXing.HTMLCanvasElementLuminanceSource(c)))).getText()}catch{return null}};
    const rot=(c,a)=>{const r=document.createElement('canvas');const q=a%180!==0;r.width=q?c.height:c.width;r.height=q?c.width:c.height;const x=r.getContext('2d');x.translate(r.width/2,r.height/2);x.rotate(a*Math.PI/180);x.drawImage(c,-c.width/2,-c.height/2);return r};
    const crop=(c,y0,y1,k)=>{const r=document.createElement('canvas');const h=Math.round(c.height*(y1-y0));r.width=Math.round(c.width*k);r.height=Math.round(h*k);const x=r.getContext('2d');x.imageSmoothingEnabled=true;x.drawImage(c,0,Math.round(c.height*y0),c.width,h,0,0,r.width,r.height);return r};
    /* el timbre suele estar en la parte inferior: se prueba entera, el recorte inferior ampliado y giros */
    let t=null;for(const f of [()=>canvas,()=>crop(canvas,.5,1,1.6),()=>crop(canvas,.3,.8,1.6),()=>rot(canvas,90),()=>rot(canvas,270),()=>rot(canvas,180)]){t=tryC(f());if(t)break}
    if(!t||!/<TD>|<RE>/.test(t))return null;
    const tag=n=>(new RegExp(`<${n}>([\\s\\S]*?)</${n}>`).exec(t)||[])[1]?.trim()||'';
    return {rut:tag('RE')?fmtRut(tag('RE')):'',tipo:TD[tag('TD')]||'',folio:tag('F'),fecha:/^\d{4}-\d\d-\d\d$/.test(tag('FE'))?tag('FE'):'',monto:num(tag('MNT')),item1:tag('IT1'),receptor:tag('RSR')}}catch{return null}}
let ocrW=null,ocrLog=()=>{};
async function ocrWorker(){if(ocrW)return ocrW;ocrW=(async()=>{const w=await Tesseract.createWorker('spa',1,{logger:m=>ocrLog(m)});
  /* modo 4: una columna de texto de tamaños variables, como una boleta */
  await w.setParameters({tessedit_pageseg_mode:'4',preserve_interword_spaces:'1',user_defined_dpi:'300'});return w})();try{return await ocrW}catch(e){ocrW=null;throw e}}
function prepOCR(c){/* gris + estiramiento de contraste: mejora la lectura en papel térmico desteñido */
  const k=c.width<1400?1400/c.width:1;const o=document.createElement('canvas');o.width=Math.round(c.width*k);o.height=Math.round(c.height*k);const x=o.getContext('2d');x.drawImage(c,0,0,o.width,o.height);
  try{const im=x.getImageData(0,0,o.width,o.height),d=im.data,h=new Array(256).fill(0);for(let i=0;i<d.length;i+=4){const g=(d[i]*.299+d[i+1]*.587+d[i+2]*.114)|0;d[i]=g;h[g]++}
    const n=d.length/4;let lo=0,hi=255,a=0;while(lo<255&&(a+=h[lo])<n*.02)lo++;a=0;while(hi>0&&(a+=h[hi])<n*.02)hi--;const sp=Math.max(1,hi-lo);
    const H=new Array(256).fill(0);for(let i=0;i<d.length;i+=4){let g=(d[i]-lo)*255/sp;g=g<0?0:g>255?255:g|0;d[i]=g;H[g]++}
    /* umbral de Otsu: texto negro sobre fondo blanco */
    let sum=0;for(let t=0;t<256;t++)sum+=t*H[t];let sB=0,wB=0,best=0,th=128;for(let t=0;t<256;t++){wB+=H[t];if(!wB)continue;const wF=n-wB;if(!wF)break;sB+=t*H[t];const mB=sB/wB,mF=(sum-sB)/wF,b=wB*wF*(mB-mF)**2;if(b>best){best=b;th=t}}
    for(let i=0;i<d.length;i+=4){const v=d[i]>th?255:0;d[i]=d[i+1]=d[i+2]=v}x.putImageData(im,0,0)}catch{}return o}
async function takeFile(fl){if(!fl.type.startsWith('image/')){toast('Sube una imagen (JPG o PNG)');return}
  if(draft._imgs.length>=4){toast('Máximo 4 fotos por gasto');return}
  /* escaneo: en la app Android llega ya recortado por el escáner de Google (rmscan_*); si no, se abre el editor propio */
  let big;try{let sc=null;
    if(window.SCAN&&!/^rmscan_/i.test(fl.name||'')){sc=await SCAN.editor(fl);if(!sc)return}
    if(!sc)sc=(await shrink(fl,2200,.92)).canvas;
    const k=Math.min(1,1100/Math.max(sc.width,sc.height)),sm=document.createElement('canvas');sm.width=Math.round(sc.width*k);sm.height=Math.round(sc.height*k);sm.getContext('2d').drawImage(sc,0,0,sm.width,sm.height);
    draft._imgs.push(sm.toDataURL('image/jpeg',.72));draftSave(true);big={canvas:sc};lastView='';render(true)}catch{toast('No se pudo leer la imagen');return}
  const o=()=>$('#ocr');const set=m=>{const el=o();if(el)el.textContent=m};
  const first=draft._imgs.length===1||!draft.monto;let n=0;const fuentes=[];
  set('Buscando el timbre electrónico…');await new Promise(r=>setTimeout(r,30));
  const tb=readTimbre(big.canvas);
  if(tb){for(const k of ['rut','tipo','folio','fecha','monto'])if(tb[k]){draft[k]=tb[k];n++}if(tb.monto){draft.montoSrc='timbre';draft.montoOk=true}if(tb.item1&&!draft.items.length)draft.items=[{d:tb.item1,m:0}];fuentes.push('timbre SII')}
  if(window.Tesseract){set('Leyendo el texto del documento… 0%');
    try{ocrLog=m=>{if(m.status==='recognizing text')set('Leyendo el texto del documento… '+Math.round(m.progress*100)+'%');else if(/loading|initializ/.test(m.status))set('Preparando el lector (la primera vez tarda un poco)…')};const w=await ocrWorker();const r=await w.recognize(prepOCR(big.canvas));
      if(!draft)return;const txt=r.data.text||'';draft.texto=(draft.texto?draft.texto+'\n\n— foto '+draft._imgs.length+' —\n':'')+txt.trim();
      const v=parseDoc(txt);fuentes.push('texto');draft.montos=[...new Set([...(tb?.monto?[+tb.monto]:[]),...(v.montos||[]),...(draft.montos||[])])].slice(0,8);if(!tb?.monto&&v.monto&&(first||!draft.monto)){draft.montoSrc=v.montoSrc;draft.montoOk=false}
      for(const k of ['tipo','fecha','monto','comercio','rut','folio','giro','dirE','neto','iva','exento','loc'])if(v[k]&&(!draft[k]||(first&&!tb?.[k]))){if(tb?.[k]&&k!=='comercio')continue;draft[k]=v[k];n++}
      if(v.items.length&&(draft.items.length<=1))draft.items=v.items;
      if(v.cat&&!draft.cat){draft.cat=v.cat;n++}
      if(!draft.desc&&draft.items[0])draft.desc=draft.items.slice(0,3).map(i=>i.d).join(', ').slice(0,120)}
    catch{fuentes.push('texto no disponible')}}
  else if(!tb){set('Sin conexión: no se pudo cargar el lector de texto. Completa a mano.');return}
  draft.fuente=n?`Leí ${n} datos (${fuentes.join(' + ')}). Revísalos antes de guardar.`:'No pude leer datos claros. Completa a mano.';
  draftSave(true);lastView='';render(true)}
function parseDoc(t){const T=t.replace(/[|]/g,' ').replace(/[“”]/g,'"');const U=T.toUpperCase();const lines=T.split('\n').map(s=>s.replace(/\s+/g,' ').trim()).filter(Boolean);const v={items:[]};
  if(/FACTURA\s+(NO\s+AFECTA|EXENTA)/.test(U))v.tipo='Factura exenta';else if(/FACTURA/.test(U))v.tipo='Factura';else if(/HONORARIO/.test(U))v.tipo='Boleta de honorarios';else if(/BOLETA\s+(NO\s+AFECTA|EXENTA)/.test(U))v.tipo='Boleta exenta';else if(/BOLETA/.test(U))v.tipo='Boleta';else if(/VOUCHER|COMPROBANTE|TICKET/.test(U))v.tipo='Ticket / comprobante';
  const ruts=[...T.matchAll(/(\d{1,2}[.,]?\d{3}[.,]?\d{3}\s?-\s?[\dkK])\b/g)].map(m=>fmtRut(m[1].replace(/[,\s]/g,'')));if(ruts.length)v.rut=ruts[0];
  const fo=U.match(/(?:FOLIO|N[°ºO*]\.?|NRO\.?|NUMERO|NÚMERO)\s*:?\s*(\d{2,10})/);if(fo)v.folio=fo[1];
  const fes=[...T.matchAll(/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})\b/g),...T.matchAll(/\b(\d{1,2})\s+de\s+([a-záéíóú]+)\s+(?:de|del)\s+(\d{4})/gi)];const fe=fes[0];
  if(fe){let [_,d,m,y]=fe;const MES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];if(isNaN(+m))m=String(MES.indexOf(m.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''))+1);if(y.length===2)y='20'+y;
    /* el lector a veces confunde dígitos del año (2076, 9076): si el año no es razonable se usa el actual */
    const hoy=today(),cy=+hoy.slice(0,4);if(+y<cy-1||+y>cy)y=String(cy);
    if(+m>=1&&+m<=12&&+d>=1&&+d<=31){let f=y+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0');if(f>hoy)f=(cy-1)+f.slice(4);if(f>=(cy-1)+'-01-01')v.fecha=f}}
  /* montos: se ignoran RUT, folio, fechas, horas, %, cantidades con decimales y líneas de pago (efectivo, vuelto) */
  const fixD=l=>l.replace(/(\d)[Oo](?=[\d.,]|$)/g,'$10').replace(/[Oo](?=\d)/g,'0').replace(/(\d)[Ss](?=\d)/g,'$15').replace(/(\d)[lI|](?=\d)/g,'$11').replace(/(\d)B(?=\d)/g,'$18');
  const clean=l=>fixD(l).replace(/\d{1,2}[.,]?\d{3}[.,]?\d{3}\s?-\s?[\dkK]/g,' ').replace(/\b\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}\b/g,' ').replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g,' ').replace(/\d+[.,]?\d*\s*%/g,' ').replace(/\b\d+,\d{1,3}\s*(LT|LTS|L|KG|UN|X)\b/gi,' ');
  const amt=s=>{const m=clean(s).match(/\$?\s*-?(\d{1,3}(?:\.\d{3})+|\d{1,3}(?:,\d{3})+(?!,\d)|\d{3,8})(?![\d.,]*%)/g);return m?m.map(x=>+x.replace(/[^\d]/g,'')).filter(n=>n>=50&&n<20000000):[]};
  const PAGO=/EFECTIVO|VUELTO|RECIBIDO|CAMBIO|PAGO CON|PAGADO|TARJETA|REDCOMPRA|D[EÉ]BITO|CR[EÉ]DITO|AHORRO|DONACI|REDONDEO|PUNTOS|FOLIO|N[°º]|NRO|TELEF|FONO|CAJA|BOLETA N|AUTORIZ|C[OÓ]D/i;
  const labeled=(re,excl)=>{for(let i=0;i<lines.length;i++){const u=lines[i].toUpperCase();if(re.test(u)&&!(excl&&excl.test(u))){let ns=amt(lines[i].replace(re,' '));if(!ns.length&&lines[i+1])ns=amt(lines[i+1]);if(ns.length)return ns[ns.length-1]}}return 0};
  const totEx=/SUB\s*-?\s*TOTAL|NETO|I\.?V\.?A|EXENTO|DESCUENTO|ITEMS?|ART[IÍ]CULOS|PRODUCTOS|CANTIDAD|AHORRO|PROPINA|VUELTO|EFECTIVO|PUNTOS/;
  let tot=labeled(/TOTAL\s*A\s*PAGAR|MONTO\s*TOTAL|TOTAL\s*(CLP|\$)|TOTAL\s*:/,totEx)||labeled(/\bTOTAL\b/,totEx);
  const ne=labeled(/MONTO\s*NETO|\bNETO\b|\bAFECTO\b/);if(ne)v.neto=String(ne);
  const iv=labeled(/\bI\.?\s?V\.?\s?A\b/,/INCLUIDO|EXENTO/);if(iv)v.iva=String(iv);
  const ex=labeled(/EXENTO/);if(ex)v.exento=String(ex);
  const all=[];lines.forEach(l=>{if(!PAGO.test(l))all.push(...amt(l))});
  const freq={};all.forEach(n=>freq[n]=(freq[n]||0)+1);
  v.montos=[...new Set(all)].sort((a,b)=>(freq[b]-freq[a])||(b-a)).slice(0,8);
  const suma=(+v.neto||0)+(+v.iva||0)+(+v.exento||0);
  if(suma&&(!tot||Math.abs(tot-suma)>2)&&all.some(n=>Math.abs(n-suma)<=2)){tot=suma;v.montoSrc='neto + IVA'}
  else if(tot)v.montoSrc='línea TOTAL';
  if(!tot&&all.length){tot=Math.max(...all);v.montoSrc='monto mayor'}
  if(tot){v.monto=String(tot);if(!v.montos.includes(tot))v.montos.unshift(tot)}
  if(!v.iva&&v.neto&&v.monto&&Math.abs(+v.monto-Math.round(+v.neto*1.19))<=2)v.iva=String(+v.monto-+v.neto);
  if(!v.neto&&v.tipo==='Factura'&&v.monto){v.neto=String(Math.round(+v.monto/1.19));v.iva=String(+v.monto-+v.neto)}
  const bad=/BOLETA|FACTURA|R\.?U\.?T|S\.?I\.?I|ELECTR|GIRO|FECHA|DIREC|TELEF|FONO|EMAIL|WWW|HTTP|TIMBRE|VERIFIQUE|RES\.|RESOLUCION|SEÑOR|CLIENTE/i;
  const ri=lines.findIndex(l=>/R\.?\s?U\.?\s?T/i.test(l));
  const cand=lines.slice(0,ri>0?ri+2:8).filter(l=>/[A-Za-zÁÉÍÓÚÑ]{3,}/.test(l)&&!bad.test(l)&&l.length<60&&!/^\$?\s*[\d.,]+$/.test(l));
  /* calidad: proporción de palabras legibles (con vocales, sin mezcla rara de letras); se descarta el texto basura */
  const legible=l=>{const ws=l.split(/\s+/).filter(w=>w.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ]/g,'').length>=3||/\d/.test(w)&&w.length>2);if(!ws.length)return 0;const ok=ws.filter(w=>{const a=w.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ]/g,'');return a.length>=3&&/[AEIOUÁÉÍÓÚaeiouáéíóú]/.test(a)&&!/[bcdfghjklmnñpqrstvwxyz]{4,}/i.test(a)&&!/^[A-Z][a-z][A-Z]/.test(a)}).length;return ok/ws.length};
  const MARCAS=/COPEC|SHELL|ARAMCO|ENEX|PETROBRAS|TERPEL|AUTOPISTA|RUTA DEL|CONCESIONARIA|SODIMAC|CONSTRUMART|EASY|JUMBO|LIDER|UNIMARC|SANTA ISABEL|TOTTUS|TURBUS|TUR BUS|PULLMAN|LATAM|JETSMART|SKY|HOTEL|RESTAUR|FARMACIA|CRUZ VERDE|SALCOBRAND|AHUMADA|PRONTO|UPA|OK MARKET|MCDONALD|DOMINO|DOGGIS|JUAN MAESTRO/i;
  const sc=l=>legible(l)*3+(/\b(S\.?\s?A\.?|SPA|LTDA|LIMITADA|E\.?I\.?R\.?L|EIRL|CIA)\b/i.test(l)?3:0)+(MARCAS.test(l)?4:0);
  const best=cand.filter(l=>legible(l)>=.6&&/[A-Za-zÁÉÍÓÚÑ]{4,}/.test(l)).sort((a,b)=>sc(b)-sc(a))[0];
  if(best)v.comercio=best.replace(/[^\wÁÉÍÓÚÑáéíóúñ.,&\-' ]/g,'').replace(/\s+/g,' ').trim();
  else{const mk=U.match(MARCAS);if(mk)v.comercio=mk[0]}
  const gi=lines.find(l=>/^GIRO/i.test(l));if(gi)v.giro=gi.replace(/^GIRO\s*:?\s*/i,'').slice(0,80);
  const di=lines.find(l=>/^(DIRECCI[OÓ]N|DIR\.|CASA MATRIZ|SUCURSAL)/i.test(l))||lines.find(l=>/\b(AV\.?|AVENIDA|CALLE|PASAJE|RUTA|KM)\b.*\d/i.test(l)&&!bad.test(l));if(di)v.dirE=di.replace(/^(DIRECCI[OÓ]N|DIR\.|CASA MATRIZ|SUCURSAL)\s*:?\s*/i,'').slice(0,90);
  const cm=comunas();if(cm.length){const UU=U.normalize('NFD').replace(/[\u0300-\u036f]/g,'');let best='';for(const c of cm){const cc=c.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');if(cc.length>=4&&new RegExp('\\b'+cc.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b').test(UU)&&cc.length>best.length)best=c}if(best)v.loc=best}
  /* ítems: líneas con texto y un monto al final, antes del total */
  const ti=lines.findIndex(l=>/\b(SUB\s*TOTAL|NETO|TOTAL)\b/i.test(l));
  for(const l of lines.slice(0,ti>0?ti:lines.length)){if(bad.test(l)||/\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}/.test(l)||/FOLIO|^N[°ºO]|NRO|ENERO|FEBRERO|MARZO|ABRIL|MAYO|JUNIO|JULIO|AGOSTO|SEPTIEMBRE|OCTUBRE|NOVIEMBRE|DICIEMBRE|CAJA|CAJERO|VUELTO|EFECTIVO|TARJETA|D[EÉ]BITO|CR[EÉ]DITO/i.test(l))continue;const m=/^(.*?[A-Za-zÁÉÍÓÚÑ]{3,}.*?)\s+\$?\s*(\d{1,3}(?:[.,]\d{3})+|\d{3,7})\s*$/.exec(l);if(m&&m[1].length<70)v.items.push({d:m[1].replace(/^\d+\s*[xX]?\s*/,'').trim(),m:+m[2].replace(/[^\d]/g,'')})}
  v.items=v.items.slice(0,30);
  const K=[['Combustible',/COPEC|SHELL|PETROBRAS|ARAMCO|ENEX|COMBUSTIBLE|BENCINA|DIESEL|PETROLEO|GASOLINA|\bLTS?\b|LITROS/],['Peaje',/PEAJE|AUTOPISTA|RUTA DEL|RUTA 5|\bTAG\b|COSTANERA|VESPUCIO|CONCESION|PLAZA DE PEAJE|TELEPEAJE/],['Pasaje',/TURBUS|TUR BUS|PULLMAN|LATAM|JETSMART|SKY AIRLINE|PASAJE|BUSES|TERMINAL|UBER|CABIFY|DIDI|TAXI|EFE\b|TREN/],['Estacionamiento',/ESTACIONAMIENTO|PARKING|PARQUIMETRO|SABA/],['Alojamiento',/HOTEL|HOSTAL|HOSPEDAJE|CABA[ÑN]A|APART|MOTEL/],['Librería',/LIBRER|PAPELER|FOTOCOPIA|IMPRESI|TONER|CUADERNO/],['Alimentación',/RESTAUR|CAFE|CAFÉ|FOOD|SUSHI|PIZZA|ALMUERZO|COMIDA|PANADER|FUENTE DE SODA|COLACI|MENU|MENÚ|BEBIDA|EMPANADA|SANDWICH/]];
  for(const [c,re] of K)if(re.test(U)&&S.cfg.cats.some(x=>x.n===c)){v.cat=c;break}
  return v}
$('#file').onchange=$('#cam').onchange=async e=>{const fs=[...e.target.files];e.target.value='';for(const fl of fs){if(!draft)break;await takeFile(fl)}};

/* ---------- carga de cartera y cobranza ---------- */
async function upFile(kind,fl){if(!fl)return;toast('Leyendo '+fl.name+'…');
  try{const buf=await fl.arrayBuffer();
    if(kind==='cart'){const r=await XL.parseCartera(buf);await filePut('cartera',{fecha:today(),origen:fl.name,clientes:r.clientes});await filePut('cartera_full',{header:r.header,rows:r.rows});toast('Cartera actualizada: '+r.clientes.length+' clientes')}
    else{const r=await XL.parseCobranza(buf);await filePut('cob',{fecha:today(),origen:fl.name,docs:r.docs});toast('Cobranza actualizada: '+r.docs.length+' documentos')}
    await loadData();lastView='';render(true)}catch(e){toast(e.message||'No se pudo leer el archivo')}}
$('#upCart').onchange=e=>{const f=e.target.files[0];e.target.value='';upFile('cart',f)};
$('#upCob').onchange=e=>{const f=e.target.files[0];e.target.value='';upFile('cob',f)};
function fuentesHtml(){const c=CART?`<b>${(CART.clientes||[]).length}</b> clientes · ${esc(CART.origen||'')}${CART.fecha?' · '+esc(fdate(CART.fecha)):''}`:'sin cartera';
  const b=COB?`<b>${COB.docs.length}</b> documentos · ${esc(COB.origen||'')} · cargada ${esc(fdate(COB.fecha))}`:'sin cobranza cargada';
  return `<div class="panel" style="margin-bottom:16px"><div class="fuentes"><div><div class="note">Cartera</div><div>${c}</div></div><div><div class="note">Cobranza (deuda vencida)</div><div>${b}</div></div><div class="bar"><button class="btn gh" id="bUpCart">Actualizar cartera</button><button class="btn pri" id="bUpCob">Cargar cobranza</button></div></div></div>`}
function bindFuentes(){$('#bUpCart')&&($('#bUpCart').onclick=()=>$('#upCart').click());$('#bUpCob')&&($('#bUpCob').onclick=()=>$('#upCob').click())}

/* ---------- plan de visitas (hoja Detalle) ---------- */
const OBJ=['Cobranza','Venta','Prospección','Administración comercial','Servicio post venta'];
let vst={com:'',fecha:'',deuda:true,q:''};
function vVisitas(){if(!vst.fecha)vst.fecha=today();const dm=deudas(vst.fecha);
  let cl=(CART?.clientes||[]).filter(c=>vst.com&&c[4].toLowerCase()===vst.com.toLowerCase());
  const q=vst.q.toLowerCase();if(q)cl=cl.filter(c=>(c[1]+' '+c[2]+' '+c[3]).toLowerCase().includes(q));
  if(vst.deuda)cl=cl.filter(c=>dm[c[0]]?.venc>0);
  cl.sort((a,b)=>(dm[b[0]]?.venc||0)-(dm[a[0]]?.venc||0)||a[1].localeCompare(b[1]));
  const plan=Object.entries(S.visitas).sort((a,b)=>(a[1].fecha+a[1].razon).localeCompare(b[1].fecha+b[1].razon));
  const enPlan=new Set(plan.filter(([,v])=>v.fecha===vst.fecha).map(([,v])=>v.cod||v.rut));
  const totCom=cl.reduce((s,c)=>s+(dm[c[0]]?.venc||0),0);
  return `<h2 style="margin-bottom:6px">Plan de visitas</h2><p class="note" style="margin:0 0 14px">Elige la comuna que visitas y agrega a los clientes con deuda vencida. Se completa la hoja <b>Detalle</b> de la planilla.</p>
  ${fuentesHtml()}
  <div class="panel" style="margin-bottom:16px"><h3>Desde mis boletas</h3><p class="note" style="margin:4px 0 10px">Busca las comunas que aparecen en tus boletas del período de la planilla (${esc(fdate(periodo().desde))} al ${esc(fdate(periodo().hasta))}) y agrega a sus clientes con deuda vencida, con la fecha de la primera boleta en esa comuna.</p><button class="btn pri" id="vAuto" ${COB?'':'disabled'}>Agregar clientes con deuda vencida de mis comunas</button>${COB?'':'<span class="note" style="margin-left:8px">Primero carga la cobranza.</span>'}</div>
  <div class="grid2"><div class="panel"><h3>Clientes de la comuna</h3>
  <div class="fil" style="margin-top:10px"><input id="vCom" list="dlCom2" placeholder="Comuna" value="${esc(vst.com)}" aria-label="Comuna" style="flex:1 1 160px"><input type="date" id="vF" value="${esc(vst.fecha)}" aria-label="Fecha de visita"><input id="vQ" placeholder="Buscar cliente" value="${esc(vst.q)}" aria-label="Buscar" style="flex:1 1 140px"><label class="chk"><input type="checkbox" id="vD" ${vst.deuda?'checked':''}>Solo deuda vencida</label></div>
  <datalist id="dlCom2">${comunas().map(c=>`<option value="${esc(c)}">`).join('')}</datalist>
  ${!vst.com?'<div class="empty">Escribe o elige una comuna.</div>':!COB&&vst.deuda?'<div class="empty">Carga la cobranza para ver la deuda vencida, o desmarca "Solo deuda vencida".</div>':cl.length?`<p class="note" style="margin:0 0 8px">${cl.length} clientes · deuda vencida ${money(totCom)}</p>`+cl.slice(0,150).map(c=>{const d=dm[c[0]];const inP=enPlan.has(c[0]||c[3]);return `<div class="row" style="cursor:default"><div class="tx"><b>${esc(c[2]&&c[2]!==c[1]?c[2]:c[1])}</b><small>${esc(c[3])} · ${esc(c[6]||c[5]||'')}${c[7]?' · '+esc(c[7]):''}</small>${d?`<div><span class="al" style="color:${d.venc?'#ffb4a6':'var(--mut)'}">Vencido ${money(d.venc)}${d.docs?' · '+d.docs+' doc · '+d.dias+' días':''}</span> <span class="note">Saldo total ${money(d.total)}</span></div>`:''}</div><button class="btn ${inP?'gh':'pri'}" data-addv="${esc(c[0]||c[3])}" ${inP?'disabled':''} style="min-height:40px">${inP?'En plan':'Agregar'}</button></div>`}).join(''):'<div class="empty">Sin clientes que coincidan en esta comuna.</div>'}
  <details style="margin-top:12px"><summary style="cursor:pointer;font-weight:600">Agregar cliente a mano</summary><form id="fVM" class="fil" style="margin-top:10px"><input id="mR" placeholder="Razón social" required style="flex:1 1 180px"><input id="mRut" placeholder="RUT" style="flex:0 1 130px"><input id="mD" placeholder="Deuda vencida $" inputmode="numeric" style="flex:0 1 140px"><button class="btn pri">Agregar</button></form></details></div>
  <div class="panel"><h3>Visitas planificadas (${plan.length})</h3>${plan.map(([id,v])=>`<div class="vis"><div style="display:flex;justify-content:space-between;gap:8px"><div><b>${esc(v.razon)}</b><br><small class="note">${esc(fdate(v.fecha))} · ${esc(v.comuna)} · ${esc(v.rut)}${v.vend?' · '+esc(v.vend):''}</small></div><button class="btn gh" data-delv="${esc(id)}" aria-label="Quitar visita" style="min-height:38px">✕</button></div>
    <div class="f2 vf"><label>Objetivo<select data-v="${esc(id)}" data-k="obj">${OBJ.map(x=>`<option ${x===v.obj?'selected':''}>${esc(x)}</option>`).join('')}</select></label><label>Deuda vencida ($)<input data-v="${esc(id)}" data-k="deuda" value="${esc(v.deuda||0)}" inputmode="numeric"></label></div>
    <div class="f2 vf"><label>Acciones / observaciones<input data-v="${esc(id)}" data-k="acc" value="${esc(v.acc||'')}"></label><label>Resultado / seguimiento<input data-v="${esc(id)}" data-k="res" value="${esc(v.res||'')}"></label></div></div>`).join('')||'<div class="empty">Aún no agregas visitas.</div>'}</div></div>`}
after.visitas=()=>{bindFuentes();
  $('#vAuto').onclick=()=>{const x=periodo();const N=s=>String(s||'').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
    const coms=[...new Set((CART?.clientes||[]).map(c=>N(c[4])).filter(k=>k.length>=4))];const vis={};
    for(const g of Object.values(S.gastos)){if(g.fecha<x.desde||g.fecha>x.hasta)continue;const t=N(g.comercio+' '+(g.loc||''));
      for(const k of coms)if(new RegExp('\\b'+k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b').test(t)){if(!vis[k]||g.fecha<vis[k])vis[k]=g.fecha}}
    const dm=deudas();const ya=new Set(Object.values(S.visitas).map(v=>v.cod||v.rut));let n=0,tot=0;
    for(const [k,fecha] of Object.entries(vis))for(const c of (CART?.clientes||[]).filter(c=>N(c[4])===k&&dm[c[0]]?.venc>0)){if(ya.has(c[0]))continue;ya.add(c[0]);const d=dm[c[0]];
      S.visitas[uid()]={fecha,cod:c[0],razon:c[1],rut:c[3],comuna:c[4],vend:c[7],deuda:Math.round(d.venc),obj:'Cobranza',acc:`Deuda vencida ${d.docs} doc. · máx. ${d.dias} días · saldo total ${money(d.total)}`,res:''};n++;tot+=d.venc}
    save();toast(n?`Agregados ${n} clientes · deuda vencida ${money(tot)} (${Object.keys(vis).length} comunas)`:Object.keys(vis).length?'Sin clientes con deuda vencida en esas comunas':'No encontré comunas en tus boletas: escribe la comuna en "Localización"');lastView='';render(true)};
  const re=()=>{lastView='';render(true)};
  $('#vCom').onchange=e=>{vst.com=e.target.value.trim();re()};$('#vF').onchange=e=>{vst.fecha=e.target.value||today();re()};$('#vD').onchange=e=>{vst.deuda=e.target.checked;re()};
  let qt;$('#vQ').oninput=e=>{clearTimeout(qt);qt=setTimeout(()=>{vst.q=e.target.value;re();const el=$('#vQ');if(el){el.focus();el.setSelectionRange(el.value.length,el.value.length)}},350)};
  document.querySelectorAll('[data-addv]').forEach(b=>b.onclick=()=>{const k=b.dataset.addv;const c=(CART?.clientes||[]).find(x=>(x[0]||x[3])===k);if(!c)return;const d=deudas(vst.fecha)[c[0]];
    S.visitas[uid()]={fecha:vst.fecha,cod:c[0],razon:c[1],rut:c[3],comuna:c[4],vend:c[7],deuda:Math.round(d?.venc||0),obj:d?.venc>0?'Cobranza':'Venta',acc:'',res:''};save();re()});
  $('#fVM').onsubmit=e=>{e.preventDefault();const r=$('#mR').value.trim();if(!r)return;S.visitas[uid()]={fecha:vst.fecha,cod:'',razon:r,rut:$('#mRut').value.trim(),comuna:vst.com,vend:'',deuda:+num($('#mD').value)||0,obj:+num($('#mD').value)>0?'Cobranza':'Venta',acc:'',res:''};save();re()};
  document.querySelectorAll('[data-delv]').forEach(b=>b.onclick=()=>{delete S.visitas[b.dataset.delv];save();re()});
  document.querySelectorAll('[data-v]').forEach(el=>el.onchange=()=>{const v=S.visitas[el.dataset.v];if(!v)return;v[el.dataset.k]=el.dataset.k==='deuda'?(+num(el.value)||0):el.value.trim();save()})};

/* ---------- planilla Excel ---------- */
let lastXlsx=null;
function periodo(){const x=S.xcfg;if(!x.desde){const d=today();x.desde=d.slice(0,8)+'01';x.hasta=d}return x}
function gastosPeriodo(){const x=periodo();const ord=Object.fromEntries(S.cfg.cats.map((c,i)=>[c.n,i]));
  return mine().filter(([,g])=>g.fecha>=x.desde&&g.fecha<=x.hasta).map(([,g])=>g).sort((a,b)=>(ord[a.cat]??9)-(ord[b.cat]??9)||a.fecha.localeCompare(b.fecha))}
function vPlanilla(){const x=periodo();const gs=gastosPeriodo();const vs=Object.values(S.visitas).filter(v=>v.fecha>=x.desde&&v.fecha<=x.hasta);
  const by=S.cfg.cats.map(c=>[c.n,gs.filter(g=>g.cat===c.n).reduce((s,g)=>s+ +g.monto,0)]);const tot=gs.reduce((s,g)=>s+ +g.monto,0);const mx=Math.max(1,...by.map(b=>b[1]));
  const falta=['nombre','cuenta','banco'].filter(k=>!S.perfil[k]);const excelGh=ghOn()?`<p class="note" style="margin:0 0 14px">El Excel de cada mes se actualiza solo en GitHub (<b>planillas/</b>) cada vez que subes una boleta.</p>`:'';
  return `<h2 style="margin-bottom:6px">Planilla Excel de rendición</h2><p class="note" style="margin:0 0 14px">Genera el Excel completo: <b>Matriz Detalle</b> (tus gastos por categoría), <b>Detalle</b> (plan de visitas), <b>Matriz</b> (resumen) más las hojas CARTERA y COBRANZA.</p>${excelGh}
  ${fuentesHtml()}
  <div class="grid2"><form class="panel" id="fX"><h3>Período y vehículo</h3>
  <div class="f2 vf" style="margin-top:10px"><label>Desde<input type="date" id="xD" value="${esc(x.desde)}"></label><label>Hasta<input type="date" id="xH" value="${esc(x.hasta)}"></label></div>
  <div class="f2 vf"><label>Patente<input id="xP" value="${esc(x.patente||'')}" autocapitalize="characters"></label><label>N° orden<input id="xO" value="${esc(x.orden||'')}"></label></div>
  <div class="f2 vf"><label>Km inicial<input id="xKi" value="${esc(x.kmi||'')}" inputmode="numeric"></label><label>Km final<input id="xKf" value="${esc(x.kmf||'')}" inputmode="numeric"></label></div>
  <div class="f1 vf"><label>Monto depositado por Vector (anticipo)<input id="xDep" value="${esc(x.deposito||'')}" inputmode="numeric"></label></div>
  ${falta.length?`<div class="warn" style="margin-top:6px">Completa en <a href="#perfil">Configuración</a>: ${falta.map(k=>({nombre:'nombre',cuenta:'cuenta corriente',banco:'banco'}[k])).join(', ')}.</div>`:''}
  <div class="bar" style="margin-top:14px"><button class="btn pri" id="xGen">Generar Excel</button>${ghOn()?`<label class="chk"><input type="checkbox" id="xGh" checked>Guardar copia en GitHub</label>`:''}</div>
  <div id="xOut" class="bar" style="margin-top:10px"></div></form>
  <div class="panel"><h3>${gs.length} gastos · ${money(tot)}</h3><div style="margin-top:10px">${by.map(([n,v])=>`<div class="hb"><div class="t"><span>${esc(n)}</span><span>${money(v)}</span></div><div class="tr"><i style="width:${v/mx*100}%"></i></div></div>`).join('')}</div>
  <p class="note" style="margin-top:10px">Saldo a reembolsar: <b>${money(tot-(+x.deposito||0))}</b> · ${vs.length} visitas en el período.</p></div></div>`}
async function buildExcel(desde,hasta){if(!window.XL||!window.JSZip)throw new Error('Necesitas conexión la primera vez para cargar el generador de Excel');
  const x=S.xcfg;const tpl=await (await fetch('plantilla.xlsx')).arrayBuffer();const corte=today();const ord=Object.fromEntries(S.cfg.cats.map((c,i)=>[c.n,i]));
  const gs=Object.values(S.gastos).filter(g=>g.fecha>=desde&&g.fecha<=hasta).sort((a,b)=>(ord[a.cat]??9)-(ord[b.cat]??9)||a.fecha.localeCompare(b.fecha)).map(g=>({fecha:g.fecha,loc:[g.cat,g.comercio,g.loc].filter(Boolean).join(' - '),col:(S.cfg.cats.find(c=>c.n===g.cat)||{col:'I'}).col,monto:+g.monto}));
  const vs=Object.values(S.visitas).filter(v=>v.fecha>=desde&&v.fecha<=hasta).sort((a,b)=>a.fecha.localeCompare(b.fecha));
  const full=await fileGet('cartera_full');const cartera=full||(CART?{header:['Código','Razón social','Nombre','Rut','Comuna','Ciudad','Dirección','Vendedor','Condición de venta'],rows:CART.clientes}:null);
  const cob=COB?{header:['Código Cliente','Razón Social','Teléfono','Tipo Dcto.','Número','Fecha Emisión','Fecha Vencimiento','Monto Original','Saldo','Nombre Vendedor','Status','Días vencido'],rows:COB.docs.map(d=>{const v=d[2]<corte&&d[1]>0;return [d[0],d[4],d[9]||'',d[6],d[3],fdate(d[7]),fdate(d[2]),d[8],d[1],d[5],d[1]<=0?'SIN SALDO':v?'VENCIDO':'POR VENCER',v?Math.round((new Date(corte)-new Date(d[2]))/864e5):0]})}:null;
  const p=S.perfil;const blob=await XL.generate({template:tpl,desde,hasta,emision:corte,nombre:p.nombre,rut:p.rut,cuenta:p.cuenta,sucursal:p.sucursal,banco:p.banco,patente:x.patente,kmi:x.kmi,kmf:x.kmf,orden:x.orden,deposito:x.deposito,gastos:gs,visitas:vs,cartera,cob});
  return {blob,fname:`Rendicion_${slug(p.nombre)}_${desde}_${hasta}.xlsx`}}
after.planilla=()=>{bindFuentes();const x=S.xcfg;
  const rd=()=>{x.desde=$('#xD').value;x.hasta=$('#xH').value;x.patente=$('#xP').value.trim().toUpperCase();x.orden=$('#xO').value.trim();x.kmi=num($('#xKi').value);x.kmf=num($('#xKf').value);x.deposito=num($('#xDep').value);save()};
  ['#xD','#xH','#xDep'].forEach(s=>$(s).onchange=()=>{rd();lastView='';render(true)});['#xP','#xO','#xKi','#xKf'].forEach(s=>$(s).onchange=rd);
  $('#fX').onsubmit=async e=>{e.preventDefault();rd();const b=$('#xGen');b.disabled=true;b.textContent='Generando…';
    try{lastXlsx=await buildExcel(x.desde,x.hasta);
      $('#xOut').innerHTML=NATIVO?`<button type="button" class="btn ok" id="xDl2">Guardar en Descargas</button><button type="button" class="btn gh" id="xDl">Compartir (WhatsApp, Drive…)</button><span class="note">${esc(lastXlsx.fname)}</span>`:`<button type="button" class="btn ok" id="xDl">Guardar / compartir Excel</button><button type="button" class="btn gh" id="xDl2">Descargar</button><span class="note">${esc(lastXlsx.fname)}</span>`;
      $('#xDl').onclick=()=>saveFile(lastXlsx.blob,lastXlsx.fname);$('#xDl2').onclick=()=>dl(lastXlsx.blob,lastXlsx.fname);
      toast(NATIVO?'Excel listo: guárdalo en Descargas o compártelo':'Excel listo: toca "Guardar / compartir"');
      if(ghOn()&&$('#xGh')?.checked){try{await ghPut('planillas/'+lastXlsx.fname,await blobB64(lastXlsx.blob),'Planilla '+lastXlsx.fname);toast('Excel listo y guardado en GitHub')}catch(err){toast('No se pudo guardar en GitHub: '+err.message)}}}
    catch(err){toast(err.message||'No se pudo generar el Excel')}
    b.disabled=false;b.textContent='Generar Excel'}};

/* ---------- respaldo en GitHub (repositorio de datos) ---------- */
const ghOn=()=>!!(S.gh.repo&&S.gh.token);
const slug=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^\w]+/g,'_').replace(/^_+|_+$/g,'')||'usuario';
const encP=p=>p.split('/').map(encodeURIComponent).join('/');
const ghApi=(path,opt={})=>fetch(`https://api.github.com/repos/${S.gh.repo}${path?'/'+path:''}`,{...opt,headers:{Authorization:'Bearer '+S.gh.token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(opt.headers||{})}});
const br=()=>S.gh.branch||'main';
async function ghSha(p){const r=await ghApi('contents/'+encP(p)+'?ref='+encodeURIComponent(br()));if(r.status===404)return null;if(!r.ok)throw new Error('GitHub '+r.status);return (await r.json()).sha}
async function ghPut(p,b64,msg){const sha=await ghSha(p);const r=await ghApi('contents/'+encP(p),{method:'PUT',body:JSON.stringify({message:msg,content:b64,branch:br(),...(sha?{sha}:{})})});if(!r.ok)throw new Error('GitHub '+r.status+' '+((await r.json().catch(()=>({}))).message||''))}
async function ghDel(p,msg){const sha=await ghSha(p);if(!sha)return;await ghApi('contents/'+encP(p),{method:'DELETE',body:JSON.stringify({message:msg,sha,branch:br()})})}
const b64u=s=>{const by=new TextEncoder().encode(s);let bin='';for(let i=0;i<by.length;i+=0x8000)bin+=String.fromCharCode.apply(null,by.subarray(i,i+0x8000));return btoa(bin)};
const blobB64=b=>new Promise(r=>{const f=new FileReader();f.onload=()=>r(String(f.result).split(',')[1]);f.readAsDataURL(b)});
/* boletas/AAAA-MM/Categoría/fecha_comercio_id(.json | _fotoN.jpg) */
const gPath=(id,g)=>`boletas/${mesDe(g.fecha)}/${catDir(g.cat)}/${catDir(g.cat)}_${g.fecha}_${slug(g.comercio).slice(0,40)}_${id}`;
let ghQ=Promise.resolve();
function ghSync(id){if(!ghOn())return;const g=S.gastos[id];if(g){g.gh='pend';save();ghMes(mesDe(g.fecha))}ghQ=ghQ.then(()=>ghSyncOne(id)).catch(()=>{})}
/* Excel del mes: se regenera y sube después de cada boleta (agrupado) */
const mesesPend=new Set();let mesT=null;
function ghMes(m){if(!ghOn()||!m)return;mesesPend.add(m);clearTimeout(mesT);mesT=setTimeout(()=>{const ms=[...mesesPend];mesesPend.clear();ghQ=ghQ.then(async()=>{for(const mm of ms){try{const {blob}=await buildExcel(mm+'-01',finMes(mm));await ghPut(`planillas/Rendicion_${slug(S.perfil.nombre)}_${mm}.xlsx`,await blobB64(blob),'Excel '+mesTxt(mm)+' actualizado')}catch(e){toast('No se pudo actualizar el Excel en GitHub: '+(e.message||''))}}}).catch(()=>{})},2500)}
async function ghSyncOne(id){const g=S.gastos[id];if(!g)return;
  try{const base=gPath(id,g);if(g.ghPath&&g.ghPath!==base)await ghRemove(g.ghPath,g.ghN||0);
    const imgs=await getImgs(id,g);for(let i=0;i<imgs.length;i++)await ghPut(`${base}_foto${i+1}.jpg`,imgs[i].split(',')[1],`Foto ${i+1}: ${g.comercio} ${g.fecha}`);
    for(let i=imgs.length;i<(g.ghPath===base?g.ghN||0:0);i++)await ghDel(`${base}_foto${i+1}.jpg`,'Quitar foto');
    const {gh,ghPath,ghN,uid,...data}=g;await ghPut(base+'.json',b64u(JSON.stringify({id,...data},null,1)),`Boleta ${g.fecha} · ${g.cat} · ${g.comercio} · $${g.monto}`);
    Object.assign(S.gastos[id]||{},{gh:'ok',ghPath:base,ghN:imgs.length})}
  catch(e){if(S.gastos[id])S.gastos[id].gh='err';toast('GitHub: '+(e.message||'error'))}
  save();if(cur()!=='nueva'){lastView='';render(true)}}
async function ghRemove(base,n){await ghDel(base+'.json','Eliminar gasto');for(let i=0;i<n;i++)await ghDel(`${base}_foto${i+1}.jpg`,'Eliminar foto')}
function ghDelete(id,g){if(!ghOn())return;ghMes(mesDe(g.fecha));if(!g.ghPath)return;ghQ=ghQ.then(()=>ghRemove(g.ghPath,g.ghN||0)).catch(()=>{})}
async function ghRestore(){const r=await ghApi('git/trees/'+encodeURIComponent(br())+'?recursive=1');if(!r.ok)throw new Error('GitHub '+r.status);const tree=(await r.json()).tree||[];
  const pre='boletas/';const js=tree.filter(t=>t.path.startsWith(pre)&&t.path.endsWith('.json'));let n=0;
  const raw=p=>ghApi('contents/'+encP(p)+'?ref='+encodeURIComponent(br()),{headers:{Accept:'application/vnd.github.raw+json'}});
  for(const t of js){try{const g=await (await raw(t.path)).json();if(!g.id||S.gastos[g.id])continue;const base=t.path.slice(0,-5);const ims=[];
    for(let i=0;i<(g.nimg||0);i++){const b=await (await raw(`${base}_foto${i+1}.jpg`)).blob();ims.push('data:image/jpeg;base64,'+await blobB64(b))}
    await setImgs(g.id,ims,0);const {id,...rest}=g;S.gastos[id]={...rest,uid:'yo',nimg:ims.length,gh:'ok',ghPath:base,ghN:ims.length};n++}catch{}}
  save();return n}

/* ---------- estado derivado ---------- */
function alertas(id,g){const a=[];
  if(!nImg(g))a.push('Sin foto');
  const dd=(new Date(today())-new Date(g.fecha))/864e5;if(dd>(S.cfg.dias||60))a.push('Documento de más de '+(S.cfg.dias||60)+' días');if(dd<0)a.push('Fecha futura');
  for(const [oid,o] of Object.entries(S.gastos)){if(oid===id)continue;
    const sameDoc=g.folio&&o.folio&&String(g.folio)===String(o.folio)&&(g.rut||'')===(o.rut||'');
    const same=+o.monto===+g.monto&&o.fecha===g.fecha&&(o.comercio||'').toLowerCase()===(g.comercio||'').toLowerCase();
    if(sameDoc||same){a.push('Posible duplicado');break}}
  return a}
const mine=()=>Object.entries(S.gastos).sort((a,b)=>(b[1].fecha||'').localeCompare(a[1].fecha||'')||(b[1].creado||'').localeCompare(a[1].creado||''));
const delMes=m=>mine().filter(([,g])=>mesDe(g.fecha)===m);
const ghTxt=g=>!ghOn()?'':g.gh==='ok'?'<span class="pill p-aprobada">En GitHub</span>':g.gh==='err'?'<span class="pill p-rechazada">Error GitHub</span>':'<span class="pill p-pendiente">Subiendo…</span>';

/* ---------- navegación ---------- */
function cur(){const h=location.hash.slice(1);return VIEWS.some(x=>x[0]===h)?h:'inicio'}
const ICO={inicio:'<path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',mis:'<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h4"/>',nueva:'<path d="M12 5v14M5 12h14"/>',visitas:'<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',planilla:'<path d="M4 4h16v16H4zM4 10h16M4 15h16M10 4v16"/>',perfil:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'};
const ico=k=>`<svg viewBox="0 0 24 24" aria-hidden="true">${ICO[k]}</svg>`;
const NAVB=[['inicio','Inicio'],['mis','Gastos'],['nueva','Subir'],['visitas','Visitas'],['planilla','Excel']];
function drawNav(){const c=cur();$('#nav').innerHTML=NAVB.map(([k,l])=>`<a href="#${k}" class="${k===c?'on':''} ${k==='nueva'?'big':''}" aria-label="${l}">${ico(k)}<span>${l}</span>${k==='nueva'&&hayDraft()?'<i class="dot"></i>':''}</a>`).join('');
  $('#whoName').textContent=S.perfil?.nombre||'';$('#roleSw').innerHTML=(!NATIVO&&(instP||isIOS()&&!standalone())?'<button class="btn gh" id="bInst" style="min-height:36px;font-size:13px;padding:0 12px">Instalar</button>':'')+`<a href="#perfil" class="gear ${c==='perfil'?'on':''}" aria-label="Configuración">${ico('perfil')}</a>`}
let lastView='';
function render(force){if(!S.perfil){setup();return}const v=cur();drawNav();if(v==='nueva'&&lastView==='nueva'&&!force)return;lastView=v;
  const fn={inicio:vInicio,nueva:vNueva,mis:vMis,visitas:vVisitas,planilla:vPlanilla,perfil:vPerfil}[v];$('#app').innerHTML=fn();after[v]&&after[v]()}

/* ---------- tamaño de pantalla (zoom) ---------- */
/* el navegador reduce toda la página al ancho elegido (los íconos y la barra inferior siguen visibles) */
const ZOOMS=[['dw','Normal'],['400','Compacto'],['440','Muy compacto'],['480','Mínimo']];
const zoomVal=()=>ZOOMS.some(z=>z[0]===S.ui.zoom)?S.ui.zoom:'dw';
function applyZoom(){document.documentElement.style.zoom='';const m=document.querySelector('meta[name=viewport]');if(!m)return;const z=zoomVal();m.setAttribute('content',z==='dw'?'width=device-width,initial-scale=1,viewport-fit=cover':`width=${z},viewport-fit=cover`)}
/* ---------- instalar como app ---------- */
let instP=null;const isIOS=()=>/iphone|ipad|ipod/i.test(navigator.userAgent);const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone;
addEventListener('beforeinstallprompt',e=>{e.preventDefault();instP=e;if(S.perfil)drawNav()});
addEventListener('appinstalled',()=>{instP=null;toast('RindeMás instalada en tu teléfono');drawNav()});
document.addEventListener('click',async e=>{if(e.target.id!=='bInst')return;if(instP){instP.prompt();try{await instP.userChoice}catch{}instP=null;drawNav()}else toast('En iPhone: toca Compartir y luego "Agregar a pantalla de inicio"')});

/* ---------- primer uso ---------- */
function setup(){$('#nav').innerHTML='';$('#whoName').textContent='';$('#roleSw').innerHTML='';
  $('#app').innerHTML=`<div class="slipw"><form class="slip" id="fS"><h2>Bienvenido a RindeMás</h2><p style="color:#4a4f66;margin:8px 0 0">Tu app para rendir los gastos de jefatura: subes cada boleta en su categoría y la app arma la planilla Excel de rendición.</p><div class="dash"></div>
  <div class="f1"><label for="sN">Tu nombre completo</label><input id="sN" required autocomplete="name"></div>
  <button class="btn" style="background:#0b1433;color:var(--y)">Comenzar</button>
  <p style="font-size:13px;color:#6b6f82;margin:12px 0 0">¿Cambiaste de teléfono? <a href="#" id="sImp" style="color:#3b4fd8">Restaurar respaldo</a></p></form></div>`;
  $('#fS').onsubmit=e=>{e.preventDefault();const n=$('#sN').value.trim();if(!n)return;S.perfil={nombre:n};save();location.hash='#perfil';render(true);toast('Completa tus datos y conecta GitHub')};
  $('#sImp').onclick=e=>{e.preventDefault();$('#imp').click()}}

/* ---------- filas ---------- */
function gRow(id,g){const al=alertas(id,g);const ini=(g.cat||'?').slice(0,2).toUpperCase();
  return `<div class="row" tabindex="0" data-g="${esc(id)}"><div class="ic">${esc(ini)}</div><div class="tx"><b>${esc(g.comercio||g.cat)}</b><small>${esc(fdate(g.fecha))} · ${esc(g.cat)}${g.loc?' · '+esc(g.loc):''}</small><div>${ghTxt(g)} ${al.map(a=>`<span class="al">⚠ ${esc(a)}</span>`).join('')}</div></div><div class="am">${money(g.monto)}</div></div>`}
const catBars=gs=>{const by=S.cfg.cats.map(c=>[c.n,gs.filter(g=>g.cat===c.n).reduce((s,g)=>s+ +g.monto,0)]);const mx=Math.max(1,...by.map(b=>b[1]));return by.map(([n,v])=>`<div class="hb"><div class="t"><span>${esc(n)}</span><span>${money(v)}</span></div><div class="tr"><i style="width:${v/mx*100}%"></i></div></div>`).join('')};

/* ---------- vistas ---------- */
function vInicio(){const m=mesDe(today());const gs=delMes(m).map(([,g])=>g);const tot=gs.reduce((s,g)=>s+ +g.monto,0);const pend=mine().filter(([,g])=>ghOn()&&g.gh!=='ok').length;
  return `${hayDraft()?`<a href="#nueva" class="warn" style="display:block;margin-bottom:16px;background:#f7e463;color:#0b1433;font-weight:600;text-decoration:none">Tienes una boleta leída sin guardar${draft.monto?' ('+money(draft.monto)+')':''}. <u>Toca para continuar y guardarla</u></a>`:''}<div class="hero"><div class="big"><div class="lbl">Gastos de ${esc(mesTxt(m))} · ${gs.length} boletas</div><div class="fig1">${money(tot)}</div><div class="bar"><a class="btn pri" href="#nueva">+ Subir boleta</a><a class="btn gh" href="#planilla">Planilla Excel</a></div></div>
  <div class="panel"><h3>Por categoría</h3><div style="margin-top:10px">${catBars(gs)}</div></div></div>
  ${!ghOn()?`<div class="warn" style="margin-bottom:16px;background:#3a3f1a;color:var(--y)">Las boletas se guardan solo en este teléfono. <a href="#perfil" style="color:var(--y)">Conecta GitHub</a> para subirlas a tu repositorio y actualizar el Excel automáticamente.</div>`:pend?`<div class="warn" style="margin-bottom:16px;background:#3a3f1a;color:var(--y)">${pend} boletas pendientes de subir a GitHub. <a href="#perfil" style="color:var(--y)">Reintentar</a></div>`:''}
  <div class="panel"><h3>Últimas boletas</h3>${mine().slice(0,6).map(([i,g])=>gRow(i,g)).join('')||'<div class="empty">Aún no subes boletas. Elige la categoría, toma la foto y la app lee los datos.</div>'}</div>`}

let fMes='',fCat='';
function vMis(){const meses=[...new Set(mine().map(([,g])=>mesDe(g.fecha)))];if(!fMes)fMes=meses[0]||mesDe(today());
  const l=delMes(fMes).filter(([,g])=>!fCat||g.cat===fCat);const tot=l.reduce((s,[,g])=>s+ +g.monto,0);
  return `<h2 style="margin-bottom:14px">Mis gastos</h2><div class="fil"><select id="fM" aria-label="Mes">${(meses.includes(fMes)?meses:[fMes,...meses]).map(m=>`<option value="${m}" ${m===fMes?'selected':''}>${esc(mesTxt(m))}</option>`).join('')}</select><select id="fC" aria-label="Categoría"><option value="">Todas las categorías</option>${S.cfg.cats.map(c=>`<option ${c.n===fCat?'selected':''}>${esc(c.n)}</option>`).join('')}</select><a class="btn pri" href="#nueva">+ Subir boleta</a></div>
  <p class="note" style="margin:0 0 10px">${l.length} boletas · ${money(tot)}</p><div class="panel">${l.map(([i,g])=>gRow(i,g)).join('')||'<div class="empty">Sin boletas en este filtro.</div>'}</div>`}
after.mis=()=>{$('#fM').onchange=e=>{fMes=e.target.value;render()};$('#fC').onchange=e=>{fCat=e.target.value;render()}};

/* ---------- configuración ---------- */
function vPerfil(){const n=Object.keys(S.gastos).length,p=S.perfil,G=S.gh;const pend=mine().filter(([,g])=>g.gh!=='ok').length;
  const inp=(id,l,v,ex='')=>`<div><label for="${id}">${l}</label><input id="${id}" value="${esc(v||'')}" ${ex}></div>`;const ob='style="color:var(--pink);border-color:#cfc9b8"';
  return `<div class="slipw"><form class="slip" id="fPf"><h2>Configuración</h2>${NATIVO?'':`<a class="btn" href="https://github.com/Ekthor22/rindemas/releases/latest/download/RindeMas.apk" style="background:#0b1433;color:var(--y);margin:10px 0 4px;text-decoration:none">Descargar app Android (APK)</a>`}<p class="note" style="color:#6b6f82;margin:2px 0 0">RindeMás versión ${APPV}${NATIVO?' · app Android '+esc(window.AndroidBridge.version()):' · web'}</p><div class="dash"></div><h3>Tamaño de pantalla</h3><p style="font-size:13px;color:#6b6f82;margin:4px 0 8px">Si no ves la app completa en tu teléfono, elige un tamaño más chico.</p>
  <div class="chips" style="margin-bottom:6px">${ZOOMS.map(([z,l])=>`<button type="button" class="chip ${zoomVal()===z?'on':''}" data-zoom="${z}">${l}</button>`).join('')}</div><div class="dash"></div><h3>Mis datos para la planilla</h3><p style="font-size:13px;color:#6b6f82;margin:4px 0 10px">Van a la hoja Matriz del Excel y quedan solo en este teléfono.</p>
  <div class="f2">${inp('pN','Nombre completo',p.nombre,'required')}${inp('pRut','RUT',p.rut)}</div>
  <div class="f2">${inp('pCta','Cuenta corriente N°',p.cuenta,'inputmode="numeric"')}${inp('pBco','Banco',p.banco)}</div>
  <div class="f2">${inp('pSuc','Sucursal',p.sucursal)}<div></div></div>
  <div class="dash"></div><h3>GitHub: dónde se suben tus boletas</h3><p style="color:#4a4f66;font-size:14px;margin:6px 0 10px">Cada boleta se sube a <b>boletas/mes/categoría/</b> (foto y datos), y el Excel del mes a <b>planillas/</b>, actualizado con cada boleta. Usa un repositorio <b>privado</b> (por ejemplo <i>rindemas-datos</i>), no el de la app, que es público.</p>
  <div class="f2">${inp('gRepo','Repositorio (usuario/nombre)',G.repo,'placeholder="Ekthor22/rindemas-datos" autocapitalize="off" autocorrect="off"')}${inp('gBr','Rama',G.branch||'main','autocapitalize="off"')}</div>
  <div class="f1"><label for="gTok">Token de GitHub (fine-grained, permiso Contents: Read and write)</label><input id="gTok" type="password" value="${esc(G.token||'')}" autocomplete="off" placeholder="github_pat_…"></div>
  <div class="bar"><button class="btn" style="background:#0b1433;color:var(--y)">Guardar</button><button type="button" class="btn gh" id="gTest" ${ob}>Probar conexión</button><button type="button" class="btn gh" id="gSyncAll" ${ob} ${ghOn()&&pend?'':'disabled'}>Subir pendientes (${ghOn()?pend:0})</button><button type="button" class="btn gh" id="gRest" ${ob} ${ghOn()?'':'disabled'}>Recuperar desde GitHub</button></div>
  <div id="gMsg" style="font-size:14px;margin-top:8px;color:#3b4fd8;font-weight:600"></div>
  <div class="dash"></div><h3>Copiar mis gastos como texto</h3><p style="color:#4a4f66;font-size:14px;margin:6px 0 10px">Todos los gastos en texto (sin fotos), para pegarlos en WhatsApp, un correo o un chat.</p>
  <div class="bar"><button type="button" class="btn" id="bTxt" style="background:#0b1433;color:var(--y)">Copiar texto de mis gastos</button><button type="button" class="btn gh" id="bTxtF" ${ob}>Compartir como archivo</button></div>
  <textarea id="tTxt" readonly style="display:none;width:100%;min-height:160px;margin-top:8px;font:12px/1.35 'Red Hat Mono',monospace;border-radius:8px;border:1px solid #cfc9b8;padding:8px"></textarea>
  <div class="dash"></div><h3>Respaldo en archivo</h3><p style="color:#4a4f66;font-size:14px;margin:6px 0 10px">${n} boletas en este teléfono. Exporta un respaldo antes de cambiar de teléfono.</p><div class="bar"><button type="button" class="btn gh" id="bExp" ${ob}>Exportar respaldo</button><button type="button" class="btn gh" id="bRes" ${ob}>Restaurar</button></div></form></div>`}
after.perfil=()=>{document.querySelectorAll('[data-zoom]').forEach(b=>b.onclick=()=>{S.ui.zoom=b.dataset.zoom;save();applyZoom();lastView='';render(true)});const rdG=()=>{S.gh={repo:$('#gRepo').value.trim().replace(/^https?:\/\/github\.com\//,'').replace(/\.git$|\/$/g,''),branch:$('#gBr').value.trim()||'main',token:$('#gTok').value.trim()}};
  const msg=m=>{const el=$('#gMsg');if(el)el.textContent=m};
  $('#fPf').onsubmit=e=>{e.preventDefault();const p=S.perfil;p.nombre=$('#pN').value.trim()||p.nombre;p.rut=$('#pRut').value.trim();p.cuenta=$('#pCta').value.trim();p.banco=$('#pBco').value.trim();p.sucursal=$('#pSuc').value.trim();rdG();save();toast('Configuración guardada');if(ghOn())$('#gTest').click();else{lastView='';render(true)}};
  $('#gTest').onclick=async()=>{rdG();save();if(!ghOn()){msg('Completa repositorio y token.');return}msg('Conectando con GitHub…');
    try{const r=await ghApi('');if(!r.ok){msg(r.status===404?'No encuentro el repositorio, o el token no tiene acceso a él.':r.status===401?'Token inválido o vencido.':'GitHub respondió '+r.status);return}const j=await r.json();
      msg(!j.permissions?.push?'El token no tiene permiso de escritura en este repositorio.':j.private?'Conectado a '+j.full_name+' (privado). Listo: cada boleta se subirá sola.':'Conectado a '+j.full_name+', pero es PÚBLICO: cualquiera verá tus boletas. Cámbialo a privado en Settings.')}catch{msg('Sin conexión con GitHub.')}};
  $('#gSyncAll').onclick=()=>{const ids=mine().filter(([,g])=>g.gh!=='ok').map(([i])=>i);ids.forEach(ghSync);msg('Subiendo '+ids.length+' boletas…')};
  $('#gRest').onclick=async()=>{msg('Buscando boletas en GitHub…');try{const n=await ghRestore();msg(n?'Recuperadas '+n+' boletas.':'No hay boletas nuevas que recuperar.')}catch(e){msg(e.message)}};
  $('#bRes').onclick=()=>$('#imp').click();
  const texto=()=>{const gs=Object.values(S.gastos).sort((a,b)=>(a.fecha||'').localeCompare(b.fecha||''));const tot=gs.reduce((s,g)=>s+ +g.monto,0);const q=v=>String(v??'').replace(/[|\n\r]/g,' ').trim();
    return 'RINDEMAS|v1|'+q(S.perfil.nombre)+'|'+gs.length+' gastos|total '+tot+'\nfecha|categoria|comercio|localizacion|monto|tipo|folio|rut|neto|iva|exento|motivo\n'+gs.map(g=>[g.fecha,g.cat,g.comercio,g.loc,g.monto,g.tipo,g.folio,g.rut,g.neto||'',g.iva||'',g.exento||'',g.desc].map(q).join('|')).join('\n')};
  $('#bTxt').onclick=async()=>{const t=texto();const ta=$('#tTxt');ta.value=t;ta.style.display='block';let ok=false;
    try{await navigator.clipboard.writeText(t);ok=true}catch{}if(!ok){ta.focus();ta.select();try{ok=document.execCommand('copy')}catch{}}
    toast(ok?'Copiado: pégalo en el chat ('+Object.keys(S.gastos).length+' gastos)':'Mantén presionado el texto → Seleccionar todo → Copiar')};
  $('#bTxtF').onclick=()=>saveFile(new Blob([texto()],{type:'text/plain'}),'gastos_rindemas_'+today()+'.txt');
  $('#bExp').onclick=async()=>{const imgs={};for(const [i,g] of Object.entries(S.gastos))for(let k=0;k<nImg(g);k++){const d=await imgGet(i+'_'+k);if(d)imgs[i+'_'+k]=d}
    const blob=new Blob([JSON.stringify({app:'rindemas',tipo:'respaldo',v:3,fecha:new Date().toISOString(),perfil:S.perfil,gastos:S.gastos,visitas:S.visitas,xcfg:S.xcfg,imgs})],{type:'application/json'});await saveFile(blob,'respaldo_rindemas_'+today()+'.json')}};
$('#imp').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;let p;try{p=JSON.parse(await f.text())}catch{toast('Archivo no válido');return}
  if(p.app!=='rindemas'||p.tipo!=='respaldo'||!p.perfil){toast('No es un respaldo de RindeMás');return}
  S.perfil=p.perfil;S.gastos=p.gastos||{};S.visitas=p.visitas||{};S.xcfg=p.xcfg||{};for(const [i,d] of Object.entries(p.imgs||{}))if(/^data:image\//.test(d))await imgPut(i,d);
  for(const g of Object.values(S.gastos)){g.uid='yo';if(!g.nimg&&g.img)g.nimg=1}save();toast('Respaldo restaurado');location.hash='#inicio';render(true)};

/* ---------- guardar o compartir archivos (en el celular "descargar" abre el archivo; compartir permite guardarlo) ---------- */
async function saveFile(blob,fname){if(NATIVO)return nativo(blob,fname,'compartir');const f=new File([blob],fname,{type:blob.type||'application/octet-stream'});
  if(navigator.canShare&&/android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent)){try{if(navigator.canShare({files:[f]})){await navigator.share({files:[f],title:fname});return true}}catch(e){if(e.name==='AbortError')return false}}
  dl(blob,fname);return true}

/* ---------- detalle ---------- */
async function openG(id){const g=S.gastos[id];if(!g)return;const al=alertas(id,g);
  $('#ovBody').innerHTML=`<div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><div><h2>${esc(g.comercio)}</h2><span class="pill p-anticipo">${esc(g.cat)}</span> ${ghTxt(g)}</div><button class="btn gh" id="oX" style="color:var(--pink);border-color:#cfc9b8" aria-label="Cerrar">✕</button></div>
  <div class="tot" style="margin:10px 0">${money(g.monto)}</div>
  ${al.length?`<div class="warn">${al.map(esc).join(' · ')}</div>`:''}
  <div class="dash"></div><dl class="dl"><dt>Documento</dt><dd>${esc(g.tipo)} ${g.folio?'N° '+esc(g.folio):''}</dd><dt>RUT emisor</dt><dd class="mono">${esc(g.rut||'—')}</dd>${g.giro?`<dt>Giro</dt><dd>${esc(g.giro)}</dd>`:''}${g.dirE?`<dt>Dirección</dt><dd>${esc(g.dirE)}</dd>`:''}<dt>Fecha</dt><dd>${esc(fdate(g.fecha))}</dd>${g.loc?`<dt>Localización</dt><dd>${esc(g.loc)}</dd>`:''}<dt>Motivo</dt><dd>${esc(g.desc||'—')}</dd>${g.ghPath?`<dt>En GitHub</dt><dd class="mono" style="font-size:12px;word-break:break-all">${esc(g.ghPath)}</dd>`:''}</dl>
  ${g.neto||g.iva||g.exento?`<dl class="dl" style="margin-top:8px"><dt>Neto</dt><dd>${money(g.neto)}</dd><dt>IVA</dt><dd>${money(g.iva)}</dd>${g.exento?`<dt>Exento</dt><dd>${money(g.exento)}</dd>`:''}</dl>`:''}${(g.items||[]).length?`<details style="margin-top:8px"><summary style="cursor:pointer;font-weight:600">Detalle (${g.items.length} ítems)</summary><table style="font-size:14px">${g.items.map(it=>`<tr><td>${esc(it.d)}</td><td class="n">${it.m?money(it.m):''}</td></tr>`).join('')}</table></details>`:''}
  <div id="oImg">${nImg(g)?'<p style="color:#6b6f82;font-size:14px">Cargando fotos…</p>':''}</div>
  <div class="dash"></div><div class="bar"><button class="btn" id="oE" style="background:#0b1433;color:var(--y)">Editar</button>${ghOn()&&g.gh!=='ok'?'<button class="btn gh" id="oS" style="color:var(--pink);border-color:#cfc9b8">Subir a GitHub</button>':''}<button class="btn gh" id="oD" style="color:#8a1d0c;border-color:#e0b4a8">Eliminar</button></div>`;
  $('#ov').classList.add('on');$('#oX').focus();$('#oX').onclick=closeOv;
  $('#oE').onclick=async()=>{editId=id;draft={...g,items:[...(g.items||[])]};draft._imgs=await getImgs(id,g);closeOv();lastView='';location.hash='#nueva';render(true)};
  $('#oS')&&($('#oS').onclick=()=>{ghSync(id);closeOv();toast('Subiendo a GitHub…')});
  $('#oD').onclick=()=>{const b=$('#oD');if(b.dataset.c){delete S.gastos[id];for(let k=0;k<nImg(g);k++)imgDel(id+'_'+k);save();ghDelete(id,g);closeOv();lastView='';render(true);toast('Boleta eliminada')}else{b.dataset.c=1;b.textContent='Confirmar eliminación'}};
  if(nImg(g)){const ds=(await getImgs(id,g)).filter(d=>d.startsWith('data:image/'));const box=$('#oImg');if(box)box.innerHTML=ds.length?ds.map((d,i)=>`<img class="rcpt" src="${esc(d)}" alt="Foto ${i+1}">`).join(''):'<p style="color:#6b6f82;font-size:14px">Foto no disponible en este teléfono.</p>'}}
function closeOv(){$('#ov').classList.remove('on')}
$('#ov').onclick=e=>{if(e.target.id==='ov')closeOv()};
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeOv();if((e.key==='Enter'||e.key===' ')&&e.target.dataset?.g){e.preventDefault();openG(e.target.dataset.g)}});
$('#app').addEventListener('click',e=>{const r=e.target.closest('[data-g]');if(r)openG(r.dataset.g)});
addEventListener('hashchange',()=>{lastView='';render(true);const sc=$('#scroller');if(sc)sc.scrollTop=0});

/* ---------- arranque ---------- */
load();applyZoom();draftLoad().finally(()=>{render(true);loadData().then(()=>{if(cur()!=='nueva'){lastView='';render(true)}})});
const APPV='12';
/* actualización: busca versión nueva al abrir y recarga una vez cuando llega */
if(!NATIVO&&'serviceWorker' in navigator&&location.protocol==='https:'){navigator.serviceWorker.register('sw.js').then(r=>r.update()).catch(()=>{});
  let rl=false;navigator.serviceWorker.addEventListener('controllerchange',()=>{if(rl)return;rl=true;location.reload()})}
}
