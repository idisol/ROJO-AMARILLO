/* Referencias CAD: capas, bloques y trazados auxiliares. Nunca compara textos. */
(function(root){
'use strict';
const norm=s=>(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
const token=(s,re)=>re.test(norm(s));
const layer=s=>token(s,/(^|[^A-Z])(NIVEL(?:ES)?|LEVELS?|LEVL|LVLS|NPT|RASANTES?|SLOPE(?:S)?|SECTION(?:S)?)([^A-Z]|$)/)||
  token(s,/(^|[^A-Z])(?:[AG]-)?ANNO[^A-Z]+SYMB(?:OLS?)?([^A-Z]|$)/)||
  token(s,/(^|[^A-Z])(?:LINEAS?[^A-Z]+(?:DE[^A-Z]+)?CORTES?|SIMBOLOS?[^A-Z]+CORTES?)([^A-Z]|$)/)||
  // v6: capa llamada solo "CORTE(S)" (con o sin prefijo de xref). "MURO CORTE" y "TABIQUE CORTE" son muros y se comparan.
  token((s||'').split('$').pop(),/^(?:[0-9]+[^A-Z0-9]*)?(?:[AG][^A-Z])?(?:CORTES?|SECCION(?:ES)?|SECTIONS?|ANNO[^A-Z]+SECT)$/);
// Revit adds the view's CORTE/ELEVACION name to ordinary doors and windows too.
// Only a symbol's own name/prefix identifies it; that suffix is not a classifier.
const block=s=>token(s,/^(?:LEVEL|NIVEL|NPT|SPOT[^A-Z]+(?:ELEVATION|COORDINATE|SLOPE))([^A-Z]|$)/)||
  token(s,/^(?:SECTION|CORTE)(?:[^A-Z]+.*)?[^A-Z]+(?:HEAD|TAIL|CABEZAL|COLA|SIMBOLO)([^A-Z]|$)/);
const generic=s=>token(s,/^(?:LINEAS?[^A-Z]+GENERALES?|A[^A-Z]+DETL(?:[^A-Z]+GENF)?|G[^A-Z]+ANNO[^A-Z]+SYMB)$/);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const length=g=>distance(g.a,g.b);
function referenceBlocks(dxf){
  const names=new Set();
  for(const [name,b] of Object.entries(dxf.blocks||{})){
    if(block(name)){names.add(name);continue;}
    const es=b.entities||[];
    if(!es.length||es.length>24)continue;
    // Anonymous survey/height bubbles: two concentric rings, small cross, fill.
    // Restrict to general/reference layers to retain circular structural details.
    if(!es.every(e=>['ARC','CIRCLE','LINE','HATCH','TEXT','MTEXT','ATTDEF'].includes(e.type)&&
        (!e.layer||e.layer==='0'||generic(e.layer)||layer(e.layer)||/HATCH[^A-Z]+GENERAL/.test(norm(e.layer)))))continue;
    const curves=es.filter(e=>e.type==='ARC'||e.type==='CIRCLE'),lines=es.filter(e=>e.type==='LINE');
    if(curves.length<2||lines.length!==2||!es.some(e=>e.type==='HATCH'&&e.solid))continue;
    const center=curves[0].center;
    if(!center||!curves.every(e=>e.center&&Math.hypot(e.center.x-center.x,e.center.y-center.y)<1e-4))continue;
    const radii=[...new Set(curves.map(e=>Math.round(e.radius*1e4)/1e4))].sort((a,b)=>a-b);
    if(radii.length!==2||Math.abs(radii[1]/radii[0]-2)>.01)continue;
    const complete=r=>curves.filter(e=>Math.abs(e.radius-r)<1e-4).reduce((n,e)=>{
      let sweep=e.type==='CIRCLE'?2*Math.PI:e.endAngle-e.startAngle;
      if(sweep<=0)sweep+=2*Math.PI;return n+sweep;
    },0)>2*Math.PI-1e-4;
    if(!radii.every(complete))continue;
    const vs=lines.map(e=>e.vertices||[]);
    if(!vs.every(v=>v.length>=2&&Math.hypot((v[0].x+v[1].x)/2-center.x,(v[0].y+v[1].y)/2-center.y)<1e-4&&
      Math.hypot(v[1].x-v[0].x,v[1].y-v[0].y)<radii[0]*2))continue;
    const vectors=vs.map(v=>[v[1].x-v[0].x,v[1].y-v[0].y]);
    if(Math.abs(vectors[0][0]*vectors[1][0]+vectors[0][1]*vectors[1][1])<1e-4)names.add(name);
  }
  return names;
}
function slopeOwners(geo,tolerance){
  const owners=new Set(),lines=geo.filter(g=>g.kind==='line'&&generic(g.layer));
  const legs=lines.filter(g=>{
    const dx=Math.abs(g.b[0]-g.a[0]),dy=Math.abs(g.b[1]-g.a[1]);
    return length(g)>5000&&dx>500&&dy>500&&dy/dx>1&&dy/dx<12;
  }).slice(0,300);
  for(let i=0;i<legs.length;i++)for(let j=i+1;j<legs.length;j++){
    const g=legs[i],h=legs[j],eps=Math.max(tolerance*2,Math.min(length(g),length(h))*.00002);
    if(norm(g.layer)!==norm(h.layer))continue;
    for(const [peak,left] of [[g.a,g.b],[g.b,g.a]])for(const [otherPeak,right] of [[h.a,h.b],[h.b,h.a]]){
      if(distance(peak,otherPeak)>eps||Math.abs(left[1]-right[1])>eps||
          (left[0]-peak[0])*(right[0]-peak[0])>=0||
          Math.abs(distance(peak,left)/distance(peak,right)-1)>.005)continue;
      const rise=Math.abs(peak[1]-left[1]),span=Math.abs(right[0]-left[0]);
      const guides=lines.filter(q=>norm(q.layer)===norm(g.layer));
      const verticalAt=p=>guides.filter(q=>Math.abs(q.b[0]-q.a[0])<eps&&Math.abs(q.a[0]-p[0])<eps&&
        Math.min(q.a[1],q.b[1])<=p[1]+eps&&Math.max(q.a[1],q.b[1])>=p[1]-eps&&length(q)>rise*.6);
      const vl=verticalAt(left),vr=verticalAt(right);
      // Vertical construction guides distinguish this from a drawn gable/roof.
      if(!vl.length||!vr.length)continue;
      owners.add(g.owner);owners.add(h.owner);for(const q of [...vl,...vr])owners.add(q.owner);
      for(const q of guides){
        const horizontal=Math.abs(q.a[1]-q.b[1])<eps;
        const baseline=horizontal&&Math.abs(q.a[1]-left[1])<eps&&distance(q.a,q.b)>span*.9&&
          Math.min(q.a[0],q.b[0])<=Math.min(left[0],right[0])+eps&&Math.max(q.a[0],q.b[0])>=Math.max(left[0],right[0])-eps;
        const peakGuide=horizontal&&Math.min(distance(q.a,peak),distance(q.b,peak))<eps;
        const baseCross=length(q)<span*.02&&[left,right].some(p=>distance([(q.a[0]+q.b[0])/2,(q.a[1]+q.b[1])/2],p)<eps);
        if(baseline||peakGuide||baseCross)owners.add(q.owner);
      }
    }
  }
  return owners;
}
function symbolOwners(geo,fills,tolerance){
  const owners=new Set(),curves=geo.filter(g=>g.kind==='arc'&&generic(g.layer)),groups=new Map(),eps=Math.max(.01,tolerance*.1);
  for(const g of curves){
    const key=Math.round(g.c[0]/eps)+','+Math.round(g.c[1]/eps);
    if(!groups.has(key))groups.set(key,[]);groups.get(key).push(g);
  }
  const lines=geo.filter(g=>g.kind==='line'&&generic(g.layer));
  for(const gs of groups.values()){
    const c=gs[0].c,radii=[];
    for(const g of gs)if(!radii.some(r=>Math.abs(g.r-r)<eps))radii.push(g.r);
    radii.sort((a,b)=>a-b);
    if(radii.length!==2||Math.abs(radii[1]/radii[0]-2)>.01)continue;
    const [inner,outer]=radii;
    // The outer ring may be trimmed where two height bubbles overlap.
    if(!radii.every(r=>gs.filter(g=>Math.abs(g.r-r)<eps).reduce((n,g)=>n+Math.abs(g.sweep),0)>=Math.PI*2*(r===outer ? .7 : 1)-1e-4))continue;
    const cross=lines.filter(g=>distance([(g.a[0]+g.b[0])/2,(g.a[1]+g.b[1])/2],c)<Math.max(eps,inner*.12)&&length(g)>inner*.5&&length(g)<inner*1.95);
    if(cross.length<2||!cross.some(g=>cross.some(h=>g!==h&&
        Math.abs((g.b[0]-g.a[0])*(h.b[0]-h.a[0])+(g.b[1]-g.a[1])*(h.b[1]-h.a[1]))<eps*eps)))continue;
    const localFills=fills.filter(f=>(generic(f.layer)||/^HATCH[^A-Z]+GENERAL$/.test(norm(f.layer)))&&f.solid&&f.loops.length>=2&&
      f.loops.flat().every(p=>distance(p,c)<=outer+eps));
    if(!localFills.length)continue;
    for(const g of [...gs,...cross])owners.add(g.owner);
    for(const f of localFills)owners.add(f.owner);
    // Orthogonal leaders attached to the bubble, with at most three bends.
    // Construction-layer restrictions keep adjacent wall/window edges in analysis.
    let endpoints=[];
    for(const g of lines)if(Math.min(distance(g.a,c),distance(g.b,c))<=outer+eps&&
        (Math.abs(g.a[0]-g.b[0])<eps||Math.abs(g.a[1]-g.b[1])<eps)){
      owners.add(g.owner);endpoints.push(g.a,g.b);
    }
    for(let step=0;step<3;step++){
      const next=[];
      for(const g of lines){
        if(owners.has(g.owner)||(Math.abs(g.a[0]-g.b[0])>=eps&&Math.abs(g.a[1]-g.b[1])>=eps))continue;
        if(endpoints.some(p=>Math.min(distance(g.a,p),distance(g.b,p))<eps)){
          owners.add(g.owner);next.push(g.a,g.b);
        }
      }
      endpoints=next;if(!endpoints.length)break;
    }
  }
  return owners;
}
function diamondOwners(geo,tolerance){
  // Standard NPT diamond: four equal 30-degree sides on a detail layer.
  // Do not inspect labels or general diamonds on architectural layers.
  const owners=new Set(),eps=Math.max(.02,tolerance*.1),nodes=new Map(),edges=[],root3=Math.sqrt(3);
  const node=(p,layer)=>{
    const x=Math.round(p[0]/eps),y=Math.round(p[1]/eps);
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const n of nodes.get(layer+','+(x+i)+','+(y+j))||[])if(distance(n.p,p)<=eps)return n;
    const key=layer+','+x+','+y,n={p,links:[]};if(!nodes.has(key))nodes.set(key,[]);nodes.get(key).push(n);return n;
  };
  for(const g of geo){
    if(g.kind!=='line'||g.role||!generic(g.layer))continue;
    const dx=Math.abs(g.b[0]-g.a[0]),dy=Math.abs(g.b[1]-g.a[1]);
    if(dy<40||dy>1000||Math.abs(dx/dy-root3)>.02)continue;
    const a=node(g.a,norm(g.layer)),b=node(g.b,norm(g.layer)),edge={a,b,g};a.links.push(edge);b.links.push(edge);edges.push(edge);
  }
  const other=(e,n)=>e.a===n?e.b:e.a;
  for(const first of edges){
    const top=first.a.p[1]>first.b.p[1]?first.a:first.b,left=other(first,top);
    if(left.p[0]>=top.p[0])continue;
    for(const second of top.links){
      const right=other(second,top);if(right===left||right.p[0]<=top.p[0]||Math.abs(left.p[1]-right.p[1])>eps||Math.abs((left.p[0]+right.p[0])/2-top.p[0])>eps)continue;
      for(const third of left.links){
        const bottom=other(third,left);if(bottom===top||Math.abs(bottom.p[0]-top.p[0])>eps||Math.abs((bottom.p[1]+top.p[1])/2-left.p[1])>eps)continue;
        const fourth=bottom.links.find(e=>other(e,bottom)===right);if(!fourth)continue;
        for(const e of [first,second,third,fourth])owners.add(e.g.owner);
        // The optional horizontal divider belongs to the same height symbol.
        for(const g of geo)if(g.kind==='line'&&!g.role&&norm(g.layer)===norm(first.g.layer)&&
          (distance(g.a,left.p)<=eps&&distance(g.b,right.p)<=eps||distance(g.b,left.p)<=eps&&distance(g.a,right.p)<=eps))owners.add(g.owner);
      }
    }
  }
  return owners;
}
// v9 · Elevaciones y cortes (pedido de Pipo): las líneas de detalle largas son ejes, rasantes, deslindes y líneas de nivel.
// Pasan a gris (anotación) con sus tramos alineados, las marcas de cota de nivel (cruces y círculos) y las líneas que las unen.
// Solo en capas genéricas (A-DETL, LINEAS GENERALES...): lo dibujado en capas de arquitectura se sigue comparando.
const GUIDE=10000,LINK=3000,MARK=600,NEAR=1000;
function guideOwners(geo,tolerance){
  const owners=new Set(),eps=Math.max(20,tolerance*5);
  const lines=geo.filter(g=>g.kind==='line'&&generic(g.layer)),arcs=geo.filter(g=>g.kind==='arc'&&generic(g.layer));
  const guides=lines.filter(g=>length(g)>=GUIDE);
  if(!guides.length)return owners;
  const toSegment=(p,g)=>{const dx=g.b[0]-g.a[0],dy=g.b[1]-g.a[1],l2=dx*dx+dy*dy;const t=Math.max(0,Math.min(1,((p[0]-g.a[0])*dx+(p[1]-g.a[1])*dy)/l2));return distance(p,[g.a[0]+t*dx,g.a[1]+t*dy]);};
  const toLine=(p,g)=>Math.abs((g.b[0]-g.a[0])*(p[1]-g.a[1])-(g.b[1]-g.a[1])*(p[0]-g.a[0]))/length(g);
  const along=(p,g)=>((p[0]-g.a[0])*(g.b[0]-g.a[0])+(p[1]-g.a[1])*(g.b[1]-g.a[1]))/length(g);
  const straight=g=>Math.abs(g.a[0]-g.b[0])<eps||Math.abs(g.a[1]-g.b[1])<eps;
  const set=new Set(guides);
  // Líneas de nivel horizontales o verticales que llegan a una guía (p. ej. de una marca de nivel al eje).
  for(let step=0;step<2;step++)for(const g of lines){
    if(set.has(g)||length(g)<LINK||!straight(g))continue;
    if([...set].some(h=>toSegment(g.a,h)<eps||toSegment(g.b,h)<eps))set.add(g);
  }
  // Tramos de la misma guía cortados por un texto.
  for(const g of lines){
    if(set.has(g))continue;
    for(const h of guides){const L=length(h);
      if(toLine(g.a,h)<eps&&toLine(g.b,h)<eps&&[g.a,g.b].every(p=>{const t=along(p,h);return t>-L*.5&&t<L*1.5;})){set.add(g);break;}
    }
  }
  for(const g of set)owners.add(g.owner);
  const all=[...set];
  // Marcas de nivel: círculos chicos (concéntricos o junto a una guía) y cruces chicas junto a una guía o a un círculo.
  const nearGuide=p=>all.some(h=>toSegment(p,h)<NEAR);
  const small=arcs.filter(g=>g.r<=MARK/2).slice(0,5000),marks=[];
  for(const g of small){
    const concentric=small.some(h=>h!==g&&Math.abs(h.r-g.r)>5&&distance(h.c,g.c)<eps*1.5);
    if(concentric||nearGuide(g.c)){owners.add(g.owner);marks.push(g.c);}
  }
  const short=lines.filter(g=>!set.has(g)&&length(g)<=MARK).slice(0,20000);
  for(const g of short){
    const mid=[(g.a[0]+g.b[0])/2,(g.a[1]+g.b[1])/2];
    const cross=short.some(h=>h!==g&&distance(mid,[(h.a[0]+h.b[0])/2,(h.a[1]+h.b[1])/2])<eps&&
      Math.abs((g.b[0]-g.a[0])*(h.b[0]-h.a[0])+(g.b[1]-g.a[1])*(h.b[1]-h.a[1]))<length(g)*length(h)*.05);
    if(cross&&(nearGuide(mid)||marks.some(c=>distance(c,mid)<MARK)))owners.add(g.owner);
  }
  return owners;
}
// ---------- v10 · Criterios de la v24 del comparador A·B (pedido de Pipo, 2026-10-19) ----------
// Medidas relativas: los DXF no traen escala de papel. Como en el A·B, el dibujo completo se lee como una lámina
// de un metro de ancho (vista general de unos 4.500 px a 4,5 px por mm de papel).
const SHEET_PX=4500,PX_PER_MM=4.5;
// Ancho del dibujo sin dejar que un objeto perdido lejos lo agrande (percentiles 0,5 y 99,5 de los puntos medios).
function extent(geo){
  const xs=[],ys=[];for(const g of geo){const q=g.kind==='line'?[(g.a[0]+g.b[0])/2,(g.a[1]+g.b[1])/2]:g.c;if(q){xs.push(q[0]);ys.push(q[1]);}}
  if(xs.length<2)return 0;xs.sort((a,b)=>a-b);ys.sort((a,b)=>a-b);const at=(v,f)=>v[Math.min(v.length-1,Math.max(0,Math.round(f*(v.length-1))))];
  return Math.max(at(xs,.995)-at(xs,.005),at(ys,.995)-at(ys,.005));
}
// Hatch explotado en líneas sueltas (LINE por línea del patrón, ya cortadas en el borde, una tras otra).
// Una familia: al menos HL_MIN líneas seguidas del mismo estilo y ángulo, con separación regular (0,4 a 6 mm de papel)
// y extremos que tocan el borde en diagonal; eso deja fuera peldaños, barandas y celosías (terminan en escuadra).
// Una familia de menos de 2·HL_MIN líneas debe tener separación de hasta 2,2 mm (los peldaños de una gradería van más separados).
const HL_MIN=10,HL_MIN_MM=.4,HL_MAX_MM=6,HL_TIGHT_MM=2.2;
function lineHatchOwners(geo){
  const owners=new Set(),E=extent(geo);if(!E)return owners;
  const k=SHEET_PX/E,per=new Map();
  for(const g of geo)per.set(g.owner,(per.get(g.owner)||0)+1);
  // Extremos de todas las líneas (en px de la vista general), para reconocer peldaños: sus líneas terminan en la esquina de una contrahuella.
  const ends=new Map(),ekey=q=>Math.round(q[0]*k/.6)+','+Math.round(q[1]*k/.6);
  for(const g of geo)if(g.kind==='line')for(const q of [g.a,g.b]){const kk=ekey(q);if(!ends.has(kk))ends.set(kk,[]);ends.get(kk).push(g);}
  const corner=(g,ux,uy)=>[g.a,g.b].some(q=>{const [i,j]=ekey(q).split(',').map(Number);for(let di=-1;di<=1;di++)for(let dj=-1;dj<=1;dj++)for(const h of ends.get((i+di)+','+(j+dj))||[]){
    if(h===g)continue;const hx=h.b[0]-h.a[0],hy=h.b[1]-h.a[1],L=Math.hypot(hx,hy);if(!L||Math.abs(hx*ux+hy*uy)/L>.1)continue;
    if(Math.min(Math.hypot(h.a[0]-q[0],h.a[1]-q[1]),Math.hypot(h.b[0]-q[0],h.b[1]-q[1]))*k<=.3)return true;}return false;});
  const open=[],runs=[];
  for(const g of geo){
    if(g.kind!=='line'||per.get(g.owner)!==1)continue;
    const a=[g.a[0]*k,g.a[1]*k],b=[g.b[0]*k,g.b[1]*k],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);if(len<.5)continue;
    let th=Math.atan2(dy,dx);if(th<0)th+=Math.PI;if(th>=Math.PI)th-=Math.PI;
    const tol=Math.max(.005,.3/len),col=g.layer+'|'+g.sourceColor+'|'+(g.sourceRGB??'');let run=null;
    for(let i=open.length-1;i>=0;i--){const r=open[i];if(g.owner-r.last>6){open.splice(i,1);continue;}
      const d=Math.abs(r.th-th);if(r.col===col&&Math.min(d,Math.PI-d)<tol){run=r;break;}}
    if(!run){run={col,th,ls:[]};open.push(run);runs.push(run);}
    if(len>=20&&!run.sure){run.th=th;run.sure=true;}
    run.ls.push({g,a,b});run.last=g.owner;
  }
  const median=r=>{const long=r.ls.map(o=>{const dx=o.b[0]-o.a[0],dy=o.b[1]-o.a[1];let t=Math.atan2(dy,dx);t-=Math.PI*Math.round((t-r.th)/Math.PI);return{t,len:Math.hypot(dx,dy)};}).filter(o=>o.len>=20).map(o=>o.t).sort((x,y)=>x-y);return long.length?long[long.length>>1]:r.th;};
  for(let i=runs.length-1;i>0;i--){
    const r=runs[i],q=runs[i-1],first=r.ls[0].g.owner;
    if(r.col!==q.col||first>q.last+6||first<q.ls[0].g.owner)continue;
    const d=Math.abs(median(r)-median(q));if(Math.min(d,Math.PI-d)>.012)continue;
    q.ls.push(...r.ls);q.last=Math.max(q.last,r.last);q.joined=true;runs.splice(i,1);
  }
  for(const r of runs){
    if(r.ls.length<HL_MIN)continue;if(r.joined)r.th=median(r);
    const ux=Math.cos(r.th),uy=Math.sin(r.th);
    const ls=r.ls.map(o=>{const sa=o.a[0]*ux+o.a[1]*uy,sb=o.b[0]*ux+o.b[1]*uy;return{o,off:(-(o.a[0]+o.b[0])*uy+(o.a[1]+o.b[1])*ux)/2,s0:Math.min(sa,sb),s1:Math.max(sa,sb)};}).sort((x,y)=>x.off-y.off);
    const rows=[];
    for(const l of ls){const w=rows[rows.length-1];if(w&&l.off-w.off<=.3){w.s0=Math.min(w.s0,l.s0);w.s1=Math.max(w.s1,l.s1);w.ls.push(l.o);}else rows.push({off:l.off,s0:l.s0,s1:l.s1,ls:[l.o]});}
    if(rows.length<HL_MIN)continue;
    const gaps=[];for(let i=1;i<rows.length;i++)gaps.push(rows[i].off-rows[i-1].off);
    let sp=0,best=0;const spMin=Math.max(1.5,HL_MIN_MM*PX_PER_MM);
    for(const g of gaps){if(g<spMin||g>HL_MAX_MM*PX_PER_MM)continue;const c=gaps.filter(h=>Math.abs(h-g)<=Math.max(.3,.08*g)).length;if(c>best){best=c;sp=g;}}
    if(!sp)continue;
    const near=gaps.filter(h=>Math.abs(h-sp)<=Math.max(.3,.08*sp)).sort((x,y)=>x-y);sp=near[near.length>>1];
    const tol=Math.max(.35,.12*sp),phase=x=>((x%sp)+sp)%sp;
    const byPh=rows.map(w=>({w,ph:phase(w.off)})).sort((x,y)=>x.ph-y.ph),groups=[];
    for(const e of byPh){const g=groups[groups.length-1];if(g&&e.ph-g.last<=tol){g.rows.push(e.w);g.last=e.ph;}else groups.push({rows:[e.w],first:e.ph,last:e.ph});}
    if(groups.length>1){const g0=groups[0],gz=groups[groups.length-1];if(g0.first+sp-gz.last<=tol){g0.rows.push(...gz.rows);groups.pop();}}
    for(const g of groups){
      const rw=g.rows.sort((x,y)=>x.off-y.off);if(rw.length<HL_MIN)continue;
      let regular=0,next=0,slant=0;
      for(let i=1;i<rw.length;i++){
        const d=rw[i].off-rw[i-1].off,m=Math.round(d/sp);
        if(m>=1&&m<=4&&Math.abs(d-m*sp)<=tol*Math.max(1,m/2)){regular++;if(m===1)next++;}
        if(Math.abs(rw[i].s0-rw[i-1].s0)>.3*d+.3||Math.abs(rw[i].s1-rw[i-1].s1)>.3*d+.3)slant++;
      }
      if(regular<.75*(rw.length-1)||next<.6*(rw.length-1))continue;
      if(slant<.5*(rw.length-1))continue;
      if(rw.length<2*HL_MIN&&sp>HL_TIGHT_MM*PX_PER_MM)continue;
      // v10 · Peldaños de una gradería o escalera en corte: la mayoría de sus líneas termina en la esquina de una línea perpendicular
      // (la contrahuella). Las líneas de un hatch terminan a mitad del borde.
      const fam=rw.flatMap(w=>w.ls);if(fam.filter(o=>corner(o.g,ux,uy)).length>=.5*fam.length)continue;
      for(const o of fam)owners.add(o.g.owner);
    }
  }
  return owners;
}
// Pilar relleno (criterio v24): un relleno sólido chico y compacto es un elemento, no hatch; se compara aunque Hatchs esté apagado.
// Cada contorno: 4πA/P² ≥ 0,62 (cuadrado 0,79; rectángulo 1:2 0,70), lado del cuadrado de igual área ≥ 1,2 mm de papel y lado mayor ≤ 15 mm.
const PILLAR_ROUND=.62,PILLAR_MM=[1.2,15];
function pillar(loops,E){
  if(!E)return false;const mm=E/(SHEET_PX/PX_PER_MM),P=(loops||[]).filter(p=>p.length>=3);
  if(!P.length||P.length>64)return false;
  return P.every(p=>{let a=0,per=0;for(let i=0;i<p.length;i++){const q=p[i],r=p[(i+1)%p.length];a+=q[0]*r[1]-r[0]*q[1];per+=Math.hypot(r[0]-q[0],r[1]-q[1]);}
    a=Math.abs(a)/2;const xs=p.map(q=>q[0]),ys=p.map(q=>q[1]),big=Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys));
    return per>0&&4*Math.PI*a/(per*per)>=PILLAR_ROUND&&Math.sqrt(a)>=PILLAR_MM[0]*mm&&big<=PILLAR_MM[1]*mm;});
}
// Textos de nivel: "NPT ±0.00", "NIVEL 5310", "H9 ALTURA 39.40M", "+2,50"
const LEVEL_RE=/^\s*(?:(?:n\.?\s?p\.?\s?[tsn]|n\.?\s?s\.?\s?l|nivel|level|niv)\.?(?:[^a-z].{0,22})?|(?:\S{1,4}\s+)?(?:altura|cota)\b.{0,24}|[±+-]\s*\d+(?:[.,]\d+)?\s*m?)\s*$/i;
// Caja aproximada de un texto (Arial: unas 0,78 alturas de mayúscula por letra), en su propio sentido.
function textFrame(t){
  const lines=String(t.s||'').split('\n'),h=t.h,W=Math.max(1,...lines.map(s=>s.length))*h*.78,H=h+(lines.length-1)*h*5/3;
  const ux=Math.cos(t.rot||0),uy=Math.sin(t.rot||0),dx=t.ha===1?-W/2:t.ha===2?-W:0;
  const dy=t.multi?(t.va===3?-H:t.va===2?-H/2:0):(t.va===3?-h:t.va===2?-h/2:0);
  const o=[t.p[0]+dx*ux-dy*uy,t.p[1]+dx*uy+dy*ux],c=[o[0]+W/2*ux-H/2*uy,o[1]+W/2*uy+H/2*ux];
  const pts=[o,[o[0]+W*ux,o[1]+W*uy],[o[0]+W*ux-H*uy,o[1]+W*uy+H*ux],[o[0]-H*uy,o[1]+H*ux]];
  const xs=pts.map(q=>q[0]),ys=pts.map(q=>q[1]);
  return{o,c,u:[ux,uy],W,H,h,bb:[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)],fx:q=>(q[0]-o[0])*ux+(q[1]-o[1])*uy,fy:q=>-(q[0]-o[0])*uy+(q[1]-o[1])*ux};
}
const boxGap=(a,b)=>Math.max(0,a[0]-b[2],b[0]-a[2],a[1]-b[3],b[1]-a[3]);
const segDist=(p,a,b)=>{const vx=b[0]-a[0],vy=b[1]-a[1],l=vx*vx+vy*vy,t=l?Math.max(0,Math.min(1,((p[0]-a[0])*vx+(p[1]-a[1])*vy)/l)):0;return Math.hypot(a[0]+t*vx-p[0],a[1]+t*vy-p[1]);};
function inside(p,v){let c=false;for(let i=0,j=v.length-1;i<v.length;j=i++){const a=v[i],b=v[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])c=!c;}return c;}
const ring=v=>{const cx=v.reduce((a,q)=>a+q[0],0)/v.length,cy=v.reduce((a,q)=>a+q[1],0)/v.length;return v.slice().sort((p,q)=>Math.atan2(p[1]-cy,p[0]-cx)-Math.atan2(q[1]-cy,q[0]-cx));};
// Etiquetas en rombo o romboide con texto y marcas de nivel junto a textos de nivel (criterio v24 para DXF:
// en capas que no son de anotación solo se buscan por forma estas dos; burbujas y cotas por forma daban falsos positivos).
// Devuelve los dueños (entidades) cuyas líneas son todas parte de una etiqueta, una marca o su línea de nivel.
function shapeNoteOwners(geo,texts){
  const owners=new Set();if(!texts?.length||!geo.length)return owners;
  const T=texts.filter(t=>t.h>0&&String(t.s||'').trim()).map(t=>({t,f:textFrame(t)}));if(!T.length)return owners;
  const index=new Map(geo.map((g,n)=>[g,n])),hs=T.map(x=>x.f.h).sort((a,b)=>a-b),cell=Math.max(hs[hs.length>>1]*8,1e-6),grid=new Map(),per=new Map();
  const key=(i,j)=>i+','+j;
  geo.forEach((g,n)=>{per.set(g.owner,(per.get(g.owner)||0)+1);
    const bb=g.kind==='line'?[Math.min(g.a[0],g.b[0]),Math.min(g.a[1],g.b[1]),Math.max(g.a[0],g.b[0]),Math.max(g.a[1],g.b[1])]:[g.c[0]-g.r,g.c[1]-g.r,g.c[0]+g.r,g.c[1]+g.r];
    if((bb[2]-bb[0])>cell*20||(bb[3]-bb[1])>cell*20)return;
    for(let i=Math.floor(bb[0]/cell);i<=Math.floor(bb[2]/cell);i++)for(let j=Math.floor(bb[1]/cell);j<=Math.floor(bb[3]/cell);j++){const k=key(i,j);if(!grid.has(k))grid.set(k,[]);grid.get(k).push(n);}});
  const near=b=>{const out=new Set();for(let i=Math.floor(b[0]/cell);i<=Math.floor(b[2]/cell);i++)for(let j=Math.floor(b[1]/cell);j<=Math.floor(b[3]/cell);j++)for(const n of grid.get(key(i,j))||[])out.add(n);return[...out].map(n=>geo[n]);};
  const marked=new Set();
  // Figuras cerradas de 3 o 4 lados armadas con las líneas cercanas, o círculos.
  const shapes=(gs,eps)=>{
    const lines=gs.filter(g=>g.kind==='line'),nodes=[],node=p=>{for(const n of nodes)if(Math.hypot(n.p[0]-p[0],n.p[1]-p[1])<=eps)return n;const n={p,links:[]};nodes.push(n);return n;};
    for(const g of lines){if(Math.hypot(g.b[0]-g.a[0],g.b[1]-g.a[1])<=eps)continue;const a=node(g.a),b=node(g.b);if(a===b)continue;const e={a,b,g};a.links.push(e);b.links.push(e);}
    const other=(e,n)=>e.a===n?e.b:e.a,out=[],seen=new Set();
    for(const n0 of nodes)for(const e1 of n0.links){const n1=other(e1,n0);
      for(const e2 of n1.links){if(e2===e1)continue;const n2=other(e2,n1);if(n2===n0)continue;
        for(const e3 of n2.links){if(e3===e2)continue;const n3=other(e3,n2);
          const close=(es,vs)=>{const id=es.map(e=>index.get(e.g)).sort((a,b)=>a-b).join('|');if(seen.has(id))return;seen.add(id);out.push({v:vs.map(n=>n.p),members:es.map(e=>e.g)});};
          if(n3===n0){close([e1,e2,e3],[n0,n1,n2]);continue;}
          if(n3===n1)continue;
          for(const e4 of n3.links){if(e4===e3||other(e4,n3)!==n0)continue;close([e1,e2,e3,e4],[n0,n1,n2,n3]);}
        }}}
    for(const g of gs)if(g.kind==='arc'&&Math.abs(g.sweep)>=Math.PI*2-1e-3)out.push({round:true,c:g.c,r:g.r,members:[g]});
    for(const y of out){if(y.round){y.bb=[y.c[0]-y.r,y.c[1]-y.r,y.c[0]+y.r,y.c[1]+y.r];y.v=[];}else{y.v=ring(y.v);const xs=y.v.map(q=>q[0]),ys=y.v.map(q=>q[1]);y.bb=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];}
      y.size=Math.max(y.bb[2]-y.bb[0],y.bb[3]-y.bb[1]);y.cx=(y.bb[0]+y.bb[2])/2;y.cy=(y.bb[1]+y.bb[3])/2;}
    return out;
  };
  const slantTag=y=>!y.round&&y.v.length===4&&y.v.every((q,i,v)=>{const a=v[(i+3)%4],b=v[(i+1)%4],ax=a[0]-q[0],ay=a[1]-q[1],bx=b[0]-q[0],by=b[1]-q[1],c=Math.abs(ax*bx+ay*by)/(Math.hypot(ax,ay)*Math.hypot(bx,by)||1);return c>.15&&c<.95;});
  const take=gs=>{for(const g of gs)marked.add(g);};
  for(const {t,f} of T){
    const h=f.h,eps=Math.max(.04*h,1e-6),r=7*h,pool=near([f.c[0]-r,f.c[1]-r,f.c[0]+r,f.c[1]+r]);if(pool.length>3000)continue;
    const small=pool.filter(g=>g.kind==='line'?Math.hypot(g.b[0]-g.a[0],g.b[1]-g.a[1])<=7.5*h:g.r<=4*h);if(small.length>600)continue;
    const ys=shapes(small,eps);
    // 1. etiqueta en rombo o romboide: el texto adentro del polígono, hasta 7 alturas de texto
    for(const y of ys){
      if(!slantTag(y))continue;const w=y.bb[2]-y.bb[0],hh=y.bb[3]-y.bb[1],g=.2*h;
      if(y.size<1*h||y.size>7*h||Math.min(w,hh)<.25*y.size)continue;
      if(f.bb[0]<y.bb[0]-g||f.bb[1]<y.bb[1]-g||f.bb[2]>y.bb[2]+g||f.bb[3]>y.bb[3]+g)continue;
      if(Math.abs(f.c[0]-y.cx)>.3*w||Math.abs(f.c[1]-y.cy)>.3*hh||!inside(f.c,y.v))continue;
      take(y.members);
    }
    // 2. marca de nivel (triángulo, rombo o círculo) junto a un texto de nivel, y la línea de nivel
    if(!LEVEL_RE.test(String(t.s).trim()))continue;
    const along=(p,q)=>Math.abs((q[0]-p[0])*f.u[0]+(q[1]-p[1])*f.u[1])/(Math.hypot(q[0]-p[0],q[1]-p[1])||1);
    const lines=pool.filter(g=>g.kind==='line');
    const levelMark=y=>{
      if(y.round)return true;const v=y.v,n=v.length;if(n!==3&&n!==4)return false;
      const e=v.map((q,i)=>Math.hypot(v[(i+1)%n][0]-q[0],v[(i+1)%n][1]-q[1]));
      if(n===3){const k=[0,1,2].find(i=>along(v[i],v[(i+1)%3])>.98);if(k===undefined)return false;const e1=e[(k+1)%3],e2=e[(k+2)%3];if(Math.max(e1,e2)>1.3*Math.min(e1,e2))return false;}
      else{if(Math.max(...e)>1.6*Math.min(...e))return false;const d1=along(v[0],v[2]),d2=along(v[1],v[3]);if(Math.max(d1,d2)<.97||Math.min(d1,d2)>.25)return false;}
      const att=[];for(const q of v)for(const s of lines){const L=Math.hypot(s.b[0]-s.a[0],s.b[1]-s.a[1]);if(L<=1.5*y.size||y.members.includes(s)||att.includes(s))continue;
        if(Math.min(Math.hypot(s.a[0]-q[0],s.a[1]-q[1]),Math.hypot(s.b[0]-q[0],s.b[1]-q[1]))<=eps*2)att.push(s);}
      const ux=s=>{const L=Math.hypot(s.b[0]-s.a[0],s.b[1]-s.a[1]);return[(s.b[0]-s.a[0])/L,(s.b[1]-s.a[1])/L];};
      return att.length<=2&&att.every(s=>{const a=ux(s),b=ux(att[0]);return Math.abs(a[0]*b[0]+a[1]*b[1])>.998;});
    };
    const marks=[];
    for(const y of ys)if(y.size>=.3*h&&y.size<=4.2*h&&boxGap(y.bb,f.bb)<=2.5*h&&!y.members.some(m=>marked.has(m)&&!slantTag(y))&&levelMark(y)){take(y.members);marks.push(y);}
    // la línea bajo el texto: sale de su marca o tiene un extremo libre (una línea de piso o losa toca otras líneas)
    const free=(q,s)=>!pool.some(n=>n!==s&&(n.kind!=='line'||Math.hypot(n.b[0]-n.a[0],n.b[1]-n.a[1])>=eps)&&(n.kind==='line'?segDist(q,n.a,n.b):Math.abs(Math.hypot(q[0]-n.c[0],q[1]-n.c[1])-n.r))<=eps&&
      !(n.kind==='line'&&((Math.hypot(n.a[0]-s.a[0],n.a[1]-s.a[1])<=eps&&Math.hypot(n.b[0]-s.b[0],n.b[1]-s.b[1])<=eps)||(Math.hypot(n.a[0]-s.b[0],n.a[1]-s.b[1])<=eps&&Math.hypot(n.b[0]-s.a[0],n.b[1]-s.a[1])<=eps))));
    const byMark=s=>marks.some(y=>segDist([y.cx,y.cy],s.a,s.b)<=.5*y.size||y.members.some(m=>m.kind==='line'?Math.min(segDist(s.a,m.a,m.b),segDist(s.b,m.a,m.b))<=eps*2:Math.min(...[s.a,s.b].map(q=>Math.abs(Math.hypot(q[0]-m.c[0],q[1]-m.c[1])-m.r)))<=eps*2));
    for(const s of lines){
      const L=Math.hypot(s.b[0]-s.a[0],s.b[1]-s.a[1]);if(!L||Math.abs(((s.b[0]-s.a[0])*f.u[0]+(s.b[1]-s.a[1])*f.u[1])/L)<.999)continue;
      if(!byMark(s)&&(L>15*h||!free(s.a,s)&&!free(s.b,s)))continue;// una línea de piso larga con un extremo suelto no es línea de nivel
      const ya=f.fy(s.a),yb=f.fy(s.b),xa=f.fx(s.a),xb=f.fx(s.b);
      if(Math.max(ya,yb)<=.35*h&&Math.min(ya,yb)>=-1*h&&Math.max(xa,xb)>=-.5*h&&Math.min(xa,xb)<=f.W+.5*h)marked.add(s);
    }
  }
  // Un dueño pasa a anotación solo si todas sus líneas quedaron marcadas (un muro dibujado en polilínea no se parte).
  const count=new Map();for(const g of marked)count.set(g.owner,(count.get(g.owner)||0)+1);
  for(const [o,n] of count)if(n>=per.get(o))owners.add(o);
  return owners;
}
root.RYAAnnotations={layer,block,referenceBlocks,slopeOwners,symbolOwners,diamondOwners,guideOwners,lineHatchOwners,shapeNoteOwners,pillar,extent,textFrame,LEVEL_RE};
if(typeof module!=='undefined'&&module.exports)module.exports=root.RYAAnnotations;
})(typeof self!=='undefined'?self:globalThis);
