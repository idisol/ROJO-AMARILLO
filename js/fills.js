/* VialAG · clasificación de superficies. Conserva hatchs completos y parciales. */
(function(root){
'use strict';
const PC=root.polygonClipping||(typeof require==='function'?require('../vendor/polygon-clipping.umd.min.js'):null);
const ringArea=r=>{let a=0;for(let i=0;i<r.length-1;i++)a+=r[i][0]*r[i+1][1]-r[i+1][0]*r[i][1];return a/2;};
const polyArea=p=>Math.max(0,Math.abs(ringArea(p[0]))-p.slice(1).reduce((n,r)=>n+Math.abs(ringArea(r)),0));
const perimeter=p=>p.reduce((n,r)=>n+r.slice(1).reduce((s,v,i)=>s+Math.hypot(v[0]-r[i][0],v[1]-r[i][1]),0),0);
const bounds=mp=>{let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity;for(const p of mp)for(const r of p)for(const [x,y]of r){a=Math.min(a,x);b=Math.min(b,y);c=Math.max(c,x);d=Math.max(d,y);}return[a,b,c,d];};
const intersects=(a,b,pad=0)=>a[0]<=b[2]+pad&&a[2]+pad>=b[0]&&a[1]<=b[3]+pad&&a[3]+pad>=b[1];
let precisionRetries=0;
function operation(name,...geoms){
  try{return PC[name](...geoms);}catch(original){
    // CAD often contains coincident edges with tiny numerical discrepancies.
    // Retry in a local frame on a sub-millimetre grid; never discard the hatch.
    const bb=bounds(geoms.flat()),origin=[Math.round((bb[0]+bb[2])/2),Math.round((bb[1]+bb[3])/2)];
    for(const step of [.0001,.001,.01]){
      const local=geoms.map(mp=>mp.map(p=>p.map(r=>r.map(v=>[Math.round((v[0]-origin[0])/step)*step,Math.round((v[1]-origin[1])/step)*step]))));
      try{const result=PC[name](...local);precisionRetries++;return result.map(p=>p.map(r=>r.map(v=>[v[0]+origin[0],v[1]+origin[1]])));}catch{}
    }
    throw Error('No se pudo resolver un relleno del plano. Reexporta el DXF y vuelve a cargarlo.');
  }
}
function cleanRing(loop){
  const r=[];for(const p of loop){const q=[Math.round(p[0]*1e6)/1e6,Math.round(p[1]*1e6)/1e6];if(!q.every(Number.isFinite))throw Error('Un hatch contiene coordenadas inválidas.');const last=r.at(-1);if(!last||q[0]!==last[0]||q[1]!==last[1])r.push(q);}
  if(r.length>2&&(r[0][0]!==r.at(-1)[0]||r[0][1]!==r.at(-1)[1]))r.push([...r[0]]);
  return r.length>=4&&Math.abs(ringArea(r))>1e-6?r:null;
}
function geometry(f){
  if(!PC)throw Error('No se pudo cargar el comparador de rellenos. Recarga la página.');
  const rings=f.loops.map(cleanRing).filter(Boolean);if(!rings.length)return[];
  // Canvas and DXF use even/odd islands: separate outer rings, holes and nested islands are all kept.
  return rings.length===1?operation('union',[[rings[0]]]):operation('xor',...rings.map(r=>[[r]]));
}
function family(f){
  const s=(f.layer||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
  if(/HORMIGON|CONCRETE|CONCRETO|MURO|WALL|COLS|COLUMNA|PILAR|STRUCT|ESTRUCTUR/.test(s))return 'walls';
  return f.solid?'solid':'pattern:'+(f.pattern||'USER').toUpperCase();
}
class FillIndex{
  constructor(rows,cell){this.rows=rows;this.cell=cell;this.grid=new Map();for(let i=0;i<rows.length;i++)for(const key of this.keys(rows[i].bb)){let a=this.grid.get(key);if(!a)this.grid.set(key,a=[]);a.push(i);}}
  keys(bb){const s=this.cell,out=[];for(let x=Math.floor(bb[0]/s);x<=Math.floor(bb[2]/s);x++)for(let y=Math.floor(bb[1]/s);y<=Math.floor(bb[3]/s);y++)out.push(x+','+y);return out;}
  near(row){const ids=new Set();for(const k of this.keys(row.bb))for(const id of this.grid.get(k)||[])ids.add(id);return [...ids].map(i=>this.rows[i]).filter(q=>q.family===row.family&&intersects(q.bb,row.bb));}
}
function compare(A,B,{tolerance=1,outlined=null,railSplit=null}={},progress=()=>{}){
  const rows=fs=>fs.map(f=>{const mp=geometry(f);return{f,mp,bb:bounds(mp),family:family(f)};}).filter(r=>r.mp.length);
  const a=rows(A.fills||[]),b=rows(B.fills||[]),all=[...a,...b];if(!all.length)return{fills:[],areas:{keep:0,red:0,yellow:0},split:0};
  const bb=bounds(all.flatMap(r=>r.mp)),cell=Math.max(500,Math.hypot(bb[2]-bb[0],bb[3]-bb[1])/40),ia=new FillIndex(a,cell),ib=new FillIndex(b,cell);
  const out=[],areas={keep:0,red:0,yellow:0,restyled:0};let split=0;
  // v7 · Un relleno nuevo cuyo contorno ya estaba dibujado con líneas en A (o uno retirado que B sigue dibujando con líneas)
  // es el mismo elemento dibujado de otra forma: el de B queda negro y el de A no se marca.
  // v7 · Baranda con hatch en un plano y con líneas en el otro: railSplit separa el tramo que el otro plano ya dibuja.
  const same=(p,side)=>outlined&&outlined(p,side)>=.8;
  const add=(f,polys,color)=>{for(const p of polys){const area=polyArea(p);if(area<=1e-6)continue;let c=color;
    if(c!=='keep'){const side=c==='red'?'A':'B';
      if(same(p,side)){areas.restyled+=area;if(c==='yellow')continue;c='keep';}
      else if(f.rail&&railSplit){const parts=railSplit(p,side);if(parts){
        for(const q of parts.same){const a=polyArea(q);areas.restyled+=a;if(c==='red'){out.push({...f,loops:q,color:'keep'});areas.keep+=a;}}
        for(const q of parts.diff){const a=polyArea(q);if(a>1e-6){out.push({...f,loops:q,color:c});areas[c]+=a;}}
        continue;}}}
    out.push({...f,loops:p,color:c});areas[c]+=area;}};
  const isSliver=p=>polyArea(p)<=Math.max(1e-6,perimeter(p)*tolerance*.5);
  const local=(row,index)=>{const near=index.near(row);return near.length===0?[]:near.length===1?near[0].mp:operation('union',...near.map(r=>r.mp));};
  for(let i=0;i<b.length;i++){
    const r=b[i],against=local(r,ia);
    if(!against.length){add(r.f,r.mp,'red');continue;}
    const changed=operation('difference',r.mp,against),real=changed.filter(p=>!isSliver(p)),thin=changed.filter(isSliver);
    if(!real.length){add(r.f,r.mp,'keep');continue;}
    const same=operation('intersection',r.mp,against);add(r.f,same,'keep');add(r.f,thin,'keep');add(r.f,real,'red');if(same.length)split++;
    if(i%100===0)progress('Comparando rellenos… '+Math.round(i/b.length*50)+' %');
  }
  for(let i=0;i<a.length;i++){
    const r=a[i],against=local(r,ib),removed=against.length?operation('difference',r.mp,against):r.mp;
    const real=against.length?removed.filter(p=>!isSliver(p)):removed;add(r.f,real,'yellow');
    if(real.length&&against.length&&operation('intersection',r.mp,against).length)split++;
    if(i%100===0)progress('Comparando rellenos… '+Math.round(50+i/a.length*50)+' %');
  }
  // Shared black is drawn first; new and removed regions stay legible at adjacent boundaries.
  out.sort((x,y)=>['keep','yellow','red'].indexOf(x.color)-['keep','yellow','red'].indexOf(y.color));
  return{fills:out,areas,split};
}
root.RYAFills={compare,geometry,polyArea,bounds,family,operation,diagnostics:()=>({precisionRetries})};if(typeof module!=='undefined'&&module.exports)module.exports=root.RYAFills;
})(typeof self!=='undefined'?self:globalThis);
