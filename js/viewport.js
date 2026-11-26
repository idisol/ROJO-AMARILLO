(function(root){
'use strict';
// v8 (Pipo, 18-10): pestaña Plano A en #877a67 y Plano B en #c7bda8, como el comparador A·B.
const colors={keep:'#000000',red:'#ed4133',yellow:'#f2c300',texts:'#9a9fa5',A:'#877a67',B:'#c7bda8'};
// v9 · Textos con la altura del CAD: en AutoCAD la altura es la de las mayúsculas, no la del cuerpo de la letra.
// Con Arial/Helvetica la mayúscula mide 0,716 del cuerpo; sin esta corrección los textos salían ~30 % más chicos.
const CAP=.716;
function textLines(t){
  const lines=String(t.s).split('\n'),h=t.h,lh=h*5/3,H=h+(lines.length-1)*lh;
  // Distancia hacia arriba desde el punto de inserción hasta la línea base de cada renglón.
  const first=t.multi?-h+(t.va===2?H/2:t.va===1?H:0):t.va===3?-h:t.va===2?-h/2:t.va===1?h*.3:0;
  return{size:h/CAP,align:['left','center','right'][t.ha]||'left',lines:lines.map((s,i)=>({s,up:first-i*lh}))};
}
const zoomAround=(v,f,x,y)=>{const k=Math.max(v.min,Math.min(v.max,v.k*f)),ratio=k/v.k;return{...v,k,x:x-(x-v.x)*ratio,y:y-(y-v.y)*ratio};};
const gesture=(v,oldPoints,newPoints)=>{
  const center=ps=>ps.reduce((a,p)=>[a[0]+p.x/ps.length,a[1]+p.y/ps.length],[0,0]);
  const [ox,oy]=center(oldPoints),[nx,ny]=center(newPoints);
  const dist=ps=>ps.length>1?Math.hypot(ps[1].x-ps[0].x,ps[1].y-ps[0].y):0;
  let next=oldPoints.length>1&&newPoints.length>1?zoomAround(v,dist(newPoints)/Math.max(1,dist(oldPoints)),ox,oy):{...v};
  next.x+=nx-ox;next.y+=ny-oy;return next;
};
function geometryPath(ctx,geo,visible){
  for(const g of geo||[]){
    if(g.kind==='line'){
      if(visible&&(Math.max(g.a[0],g.b[0])<visible[0]||Math.min(g.a[0],g.b[0])>visible[2]||Math.max(g.a[1],g.b[1])<visible[1]||Math.min(g.a[1],g.b[1])>visible[3]))continue;
      ctx.moveTo(...g.a);ctx.lineTo(...g.b);
    }else{
      if(visible&&(g.c[0]+g.r<visible[0]||g.c[0]-g.r>visible[2]||g.c[1]+g.r<visible[1]||g.c[1]-g.r>visible[3]))continue;
      ctx.moveTo(g.c[0]+g.r*Math.cos(g.start),g.c[1]+g.r*Math.sin(g.start));ctx.arc(g.c[0],g.c[1],g.r,g.start,g.start+g.sweep,g.sweep<0);
    }
  }
}
function hatchSegments(f,visit,budget=50000){
  const xs=f.loops.flat().map(p=>p[0]),ys=f.loops.flat().map(p=>p[1]),bb=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
  const corners=[[bb[0],bb[1]],[bb[2],bb[1]],[bb[2],bb[3]],[bb[0],bb[3]]];let count=0;
  for(const l of f.lines){
    const ul=Math.hypot(...l.u);if(!ul)continue;const ux=l.u[0]/ul,uy=l.u[1]/ul,sp=l.o[0]*-uy+l.o[1]*ux;if(Math.abs(sp)<1e-8)continue;
    const q=corners.map(([x,y])=>((x-l.b[0])*-uy+(y-l.b[1])*ux)/sp),j0=Math.ceil(Math.min(...q)),j1=Math.floor(Math.max(...q));
    const dash=l.d.map(d=>d*ul),period=dash.reduce((a,d)=>a+Math.abs(d),0);
    if(j1-j0>budget)return false;
    for(let j=j0;j<=j1;j++){
      const ox=l.b[0]+j*l.o[0],oy=l.b[1]+j*l.o[1],ss=corners.map(([x,y])=>(x-ox)*ux+(y-oy)*uy),s0=Math.min(...ss),s1=Math.max(...ss);
      if(!dash.some(d=>d<0)||period<1e-8){visit([ox+s0*ux,oy+s0*uy],[ox+s1*ux,oy+s1*uy]);if(++count>budget)return false;continue;}
      for(let s=Math.floor(s0/period)*period;s<s1;){
        for(const d of dash){const end=s+Math.abs(d);if(d>=0&&end>=s0&&s<=s1){const a=Math.max(s0,s),b=Math.min(s1,d===0?s+0.05:end);visit([ox+a*ux,oy+a*uy],[ox+b*ux,oy+b*uy]);if(++count>budget)return false;}s=end;}
      }
    }
  }return true;
}
function paint(ctx,data,W,H,view,mode='diff'){
  const dpr=ctx.canvas.width/W;
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);
  if(!data)return;
  ctx.setTransform(dpr*view.k,0,0,-dpr*view.k,dpr*view.x,dpr*view.y);
  ctx.lineWidth=1/view.k;ctx.lineCap='round';ctx.lineJoin='round';
  const visible=[-view.x/view.k,(view.y-H)/view.k,(W-view.x)/view.k,view.y/view.k];
  const plan=mode==='diff'?data:data[mode],mono=mode==='diff'?null:colors[mode];
  const drawFills=fs=>{for(const f of fs){
    ctx.save();ctx.beginPath();for(const l of f.loops){ctx.moveTo(...l[0]);for(let i=1;i<l.length;i++)ctx.lineTo(...l[i]);ctx.closePath();}
    ctx.fillStyle=ctx.strokeStyle=f.white?'#ffffff':mono||(f.color==='texts'&&f.neutralRGB?'rgb('+f.neutralRGB.join(',')+')':colors[f.color]);
    if(f.solid)ctx.fill('evenodd');else{ctx.clip('evenodd');ctx.beginPath();const complete=hatchSegments(f,(a,b)=>{ctx.moveTo(...a);ctx.lineTo(...b);},100000);if(complete)ctx.stroke();else{ctx.fillRect(visible[0],visible[1],visible[2]-visible[0],visible[3]-visible[1]);}}ctx.restore();
  }};
  drawFills((plan.grayFills||[]).map(f=>({...f,color:'texts'})));
  drawFills(plan.whiteFills||[]);
  if(mode!=='diff')drawFills(plan.fills||[]);
  const groups=mode==='diff'?[['keep',data.keep],['yellow',data.yellow],['red',data.red],['texts',data.grayGeo]]:[[mode,plan.geo],[mode,plan.grayGeo]];
  for(const [color,geo] of groups){ctx.beginPath();ctx.strokeStyle=colors[color];ctx.lineWidth=(color==='yellow'?1.35:color==='red'?1.2:1)/view.k;geometryPath(ctx,geo,visible);ctx.stroke();}
  if(mode==='diff')drawFills(plan.fills||[]);
  const texts=mode==='diff'?data.texts:data[mode].texts;
  ctx.fillStyle=mono||colors.texts;
  for(const t of texts||[]){
    if(t.h*view.k<2||t.p[0]<visible[0]-t.h*100||t.p[0]>visible[2]+t.h*100||t.p[1]<visible[1]-t.h*20||t.p[1]>visible[3]+t.h*20)continue;
    const L=textLines(t);
    ctx.save();ctx.translate(...t.p);ctx.rotate(t.rot);ctx.scale(1,-1);ctx.font=L.size+'px Arial, Helvetica, sans-serif';ctx.textAlign=L.align;ctx.textBaseline='alphabetic';
    for(const l of L.lines)ctx.fillText(l.s,0,-l.up);ctx.restore();
  }
  ctx.setTransform(dpr,0,0,dpr,0,0);
}
class Viewport {
  constructor(host,{pick=null}={}){
    this.host=host;this.canvas=host.querySelector('canvas')||host.appendChild(document.createElement('canvas'));this.ctx=this.canvas.getContext('2d');
    this.view={k:1,x:0,y:0,min:1e-7,max:50};this.data=null;this.mode='diff';this.pick=pick;this.pointers=new Map();this.points=[];this.raf=0;
    this.ro=new ResizeObserver(()=>{this.resize();if(this.data&&!this.wasFitted)this.fit();});this.ro.observe(host);
    host.addEventListener('wheel',e=>{if(!this.data)return;e.preventDefault();const p=this.local(e);this.view=zoomAround(this.view,Math.exp(-e.deltaY*.0015),p.x,p.y);this.draw();},{passive:false});
    host.addEventListener('pointerdown',e=>{
      if(!this.data||e.target.closest('button, a'))return;
      e.preventDefault();this.host.setPointerCapture(e.pointerId);const p=this.local(e);this.pointers.set(e.pointerId,p);this.down={p,moved:false,id:e.pointerId};this.host.classList.add('dragging');
    });
    host.addEventListener('pointermove',e=>{
      if(!this.pointers.has(e.pointerId))return;
      const old=[...this.pointers.values()],p=this.local(e);this.pointers.set(e.pointerId,p);
      if(this.down&&(this.pointers.size>1||Math.hypot(p.x-this.down.p.x,p.y-this.down.p.y)>5))this.down.moved=true;
      this.view=gesture(this.view,old,[...this.pointers.values()]);this.draw();
    });
    const end=e=>{
      if(!this.pointers.has(e.pointerId))return;
      if(e.type==='pointerup'&&this.pick&&this.down?.id===e.pointerId&&!this.down.moved&&this.pointers.size===1){const p=this.local(e),world=this.world(p.x,p.y);this.pick(this.snap(world));}
      this.pointers.delete(e.pointerId);this.down=null;if(!this.pointers.size)this.host.classList.remove('dragging');
    };
    for(const event of ['pointerup','pointercancel','lostpointercapture'])host.addEventListener(event,end);
    host.addEventListener('keydown',e=>{
      if(!this.data)return;const moves={ArrowLeft:[30,0],ArrowRight:[-30,0],ArrowUp:[0,30],ArrowDown:[0,-30]};
      if(moves[e.key]){e.preventDefault();this.view.x+=moves[e.key][0];this.view.y+=moves[e.key][1];this.draw();}
      else if(e.key==='+'||e.key==='='){e.preventDefault();this.zoom(1.3);}else if(e.key==='-'){e.preventDefault();this.zoom(1/1.3);}
    });
    this.resize();
  }
  local(e){const r=this.host.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top};}
  world(x,y){return[(x-this.view.x)/this.view.k,(this.view.y-y)/this.view.k];}
  // v10 · El punto marcado se pega al extremo, cruce de líneas, vértice de relleno o centro de círculo más cercano a 14 px de pantalla
  // (ejes y elementos grises incluidos), así A y B reciben el mismo punto aunque se marque con poco zoom. Si no hay nada cerca, queda donde se hizo clic.
  snap(p){
    const r=14/this.view.k,data=this.data;let best=p,bd=r;if(!data)return p;
    const plan=this.mode==='diff'?{geo:[...data.keep,...data.red,...data.yellow],grayGeo:data.grayGeo,fills:data.fills}:data[this.mode]||{};
    const take=q=>{const d=Math.hypot(q[0]-p[0],q[1]-p[1]);if(d<bd){bd=d;best=q;}};
    const segDist=(a,b)=>{const vx=b[0]-a[0],vy=b[1]-a[1],l=vx*vx+vy*vy,t=l?Math.max(0,Math.min(1,((p[0]-a[0])*vx+(p[1]-a[1])*vy)/l)):0;return Math.hypot(a[0]+t*vx-p[0],a[1]+t*vy-p[1]);};
    const near=[];
    for(const g of [...(plan.geo||[]),...(plan.grayGeo||[])]){
      if(g.kind==='line'){if(segDist(g.a,g.b)<r){take(g.a);take(g.b);if(near.length<300)near.push(g);}continue;}
      if(!g.c)continue;if(Math.abs(Math.hypot(g.c[0]-p[0],g.c[1]-p[1])-g.r)>r&&Math.hypot(g.c[0]-p[0],g.c[1]-p[1])>r)continue;
      if(Math.abs(g.sweep)>=Math.PI*2-1e-6)take(g.c);else{take(root.RYAEngine.at(g,0));take(root.RYAEngine.at(g,1));}
    }
    for(const f of [...(plan.fills||[]),...(plan.grayFills||[])])for(const loop of f.loops||[])for(const q of loop)if(Math.abs(q[0]-p[0])<r&&Math.abs(q[1]-p[1])<r)take(q);
    for(let i=0;i<near.length;i++)for(let j=i+1;j<near.length;j++){
      const a=near[i],b=near[j],ux=a.b[0]-a.a[0],uy=a.b[1]-a.a[1],vx=b.b[0]-b.a[0],vy=b.b[1]-b.a[1],den=ux*vy-uy*vx,lu=Math.hypot(ux,uy),lv=Math.hypot(vx,vy);
      if(!lu||!lv||Math.abs(den)<lu*lv*.02)continue;
      const wx=b.a[0]-a.a[0],wy=b.a[1]-a.a[1],t=(wx*vy-wy*vx)/den,s=(wx*uy-wy*ux)/den,mt=r/lu,ms=r/lv;
      if(t<-mt||t>1+mt||s<-ms||s>1+ms)continue;take([a.a[0]+t*ux,a.a[1]+t*uy]);
    }
    return best;
  }
  resize(){const r=this.host.getBoundingClientRect();this.W=Math.max(1,r.width);this.H=Math.max(1,r.height);const dpr=Math.min(2,devicePixelRatio||1);this.canvas.width=Math.round(this.W*dpr);this.canvas.height=Math.round(this.H*dpr);this.canvas.style.width=this.W+'px';this.canvas.style.height=this.H+'px';this.draw();}
  set(data,mode='diff',fit=true){this.data=data;this.mode=mode;this.canvas.hidden=!data;this.host.classList.toggle('has-plan',!!data);if(data&&fit)this.fit();else this.draw();}
  fit(){if(!this.data)return;const b=this.mode==='diff'?this.data.bounds:this.data[this.mode].bounds,k=Math.min((this.W-36)/Math.max(1,b[2]-b[0]),(this.H-48)/Math.max(1,b[3]-b[1]));this.view={k:Math.max(1e-7,k),min:k/4,max:Math.max(k*80,1),x:this.W/2-(b[0]+b[2])/2*k,y:this.H/2+(b[1]+b[3])/2*k};this.wasFitted=true;this.draw();}
  zoom(f){if(!this.data)return;this.view=zoomAround(this.view,f,this.W/2,this.H/2);this.draw();}
  draw(){if(this.raf)return;this.raf=requestAnimationFrame(()=>{this.raf=0;paint(this.ctx,this.data,this.W,this.H,this.view,this.mode);for(let i=0;i<this.points.length;i++){const p=this.points[i],x=p[0]*this.view.k+this.view.x,y=this.view.y-p[1]*this.view.k;this.ctx.fillStyle='#fff';this.ctx.strokeStyle='#ed4133';this.ctx.lineWidth=2;this.ctx.beginPath();this.ctx.arc(x,y,10,0,Math.PI*2);this.ctx.fill();this.ctx.stroke();this.ctx.font='bold 12px Arial';this.ctx.fillStyle='#ed4133';this.ctx.textAlign='center';this.ctx.textBaseline='middle';this.ctx.fillText(i+1,x,y);}});}
}
root.RYAViewport={Viewport,paint,zoomAround,gesture,hatchSegments,geometryPath,colors,textLines,CAP};
if(typeof module!=='undefined'&&module.exports)module.exports=root.RYAViewport;
})(globalThis);
