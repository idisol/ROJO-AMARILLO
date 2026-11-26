/* VialAG · geometría en mm. Sin análisis de textos, cotas ni ejes identificables. */
(function(root) {
"use strict";
class HatchHandler {
  constructor() { this.ForEntityName = "HATCH"; }
  parseEntity(sc, g) {
    const t = [];
    for (g = sc.next(); !sc.isEOF() && g.code !== 0; g = sc.next()) t.push([g.code, g.value]);
    return parseHatch(t);
  }
}
function parseHatch(t) {
  const e = { type: "HATCH", loops: [], lines: [], solid: false };
  let app='',revitField=null;
  for(const [code,value]of t){
    if(code===1001){app=value;revitField=null;}
    else if(app==='REVIT'&&code===1070)revitField=value;
    else if(app==='REVIT'&&code===1000&&revitField===2&&/^-?\d+$/.test(String(value)))e.revitCategory=Number(value);
  }
  let i = 0;
  const at = (c) => i < t.length && t[i][0] === c;
  const val = () => t[i++][1];
  while (i < t.length && !at(91)) {
    const [c, v] = t[i++];
    if (c === 5) e.handle = v; else if (c === 8) e.layer = v; else if (c === 62) e.colorIndex = v; else if (c === 420) e.trueColor = v; else if (c === 60) e.visible = v === 0; else if (c === 67) e.inPaperSpace = v !== 0;
    else if (c === 2) e.pattern = v; else if (c === 70) e.solid = v === 1; else if (c === 230) e.extrusionDirectionZ = v;
  }
  if (i >= t.length) return e;
  const nLoops = val();
  for (let L = 0; L < nLoops && i < t.length; L++) {
    while (i < t.length && !at(92)) i++;
    if (i >= t.length) break;
    const flag = val();
    if (flag & 2) { // polyline loop: 72 has bulge, 73 closed, 93 count, then 10/20/[42]
      while (i < t.length && !at(93)) i++;
      const nv = i < t.length ? val() : 0, vs = [];
      for (let k = 0; k < nv && at(10); k++) { const x = val(), y = at(20) ? val() : 0, b = at(42) ? val() : 0; vs.push({ x, y, bulge: b }); }
      e.loops.push({ poly: vs });
    } else { // edge loop: lines, arcs, elliptic arcs and splines
      const ne = at(93) ? val() : 0, edges = [];
      for (let k = 0; k < ne && at(72); k++) {
        const type = val();
        if (type === 4) {
          const ed = { type, deg: 3, knots: [], cp: [] };
          while (i < t.length && [94, 73, 74, 95, 96].includes(t[i][0])) { const [c, v] = t[i++]; if (c === 94) ed.deg = v; }
          while (at(40)) ed.knots.push(val());
          while (at(10)) { const x = val(), y = at(20) ? val() : 0; if (at(42)) i++; ed.cp.push({ x, y }); }
          if (at(97)) { // fit data, unless this 97 already counts the loop's source objects
            const save = i, n = val();
            if (at(11) || at(12) || (n === 0 && at(97))) { while (at(11) || at(21) || at(12) || at(22) || at(13) || at(23)) i++; } else i = save;
          }
          edges.push(ed);
        } else {
          const m = {};
          while (i < t.length && ![72, 97, 92, 75].includes(t[i][0])) { const [c, v] = t[i++]; m[c] = v; }
          edges.push({ type, m });
        }
      }
      e.loops.push({ edges });
    }
    if (at(97)) { const n = val(); for (let k = 0; k < n && at(330); k++) i++; }
  }
  while (i < t.length) {
    const [c, v] = t[i];
    if (c === 78) { // pattern lines: angle, base point, offset, dashes (already scaled and rotated)
      i++;
      for (let q = 0; q < v && at(53); q++) {
        const ln = { a: val() };
        ln.bx = at(43) ? val() : 0; ln.by = at(44) ? val() : 0; ln.ox = at(45) ? val() : 0; ln.oy = at(46) ? val() : 0;
        const nd = at(79) ? val() : 0; ln.d = [];
        for (let r = 0; r < nd && at(49); r++) ln.d.push(val());
        e.lines.push(ln);
      }
      continue;
    }
    if (c === 450 && v === 1) e.solid = true; // gradient fills are drawn as solid
    i++;
  }
  return e;
}

const TAU = 2 * Math.PI;
const units = {1:25.4, 2:304.8, 4:1, 5:10, 6:1000, 7:1e6, 8:0.0000254, 9:0.0254, 10:914.4, 11:1e-7, 12:1e-6, 13:0.001, 14:100, 15:10000, 16:100000};
const I = [1,0,0,1,0,0];
const mul = (m,n) => [m[0]*n[0]+m[2]*n[1],m[1]*n[0]+m[3]*n[1],m[0]*n[2]+m[2]*n[3],m[1]*n[2]+m[3]*n[3],m[0]*n[4]+m[2]*n[5]+m[4],m[1]*n[4]+m[3]*n[5]+m[5]];
const ap = (m,p) => [m[0]*p[0]+m[2]*p[1]+m[4], m[1]*p[0]+m[3]*p[1]+m[5]];
const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
// v6: el eje de calzada o de calle no es un eje del edificio.
const isAxis = s => /(^|[^A-Z])(EJE[S]?|AXIS|AXES|GRID[S]?)([^A-Z]|$)/.test(norm(s)) && !/CALZADA|CALLE|(^|[^A-Z])VIA([^A-Z]|$)|VIAL/.test(norm(s));
const isDim = s => /(^|[^A-Z])(COTA[S]?|DIM[S]?|DIMENSION[S]?|DIMENSIONES|DIMENSIONADO)([^A-Z]|$)/.test(norm(s));
const isTextLayer = s => /(^|[^A-Z])(TEXT[S]?|TEXTO[S]?|ROTULO[S]?)([^A-Z]|$)/.test(norm(s));
const isTextBlock = s => /(^|[^A-Z])(LOGO[S]?|TEXT[S]?|TEXTO[S]?|ROTULO[S]?|LABEL[S]?)([^A-Z]|$)/.test(norm(s));
// v7 · Pipo (18-10-2026): los muebles se comparan como el resto; el reconocimiento dejaba muebles en dos tonos.
const GRAY_FURNITURE = false;
const textTypes = new Set(['TEXT','MTEXT','ATTRIB','ATTDEF']);
const ignoredTypes = new Set(['VIEWPORT','SEQEND','ENDBLK']);
const pt = p => [p.x,p.y];
const length = g => g.kind === 'arc' ? Math.abs(g.sweep)*g.r : Math.hypot(g.b[0]-g.a[0],g.b[1]-g.a[1]);
const at = (g,t) => g.kind === 'arc' ? [g.c[0]+g.r*Math.cos(g.start+g.sweep*t),g.c[1]+g.r*Math.sin(g.start+g.sweep*t)] : [g.a[0]+(g.b[0]-g.a[0])*t,g.a[1]+(g.b[1]-g.a[1])*t];
const uni = s => (s||'').replace(/\\U\+([0-9a-f]{4})/gi,(_,h)=>String.fromCharCode(parseInt(h,16)));
const clean = s => uni(s).replace(/\\P/g,'\n').replace(/\\[ACFHQTWfhcqtwp][^;\\]*;/g,'').replace(/\\[LlOoKk]/g,'').replace(/[{}]/g,'').replace(/%%[cC]/g,'Ø').replace(/%%[dD]/g,'°').replace(/%%[pP]/g,'±').replace(/%%[uUoO]/g,'');

class AttributeHandler {
  constructor(name) { this.ForEntityName=name; }
  parseEntity(sc,g) {
    const e={type:this.ForEntityName,startPoint:{x:0,y:0},text:''};
    for(g=sc.next();!sc.isEOF()&&g.code!==0;g=sc.next()) {
      const v=g.value;
      if(g.code===1) e.text=v;
      else if(g.code===5) e.handle=v;
      else if(g.code===8) e.layer=v;
      else if(g.code===10) e.startPoint.x=v;
      else if(g.code===20) e.startPoint.y=v;
      else if(g.code===11) (e.endPoint||(e.endPoint={x:0,y:0})).x=v;
      else if(g.code===21) (e.endPoint||(e.endPoint={x:0,y:0})).y=v;
      else if(g.code===40) e.textHeight=v;
      else if(g.code===50) e.rotation=v;
      else if(g.code===70) e.invisible=!!(v&1);
      else if(g.code===72) e.halign=v;
      else if(g.code===74) e.valign=v;
      else if(g.code===67) e.inPaperSpace=!!v;
    }
    return e;
  }
}
class SplineHandler {
  constructor(){this.ForEntityName='SPLINE';}
  parseEntity(sc,g){
    const e={type:'SPLINE',controlPoints:[],fitPoints:[],knotValues:[],weights:[]};let point=null,base=0;
    for(g=sc.next();!sc.isEOF()&&g.code!==0;g=sc.next()){
      const c=g.code,v=g.value;
      if(c===10||c===11){point={x:v,y:0,z:0};base=c;(c===10?e.controlPoints:e.fitPoints).push(point);}
      else if(c===5)e.handle=v;
      else if(point&&c===base+10)point.y=v;
      else if(point&&c===base+20)point.z=v;
      else if(c===40)e.knotValues.push(v);
      else if(c===41)e.weights.push(v);
      else if(c===71)e.degreeOfSplineCurve=v;
      else if(c===70){e.closed=!!(v&1);e.rational=!!(v&4);}
      else if(c===8)e.layer=v;
      else if(c===62)e.colorIndex=v;
      else if(c===60)e.visible=v===0;
      else if(c===67)e.inPaperSpace=!!v;
      else if(c===210)(e.extrusionDirection||(e.extrusionDirection={x:0,y:0,z:1})).x=v;
      else if(c===220)(e.extrusionDirection||(e.extrusionDirection={x:0,y:0,z:1})).y=v;
      else if(c===230)(e.extrusionDirection||(e.extrusionDirection={x:0,y:0,z:1})).z=v;
    }return e;
  }
}
function parse(text, Parser) {
  if(text.startsWith('AutoCAD Binary DXF')) throw Error('Usa un DXF de texto (ASCII), exportado desde CAD.');
  const P = Parser && (Parser.default || Parser.DxfParser || Parser);
  if(!P) throw Error('No se pudo cargar el lector de DXF.');
  const parser=new P(); parser.registerEntityHandler(HatchHandler);parser.registerEntityHandler(SplineHandler);
  for(const name of ['ATTRIB','ATTDEF']) parser.registerEntityHandler(class extends AttributeHandler {constructor(){super(name);}});
  const dxf=parser.parseSync(text);
  if(!dxf || !dxf.entities?.length) throw Error('El DXF no contiene geometría en el espacio modelo.');
  // Detect types that the parser otherwise skips, including inside blocks.
  const supported=new Set(['LINE','LWPOLYLINE','POLYLINE','VERTEX','CIRCLE','ARC','ELLIPSE','SPLINE','SOLID','3DFACE','INSERT','DIMENSION','HATCH','POINT',...textTypes,...ignoredTypes,'BLOCK']);
  const unknown={},explicitColors=new Map(),layerColors=new Map(); const rows=text.split(/\r\n|\r|\n/); let section='',record=null;
  const saveColor=()=>{if(record?.rgb!=null){if(record.handle)explicitColors.set(record.handle,record.rgb);if(record.type==='LAYER'&&record.name)layerColors.set(record.name,record.rgb);}};
  for(let i=0;i<rows.length-1;i+=2) {
    const c=+rows[i],v=rows[i+1].trim();
    if(c===0){saveColor();record={type:v};}
    else if(record){if(c===5)record.handle=v;else if(c===2)record.name=v;else if(c===420)record.rgb=+v;}
    if(c===0&&v==='SECTION'&&+rows[i+2]===2) section=rows[i+3].trim();
    else if(c===0&&v==='ENDSEC') section='';
    else if(c===0&&['ENTITIES','BLOCKS'].includes(section)&&!supported.has(v)) unknown[v]=(unknown[v]||0)+1;
  }
  saveColor();
  for(const e of [...dxf.entities,...Object.values(dxf.blocks||{}).flatMap(b=>b.entities||[])])if(explicitColors.has(String(e.handle)))e.trueColor=explicitColors.get(String(e.handle));
  for(const [name,rgb]of layerColors)if(dxf.tables?.layer?.layers?.[name])dxf.tables.layer.layers[name].trueColor=rgb;
  dxf._unknown=unknown;
  return dxf;
}
function metadata(dxf) {
  const u=dxf.header?.$INSUNITS,R=root.RYARules||(typeof require==='function'?require('./rules.js'):null);
  return {unitCode:u||0,unit:units[u]||null,entities:dxf.entities.length,unknown:dxf._unknown||{},view:R?R.detectView(dxf):{type:'plan',source:null}};
}
function bbox(geo,fills=[]) {
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  const put=p=>{x0=Math.min(x0,p[0]);y0=Math.min(y0,p[1]);x1=Math.max(x1,p[0]);y1=Math.max(y1,p[1]);};
  for(const g of geo) {
    if(g.kind==='line'){put(g.a);put(g.b);}
    else {put(at(g,0));put(at(g,1)); for(let a=0;a<TAU;a+=Math.PI/2){
      const d=g.sweep>0 ? ((a-g.start)%TAU+TAU)%TAU : ((g.start-a)%TAU+TAU)%TAU;
      if(d<=Math.abs(g.sweep)+1e-9) put([g.c[0]+g.r*Math.cos(a),g.c[1]+g.r*Math.sin(a)]);
    }}
  }
  for(const f of fills) for(const l of f.loops) for(const p of l) put(p);
  return x0===Infinity ? null : [x0,y0,x1,y1];
}
function arcN(r,sweep,eps) {
  const a=r<=eps ? Math.PI/4 : 2*Math.acos(Math.max(-1,Math.min(1,1-eps/r)));
  const n=Math.max(2,Math.ceil(Math.abs(sweep)/Math.max(a,1e-8)));
  if(n>16384) throw Error('Hay una curva demasiado extensa para esta tolerancia. Aumenta la tolerancia o depura el plano.');
  return n;
}
function splinePoints(e,eps,m) {
  const cp=e.controlPoints||[],k=e.knotValues||[],d=e.degreeOfSplineCurve||3;
  if(cp.length<2||k.length!==cp.length+d+1) return (e.fitPoints?.length?e.fitPoints:cp).map(p=>ap(m,pt(p)));
  const weights=e.weights||[];
  const evaluate=t=>{
    let i=d; while(i<cp.length-1&&t>=k[i+1])i++;
    const v=[];
    for(let j=0;j<=d;j++){const n=i-d+j,w=weights[n]??1;v.push([cp[n].x*w,cp[n].y*w,w]);}
    for(let r=1;r<=d;r++)for(let j=d;j>=r;j--){const den=k[i+1+j-r]-k[i-d+j],a=den?(t-k[i-d+j])/den:0;v[j]=v[j].map((z,n)=>(1-a)*v[j-1][n]+a*z);}
    return ap(m,[v[d][0]/v[d][2],v[d][1]/v[d][2]]);
  };
  const points=[];
  const recur=(a,b,A,B,depth)=>{
    const t=(a+b)/2,M=evaluate(t),V=[B[0]-A[0],B[1]-A[1]],L=Math.hypot(...V);
    const dist=L?Math.abs(V[0]*(M[1]-A[1])-V[1]*(M[0]-A[0]))/L:Math.hypot(M[0]-A[0],M[1]-A[1]);
    if(depth>14||dist<=eps){points.push(B);return;}
    recur(a,t,A,M,depth+1);recur(t,b,M,B,depth+1);
  };
  const lo=k[d],hi=k[cp.length]; points.push(evaluate(lo));
  const spans=[lo,...k.slice(d+1,cp.length).filter(x=>x>lo&&x<hi),hi];
  for(let i=1;i<spans.length;i++)if(spans[i]>spans[i-1]){
    // Quarter subdivisions also catch inflection points whose midpoint is on the chord.
    for(let j=0;j<4;j++){const a=spans[i-1]+(spans[i]-spans[i-1])*j/4,b=spans[i-1]+(spans[i]-spans[i-1])*(j+1)/4;recur(a,b,evaluate(a),evaluate(Math.min(b,hi-1e-10)),0);}
  }
  return points;
}
function prepare(dxf,{unit,tolerance=1,hatch=true,view='plan'}={}) {
  if(!(unit>0)) unit=metadata(dxf).unit||1;
  if(!(tolerance>=0.1&&tolerance<=100)) throw Error('La tolerancia debe estar entre 0,1 y 100 mm.');
  const refs=root.RYAAnnotations||(typeof require==='function'?require('./annotations.js'):null);
  if(!refs)throw Error('No se pudo cargar el lector de referencias CAD.');
  const materials=root.RYAMaterials||(typeof require==='function'?require('./materials.js'):null);
  if(!materials)throw Error('No se pudo cargar la clasificación gráfica del plano.');
  const rules=root.RYARules||(typeof require==='function'?require('./rules.js'):null);
  if(!rules)throw Error('No se pudieron cargar las reglas de comparación.');
  const refBlocks=refs.referenceBlocks(dxf);
  const pillars=[],geo=[],grayGeo=[],axes=[],texts=[],fills=[],whiteFills=[],grayFills=[],notes=[],counts={texts:0,axes:0,dimensions:0,references:0,symbols:0,slopes:0,hatches:0,hidden:0,unsupported:0,furniture:0,boundary:0,viewHatches:0};
  const eps=Math.min(0.2,tolerance/5),layers=dxf.tables?.layer?.layers||{};let owner=0,componentId=0;
  const unsupported={...dxf._unknown};
  const hidden=l=>/^DEFPOINTS$/i.test(l||'')||layers[l]&&(layers[l].visible===false||layers[l].frozen);// v9 · Defpoints no se imprime
  const addLine=(a,b,info)=>{if(a.concat(b).every(Number.isFinite)&&Math.hypot(b[0]-a[0],b[1]-a[1])>1e-8)(info.axis?axes:info.annotation?grayGeo:geo).push({kind:'line',a,b,...info});};
  const addPoly=(points,info)=>{for(let i=1;i<points.length;i++)addLine(points[i-1],points[i],info);};
  function addArc(cx,cy,r,start,sweep,m,info){
    if(![cx,cy,r,start,sweep].every(Number.isFinite)||r<=0)return;
    const sx=Math.hypot(m[0],m[1]),sy=Math.hypot(m[2],m[3]),dot=m[0]*m[2]+m[1]*m[3];
    if(Math.abs(sx-sy)<Math.max(sx,sy)*1e-7&&Math.abs(dot)<sx*sy*1e-7){
      const c=ap(m,[cx,cy]),p=ap(m,[cx+r*Math.cos(start),cy+r*Math.sin(start)]);
      (info.axis?axes:info.annotation?grayGeo:geo).push({kind:'arc',c,r:r*sx,start:Math.atan2(p[1]-c[1],p[0]-c[0]),sweep:sweep*(m[0]*m[3]-m[1]*m[2]<0?-1:1),...info});
    }else{
      const n=arcN(r*Math.max(sx,sy),sweep,eps),pts=[];
      for(let i=0;i<=n;i++){const a=start+sweep*i/n;pts.push(ap(m,[cx+r*Math.cos(a),cy+r*Math.sin(a)]));} addPoly(pts,info);
    }
  }
  function poly(vs,closed,m,info){
    for(let i=0;i<vs.length-(closed?0:1);i++){
      const p=vs[i],q=vs[(i+1)%vs.length],b=p.bulge||0;
      if(!b){addLine(ap(m,pt(p)),ap(m,pt(q)),info);continue;}
      const dx=q.x-p.x,dy=q.y-p.y,ch=Math.hypot(dx,dy);if(!ch)continue;
      const sw=4*Math.atan(b),h=ch*(1-b*b)/(4*b),cx=(p.x+q.x)/2-dy/ch*h,cy=(p.y+q.y)/2+dx/ch*h;
      addArc(cx,cy,Math.hypot(p.x-cx,p.y-cy),Math.atan2(p.y-cy,p.x-cx),sw,m,info);
    }
  }
  function walk(ents,mp,parentLayer='',parentColor=7,stack=[],parentAnnotation=false,parentAxis=false,parentComponent=null,parentRGB=null,parentFurniture=false,parentNote=false,parentDim=false) {
    if(stack.length>24)throw Error('El DXF contiene demasiados bloques anidados.');
    for(const e of ents||[]) {
      const layer=e.layer&&e.layer!=='0'?e.layer:parentLayer||e.layer||'0';
      if(e.inPaperSpace||e.visible===false||hidden(layer)||e.invisible){counts.hidden++;continue;}
      const axis=parentAxis||isAxis(layer)||(e.type==='INSERT'&&isAxis(e.name));
      if(axis)counts.axes++;// v7: los ejes se dibujan en gris (con sus letras y burbujas), nunca se comparan.
      // v9 · Cotas (pedido de Pipo): se dibujan en gris y se apagan con "Elementos de anotación"; nunca se comparan.
      if(e.type==='DIMENSION'){counts.dimensions++;const b=dxf.blocks?.[e.block];
        if(b&&!stack.includes(e.block)){const ez=e.extrusionDirection?.z??e.extrusionDirectionZ;walk(b.entities,ez<0?mul(mp,[-1,0,0,1,0,0]):mp,layer,e.colorIndex===0?parentColor:e.colorIndex&&e.colorIndex!==256?Math.abs(e.colorIndex):layers[layer]?.colorIndex||parentColor,[...stack,e.block],true,false,null,null,false,true,true);}
        continue;}
      const dim=parentDim||isDim(layer)||(e.type==='INSERT'&&isDim(e.name));if(dim&&!parentDim)counts.dimensions++;
      const reference=refs.layer(layer)||(e.type==='INSERT'&&refBlocks.has(e.name));
      // v6 · Muebles (decisión de Pipo): gris solo si es seguro; cocinas, closets, sanitarios y equipos se comparan.
      const furniture=GRAY_FURNITURE&&!stack.some(rules.notFurniture)&&!(e.type==='INSERT'&&rules.notFurniture(e.name))&&
        (parentFurniture||rules.furnitureLayer(layer)||e.revitCategory===rules.REVIT_FURNITURE);
      // v6 · Límite del terreno: es referencia y sirve para pasar a gris lo de fuera.
      const boundary=!textTypes.has(e.type)&&e.type!=='INSERT'&&rules.boundaryLayer(layer);
      // v6 · Hatch explotado en líneas sobre una capa de hatch: en elevación va gris; en corte, salvo el de muros.
      const viewLines=!textTypes.has(e.type)&&!['INSERT','HATCH','SOLID','3DFACE'].includes(e.type)&&(view==='elevation'||view==='section')&&
        /(^|[^A-Z])(HATCH|PATT|TRAMAS?|ACHURADOS?)([^A-Z]|$)/.test(norm(layer).split('$').pop())&&!(view==='section'&&rules.wallFill({layer}));
      let annotation=parentAnnotation||axis||dim||reference||furniture||boundary||viewLines||isTextLayer(layer)||(e.type==='INSERT'&&isTextBlock(e.name));
      // v8 · Elementos de anotación (interruptor): ejes, burbujas, textos, niveles, cortes y símbolos; no el límite del terreno ni los hatch.
      const note=parentNote||axis||dim||reference||isTextLayer(layer)||(e.type==='INSERT'&&isTextBlock(e.name));
      if(furniture&&!parentFurniture&&!textTypes.has(e.type))counts.furniture++;
      if(boundary)counts.boundary++;
      if(viewLines)counts.viewHatches++;
      if(viewLines&&!hatch)continue;// v10 · hatch explotado en una capa de hatch: se va con el interruptor Hatchs
      if(reference&&!textTypes.has(e.type))counts.references++;
      else if(annotation&&!textTypes.has(e.type))counts.texts++;
      const ez=e.extrusionDirection?.z??e.extrusionDirectionZ;
      if((e.extrusionDirection?.x||e.extrusionDirection?.y)){unsupported['OCS 3D']=(unsupported['OCS 3D']||0)+1;continue;}
      const ocs=['INSERT','ARC','CIRCLE','LWPOLYLINE','POLYLINE','SOLID','TEXT','ATTRIB','ATTDEF','HATCH'];
      const m=ez<0&&ocs.includes(e.type)?mul(mp,[-1,0,0,1,0,0]):mp;
      const color=e.colorIndex===0?parentColor:e.colorIndex&&e.colorIndex!==256?Math.abs(e.colorIndex):layers[layer]?.colorIndex||parentColor;
      const explicitRGB=e.trueColor??(e.colorIndex===0?parentRGB:!e.colorIndex||e.colorIndex===256?layers[layer]?.trueColor:null);
      const info={owner:++owner,layer,sourceColor:color,sourceRGB:explicitRGB??e.color,explicitRGB,annotation,axis,component:parentComponent,window:!!parentComponent||materials.window(layer)};
      if(furniture)info.furniture=true;if(boundary)info.boundary=true;if(note)info.note=true;
      if(!textTypes.has(e.type)&&(rules.railName(layer)||stack.some(rules.railName)))info.rail=true;// v7 · baranda
      if(root.RYA_DEBUG)info.block=stack.join(' > ')+(e.type==='INSERT'?' > '+e.name:'');
      if(['HATCH','SOLID','3DFACE'].includes(e.type)){
        info.revitCategory=e.revitCategory;
        info.white=!annotation&&materials.whiteFill({...info,solid:e.type==='HATCH'?e.solid:true});
        info.role=annotation?'reference':materials.role({...info,solid:e.type==='HATCH'?e.solid:true});
        // v6 · Tipo de vista (decisión de Pipo): en elevación todo hatch va gris; en corte solo se comparan los de muros.
        if(info.role==='architecture'&&!info.white&&(view==='elevation'||view==='section'&&!rules.wallFill(info))){info.role='reference';info.viewGray=true;counts.viewHatches++;}
        if(info.role==='reference')info.neutralRGB=materials.grayColor(info);
        if(info.role!=='architecture')annotation=info.annotation=true;
      }
      if(textTypes.has(e.type)){
        counts.texts++;if(e.type==='ATTDEF'||!e.text)continue;
        const p=e.position||(((e.halign||e.valign)&&e.endPoint)?e.endPoint:e.startPoint);if(!p)continue;
        const attachment=e.attachmentPoint||1,rotation=e.directionVector?Math.atan2(e.directionVector.y,e.directionVector.x):(e.rotation||0)*(e.type==='MTEXT'?1:Math.PI/180);
        texts.push({p:ap(m,pt(p)),h:(e.textHeight||e.height||2.5)*Math.hypot(m[0],m[1]),rot:rotation+Math.atan2(m[1],m[0]),s:clean(e.text),ha:e.type==='MTEXT'?(attachment-1)%3:[0,1,2,0,1,0][e.halign||0]||0,va:e.type==='MTEXT'?[3,2,1][Math.floor((attachment-1)/3)]:e.valign||0,multi:e.type==='MTEXT'});
        continue;
      }
      switch(e.type){
        case 'LINE': if(e.vertices?.length>=2)addLine(ap(m,pt(e.vertices[0])),ap(m,pt(e.vertices[1])),info);break;
        case 'LWPOLYLINE':case 'POLYLINE':if(e.vertices)poly(e.vertices,!!e.shape,m,info);break;
        case 'CIRCLE':addArc(e.center.x,e.center.y,e.radius,0,TAU,m,info);break;
        case 'ARC':{let sw=e.endAngle-e.startAngle;if(sw<=0)sw+=TAU;addArc(e.center.x,e.center.y,e.radius,e.startAngle,sw,m,info);break;}
        case 'ELLIPSE':{
          const u=pt(e.majorAxisEndPoint),r=e.axisRatio,s=e.startAngle||0;let sw=(e.endAngle??TAU)-s;if(sw<=0)sw+=TAU;
          const n=arcN(Math.hypot(...u)*Math.max(Math.hypot(m[0],m[1]),Math.hypot(m[2],m[3])),sw,eps),pts=[];
          for(let i=0;i<=n;i++){const a=s+sw*i/n;pts.push(ap(m,[e.center.x+u[0]*Math.cos(a)-u[1]*r*Math.sin(a),e.center.y+u[1]*Math.cos(a)+u[0]*r*Math.sin(a)]));}addPoly(pts,info);break;
        }
        case 'SPLINE':addPoly(splinePoints(e,eps,m),info);break;
        case 'SOLID':case '3DFACE':{
          const p=e.points||e.vertices;if(!p?.length)break;
          const vs=(e.type==='SOLID'&&p.length===4?[p[0],p[1],p[3],p[2]]:p).map(v=>ap(m,pt(v)));addPoly([...vs,vs[0]],info);(annotation?grayFills:info.white?whiteFills:fills).push({...info,loops:[vs],solid:true,lines:[]});break;
        }
        case 'INSERT':{
          const b=dxf.blocks?.[e.name];if(!b){unsupported['bloque ausente']=(unsupported['bloque ausente']||0)+1;break;}
          if(stack.includes(e.name))throw Error('El DXF contiene un bloque que se inserta a sí mismo.');
          if(!e.position)break;
          const sx=e.xScale??1,sy=e.yScale??1,r=(e.rotation||0)*Math.PI/180,bp=b.position||{x:0,y:0};
          const rows=e.rowCount||1,cols=e.columnCount||1;
          if(rows*cols>10000)throw Error('La matriz de bloques es demasiado grande.');
          for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
            const ox=col*(e.columnSpacing||0),oy=row*(e.rowSpacing||0);
            const T=[Math.cos(r)*sx,Math.sin(r)*sx,-Math.sin(r)*sy,Math.cos(r)*sy,e.position.x+ox*Math.cos(r)-oy*Math.sin(r),e.position.y+ox*Math.sin(r)+oy*Math.cos(r)];
            const component=parentComponent||(!annotation&&!axis&&(materials.window(e.name)||materials.window(layer))?'window-'+(++componentId):null);
            walk(b.entities,mul(m,mul(T,[1,0,0,1,-bp.x,-bp.y])),layer,color,[...stack,e.name],annotation,axis,component,explicitRGB,furniture,note,dim);
          }break;
        }
        case 'HATCH':{
          // v10 · Pilar relleno (criterio v24): con Hatchs apagado, un relleno sólido chico y compacto se sigue comparando (no en elevación).
          counts.hatches++;const pillarTry=!hatch&&e.solid&&view!=='elevation'&&!annotation&&!info.white;if(!hatch&&!pillarTry)break;
          const g0=geo.length,f0=fills.length;
          const loops=[],target=annotation?grayGeo:geo,hinfo={...info,hatchEdge:true};
          for(const l of e.loops||[]){
            const before=target.length;
            if(l.poly)poly(l.poly,true,m,hinfo);
            else for(const edge of l.edges||[]){const v=edge.m||{};
              if(edge.type===1)addLine(ap(m,[v[10],v[20]]),ap(m,[v[11],v[21]]),hinfo);
              else if(edge.type===2){const ccw=v[73]!==0,s=(v[50]||0)*Math.PI/180,en=(v[51]??360)*Math.PI/180;let sw=ccw?en-s:s-en;if(ccw&&sw<=0)sw+=TAU;if(!ccw&&sw>=0)sw-=TAU;addArc(v[10],v[20],v[40],ccw?s:-s,sw,m,hinfo);}
              else if(edge.type===4)addPoly(splinePoints({controlPoints:edge.cp,knotValues:edge.knots,degreeOfSplineCurve:edge.deg},eps,m),hinfo);
              else if(edge.type===3){
                const ccw=v[73]!==0,s=(v[50]||0)*Math.PI/180,en=(v[51]??360)*Math.PI/180;let sw=ccw?en-s:s-en;if(ccw&&sw<=0)sw+=TAU;if(!ccw&&sw>=0)sw-=TAU;
                const start=ccw?s:-s,u=[v[11],v[21]],ratio=v[40]||1,rad=Math.hypot(...u)*Math.max(Math.hypot(m[0],m[1]),Math.hypot(m[2],m[3])),n=arcN(rad,sw,eps),ps=[];
                for(let j=0;j<=n;j++){const a=start+sw*j/n,parameter=Math.atan2(Math.sin(a)/ratio,Math.cos(a)),cs=Math.cos(parameter),sn=Math.sin(parameter)*ratio;ps.push(ap(m,[v[10]+cs*u[0]-sn*u[1],v[20]+cs*u[1]+sn*u[0]]));}addPoly(ps,hinfo);
              }
            }
            const loop=[],parts=target.slice(before);
            for(const g of parts){if(!loop.length)loop.push(at(g,0));const n=g.kind==='arc'?arcN(g.r,g.sweep,eps):1;for(let j=1;j<=n;j++)loop.push(at(g,j/n));}
            if(loop.length>2)loops.push(loop);
          }
          const origin=ap(m,[0,0]),vector=(x,y)=>{const p=ap(m,[x,y]);return[p[0]-origin[0],p[1]-origin[1]];};
          const lines=(e.lines||[]).map(l=>({b:ap(m,[l.bx,l.by]),u:vector(Math.cos(l.a*Math.PI/180),Math.sin(l.a*Math.PI/180)),o:vector(l.ox,l.oy),d:l.d}));
          if(loops.length)(annotation?grayFills:info.white?whiteFills:fills).push({...info,loops,solid:e.solid||!lines.length,lines,pattern:e.pattern||'USER'});
          if(pillarTry)pillars.push({geo:geo.splice(g0),fills:fills.splice(f0)});
          break;
        }
        case 'POINT': if(!annotation)unsupported.POINT=(unsupported.POINT||0)+1;break;// v9 · los puntos de definición de las cotas no se informan
        default: if(!ignoredTypes.has(e.type))unsupported[e.type]=(unsupported[e.type]||0)+1;
      }
    }
  }
  walk(dxf.entities,[unit,0,0,unit,0,0]);
  // v10 · Criterios de la v24 del comparador A·B: hatch dibujado como líneas sueltas y pilares rellenos.
  const sheet=refs.extent(geo);
  for(const q of pillars)if(refs.pillar(q.fills.flatMap(f=>f.loops),sheet)){geo.push(...q.geo);for(const f of q.fills)fills.push({...f,pillar:true});counts.pillars=(counts.pillars||0)+1;}
  const lineHatch=refs.lineHatchOwners(geo);counts.lineHatch=0;
  if(lineHatch.size)for(let i=geo.length-1;i>=0;i--){const g=geo[i];if(!lineHatch.has(g.owner))continue;counts.lineHatch++;
    // Con Hatchs apagado se va; encendido, en elevación queda gris y en corte también, salvo el de muros; en planta se compara.
    if(!hatch)geo.splice(i,1);
    else if(view==='elevation'||view==='section'&&!rules.wallFill(g)){grayGeo.push({...g,annotation:true,viewGray:true,lineHatch:true});geo.splice(i,1);}
    else g.lineHatch=true;
  }
  materials.groupWindows(geo,tolerance);
  const componentByOwner=new Map(geo.filter(g=>g.component).map(g=>[g.owner,g.component]));
  for(const f of [...fills,...whiteFills])if(!f.component&&componentByOwner.has(f.owner))f.component=componentByOwner.get(f.owner);
  const slopes=refs.slopeOwners(geo,tolerance),symbols=new Set([...refs.symbolOwners(geo,fills,tolerance),...refs.diamondOwners(geo,tolerance)]);
  // v9 · En elevación y corte: ejes, rasantes, deslindes y líneas de nivel dibujados como líneas de detalle.
  const guides=view==='elevation'||view==='section'?refs.guideOwners(geo,tolerance):new Set();counts.guides=guides.size;
  // v10 · Etiquetas en rombo o romboide con texto y marcas de nivel con su línea, reconocidas por forma (criterio v24).
  const shapeNotes=refs.shapeNoteOwners(geo.filter(g=>!g.lineHatch),texts);counts.shapeNotes=shapeNotes.size;
  const neutral=new Set([...slopes,...symbols,...guides,...shapeNotes]);
  for(let i=geo.length-1;i>=0;i--)if(neutral.has(geo[i].owner)){grayGeo.push({...geo[i],annotation:true,note:true});geo.splice(i,1);}
  for(let i=fills.length-1;i>=0;i--)if(neutral.has(fills[i].owner)){grayFills.push({...fills[i],note:true});fills.splice(i,1);}
  for(let i=whiteFills.length-1;i>=0;i--)if(neutral.has(whiteFills[i].owner)){grayFills.push({...whiteFills[i],note:true});whiteFills.splice(i,1);}
  counts.slopes=slopes.size;counts.symbols=symbols.size;
  counts.unsupported=Object.values(unsupported).reduce((a,b)=>a+b,0);
  if(counts.unsupported)notes.push('Geometría sin interpretar: '+Object.entries(unsupported).map(([k,v])=>v+' '+k).join(', ')+'. Revisa el plano antes de utilizar el resultado.');
  if(!geo.length&&!fills.length)throw Error('No queda geometría visible para comparar.');
  const bounds=bbox([...geo,...grayGeo],[...fills,...whiteFills,...grayFills]);
  return {geo,grayGeo,axes,texts,fills,whiteFills,grayFills,bounds,counts,notes,unit,view,tessellation:eps};
}
function transform(plan,m) {
  const f=Math.hypot(m[0],m[1]),angle=Math.atan2(m[1],m[0]);
  const mapGeo=gs=>(gs||[]).map(g=>g.kind==='line'?{...g,a:ap(m,g.a),b:ap(m,g.b)}:{...g,c:ap(m,g.c),r:g.r*f,start:g.start+angle});
  const geo=mapGeo(plan.geo),grayGeo=mapGeo(plan.grayGeo),axes=mapGeo(plan.axes);
  const texts=plan.texts.map(t=>({...t,p:ap(m,t.p),h:t.h*f,rot:t.rot+angle}));
  const mapFills=fs=>(fs||[]).map(p=>({...p,loops:p.loops.map(l=>l.map(q=>ap(m,q))),lines:p.lines.map(l=>({...l,b:ap(m,l.b),u:[m[0]*l.u[0]+m[2]*l.u[1],m[1]*l.u[0]+m[3]*l.u[1]],o:[m[0]*l.o[0]+m[2]*l.o[1],m[1]*l.o[0]+m[3]*l.o[1]]}))}));
  const fills=mapFills(plan.fills),whiteFills=mapFills(plan.whiteFills),grayFills=mapFills(plan.grayFills);
  return {...plan,geo,grayGeo,axes,texts,fills,whiteFills,grayFills,bounds:bbox([...geo,...grayGeo],[...fills,...whiteFills,...grayFills])};
}
function segments(plan,eps){
  const out=[];
  for(let id=0;id<plan.geo.length;id++){
    const g=plan.geo[id],n=g.kind==='arc'?arcN(g.r,g.sweep,eps):1;
    for(let j=0;j<n;j++){const a=at(g,j/n),b=at(g,(j+1)/n);if(Math.hypot(b[0]-a[0],b[1]-a[1])>1e-8)out.push({a,b,id,u0:j/n,u1:(j+1)/n});}
  }
  if(out.length>600000)throw Error('El plano tiene demasiada geometría para esta primera versión. Divide el DXF por plantas.');
  return out;
}
function cellKeys(a,b,cell,pad=0){
  const n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/(cell*0.45))),set=new Set();
  for(let j=0;j<=n;j++){const x=Math.floor((a[0]+(b[0]-a[0])*j/n)/cell),y=Math.floor((a[1]+(b[1]-a[1])*j/n)/cell);
    for(let xx=x-pad;xx<=x+pad;xx++)for(let yy=y-pad;yy<=y+pad;yy++)set.add(xx+','+yy);
  }return set;
}
class Index {
  constructor(segs,cell){this.cell=cell;this.segs=segs;this.grid=new Map();
    for(let i=0;i<segs.length;i++)for(const k of cellKeys(segs[i].a,segs[i].b,cell)){let v=this.grid.get(k);if(!v)this.grid.set(k,v=[]);v.push(i);}
  }
  near(s){const ids=new Set();for(const k of cellKeys(s.a,s.b,this.cell,1))for(const i of this.grid.get(k)||[])ids.add(i);return ids;}
}
function coverage(s,index,tol){
  const dx=s.b[0]-s.a[0],dy=s.b[1]-s.a[1],L=Math.hypot(dx,dy),ux=dx/L,uy=dy/L,intervals=[];
  for(const id of index.near(s)){
    const q=index.segs[id],qx=q.b[0]-q.a[0],qy=q.b[1]-q.a[1],QL=Math.hypot(qx,qy);
    // Crossings are not shared geometry. Parallel edges and tessellated curves are.
    if(Math.abs(ux*qx+uy*qy)/QL < 0.996194698)continue;
    let t0=((q.a[0]-s.a[0])*ux+(q.a[1]-s.a[1])*uy)/L,t1=((q.b[0]-s.a[0])*ux+(q.b[1]-s.a[1])*uy)/L;
    let p0=(q.a[0]-s.a[0])*(-uy)+(q.a[1]-s.a[1])*ux,p1=(q.b[0]-s.a[0])*(-uy)+(q.b[1]-s.a[1])*ux;
    if(t0>t1){[t0,t1]=[t1,t0];[p0,p1]=[p1,p0];}
    if(t1 < -tol/L || t0 > 1+tol/L || Math.min(p0,p1)>tol || Math.max(p0,p1)<-tol)continue;
    const dp=p1-p0;
    if(Math.abs(dp)>1e-12){const lo=Math.max(0,Math.min((-tol-p0)/dp,(tol-p0)/dp)),hi=Math.min(1,Math.max((-tol-p0)/dp,(tol-p0)/dp));if(lo>hi)continue;const width=t1-t0;const start=t0;t0=start+width*lo;t1=start+width*hi;p0=p0+dp*lo;p1=p0+dp*(hi-lo);}
    const lo=Math.max(0,t0-Math.sqrt(Math.max(0,tol*tol-p0*p0))/L),hi=Math.min(1,t1+Math.sqrt(Math.max(0,tol*tol-p1*p1))/L);
    if(hi>lo)intervals.push([lo,hi]);
  }
  intervals.sort((a,b)=>a[0]-b[0]);const out=[];
  for(const q of intervals){const prev=out.at(-1);if(prev&&q[0]<=prev[1]+1e-9)prev[1]=Math.max(prev[1],q[1]);else out.push(q);}
  return out;
}
function cut(g,a,b){return g.kind==='arc'?{...g,start:g.start+g.sweep*a,sweep:g.sweep*(b-a)}:{...g,a:at(g,a),b:at(g,b)};}
// v7 · Barandas (decisión de Pipo): la misma baranda dibujada con hatch en un plano y con líneas en el otro no es cambio.
// Un tramo de baranda calza donde el otro plano tiene, a menos de RAIL_NEAR, dos líneas paralelas distintas (una cinta)
// o una línea de baranda. Si la terraza se alargó, solo el tramo nuevo queda marcado.
const RAIL_NEAR=100,RAIL_GAP=300,RAIL_END=150;
function railIntervals(s,index,R=RAIL_NEAR){
  const dx=s.b[0]-s.a[0],dy=s.b[1]-s.a[1],L=Math.hypot(dx,dy);if(L<1e-6)return [];const ux=dx/L,uy=dy/L,items=[];
  for(const id of index.near(s)){
    const q=index.segs[id],qx=q.b[0]-q.a[0],qy=q.b[1]-q.a[1],QL=Math.hypot(qx,qy);
    if(QL<1e-9||Math.abs(ux*qx+uy*qy)/QL<0.996194698)continue;
    const p=((q.a[0]+q.b[0])/2-s.a[0])*(-uy)+((q.a[1]+q.b[1])/2-s.a[1])*ux;if(Math.abs(p)>R)continue;
    let t0=((q.a[0]-s.a[0])*ux+(q.a[1]-s.a[1])*uy)/L,t1=((q.b[0]-s.a[0])*ux+(q.b[1]-s.a[1])*uy)/L;if(t0>t1)[t0,t1]=[t1,t0];
    const lo=Math.max(0,t0),hi=Math.min(1,t1);if(hi-lo>1e-9)items.push({p,lo,hi,rail:!!q.rail});
  }
  if(!items.length)return [];
  items.sort((a,b)=>a.p-b.p);let c=-1,last=-Infinity;for(const it of items){if(it.p-last>5)c++;it.c=c;last=it.p;}
  const ev=[];for(const it of items)ev.push([it.lo,1,it],[it.hi,-1,it]);ev.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const open=new Map(),value=o=>o.rail>0?2:o.n>0?1:0,raw=[];let score=0,start=0;
  for(const [t,d,it] of ev){const o=open.get(it.c)||{n:0,rail:0},before=value(o);o.n+=d;if(it.rail)o.rail+=d;open.set(it.c,o);
    const next=score+value(o)-before;if(score<2&&next>=2)start=t;else if(score>=2&&next<2&&t>start)raw.push([start,t]);score=next;}
  // Cortes cortos (un muro que cruza) y remates de pocos centímetros no separan la baranda.
  const out=[];for(const r of raw){const p=out.at(-1);if(p&&(r[0]-p[1])*L<RAIL_GAP)p[1]=Math.max(p[1],r[1]);else out.push([...r]);}
  if(out.length){if(out[0][0]*L<RAIL_END)out[0][0]=0;if((1-out.at(-1)[1])*L<RAIL_END)out.at(-1)[1]=1;}
  return out;
}
const ringPieces=polygon=>{const out=[];for(const ring of polygon)for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length];if(Math.hypot(b[0]-a[0],b[1]-a[1])>1e-6)out.push({a,b});}return out;};
function nearPoint(p,index,d){for(const id of index.near({a:p,b:p})){const q=index.segs[id],dx=q.b[0]-q.a[0],dy=q.b[1]-q.a[1],L2=dx*dx+dy*dy;
  const t=L2?Math.max(0,Math.min(1,((p[0]-q.a[0])*dx+(p[1]-q.a[1])*dy)/L2)):0;if(Math.hypot(q.a[0]+dx*t-p[0],q.a[1]+dy*t-p[1])<=d)return true;}return false;}
