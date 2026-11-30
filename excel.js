/* RindeMás · lectura de la planilla base y emisión del Excel de rendición (JSZip + edición directa del XML para conservar el formato). */
window.XL=(()=>{
const DEC={'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"};
const unx=s=>String(s).replace(/&(amp|lt|gt|quot|apos);/g,m=>DEC[m]).replace(/&#(\d+);/g,(_,n)=>String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi,(_,n)=>String.fromCharCode(parseInt(n,16)));
const xe=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'');
const colN=c=>{let n=0;for(const ch of c)n=n*26+ch.charCodeAt(0)-64;return n};
const splitRef=r=>{const m=/^([A-Z]+)(\d+)$/.exec(r);return [m[1],+m[2]]};
const serial=d=>{if(!d)return null;const [y,m,dd]=d.split('-').map(Number);return Math.round((Date.UTC(y,m-1,dd)-Date.UTC(1899,11,30))/864e5)};
const fromSerial=n=>{const d=new Date(Date.UTC(1899,11,30)+Math.round(n)*864e5);return d.toISOString().slice(0,10)};
const MESES=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

/* ---------- lectura ---------- */
async function sheetPaths(zip){
  const wb=await zip.file('xl/workbook.xml').async('string');const rels=await zip.file('xl/_rels/workbook.xml.rels').async('string');
  const rid={};for(const m of rels.matchAll(/<Relationship [^>]*?Id="([^"]+)"[^>]*?Target="([^"]+)"/g))rid[m[1]]=m[2];
  for(const m of rels.matchAll(/<Relationship [^>]*?Target="([^"]+)"[^>]*?Id="([^"]+)"/g))rid[m[2]]=m[1];
  const out={};for(const m of wb.matchAll(/<sheet [^>]*?name="([^"]+)"[^>]*?r:id="([^"]+)"/g)){let t=rid[m[2]]||'';t=t.replace(/^\/?xl\//,'');out[unx(m[1])]='xl/'+t}
  return out}
async function sharedStrings(zip){const f=zip.file('xl/sharedStrings.xml');if(!f)return [];const x=await f.async('string');const out=[];
  for(const m of x.matchAll(/<si>([\s\S]*?)<\/si>/g)){let t='';for(const r of m[1].matchAll(/<t(?: [^>]*)?>([\s\S]*?)<\/t>/g))t+=r[1];out.push(unx(t))}return out}
function rows(xml,ss,maxRows){const out=[];for(const rm of xml.matchAll(/<row [^>]*?r="(\d+)"[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)){
  const o={};if(rm[2])for(const c of rm[2].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){const inner=c[3]||'';const t=(/ t="([^"]+)"/.exec(c[2])||[])[1];let v;
    if(t==='inlineStr'){v=unx((/<t[^>]*>([\s\S]*?)<\/t>/.exec(inner)||[])[1]||'')}else{const vv=(/<v(?: [^>]*)?>([\s\S]*?)<\/v>/.exec(inner)||[])[1];if(vv===undefined)continue;v=t==='s'?ss[+vv]:t==='str'||t==='e'?unx(vv):t==='b'?vv==='1':+vv}
    o[c[1]]=typeof v==='string'?v.trim():v}
  out.push([+rm[1],o]);if(maxRows&&out.length>=maxRows)break}return out}
const norm=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const toISO=v=>{if(typeof v==='number')return fromSerial(v);const s=String(v||'');let m=/^(\d{4})-(\d\d)-(\d\d)/.exec(s);if(m)return m[0];m=/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/.exec(s);if(m){let y=m[3];if(y.length===2)y='20'+y;return y+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0')}return ''};
const codeOf=v=>String(v??'').replace(/[^\dkK]/g,'').replace(/^0+/,'').toUpperCase();
async function readWorkbook(buf){if(!window.JSZip)throw new Error('Sin conexión: no se pudo cargar el lector de Excel');
  const zip=await JSZip.loadAsync(buf);const paths=await sheetPaths(zip);const ss=await sharedStrings(zip);return {zip,paths,ss}}
function headerMap(rs,tests){for(let i=0;i<Math.min(rs.length,8);i++){const h=rs[i][1];const map={};
    for(const [c,v] of Object.entries(h)){const n=norm(v);for(const [k,re] of Object.entries(tests))if(k!=="_need"&&!map[k]&&re.test(n)){map[k]=c;break}}
    if(tests._need.every(k=>map[k]))return {map,start:i+1,head:h}}return null}
const colsSorted=h=>Object.keys(h).sort((a,b)=>colN(a)-colN(b));
const val=v=>v==null?'':v;
/* Cartera Softland: Código, Razón social, Nombre, Rut, Ciudad, Comuna, Dirección, Vendedor, Condición de venta */
const T_CART={_need:['raz','com'],cod:/^codigo$/,raz:/^razon social/,nom:/^nombre$/,rut:/^rut$/,ciu:/^ciudad$/,com:/^comuna$/,dir:/^direccion$/,num:/direcc\.?$/,vend:/^vendedor$/,cond:/^condicion de venta/};
async function parseCartera(buf){const {zip,paths,ss}=await readWorkbook(buf);
  for(const p of Object.values(paths)){const rs=rows(await zip.file(p).async('string'),ss);const f=headerMap(rs,T_CART);if(!f)continue;const m=f.map;
    const cols=colsSorted(f.head);const header=cols.map(c=>String(f.head[c]));const full=[],clientes=[];
    for(const [,r] of rs.slice(f.start)){const raz=String(r[m.raz]||'').trim();if(!raz)continue;
      full.push(cols.map(c=>val(r[c])));
      const dir=[String(r[m.dir]||'').trim(),m.num&&r[m.num]&&String(r[m.num]).trim()!=='0'?String(r[m.num]).trim():''].filter(Boolean).join(' ');
      clientes.push([codeOf(r[m.cod]),raz,String(r[m.nom]||'').trim(),String(r[m.rut]||'').trim(),String(r[m.com]||'').trim(),String(r[m.ciu]||'').trim(),dir,String(r[m.vend]||'').replace(/\(NULO\)/i,'').trim(),String(r[m.cond]||'').trim()])}
    return {clientes,header,rows:full}}
  throw new Error('No encontré la cartera: falta una hoja con Razón social y Comuna')}
/* Cobranza Softland: Código Cliente, Razón Social, Fecha Vencimiento, Saldo, Nombre Vendedor */
const T_COB={_need:['cod','saldo','ven'],cod:/^codigo cliente|^cod\.? cliente/,raz:/razon social/,tel:/^telefono/,tipo:/^tipo dcto/,num:/^numero$/,emi:/^fecha emision/,ven:/^fecha vencimiento/,orig:/^monto original/,saldo:/^saldo$/,vend:/vendedor/};
async function parseCobranza(buf){const {zip,paths,ss}=await readWorkbook(buf);
  for(const p of Object.values(paths)){const rs=rows(await zip.file(p).async('string'),ss,30000);const f=headerMap(rs,T_COB);if(!f)continue;const m=f.map;const docs=[];
    for(const [,r] of rs.slice(f.start)){const cod=codeOf(r[m.cod]);const saldo=+r[m.saldo]||0;const ven=toISO(r[m.ven]);if(!cod||!ven)continue;
      docs.push([cod,saldo,ven,String(val(r[m.num])),String(r[m.raz]||'').trim(),String(r[m.vend]||'').trim(),String(r[m.tipo]||'').trim(),toISO(r[m.emi]),+r[m.orig]||0,String(val(r[m.tel])).trim()])}
    if(docs.length)return {docs}}
  throw new Error('No encontré la cobranza: falta una hoja con Código Cliente, Saldo y Fecha Vencimiento')}

/* ---------- escritura ---------- */
function cellXml(ref,s,val){const sa=s!=null?` s="${s}"`:'';
  if(val==null||val==='')return `<c r="${ref}"${sa}/>`;
  if(typeof val==='object'&&val.f!=null)return `<c r="${ref}"${sa}><f>${xe(val.f)}</f>${val.v!=null?`<v>${val.v}</v>`:''}</c>`;
  if(typeof val==='number')return `<c r="${ref}"${sa}><v>${val}</v></c>`;
  return `<c r="${ref}"${sa} t="inlineStr"><is><t xml:space="preserve">${xe(val)}</t></is></c>`}
function setCell(xml,ref,val,style){const [col,rn]=splitRef(ref);
  const rowRe=new RegExp(`<row [^>]*?r="${rn}"[^>]*?(?:/>|>[\\s\\S]*?</row>)`);let rm=rowRe.exec(xml);
  if(!rm){const nr=`<row r="${rn}">${cellXml(ref,style,val)}</row>`;let pos=-1;for(const m of xml.matchAll(/<row [^>]*?r="(\d+)"/g))if(+m[1]>rn){pos=m.index;break}
    if(pos<0)pos=xml.indexOf('</sheetData>');return xml.slice(0,pos)+nr+xml.slice(pos)}
  let row=rm[0];if(row.endsWith('/>'))row=row.slice(0,-2)+'></row>';
  const cRe=new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>[\\s\\S]*?</c>)`);const cm=cRe.exec(row);
  if(cm){const s=style!=null?style:(/ s="(\d+)"/.exec(cm[1])||[])[1];row=row.replace(cm[0],cellXml(ref,s,val))}
  else{const ci=colN(col);let ins=row.lastIndexOf('</row>');for(const m of row.matchAll(/<c r="([A-Z]+)\d+"/g))if(colN(m[1])>ci){ins=m.index;break}row=row.slice(0,ins)+cellXml(ref,style,val)+row.slice(ins)}
  return xml.slice(0,rm.index)+row+xml.slice(rm.index+rm[0].length)}
const ddmmyyyy=d=>d?d.split('-').reverse().join('/'):'';
const ddmmyyyy2=d=>d?d.split('-').reverse().join('-'):'';

const colL=n=>{let s='';while(n>0){const m=(n-1)%26;s=String.fromCharCode(65+m)+s;n=Math.floor((n-1)/26)}return s};
/* desplaza hacia abajo (k filas) todas las filas desde 'from', con sus celdas */
function shiftRows(x,from,k){return x.replace(/<row [^>]*?r="(\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g,(m,r)=>{r=+r;if(r<from)return m;const nr=r+k;
  return m.replace(/(<row [^>]*?)r="\d+"/,'$1r="'+nr+'"').replace(/ r="([A-Z]+)\d+"/g,(q,c)=>' r="'+c+nr+'"')}).replace(/<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"\/>/g,(m,a,r1,b,r2)=>+r1>=from?`<mergeCell ref="${a}${+r1+k}:${b}${+r2+k}"/>`:m)}
async function addSheet(zip,name,header,data){
  let wb=await zip.file('xl/workbook.xml').async('string'),rels=await zip.file('xl/_rels/workbook.xml.rels').async('string'),ct=await zip.file('[Content_Types].xml').async('string');
  let n=1;while(zip.file(`xl/worksheets/sheet${n}.xml`))n++;
  const sid=Math.max(0,...[...wb.matchAll(/sheetId="(\d+)"/g)].map(m=>+m[1]))+1;
  const rid='rIdRM'+n;
  const row=(r,arr)=>`<row r="${r}">`+arr.map((v,i)=>{const ref=colL(i+1)+r;if(v===''||v==null)return '';if(typeof v==='number'&&isFinite(v))return `<c r="${ref}"><v>${v}</v></c>`;return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xe(String(v).trim())}</t></is></c>`}).join('')+'</row>';
  let sd=row(1,header);data.forEach((d,i)=>sd+=row(i+2,d));
  const last=colL(Math.max(1,header.length))+(data.length+1);
  zip.file(`xl/worksheets/sheet${n}.xml`,`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><dimension ref="A1:${last}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><sheetData>${sd}</sheetData><autoFilter ref="A1:${last}"/></worksheet>`);
  wb=wb.replace('</sheets>',`<sheet name="${xe(name)}" sheetId="${sid}" r:id="${rid}"/></sheets>`);
  rels=rels.replace('</Relationships>',`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${n}.xml"/></Relationships>`);
  ct=ct.replace('</Types>',`<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`);
  zip.file('xl/workbook.xml',wb);zip.file('xl/_rels/workbook.xml.rels',rels);zip.file('[Content_Types].xml',ct)}
/* cats: [{n,col}] en orden de columnas D..J */
async function generate(o){
  const {zip,paths}=await readWorkbook(o.template);const rd=p=>zip.file(p).async('string');const wr=(p,x)=>zip.file(p,x);
  const COLS=['D','E','F','G','H','I','J'];
  /* --- Matriz Detalle --- */
  let x=await rd(paths['Matriz Detalle']);
  /* la plantilla trae 31 filas (11..41); si hay más gastos se insertan filas (copia del formato de la fila 40) antes de la 41 */
  const gs=o.gastos;const nR=Math.max(31,gs.length),extra=nR-31,lastR=41+extra,T=42+extra;
  if(extra>0){x=shiftRows(x,41,extra);const r40=(new RegExp('<row [^>]*?r="40"[^>]*?(?:/>|>[\\s\\S]*?</row>)').exec(x)||[''])[0];
    let ins='';for(let k=0;k<extra;k++){const rn=41+k;ins+=r40.replace(/(<row [^>]*?)r="40"/,'$1r="'+rn+'"').replace(/ r="([A-Z]+)40"/g,' r="$1'+rn+'"')}
    const pos=x.search(new RegExp('<row [^>]*?r="'+(41+extra)+'"'));x=x.slice(0,pos)+ins+x.slice(pos);
    x=x.replace(/<dimension ref="([A-Z]+\d+):([A-Z]+)(\d+)"\/>/,(m,a,c,r)=>`<dimension ref="${a}:${c}${+r+extra}"/>`)}
  const sums=Object.fromEntries(COLS.map(c=>[c,0]));let tot=0;
  for(let i=0;i<nR;i++){const r=11+i,g=gs[i];
    x=setCell(x,'B'+r,g?serial(g.fecha):null,r<lastR?121:undefined);
    x=setCell(x,'C'+r,g?g.loc:null);
    for(const c of COLS)x=setCell(x,c+r,g&&g.col===c?+g.monto:null);
    if(g){sums[g.col]+=+g.monto;tot+=+g.monto}
    x=setCell(x,'K'+r,{f:`SUM(D${r}:J${r})`,v:g?+g.monto:0})}
  for(const c of COLS)x=setCell(x,c+T,{f:`SUM(${c}11:${c}${lastR})`,v:sums[c]});
  x=setCell(x,'K'+T,{f:`SUM(D${T}:J${T})`,v:tot});
  const dep=+o.deposito||0;x=setCell(x,'K'+(T+1),dep);x=setCell(x,'K'+(T+2),{f:`SUM(K11:K${lastR})`,v:tot});x=setCell(x,'K'+(T+3),{f:`+K${T+2}-K${T+1}`,v:tot-dep});
  x=setCell(x,'H3','DESDE: '+ddmmyyyy2(o.desde));x=setCell(x,'I3','HASTA: '+ddmmyyyy2(o.hasta));
  x=setCell(x,'B6','PATENTE: '+(o.patente||''));x=setCell(x,'J5',o.orden||null);
  const kmi=+o.kmi||0,kmf=+o.kmf||0;x=setCell(x,'C7',kmi||null);x=setCell(x,'E7',kmf||null);x=setCell(x,'G7',kmi&&kmf?kmf-kmi:null);
  wr(paths['Matriz Detalle'],x);
  /* --- Matriz --- */
  x=await rd(paths.Matriz);
  x=setCell(x,'J6',serial(o.desde));x=setCell(x,'L6',serial(o.hasta));
  x=setCell(x,'B9',o.nombre||'');x=setCell(x,'A31','12.- SOLICITANTE: '+(o.nombre||''));
  x=setCell(x,'A13',o.cuenta||'');x=setCell(x,'C13',o.sucursal||'');x=setCell(x,'E13',o.banco||'');x=setCell(x,'F13',o.rut||'');
  x=setCell(x,'A34',serial(o.emision));
  const ref=c=>`'Matriz Detalle'!${c}${T}`;
  const L={23:['D'],24:['E'],25:['F'],26:['J'],27:['G'],28:['I','H']};let d=0;
  for(const [r,cs] of Object.entries(L)){const v=cs.reduce((s,c)=>s+sums[c],0);d+=v;x=setCell(x,'L'+r,{f:'+'+cs.map(ref).join('+'),v})}
  x=setCell(x,'I28','Otros y librería');
  x=setCell(x,'L29',{f:'SUM(L23:L28)',v:d});x=setCell(x,'L31',{f:'+L29',v:d});x=setCell(x,'L32',dep);x=setCell(x,'L33',{f:'L31-L32',v:d-dep});
  wr(paths.Matriz,x);
  /* --- Detalle (plan de visitas) --- */
  x=await rd(paths.Detalle);
  const vs=o.visitas;const first=6,n=Math.max(7,vs.length),last=first+n-1;
  const ST={A:173,B:147,C:170,D:178,E:170,F:199,G:200,H:200,I:200,J:201,K:179,L:140,M:158,N:179,O:186};
  let body='';for(let i=0;i<n;i++){const r=first+i,v=vs[i];const val={};
    if(v){val.B=v.razon;val.C=v.rut;val.D=ddmmyyyy(v.fecha);val.E=v.comuna;val.F=serial(v.fecha);val.K=v.obj;val.L=v.acc;val.M=v.res;val.N=v.vend;val.O=+v.deuda||0}
    body+=`<row r="${r}" spans="1:15" ht="15" customHeight="1">`+Object.keys(ST).map(c=>cellXml(c+r,ST[c],val[c])).join('')+'</row>'}
  const sd0=x.indexOf('<sheetData>')+'<sheetData>'.length,sd1=x.indexOf('</sheetData>');
  const keep=[...x.slice(sd0,sd1).matchAll(/<row [^>]*?r="(\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g)].filter(m=>+m[1]<first).map(m=>m[0]).join('');
  x=x.slice(0,sd0)+keep+body+x.slice(sd1);
  const mergesKeep=[...x.matchAll(/<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"\/>/g)].filter(m=>+m[2]<first).map(m=>m[0]);
  for(let r=first;r<=last;r++)mergesKeep.push(`<mergeCell ref="F${r}:J${r}"/>`);
  x=x.replace(/<mergeCells[^>]*>[\s\S]*?<\/mergeCells>/,`<mergeCells count="${mergesKeep.length}">${mergesKeep.join('')}</mergeCells>`);
  x=x.replace(/<dimension ref="[^"]*"\/>/,`<dimension ref="A1:O${last}"/>`);
  const dm=(o.desde||'').split('-');x=setCell(x,'C2',MESES[(+dm[1]||1)-1]);x=setCell(x,'D2',+dm[0]||null);
  if(o.nombre)x=setCell(x,'L1',o.nombre.toUpperCase());
  wr(paths.Detalle,x);
  /* --- libro: sin calcChain, recálculo al abrir, área de impresión --- */
  zip.remove('xl/calcChain.xml');
  let rels=await rd('xl/_rels/workbook.xml.rels');rels=rels.replace(/<Relationship [^>]*?calcChain[^>]*?\/>/,'');wr('xl/_rels/workbook.xml.rels',rels);
  let ct=await rd('[Content_Types].xml');ct=ct.replace(/<Override [^>]*?calcChain[^>]*?\/>/,'');wr('[Content_Types].xml',ct);
  let wb=await rd('xl/workbook.xml');wb=wb.replace(/<calcPr([^>]*?)\/>/,(m,a)=>`<calcPr${a.replace(/ fullCalcOnLoad="[^"]*"/,'')} fullCalcOnLoad="1"/>`);
  wb=wb.replace(/(<definedName name="_xlnm\.Print_Area" localSheetId="\d+">'Matriz Detalle'!\$B\$1:\$L\$)\d+/,(m,g)=>g+(45+extra));
  wb=wb.replace(/(<definedName name="_xlnm\.Print_Area" localSheetId="\d+">)Detalle!\$A\$1:\$[A-Z]+\$\d+/,(m,g)=>g+'Detalle!$A$1:$O$'+last);wr('xl/workbook.xml',wb);
  if(o.cartera)await addSheet(zip,'CARTERA',o.cartera.header,o.cartera.rows);
  if(o.cob)await addSheet(zip,'COBRANZA',o.cob.header,o.cob.rows);
  return zip.generateAsync({type:'blob',compression:'DEFLATE',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})}
return {parseCartera,parseCobranza,generate,codeOf,MESES,serial}})();
