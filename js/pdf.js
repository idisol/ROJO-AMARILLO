(function(root){
'use strict';
const colors={keep:[0,0,0],yellow:[242,195,0],red:[237,65,51],texts:[154,159,165]};
function pdfBounds(r){
  return root.RYAHeader.bounds(r);
}
function drawHeader(pdf,width,info){
  const h=root.RYAHeader.create(info),s=width/h.width;
  for(const f of h.fills){pdf.setFillColor(...f.color);for(const l of f.loops){pdf.moveTo(l[0][0]*s,l[0][1]*s);for(let i=1;i<l.length;i++)pdf.lineTo(l[i][0]*s,l[i][1]*s);pdf.close();}pdf.fillEvenOdd();}
  for(const t of h.texts){pdf.setFont('helvetica',t.bold?'bold':'normal');pdf.setFontSize(t.h*s*72/25.4);pdf.setTextColor(...t.color);pdf.text(t.s,t.x*s,t.y*s,{align:t.align});}
  return h.height*s;
}
function create(r,{JsPDF=root.jspdf?.jsPDF,names=r.exportInfo?.names||{A:'Plano A',B:'Plano B'}}={}){
  if(!JsPDF)throw Error('No se pudo cargar el generador de PDF.');
  const b=pdfBounds(r),landscape=(b[2]-b[0])/(b[3]-b[1])>1.2,W=landscape?841:594,H=landscape?594:841;
  const pdf=new JsPDF({orientation:landscape?'landscape':'portrait',unit:'mm',format:[W,H],compress:true,precision:5});
  pdf.setProperties({title:'Rojos y amarillos · VialAG',subject:'A: '+names.A+' · B: '+names.B,author:'VialAG',creator:'Rojos y amarillos · VialAG'});
  const headerHeight=root.RYAHeader.create(r.exportInfo).height*W/root.RYAHeader.create(r.exportInfo).width;
  const margin=16,top=headerHeight+12,bottom=20,minScale=Math.max((b[2]-b[0])/(W-2*margin),(b[3]-b[1])/(H-top-bottom));
  const choices=[1,2,5,10,20,25,50,75,100,125,150,200,250,300,500,750,1000,1500,2000,5000];
  const denominator=choices.find(n=>n>=minScale)||Math.ceil(minScale/500)*500,k=1/denominator;
  const left=W/2-(b[0]+b[2])/2*k,ty=top+(H-top-bottom)/2+(b[1]+b[3])/2*k;
  const X=x=>left+x*k,Y=y=>ty-y*k;
  const path=g=>{
    if(g.kind==='line'){pdf.moveTo(X(g.a[0]),Y(g.a[1]));pdf.lineTo(X(g.b[0]),Y(g.b[1]));}
    else{
      const n=Math.ceil(Math.abs(g.sweep)/(Math.PI/4));
      const p=a=>[g.c[0]+g.r*Math.cos(a),g.c[1]+g.r*Math.sin(a)];const start=p(g.start);pdf.moveTo(X(start[0]),Y(start[1]));
      for(let i=0;i<n;i++){const a=g.start+g.sweep*i/n,z=g.start+g.sweep*(i+1)/n,q=p(a),s=p(z),h=4/3*Math.tan((z-a)/4);
        const c1=[q[0]-h*g.r*Math.sin(a),q[1]+h*g.r*Math.cos(a)],c2=[s[0]+h*g.r*Math.sin(z),s[1]-h*g.r*Math.cos(z)];
        pdf.curveTo(X(c1[0]),Y(c1[1]),X(c2[0]),Y(c2[1]),X(s[0]),Y(s[1]));
      }
    }
  };
  const drawFill=f=>{
    const fillColor=f.white?[255,255,255]:f.color==='texts'&&f.neutralRGB?f.neutralRGB:colors[f.color];
    pdf.saveGraphicsState();pdf.setFillColor(...fillColor);pdf.setDrawColor(...fillColor);pdf.setLineWidth(.13);
    for(const l of f.loops){pdf.moveTo(X(l[0][0]),Y(l[0][1]));for(let i=1;i<l.length;i++)pdf.lineTo(X(l[i][0]),Y(l[i][1]));pdf.close();}
    if(f.solid)pdf.fillEvenOdd();else{
      pdf.clipEvenOdd();pdf.discardPath();const complete=root.RYAViewport.hatchSegments(f,(a,b)=>{pdf.moveTo(X(a[0]),Y(a[1]));pdf.lineTo(X(b[0]),Y(b[1]));},100000);pdf.stroke();
      if(!complete){for(const l of f.loops){pdf.moveTo(X(l[0][0]),Y(l[0][1]));for(let i=1;i<l.length;i++)pdf.lineTo(X(l[i][0]),Y(l[i][1]));pdf.close();}pdf.fillEvenOdd();}
    }pdf.restoreGraphicsState();
  };
  for(const f of r.grayFills||[])drawFill({...f,color:'texts'});
  for(const f of r.whiteFills||[])drawFill({...f,color:'texts'});
  for(const color of ['keep','yellow','red','texts']){
    const gs=color==='texts'?r.grayGeo||[]:r[color];pdf.setDrawColor(...colors[color]);pdf.setLineWidth(color==='yellow'?.23:color==='red'?.19:.15);
    // Bounded batches keep generated PDF paths manageable in CAD and phone viewers.
    for(let i=0;i<gs.length;i+=500){for(const g of gs.slice(i,i+500))path(g);pdf.stroke();}
  }
  for(const f of r.fills||[])drawFill(f);
  pdf.setTextColor(...colors.texts);pdf.setFont('helvetica','normal');
  for(const t of r.texts){
    if(!t.s||t.h<=0)continue;const L=root.RYAViewport.textLines(t);pdf.setFontSize(L.size*k*72/25.4);// v9 · misma altura de mayúsculas que en el CAD
    for(const l of L.lines){
      const px=t.p[0]-l.up*Math.sin(t.rot),py=t.p[1]+l.up*Math.cos(t.rot);
      pdf.text(l.s,X(px),Y(py),{align:L.align,angle:t.rot*180/Math.PI});
    }
  }
  pdf.setFillColor(255,255,255);pdf.rect(0,0,W,top-6,'F');pdf.rect(0,H-bottom+5,W,bottom,'F');
  drawHeader(pdf,W,{...r.exportInfo,names});
  pdf.setFont('helvetica','normal');pdf.setFontSize(8);pdf.setTextColor(126,112,91);pdf.text(root.RYAHeader.credit,margin,H-9);
  pdf.text('Escala 1:'+denominator,W-margin,H-9,{align:'right'});
  return {pdf,denominator,bounds:b};
}
root.RYAPdf={create,pdfBounds};if(typeof module!=='undefined'&&module.exports)module.exports=root.RYAPdf;
})(globalThis);
