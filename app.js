{
const CLP=new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP',maximumFractionDigits:0});
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>CLP.format(Math.round(+n||0));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const fdate=s=>s?s.split('-').reverse().join('/'):'';
/* Categorías = columnas D..J de la hoja Matriz Detalle */
const CATS=[['Combustible','D',80000],['Estacionamiento','E',10000],['Peaje / Pasajes','F',150000],['Alimentación','G',15000],['Librería','H',20000],['Otros','I',30000],['Alojamiento','J',70000]];
const DEFCFG={cats:CATS.map(([n,col,lim])=>({n,col,lim})),ccs:['Comercial','Ventas Terreno','Administración','Logística'],dias:60};
const S={me:null,perfil:null,admin:false,mode:'',gastos:{},aprob:{},ant:{},nom:{},cfg:DEFCFG,names:{},visitas:{},xcfg:{},gh:{repo:'',token:'',branch:'main'}};
let CART=null,COB=null;
let editId=null,draft=null;
const VIEWS=[['inicio','Inicio'],['nueva','Rendir gasto'],['mis','Mis rendiciones'],['visitas','Plan de visitas'],['planilla','Planilla Excel'],['fondos','Fondos por rendir'],['enviar','Enviar / recibir'],['aprobar','Aprobar',1],['nomina','Nómina de pago',1],['reportes','Reportes',1],['politicas','Políticas',1],['perfil','Mi perfil']];
const toast=m=>{const t=$('#toast');t.textContent=m;t.style.display='block';clearTimeout(toast.h);toast.h=setTimeout(()=>t.style.display='none',3000)};
const name=id=>id===S.me?(S.perfil?.nombre||'Tú'):(S.names[id]||'Colaborador');

/* ---------- almacenamiento local: datos en localStorage, fotos en IndexedDB ---------- */
const LS='rindemas_v1';
function save(){try{localStorage.setItem(LS,JSON.stringify({perfil:S.perfil,gastos:S.gastos,aprob:S.aprob,ant:S.ant,nom:S.nom,cfg:S.cfg,names:S.names,mode:S.mode,visitas:S.visitas,xcfg:S.xcfg,gh:S.gh}))}catch(e){toast('Memoria del navegador llena: exporta un respaldo')}}
function load(){try{const d=JSON.parse(localStorage.getItem(LS)||'null');if(d)Object.assign(S,d,{cfg:d.cfg||DEFCFG,visitas:d.visitas||{},xcfg:d.xcfg||{},gh:d.gh||S.gh})}catch{}
  if(!S.cfg.cats||!S.cfg.cats.every(c=>c.col)){const old=S.cfg.cats||[];S.cfg={...S.cfg,cats:DEFCFG.cats.map(c=>({...c,lim:(old.find(o=>o.n===c.n)||c).lim}))}}}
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

/* ---------- estado derivado ---------- */
function paidSet(){const p={};for(const n of Object.values(S.nom))for(const g of n.ids||[])p[g]=n;return p}
function estado(id,g){if(paidSet()[id])return 'pagada';const a=S.aprob[id];if(!a)return 'pendiente';if(g&&g.editado&&a.fecha&&g.editado>a.fecha)return 'pendiente';return a.estado||'pendiente'}
function alertas(id,g){
  const a=[],cat=S.cfg.cats.find(c=>c.n===g.cat);
  if(cat&&cat.lim&&+g.monto>cat.lim)a.push('Sobre política ('+money(cat.lim)+')');
  if(!nImg(g))a.push('Sin respaldo');
  const dd=(new Date(today())-new Date(g.fecha))/864e5;if(dd>(S.cfg.dias||60))a.push('Documento de más de '+(S.cfg.dias||60)+' días');
  if(dd<0)a.push('Fecha futura');
  for(const [oid,o] of Object.entries(S.gastos)){if(oid===id||estado(oid,o)==='rechazada')continue;
    const sameDoc=g.folio&&o.folio&&String(g.folio)===String(o.folio)&&(g.rut||'')===(o.rut||'');
    const same=+o.monto===+g.monto&&o.fecha===g.fecha&&(o.comercio||'').toLowerCase()===(g.comercio||'').toLowerCase();
    if(sameDoc||same){a.push('Posible duplicado');break}}
  return a}
function antSaldo(aid){const a=S.ant[aid];if(!a)return {monto:0,usado:0,saldo:0};let u=0;for(const [id,g] of Object.entries(S.gastos))if(g.ant===aid&&estado(id,g)!=='rechazada')u+=+g.monto;return {monto:+a.monto,usado:u,saldo:+a.monto-u}}
const antEstado=aid=>S.aprob['a_'+aid]?.estado||'pendiente';
const mine=()=>Object.entries(S.gastos).filter(([,g])=>g.uid===S.me).sort((a,b)=>(b[1].fecha||'').localeCompare(a[1].fecha||''));
const isAdminView=()=>S.admin&&S.mode==='admin';

/* ---------- navegación ---------- */
function cur(){const h=location.hash.slice(1);const v=VIEWS.find(x=>x[0]===h);if(!v||(v[2]&&!isAdminView()))return 'inicio';return h}
function drawNav(){const c=cur();const pend=Object.entries(S.gastos).filter(([id,g])=>estado(id,g)==='pendiente'&&g.uid!==S.me).length+Object.keys(S.ant).filter(a=>antEstado(a)==='pendiente'&&S.ant[a].uid!==S.me).length;
  const porEnviar=mine().filter(([i,g])=>!g.enviado&&estado(i,g)==='pendiente').length;
  $('#nav').innerHTML=VIEWS.filter(v=>!v[2]||isAdminView()).map(([k,l])=>`<a href="#${k}" class="${k===c?'on':''}">${l}${k==='aprobar'&&pend?`<span class="n">${pend}</span>`:''}${k==='enviar'&&porEnviar&&!S.admin?`<span class="n">${porEnviar}</span>`:''}</a>`).join('');
  $('#whoName').textContent=name(S.me)+(S.admin?' · Aprobador':' · Colaborador');
  $('#roleSw').innerHTML=S.admin?`<button class="btn gh" id="sw" style="min-height:36px;font-size:13px">Ver como ${S.mode==='admin'?'colaborador':'aprobador'}</button>`:''}
let lastView='';
function render(force){if(!S.perfil){setup();return}const v=cur();drawNav();if(v==='nueva'&&lastView==='nueva'&&!force)return;lastView=v;
  const fn={inicio:vInicio,nueva:vNueva,mis:vMis,visitas:vVisitas,planilla:vPlanilla,fondos:vFondos,enviar:vEnviar,aprobar:vAprobar,nomina:vNomina,reportes:vReportes,politicas:vPoliticas,perfil:vPerfil}[v];$('#app').innerHTML=fn();after[v]&&after[v]()}
const after={};

/* ---------- primer uso ---------- */
function setup(){$('#nav').innerHTML='';$('#whoName').textContent='';$('#roleSw').innerHTML='';
  $('#app').innerHTML=`<div class="slipw"><form class="slip" id="fS"><h2>Bienvenido a RindeMás</h2><p style="color:#4a4f66;margin:8px 0 0">Tus rendiciones quedan guardadas en este teléfono. Las envías a tu aprobador como archivo por WhatsApp o correo.</p><div class="dash"></div>
  <div class="f1"><label for="sN">Tu nombre</label><input id="sN" required autocomplete="name"></div>
  <div class="f1"><label for="sR">Rol</label><select id="sR"><option value="colaborador">Colaborador (rindo gastos)</option><option value="aprobador">Aprobador (apruebo y pago)</option></select></div>
  <button class="btn" style="background:#0b1433;color:var(--y)">Comenzar</button>
  <p style="font-size:13px;color:#6b6f82;margin:12px 0 0">¿Cambiaste de teléfono? <a href="#" id="sImp" style="color:#3b4fd8">Restaurar respaldo</a></p></form></div>`;
  $('#fS').onsubmit=e=>{e.preventDefault();const n=$('#sN').value.trim();if(!n)return;S.perfil={id:uid(),nombre:n,rol:$('#sR').value};boot();save();location.hash='#inicio';render(true)};
  $('#sImp').onclick=e=>{e.preventDefault();$('#imp').click()}}
function boot(){S.me=S.perfil.id;S.admin=S.perfil.rol==='aprobador';if(!S.admin)S.mode='colab';else if(!S.mode)S.mode='admin'}

/* ---------- filas ---------- */
function gRow(id,g,showWho){const e=estado(id,g),al=alertas(id,g);const ini=(g.cat||'?').slice(0,2).toUpperCase();
  return `<div class="row" tabindex="0" data-g="${esc(id)}"><div class="ic">${esc(ini)}</div><div class="tx"><b>${esc(g.comercio||g.cat)}</b><small>${showWho?esc(name(g.uid))+' · ':''}${esc(fdate(g.fecha))} · ${esc(g.cat)} · ${esc(g.cc||'')}</small><div><span class="pill p-${e}">${e[0].toUpperCase()+e.slice(1)}</span> ${g.ant?'<span class="pill p-anticipo">Con anticipo</span> ':''}${g.uid===S.me&&!g.enviado&&e==='pendiente'&&!S.admin?'<span class="pill p-anticipo">Sin enviar</span> ':''}${al.map(a=>`<span class="al">⚠ ${esc(a)}</span>`).join('')}</div></div><div class="am">${money(g.monto)}</div></div>`}

/* ---------- vistas ---------- */
function vInicio(){
  const m=mine();let pend=0,apr=0,pag=0,rech=0;for(const [id,g] of m){const e=estado(id,g);if(e==='pendiente')pend+=+g.monto;else if(e==='aprobada'&&!g.ant)apr+=+g.monto;else if(e==='pagada')pag+=+g.monto;else if(e==='rechazada')rech++}
  const ants=Object.entries(S.ant).filter(([a,x])=>x.uid===S.me&&antEstado(a)==='aprobada');const fondo=ants.reduce((s,[a])=>s+antSaldo(a).saldo,0);
  const sinEnv=m.filter(([i,g])=>!g.enviado&&estado(i,g)==='pendiente').length;
  return `<div class="hero"><div class="big"><div class="lbl">Por reembolsarte (aprobado, aún sin pago)</div><div class="fig1">${money(apr)}</div><div class="bar"><a class="btn pri" href="#nueva">+ Rendir un gasto</a>${!S.admin&&sinEnv?`<a class="btn gh" href="#enviar">Enviar ${sinEnv} a aprobación</a>`:'<a class="btn gh" href="#mis">Ver mis rendiciones</a>'}</div></div>
  <div class="kpis"><div class="kpi"><div class="v">${money(pend)}</div><div class="l">En revisión</div></div><div class="kpi"><div class="v">${money(pag)}</div><div class="l">Pagado</div></div><div class="kpi"><div class="v">${money(fondo)}</div><div class="l">Fondos por rendir</div></div><div class="kpi"><div class="v">${rech}</div><div class="l">Rechazadas</div></div></div></div>
  <div class="grid2"><div class="panel"><h3>Últimos gastos</h3>${m.slice(0,5).map(([i,g])=>gRow(i,g)).join('')||'<div class="empty">Aún no rindes gastos. Toma una foto de tu boleta y RindeMás lee los datos.</div>'}</div>
  ${isAdminView()?adminSummary():`<div class="panel"><h3>Cómo funciona</h3><ol style="margin:0;padding-left:20px;color:var(--mut)"><li>Toma la foto de la boleta: RindeMás lee monto, fecha, RUT y folio.</li><li>Revisa los datos, elige categoría y centro de costo.</li><li>En "Enviar / recibir" mandas el archivo a tu aprobador por WhatsApp o correo.</li><li>Él te devuelve la resolución y ves qué se aprobó y pagó.</li></ol></div>`}</div>`}
function adminSummary(){const all=Object.entries(S.gastos);const p=all.filter(([i,g])=>estado(i,g)==='pendiente'&&g.uid!==S.me);const a=all.filter(([i,g])=>estado(i,g)==='aprobada'&&!g.ant);
  return `<div class="panel"><h3>Equipo</h3><div class="kpis"><div class="kpi"><div class="v">${p.length}</div><div class="l">Por aprobar · ${money(p.reduce((s,[,g])=>s+ +g.monto,0))}</div></div><div class="kpi"><div class="v">${money(a.reduce((s,[,g])=>s+ +g.monto,0))}</div><div class="l">Listo para nómina</div></div></div><div class="bar" style="margin-top:14px"><a class="btn pri" href="#enviar">Importar rendiciones</a><a class="btn gh" href="#aprobar">Revisar pendientes</a></div></div>`}

function vNueva(){
  const g=editId?S.gastos[editId]:null;draft=draft||(g?{...g,items:[...(g.items||[])]}:{fecha:today(),tipo:'Boleta',cat:'',cc:S.cfg.ccs[0]||'',monto:'',neto:'',iva:'',exento:'',comercio:'',rut:'',giro:'',dirE:'',folio:'',loc:'',desc:'',ant:'',items:[],texto:'',fuente:'',_imgs:[]});
  if(!draft._imgs)draft._imgs=[];
  const ants=Object.entries(S.ant).filter(([a,x])=>x.uid===S.me&&antEstado(a)==='aprobada');
  const o=(arr,v)=>arr.map(x=>`<option ${x===v?'selected':''}>${esc(x)}</option>`).join('');
  const thumbs=draft._imgs.map((u,i)=>`<div class="th"><img src="${esc(u)}" alt="Foto ${i+1}"><button type="button" class="thx" data-rmimg="${i}" aria-label="Quitar foto">✕</button></div>`).join('');
  return `<div class="slipw"><form class="slip" id="fG"><h2>${editId?'Editar rendición':'Rendir un gasto'}</h2>
  <div class="dash"></div>
  <div class="stp">1 · Categoría</div>
  <div class="chips" role="radiogroup" aria-label="Categoría">${S.cfg.cats.map(c=>`<button type="button" class="chip ${draft.cat===c.n?'on':''}" data-cat="${esc(c.n)}" role="radio" aria-checked="${draft.cat===c.n}">${esc(c.n)}</button>`).join('')}</div>
  <input type="hidden" id="gK" value="${esc(draft.cat)}">
  <div class="dash"></div>
  <div class="stp">2 · Fotos de la boleta o factura</div>
  <div class="drop" id="drop">${thumbs||'<div class="ph">＋</div>'}<div><small>Saca la foto con el documento completo y el timbre (código de barras) visible. Puedes agregar hasta 4 fotos.</small><div class="bar" style="margin-top:8px"><button type="button" class="btn" id="bCam" style="background:#0b1433;color:var(--y)">Tomar foto</button><button type="button" class="btn gh" id="bGal" style="color:var(--pink);border-color:#cfc9b8">Galería</button></div></div></div>
  <div class="ocr" id="ocr">${draft.fuente?esc(draft.fuente):''}</div>
  <div class="dash"></div>
  <div class="stp">3 · Datos del documento</div>
  <div class="f2"><div><label for="gT">Tipo de documento</label><select id="gT">${o(['Boleta','Factura','Factura exenta','Boleta exenta','Boleta de honorarios','Ticket / comprobante','Sin documento'],draft.tipo)}</select></div><div><label for="gF">Fecha</label><input type="date" id="gF" value="${esc(draft.fecha)}" required></div></div>
  <div class="f2"><div><label for="gC">Comercio (razón social)</label><input id="gC" value="${esc(draft.comercio)}" placeholder="Ej. Copec S.A." required></div><div><label for="gR">RUT emisor</label><input id="gR" value="${esc(draft.rut)}" placeholder="76.123.456-7"></div></div>
  <div class="f2"><div><label for="gG">Giro</label><input id="gG" value="${esc(draft.giro)}"></div><div><label for="gE">Dirección del emisor</label><input id="gE" value="${esc(draft.dirE)}"></div></div>
  <div class="f2"><div><label for="gN">Folio / N° documento</label><input id="gN" value="${esc(draft.folio)}" inputmode="numeric"></div><div><label for="gL">Localización (comuna)</label><input id="gL" value="${esc(draft.loc)}" list="dlCom" placeholder="Ej. Linares"></div></div>
  <div class="f2"><div><label for="gNe">Neto</label><input id="gNe" value="${esc(draft.neto)}" inputmode="numeric"></div><div><label for="gI">IVA</label><input id="gI" value="${esc(draft.iva)}" inputmode="numeric"></div></div>
  <div class="f2"><div><label for="gX0">Exento</label><input id="gX0" value="${esc(draft.exento)}" inputmode="numeric"></div><div><label for="gM">Monto total (CLP)</label><input id="gM" value="${esc(draft.monto)}" inputmode="numeric" required></div></div>
  <div class="f1"><label for="gO">Centro de costo</label><select id="gO">${o(S.cfg.ccs,draft.cc)}</select></div>
  ${ants.length?`<div class="f1"><label for="gA">Descontar de anticipo</label><select id="gA"><option value="">No, pedir reembolso</option>${ants.map(([a,x])=>`<option value="${esc(a)}" ${draft.ant===a?'selected':''}>${esc(x.motivo)} · saldo ${money(antSaldo(a).saldo)}</option>`).join('')}</select></div>`:''}
  <div class="f1"><label for="gD">Motivo del gasto</label><textarea id="gD" placeholder="Ej. Visita a cliente en Linares">${esc(draft.desc)}</textarea></div>
  ${draft.items.length||draft.texto?`<details class="f1"><summary style="cursor:pointer;font-weight:600;color:#3b4fd8">Detalle leído del documento (${draft.items.length} ítems)</summary>${draft.items.length?`<table style="font-size:14px;margin-top:8px">${draft.items.map(it=>`<tr><td style="border-color:#e2dccb">${esc(it.d)}</td><td class="n" style="border-color:#e2dccb">${it.m?money(it.m):''}</td></tr>`).join('')}</table>`:''}${draft.texto?`<pre style="white-space:pre-wrap;font-size:12px;background:#fff;border:1px solid #e2dccb;border-radius:8px;padding:8px;max-height:220px;overflow:auto">${esc(draft.texto)}</pre>`:''}</details>`:''}
  <datalist id="dlCom">${comunas().map(c=>`<option value="${esc(c)}">`).join('')}</datalist>
  <div id="pol"></div>
  <div class="dash"></div>
  <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap"><div><div style="font-size:13px;color:#6b6f82">Total a rendir</div><div class="tot" id="gTot">${money(draft.monto)}</div></div><div class="bar"><button type="button" class="btn gh" id="gX" style="color:var(--pink);border-color:#cfc9b8">Cancelar</button><button class="btn pri" id="gS" style="background:#0b1433;color:var(--y)">${editId?'Guardar cambios':'Guardar rendición'}</button></div></div>
  </form></div>`}
const num=v=>String(v??'').replace(/[^\d]/g,'');
after.nueva=()=>{
  const f=$('#fG');const sync=()=>{draft.tipo=$('#gT').value;draft.fecha=$('#gF').value;draft.comercio=$('#gC').value.trim();draft.rut=$('#gR').value.trim();draft.giro=$('#gG').value.trim();draft.dirE=$('#gE').value.trim();draft.folio=$('#gN').value.trim();draft.loc=$('#gL').value.trim();
    draft.neto=num($('#gNe').value);draft.iva=num($('#gI').value);draft.exento=num($('#gX0').value);draft.monto=num($('#gM').value);draft.cat=$('#gK').value;draft.cc=$('#gO').value;draft.desc=$('#gD').value.trim();draft.ant=$('#gA')?.value||'';
    $('#gTot').textContent=money(draft.monto);const al=alertas(editId||'_new',{...draft,nimg:draft._imgs.length});$('#pol').innerHTML=al.length&&draft.monto?`<div class="warn">${al.map(esc).join(' · ')}. Puedes guardarlo igual; tu aprobador lo verá marcado.</div>`:''};
  f.addEventListener('input',sync);f.addEventListener('change',sync);sync();
  document.querySelectorAll('[data-cat]').forEach(b=>b.onclick=()=>{$('#gK').value=b.dataset.cat;document.querySelectorAll('[data-cat]').forEach(x=>{x.classList.toggle('on',x===b);x.setAttribute('aria-checked',x===b)});sync()});
  document.querySelectorAll('[data-rmimg]').forEach(b=>b.onclick=()=>{draft._imgs.splice(+b.dataset.rmimg,1);lastView='';render(true)});
  $('#bCam').onclick=()=>$('#cam').click();$('#bGal').onclick=()=>$('#file').click();
  $('#drop').ondragover=e=>e.preventDefault();$('#drop').ondrop=e=>{e.preventDefault();const fl=e.dataTransfer.files[0];fl&&takeFile(fl)};
  $('#gX').onclick=()=>{draft=null;editId=null;location.hash='#mis'};
  f.onsubmit=async e=>{e.preventDefault();sync();if(!draft.cat){toast('Elige la categoría del gasto');return}if(!draft.monto||!draft.fecha||!draft.comercio){toast('Completa comercio, fecha y monto');return}
    const id=editId||uid();const prev=editId?S.gastos[editId]:null;$('#gS').disabled=true;
    try{await setImgs(id,draft._imgs,prev?nImg(prev):0)}catch{toast('No se pudo guardar la foto');$('#gS').disabled=false;return}
    const keep=['tipo','fecha','comercio','rut','giro','dirE','folio','loc','cat','cc','desc','texto','fuente'];const obj={uid:prev?.uid||S.me,uname:prev?.uname||S.perfil.nombre};keep.forEach(k=>obj[k]=draft[k]||'');
    Object.assign(obj,{ghPath:prev?.ghPath||'',ghN:prev?.ghN||0,monto:+draft.monto,neto:+draft.neto||0,iva:+draft.iva||0,exento:+draft.exento||0,ant:draft.ant||'',items:draft.items||[],nimg:draft._imgs.length,creado:prev?.creado||new Date().toISOString(),editado:prev?new Date().toISOString():'',enviado:'',gh:''});
    if(S.admin&&obj.uid===S.me)obj.enviado=new Date().toISOString();
    S.gastos[id]=obj;save();draft=null;editId=null;toast('Rendición guardada');ghSync(id);location.hash=S.admin?'#mis':'#enviar'}};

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
    let t=tryC(canvas);
    if(!t){const r=document.createElement('canvas');r.width=canvas.height;r.height=canvas.width;const x=r.getContext('2d');x.translate(r.width/2,r.height/2);x.rotate(Math.PI/2);x.drawImage(canvas,-canvas.width/2,-canvas.height/2);t=tryC(r)}
    if(!t||!/<TD>|<RE>/.test(t))return null;
    const tag=n=>(new RegExp(`<${n}>([\\s\\S]*?)</${n}>`).exec(t)||[])[1]?.trim()||'';
    return {rut:tag('RE')?fmtRut(tag('RE')):'',tipo:TD[tag('TD')]||'',folio:tag('F'),fecha:/^\d{4}-\d\d-\d\d$/.test(tag('FE'))?tag('FE'):'',monto:num(tag('MNT')),item1:tag('IT1'),receptor:tag('RSR')}}catch{return null}}
