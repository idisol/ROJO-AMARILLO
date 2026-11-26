/* El análisis permanece en el equipo del usuario. Núcleo común al worker y al respaldo en la página (v6). */
(function(root){
const SCRIPTS=['../vendor/dxf-parser.js','../vendor/polygon-clipping.umd.min.js','fills.js','logo-vector.js','header.js','annotations.js','materials.js','rules.js','presentation.js','dxf-document.js','engine.js'];
const plans = {A: null, B: null};
function handle(data, post) {
  const {id, action, ...q} = data;
  const progress = message => post({id, progress: message});
  try {
    if (action === 'ping') post({id, value: true});
    else if (action === 'load') {
      progress('Leyendo el plano ' + q.slot + '…');
      plans[q.slot] = null;
      const dxf = RYAEngine.parse(q.text, root.DxfParser);
      plans[q.slot] = dxf;
      post({id, value: RYAEngine.metadata(dxf)});
    } else if (action === 'compare') {
      if (!plans.A || !plans.B) throw Error('Carga los dos planos DXF.');
      const A = RYAEngine.prepare(plans.A, {...q.options, unit: q.options.unitA});
      const B = RYAEngine.prepare(plans.B, {...q.options, unit: q.options.unitB});
      progress('Comparando geometría…');
      const result = RYAEngine.compare(A, B, q.options, progress);
      post({id, value: result});
    } else if (action === 'dxf') {
      progress('Preparando el DXF…');
      post({id, value: RYAEngine.toDxf(q.result)});
    } else if (action === 'clear') {
      plans[q.slot] = null;
      post({id, value: true});
    } else if (action === 'swap') {
      [plans.A, plans.B] = [plans.B, plans.A];
      post({id, value: true});
    } else throw Error('Operación desconocida.');
  } catch(error) { post({id, error: error.message || String(error)}); }
}
root.RYAWorkerCore={handle,SCRIPTS};
})(typeof self!=='undefined'?self:globalThis);
