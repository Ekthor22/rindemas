/* RindeMás · escáner de documentos (como CamScanner), sin librerías externas.
   1) detecta el papel (boleta) sobre el fondo, 2) endereza la perspectiva, 3) mejora: quita sombras,
   blanquea el fondo y da contraste, o blanco y negro. Incluye un editor con 4 esquinas que se arrastran. */
window.SCAN=(()=>{
const cv=(w,h)=>{const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));return c};
const fromBitmap=(bmp,max)=>{const k=Math.min(1,max/Math.max(bmp.width,bmp.height));const c=cv(bmp.width*k,bmp.height*k);c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);return c};
function rotate(c,deg){const q=deg%180!==0;const o=cv(q?c.height:c.width,q?c.width:c.height);const x=o.getContext('2d');x.translate(o.width/2,o.height/2);x.rotate(deg*Math.PI/180);x.drawImage(c,-c.width/2,-c.height/2);return o}

/* ---------- 1. detección del documento ---------- */
function blurBox(src,w,h,r){const tmp=new Float32Array(w*h),out=new Float32Array(w*h);
  for(let y=0;y<h;y++){let s=0;for(let x=-r;x<=r;x++)s+=src[y*w+Math.min(w-1,Math.max(0,x))];for(let x=0;x<w;x++){tmp[y*w+x]=s/(2*r+1);s+=src[y*w+Math.min(w-1,x+r+1)]-src[y*w+Math.max(0,x-r)]}}
  for(let x=0;x<w;x++){let s=0;for(let y=-r;y<=r;y++)s+=tmp[Math.min(h-1,Math.max(0,y))*w+x];for(let y=0;y<h;y++){out[y*w+x]=s/(2*r+1);s+=tmp[Math.min(h-1,y+r+1)*w+x]-tmp[Math.max(0,y-r)*w+x]}}
  return out}
function otsu(v){const H=new Array(256).fill(0);for(const a of v)H[Math.max(0,Math.min(255,a|0))]++;const n=v.length;let sum=0;for(let t=0;t<256;t++)sum+=t*H[t];
  let sB=0,wB=0,best=0,th=128;for(let t=0;t<256;t++){wB+=H[t];if(!wB)continue;const wF=n-wB;if(!wF)break;sB+=t*H[t];const mB=sB/wB,mF=(sum-sB)/wF,b=wB*wF*(mB-mF)**2;if(b>best){best=b;th=t}}return th}
/* devuelve las 4 esquinas [TL,TR,BR,BL] en coordenadas de la imagen c, o null */
function detect(c){
  const W=360,k=Math.min(1,W/Math.max(c.width,c.height));const w=Math.max(8,Math.round(c.width*k)),h=Math.max(8,Math.round(c.height*k));
  const s=cv(w,h);const x=s.getContext('2d',{willReadFrequently:true});x.drawImage(c,0,0,w,h);const d=x.getImageData(0,0,w,h).data;
  /* "papel": claro y poco saturado */
  const g=new Float32Array(w*h);for(let i=0,p=0;i<d.length;i+=4,p++){const r=d[i],gg=d[i+1],b=d[i+2];const mx=Math.max(r,gg,b),mn=Math.min(r,gg,b);g[p]=(r*.299+gg*.587+b*.114)-(mx-mn)*.6}
  const bl=blurBox(g,w,h,2);const th=otsu(bl);
  const m=new Uint8Array(w*h);for(let i=0;i<m.length;i++)m[i]=bl[i]>th?1:0;
  /* componente conexa más grande */
  const lab=new Int32Array(w*h);let best=0,bestN=0,cur=0;const st=new Int32Array(w*h);
  for(let i=0;i<m.length;i++){if(!m[i]||lab[i])continue;cur++;let sp=0,n=0;st[sp++]=i;lab[i]=cur;
    while(sp){const p=st[--sp];n++;const px=p%w,py=(p/w)|0;
      if(px>0&&m[p-1]&&!lab[p-1]){lab[p-1]=cur;st[sp++]=p-1}if(px<w-1&&m[p+1]&&!lab[p+1]){lab[p+1]=cur;st[sp++]=p+1}
      if(py>0&&m[p-w]&&!lab[p-w]){lab[p-w]=cur;st[sp++]=p-w}if(py<h-1&&m[p+w]&&!lab[p+w]){lab[p+w]=cur;st[sp++]=p+w}}
    if(n>bestN){bestN=n;best=cur}}
  if(bestN<w*h*.08)return null;
  /* esquinas = puntos extremos de x+y y x−y del contorno */
  let tl=[0,0,1e9],br=[0,0,-1e9],tr=[0,0,-1e9],bL=[0,0,1e9];
  for(let p=0;p<lab.length;p++){if(lab[p]!==best)continue;const px=p%w,py=(p/w)|0;const a=px+py,b2=px-py;
    if(a<tl[2])tl=[px,py,a];if(a>br[2])br=[px,py,a];if(b2>tr[2])tr=[px,py,b2];if(b2<bL[2])bL=[px,py,b2]}
  const q=[tl,tr,br,bL].map(([px,py])=>[(px+.5)/k,(py+.5)/k]);
  const area=Math.abs(polyArea(q));if(area<c.width*c.height*.1)return null;
  /* si ocupa casi toda la foto (sin fondo visible), no recortar */
  if(area>c.width*c.height*.96)return null;
  return q}