// Relleno de baranda: parte que el otro plano ya dibuja (franja de ±RAIL_NEAR junto a los tramos que calzan) y parte nueva.
function railFill(polygon,index,F,tol){
  const rects=[];
  for(const s of ringPieces(polygon)){const dx=s.b[0]-s.a[0],dy=s.b[1]-s.a[1],L=Math.hypot(dx,dy),nx=-dy/L*RAIL_NEAR,ny=dx/L*RAIL_NEAR;
    for(const [lo,hi] of railIntervals(s,index)){const p0=[s.a[0]+dx*lo,s.a[1]+dy*lo],p1=[s.a[0]+dx*hi,s.a[1]+dy*hi];
      rects.push([[[p0[0]+nx,p0[1]+ny],[p1[0]+nx,p1[1]+ny],[p1[0]-nx,p1[1]-ny],[p0[0]-nx,p0[1]-ny],[p0[0]+nx,p0[1]+ny]]]);}}
  if(!rects.length)return null;
  const zone=F.operation('union',...rects.map(r=>[r])),same=F.operation('intersection',[polygon],zone);if(!same.length)return null;
  const sliver=p=>F.polyArea(p)<=Math.max(1e-6,ringPieces(p).reduce((n,s)=>n+Math.hypot(s.b[0]-s.a[0],s.b[1]-s.a[1]),0)*Math.max(tol,5)*.5);
  const rest=F.operation('difference',[polygon],zone);return{same:[...same,...rest.filter(sliver)],diff:rest.filter(p=>!sliver(p))};
}
// Pasa a "igual" los tramos de baranda de P que el plano Q dibuja de otra forma, sus remates cortos
// y las líneas de Q que solo eran esa misma baranda dibujada con líneas.
function railings(P,Q,qIndex,eps,cell,matchedPolys){
  const pieces=[],rest=[];let moved=0;
  for(const g of P.diff){
    if(!g.rail||g.kind!=='line'){rest.push(g);continue;}
    const ints=railIntervals(g,qIndex);if(!ints.length){rest.push(g);continue;}
    let prev=0;for(const [lo,hi] of ints){if(lo>prev)rest.push(cut(g,prev,lo));const part=cut(g,lo,hi);P.same.push(part);pieces.push(part);moved+=length(part);prev=hi;}
    if(prev<1)rest.push(cut(g,prev,1));
  }
  for(const poly of matchedPolys)pieces.push(...ringPieces(poly));
  if(!pieces.length){P.diff=rest;return 0;}
  const mi=new Index(pieces,Math.max(cell,RAIL_NEAR));
  // Remates cortos (tapas de 1 a 15 cm) que tocan una baranda ya reconocida.
  P.diff=rest.filter(g=>{if(!g.rail||length(g)>RAIL_END)return true;const ends=[at(g,0),at(g,1)];
    if(ends.some(p=>nearPoint(p,mi,5))){P.same.push(g);moved+=length(g);return false;}return true;});
  // Líneas del otro plano que corren junto a la baranda reconocida: eran la misma baranda.
  const qrest=[];
  for(const g of Q.diff){if(g.kind!=='line'){qrest.push(g);continue;}
    if(length(g)<=RAIL_END&&nearPoint(g.a,mi,RAIL_NEAR)&&nearPoint(g.b,mi,RAIL_NEAR)){Q.same.push(g);moved+=length(g);continue;}
    const iv=coverage(g,mi,RAIL_NEAR);let prev=0;
    for(const [lo,hi] of iv){if(lo>prev)qrest.push(cut(g,prev,lo));if((hi-lo)*length(g)>1){const part=cut(g,lo,hi);Q.same.push(part);moved+=length(part);}else qrest.push(cut(g,lo,hi));prev=hi;}
    if(prev<1)qrest.push(cut(g,prev,1));}
  Q.diff=qrest;
  return moved;
}
function classify(plan,segs,index,tol){
  const ranges=Array.from({length:plan.geo.length},()=>[]);
  for(const s of segs){const covered=coverage(s,index,tol);let prev=0;
    const put=(a,b,same)=>{if(b-a>1e-10)ranges[s.id].push([s.u0+(s.u1-s.u0)*a,s.u0+(s.u1-s.u0)*b,same]);};
    for(const [a,b] of covered){if(a>prev)put(prev,a,false);put(a,b,true);prev=b;}if(prev<1)put(prev,1,false);
  }
  const same=[],diff=[],owners=new Map();
  for(let id=0;id<ranges.length;id++){
    const g=plan.geo[id],merged=[];
    for(const r of ranges[id]){const p=merged.at(-1);if(p&&p[2]===r[2]&&Math.abs(p[1]-r[0])<1e-8)p[1]=r[1];else merged.push([...r]);}
    for(const [a,b,isSame] of merged){if((b-a)*length(g)<tol*0.02)continue;(isSame?same:diff).push(cut(g,a,b));const state=owners.get(g.owner)||0;owners.set(g.owner,state|(isSame?1:2));}
  }
  return {same,diff,owners};
}
function autoTranslation(A,B,tol){
  // Translation votes use only long architectural edges, never labels or axes.
  const lines=p=>p.geo.filter(g=>g.kind==='line'&&length(g)>300).sort((a,b)=>length(b)-length(a)).slice(0,600);
  const a=lines(A),b=lines(B),bin=Math.max(3,tol*3),votes=new Map();
  for(const x of a)for(const y of b){const lx=length(x),ly=length(y);if(Math.abs(lx-ly)>tol*2)continue;
    const ux=(x.b[0]-x.a[0])/lx,uy=(x.b[1]-x.a[1])/lx,vx=(y.b[0]-y.a[0])/ly,vy=(y.b[1]-y.a[1])/ly;
    if(Math.abs(ux*vx+uy*vy)<0.99999)continue;
    const dx=(x.a[0]+x.b[0]-y.a[0]-y.b[0])/2,dy=(x.a[1]+x.b[1]-y.a[1]-y.b[1])/2,k=Math.round(dx/bin)+','+Math.round(dy/bin);
    const v=votes.get(k)||{n:0,x:0,y:0};v.n++;v.x+=dx;v.y+=dy;votes.set(k,v);
  }
  const segA=segments(A,Math.min(.2,tol/5)),box=A.bounds,cell=Math.max(50,tol*8,Math.hypot(box[2]-box[0],box[3]-box[1])/128),index=new Index(segA,cell);
  const sample=b.filter((_,i)=>i%Math.max(1,Math.floor(b.length/180))===0),score=(dx,dy)=>{
    let total=0,hit=0;for(const s of sample){const q={a:[s.a[0]+dx,s.a[1]+dy],b:[s.b[0]+dx,s.b[1]+dy]},L=Math.min(length(s),5000);total+=L;hit+=coverage(q,index,tol).reduce((n,[a,b])=>n+b-a,0)*L;}return total?hit/total:0;
  };
  const original=score(0,0);let best={score:original,m:I};
  for(const v of [...votes.values()].sort((a,b)=>b.n-a.n).slice(0,5)){const dx=v.x/v.n,dy=v.y/v.n,s=score(dx,dy);if(s>best.score)best={score:s,m:[1,0,0,1,dx,dy]};}
  return best.score>original+0.12&&best.score>0.4?{...best,mode:'auto'}:{score:original,m:I,mode:'coordinates'};
}
function autoAxes(A,B,tol,baseline){
  // Axes supply a frame/scale only. They never enter geometry or fill comparison.
  const families=p=>{
    const groups=[];
    const longest=(p.axes||[]).filter(g=>g.kind==='line').reduce((n,g)=>Math.max(n,length(g)),0);
    for(const g of p.axes||[]){
      if(g.kind!=='line'||length(g)<Math.max(tol*5,longest*.15))continue;
      const angle=((Math.atan2(g.b[1]-g.a[1],g.b[0]-g.a[0])%Math.PI)+Math.PI)%Math.PI;
      let group=groups.find(q=>Math.abs(Math.sin(q.angle-angle))<1e-5);
      if(!group){group={angle,n:[-Math.sin(angle),Math.cos(angle)],positions:[]};groups.push(group);}
      const pos=((g.a[0]+g.b[0])*group.n[0]+(g.a[1]+g.b[1])*group.n[1])/2;
      if(!group.positions.some(x=>Math.abs(x-pos)<tol*.1))group.positions.push(pos);
    }
    for(const g of groups)g.positions.sort((a,b)=>a-b);
    return groups.filter(q=>q.positions.length<=40);
  };
  const a=families(A),b=families(B);
  if(!a.some(q=>q.positions.length>=2)||!b.some(q=>q.positions.length>=2))return baseline;
  const axisHits=(pa,pb,scale=1,sign=1,shift=0)=>pa.filter(x=>pb.some(y=>Math.abs(x-scale*sign*y-shift)<=tol*2)).length;
  const sharedFrame=()=>{
    const mapped={axes:(B.axes||[]).filter(g=>g.kind==='line').map(g=>({...g,a:ap(baseline.m,g.a),b:ap(baseline.m,g.b)}))};
    const aligned=families(mapped);
    for(const x of a.filter(q=>q.positions.length>=2)){
      const y=aligned.find(q=>Math.abs(Math.sin(q.angle-x.angle))<1e-5);
      const ax=a.find(q=>q!==x&&Math.abs(q.n[0]*x.n[0]+q.n[1]*x.n[1])<1e-5);
      const by=ax&&aligned.find(q=>Math.abs(Math.sin(q.angle-ax.angle))<1e-5);
      if(!y||!ax||!by)continue;
      if(axisHits(x.positions,y.positions)>=Math.max(2,Math.ceil(Math.min(x.positions.length,y.positions.length)*.8))&&
         axisHits(ax.positions,by.positions)>=Math.max(1,Math.ceil(Math.min(ax.positions.length,by.positions.length)*.8)))return true;
    }
    return false;
  };
  if(sharedFrame())return baseline;
  const cell=Math.max(50,tol*8,Math.hypot(A.bounds[2]-A.bounds[0],A.bounds[3]-A.bounds[1])/128);
  const index=new Index(segments(A,Math.min(.2,tol/5)),cell);
  const sample=B.geo.filter(g=>g.kind==='line'&&length(g)>tol*10).sort((x,y)=>length(y)-length(x)).slice(0,100);
  const score=(m,limit=sample.length)=>{
    let hit=0,total=0;
    for(let i=0;i<limit;i++){const s=sample[Math.floor(i*sample.length/limit)],q={a:ap(m,s.a),b:ap(m,s.b)},weight=Math.min(length(s),5000);total+=weight;hit+=coverage(q,index,tol).reduce((v,[lo,hi])=>v+hi-lo,0)*weight;}
    return total?hit/total:0;
  };
  let best={...baseline,score:score(baseline.m)};
  const topShifts=(pa,pb,scale,sign)=>{
    const votes=new Map(),bin=tol*2;
    for(const x of pa)for(const y of pb){const shift=x-scale*sign*y,key=Math.round(shift/bin),v=votes.get(key)||{n:0,total:0};v.n++;v.total+=shift;votes.set(key,v);}
    return [...votes.values()].sort((x,y)=>y.n-x.n).slice(0,3).map(v=>v.total/v.n);
  };
  for(const x of a.filter(q=>q.positions.length>=2))for(const y of b.filter(q=>q.positions.length>=2)){
    const ax=a.find(q=>q!==x&&Math.abs(q.n[0]*x.n[0]+q.n[1]*x.n[1])<1e-5);
    const by=b.find(q=>q!==y&&Math.abs(q.n[0]*y.n[0]+q.n[1]*y.n[1])<1e-5);
    if(!ax||!by)continue;
    for(const turn of [0,Math.PI]){
    const angle=x.angle-y.angle+turn,c=Math.cos(angle),s=Math.sin(angle),firstSign=turn? -1:1;
    const sign=(c*by.n[0]-s*by.n[1])*ax.n[0]+(s*by.n[0]+c*by.n[1])*ax.n[1]>0?1:-1;
    const scales=new Map();
    for(let i=0;i<x.positions.length;i++)for(let j=i+1;j<x.positions.length;j++)
      for(let k=0;k<y.positions.length;k++)for(let l=k+1;l<y.positions.length;l++){
        const scale=(x.positions[j]-x.positions[i])/(y.positions[l]-y.positions[k]);
        if(scale<.01||scale>100)continue;
        const key=Math.round(Math.log(scale)*10000),v=scales.get(key)||{n:0,total:0};v.n++;v.total+=scale;scales.set(key,v);
      }
    const choices=[...new Set([1,...[...scales.values()].sort((u,v)=>v.n-u.n).slice(0,4).map(v=>v.total/v.n)].map(v=>Math.round(v*1e8)/1e8))];
    for(const scale of choices)for(const u of topShifts(x.positions,y.positions,scale,firstSign))
      for(const v of topShifts(ax.positions,by.positions,scale,sign)){
        if(axisHits(x.positions,y.positions,scale,firstSign,u)<Math.max(2,Math.ceil(Math.min(x.positions.length,y.positions.length)*.5))||
           axisHits(ax.positions,by.positions,scale,sign,v)<Math.max(1,Math.ceil(Math.min(ax.positions.length,by.positions.length)*.5)))continue;
        const det=x.n[0]*ax.n[1]-x.n[1]*ax.n[0];
        const m=[scale*c,scale*s,-scale*s,scale*c,(u*ax.n[1]-x.n[1]*v)/det,(x.n[0]*v-u*ax.n[0])/det];
        if(score(m,Math.min(18,sample.length))<Math.max(.3,best.score-.15))continue;
        const matched=score(m);
        if(matched>best.score+.08&&matched>.45)best={m,score:matched,mode:'axes',scale};
      }
    }
  }
  return best.mode==='axes'?best:baseline;
}
function compare(A,B,options={},progress=()=>{}){
  const tol=options.tolerance||1,eps=Math.min(.2,tol/5);let alignment;
  if(options.matrix){const m=options.matrix;if(m.length!==6||!m.every(Number.isFinite)||Math.hypot(m[0],m[1])<1e-8)throw Error('La alineación no es válida.');alignment={m,mode:'manual'};}
  else if(options.autoAlign===false)alignment={m:I,mode:'coordinates'};
  else {progress('Alineando los planos…');alignment=autoAxes(A,B,tol,autoTranslation(A,B,tol));}
  const rules=root.RYARules||(typeof require==='function'?require('./rules.js'):null);
  const fillEngine=root.RYAFills||(typeof require==='function'?require('./fills.js'):null);
  if(!fillEngine)throw Error('No se pudo cargar el comparador de rellenos.');
  // v6 · Fuera del terreno (decisión de Pipo): siempre gris, en A y en B, antes de comparar.
  progress('Buscando el límite del terreno…');
  const lot=rules.applyLot(A,transform(B,alignment.m),A.view||'plan',fillEngine);
  A=lot.A;
  // v10 · Trazos de menos de 0,02 tolerancias (puertas 3D de Revit explotadas en miles de trocitos) no se ven ni cuentan en el resultado;
  // sacarlos del índice evita que una lámina completa tarde muchos minutos.
  const visible=ss=>ss.filter(q=>Math.hypot(q.b[0]-q.a[0],q.b[1]-q.a[1])>=tol*.02);
  const aligned=lot.B,sa=visible(segments(A,eps)),sb=visible(segments(aligned,eps)),bounds=bbox([...A.geo,...aligned.geo,...aligned.grayGeo],[...A.fills,...aligned.fills,...aligned.whiteFills,...aligned.grayFills]);
  const cell=Math.max(50,tol*8,Math.hypot(bounds[2]-bounds[0],bounds[3]-bounds[1])/128);
  const ia=new Index(sa,cell),ib=new Index(sb,cell);
  // v7 · Barandas: índices con alcance de RAIL_NEAR, solo si algún plano tiene barandas.
  for(const s of sa)if(A.geo[s.id].rail)s.rail=true;for(const s of sb)if(aligned.geo[s.id].rail)s.rail=true;
  const hasRail=[A,aligned].some(p=>p.geo.some(g=>g.rail)||p.fills.some(f=>f.rail)),railPolys={A:[],B:[]};
  const ra=hasRail?(cell>=RAIL_NEAR?ia:new Index(sa,RAIL_NEAR)):null,rb=hasRail?(cell>=RAIL_NEAR?ib:new Index(sb,RAIL_NEAR)):null;
  // Solo cuentan las líneas dibujadas como líneas, no los bordes de otros rellenos (un hueco que se rellena sí es cambio).
  const drawn=p=>visible(segments({geo:p.geo.filter(g=>!g.hatchEdge)},eps)),la=new Index(drawn(A),cell),lb=new Index(drawn(aligned),cell);
  progress('Identificando lo nuevo…');const cb=classify(aligned,sb,ia,tol);
  progress('Identificando lo retirado…');const ca=classify(A,sa,ib,tol);
  // v7 · Fracción del contorno de un relleno que el otro plano dibuja con líneas (baranda con hatch en B y con líneas en A).
  const outlined=(polygon,side)=>{const index=side==='A'?la:lb,t=Math.max(tol*5,5);let total=0,hit=0;
    for(const ring of polygon)for(let i=1;i<ring.length;i++){const s={a:ring[i-1],b:ring[i]},L=Math.hypot(s.b[0]-s.a[0],s.b[1]-s.a[1]);if(L<1e-6)continue;total+=L;hit+=coverage(s,index,t).reduce((n,[x,y])=>n+y-x,0)*L;}
    return total?hit/total:0;};
  const railSplit=hasRail?(polygon,side)=>{const parts=railFill(polygon,side==='A'?ra:rb,fillEngine,tol);if(parts)(side==='A'?railPolys.B:railPolys.A).push(...parts.same);return parts;}:null;
  progress('Comparando rellenos de muros…');
  const filled=fillEngine.compare(A,aligned,{tolerance:tol,outlined,railSplit},progress),fills=filled.fills;
  let railLength=0;
  if(hasRail){
    const pb={diff:cb.diff,same:cb.same},pa={diff:ca.diff,same:ca.same};
    railLength+=railings(pb,pa,ra,eps,cell,railPolys.B)+railings(pa,pb,rb,eps,cell,railPolys.A);
    cb.diff=pb.diff;ca.diff=pa.diff;
  }
  const geometricKeep=cb.same.reduce((n,g)=>n+length(g),0),geometricAdded=cb.diff.reduce((n,g)=>n+length(g),0),geometricRemoved=ca.diff.reduce((n,g)=>n+length(g),0);
  const changedWindows=new Set(cb.diff.filter(g=>g.component).map(g=>g.component));
  for(const f of fills)if(f.color==='red'&&f.component)changedWindows.add(f.component);
  if(changedWindows.size){
    cb.same=cb.same.filter(g=>!changedWindows.has(g.component));
    cb.diff=[...cb.diff.filter(g=>!changedWindows.has(g.component)),...aligned.geo.filter(g=>changedWindows.has(g.component))];
    for(const f of fills)if(f.component&&changedWindows.has(f.component)&&f.color!=='yellow')f.color='red';
  }
  const notes=[...new Set([...A.notes,...B.notes])];
  const kept=cb.same.reduce((n,g)=>n+length(g),0),added=cb.diff.reduce((n,g)=>n+length(g),0),removed=ca.diff.reduce((n,g)=>n+length(g),0);
  if(geometricKeep/(geometricKeep+geometricAdded+geometricRemoved||1)<.15)notes.push('Hay poca geometría coincidente. Revisa la alineación antes de descargar.');
  const source=p=>({geo:p.geo,grayGeo:[...p.grayGeo,...(p.axes||[])],grayFills:p.grayFills||[],whiteFills:p.whiteFills||[],texts:p.texts,fills:p.fills,bounds:p.bounds});
  const result={keep:cb.same,red:cb.diff,yellow:ca.diff,grayGeo:[...aligned.grayGeo,...(aligned.axes||[])],grayFills:aligned.grayFills,whiteFills:aligned.whiteFills,texts:aligned.texts,fills,bounds,A:source(A),B:source(aligned),originalB:source(B),notes,meta:{tolerance:tol,unitA:A.unit,unitB:B.unit,hatch:true,alignment,countsA:A.counts,countsB:B.counts,lengths:{kept,added,removed},view:A.view||'plan',terrain:{...lot.info,ring:undefined},furniture:{A:A.counts.furniture,B:B.counts.furniture},viewHatches:{A:A.counts.viewHatches,B:B.counts.viewHatches},fillAreas:filled.areas,restyledArea:filled.areas.restyled,railLength,splitFills:filled.split,changedWindows:changedWindows.size,tessellation:eps}};
  const ink=root.RYAPresentation||(typeof require==='function'?require('./presentation.js'):null);
  if(!ink)throw Error('No se pudo preparar la representación del plano.');
  progress('Limpiando la representación…');return ink.resolve(result);
}
const COLORS={keep:[0,0,0],red:[237,65,51],yellow:[242,195,0],texts:[154,159,165],header:[97,89,75]};
const layerNames={keep:'RYA_CONSERVADO',red:'RYA_NUEVO',yellow:'RYA_RETIRADO',texts:'RYA_REFERENCIAS',header:'ENCABEZADO'};
function toDxf(result){
  const H=root.RYAHeader||(typeof require==='function'?require('./header.js'):null);
  if(!H)throw Error('No se pudo cargar la viñeta del DXF.');
  const D=root.RYADxfDocument||(typeof require==='function'?require('./dxf-document.js'):null);
  if(!D)throw Error('No se pudo cargar la estructura del DXF.');
  const header=H.create(result.exportInfo),bb=H.bounds(result),hs=(bb[2]-bb[0])/header.width;
  const HP=(x,y)=>[bb[0]+x*hs,bb[3]+.6*hs+(header.height-y)*hs];
  const pairs=[],put=(c,v)=>pairs.push(String(c),String(v)),num=v=>Number(v.toFixed(8)),point=(p,code=10)=>{put(code,num(p[0]));put(code+10,num(p[1]));put(code+20,0);};
  const rgb=c=>(c[0]<<16)|(c[1]<<8)|c[2];
  const escape=s=>String(s).replace(/[\r\n]/g,' ');
  let handle=D.firstHandle;const base=(type,color,subclass,trueColor=null)=>{put(0,type);put(5,(handle++).toString(16).toUpperCase());put(330,D.modelOwner);put(100,'AcDbEntity');put(8,layerNames[color]);put(62,256);if(trueColor)put(420,rgb(trueColor));put(100,subclass);};
  const drawFill=f=>{
    base('HATCH',f.color,'AcDbHatch',f.white?[255,255,255]:f.color==='texts'?f.neutralRGB:null);point([0,0]);put(210,0);put(220,0);put(230,1);put(2,f.solid?'SOLID':escape(f.pattern||'USER'));put(70,f.solid?1:0);put(71,0);put(91,f.loops.length);
    f.loops.forEach((l,i)=>{put(92,i===0?3:2);put(72,0);put(73,1);put(93,l.length);for(const p of l){put(10,num(p[0]));put(20,num(p[1]));}put(97,0);});put(75,0);put(76,1);
    if(!f.solid){put(52,0);put(41,1);put(77,0);put(78,f.lines.length);for(const l of f.lines){put(53,num(Math.atan2(l.u[1],l.u[0])*180/Math.PI));put(43,num(l.b[0]));put(44,num(l.b[1]));put(45,num(l.o[0]));put(46,num(l.o[1]));put(79,l.d.length);for(const d of l.d)put(49,num(d*Math.hypot(...l.u)));}}
    put(98,0);
  };
  for(const f of result.grayFills||[])drawFill({...f,color:'texts'});
  for(const f of result.whiteFills||[])drawFill({...f,color:'texts'});
  for(const color of ['keep','yellow','red','texts'])for(const g of color==='texts'?(result.grayGeo||[]):result[color]){
    if(g.kind==='line'){base('LINE',color,'AcDbLine');point(g.a);point(g.b,11);}
    else {const circle=Math.abs(g.sweep)>=TAU-1e-7;base(circle?'CIRCLE':'ARC',color,'AcDbCircle');point(g.c);put(40,num(g.r));if(!circle){put(100,'AcDbArc');let start=g.start,end=g.start+g.sweep;if(g.sweep<0)[start,end]=[end,start];put(50,num(((start*180/Math.PI)%360+360)%360));put(51,num(((end*180/Math.PI)%360+360)%360));}}
  }
  for(const f of result.fills||[])drawFill(f);
  for(const t of result.texts){if(!t.s||t.h<=0)continue;base('MTEXT','texts','AcDbMText');point(t.p);put(40,num(t.h));put(41,0);put(71,(t.va===3?0:t.va===2?1:2)*3+t.ha+1);put(72,1);put(7,'STANDARD');point([Math.cos(t.rot),Math.sin(t.rot)],11);
    const s=t.s.split('\n').map(escape).join('\\P');const chunks=s.match(/.{1,240}/g)||[''];for(let i=0;i<chunks.length;i++)put(i===chunks.length-1?1:3,chunks[i]);
  }
  // Viñeta y logo como entidades CAD: nunca una imagen vinculada al DXF.
  for(const f of header.fills)for(const loops of f.polygons||[f.loops]){
    base('HATCH','header','AcDbHatch',f.color);point([0,0]);put(210,0);put(220,0);put(230,1);put(2,'SOLID');put(70,1);put(71,0);put(91,loops.length);
    loops.forEach((l,i)=>{put(92,i?2:3);put(72,0);put(73,1);put(93,l.length);for(const p of l){const q=HP(...p);put(10,num(q[0]));put(20,num(q[1]));}put(97,0);});put(75,0);put(76,1);put(98,0);
  }
  const headerText=(t,pos,height)=>{
    base('MTEXT','header','AcDbMText',t.color);point([pos[0],pos[1]+height]);put(40,num(height));put(41,0);put(71,{left:1,center:2,right:3}[t.align]||1);put(72,1);put(7,t.bold?'VIALAG_NEGRITA':'STANDARD');put(1,escape(t.s));
  };
  for(const t of header.texts)headerText(t,HP(t.x,t.y),t.h*.72*hs);
  headerText({s:H.credit,color:[126,112,91],align:'center'},[(bb[0]+bb[2])/2,bb[1]-.8*hs],.28*.72*hs);
  return D.create(pairs.join('\r\n')+'\r\n',[bb[0],bb[1]-1.0*hs,...HP(header.width,0)],handle);
}
root.RYAEngine={parse,metadata,prepare,compare,transform,bbox,toDxf,colors:COLORS,layerNames,at,length,units,segments,coverage,Index};
if(typeof module!=='undefined'&&module.exports)module.exports=root.RYAEngine;
})(typeof self!=='undefined'?self:globalThis);