async function takeFile(fl){if(!fl.type.startsWith('image/')){toast('Sube una imagen (JPG o PNG)');return}
  if(draft._imgs.length>=4){toast('Máximo 4 fotos por gasto');return}
  let big;try{const small=await shrink(fl,1100,.65);draft._imgs.push(small.url);big=await shrink(fl,2000,.92);lastView='';render(true)}catch{toast('No se pudo leer la imagen');return}
  const o=()=>$('#ocr');const set=m=>{const el=o();if(el)el.textContent=m};
  const first=draft._imgs.length===1||!draft.monto;let n=0;const fuentes=[];
  set('Buscando el timbre electrónico…');await new Promise(r=>setTimeout(r,30));
  const tb=readTimbre(big.canvas);
  if(tb){for(const k of ['rut','tipo','folio','fecha','monto'])if(tb[k]){draft[k]=tb[k];n++}if(tb.item1&&!draft.items.length)draft.items=[{d:tb.item1,m:0}];fuentes.push('timbre SII')}
  if(window.Tesseract){set('Leyendo el texto del documento… 0%');
    try{const r=await Tesseract.recognize(big.canvas,'spa',{logger:m=>{if(m.status==='recognizing text')set('Leyendo el texto del documento… '+Math.round(m.progress*100)+'%');else if(/loading|initializ/.test(m.status))set('Preparando el lector (la primera vez tarda un poco)…')}});
      if(!draft)return;const txt=r.data.text||'';draft.texto=(draft.texto?draft.texto+'\n\n— foto '+draft._imgs.length+' —\n':'')+txt.trim();
      const v=parseDoc(txt);fuentes.push('texto');
      for(const k of ['tipo','fecha','monto','comercio','rut','folio','giro','dirE','neto','iva','exento','loc'])if(v[k]&&(!draft[k]||(first&&!tb?.[k]))){if(tb?.[k]&&k!=='comercio')continue;draft[k]=v[k];n++}
      if(v.items.length&&(draft.items.length<=1))draft.items=v.items;
      if(v.cat&&!draft.cat){draft.cat=v.cat;n++}
      if(!draft.desc&&draft.items[0])draft.desc=draft.items.slice(0,3).map(i=>i.d).join(', ').slice(0,120)}
    catch{fuentes.push('texto no disponible')}}
  else if(!tb){set('Sin conexión: no se pudo cargar el lector de texto. Completa a mano.');return}
  draft.fuente=n?`Leí ${n} datos (${fuentes.join(' + ')}). Revísalos antes de guardar.`:'No pude leer datos claros. Completa a mano.';
  lastView='';render(true)}