const polyArea=q=>{let a=0;for(let i=0;i<4;i++){const [x1,y1]=q[i],[x2,y2]=q[(i+1)%4];a+=x1*y2-x2*y1}return a/2};
const full=c=>{const m=Math.round(Math.min(c.width,c.height)*.02);return [[m,m],[c.width-m,m],[c.width-m,c.height-m],[m,c.height-m]]};

/* ---------- 2. enderezar perspectiva (homografía + interpolación bilineal) ---------- */
function homography(src,dst){/* resuelve H tal que dst ~ H·src (8 incógnitas) */
  const A=[],B=[];for(let i=0;i<4;i++){const [x,y]=src[i],[u,v]=dst[i];A.push([x,y,1,0,0,0,-u*x,-u*y]);B.push(u);A.push([0,0,0,x,y,1,-v*x,-v*y]);B.push(v)}
  for(let i=0;i<8;i++){let mx=i;for(let r=i+1;r<8;r++)if(Math.abs(A[r][i])>Math.abs(A[mx][i]))mx=r;[A[i],A[mx]]=[A[mx],A[i]];[B[i],B[mx]]=[B[mx],B[i]];
    const p=A[i][i]||1e-12;for(let r=0;r<8;r++){if(r===i)continue;const f=A[r][i]/p;if(!f)continue;for(let k=i;k<8;k++)A[r][k]-=f*A[i][k];B[r]-=f*B[i]}}
  const h=B.map((b,i)=>b/A[i][i]);return [...h,1]}
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function warp(c,q,maxSide){
  let W=Math.max(dist(q[0],q[1]),dist(q[3],q[2])),H=Math.max(dist(q[0],q[3]),dist(q[1],q[2]));
  const k=Math.min(1,(maxSide||2200)/Math.max(W,H));W=Math.round(W*k);H=Math.round(H*k);
  const h=homography([[0,0],[W,0],[W,H],[0,H]],q);/* destino → origen */
  const sx=c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,c.width,c.height),S=sx.data,sw=c.width,sh=c.height;
  const o=cv(W,H);const ox=o.getContext('2d');const od=ox.createImageData(W,H),D=od.data;
  for(let y=0;y<H;y++){for(let x=0;x<W;x++){const z=h[6]*x+h[7]*y+1;let u=(h[0]*x+h[1]*y+h[2])/z,v=(h[3]*x+h[4]*y+h[5])/z;
      if(u<0)u=0;if(v<0)v=0;if(u>sw-1.001)u=sw-1.001;if(v>sh-1.001)v=sh-1.001;const x0=u|0,y0=v|0,fx=u-x0,fy=v-y0;
      const i00=(y0*sw+x0)*4,i10=i00+4,i01=i00+sw*4,i11=i01+4,di=(y*W+x)*4;
      for(let ch=0;ch<3;ch++){const a=S[i00+ch]+(S[i10+ch]-S[i00+ch])*fx,b=S[i01+ch]+(S[i11+ch]-S[i01+ch])*fx;D[di+ch]=a+(b-a)*fy}D[di+3]=255}}
  ox.putImageData(od,0,0);return o}

