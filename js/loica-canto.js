/* VialAG · Detalle de canto independiente del comparador.
   Usar con el SVG de lupa o lápices insertado INLINE, dentro de su contenedor.
   El clic en la cabeza se intercepta ANTES del selector de archivos existente.
   Los clics en el cartel y el resto del botón conservan el selector actual. */
(function (global) {
  'use strict';
  function attach(options) {
    var o = options || {};
    var host = typeof o.host === 'string' ? document.querySelector(o.host) : o.host;
    if (!host) return null;
    if (host.__vialagLoicaCanto) return host.__vialagLoicaCanto;
    var audio = new Audio(o.src || 'loica-canto.mp3');
    audio.preload = 'none';
    audio.loop = false;
    audio.volume = Math.max(0, Math.min(1, Number.isFinite(o.volume) ? o.volume : 0.6));
    var busy = false, generation = 0, watchdog = 0, cutoff = 0, activeSvg = null;
    var pausedSvg = null, resumeOnReset = false;
    var maxSeconds = Number.isFinite(o.maxSeconds) && o.maxSeconds > 0 ? o.maxSeconds : null;
    var visibilityElement = typeof o.visibilityElement === 'string' ? document.querySelector(o.visibilityElement) : o.visibilityElement;
    function svg() {
      return host.matches('svg.loica-canto') ? host : host.querySelector('svg.loica-canto');
    }
    function releaseMotion() {
      if (pausedSvg && resumeOnReset && typeof pausedSvg.unpauseAnimations === 'function') pausedSvg.unpauseAnimations();
      pausedSvg = null; resumeOnReset = false;
    }
    function freezeMotion(current) {
      if (!current || pausedSvg === current) return;
      releaseMotion();
      pausedSvg = current;
      if (typeof current.pauseAnimations === 'function') {
        resumeOnReset = typeof current.animationsPaused !== 'function' || !current.animationsPaused();
        current.pauseAnimations();
      }
    }
    function resetVisual() {
      if (activeSvg) activeSvg.classList.remove('is-singing');
      var current = svg();
      if (current) current.classList.remove('is-singing');
      releaseMotion();
      activeSvg = null;
    }
    function stop() {
      generation++;
      busy = false;
      clearTimeout(watchdog); clearTimeout(cutoff);
      watchdog = cutoff = 0;
      audio.pause();
      try { audio.currentTime = 0; } catch (_) { /* Aún no hay metadatos. */ }
      resetVisual();
    }
    function failure() {
      stop(); // Un audio ausente o bloqueado no modifica el estado del comparador.
    }
    function play() {
      var current = svg();
      if (busy || !current) return;
      busy = true;
      var request = ++generation;
      activeSvg = current;
      watchdog = setTimeout(failure, 12000);
      try { audio.currentTime = 0; } catch (_) { /* Aún no hay metadatos. */ }
      try {
        // Se invoca directamente durante el clic; no hay un await previo.
        var result = audio.play();
        if (result && typeof result.catch === 'function') {
          result.catch(function () { if (generation === request) failure(); });
        }
      } catch (_) { if (generation === request) failure(); }
    }
    function onClick(event) {
      var target = event.target;
      var bird = target && typeof target.closest === 'function' ? target.closest('.loica-head-hit') : null;
      if (!bird || !host.contains(bird)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      play();
    }
    function onPlaying() {
      if (!busy) { audio.pause(); return; }
      clearTimeout(watchdog); watchdog = 0;
      activeSvg = svg();
      if (activeSvg) { freezeMotion(activeSvg); activeSvg.classList.add('is-singing'); }
      if (maxSeconds && !cutoff) cutoff = setTimeout(stop, maxSeconds * 1000);
    }
    function onWaiting() {
      if (!busy) return;
      resetVisual();
      clearTimeout(watchdog);
      watchdog = setTimeout(failure, 12000);
    }
    function onPause() {
      busy = false;
      generation++;
      clearTimeout(watchdog); clearTimeout(cutoff);
      watchdog = cutoff = 0;
      resetVisual();
    }
    function onVisibility() { if (document.hidden) stop(); }
    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', stop);
    audio.addEventListener('error', failure);
    host.addEventListener('click', onClick, true);
    function onKey(event) {
      if ((event.key === 'Enter' || event.key === ' ') && event.target.closest('.loica-head-hit')) {
        event.preventDefault(); event.stopImmediatePropagation(); play();
      }
    }
    host.addEventListener('keydown', onKey, true);
    document.addEventListener('visibilitychange', onVisibility);
    global.addEventListener('pagehide', stop);
    var observer = new MutationObserver(function () {
      if ((visibilityElement && visibilityElement.hidden) ||
          (activeSvg && activeSvg !== svg())) stop();
    });
    observer.observe(host, { childList: true, subtree: true });
    if (visibilityElement && visibilityElement !== host) {
      observer.observe(visibilityElement, { attributes: true, attributeFilter: ['hidden'] });
    }
    resetVisual();
    var api = {
      stop: stop,
      destroy: function () {
        stop(); observer.disconnect();
        host.removeEventListener('click', onClick, true);
        host.removeEventListener('keydown', onKey, true);
        document.removeEventListener('visibilitychange', onVisibility);
        global.removeEventListener('pagehide', stop);
        delete host.__vialagLoicaCanto;
      }
    };
    host.__vialagLoicaCanto = api;
    return api;
  }
  global.LoicaCanto = { attach: attach };
})(window);
