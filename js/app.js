/* VialAG · aplicación local en el navegador. */
'use strict';
const $=id=>document.getElementById(id);
const state={A:null,B:null,result:null,busy:false,view:'diff',matrix:null,autoAlign:true,viewType:null,hatch:true,annot:true};
let requestId=0,worker=null,workerReady=false,inline=false;const pending=new Map();
function connectWorker(){
  const onmessage=e=>{const q=pending.get(e.data.id);if(!q)return;if(e.data.progress){$('busyMessage').textContent=e.data.progress;return;}pending.delete(e.data.id);e.data.error?q.reject(Error(e.data.error)):q.resolve(e.data.value);};
  const fail=()=>{for(const q of pending.values())q.reject(Error('No se pudo completar el análisis. Recarga la página y vuelve a cargar los planos.'));pending.clear();};
  try{worker=new Worker('js/worker.js');worker.onmessage=onmessage;worker.onerror=()=>{if(workerReady)fail();};}catch{worker=null;}
  // v6 · Si el navegador no deja usar un worker (doble clic en el archivo, marcos restringidos), se analiza en la página.
  const fallback=()=>{if(workerReady||inline)return;inline=true;try{worker&&worker.terminate();}catch{}
    const load=src=>new Promise((ok,ko)=>{const el=document.createElement('script');el.src='js/'+src;el.onload=ok;el.onerror=()=>ko(Error('No se pudo cargar '+src));document.head.appendChild(el);});
    const ready=(async()=>{await load('worker-core.js');for(const src of RYAWorkerCore.SCRIPTS)await load(src);})();
    const queued=[...pending.entries()];
    worker={postMessage:data=>{ready.then(()=>setTimeout(()=>RYAWorkerCore.handle(data,m=>{if(m.progress)return onmessage({data:m});setTimeout(()=>onmessage({data:m}),0);}),30)).catch(e=>onmessage({data:{id:data.id,error:e.message}}));},terminate(){}};
    for(const [id,q] of queued){if(q.action)worker.postMessage({id,action:q.action,...q.payload});}
  };
  if(!worker){fallback();return;}
  const id=++requestId;pending.set(id,{resolve:()=>{workerReady=true;},reject:fallback,action:'ping',payload:{}});
  worker.postMessage({id,action:'ping'});
  setTimeout(()=>{if(!workerReady)fallback();},6000);
  const prevError=worker.onerror;worker.onerror=e=>{if(!workerReady){e.preventDefault?.();fallback();}else prevError(e);};
}
function request(action,q={}){return new Promise((resolve,reject)=>{if(!worker)return reject(Error('El lector de planos no está disponible.'));const id=++requestId;pending.set(id,{resolve,reject,action,payload:q});worker.postMessage({id,action,...q});});}
const main=new RYAViewport.Viewport($('vp'));
let va=null,vb=null;const points={A:[],B:[]};
function sync(){
  for(const k of ['A','B']){
    $('pick'+k).disabled=state.busy;
    $('name'+k).hidden=!state[k];$('name'+k).textContent=state[k]?.name||'';$('name'+k).title=state[k]?.name||'';
    $('slot'+k).classList.toggle('has',!!state[k]);$('pick'+k).textContent=state[k]?'Cambiar archivo':k==='A'?'Elegir original':'Elegir nueva versión';
  }
  for(const id of ['loicaBtn','hatchBtn','annotBtn'])$(id).disabled=state.busy;
  const both=!!(state.A&&state.B);
  $('swap').disabled=state.busy||!both;$('alignBtn').disabled=state.busy||!state.result;$('originalCoords').disabled=state.busy||!both;$('originalCoords').hidden=!state.matrix;
  $('dlDxf').disabled=$('dlPdf').disabled=state.busy||!state.result;
  document.querySelectorAll('[data-view],.zoombox button').forEach(b=>b.disabled=state.busy||!state.result);
  $('busy').hidden=!state.busy;$('vp').setAttribute('aria-busy',String(state.busy));
  $('vp').classList.toggle('is-busy',state.busy);// v10 · mientras carga solo se ve la loica roja sobre el aviso (bienvenida y error ocultas)
  document.querySelector('.app').classList.toggle('loaded',!!state.result);
}
function busy(message){state.busy=!!message;if(message)$('busyMessage').textContent=message;sync();}
function invalidate(){state.result=null;main.set(null);$('resultNotes').hidden=true;$('status').textContent='';sync();}
function home(){
  $('empty').hidden=false;$('errorView').hidden=true;
  const need=state.A?'B':state.B?'A':null;$('emptyMsg').textContent=need?'Plano '+(need==='A'?'B':'A')+' listo. Ahora carga el plano '+need+'.':'';$('emptyMsg').hidden=!need;
}
function showError(message){$('errMsg').textContent=message;$('errBtns').hidden=true;$('empty').hidden=true;$('errorView').hidden=false;}
$('closeError').onclick=()=>{if(state.result){$('errorView').hidden=true;}else home();};
// v6 · Tipo de vista: el que elige la persona, o el reconocido en B y luego en A; si no, planta.
function detectedView(){const b=state.B?.meta.view,a=state.A?.meta.view;return b?.source?b:a?.source?a:{type:'plan',source:null};}
function viewType(){return state.viewType||detectedView().type;}
function options(){return{unitA:state.A?.meta.unit||state.B?.meta.unit||1,unitB:state.B?.meta.unit||state.A?.meta.unit||1,tolerance:1,hatch:state.hatch,matrix:state.matrix,autoAlign:state.autoAlign,view:viewType()};}
// v8 · Interruptor "Elementos de anotación": ejes, burbujas, textos, niveles, cortes y símbolos se ocultan en la vista y en las descargas.
// No se comparan nunca, así que basta con no mostrarlos; el límite del terreno y lo de afuera siguen en gris.
function shown(r){
  if(!r||state.annot)return r;
  const plain=p=>p&&{...p,texts:[],grayGeo:(p.grayGeo||[]).filter(g=>!g.note),grayFills:(p.grayFills||[]).filter(f=>!f.note)};
  return{...plain(r),A:plain(r.A),B:plain(r.B),originalB:plain(r.originalB)};
}
async function load(k,file){
  state[k]=null;state.matrix=null;state.autoAlign=true;state.viewType=null;await request('clear',{slot:k});invalidate();
  if(!/\.dxf$/i.test(file.name))throw Error('Esta primera versión recibe DXF. Exporta el plano como DXF de texto desde tu programa CAD.');
  if(file.size>80*1024*1024)throw Error('El archivo supera 80 MB. Exporta sólo la planta que quieres revisar.');
  const buf=await file.arrayBuffer();let text;
  try{text=new TextDecoder('utf-8',{fatal:true}).decode(buf);}catch{text=new TextDecoder('windows-1252').decode(buf);}
  const meta=await request('load',{slot:k,text});state[k]={name:file.name,meta};$('msg'+k).hidden=true;sync();
}
async function takeFiles(files,k=null){
  if(state.busy||!files.length)return;
  $('errorView').hidden=true;busy('Leyendo planos…');const errors=[];
  try{
    if(files.length>1){files=[...files].sort((a,b)=>a.name.localeCompare(b.name,'es',{numeric:true,sensitivity:'base'}));for(const [slot,file]of [['A',files[0]],['B',files[1]]]){try{await load(slot,file);}catch(e){errors.push(file.name+': '+e.message);}}}
    else{const slot=k||(!state.A?'A':'B');try{await load(slot,files[0]);}catch(e){errors.push(e.message);}}
    if(!errors.length&&state.A&&state.B)await compare();else home();
    if(errors.length)showError(errors.join('\n'));
  }catch(e){showError(e.message);}finally{busy(null);}
}
async function compare(){
  if(!state.A||!state.B)return;
  const q=options();invalidate();
  $('errorView').hidden=true;$('empty').hidden=true;busy('Preparando la comparación…');
  try{
    const result=await request('compare',{options:q});result.exportInfo={names:{A:state.A.name,B:state.B.name},date:new Date().toISOString()};state.result=result;state.view='diff';main.set(shown(result));setView('diff');
    $('resultNotes').textContent=result.notes.join('\n');$('resultNotes').hidden=!result.notes.length;
  }catch(e){home();showError(e.message);}finally{busy(null);}
}
for(const k of ['A','B']){
  $('pick'+k).onclick=()=>$('file'+k).click();$('file'+k).onchange=e=>{const files=Array.from(e.target.files);e.target.value='';takeFiles(files,k);};
}
$('fileBoth').onchange=e=>{const files=Array.from(e.target.files);e.target.value='';takeFiles(files);};
$('loicaBtn').onclick=()=>$('fileBoth').click();
$('swap').onclick=async()=>{
  if(state.busy)return;busy('Intercambiando los planos…');
  try{await request('swap');[state.A,state.B]=[state.B,state.A];state.matrix=null;state.autoAlign=true;sync();await compare();}catch(e){showError(e.message);}finally{busy(null);}
};
// v8 · Interruptores del comparador A·B: Hatchs vuelve a comparar; Elementos de anotación solo cambia lo que se ve y se descarga.
function toggle(id,key){state[key]=!state[key];$(id).setAttribute('aria-checked',String(state[key]));}
$('hatchBtn').onclick=()=>{if(state.busy)return;toggle('hatchBtn','hatch');if(state.A&&state.B)compare();};
$('annotBtn').onclick=()=>{if(state.busy)return;toggle('annotBtn','annot');if(state.result)main.set(shown(state.result),state.view,false);};
$('originalCoords').onclick=()=>{state.matrix=null;state.autoAlign=true;compare();};
function setView(mode){state.view=mode;document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===mode)));if(state.result)main.set(shown(state.result),mode,false);}
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view));
$('zIn').onclick=()=>main.zoom(1.35);$('zOut').onclick=()=>main.zoom(1/1.35);$('zFit').onclick=()=>main.fit();
// v6 · Dentro de claude.ai la descarga pasa por la confirmación del visor (el DXF va en .zip, que es lo que acepta).
let dlNs;
async function save(blob,name){
  if(dlNs===undefined)dlNs=window.claude&&window.claude.use?await window.claude.use('downloads').catch(()=>null):null;
  if(dlNs){
    if(/\.dxf$/i.test(name)&&window.JSZip){const z=new JSZip();z.file(name,blob);blob=await z.generateAsync({type:'blob',compression:'DEFLATE'});name=name.replace(/\.dxf$/i,'_dxf.zip');}
    try{await dlNs.save({filename:name,data:blob});$('status').textContent='Descargado: '+name;}
    catch(e){const c=e&&e.code;$('status').textContent=c==='declined'?'Descarga cancelada.':c==='rate_limited'?'Ya hay una descarga esperando tu confirmación.':'La descarga no está disponible en esta vista.';}
    return;
  }
  const link=document.createElement('a'),url=URL.createObjectURL(blob);link.href=url;link.download=name;document.body.appendChild(link);link.click();setTimeout(()=>{URL.revokeObjectURL(url);link.remove();},5000);
}
$('dlDxf').onclick=async()=>{if(!state.result||state.busy)return;busy('Preparando el DXF…');try{const text=await request('dxf',{result:shown(state.result)});await save(new Blob([text],{type:'application/dxf'}),'VialAG_Rojos_Amarillos.dxf');}catch(e){showError(e.message);}finally{busy(null);}};
$('dlPdf').onclick=async()=>{
  if(!state.result||state.busy)return;busy('Preparando el PDF…');
  try{await new Promise(r=>setTimeout(r,40));const {pdf}=RYAPdf.create(shown(state.result),{names:{A:state.A.name,B:state.B.name},logo:document.querySelector('.logo')});await save(pdf.output('blob'),'VialAG_Rojos_Amarillos.pdf');}catch(e){showError(e.message);}finally{busy(null);}
};
// Drop targets retain the office's A/B order and do not upload files to a server.
const hasFiles=e=>Array.from(e.dataTransfer?.types||[]).includes('Files');let dropTimer;
window.addEventListener('dragover',e=>{if(!hasFiles(e))return;e.preventDefault();if(state.busy)return;$('drop').hidden=false;const dz=e.target.closest('.dz');document.querySelectorAll('.dz').forEach(d=>d.classList.toggle('over',d===dz));clearTimeout(dropTimer);dropTimer=setTimeout(()=>$('drop').hidden=true,400);});
window.addEventListener('drop',e=>{if(!hasFiles(e))return;e.preventDefault();clearTimeout(dropTimer);$('drop').hidden=true;takeFiles(Array.from(e.dataTransfer.files),e.target.closest('.dz')?.dataset.k||null);});