/* ---------- 3. mejora: quitar sombras (fondo / iluminación) y contraste ---------- */
function enhance(c,mode){if(mode==='orig')return c;
  const w=c.width,h=c.height;const x=c.getContext('2d',{willReadFrequently:true});const im=x.getImageData(0,0,w,h),d=im.data;
  /* iluminación: luminancia muy suavizada (a escala reducida), luego se divide */
  const s=Math.max(1,Math.round(Math.max(w,h)/120));const lw=Math.ceil(w/s),lh=Math.ceil(h/s);const L=new Float32Array(lw*lh);
  for(let y=0;y<lh;y++)for(let xx=0;xx<lw;xx++){let mx=0;for(let dy=0;dy<s;dy+=2)for(let dx=0;dx<s;dx+=2){const px=Math.min(w-1,xx*s+dx),py=Math.min(h-1,y*s+dy),i=(py*w+px)*4;const l=Math.max(d[i],d[i+1],d[i+2]);if(l>mx)mx=l}L[y*lw+xx]=mx}
  const Lb=blurBox(L,lw,lh,3);
  const bg=(px,py)=>{const fx=Math.min(lw-1.001,px/s),fy=Math.min(lh-1.001,py/s),x0=fx|0,y0=fy|0,ax=fx-x0,ay=fy-y0;const a=Lb[y0*lw+x0]+(Lb[y0*lw+x0+1]-Lb[y0*lw+x0])*ax,b=Lb[(y0+1)*lw+x0]+(Lb[(y0+1)*lw+x0+1]-Lb[(y0+1)*lw+x0])*ax;return Math.max(40,a+(b-a)*ay)};
  for(let py=0;py<h;py++)for(let px=0;px<w;px++){const i=(py*w+px)*4;const b=bg(px,py);
    if(mode==='bn'){let g=(d[i]*.299+d[i+1]*.587+d[i+2]*.114)/b;/* 1 = papel */g=g>.86?255:g<.55?0:(g-.55)/.31*255;d[i]=d[i+1]=d[i+2]=g}
    else{for(let ch=0;ch<3;ch++){let v=d[i+ch]/b*255;/* blanquea el papel y oscurece la tinta */v=(v-35)*1.18;d[i+ch]=v<0?0:v>255?255:v}}}
  x.putImageData(im,0,0);return c}
function process(c,q,mode,maxSide){const w=q?warp(c,q,maxSide):fromCanvas(c,maxSide);return enhance(w,mode)}
const fromCanvas=(c,max)=>{const k=Math.min(1,(max||2200)/Math.max(c.width,c.height));const o=cv(c.width*k,c.height*k);o.getContext('2d').drawImage(c,0,0,o.width,o.height);return o};

