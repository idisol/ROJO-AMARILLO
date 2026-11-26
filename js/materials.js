/* Clasificación gráfica CAD, independiente de los textos y sus contenidos. */
(function(root){
'use strict';
const norm=s=>(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
const architectural=s=>/HORMIGON|CONCRETE|CONCRETO|MURO|WALL|COLS|COLUMNA|PILAR|STRUCT|ESTRUCTUR/.test(norm(s));
const window=s=>/(^|[^A-Z])(VENTANAS?|WINDOWS?|GLAZ)([^A-Z]|$)/.test(norm(s));
const pavement=s=>/(^|[^A-Z])(PAVIMENTOS?|PAVEMENTS?|FLOOR[S]?[^A-Z]+(?:PATT|HATCH|FINISH)|A[^A-Z]+FLOR[^A-Z]+PATT)([^A-Z]|$)/.test(norm(s));
// ACI 7 switches with the CAD background; it is not an explicit white mask.
const whiteFill=({solid,sourceColor,explicitRGB,layer,revitCategory}={})=>solid&&
  (explicitRGB===0xFFFFFF||explicitRGB==null&&sourceColor===255||
    sourceColor===9&&(explicitRGB==null||explicitRGB===0xC0C0C0)&&(architectural(layer)||revitCategory===-2000011));
function grayColor({sourceColor,sourceRGB}={}){
  if(sourceRGB!=null){const rgb=[sourceRGB>>16&255,sourceRGB>>8&255,sourceRGB&255];if(Math.max(...rgb)-Math.min(...rgb)<=2&&rgb[0]>45&&rgb[0]<245)return rgb;}
  const value={8:128,9:192,251:91,252:132,253:173,254:214}[sourceColor];
  return value==null?null:[value,value,value];
}
function role({layer,sourceColor,sourceRGB,component,solid,revitCategory,white}={}){
  if(pavement(layer))return 'pavement';
  if(white||architectural(layer)||window(layer)||component||revitCategory===-2000011)return 'architecture';
  // Drafted background textures may be exported as generic detail items.
  if(solid===false&&/^(A[^A-Z]+DETL[^A-Z]+GENF|HATCH[^A-Z]+GENERAL|HATCH[^A-Z]+2)$/.test(norm(layer)))return 'reference';
  const rgb=sourceRGB==null?null:[sourceRGB>>16&255,sourceRGB>>8&255,sourceRGB&255];
  const gray=[8,9,251,252,253,254].includes(sourceColor)||rgb&&Math.max(...rgb)-Math.min(...rgb)<=2&&rgb[0]>45&&rgb[0]<245;
  return gray?'reference':'architecture';
}
// Exploded windows are joined through their CAD geometry, never through labels.
function groupWindows(geo,tolerance=1){
  const ids=[];for(let i=0;i<geo.length;i++)if(geo[i].window&&!geo[i].component)ids.push(i);
  if(!ids.length)return;
  const parent=new Map(ids.map(i=>[i,i])),find=i=>{let p=i;while(parent.get(p)!==p)p=parent.get(p);while(parent.get(i)!==i){const next=parent.get(i);parent.set(i,p);i=next;}return p;};
  const join=(i,j)=>{const a=find(i),b=find(j);if(a!==b)parent.set(b,a);};
  const pad=Math.max(tolerance,1),cell=250,grid=new Map();
  const bbox=g=>g.kind==='line'?[Math.min(g.a[0],g.b[0]),Math.min(g.a[1],g.b[1]),Math.max(g.a[0],g.b[0]),Math.max(g.a[1],g.b[1])]:[g.c[0]-g.r,g.c[1]-g.r,g.c[0]+g.r,g.c[1]+g.r];
  const nearPoint=(p,g)=>{
    if(g.kind==='arc')return Math.abs(Math.hypot(p[0]-g.c[0],p[1]-g.c[1])-g.r)<=pad;
    const dx=g.b[0]-g.a[0],dy=g.b[1]-g.a[1],u=Math.max(0,Math.min(1,((p[0]-g.a[0])*dx+(p[1]-g.a[1])*dy)/(dx*dx+dy*dy)));
    return Math.hypot(p[0]-g.a[0]-u*dx,p[1]-g.a[1]-u*dy)<=pad;
  };
  const endpoints=g=>g.kind==='line'?[g.a,g.b]:[g.start,g.start+g.sweep].map(a=>[g.c[0]+g.r*Math.cos(a),g.c[1]+g.r*Math.sin(a)]);
  for(const id of ids){
    const g=geo[id],b=bbox(g),keys=[],near=new Set();
    for(let x=Math.floor((b[0]-pad)/cell);x<=Math.floor((b[2]+pad)/cell);x++)for(let y=Math.floor((b[1]-pad)/cell);y<=Math.floor((b[3]+pad)/cell);y++){
      const key=x+','+y;keys.push(key);for(const j of grid.get(key)||[])near.add(j);
    }
    for(const j of near){const h=geo[j];if(norm(g.layer)!==norm(h.layer))continue;
      if(g.owner===h.owner||endpoints(g).some(p=>nearPoint(p,h))||endpoints(h).some(p=>nearPoint(p,g)))join(id,j);
    }
    for(const key of keys){if(!grid.has(key))grid.set(key,[]);grid.get(key).push(id);}
  }
  for(const id of ids)geo[id].component='exploded-window-'+find(id);
}
root.RYAMaterials={architectural,window,pavement,whiteFill,role,grayColor,groupWindows};
if(typeof module!=='undefined'&&module.exports)module.exports=root.RYAMaterials;
})(typeof self!=='undefined'?self:globalThis);
