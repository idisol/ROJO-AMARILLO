/* El análisis permanece en el equipo del usuario. */
importScripts('worker-core.js');
importScripts(...RYAWorkerCore.SCRIPTS);
self.onmessage = e => RYAWorkerCore.handle(e.data, m => self.postMessage(m));