/* ---------- editor: esquinas arrastrables + filtros ---------- */
function editor(file){return new Promise(async(resolve,reject)=>{
  let bmp;try{bmp=await createImageBitmap(file)}catch(e){reject(e);return}
  let src=fromBitmap(bmp,2600);let q=detect(src);let auto=!!q;if(!q)q=full(src);let mode='mejor';
  const ov=document.createElement('div');ov.className='scan';ov.innerHTML=`<div class="scan-top"><b>Escanear boleta</b><span class="scan-hint">${auto?'Bordes detectados: ajusta las esquinas si hace falta':'Arrastra las 4 esquinas a los bordes de la boleta'}</span></div>
    <div class="scan-stage"><canvas class="scan-c"></canvas></div>
    <div class="scan-bar"><div class="chips scan-f"><button type="button" class="chip" data-f="mejor">Mejorada</button><button type="button" class="chip" data-f="bn">Blanco y negro</button><button type="button" class="chip" data-f="orig">Original</button></div>
    <div class="bar"><button type="button" class="btn gh" data-a="rot">Girar</button><button type="button" class="btn gh" data-a="all">Foto completa</button><button type="button" class="btn gh" data-a="x">Cancelar</button><button type="button" class="btn pri" data-a="ok">Usar escaneo</button></div></div>`;
  document.body.appendChild(ov);
  const C=ov.querySelector('.scan-c'),stage=ov.querySelector('.scan-stage');let sc=1,ox=0,oy=0,drag=-1;
  const lay=()=>{const r=stage.getBoundingClientRect();const dpr=window.devicePixelRatio||1;C.width=r.width*dpr;C.height=r.height*dpr;C.style.width=r.width+'px';C.style.height=r.height+'px';
    sc=Math.min(r.width/src.width,r.height/src.height)*.94;ox=(r.width-src.width*sc)/2;oy=(r.height-src.height*sc)/2;draw()};
  const P=p=>[ox+p[0]*sc,oy+p[1]*sc];
  const draw=()=>{const x=C.getContext('2d');const dpr=window.devicePixelRatio||1;x.setTransform(dpr,0,0,dpr,0,0);x.clearRect(0,0,C.width,C.height);
    x.drawImage(src,ox,oy,src.width*sc,src.height*sc);
    x.fillStyle='rgba(5,9,25,.55)';x.beginPath();x.rect(0,0,C.width,C.height);const p=q.map(P);x.moveTo(...p[0]);for(let i=3;i>=0;i--)x.lineTo(...p[i]);x.closePath();x.fill('evenodd');
    x.strokeStyle='#f7e463';x.lineWidth=2.5;x.beginPath();x.moveTo(...p[0]);for(let i=1;i<4;i++)x.lineTo(...p[i]);x.closePath();x.stroke();
    for(const [a,b] of p){x.beginPath();x.arc(a,b,13,0,7);x.fillStyle='rgba(247,228,99,.35)';x.fill();x.lineWidth=3;x.stroke();x.beginPath();x.arc(a,b,4,0,7);x.fillStyle='#f7e463';x.fill()}};
  const pos=e=>{const r=C.getBoundingClientRect();return [(e.clientX-r.left-ox)/sc,(e.clientY-r.top-oy)/sc]};
  C.addEventListener('pointerdown',e=>{const [a,b]=pos(e);let bi=-1,bd=1e9;q.forEach((p,i)=>{const dd=Math.hypot((p[0]-a)*sc,(p[1]-b)*sc);if(dd<bd){bd=dd;bi=i}});if(bd<48){drag=bi;C.setPointerCapture(e.pointerId);e.preventDefault()}});
  C.addEventListener('pointermove',e=>{if(drag<0)return;const [a,b]=pos(e);q[drag]=[Math.max(0,Math.min(src.width,a)),Math.max(0,Math.min(src.height,b))];draw()});
  const up=()=>{drag=-1};C.addEventListener('pointerup',up);C.addEventListener('pointercancel',up);
  const setF=f=>{mode=f;ov.querySelectorAll('[data-f]').forEach(b=>b.classList.toggle('on',b.dataset.f===f))};setF(mode);
  ov.querySelectorAll('[data-f]').forEach(b=>b.onclick=()=>setF(b.dataset.f));
  const close=()=>{removeEventListener('resize',lay);ov.remove()};
  ov.querySelector('[data-a="rot"]').onclick=()=>{src=rotate(src,90);const W=src.width;q=q.map(([a,b])=>[W-b,a]);q=[q[3],q[0],q[1],q[2]];lay()};
  ov.querySelector('[data-a="all"]').onclick=()=>{q=full(src);draw()};
  ov.querySelector('[data-a="x"]').onclick=()=>{close();resolve(null)};
  ov.querySelector('[data-a="ok"]').onclick=async e=>{const b=e.target;b.disabled=true;b.textContent='Procesando…';await new Promise(r=>setTimeout(r,30));
    try{const out=process(src,q,mode,2200);close();resolve(out)}catch(err){close();reject(err)}};
  addEventListener('resize',lay);requestAnimationFrame(lay)})}
return {editor,detect,warp,enhance,process}})();