function parseDoc(t){const T=t.replace(/[|]/g,' ').replace(/[“”]/g,'"');const U=T.toUpperCase();const lines=T.split('\n').map(s=>s.replace(/\s+/g,' ').trim()).filter(Boolean);const v={items:[]};
  if(/FACTURA\s+(NO\s+AFECTA|EXENTA)/.test(U))v.tipo='Factura exenta';else if(/FACTURA/.test(U))v.tipo='Factura';else if(/HONORARIO/.test(U))v.tipo='Boleta de honorarios';else if(/BOLETA\s+(NO\s+AFECTA|EXENTA)/.test(U))v.tipo='Boleta exenta';else if(/BOLETA/.test(U))v.tipo='Boleta';else if(/VOUCHER|COMPROBANTE|TICKET/.test(U))v.tipo='Ticket / comprobante';
  const ruts=[...T.matchAll(/(\d{1,2}[.,]?\d{3}[.,]?\d{3}\s?-\s?[\dkK])\b/g)].map(m=>fmtRut(m[1].replace(/[,\s]/g,'')));if(ruts.length)v.rut=ruts[0];
  const fo=U.match(/(?:FOLIO|N[°ºO*]\.?|NRO\.?|NUMERO|NÚMERO)\s*:?\s*(\d{2,10})/);if(fo)v.folio=fo[1];
  const fe=T.match(/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})\b/)||T.match(/\b(\d{1,2})\s+de\s+([a-záéíóú]+)\s+(?:de|del)\s+(\d{4})/i);
  if(fe){let [_,d,m,y]=fe;const MES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];if(isNaN(+m))m=String(MES.indexOf(m.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''))+1);if(y.length===2)y='20'+y;if(+m>=1&&+m<=12&&+d>=1&&+d<=31)v.fecha=y+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0')}
  const amt=s=>{const m=s.match(/\$?\s*-?(\d{1,3}(?:[.,]\d{3})+|\d{2,8})(?![\d.,]*%)/g);return m?m.map(x=>+x.replace(/[^\d]/g,'')).filter(n=>n>0&&n<50000000):[]};
  const lastAmt=(re,excl)=>{for(const l of lines){const u=l.toUpperCase();if(re.test(u)&&!(excl&&excl.test(u))){const ns=amt(l.replace(/\d{1,2}[,.]\d+\s*%|19\s*%/,''));if(ns.length)return ns[ns.length-1]}}return 0};
  const tot=lastAmt(/\bTOTAL\b/,/SUB\s*TOTAL|NETO|IVA|EXENTO|DESCUENTO|ITEMS?|ART[IÍ]CULOS/);v.monto=tot?String(tot):'';
  const ne=lastAmt(/\bNETO\b|MONTO NETO|AFECTO/);if(ne)v.neto=String(ne);
  const iv=lastAmt(/\bI\.?V\.?A\b/,/INCLUIDO/);if(iv)v.iva=String(iv);
  const ex=lastAmt(/EXENTO/);if(ex)v.exento=String(ex);
  if(!v.monto){const all=lines.flatMap(amt);if(all.length)v.monto=String(Math.max(...all))}
  if(!v.iva&&v.neto&&v.monto&&Math.abs(+v.monto-Math.round(+v.neto*1.19))<=2)v.iva=String(+v.monto-+v.neto);
  if(!v.neto&&v.tipo==='Factura'&&v.monto){v.neto=String(Math.round(+v.monto/1.19));v.iva=String(+v.monto-+v.neto)}
  const bad=/BOLETA|FACTURA|R\.?U\.?T|S\.?I\.?I|ELECTR|GIRO|FECHA|DIREC|TELEF|FONO|EMAIL|WWW|HTTP|TIMBRE|VERIFIQUE|RES\.|RESOLUCION|SEÑOR|CLIENTE/i;
  const ri=lines.findIndex(l=>/R\.?\s?U\.?\s?T/i.test(l));
  const cand=lines.slice(0,ri>0?ri+2:8).filter(l=>/[A-Za-zÁÉÍÓÚÑ]{3,}/.test(l)&&!bad.test(l)&&l.length<60&&!/^\$?\s*[\d.,]+$/.test(l));
  const sa=cand.find(l=>/\b(S\.?\s?A\.?|SPA|LTDA|LIMITADA|E\.?I\.?R\.?L|EIRL|CIA)\b/i.test(l))||cand[0];if(sa)v.comercio=sa.replace(/[^\wÁÉÍÓÚÑáéíóúñ.,&\-' ]/g,'').trim();
  const gi=lines.find(l=>/^GIRO/i.test(l));if(gi)v.giro=gi.replace(/^GIRO\s*:?\s*/i,'').slice(0,80);
  const di=lines.find(l=>/^(DIRECCI[OÓ]N|DIR\.|CASA MATRIZ|SUCURSAL)/i.test(l))||lines.find(l=>/\b(AV\.?|AVENIDA|CALLE|PASAJE|RUTA|KM)\b.*\d/i.test(l)&&!bad.test(l));if(di)v.dirE=di.replace(/^(DIRECCI[OÓ]N|DIR\.|CASA MATRIZ|SUCURSAL)\s*:?\s*/i,'').slice(0,90);
  const cm=comunas();if(cm.length){const UU=U.normalize('NFD').replace(/[\u0300-\u036f]/g,'');let best='';for(const c of cm){const cc=c.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');if(cc.length>=4&&new RegExp('\\b'+cc.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b').test(UU)&&cc.length>best.length)best=c}if(best)v.loc=best}
  /* ítems: líneas con texto y un monto al final, antes del total */
  const ti=lines.findIndex(l=>/\b(SUB\s*TOTAL|NETO|TOTAL)\b/i.test(l));
  for(const l of lines.slice(0,ti>0?ti:lines.length)){if(bad.test(l)||/\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}/.test(l)||/FOLIO|^N[°ºO]|NRO|ENERO|FEBRERO|MARZO|ABRIL|MAYO|JUNIO|JULIO|AGOSTO|SEPTIEMBRE|OCTUBRE|NOVIEMBRE|DICIEMBRE|CAJA|CAJERO|VUELTO|EFECTIVO|TARJETA|D[EÉ]BITO|CR[EÉ]DITO/i.test(l))continue;const m=/^(.*?[A-Za-zÁÉÍÓÚÑ]{3,}.*?)\s+\$?\s*(\d{1,3}(?:[.,]\d{3})+|\d{3,7})\s*$/.exec(l);if(m&&m[1].length<70)v.items.push({d:m[1].replace(/^\d+\s*[xX]?\s*/,'').trim(),m:+m[2].replace(/[^\d]/g,'')})}
  v.items=v.items.slice(0,30);
  const K=[['Combustible',/COPEC|SHELL|PETROBRAS|ARAMCO|ENEX|COMBUSTIBLE|BENCINA|DIESEL|PETROLEO|GASOLINA|\bLTS?\b|LITROS/],['Peaje / Pasajes',/PEAJE|AUTOPISTA|RUTA DEL|\bTAG\b|COSTANERA|VESPUCIO|TURBUS|TUR BUS|PULLMAN|LATAM|JETSMART|SKY AIRLINE|PASAJE|BUSES|UBER|CABIFY|DIDI|TAXI/],['Estacionamiento',/ESTACIONAMIENTO|PARKING|PARQUIMETRO|SABA/],['Alojamiento',/HOTEL|HOSTAL|HOSPEDAJE|CABA[ÑN]A|APART|MOTEL/],['Librería',/LIBRER|PAPELER|FOTOCOPIA|IMPRESI|TONER|CUADERNO/],['Alimentación',/RESTAUR|CAFE|CAFÉ|FOOD|SUSHI|PIZZA|ALMUERZO|COMIDA|PANADER|FUENTE DE SODA|COLACI|MENU|MENÚ|BEBIDA|EMPANADA|SANDWICH/]];
  for(const [c,re] of K)if(re.test(U)&&S.cfg.cats.some(x=>x.n===c)){v.cat=c;break}
  return v}
