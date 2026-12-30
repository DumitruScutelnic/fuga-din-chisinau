// Suoni condivisi fra 3D e 2D: tutti sintetici, brevi e un po' buffi. Nessun file audio.
(function () {
  'use strict';
  const CHIAVE = 'chisinau-muto';
  let muto = false;
  try { muto = localStorage.getItem(CHIAVE) === '1'; } catch (e) { /* archivio non disponibile */ }

  const VOLUME = 0.48;
  const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let ctx = null, uscita = null, effetti = null, fruscio = null, avvio = false, attesa = 0, silenzio = null;

  // voce registrata; se il file non c'è, sintesi vocale del telefono
  const FILE_VOCE = document.currentScript ? new URL('voce-masina.m4a', document.currentScript.src).href : 'assets/voce-masina.m4a';
  let chiesta = false, registrazione = null, parlata = null, fineVoce = 0, voci = [], sintesiSbloccata = false;

  /* iOS tratta Web Audio come suono "di contorno" (ambient) e l'interruttore silenzioso lo azzera.
     Con il tipo "playback" si sente lo stesso; col muto si torna "ambient" e la musica altrui continua. */
  function sessione() {
    try {
      const s = navigator.audioSession, tipo = muto ? 'ambient' : 'playback';
      if (s && s.type !== tipo) s.type = tipo;
    } catch (e) { /* tipo non accettato */ }
  }

  // mezzo secondo di silenzio in formato WAV, generato qui
  function wavMuto() {
    const n = 4000, b = new Uint8Array(44 + n * 2), v = new DataView(b.buffer);
    const scrivi = (i, t) => { for (let k = 0; k < t.length; k++) b[i + k] = t.charCodeAt(k); };
    scrivi(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); scrivi(8, 'WAVEfmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    scrivi(36, 'data'); v.setUint32(40, n * 2, true);
    return 'data:audio/wav;base64,' + btoa(String.fromCharCode.apply(null, b));
  }

  // iOS senza navigator.audioSession: un <audio> in riproduzione porta la pagina in "playback"
  function ripiego() {
    if (!IOS || navigator.audioSession) return;
    if (muto || document.hidden) { if (silenzio) silenzio.pause(); return; }
    if (!silenzio) {
      silenzio = new Audio(wavMuto());
      silenzio.loop = true;
      silenzio.setAttribute('playsinline', '');
      silenzio.setAttribute('x-webkit-airplay', 'deny');
      silenzio.disableRemotePlayback = true;
    }
    if (silenzio.paused) {
      const p = silenzio.play(); // fuori da un gesto valido viene rifiutato: si riprova al prossimo
      if (p && p.catch) p.catch(() => {});
    }
  }

  function fineAvvio() { avvio = false; clearTimeout(attesa); }

  function sblocca() {
    try {
      if (document.hidden) return;
      sessione(); // prima di creare o riattivare il contesto
      ripiego();
      if (!ctx || ctx.state === 'closed') {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
        // limitatore: lineare fino a 0,7, poi piega dolcemente e non supera mai 0,98
        const limite = ctx.createWaveShaper(), curva = new Float32Array(2049);
        for (let i = 0; i < curva.length; i++) {
          const x = i / 1024 - 1, a = Math.abs(x);
          curva[i] = a <= 0.7 ? x : Math.sign(x) * (0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28));
        }
        limite.curve = curva;
        limite.connect(ctx.destination);
        uscita = ctx.createGain();
        uscita.gain.value = muto ? 0 : VOLUME;
        uscita.connect(limite);
        effetti = ctx.createGain(); // gli effetti si abbassano mentre parla la voce
        effetti.connect(uscita);
        fruscio = null;
        fermaMusica(); // contesto nuovo: la musica riparte su quello
        musicaBus = null;
        ctx.onstatechange = fineAvvio; // 'suspended' e 'interrupted' si riprendono al gesto successivo
      }
      if (ctx.state !== 'running' && ctx.resume) {
        // iOS: serve far partire qualcosa dentro il gesto
        const muta = ctx.createBufferSource();
        muta.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
        muta.connect(ctx.destination);
        muta.start(0);
        avvio = true;
        clearTimeout(attesa);
        attesa = setTimeout(fineAvvio, 500); // resume() può restare in sospeso per sempre
        const p = ctx.resume();
        if (p && p.then) p.then(fineAvvio, fineAvvio); else fineAvvio();
      }
      caricaVoce();
      aggiornaMusica();
    } catch (e) { /* audio non disponibile: si gioca in silenzio */ }
  }

  // una sola richiesta per visita: se il file manca (404) si resta sul ripiego
  function caricaVoce() {
    if (chiesta) return;
    chiesta = true;
    const contesto = ctx;
    fetch(FILE_VOCE)
      .then(r => r.ok ? r.arrayBuffer() : null)
      .then(dati => dati && new Promise((ok, no) => {
        const p = contesto.decodeAudioData(dati, ok, no);
        if (p && p.catch) p.catch(no);
      }))
      .then(b => { registrazione = b || null; })
      .catch(() => {});
  }

  function leggiVoci() {
    try { voci = window.speechSynthesis.getVoices() || []; } catch (e) { voci = []; }
  }
  // solo voci rumene (prima quella moldava): mai un'altra lingua
  function voceRomena() {
    if (!voci.length) leggiVoci();
    return voci.find(v => /^ro[-_]md/i.test(v.lang)) || voci.find(v => /^ro([-_]|$)/i.test(v.lang));
  }
  try { leggiVoci(); window.speechSynthesis.addEventListener('voiceschanged', leggiVoci); } catch (e) { /* sintesi assente */ }

  // iOS: la sintesi va fatta partire una volta dentro un gesto, anche muta
  function sbloccaSintesi() {
    if (sintesiSbloccata) return;
    try {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      window.speechSynthesis.speak(u);
      sintesiSbloccata = true;
    } catch (e) { /* sintesi assente */ }
  }

  function abbassa(si) {
    try {
      if (effetti) effetti.gain.value = si ? 0.4 : 1;
      if (musicaBus) musicaBus.gain.setTargetAtTime(si ? 0.3 : 1, ctx.currentTime, 0.08);
    } catch (e) { }
  }

  /* ---------- Musica: fanfara originale in 2/4, hijaz su re (parte A) e sol minore armonico (parte B) ---------- */
  // ogni battuta: nota MIDI e durata in sedicesimi, 0 = pausa; 8 sedicesimi a battuta
  const MELODIA = [
    // A: clarinetto
    '69:2 74:1 75:1 78:2 0:1 78:1', '79:1 78:1 75:1 74:1 78:2 74:2', '75:2 79:1 82:1 81:1 79:1 78:1 75:1', '74:3 69:1 74:2 0:2',
    '79:2 82:1 81:1 79:2 0:1 74:1', '75:1 79:1 84:2 82:1 81:1 79:2', '82:1 81:1 79:1 78:1 75:2 79:2', '78:1 75:1 74:4 0:2',
    // B: tromba
    '86:3 84:1 82:2 79:2', '81:1 82:1 84:1 82:1 81:1 79:1 74:2', '84:3 82:1 79:2 75:2', '81:2 78:1 81:1 86:2 0:2',
    '86:1 86:1 0:1 86:1 87:2 86:2', '84:1 84:1 0:1 84:1 86:2 84:2', '82:2 81:1 79:1 78:2 75:2', '74:1 78:1 81:1 86:1 74:2 0:2'
  ];
  const ACCORDI = { D: [38, 45, 62, 66, 69], G: [43, 38, 62, 67, 70], C: [36, 43, 60, 63, 67], E: [39, 46, 63, 67, 70] }; // basso, quinta, accordo
  const GIRO = 'DDEDGCEDGGCDGCED';
  const NOTE = []; // per ogni sedicesimo del giro: [nota, durata] oppure niente
  MELODIA.forEach((battuta, b) => {
    let p = b * 8;
    for (const n of battuta.split(' ')) { const [m, d] = n.split(':').map(Number); if (m) NOTE[p] = [m, d]; p += d; }
  });
  const SCENE = { menu: { bpm: 132, volume: 0.8 }, intro: { bpm: 134, volume: 0.9 }, corsa: { bpm: 140, volume: 0.42 }, natale: { bpm: 140, volume: 0.45 } };
  let scena = null, strato = null, suonata = null, musicaBus = null, orologio = 0, passo = 0, prossimo = 0;

  const hz = m => 440 * Math.pow(2, (m - 69) / 12);

  // inviluppo di uno strumento, con filtro facoltativo; restituisce l'ingresso e tutto ciò che va poi staccato
  function catena(t, durata, volume, attacco, taglio, apertura) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(volume, t + attacco);
    g.gain.setTargetAtTime(volume * 0.7, t + attacco, durata * 0.4);
    g.gain.setTargetAtTime(0.0001, t + durata, 0.025);
    g.connect(strato);
    if (!taglio) return { ingresso: g, nodi: [g] };
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(taglio * (apertura || 1), t);
    if (apertura) f.frequency.setTargetAtTime(taglio, t + attacco, 0.07);
    f.connect(g);
    return { ingresso: f, nodi: [f, g] };
  }
  function stacca(sorgente, nodi) {
    sorgente.onended = () => { sorgente.disconnect(); for (const n of nodi) n.disconnect(); };
  }
  // più oscillatori nello stesso inviluppo: [tipo, rapporto di frequenza, scordatura in centesimi]
  function strumento(t, durata, f, oscillatori, c, scivola, vibrato) {
    let lfo, amp;
    if (vibrato) {
      lfo = ctx.createOscillator();
      amp = ctx.createGain();
      lfo.frequency.value = 5.6;
      amp.gain.setValueAtTime(0, t);
      amp.gain.linearRampToValueAtTime(vibrato, t + Math.min(durata, 0.25)); // il vibrato entra dopo
      lfo.connect(amp);
      lfo.start(t);
      lfo.stop(t + durata + 0.15);
      stacca(lfo, [amp]);
    }
    oscillatori.forEach(([tipo, rapporto, cent], i) => {
      const o = ctx.createOscillator();
      o.type = tipo;
      o.frequency.setValueAtTime(f * rapporto * (scivola ? scivola[0] : 1), t);
      if (scivola) o.frequency.exponentialRampToValueAtTime(f * rapporto, t + scivola[1]);
      o.detune.value = cent;
      if (amp) amp.connect(o.detune);
      o.connect(c.ingresso);
      o.start(t);
      o.stop(t + durata + 0.15);
      stacca(o, i ? [] : c.nodi); // si fermano insieme: basta che l'inviluppo lo stacchi uno
    });
  }
  const tuba = (t, m, d, v) => strumento(t, d, hz(m), [['sawtooth', 1, -4], ['triangle', 1, 5]], catena(t, d, v, 0.02, 380, 2.2), [0.94, 0.04]);
  const fisarmonica = (t, note, d, v) => {
    const c = catena(t, d, v, 0.012, 1700);
    strumento(t, d, 1, note.flatMap(m => [['sawtooth', hz(m), -9], ['square', hz(m), 8]]), c);
  };
  const clarinetto = (t, m, d, v) => strumento(t, d, hz(m), [['square', 1, -5], ['triangle', 1, 6]], catena(t, d, v, 0.022, 2100), [0.97, 0.03], d > 0.18 ? 16 : 0);
  const tromba = (t, m, d, v) => strumento(t, d, hz(m), [['sawtooth', 1, -7], ['sawtooth', 1, 7]], catena(t, d, v * 0.8, 0.028, 2600, 1.8), [0.95, 0.045], d > 0.18 ? 20 : 0);
  function colpo(t, tipo, frequenza, durata, volume) { // percussione di rumore filtrato
    if (!fruscio) rumore();
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = fruscio;
    f.type = tipo;
    f.frequency.value = frequenza;
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + durata);
    s.connect(f); f.connect(g); g.connect(strato);
    s.start(t, Math.random() * 0.5);
    s.stop(t + durata + 0.02);
    stacca(s, [f, g]);
  }
  const cassa = (t, v) => strumento(t, 0.11, 55, [['sine', 1, 0]], catena(t, 0.11, v, 0.004), [2.4, 0.08]);
  const campanello = (t, m, v) => strumento(t, 0.3, hz(m), [['sine', 1, 0], ['sine', 2.76, 4]], catena(t, 0.3, v, 0.004), null);

  // stacco dell'intro: tromba che scivola giù, poi basso che incalza col filobus in arrivo
  function passoIntro(i, t, s) {
    if (i === 0) { tromba(t, 81, s * 1.6, 0.16); cassa(t, 0.3); }
    if (i === 2) tromba(t, 80, s * 1.6, 0.16);
    if (i === 4) strumento(t, s * 4, hz(74), [['sawtooth', 1, -8], ['square', 1, 8]], catena(t, s * 4, 0.12, 0.02, 1500), [1.35, s * 3.5], 45);
    if (i < 8) return;
    const su = Math.min(1, (i - 8) / 18); // la tensione cresce
    if (i % 2 === 0) tuba(t, i % 4 ? 39 : 38, s * 1.5, 0.22 + su * 0.16);
    if (i % 8 === 0) fisarmonica(t, [62, 63, 69], s * 7, 0.012 + su * 0.022);
    if (i % 2 === 0 || su > 0.5) colpo(t, 'bandpass', 1800, 0.06, 0.04 + su * 0.11);
  }

  function passoTema(i, t, s, nome) {
    const p = i % 128, b = p >> 3, q = p % 8, a = ACCORDI[GIRO[b]], corre = nome === 'corsa' || nome === 'natale';
    if (q === 0 || q === 4) { tuba(t, q ? a[1] : a[0], s * 1.7, 0.34); cassa(t, 0.26); }
    if (q === 2 || q === 6) { fisarmonica(t, a.slice(2), s * 0.9, 0.034); colpo(t, 'bandpass', 1900, 0.07, 0.11); }
    if (corre && (q % 2 || q === 7)) colpo(t, 'highpass', 7000, 0.03, 0.05);
    if (b % 8 === 7 && q >= 6) colpo(t + s / 2, 'bandpass', 2400, 0.05, 0.09); // rullatina di chiusura
    const n = NOTE[p];
    if (n) (b < 8 ? clarinetto : tromba)(t, n[0], s * n[1] * 0.9, 0.15);
    if (nome === 'natale') {
      if (q === 0 || q === 4) campanello(t, a[q ? 4 : 2] + 24, 0.07);
      if (q % 2 === 0) colpo(t, 'highpass', 8500, 0.09, 0.05); // sonagli
    }
  }

  function programma() {
    try {
      if (!strato) return;
      const s = 15 / SCENE[suonata].bpm; // un sedicesimo
      // dopo un ritardo del timer non si recuperano le note perse
      if (prossimo < ctx.currentTime) prossimo = ctx.currentTime + 0.03;
      while (prossimo < ctx.currentTime + 0.25) {
        if (suonata === 'intro') passoIntro(passo, prossimo, s); else passoTema(passo, prossimo, s, suonata);
        passo++;
        prossimo += s;
      }
    } catch (e) { fermaMusica(); }
  }

  // dissolvenza in uscita dello strato corrente
  function sfuma() {
    const vecchio = strato;
    if (!vecchio) return;
    strato = null;
    try {
      const t = ctx.currentTime;
      vecchio.gain.cancelScheduledValues(t);
      vecchio.gain.setValueAtTime(vecchio.gain.value, t);
      vecchio.gain.linearRampToValueAtTime(0, t + 0.35);
    } catch (e) { }
    setTimeout(() => vecchio.disconnect(), 600);
  }
  function fermaMusica() {
    clearInterval(orologio);
    orologio = 0;
    sfuma();
    suonata = null;
  }
  // porta la musica in pari con la scena richiesta
  function aggiornaMusica() {
    try {
      if (!ctx) return; // non ancora sbloccato: partirà al primo tocco
      if (!scena || muto || document.hidden) { if (orologio) fermaMusica(); return; }
      if (scena === suonata && orologio) return;
      const continua = (suonata === 'corsa' && scena === 'natale') || (suonata === 'natale' && scena === 'corsa');
      sfuma();
      if (!musicaBus) {
        musicaBus = ctx.createGain();
        musicaBus.gain.value = parlata ? 0.3 : 1;
        musicaBus.connect(uscita);
      }
      strato = ctx.createGain();
      strato.gain.setValueAtTime(0.0001, ctx.currentTime);
      strato.gain.linearRampToValueAtTime(SCENE[scena].volume, ctx.currentTime + 0.3);
      strato.connect(musicaBus);
      suonata = scena;
      if (!continua) { passo = 0; prossimo = ctx.currentTime + 0.05; }
      if (!orologio) orologio = setInterval(programma, 50);
      programma();
    } catch (e) { /* senza musica si gioca lo stesso */ }
  }
  function musica(nome) {
    if (nome && !Object.prototype.hasOwnProperty.call(SCENE, nome)) return;
    scena = nome || null;
    aggiornaMusica();
  }
  function zitto() {
    const p = parlata;
    if (!p) return;
    parlata = null;
    clearTimeout(fineVoce);
    abbassa(false);
    try { if (p.sorgente) p.sorgente.stop(); else window.speechSynthesis.cancel(); } catch (e) { }
  }

  function voce(nome, testo) {
    try {
      if (nome !== 'masina' || muto || parlata || document.hidden || !ctx) return;
      if (ctx.state !== 'running' && !avvio) return;
      const p = {};
      const finita = () => { if (parlata === p) { parlata = null; clearTimeout(fineVoce); abbassa(false); } };
      let durata;
      if (registrazione) {
        const g = ctx.createGain();
        g.gain.value = 1.6; // la voce sta sopra gli effetti; il limitatore evita la distorsione
        g.connect(uscita);
        p.sorgente = ctx.createBufferSource();
        p.sorgente.buffer = registrazione;
        p.sorgente.connect(g);
        p.sorgente.onended = finita;
        p.sorgente.start(0);
        durata = registrazione.duration + 0.5;
      } else {
        const v = testo && voceRomena();
        if (!v) return;
        const u = p.frase = new SpeechSynthesisUtterance(testo); // il riferimento evita che sparisca a metà
        u.voice = v;
        u.lang = v.lang;
        u.onend = u.onerror = finita;
        window.speechSynthesis.speak(u);
        durata = 8; // alcuni telefoni non avvisano quando hanno finito
      }
      parlata = p;
      fineVoce = setTimeout(finita, durata * 1000);
      abbassa(true);
    } catch (e) { parlata = null; abbassa(false); }
  }

  // pagina nascosta: l'audio si ferma
  function ferma() {
    zitto();
    fermaMusica(); // riparte al primo tocco al ritorno
    fineAvvio();
    try {
      if (silenzio) silenzio.pause();
      if (ctx && ctx.state === 'running' && ctx.suspend) {
        const p = ctx.suspend();
        if (p && p.catch) p.catch(() => {});
      }
    } catch (e) { }
  }

  // si sblocca da solo, a ogni gesto, anche se il gioco non chiama sblocca()
  const gesto = () => { sblocca(); sbloccaSintesi(); };
  for (const ev of ['touchend', 'pointerup', 'click', 'keydown']) addEventListener(ev, gesto, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) ferma(); else fineAvvio(); });
  addEventListener('pagehide', ferma);
  addEventListener('pageshow', fineAvvio);

  // inviluppo: attacco rapido, coda fino al silenzio
  function busta(inizio, durata, volume) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, inizio);
    g.gain.exponentialRampToValueAtTime(volume, inizio + 0.012);
    g.gain.setValueAtTime(volume, inizio + durata * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, inizio + durata);
    g.connect(effetti);
    return g;
  }

  // nota con scivolata da f1 a f2; vibrato = ampiezza in Hz
  function nota(tipo, f1, f2, quando, durata, volume, vibrato) {
    const t = ctx.currentTime + quando, o = ctx.createOscillator();
    o.type = tipo;
    o.frequency.setValueAtTime(f1, t);
    o.frequency.exponentialRampToValueAtTime(f2, t + durata);
    if (vibrato) {
      const lfo = ctx.createOscillator(), amp = ctx.createGain();
      lfo.frequency.value = 7;
      amp.gain.value = vibrato;
      lfo.connect(amp);
      amp.connect(o.frequency);
      lfo.start(t);
      lfo.stop(t + durata);
    }
    o.connect(busta(t, durata, volume));
    o.start(t);
    o.stop(t + durata + 0.02);
  }

  // rumore filtrato: soffi, tonfi, botte
  function rumore() {
    fruscio = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = fruscio.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  function soffio(tipo, f1, f2, quando, durata, volume) {
    if (!fruscio) rumore();
    const t = ctx.currentTime + quando, s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    s.buffer = fruscio;
    f.type = tipo;
    f.frequency.setValueAtTime(f1, t);
    f.frequency.exponentialRampToValueAtTime(f2, t + durata);
    s.connect(f);
    f.connect(busta(t, durata, volume));
    s.start(t);
    s.stop(t + durata + 0.02);
  }

  const SUONI = {
    salto() { nota('square', 220, 520, 0, 0.14, 0.35); },                  // boing
    doppio() { nota('square', 330, 700, 0, 0.09, 0.3); nota('square', 500, 1100, 0.08, 0.12, 0.3); },
    scatto() { soffio('bandpass', 400, 3200, 0, 0.24, 0.9); nota('sawtooth', 180, 360, 0, 0.18, 0.15); },
    sacco() { nota('triangle', 988, 988, 0, 0.08, 0.6); nota('triangle', 1319, 1319, 0.07, 0.22, 0.6); }, // cassa
    buca() { nota('sine', 900, 90, 0, 0.42, 0.7, 25); soffio('lowpass', 500, 80, 0.38, 0.2, 1); },       // fischio e tonfo
    urto() { soffio('lowpass', 2500, 120, 0, 0.22, 1); nota('sine', 160, 45, 0, 0.26, 0.9); nota('square', 620, 300, 0.05, 0.14, 0.15, 60); },
    clacson() {                                                             // po-poooo
      for (const [q, d] of [[0, 0.13], [0.18, 0.36]]) {
        nota('square', 392, 388, q, d, 0.25);
        nota('square', 494, 488, q, d, 0.25);
      }
    },
    like() { nota('sine', 620, 1240, 0, 0.08, 0.5); nota('sine', 830, 1660, 0.1, 0.1, 0.5); },
    livello() {
      [523, 659, 784].forEach((f, i) => nota('triangle', f, f, i * 0.1, 0.12, 0.55));
      nota('triangle', 1047, 1047, 0.3, 0.36, 0.6, 12);
    },
    fine() {                                                                // trombone deluso
      [[233, 0], [220, 0.22], [208, 0.44]].forEach(([f, q]) => nota('sawtooth', f, f * 0.97, q, 0.2, 0.3));
      nota('sawtooth', 196, 147, 0.66, 0.65, 0.32, 9);
    }
  };

  window.Suoni = {
    sblocca,
    voce,
    zitto,
    musica,
    play(nome) {
      try {
        if (muto || !ctx || !Object.prototype.hasOwnProperty.call(SUONI, nome)) return;
        if (ctx.state !== 'running' && !avvio) return; // non sbloccato: niente code di suoni
        SUONI[nome]();
      } catch (e) { /* un suono mancato non deve fermare il gioco */ }
    },
    get muto() { return muto; },
    alterna() {
      muto = !muto;
      try { localStorage.setItem(CHIAVE, muto ? '1' : '0'); } catch (e) { /* solo per questa visita */ }
      // il muto taglia anche la coda dei suoni già partiti, in qualunque modalità audio
      try { if (uscita) uscita.gain.value = muto ? 0 : VOLUME; } catch (e) { }
      if (muto) zitto();
      sessione();
      if (muto) { ripiego(); aggiornaMusica(); } else sblocca(); // alterna() arriva da un gesto: si può ripartire subito
      return muto;
    }
  };
})();
