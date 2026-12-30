// Schermo intero sul telefono: modulo autonomo, con pulsante e stile propri. I testi vengono da T (testi.js).
(function () {
  'use strict';
  if (typeof T === 'undefined' || !matchMedia('(pointer: coarse)').matches) return; // solo schermi tattili

  // aperto dall'icona nella schermata Home: la barra del browser non c'è già più
  const iosIcona = navigator.standalone === true;
  const daIcona = iosIcona || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;

  // si guarda se la funzione c'è, non quale browser sia: su iPhone manca
  const radice = document.documentElement;
  const chiedi = radice.requestFullscreen || radice.webkitRequestFullscreen;
  const lascia = document.exitFullscreen || document.webkitExitFullscreen;
  const possibile = !!chiedi && !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
  const intero = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  let rifiutato = false; // chi esce col pulsante non ci viene riportato al prossimo avvio

  function prova(f, su, opzioni) {
    try {
      const p = f.call(su, opzioni);
      if (p && p.catch) p.catch(() => {}); // rifiutato: si gioca lo stesso
    } catch (e) { }
  }
  const entra = () => { if (!intero()) prova(chiedi, radice, { navigationUI: 'hide' }); };
  const esci = () => { if (intero()) prova(lascia, document); };

  if (possibile && !iosIcona) {
    document.addEventListener('click', e => { if (!rifiutato && e.target.closest && e.target.closest('#play')) entra(); }, true);
  }
  if (daIcona) return;

  const stile = document.createElement('style');
  stile.textContent = `
#schermo { position: absolute; z-index: 3; min-width: 0; min-height: 48px; border: 2px solid #fff; color: #fff; cursor: pointer;
  background: rgba(38, 48, 62, .7); font: 800 15px "Trebuchet MS", "Avenir Next", system-ui, sans-serif; touch-action: manipulation; }
/* icona: sotto il muto in corsa, sopra il muto nel menu */
#schermo.icona { left: max(14px, env(safe-area-inset-left)); top: calc(max(10px, env(safe-area-inset-top)) + 124px); width: 48px; height: 48px; padding: 0;
  display: flex; align-items: center; justify-content: center; border-radius: 50%; }
.menu #schermo.icona { top: auto; bottom: calc(70px + env(safe-area-inset-bottom)); }
/* scritta (iPhone): solo nel menu, in basso a destra */
#schermo.scritta { display: none; right: max(14px, env(safe-area-inset-right)); bottom: calc(14px + env(safe-area-inset-bottom)); padding: 0 18px; border-radius: 24px; }
.menu #schermo.scritta { display: block; }
.intro #schermo, .ended #schermo, body:has(#help:not([hidden])) #schermo { display: none; }
#schermoAiuto { position: fixed; inset: 0; z-index: 10; display: flex; align-items: center; justify-content: center; padding: 14px;
  background: rgba(28, 37, 50, .93); color: #fff; font: 700 17px/1.4 "Trebuchet MS", "Avenir Next", system-ui, sans-serif; }
#schermoAiuto[hidden] { display: none; }
#schermoAiuto div { max-width: 27em; max-height: 100%; overflow-y: auto; text-align: center; padding: 8px; }
#schermoAiuto h2 { margin: 0 0 12px; font-size: 26px; }
#schermoAiuto ol { margin: 0 0 16px; padding-left: 1.4em; text-align: left; }
#schermoAiuto li { margin: 6px 0; }
#schermoAiuto button { min-width: 180px; min-height: 48px; border: 2px solid #fff; border-radius: 10px; background: #1c8a3c; color: #fff; font: 800 18px "Trebuchet MS", sans-serif; }
`;
  document.head.appendChild(stile);

  const tasto = document.createElement('button');
  tasto.id = 'schermo';
  tasto.type = 'button';

  if (possibile) {
    tasto.className = 'icona';
    const aggiorna = () => {
      const su = intero();
      tasto.setAttribute('aria-pressed', su);
      tasto.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="' +
        (su ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5') + '"/></svg>';
    };
    tasto.setAttribute('aria-label', T.fullscreen);
    tasto.addEventListener('click', () => {
      rifiutato = intero();
      rifiutato ? esci() : entra();
      tasto.blur();
    });
    for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, aggiorna);
    aggiorna();
    document.body.appendChild(tasto);
    return;
  }

  // senza la funzione (iPhone): si spiega come aggiungere il gioco alla schermata Home
  tasto.className = 'scritta';
  tasto.textContent = T.fullscreen;
  const aiuto = document.createElement('div');
  aiuto.id = 'schermoAiuto';
  aiuto.hidden = true;
  aiuto.setAttribute('role', 'dialog');
  aiuto.setAttribute('aria-modal', 'true');
  aiuto.setAttribute('aria-label', T.homeTitle);
  const scheda = document.createElement('div'), titolo = document.createElement('h2'), passi = document.createElement('ol'), chiudi = document.createElement('button');
  titolo.textContent = T.homeTitle;
  for (const t of T.homeSteps) passi.appendChild(document.createElement('li')).textContent = t;
  chiudi.type = 'button';
  chiudi.textContent = T.close;
  scheda.append(titolo, passi, chiudi);
  aiuto.appendChild(scheda);
  tasto.addEventListener('click', () => { aiuto.hidden = false; chiudi.focus(); });
  chiudi.addEventListener('click', () => { aiuto.hidden = true; chiudi.blur(); });
  addEventListener('keydown', e => {
    if (aiuto.hidden) return;
    e.stopPropagation(); // con il riquadro aperto la tastiera non muove il gioco
    if (e.code === 'Escape') { aiuto.hidden = true; chiudi.blur(); }
  }, true);
  document.body.append(tasto, aiuto);
})();