$('#file').onchange=$('#cam').onchange=e=>{const fl=e.target.files[0];e.target.value='';fl&&takeFile(fl)};

let fMis='todas';
function vMis(){const m=mine().filter(([i,g])=>fMis==='todas'||estado(i,g)===fMis);
  return `<h2 style="margin-bottom:14px">Mis rendiciones</h2><div class="fil"><select id="fM" aria-label="Filtrar">${['todas','pendiente','aprobada','rechazada','pagada'].map(x=>`<option value="${x}" ${x===fMis?'selected':''}>${x==='todas'?'Todas':x[0].toUpperCase()+x.slice(1)}</option>`).join('')}</select><a class="btn pri" href="#nueva">+ Rendir gasto</a></div>
  <div class="panel">${m.map(([i,g])=>gRow(i,g)).join('')||'<div class="empty">No hay rendiciones en este estado.</div>'}</div>`}
after.mis=()=>{$('#fM').onchange=e=>{fMis=e.target.value;render()}};

function vFondos(){const list=Object.entries(S.ant).filter(([a,x])=>isAdminView()||x.uid===S.me).sort((a,b)=>(b[1].fecha||'').localeCompare(a[1].fecha||''));
  return `<div class="grid2"><div class="panel"><h3>${isAdminView()?'Anticipos del equipo':'Mis anticipos'}</h3>${list.map(([a,x])=>{const e=antEstado(a),s=antSaldo(a);const pct=s.monto?Math.min(100,s.usado/s.monto*100):0;
    return `<div class="row" style="cursor:default;display:block"><div style="display:flex;justify-content:space-between;gap:10px"><div><b>${esc(x.motivo)}</b><br><small style="color:var(--mut)">${isAdminView()?esc(name(x.uid))+' · ':''}${esc(fdate(x.fecha))}</small> <span class="pill p-${e}">${e[0].toUpperCase()+e.slice(1)}</span></div><div class="am">${money(x.monto)}</div></div>
    ${e==='aprobada'?`<div class="hb" style="margin-top:8px"><div class="t"><span>Rendido ${money(s.usado)}</span><span>${s.saldo>=0?'Saldo por rendir '+money(s.saldo):'Excedido '+money(-s.saldo)}</span></div><div class="tr"><i class="${s.saldo<0?'ov':''}" style="width:${pct}%"></i></div></div>`:''}
    ${isAdminView()&&e==='pendiente'?`<div class="bar" style="margin-top:8px"><button class="btn ok" data-aa="${esc(a)}" data-v="aprobada">Aprobar</button><button class="btn no" data-aa="${esc(a)}" data-v="rechazada">Rechazar</button></div>`:''}</div>`}).join('')||'<div class="empty">Sin anticipos registrados.</div>'}</div>
  <div class="slipw"><form class="slip" id="fA"><h3>${S.admin?'Registrar anticipo propio':'Solicitar anticipo'}</h3><div class="dash"></div><div class="f1"><label for="aM">Monto (CLP)</label><input id="aM" inputmode="numeric" required></div><div class="f1"><label for="aD">Motivo</label><input id="aD" placeholder="Ej. Gira zona sur 3 al 6 de diciembre" required></div><button class="btn pri" style="background:#0b1433;color:var(--y)">Guardar solicitud</button><p style="font-size:13px;color:#6b6f82;margin:10px 0 0">La solicitud viaja con tu próximo envío. Los gastos descontados del anticipo no se reembolsan en nómina.</p></form></div></div>`}
after.fondos=()=>{$('#fA').onsubmit=e=>{e.preventDefault();const m=+$('#aM').value.replace(/[^\d]/g,'');const d=$('#aD').value.trim();if(!m||!d)return;S.ant[uid()]={uid:S.me,uname:S.perfil.nombre,monto:m,motivo:d,fecha:today(),enviado:''};save();toast('Anticipo registrado');render()};
  document.querySelectorAll('[data-aa]').forEach(b=>b.onclick=()=>{decide('a_'+b.dataset.aa,b.dataset.v,'');render()})};
function decide(key,v,com){S.aprob[key]={estado:v,com:com||'',por:S.me,porN:S.perfil.nombre,fecha:new Date().toISOString()};save();toast(v==='aprobada'?'Aprobado':'Rechazado')}

/* ---------- envío y recepción por archivo ---------- */
async function shareFile(obj,fname){const blob=new Blob([JSON.stringify(obj)],{type:'application/json'});const file=new File([blob],fname,{type:'application/json'});
  try{if(navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file],title:'RindeMás',text:'Archivo RindeMás: ábrelo en la app con "Importar archivo".'});return true}}catch(e){if(e.name==='AbortError')return false}
  dl(blob,fname);return true}
function dl(blob,fname){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=fname;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500)}
async function withImgs(entries){const out={};for(const [id,g] of entries){out[id]={...g};if(nImg(g))out[id]._imgs=await getImgs(id,g)}return out}
function vEnviar(){const sinEnv=mine().filter(([i,g])=>!g.enviado&&estado(i,g)==='pendiente');const antSin=Object.entries(S.ant).filter(([,a])=>a.uid===S.me&&!a.enviado);
  const colabs=[...new Set(Object.values(S.gastos).filter(g=>g.uid!==S.me).map(g=>g.uid).concat(Object.values(S.ant).filter(a=>a.uid!==S.me).map(a=>a.uid)))];
  return `<h2 style="margin-bottom:6px">Enviar y recibir</h2><p class="note" style="margin:0 0 16px">RindeMás no usa servidor: los datos viajan como archivo .json por WhatsApp, correo o Drive. Se abren con "Importar archivo".</p>
  <div class="grid2"><div class="panel"><h3>${S.admin?'Mis propias rendiciones':'Enviar a mi aprobador'}</h3><p style="margin:0 0 12px;color:var(--mut)">${sinEnv.length} rendiciones · ${money(sinEnv.reduce((s,[,g])=>s+ +g.monto,0))}${antSin.length?' · '+antSin.length+' anticipos':''} por enviar.</p>
  <div class="bar"><button class="btn pri" id="eSend" ${sinEnv.length||antSin.length?'':'disabled'}>Enviar pendientes</button><button class="btn gh" id="eAll">Reenviar todo</button></div></div>
  <div class="panel"><h3>Recibir</h3><p style="margin:0 0 12px;color:var(--mut)">${S.admin?'Importa los archivos que te mandan tus colaboradores.':'Importa la resolución que te devuelve tu aprobador.'}</p><button class="btn pri" id="eImp">Importar archivo</button></div>
  ${S.admin?`<div class="panel" style="grid-column:1/-1"><h3>Devolver resolución a cada colaborador</h3>${colabs.map(u=>{const gs=Object.entries(S.gastos).filter(([,g])=>g.uid===u);const res=gs.filter(([i,g])=>estado(i,g)!=='pendiente').length;return `<div class="row" style="cursor:default"><div class="tx"><b>${esc(name(u))}</b><small>${gs.length} rendiciones · ${res} resueltas</small></div><button class="btn gh" data-res="${esc(u)}">Enviar</button></div>`}).join('')||'<div class="empty">Aún no importas rendiciones de tu equipo.</div>'}</div>`:''}</div>`}
after.enviar=()=>{
  const send=async all=>{const gs=mine().filter(([i,g])=>all||(!g.enviado&&estado(i,g)==='pendiente'));const as=Object.entries(S.ant).filter(([,a])=>a.uid===S.me&&(all||!a.enviado));
    const pkg={app:'rindemas',tipo:'envio',v:1,de:{id:S.me,nombre:S.perfil.nombre},fecha:new Date().toISOString(),gastos:await withImgs(gs),anticipos:Object.fromEntries(as)};
    const ok=await shareFile(pkg,'rendicion_'+S.perfil.nombre.replace(/\W+/g,'_')+'_'+today()+'.json');
    if(ok){const t=new Date().toISOString();gs.forEach(([i])=>S.gastos[i].enviado=t);as.forEach(([a])=>S.ant[a].enviado=t);save();render();toast('Archivo listo para enviar')}};
  $('#eSend').onclick=()=>send(false);$('#eAll').onclick=()=>send(true);$('#eImp').onclick=()=>$('#imp').click();
  document.querySelectorAll('[data-res]').forEach(b=>b.onclick=async()=>{const u=b.dataset.res;const ids=Object.keys(S.gastos).filter(i=>S.gastos[i].uid===u);const aids=Object.keys(S.ant).filter(a=>S.ant[a].uid===u);
    const ap={};ids.forEach(i=>S.aprob[i]&&(ap[i]=S.aprob[i]));aids.forEach(a=>S.aprob['a_'+a]&&(ap['a_'+a]=S.aprob['a_'+a]));
    const noms={};for(const [n,x] of Object.entries(S.nom)){const mine=(x.ids||[]).filter(i=>ids.includes(i));if(mine.length)noms[n]={fecha:x.fecha,ids:mine,total:mine.reduce((s,i)=>s+ +S.gastos[i].monto,0),por:x.por}}
    await shareFile({app:'rindemas',tipo:'resolucion',v:1,de:{id:S.me,nombre:S.perfil.nombre},para:u,fecha:new Date().toISOString(),aprob:ap,nominas:noms,cfg:S.cfg},'resolucion_'+name(u).replace(/\W+/g,'_')+'_'+today()+'.json')})};
