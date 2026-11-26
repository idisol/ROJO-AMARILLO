/* Una viñeta vectorial común para PDF y DXF, basada en la entrega del comparador v19. */
(function(root){
'use strict';
const logo=root.VIALAGLogo||(typeof require==='function'?require('./logo-vector.js'):null);
const brown=[97,89,75],white=[255,255,255],muted=[91,102,114],light=[239,233,223];
const credit='Desarrollado por VialAG para revisiones y diagnósticos preliminares.';
const bounds=r=>{
  const b=[...r.bounds],put=p=>{b[0]=Math.min(b[0],p[0]);b[1]=Math.min(b[1],p[1]);b[2]=Math.max(b[2],p[0]);b[3]=Math.max(b[3],p[1]);};
  for(const g of r.grayGeo||[]){if(g.kind==='line'){put(g.a);put(g.b);}else{put([g.c[0]-g.r,g.c[1]-g.r]);put([g.c[0]+g.r,g.c[1]+g.r]);}}
  for(const t of r.texts||[]){const lines=t.s.split('\n'),w=Math.max(...lines.map(s=>s.length))*t.h*.65,h=lines.length*t.h*1.4,x0=t.ha===1?-w/2:t.ha===2?-w:0,y0=t.multi?(t.va===3?-h:t.va===2?-h/2:0):-t.h*.3;
    for(const [x,y]of [[x0,y0],[x0+w,y0],[x0,y0+h],[x0+w,y0+h]])put([t.p[0]+x*Math.cos(t.rot)-y*Math.sin(t.rot),t.p[1]+x*Math.sin(t.rot)+y*Math.cos(t.rot)]);
  }return b;
};
function stamp(date){return new Intl.DateTimeFormat('es-CL',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false,timeZone:'America/Santiago'}).format(new Date(date||Date.now()));}
const shorten=(s,n)=>{s=String(s||'');return s.length<=n?s:s.slice(0,Math.ceil((n-3)/2))+'…'+s.slice(-Math.floor((n-3)/2));};
function create(info={}){
  const width=45.12,height=5.2,bar=2.18,fills=[],texts=[];
  const rect=(x,y,w,h,color)=>fills.push({color,loops:[[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]]]});
  const text=(s,x,y,h,color=brown,options={})=>texts.push({s,x,y,h,color,align:'left',bold:false,...options});
  rect(0,0,width,bar,brown);rect(0,bar,width,.14,[199,189,168]);
  for(const [part,color]of [[logo.box,white],[logo.vial,brown],[logo.ag,white]]){
    const loops=[],polygons=[];for(const p of part.r){const poly=[];for(const ring of p){const r=[];for(let i=0;i<ring.length;i+=2)r.push([ring[i],bar-ring[i+1]]);if(r.length)r.push([...r[0]]);loops.push(r);poly.push(r);}polygons.push(poly);}
    const triangles=[];for(let i=0;i<part.t.length;i+=6)triangles.push([[part.t[i],bar-part.t[i+1]],[part.t[i+2],bar-part.t[i+3]],[part.t[i+4],bar-part.t[i+5]]]);
    fills.push({color,loops,polygons,triangles});
  }
  // v8 (Pipo, 18-10): sin el ícono A · B · C; el título queda centrado en la franja.
  text('Rojos y amarillos',10.8,1.30,.58,white,{bold:true});
  // Rounded white legend, matching the visual language of the comparator.
  const l=width/2-5.8,rr=width/2+5.8,y=.55,h=1.05,r=h/2,ring=[];
  for(let j=0;j<=12;j++){const a=-Math.PI/2+Math.PI*j/12;ring.push([rr-r+r*Math.cos(a),y+r+r*Math.sin(a)]);}
  for(let j=0;j<=12;j++){const a=Math.PI/2+Math.PI*j/12;ring.push([l+r+r*Math.cos(a),y+r+r*Math.sin(a)]);}ring.push([...ring[0]]);fills.push({color:white,loops:[ring]});
  for(const [x,color,label]of [[l+.6,[0,0,0],'Conservado'],[l+4.5,[237,65,51],'Nuevo'],[l+7.4,[242,195,0],'Retirado']]){rect(x,1.04,.62,.10,color);text(label,x+.82,1.28,.29,[61,54,44]);}
  text('Los archivos se procesan en tu navegador',44.4,.91,.20,light,{align:'right'});
  text('y no se suben a ningún servidor.',44.4,1.28,.20,light,{align:'right'});
  text('Plano de modificaciones',.6,3.15,.55,brown,{bold:true});
  text(stamp(info.date),44.5,3.15,.28,muted,{align:'right'});
  text('A: '+shorten(info.names?.A||'Plano A',112),.6,3.87,.30,muted);
  text('B: '+shorten(info.names?.B||'Plano B',112),23.0,3.87,.30,muted);
  rect(.6,4.89,width-1.2,.018,[199,189,168]);
  return{width,height,fills,texts};
}
root.RYAHeader={create,bounds,credit,stamp};if(typeof module!=='undefined'&&module.exports)module.exports=root.RYAHeader;
})(typeof self!=='undefined'?self:globalThis);