function updatePicks(){
  $('cntA').textContent=points.A.length+' / 2';$('cntB').textContent=points.B.length+' / 2';va.points=points.A;vb.points=points.B;va.draw();vb.draw();
  // v10 · Con la escala mantenida basta un punto en cada plano (solo traslada); con dos puntos se corrige también giro y escala.
  const n=points.A.length;$('dlgApply').disabled=!(n===points.B.length&&(n===2||(n===1&&$('sameScale').checked)));
}
function resetPicks(){points.A=[];points.B=[];$('dlgHint').textContent='Marca dos puntos comunes de la geometría (cruces de ejes o esquinas de muros). Primero el punto 1 en ambos planos y luego el punto 2. Si mantienes la escala, basta un punto.';updatePicks();}
const scaleOf=m=>m?Math.hypot(m[0],m[1]):1;
$('alignBtn').onclick=()=>{
  if(!state.result)return;
  if(!va){va=new RYAViewport.Viewport($('vpA'),{pick:p=>{if(points.A.length<2){points.A.push(p);updatePicks();}}});vb=new RYAViewport.Viewport($('vpB'),{pick:p=>{if(points.B.length<2){points.B.push(p);updatePicks();}}});}
  // v10 · La casilla parte marcada solo si la alineación actual no cambió la escala de B.
  $('sameScale').checked=Math.abs(scaleOf(state.result.meta?.alignment?.m)-1)<.005;
  $('dlg').showModal();const r=state.result;va.set({A:r.A},'A');vb.set({B:r.originalB},'B');resetPicks();requestAnimationFrame(()=>{va.resize();vb.resize();va.fit();vb.fit();});
};
$('sameScale').onchange=()=>{if(va)updatePicks();};
$('dlgReset').onclick=resetPicks;$('dlgCancel').onclick=()=>$('dlg').close();
// v10 · Antes "Mantener la escala" forzaba escala 1 aunque los puntos dijeran otra cosa (B quedaba corrido y de otro tamaño).
// Ahora dos puntos siempre dan la escala; la casilla solo redondea a 1 cuando la diferencia es menor a 2 %.
$('dlgApply').onclick=()=>{
  const [a,b]=points.A,[c,d]=points.B,same=$('sameScale').checked;let scale=1,angle=0;
  if(b&&d){
    const u=[b[0]-a[0],b[1]-a[1]],v=[d[0]-c[0],d[1]-c[1]],la=Math.hypot(...u),lb=Math.hypot(...v);
    if(la<options().tolerance*5||lb<options().tolerance*5){$('dlgHint').textContent='Elige dos puntos más separados para alinear con precisión.';return;}
    angle=Math.atan2(u[1],u[0])-Math.atan2(v[1],v[0]);angle=Math.atan2(Math.sin(angle),Math.cos(angle));scale=la/lb;
    if(same&&Math.abs(scale-1)<.02)scale=1;if(Math.abs(angle)<.002)angle=0;
  }
  const cs=Math.cos(angle)*scale,sn=Math.sin(angle)*scale;
  state.matrix=[cs,sn,-sn,cs,a[0]-cs*c[0]+sn*c[1],a[1]-sn*c[0]-cs*c[1]];$('dlg').close();compare();
};
// Welcome animation and the original hidden song remain independent of the comparison.
// v8 · Loica con lápices y su cartel: la animación vive en el SVG; el cartel alterna bienvenida, arrastre y espera.
const loicaTemplate=$('loicaBtn').querySelector('svg').cloneNode(true);let loicaClock=0,loicaTimer=0,loicaVisible=null;
function syncLoica(){
  const visible=!$('empty').hidden;if(visible===loicaVisible)return;loicaVisible=visible;clearInterval(loicaTimer);if(!visible)return;
  const svg=loicaTemplate.cloneNode(true);$('loicaBtn').querySelector('svg').replaceWith(svg);loicaClock=performance.now();
  const tick=()=>{const t=(performance.now()-loicaClock)/1000;svg.dataset.msg=matchMedia('(prefers-reduced-motion: reduce)').matches?'drag':t<4?'welcome':(t-4)%15<10?'drag':'wait';};tick();loicaTimer=setInterval(tick,200);
}
new MutationObserver(syncLoica).observe($('empty'),{attributes:true,attributeFilter:['hidden']});
LoicaCanto.attach({host:'#loicaBtn',visibilityElement:'#empty',src:'audio/loica-canto.mp3',volume:.5});
connectWorker();home();syncLoica();sync();