$('#imp').onchange=async e=>{const files=[...e.target.files];e.target.value='';let g=0,a=0,r=0;
  for(const f of files){let p;try{p=JSON.parse(await f.text())}catch{toast('Archivo no válido: '+f.name);continue}
    if(p.app!=='rindemas'){toast('No es un archivo de RindeMás');continue}
    if(p.tipo==='respaldo'){if(!p.perfil){toast('Respaldo incompleto');continue}Object.assign(S,{perfil:p.perfil,gastos:p.gastos||{},aprob:p.aprob||{},ant:p.ant||{},nom:p.nom||{},cfg:p.cfg&&p.cfg.cats?.every(c=>c.col)?p.cfg:DEFCFG,names:p.names||{},visitas:p.visitas||{},xcfg:p.xcfg||{}});for(const [i,d] of Object.entries(p.imgs||{}))await imgPut(i,d);boot();save();toast('Respaldo restaurado');location.hash='#inicio';render(true);return}
    if(p.tipo==='envio'){if(p.de?.id===S.me){toast('Ese archivo es tuyo');continue}S.names[p.de.id]=p.de.nombre;
      for(const [id,x] of Object.entries(p.gastos||{})){if(typeof x!=='object')continue;const {_imgs,...rest}=x;const ims=(Array.isArray(_imgs)?_imgs:[]).filter(u=>typeof u==='string'&&/^data:image\//.test(u));await setImgs(id,ims,nImg(S.gastos[id]||{}));S.gastos[id]={...rest,nimg:ims.length,uid:p.de.id,uname:p.de.nombre};g++}
      for(const [id,x] of Object.entries(p.anticipos||{})){if(typeof x==='object'){S.ant[id]={...x,uid:p.de.id,uname:p.de.nombre};a++}}}
    else if(p.tipo==='resolucion'){if(p.para&&p.para!==S.me){toast('Esta resolución es para otra persona');continue}if(p.de)S.names[p.de.id]=p.de.nombre;
      for(const [k,x] of Object.entries(p.aprob||{}))if(typeof x==='object'){S.aprob[k]=x;r++}
      for(const [k,x] of Object.entries(p.nominas||{}))if(typeof x==='object')S.nom[k]=x;
      if(p.cfg&&Array.isArray(p.cfg.cats)&&p.cfg.cats.every(c=>c.col))S.cfg=p.cfg}}
  save();lastView='';render(true);if(g||a||r)toast(g||a?`Importadas ${g} rendiciones y ${a} anticipos`:`Actualizadas ${r} resoluciones`)};

let fA={who:'',cc:'',alerta:false};
const porAprobar=()=>Object.entries(S.gastos).filter(([i,g])=>estado(i,g)==='pendiente'&&(g.uid!==S.me||S.admin));
function vAprobar(){let p=porAprobar();const whos=[...new Set(p.map(([,g])=>g.uid))];
  if(fA.who)p=p.filter(([,g])=>g.uid===fA.who);if(fA.cc)p=p.filter(([,g])=>g.cc===fA.cc);if(fA.alerta)p=p.filter(([i,g])=>alertas(i,g).length);
  const clean=p.filter(([i,g])=>!alertas(i,g).length);
  return `<h2 style="margin-bottom:14px">Por aprobar</h2><div class="fil"><select id="aW" aria-label="Colaborador"><option value="">Todos</option>${whos.map(w=>`<option value="${esc(w)}" ${w===fA.who?'selected':''}>${esc(name(w))}</option>`).join('')}</select><select id="aC" aria-label="Centro de costo"><option value="">Todo centro de costo</option>${S.cfg.ccs.map(c=>`<option ${c===fA.cc?'selected':''}>${esc(c)}</option>`).join('')}</select><label class="chk"><input type="checkbox" id="aL" ${fA.alerta?'checked':''}>Solo con alertas</label>
  <button class="btn ok" id="aAll" ${clean.length?'':'disabled'}>Aprobar ${clean.length} sin alertas</button></div>
  <div class="panel">${p.sort((a,b)=>alertas(b[0],b[1]).length-alertas(a[0],a[1]).length).map(([i,g])=>gRow(i,g,1)).join('')||'<div class="empty">Todo al día. Importa rendiciones nuevas en "Enviar / recibir".</div>'}</div>
  <p class="note">Las rendiciones con alertas aparecen primero. Al terminar, devuelve la resolución a cada colaborador desde "Enviar / recibir".</p>`}
after.aprobar=()=>{$('#aW').onchange=e=>{fA.who=e.target.value;render()};$('#aC').onchange=e=>{fA.cc=e.target.value;render()};$('#aL').onchange=e=>{fA.alerta=e.target.checked;render()};
  $('#aAll').onclick=()=>{const p=porAprobar().filter(([i,g])=>!alertas(i,g).length&&(!fA.who||g.uid===fA.who)&&(!fA.cc||g.cc===fA.cc));const t=new Date().toISOString();p.forEach(([i])=>S.aprob[i]={estado:'aprobada',com:'Aprobación masiva',por:S.me,porN:S.perfil.nombre,fecha:t});save();toast(p.length+' aprobadas');render()}};

let sel={};
function vNomina(){const ok=Object.entries(S.gastos).filter(([i,g])=>estado(i,g)==='aprobada'&&!g.ant);const by={};for(const [i,g] of ok)(by[g.uid]=by[g.uid]||[]).push([i,g]);
  const ids=Object.keys(by);ids.forEach(u=>{if(sel[u]===undefined)sel[u]=true});const tot=ids.filter(u=>sel[u]).reduce((s,u)=>s+by[u].reduce((a,[,g])=>a+ +g.monto,0),0);
  const hist=Object.entries(S.nom).sort((a,b)=>(b[1].fecha||'').localeCompare(a[1].fecha||''));
  return `<div class="hero"><div class="big"><div class="lbl">Total seleccionado para reembolso</div><div class="fig1">${money(tot)}</div><div class="bar"><button class="btn pri" id="nG" ${tot?'':'disabled'}>Generar nómina y marcar pagado</button></div><p class="note" style="margin:10px 0 0">Descarga dos CSV: total por colaborador para el banco y detalle contable por documento para el ERP.</p></div>
  <div class="panel"><h3>Nóminas anteriores</h3>${hist.map(([n,x])=>`<div class="row" style="cursor:default"><div class="tx"><b>${esc(fdate((x.fecha||'').slice(0,10)))} · ${(x.ids||[]).length} gastos</b><small>${esc(name(x.por))}</small></div><div class="am">${money(x.total)}</div><button class="btn gh" data-csv="${esc(n)}" style="min-height:38px">CSV</button></div>`).join('')||'<div class="empty">Aún no hay nóminas.</div>'}</div></div>
  <div class="panel"><h3>Aprobado pendiente de pago</h3>${ids.length?`<table class="stack"><thead><tr><th></th><th>Colaborador</th><th class="n">Gastos</th><th class="n">Monto</th></tr></thead><tbody>${ids.map(u=>`<tr><td><label class="chk"><input type="checkbox" data-u="${esc(u)}" ${sel[u]?'checked':''} aria-label="Incluir"></label></td><td>${esc(name(u))}</td><td class="n">${by[u].length}</td><td class="n">${money(by[u].reduce((a,[,g])=>a+ +g.monto,0))}</td></tr>`).join('')}</tbody></table>`:'<div class="empty">No hay gastos aprobados por pagar.</div>'}</div>`}
after.nomina=()=>{document.querySelectorAll('[data-u]').forEach(c=>c.onchange=()=>{sel[c.dataset.u]=c.checked;render()});
  $('#nG')&&($('#nG').onclick=()=>{const ok=Object.entries(S.gastos).filter(([i,g])=>estado(i,g)==='aprobada'&&!g.ant&&sel[g.uid]);const n={fecha:new Date().toISOString(),ids:ok.map(([i])=>i),total:ok.reduce((s,[,g])=>s+ +g.monto,0),por:S.me};S.nom[uid()]=n;save();toast('Nómina generada');dlCsv(n);render()});
  document.querySelectorAll('[data-csv]').forEach(b=>b.onclick=()=>dlCsv(S.nom[b.dataset.csv]))};
const csvq=v=>{v=String(v??'');return /[;"\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
function dlCsv(n){if(!n)return;const rows=(n.ids||[]).map(i=>[i,S.gastos[i]]).filter(x=>x[1]);const by={};rows.forEach(([,g])=>by[g.uid]=(by[g.uid]||0)+ +g.monto);
  const pago=['Colaborador;Monto'].concat(Object.entries(by).map(([u,m])=>csvq(name(u))+';'+m)).join('\r\n');
  const cont=['Fecha;Tipo;RUT emisor;Folio;Comercio;Cuenta (categoría);Centro de costo;Neto;IVA;Total;Colaborador;Motivo'].concat(rows.map(([,g])=>{const fac=g.tipo==='Factura';const neto=g.neto||(fac?Math.round(g.monto/1.19):g.monto);const iva=g.iva||(fac?g.monto-neto:0);return [fdate(g.fecha),g.tipo,g.rut,g.folio,g.comercio,g.cat,g.cc,neto,iva,g.monto,name(g.uid),g.desc].map(csvq).join(';')})).join('\r\n');
  const f=(n.fecha||'').slice(0,10);dl(new Blob(['﻿'+pago],{type:'text/csv'}),'nomina_pago_'+f+'.csv');setTimeout(()=>dl(new Blob(['﻿'+cont],{type:'text/csv'}),'contable_rendiciones_'+f+'.csv'),700)}

let rMes='';
function vReportes(){const all=Object.entries(S.gastos).filter(([i,g])=>estado(i,g)!=='rechazada');const meses=[...new Set(all.map(([,g])=>(g.fecha||'').slice(0,7)))].sort().reverse();
  const f=all.filter(([,g])=>!rMes||(g.fecha||'').startsWith(rMes));const tot=f.reduce((s,[,g])=>s+ +g.monto,0);
  const grp=k=>{const m={};f.forEach(([,g])=>{const key=k(g);m[key]=(m[key]||0)+ +g.monto});return Object.entries(m).sort((a,b)=>b[1]-a[1])};
  const bars=arr=>{const mx=Math.max(1,...arr.map(x=>x[1]));return arr.map(([k,v])=>`<div class="hb"><div class="t"><span>${esc(k)}</span><span>${money(v)}</span></div><div class="tr"><i style="width:${v/mx*100}%"></i></div></div>`).join('')||'<div class="empty">Sin datos.</div>'};
  const fuera=f.filter(([i,g])=>alertas(i,g).some(a=>a.startsWith('Sobre'))).length;
  return `<h2 style="margin-bottom:14px">Reportes de gasto</h2><div class="fil"><select id="rM" aria-label="Mes"><option value="">Todo el período</option>${meses.map(m=>`<option value="${m}" ${m===rMes?'selected':''}>${m.split('-').reverse().join('/')}</option>`).join('')}</select></div>
  <div class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr));margin-bottom:20px"><div class="kpi"><div class="v">${money(tot)}</div><div class="l">Gasto rendido</div></div><div class="kpi"><div class="v">${f.length}</div><div class="l">Documentos</div></div><div class="kpi"><div class="v">${money(f.length?tot/f.length:0)}</div><div class="l">Ticket promedio</div></div><div class="kpi"><div class="v">${fuera}</div><div class="l">Fuera de política</div></div></div>
  <div class="grid2"><div class="panel"><h3>Por categoría</h3>${bars(grp(g=>g.cat))}</div><div class="panel"><h3>Por colaborador</h3>${bars(grp(g=>name(g.uid)))}</div><div class="panel"><h3>Por centro de costo</h3>${bars(grp(g=>g.cc||'Sin CC'))}</div><div class="panel"><h3>Por mes</h3>${bars(Object.entries(all.reduce((m,[,g])=>{const k=(g.fecha||'').slice(0,7);m[k]=(m[k]||0)+ +g.monto;return m},{})).sort().reverse().map(([k,v])=>[k.split('-').reverse().join('/'),v]))}</div></div>`}
after.reportes=()=>{$('#rM').onchange=e=>{rMes=e.target.value;render()}};

function vPoliticas(){const c=S.cfg;
  return `<h2 style="margin-bottom:6px">Políticas de gasto</h2><p class="note" style="margin:0 0 16px">Tope por documento en cada categoría. Lo que pase el tope se marca para revisión. Las políticas viajan a tus colaboradores con cada resolución.</p>
  <form id="fP"><div class="grid2"><div class="panel tbl"><h3>Categorías y topes</h3><table><thead><tr><th>Categoría</th><th class="n">Tope (CLP)</th><th></th></tr></thead><tbody>${c.cats.map((x,i)=>`<tr><td><input value="${esc(x.n)}" data-cn="${i}" aria-label="Categoría" readonly style="opacity:.8"></td><td><input value="${esc(x.lim)}" data-cl="${i}" inputmode="numeric" aria-label="Tope" style="text-align:right"></td><td class="note">Col. ${esc(x.col)}</td></tr>`).join('')}</tbody></table><p class="note">Las categorías corresponden a las columnas de la hoja Matriz Detalle; solo se editan los topes.</p></div>
  <div class="panel tbl"><h3>Centros de costo</h3><label class="note" for="pCC">Uno por línea</label><textarea id="pCC" style="width:100%;min-height:150px;font:16px 'Red Hat Text';padding:10px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--ink)">${esc(c.ccs.join('\n'))}</textarea>
  <h3 style="margin:16px 0 8px">Antigüedad máxima</h3><label class="note" for="pD">Días desde la fecha del documento</label><input id="pD" value="${esc(c.dias||60)}" inputmode="numeric"></div></div>
  <div class="bar" style="margin-top:16px"><button class="btn pri">Guardar políticas</button></div></form>`}
after.politicas=()=>{const read=()=>({cats:[...document.querySelectorAll('[data-cn]')].map(i=>({n:i.value.trim(),col:S.cfg.cats[+i.dataset.cn].col,lim:+(document.querySelector(`[data-cl="${i.dataset.cn}"]`).value.replace(/[^\d]/g,''))||0})).filter(x=>x.n),ccs:$('#pCC').value.split('\n').map(s=>s.trim()).filter(Boolean),dias:+$('#pD').value||60});
  $('#fP').onsubmit=e=>{e.preventDefault();S.cfg=read();save();toast('Políticas guardadas')}};

function vPerfil(){const n=Object.keys(S.gastos).length,p=S.perfil,G=S.gh;const pend=mine().filter(([,g])=>g.gh!=='ok').length;
  const inp=(id,l,v,ex='')=>`<div><label for="${id}">${l}</label><input id="${id}" value="${esc(v||'')}" ${ex}></div>`;
  return `<div class="slipw"><form class="slip" id="fPf"><h2>Mi perfil</h2><div class="dash"></div>
  <div class="f2">${inp('pN','Nombre completo',p.nombre,'required')}${inp('pRut','RUT',p.rut)}</div>
  <div class="f2">${inp('pCta','Cuenta corriente N°',p.cuenta,'inputmode="numeric"')}${inp('pBco','Banco',p.banco)}</div>
  <div class="f2">${inp('pSuc','Sucursal',p.sucursal)}<div><label for="pR">Rol</label><select id="pR"><option value="colaborador" ${p.rol==='colaborador'?'selected':''}>Colaborador</option><option value="aprobador" ${p.rol==='aprobador'?'selected':''}>Aprobador</option></select></div></div>
  <p style="font-size:13px;color:#6b6f82;margin:0 0 12px">Estos datos van a la hoja Matriz del Excel y quedan solo en este teléfono.</p>
  <button class="btn" style="background:#0b1433;color:var(--y)">Guardar</button>
  <div class="dash"></div><h3>Guardar cada gasto en GitHub</h3><p style="color:#4a4f66;font-size:14px;margin:6px 0 10px">Cada gasto se sube como archivo (datos + fotos) a un repositorio de datos, y la planilla Excel también. Usa un repositorio <b>privado</b>, distinto del de la app, porque las boletas tienen datos personales.</p>
  <div class="f2">${inp('gRepo','Repositorio (usuario/nombre)',G.repo,'placeholder="Ekthor22/rindemas-datos" autocapitalize="off"')}${inp('gBr','Rama',G.branch||'main','autocapitalize="off"')}</div>
  <div class="f1"><label for="gTok">Token de acceso (fine-grained, permiso Contents: read and write)</label><input id="gTok" type="password" value="${esc(G.token||'')}" autocomplete="off" placeholder="github_pat_…"></div>
  <div class="bar"><button type="button" class="btn gh" id="gTest" style="color:var(--pink);border-color:#cfc9b8">Probar conexión</button><button type="button" class="btn gh" id="gSyncAll" style="color:var(--pink);border-color:#cfc9b8" ${ghOn()&&pend?'':'disabled'}>Subir pendientes (${pend})</button><button type="button" class="btn gh" id="gRest" style="color:var(--pink);border-color:#cfc9b8" ${ghOn()?'':'disabled'}>Recuperar desde GitHub</button></div>
  <div id="gMsg" style="font-size:14px;margin-top:8px;color:#3b4fd8;font-weight:600"></div>
  <div class="dash"></div><h3>Respaldo en archivo</h3><p style="color:#4a4f66;font-size:14px;margin:6px 0 10px">Todo está en este teléfono (${n} rendiciones). Exporta un respaldo antes de cambiar de teléfono o borrar datos del navegador.</p><div class="bar"><button type="button" class="btn gh" id="bExp" style="color:var(--pink);border-color:#cfc9b8">Exportar respaldo</button><button type="button" class="btn gh" id="bRes" style="color:var(--pink);border-color:#cfc9b8">Restaurar</button></div></form></div>`}
after.perfil=()=>{const rdG=()=>{S.gh={repo:$('#gRepo').value.trim().replace(/^https:\/\/github\.com\//,'').replace(/\/$/,''),branch:$('#gBr').value.trim()||'main',token:$('#gTok').value.trim()}};
  $('#fPf').onsubmit=e=>{e.preventDefault();const p=S.perfil;p.nombre=$('#pN').value.trim()||p.nombre;p.rut=$('#pRut').value.trim();p.cuenta=$('#pCta').value.trim();p.banco=$('#pBco').value.trim();p.sucursal=$('#pSuc').value.trim();p.rol=$('#pR').value;rdG();boot();if(S.admin)S.mode='admin';save();lastView='';render(true);toast('Perfil guardado')};
  const msg=m=>{const el=$('#gMsg');if(el)el.textContent=m};
  $('#gTest').onclick=async()=>{rdG();save();if(!ghOn()){msg('Completa repositorio y token.');return}msg('Conectando…');
    try{const r=await ghApi('');if(!r.ok){msg(r.status===404?'No encuentro el repositorio, o el token no tiene acceso a él.':r.status===401?'Token inválido o vencido.':'GitHub respondió '+r.status);return}const j=await r.json();
      msg(!j.permissions?.push?'El token no tiene permiso de escritura en este repositorio.':j.private?'Conectado a '+j.full_name+' (privado). Listo.':'Conectado a '+j.full_name+', pero es PÚBLICO: cualquiera verá tus boletas. Hazlo privado en Settings.');lastView='';setTimeout(()=>{render(true);msg('')},4000)}catch{msg('Sin conexión con GitHub.')}};
  $('#gSyncAll').onclick=()=>{const ids=mine().filter(([,g])=>g.gh!=='ok').map(([i])=>i);ids.forEach(ghSync);msg('Subiendo '+ids.length+' gastos…')};
  $('#gRest').onclick=async()=>{msg('Buscando gastos en GitHub…');try{const n=await ghRestore();msg(n?'Recuperados '+n+' gastos.':'No hay gastos nuevos que recuperar.')}catch(e){msg(e.message)}};
  $('#bRes').onclick=()=>$('#imp').click();
  $('#bExp').onclick=async()=>{const imgs={};for(const [i,g] of Object.entries(S.gastos))for(let k=0;k<nImg(g);k++){const d=await imgGet(i+'_'+k);if(d)imgs[i+'_'+k]=d}
    await shareFile({app:'rindemas',tipo:'respaldo',v:2,fecha:new Date().toISOString(),perfil:S.perfil,gastos:S.gastos,aprob:S.aprob,ant:S.ant,nom:S.nom,cfg:S.cfg,names:S.names,visitas:S.visitas,xcfg:S.xcfg,imgs},'respaldo_rindemas_'+today()+'.json')}};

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
  <div class="grid2"><div class="panel"><h3>Clientes de la comuna</h3>
  <div class="fil" style="margin-top:10px"><input id="vCom" list="dlCom2" placeholder="Comuna" value="${esc(vst.com)}" aria-label="Comuna" style="flex:1 1 160px"><input type="date" id="vF" value="${esc(vst.fecha)}" aria-label="Fecha de visita"><input id="vQ" placeholder="Buscar cliente" value="${esc(vst.q)}" aria-label="Buscar" style="flex:1 1 140px"><label class="chk"><input type="checkbox" id="vD" ${vst.deuda?'checked':''}>Solo deuda vencida</label></div>
  <datalist id="dlCom2">${comunas().map(c=>`<option value="${esc(c)}">`).join('')}</datalist>
  ${!vst.com?'<div class="empty">Escribe o elige una comuna.</div>':!COB&&vst.deuda?'<div class="empty">Carga la cobranza para ver la deuda vencida, o desmarca "Solo deuda vencida".</div>':cl.length?`<p class="note" style="margin:0 0 8px">${cl.length} clientes · deuda vencida ${money(totCom)}</p>`+cl.slice(0,150).map(c=>{const d=dm[c[0]];const inP=enPlan.has(c[0]||c[3]);return `<div class="row" style="cursor:default"><div class="tx"><b>${esc(c[2]&&c[2]!==c[1]?c[2]:c[1])}</b><small>${esc(c[3])} · ${esc(c[6]||c[5]||'')}${c[7]?' · '+esc(c[7]):''}</small>${d?`<div><span class="al" style="color:${d.venc?'#ffb4a6':'var(--mut)'}">Vencido ${money(d.venc)}${d.docs?' · '+d.docs+' doc · '+d.dias+' días':''}</span> <span class="note">Saldo total ${money(d.total)}</span></div>`:''}</div><button class="btn ${inP?'gh':'pri'}" data-addv="${esc(c[0]||c[3])}" ${inP?'disabled':''} style="min-height:40px">${inP?'En plan':'Agregar'}</button></div>`}).join(''):'<div class="empty">Sin clientes que coincidan en esta comuna.</div>'}
  <details style="margin-top:12px"><summary style="cursor:pointer;font-weight:600">Agregar cliente a mano</summary><form id="fVM" class="fil" style="margin-top:10px"><input id="mR" placeholder="Razón social" required style="flex:1 1 180px"><input id="mRut" placeholder="RUT" style="flex:0 1 130px"><input id="mD" placeholder="Deuda vencida $" inputmode="numeric" style="flex:0 1 140px"><button class="btn pri">Agregar</button></form></details></div>
  <div class="panel"><h3>Visitas planificadas (${plan.length})</h3>${plan.map(([id,v])=>`<div class="vis"><div style="display:flex;justify-content:space-between;gap:8px"><div><b>${esc(v.razon)}</b><br><small class="note">${esc(fdate(v.fecha))} · ${esc(v.comuna)} · ${esc(v.rut)}${v.vend?' · '+esc(v.vend):''}</small></div><button class="btn gh" data-delv="${esc(id)}" aria-label="Quitar visita" style="min-height:38px">✕</button></div>
    <div class="f2 vf"><label>Objetivo<select data-v="${esc(id)}" data-k="obj">${OBJ.map(x=>`<option ${x===v.obj?'selected':''}>${esc(x)}</option>`).join('')}</select></label><label>Deuda vencida ($)<input data-v="${esc(id)}" data-k="deuda" value="${esc(v.deuda||0)}" inputmode="numeric"></label></div>
    <div class="f2 vf"><label>Acciones / observaciones<input data-v="${esc(id)}" data-k="acc" value="${esc(v.acc||'')}"></label><label>Resultado / seguimiento<input data-v="${esc(id)}" data-k="res" value="${esc(v.res||'')}"></label></div></div>`).join('')||'<div class="empty">Aún no agregas visitas.</div>'}</div></div>`}
after.visitas=()=>{bindFuentes();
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
  return mine().filter(([i,g])=>g.fecha>=x.desde&&g.fecha<=x.hasta&&estado(i,g)!=='rechazada').map(([,g])=>g).sort((a,b)=>(ord[a.cat]??9)-(ord[b.cat]??9)||a.fecha.localeCompare(b.fecha))}
function vPlanilla(){const x=periodo();const gs=gastosPeriodo();const vs=Object.values(S.visitas).filter(v=>v.fecha>=x.desde&&v.fecha<=x.hasta);
  const by=S.cfg.cats.map(c=>[c.n,gs.filter(g=>g.cat===c.n).reduce((s,g)=>s+ +g.monto,0)]);const tot=gs.reduce((s,g)=>s+ +g.monto,0);const mx=Math.max(1,...by.map(b=>b[1]));
  const falta=['nombre','cuenta','banco'].filter(k=>!S.perfil[k]);
  return `<h2 style="margin-bottom:6px">Planilla Excel de rendición</h2><p class="note" style="margin:0 0 14px">Genera el Excel completo: <b>Matriz Detalle</b> (tus gastos por categoría), <b>Detalle</b> (plan de visitas), <b>Matriz</b> (resumen) más las hojas CARTERA y COBRANZA.</p>
  ${fuentesHtml()}
  <div class="grid2"><form class="panel" id="fX"><h3>Período y vehículo</h3>
  <div class="f2 vf" style="margin-top:10px"><label>Desde<input type="date" id="xD" value="${esc(x.desde)}"></label><label>Hasta<input type="date" id="xH" value="${esc(x.hasta)}"></label></div>
  <div class="f2 vf"><label>Patente<input id="xP" value="${esc(x.patente||'')}" autocapitalize="characters"></label><label>N° orden<input id="xO" value="${esc(x.orden||'')}"></label></div>
  <div class="f2 vf"><label>Km inicial<input id="xKi" value="${esc(x.kmi||'')}" inputmode="numeric"></label><label>Km final<input id="xKf" value="${esc(x.kmf||'')}" inputmode="numeric"></label></div>
  <div class="f1 vf"><label>Monto depositado por Vector (anticipo)<input id="xDep" value="${esc(x.deposito||'')}" inputmode="numeric"></label></div>
  ${falta.length?`<div class="warn" style="margin-top:6px">Completa en <a href="#perfil">Mi perfil</a>: ${falta.map(k=>({nombre:'nombre',cuenta:'cuenta corriente',banco:'banco'}[k])).join(', ')}.</div>`:''}
  ${gs.length>31?`<div class="warn" style="margin-top:6px">La hoja Matriz Detalle tiene 31 filas y el período tiene ${gs.length} gastos: acorta el período.</div>`:''}
  <div class="bar" style="margin-top:14px"><button class="btn pri" id="xGen" ${gs.length>31?'disabled':''}>Generar Excel</button>${ghOn()?`<label class="chk"><input type="checkbox" id="xGh" checked>Guardar copia en GitHub</label>`:''}</div>
  <div id="xOut" class="bar" style="margin-top:10px"></div></form>
  <div class="panel"><h3>${gs.length} gastos · ${money(tot)}</h3><div style="margin-top:10px">${by.map(([n,v])=>`<div class="hb"><div class="t"><span>${esc(n)}</span><span>${money(v)}</span></div><div class="tr"><i style="width:${v/mx*100}%"></i></div></div>`).join('')}</div>
  <p class="note">Saldo a reembolsar: <b>${money(tot-(+x.deposito||0))}</b> · ${vs.length} visitas en el período.</p></div></div>`}
after.planilla=()=>{bindFuentes();const x=S.xcfg;
  const rd=()=>{x.desde=$('#xD').value;x.hasta=$('#xH').value;x.patente=$('#xP').value.trim().toUpperCase();x.orden=$('#xO').value.trim();x.kmi=num($('#xKi').value);x.kmf=num($('#xKf').value);x.deposito=num($('#xDep').value);save()};
  ['#xD','#xH','#xDep'].forEach(s=>$(s).onchange=()=>{rd();lastView='';render(true)});['#xP','#xO','#xKi','#xKf'].forEach(s=>$(s).onchange=rd);
  $('#fX').onsubmit=async e=>{e.preventDefault();rd();const b=$('#xGen');b.disabled=true;b.textContent='Generando…';
    try{if(!window.XL||!window.JSZip)throw new Error('Necesitas conexión la primera vez para cargar el generador de Excel');
      const tpl=await (await fetch('plantilla.xlsx')).arrayBuffer();const corte=today();
      const gs=gastosPeriodo().map(g=>({fecha:g.fecha,loc:[g.comercio,g.loc].filter(Boolean).join(' - '),col:(S.cfg.cats.find(c=>c.n===g.cat)||{col:'I'}).col,monto:+g.monto}));
      const vs=Object.values(S.visitas).filter(v=>v.fecha>=x.desde&&v.fecha<=x.hasta).sort((a,b)=>a.fecha.localeCompare(b.fecha));
      const full=await fileGet('cartera_full');const cartera=full||(CART?{header:['Código','Razón social','Nombre','Rut','Comuna','Ciudad','Dirección','Vendedor','Condición de venta'],rows:CART.clientes}:null);
      const cob=COB?{header:['Código Cliente','Razón Social','Teléfono','Tipo Dcto.','Número','Fecha Emisión','Fecha Vencimiento','Monto Original','Saldo','Nombre Vendedor','Status','Días vencido'],rows:COB.docs.map(d=>{const v=d[2]<corte&&d[1]>0;return [d[0],d[4],d[9]||'',d[6],d[3],fdate(d[7]),fdate(d[2]),d[8],d[1],d[5],d[1]<=0?'SIN SALDO':v?'VENCIDO':'POR VENCER',v?Math.round((new Date(corte)-new Date(d[2]))/864e5):0]})}:null;
      const p=S.perfil;const blob=await XL.generate({template:tpl,desde:x.desde,hasta:x.hasta,emision:corte,nombre:p.nombre,rut:p.rut,cuenta:p.cuenta,sucursal:p.sucursal,banco:p.banco,patente:x.patente,kmi:x.kmi,kmf:x.kmf,orden:x.orden,deposito:x.deposito,gastos:gs,visitas:vs,cartera,cob});
      const fname=`Rendicion_${slug(p.nombre)}_${x.desde}_${x.hasta}.xlsx`;lastXlsx={blob,fname};
      $('#xOut').innerHTML=`<button type="button" class="btn ok" id="xDl">Descargar ${esc(fname)}</button>${navigator.canShare?'<button type="button" class="btn gh" id="xSh">Compartir</button>':''}`;
      $('#xDl').onclick=()=>dl(lastXlsx.blob,lastXlsx.fname);
      $('#xSh')&&($('#xSh').onclick=async()=>{const f=new File([lastXlsx.blob],lastXlsx.fname,{type:lastXlsx.blob.type});try{if(navigator.canShare({files:[f]}))await navigator.share({files:[f],title:lastXlsx.fname});else dl(lastXlsx.blob,lastXlsx.fname)}catch{}});
      dl(blob,fname);toast('Excel generado');
      if(ghOn()&&$('#xGh')?.checked){try{await ghPut('planillas/'+slug(p.nombre)+'/'+fname,await blobB64(blob),'Planilla '+fname);toast('Excel guardado en GitHub')}catch(err){toast('No se pudo guardar en GitHub: '+err.message)}}}
    catch(err){toast(err.message||'No se pudo generar el Excel')}
    b.disabled=false;b.textContent='Generar Excel'}};

/* ---------- respaldo en GitHub (repositorio de datos) ---------- */
const ghOn=()=>!!(S.gh.repo&&S.gh.token);
const slug=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^\w]+/g,'_').replace(/^_+|_+$/g,'')||'usuario';
const encP=p=>p.split('/').map(encodeURIComponent).join('/');
const ghApi=(path,opt={})=>fetch(`https://api.github.com/repos/${S.gh.repo}/${path}`,{...opt,headers:{Authorization:'Bearer '+S.gh.token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(opt.headers||{})}});
const br=()=>S.gh.branch||'main';
async function ghSha(p){const r=await ghApi('contents/'+encP(p)+'?ref='+encodeURIComponent(br()));if(r.status===404)return null;if(!r.ok)throw new Error('GitHub '+r.status);return (await r.json()).sha}
async function ghPut(p,b64,msg){const sha=await ghSha(p);const r=await ghApi('contents/'+encP(p),{method:'PUT',body:JSON.stringify({message:msg,content:b64,branch:br(),...(sha?{sha}:{})})});if(!r.ok)throw new Error('GitHub '+r.status+' '+((await r.json().catch(()=>({}))).message||''))}
async function ghDel(p,msg){const sha=await ghSha(p);if(!sha)return;await ghApi('contents/'+encP(p),{method:'DELETE',body:JSON.stringify({message:msg,sha,branch:br()})})}
const b64u=s=>{const by=new TextEncoder().encode(s);let bin='';for(let i=0;i<by.length;i+=0x8000)bin+=String.fromCharCode.apply(null,by.subarray(i,i+0x8000));return btoa(bin)};
const blobB64=b=>new Promise(r=>{const f=new FileReader();f.onload=()=>r(String(f.result).split(',')[1]);f.readAsDataURL(b)});
const gPath=(id,g)=>`gastos/${slug(S.perfil.nombre)}/${(g.fecha||'').slice(0,7)}/${g.fecha}_${id}`;
let ghQ=Promise.resolve();
function ghSync(id){if(!ghOn())return;const g=S.gastos[id];if(g&&g.uid===S.me){g.gh='pend';save()}ghQ=ghQ.then(()=>ghSyncOne(id)).catch(()=>{})}
async function ghSyncOne(id){const g=S.gastos[id];if(!g||g.uid!==S.me)return;
  try{const base=gPath(id,g);if(g.ghPath&&g.ghPath!==base)await ghRemove(g.ghPath,g.ghN||0);
    const imgs=await getImgs(id,g);for(let i=0;i<imgs.length;i++)await ghPut(`${base}_foto${i+1}.jpg`,imgs[i].split(',')[1],`Foto ${i+1}: ${g.comercio} ${g.fecha}`);
    for(let i=imgs.length;i<(g.ghPath===base?g.ghN||0:0);i++)await ghDel(`${base}_foto${i+1}.jpg`,'Quitar foto');
    const {gh,ghPath,ghN,...data}=g;await ghPut(base+'.json',b64u(JSON.stringify({id,...data},null,1)),`Gasto ${g.fecha} · ${g.cat} · ${g.comercio} · $${g.monto}`);
    Object.assign(S.gastos[id]||{},{gh:'ok',ghPath:base,ghN:imgs.length})}
  catch(e){if(S.gastos[id])S.gastos[id].gh='err';toast('GitHub: '+(e.message||'error'))}
  save();if(cur()!=='nueva'){lastView='';render(true)}}
async function ghRemove(base,n){await ghDel(base+'.json','Eliminar gasto');for(let i=0;i<n;i++)await ghDel(`${base}_foto${i+1}.jpg`,'Eliminar foto')}
function ghDelete(id,g){if(!ghOn()||!g.ghPath)return;ghQ=ghQ.then(()=>ghRemove(g.ghPath,g.ghN||0)).catch(()=>{})}
async function ghRestore(){const r=await ghApi('git/trees/'+encodeURIComponent(br())+'?recursive=1');if(!r.ok)throw new Error('GitHub '+r.status);const tree=(await r.json()).tree||[];
  const pre='gastos/'+slug(S.perfil.nombre)+'/';const js=tree.filter(t=>t.path.startsWith(pre)&&t.path.endsWith('.json'));let n=0;
  const raw=p=>ghApi('contents/'+encP(p)+'?ref='+encodeURIComponent(br()),{headers:{Accept:'application/vnd.github.raw+json'}});
  for(const t of js){try{const g=await (await raw(t.path)).json();if(!g.id||S.gastos[g.id])continue;const base=t.path.slice(0,-5);const ims=[];
    for(let i=0;i<(g.nimg||0);i++){const b=await (await raw(`${base}_foto${i+1}.jpg`)).blob();ims.push('data:image/jpeg;base64,'+await blobB64(b))}
    await setImgs(g.id,ims,0);const {id,...rest}=g;S.gastos[id]={...rest,uid:S.me,nimg:ims.length,gh:'ok',ghPath:base,ghN:ims.length};n++}catch{}}
  save();return n}

/* ---------- detalle ---------- */
async function openG(id){const g=S.gastos[id];if(!g)return;const e=estado(id,g),al=alertas(id,g),ap=S.aprob[id];const own=g.uid===S.me;
  $('#ovBody').innerHTML=`<div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><div><h2>${esc(g.comercio)}</h2><span class="pill p-${e}">${e[0].toUpperCase()+e.slice(1)}</span></div><button class="btn gh" id="oX" style="color:var(--pink);border-color:#cfc9b8" aria-label="Cerrar">✕</button></div>
  <div class="tot" style="margin:10px 0">${money(g.monto)}</div>
  ${al.length?`<div class="warn">${al.map(esc).join(' · ')}</div>`:''}
  <div class="dash"></div><dl class="dl"><dt>Colaborador</dt><dd>${esc(name(g.uid))}</dd><dt>Documento</dt><dd>${esc(g.tipo)} ${g.folio?'N° '+esc(g.folio):''}</dd><dt>RUT emisor</dt><dd class="mono">${esc(g.rut||'—')}</dd>${g.giro?`<dt>Giro</dt><dd>${esc(g.giro)}</dd>`:''}${g.loc?`<dt>Localización</dt><dd>${esc(g.loc)}</dd>`:''}${g.gh?`<dt>GitHub</dt><dd>${g.gh==='ok'?'Guardado':g.gh==='err'?'Error al guardar':'Pendiente'}</dd>`:''}<dt>Fecha</dt><dd>${esc(fdate(g.fecha))}</dd><dt>Categoría</dt><dd>${esc(g.cat)}</dd><dt>Centro de costo</dt><dd>${esc(g.cc)}</dd>${g.ant?`<dt>Anticipo</dt><dd>${esc(S.ant[g.ant]?.motivo||'—')}</dd>`:''}<dt>Motivo</dt><dd>${esc(g.desc||'—')}</dd>${ap?`<dt>Revisión</dt><dd>${esc(ap.estado)} por ${esc(ap.porN||name(ap.por))}${ap.com?' — '+esc(ap.com):''}</dd>`:''}</dl>
  ${g.neto||g.iva||g.exento?`<dl class="dl" style="margin-top:8px"><dt>Neto</dt><dd>${money(g.neto)}</dd><dt>IVA</dt><dd>${money(g.iva)}</dd>${g.exento?`<dt>Exento</dt><dd>${money(g.exento)}</dd>`:''}</dl>`:''}${(g.items||[]).length?`<details style="margin-top:8px"><summary style="cursor:pointer;font-weight:600">Detalle (${g.items.length} ítems)</summary><table style="font-size:14px">${g.items.map(it=>`<tr><td>${esc(it.d)}</td><td class="n">${it.m?money(it.m):''}</td></tr>`).join('')}</table></details>`:''}
  <div id="oImg">${nImg(g)?'<p style="color:#6b6f82;font-size:14px">Cargando respaldo…</p>':''}</div>
  ${isAdminView()&&e==='pendiente'?`<div class="dash"></div><label for="oC" style="font-size:13px;font-weight:600;color:#4a4f66">Comentario (obligatorio al rechazar)</label><textarea id="oC" style="width:100%;min-height:60px;font:16px 'Red Hat Text';padding:10px;border-radius:10px;border:1px solid #cfc9b8"></textarea><div class="bar" style="margin-top:10px"><button class="btn ok" id="oA">Aprobar</button><button class="btn no" id="oR">Rechazar</button></div>`:''}
  ${own&&(e==='pendiente'||e==='rechazada')?`<div class="dash"></div><div class="bar"><button class="btn" id="oE" style="background:#0b1433;color:var(--y)">${e==='rechazada'?'Corregir y reenviar':'Editar'}</button><button class="btn gh" id="oD" style="color:#8a1d0c;border-color:#e0b4a8">Eliminar</button></div>`:''}`;
  $('#ov').classList.add('on');$('#oX').focus();$('#oX').onclick=closeOv;
  $('#oA')&&($('#oA').onclick=()=>{decide(id,'aprobada',$('#oC').value.trim());closeOv();render()});
  $('#oR')&&($('#oR').onclick=()=>{const c=$('#oC').value.trim();if(!c){toast('Escribe el motivo del rechazo');$('#oC').focus();return}decide(id,'rechazada',c);closeOv();render()});
  $('#oE')&&($('#oE').onclick=async()=>{editId=id;draft={...g,items:[...(g.items||[])]};draft._imgs=await getImgs(id,g);closeOv();lastView='';location.hash='#nueva';render(true)});
  $('#oD')&&($('#oD').onclick=()=>{const b=$('#oD');if(b.dataset.c){delete S.gastos[id];for(let k=0;k<nImg(g);k++)imgDel(id+'_'+k);save();ghDelete(id,g);closeOv();render();toast('Rendición eliminada')}else{b.dataset.c=1;b.textContent='Confirmar eliminación'}});
  if(nImg(g)){const ds=(await getImgs(id,g)).filter(d=>d.startsWith('data:image/'));const box=$('#oImg');if(box)box.innerHTML=ds.length?ds.map((d,i)=>`<img class="rcpt" src="${esc(d)}" alt="Respaldo ${i+1}">`).join(''):'<p style="color:#6b6f82;font-size:14px">Respaldo no disponible en este teléfono.</p>'}}
function closeOv(){$('#ov').classList.remove('on')}
$('#ov').onclick=e=>{if(e.target.id==='ov')closeOv()};
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeOv();if((e.key==='Enter'||e.key===' ')&&e.target.dataset?.g){e.preventDefault();openG(e.target.dataset.g)}});
$('#app').addEventListener('click',e=>{const r=e.target.closest('[data-g]');if(r)openG(r.dataset.g)});
document.addEventListener('click',e=>{if(e.target.id==='sw'){S.mode=S.mode==='admin'?'colab':'admin';save();lastView='';render(true)}});
addEventListener('hashchange',()=>{if(cur()!=='nueva'){draft=null;editId=null}lastView='';render(true)});

/* ---------- arranque ---------- */
load();if(S.perfil)boot();render(true);loadData().then(()=>{if(cur()!=='nueva'){lastView='';render(true)}});
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
}
