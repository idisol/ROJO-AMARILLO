/* VialAG v6 · reglas de Pipo: muebles, fuera del terreno y tipo de vista. Nunca usa textos para comparar. */
(function(root){
'use strict';
const norm=s=>(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase();
// Nombre de capa sin el prefijo de xref unido ("Xref_05$0$I-FURN" → "I-FURN").
const own=s=>norm(s).split('$').pop();

/* ---------- Muebles: solo cuando es seguro ---------- */
const FURN=/(^|[^A-Z])(MUEBLES?|MOBILIARIOS?|AMOBLAMIENTO|FURN|FURNITURE)([^A-Z]|$)/;
// Lo que se parece a un mueble pero es proyecto: cocinas, closets, sanitarios, equipos, tabiques, puertas.
const NOT_FURN=/COCINA|KITCHEN|CLOSET|CASEWORK|(^|[^A-Z])CASE([^A-Z]|$)|LAVAPLATO|LAVAVAJILLA|LAVADORA|WASHER|REFRIG|ESTUFA|HORNO|QUEMADOR|ENCIMERA|SINK|LAVAMANO|LAVATORIO|(^|[^A-Z])WC([^A-Z]|$)|TOILET|INODORO|DUCHA|SHOWER|(^|[^A-Z])TINA([^A-Z]|$)|BANERA|(^|[^A-Z])BATH|RECEPTACULO|SANR|PLUMB|SANITARI|TABIQUE|MURO|WALL|PUERTA|DOOR|VENTANA|WINDOW|EQPM|EQUIP|GABINETE|ASCENSOR|ELEVATOR|ESCALERA|STAIR|SHAFT/;
const furnitureLayer=s=>FURN.test(own(s))&&!NOT_FURN.test(own(s));
const notFurniture=s=>NOT_FURN.test(norm(s));
const REVIT_FURNITURE=-2000080;

/* ---------- Límite del terreno ---------- */
const boundaryLayer=s=>{const n=own(s);return /(^|[^A-Z])LIMITES?([^A-Z]+(DEL?[^A-Z]+)?(PREDIAL|TERRENO|PREDIO|LOTE|SITIO|PROPIEDAD))?$/.test(n)||
  /DESLINDES?|LINEA[^A-Z]*(DE[^A-Z]*)?CIERR[EO]|LINEA[^A-Z]*OFICIAL|LINEA[^A-Z]*(DE[^A-Z]*)?EDIFICACION|PROP(ERTY)?[^A-Z]*LINES?|SITE[^A-Z]*PROP|(^|[^A-Z])C[^A-Z]PROP([^A-Z]|$)|(^|[^A-Z])PROPERTY([^A-Z]|$)/.test(n);};
const wallLayer=s=>/MURO|WALL|HORMIGON|CONCRETE|CONCRETO|COLUMNA|COLS|PILAR/.test(own(s))&&!/PATT|HATCH/.test(own(s));
/* ---------- Barandas (v7) ---------- */
// Capa o bloque de baranda: A-FLOR-HRAL de Revit, BARANDA, PASAMANO, Railing / Top Rail. RIEL no (es otra cosa).
const RAIL=/(^|[^A-Z])(HRAL|BARANDAS?|BARANDILLAS?|BARANDAL(ES)?|PASAMANOS?|RAILINGS?|HANDRAILS?|GUARDRAILS?|RAIL)([^A-Z]|$)/;
const railName=s=>RAIL.test(own(s));
const wallFill=f=>/MURO|WALL|HORMIGON|CONCRETE|CONCRETO/.test(own(f.layer))||f.revitCategory===-2000011;

/* ---------- Tipo de vista ---------- */
function viewOf(name){
  const n=norm(name);
  if(/ELEVACION|ELEVATION|FACHADA/.test(n))return 'elevation';
  if(/(^|[^A-Z])(CORTES?|SECCION|SECTION)([^A-Z]|$)/.test(n))return 'section';
  if(/NIVEL|PISO|PLANTA|LEVEL|FLOOR|SUBTERRANEO|CUBIERTA|ZOCALO/.test(n))return 'plan';
  return null;
}
function detectView(dxf){
  // 1. Revit agrega la vista al final del nombre del bloque: "Familia - Tipo-12345678-ELEVACION NORTE".
  const score={plan:0,elevation:0,section:0};
  for(const name of Object.keys(dxf.blocks||{})){
    const m=name.match(/-(?:\d{4,}|V\d+)-(.+)$/);if(!m)continue;
    const v=viewOf(m[1]);if(v)score[v]++;
  }
  const best=Object.entries(score).sort((a,b)=>b[1]-a[1])[0];
  if(best[1]>=3&&best[1]>=2*Object.values(score).filter(v=>v!==best[1]).reduce((a,b)=>Math.max(a,b),0))return{type:best[0],source:'bloques'};
  // 2. Título: los textos más grandes del dibujo (solo para clasificar, nunca para comparar).
  const texts=(dxf.entities||[]).filter(e=>(e.type==='TEXT'||e.type==='MTEXT')&&e.text).map(e=>({h:e.textHeight||e.height||0,s:e.text}));
  texts.sort((a,b)=>b.h-a.h);
  for(const t of texts.slice(0,6)){const v=viewOf(t.s.replace(/\\[A-Za-z][^;]*;/g,''));if(v)return{type:v,source:'titulo'};}
  return{type:'plan',source:null};
}

/* ---------- Geometría ---------- */
const TAU=2*Math.PI;
const pointAt=(g,t)=>g.kind==='line'?[g.a[0]+(g.b[0]-g.a[0])*t,g.a[1]+(g.b[1]-g.a[1])*t]:[g.c[0]+g.r*Math.cos(g.start+g.sweep*t),g.c[1]+g.r*Math.sin(g.start+g.sweep*t)];
const cut=(g,a,b)=>g.kind==='line'?{...g,a:pointAt(g,a),b:pointAt(g,b)}:{...g,start:g.start+g.sweep*a,sweep:g.sweep*(b-a)};
const len=g=>g.kind==='arc'?Math.abs(g.sweep)*g.r:Math.hypot(g.b[0]-g.a[0],g.b[1]-g.a[1]);
const ringArea=r=>{let a=0;for(let i=0;i<r.length;i++){const p=r[i],q=r[(i+1)%r.length];a+=p[0]*q[1]-q[0]*p[1];}return a/2;};
function insideRing(p,ring){
  let yes=false;const [x,y]=p;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[j],b=ring[i];
    if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])yes=!yes;}
  return yes;
}
function chords(g){
  if(g.kind==='line')return[[g.a,g.b]];
  const n=Math.max(4,Math.ceil(Math.abs(g.sweep)/(Math.PI/16))),out=[];
  for(let i=0;i<n;i++)out.push([pointAt(g,i/n),pointAt(g,(i+1)/n)]);return out;
}
// Une las líneas de las capas de límite y devuelve los contornos cerrados (envolventes) que forman.
function rings(segs,tol){
  const cell=tol*2,grid=new Map(),nodes=[];
  const node=p=>{
    const x=Math.floor(p[0]/cell),y=Math.floor(p[1]/cell);
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const n of grid.get((x+i)+','+(y+j))||[])if(Math.hypot(n.p[0]-p[0],n.p[1]-p[1])<=tol)return n;
    const n={p,id:nodes.length,adj:new Set()};nodes.push(n);const k=x+','+y;if(!grid.has(k))grid.set(k,[]);grid.get(k).push(n);return n;
  };
  for(const [a,b]of segs){const u=node(a),v=node(b);if(u!==v){u.adj.add(v);v.adj.add(u);}}
  // Quita colas sueltas (el cierre que sigue más allá del terreno, por ejemplo).
  let changed=true;while(changed){changed=false;for(const n of nodes)if(n.adj.size===1){const [m]=n.adj;m.adj.delete(n);n.adj.clear();changed=true;}}
  const live=nodes.filter(n=>n.adj.size>=2);if(!live.length)return[];
  // Recorrido de caras de un grafo plano: cada arista dirigida pertenece a una cara.
  const ang=(u,v)=>Math.atan2(v.p[1]-u.p[1],v.p[0]-u.p[0]);
  const order=new Map(live.map(n=>[n,[...n.adj].sort((a,b)=>ang(n,a)-ang(n,b))]));
  const seen=new Set(),out=[];
  for(const u of live)for(const v of order.get(u)){
    if(seen.has(u.id+'>'+v.id))continue;
    const ring=[];let a=u,b=v,guard=0;
    while(!seen.has(a.id+'>'+b.id)&&guard++<100000){
      seen.add(a.id+'>'+b.id);ring.push(a.p);
      const around=order.get(b),i=around.indexOf(a);
      const next=around[(i-1+around.length)%around.length];a=b;b=next;
    }
    if(ring.length>=3)out.push(ring);
  }
  return out;
}
function wallShare(plan,test){
  let total=0,inn=0;
  for(const g of plan.geo){if(!wallLayer(g.layer))continue;const L=len(g);total+=L;if(test(pointAt(g,.5)))inn+=L;}
  return total?inn/total:0;
}
/* Busca el terreno en A y, si no, en B ya alineado. Devuelve un anillo (planta) o una franja en X (elevación/corte). */
// Agranda el terreno 50 cm hacia afuera: el muro medianero dibujado sobre la línea del terreno sigue dentro.
const MARGIN=500;
function grow(ring,F){
  if(!F||!F.operation)return ring;
  const parts=[[ring.concat([ring[0]])]];
  for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length],L=Math.hypot(b[0]-a[0],b[1]-a[1]);if(!L)continue;
    const nx=-(b[1]-a[1])/L*MARGIN,ny=(b[0]-a[0])/L*MARGIN;
    parts.push([[[a[0]+nx,a[1]+ny],[b[0]+nx,b[1]+ny],[b[0]-nx,b[1]-ny],[a[0]-nx,a[1]-ny],[a[0]+nx,a[1]+ny]]]);
    const m=MARGIN;parts.push([[[a[0]-m,a[1]-m],[a[0]+m,a[1]-m],[a[0]+m,a[1]+m],[a[0]-m,a[1]+m],[a[0]-m,a[1]-m]]]);
  }
  try{const u=F.operation('union',...parts).sort((p,q)=>Math.abs(ringArea(q[0]))-Math.abs(ringArea(p[0])))[0];return u[0].slice(0,-1);}catch{return ring;}
}
function findLot(A,B,view,F){
  const tries=[['A',A],['B',B]];
  for(const [k,plan] of tries){
    const bgeo=(plan.grayGeo||[]).filter(g=>g.boundary);if(!bgeo.length)continue;
    const layers=[...new Set(bgeo.map(g=>g.layer))];
    if(view==='plan'){
      const segs=bgeo.flatMap(chords),cands=rings(segs,50).map(r=>({r,area:Math.abs(ringArea(r))})).sort((a,b)=>b.area-a.area);
      for(const c of cands){
        if(c.area<4e6)break;// menos de 4 m²: no es un terreno
        // Se mide con el terreno ya agrandado: un muro medianero sobre la línea cuenta como adentro.
        const ring=grow(c.r,F),bb=[Math.min(...ring.map(p=>p[0])),Math.min(...ring.map(p=>p[1])),Math.max(...ring.map(p=>p[0])),Math.max(...ring.map(p=>p[1]))];
        const test=p=>p[0]>=bb[0]&&p[0]<=bb[2]&&p[1]>=bb[1]&&p[1]<=bb[3]&&insideRing(p,ring);
        const share=Math.min(wallShare(A,test),wallShare(B,test)||1);
        if(share>=.75)return{ring,bb,test,from:k,layers,mode:'plan',share};
      }
    }else{
      const xs=bgeo.flatMap(chords).flat().map(p=>p[0]),x0=Math.min(...xs),x1=Math.max(...xs);
      if(x1-x0<2000)continue;
      const test=p=>p[0]>=x0-MARGIN&&p[0]<=x1+MARGIN;
      const share=Math.min(wallShare(A,test),wallShare(B,test)||1);
      if(share>=.75){
        const y0=Math.min(A.bounds[1],B.bounds[1])-1e6,y1=Math.max(A.bounds[3],B.bounds[3])+1e6;
        const ring=[[x0-MARGIN,y0],[x1+MARGIN,y0],[x1+MARGIN,y1],[x0-MARGIN,y1]];
        return{ring,bb:[x0-MARGIN,y0,x1+MARGIN,y1],test,from:k,layers,mode:'band',share};
      }
    }
  }
  return null;
}
function crossings(g,ring,values){
  const segs=chords(g);
  for(let s=0;s<segs.length;s++){
    const [p,q]=segs[s],ux=q[0]-p[0],uy=q[1]-p[1];
    for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length],dx=b[0]-a[0],dy=b[1]-a[1],den=ux*dy-uy*dx;
      if(Math.abs(den)<1e-12)continue;
      const qx=a[0]-p[0],qy=a[1]-p[1],t=(qx*dy-qy*dx)/den,u=(qx*uy-qy*ux)/den;
      if(t>=0&&t<=1&&u>=0&&u<=1)values.push((s+t)/segs.length);
    }
  }
}
// Separa una lista de líneas/arcos en lo que queda dentro y fuera del terreno.
function splitGeo(list,lot){
  const inside=[],outside=[],[x0,y0,x1,y1]=lot.bb;
  for(const g of list||[]){
    const pts=g.kind==='line'?[g.a,g.b]:[g.c];const r=g.kind==='arc'?g.r:0;
    if(pts.every(p=>p[0]+r<x0||p[0]-r>x1)||pts.every(p=>p[1]+r<y0||p[1]-r>y1)){outside.push(g);continue;}
    const values=[0,1];crossings(g,lot.ring,values);values.sort((a,b)=>a-b);
    if(values.length===2){(lot.test(pointAt(g,.5))?inside:outside).push(g);continue;}
    for(let i=1;i<values.length;i++){const a=values[i-1],b=values[i];if(b-a<1e-9)continue;
      (lot.test(pointAt(g,(a+b)/2))?inside:outside).push(cut(g,a,b));}
  }
  return{inside,outside};
}
function splitFills(list,lot,F){
  const inside=[],outside=[],mask=[[lot.ring.concat([lot.ring[0]])]];
  for(const f of list||[]){
    const pts=f.loops.flat();
    if(pts.every(p=>lot.test(p))){inside.push(f);continue;}
    if(pts.every(p=>!lot.test(p))&&!pts.some(p=>p[0]>=lot.bb[0]&&p[0]<=lot.bb[2]&&p[1]>=lot.bb[1]&&p[1]<=lot.bb[3])){outside.push(f);continue;}
    let mp;try{mp=F.geometry(f);}catch{inside.push(f);continue;}
    for(const p of F.operation('intersection',mp,mask))if(F.polyArea(p)>1e-6)inside.push({...f,loops:p});
    for(const p of F.operation('difference',mp,mask))if(F.polyArea(p)>1e-6)outside.push({...f,loops:p});
  }
  return{inside,outside};
}
/* Pasa a gris todo lo de A y B que queda fuera del terreno. A sigue sin dibujarse en C, como sus textos. */
function applyLot(A,B,view,F){
  const lot=findLot(A,B,view,F);if(!lot)return{A,B,info:{found:false}};
  const out={};let grayLength=0;
  for(const [k,plan] of [['A',A],['B',B]]){
    const g=splitGeo(plan.geo,lot),f=splitFills(plan.fills,lot,F);
    grayLength+=g.outside.reduce((n,x)=>n+len(x),0);
    out[k]={...plan,geo:g.inside,fills:f.inside,grayGeo:[...plan.grayGeo,...g.outside.map(x=>({...x,annotation:true,outside:true}))],grayFills:[...(plan.grayFills||[]),...f.outside.map(x=>({...x,annotation:true,outside:true}))]};
  }
  return{A:out.A,B:out.B,info:{found:true,from:lot.from,layers:lot.layers,mode:lot.mode,grayLength,ring:lot.ring}};
}
root.RYARules={norm,railName,furnitureLayer,notFurniture,REVIT_FURNITURE,boundaryLayer,wallLayer,wallFill,detectView,viewOf,rings,findLot,applyLot,splitGeo};
if(typeof module!=='undefined'&&module.exports)module.exports=root.RYARules;
})(typeof self!=='undefined'?self:globalThis);
