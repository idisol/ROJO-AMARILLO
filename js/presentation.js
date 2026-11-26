/* Una geometría visible común para el visor, PDF y DXF. Sin máscaras raster. */
(function(root){
'use strict';
const F=root.RYAFills||(typeof require==='function'?require('./fills.js'):null);
const TAU=2*Math.PI,EPS=1e-7;
const intersects=(a,b)=>a[0]<=b[2]+EPS&&a[2]+EPS>=b[0]&&a[1]<=b[3]+EPS&&a[3]+EPS>=b[1];
const geoBounds=g=>g.kind==='line'?[Math.min(g.a[0],g.b[0]),Math.min(g.a[1],g.b[1]),Math.max(g.a[0],g.b[0]),Math.max(g.a[1],g.b[1])]:[g.c[0]-g.r,g.c[1]-g.r,g.c[0]+g.r,g.c[1]+g.r];
const pointAt=(g,t)=>g.kind==='line'?[g.a[0]+(g.b[0]-g.a[0])*t,g.a[1]+(g.b[1]-g.a[1])*t]:[g.c[0]+g.r*Math.cos(g.start+g.sweep*t),g.c[1]+g.r*Math.sin(g.start+g.sweep*t)];
const cut=(g,a,b)=>g.kind==='line'?{...g,a:pointAt(g,a),b:pointAt(g,b)}:{...g,start:g.start+g.sweep*a,sweep:g.sweep*(b-a)};
const canonical=f=>f.loops.map(r=>r.length&&r[0][0]===r.at(-1)[0]&&r[0][1]===r.at(-1)[1]?r:[...r,r[0]]);
const rowsFrom=fs=>fs.map((f,id)=>{const loops=canonical(f),mp=[loops];return{f,id,loops,mp,bb:F.bounds(mp)};});
class MaskIndex{
  constructor(rows){
    this.rows=rows;this.grid=new Map();
    const bb=rows.length?F.bounds(rows.map(r=>r.loops)):[0,0,0,0];
    this.cell=Math.max(250,Math.hypot(bb[2]-bb[0],bb[3]-bb[1])/64);
    rows.forEach((r,id)=>{r.id=id;for(const k of this.keys(r.bb)){if(!this.grid.has(k))this.grid.set(k,[]);this.grid.get(k).push(id);}});
  }
  keys(bb){const out=[],s=this.cell;for(let x=Math.floor((bb[0]-EPS)/s);x<=Math.floor((bb[2]+EPS)/s);x++)for(let y=Math.floor((bb[1]-EPS)/s);y<=Math.floor((bb[3]+EPS)/s);y++)out.push(x+','+y);return out;}
  near(bb){const ids=new Set();for(const k of this.keys(bb))for(const id of this.grid.get(k)||[])ids.add(id);return [...ids].map(id=>this.rows[id]).filter(r=>intersects(bb,r.bb));}
}
function onEdge(p,a,b){
  const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
  if(!len)return Math.hypot(p[0]-a[0],p[1]-a[1])<=EPS;
  return Math.abs(dx*(p[1]-a[1])-dy*(p[0]-a[0]))<=EPS*len&&
    (p[0]-a[0])*(p[0]-b[0])+(p[1]-a[1])*(p[1]-b[1])<=EPS*len;
}
function inside(p,row){
  const [x,y]=p,bb=row.bb;
  if(x<bb[0]-EPS||x>bb[2]+EPS||y<bb[1]-EPS||y>bb[3]+EPS)return false;
  let yes=false;
  for(const ring of row.loops)for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[j],b=ring[i];if(onEdge(p,a,b))return true;
    if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])yes=!yes;
  }
  return yes;
}
function intersections(g,a,b,values){
  const dx=b[0]-a[0],dy=b[1]-a[1];
  const add=t=>{if(t>=-1e-10&&t<=1+1e-10)values.push(Math.max(0,Math.min(1,t)));};
  if(g.kind==='line'){
    const ux=g.b[0]-g.a[0],uy=g.b[1]-g.a[1],qx=a[0]-g.a[0],qy=a[1]-g.a[1],den=ux*dy-uy*dx;
    if(Math.abs(den)>1e-12){const t=(qx*dy-qy*dx)/den,u=(qx*uy-qy*ux)/den;if(u>=-1e-10&&u<=1+1e-10)add(t);}
    else if(Math.abs(qx*uy-qy*ux)<=EPS*Math.hypot(ux,uy)){
      const len2=ux*ux+uy*uy;add((qx*ux+qy*uy)/len2);add(((b[0]-g.a[0])*ux+(b[1]-g.a[1])*uy)/len2);
    }
    return;
  }
  const ox=a[0]-g.c[0],oy=a[1]-g.c[1],A=dx*dx+dy*dy;if(!A)return;
  const B=2*(ox*dx+oy*dy),C=ox*ox+oy*oy-g.r*g.r,discriminant=B*B-4*A*C;
  if(discriminant<0)return;
  for(const u of [(-B-Math.sqrt(discriminant))/(2*A),(-B+Math.sqrt(discriminant))/(2*A)]){
    if(u< -1e-10||u>1+1e-10)continue;
    const angle=Math.atan2(a[1]+u*dy-g.c[1],a[0]+u*dx-g.c[0]);
    const distance=g.sweep>0?((angle-g.start)%TAU+TAU)%TAU:((g.start-angle)%TAU+TAU)%TAU;
    add(distance/Math.abs(g.sweep));
  }
}
function clipGeometry(geometries,index){
  if(!index.rows.length)return geometries||[];
  const out=[];
  for(const g of geometries||[]){
    const near=index.near(geoBounds(g));if(!near.length){out.push(g);continue;}
    const values=[0,1];
    for(const row of near)for(const ring of row.loops)for(let i=1;i<ring.length;i++)intersections(g,ring[i-1],ring[i],values);
    values.sort((a,b)=>a-b);const cuts=values.filter((v,i)=>!i||v-values[i-1]>1e-10),visible=[];
    for(let i=1;i<cuts.length;i++){
      const a=cuts[i-1],b=cuts[i];if(b-a<1e-10||near.some(row=>inside(pointAt(g,(a+b)/2),row)))continue;
      const last=visible.at(-1);if(last&&Math.abs(last[1]-a)<1e-10)last[1]=b;else visible.push([a,b]);
    }
    for(const [a,b]of visible)out.push(a===0&&b===1?g:cut(g,a,b));
  }
  return out;
}
function clipFills(fills,index,prepared=true){
  if(!index.rows.length)return fills||[];
  const out=[],cache=new Map();
  for(const f of fills||[]){
    const polygons=prepared?[canonical(f)]:F.geometry(f);
    // Work per island: floor patterns can cover many disconnected rooms.
    for(const polygon of polygons){
      const near=index.near(F.bounds([polygon]));
      if(!near.length){out.push({...f,loops:polygon});continue;}
      const key=near.map(r=>r.id).sort((a,b)=>a-b).join(',');let mask=cache.get(key);
      if(!mask){mask=near.length===1?near[0].mp:F.operation('union',...near.map(r=>r.mp));cache.set(key,mask);}
      for(const p of F.operation('difference',[polygon],mask))if(F.polyArea(p)>1e-6)out.push({...f,loops:p});
    }
  }
  return out;
}
function resolve(result){
  if(!F)throw Error('No se pudo preparar la representación de rellenos.');
  const fills=result.fills||[],red=fills.filter(f=>f.color==='red');
  const redMask=new MaskIndex(rowsFrom(red));
  const black=clipFills(fills.filter(f=>f.color==='keep'),redMask);
  const blackMask=new MaskIndex(rowsFrom(black));
  const foreground=new MaskIndex(rowsFrom([...black,...red]));
  const whiteFills=clipFills(result.whiteFills||[],foreground,false);
  const yellow=clipFills(fills.filter(f=>f.color==='yellow'),new MaskIndex(rowsFrom([...black,...red,...whiteFills])));
  const architecture=[...yellow,...black,...red],architectureMask=new MaskIndex(rowsFrom([...architecture,...whiteFills]));
  const grayFills=clipFills(result.grayFills||[],architectureMask,false);
  const solidNeutral=grayFills.filter(f=>f.solid);
  const yellowMask=new MaskIndex(rowsFrom([...black,...red,...whiteFills,...yellow.filter(f=>f.solid),...solidNeutral]));
  const changedMask=new MaskIndex(rowsFrom([...yellow,...red]));
  const fillAreas={keep:0,red:0,yellow:0};for(const f of architecture)fillAreas[f.color]+=F.polyArea(f.loops);
  return {...result,fills:architecture,whiteFills,grayFills,
    keep:clipGeometry(result.keep,changedMask),red:clipGeometry(result.red,blackMask),
    yellow:clipGeometry(result.yellow,yellowMask),grayGeo:clipGeometry(result.grayGeo,architectureMask),
    meta:{...result.meta,fillAreas,visibleGeometry:true}};
}
root.RYAPresentation={resolve,clipGeometry,clipFills,MaskIndex,rowsFrom,inside};
if(typeof module!=='undefined'&&module.exports)module.exports=root.RYAPresentation;
})(typeof self!=='undefined'?self:globalThis);
