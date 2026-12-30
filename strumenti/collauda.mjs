#!/usr/bin/env node
// Collaudo automatico in Chrome senza finestra (protocollo DevTools), senza dipendenze npm. Serve Node 22 o più.
//   node strumenti/collauda.mjs [3d|2d|tutto]
// Variabili: CHROME (eseguibile), URL_GIOCO (predefinito http://127.0.0.1:8000/),
//            SCATTI (cartella in cui salvare le schermate; senza, si salvano solo quelle dei controlli falliti)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const quale = process.argv[2] || 'tutto';
if (!['3d', '2d', 'tutto'].includes(quale)) { console.error('Uso: node strumenti/collauda.mjs [3d|2d|tutto]'); process.exit(1); }
const BASE = new URL(process.env.URL_GIOCO || 'http://127.0.0.1:8000/');
const CHROME = process.env.CHROME || ({
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  win32: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
}[process.platform] || 'google-chrome');
const PORTA = 9383;
const SUONI = ['salto', 'doppio', 'scatto', 'sacco', 'buca', 'urto', 'clacson', 'like', 'livello', 'fine'];
const sl = t => new Promise(r => setTimeout(r, t));
const inizio = Date.now();
let falliti = 0, fatti = 0;

/* ---------- Chrome ---------- */
let chrome = null, profilo = null, guardia = null;
function chiudi() {
  clearTimeout(guardia);
  if (chrome && chrome.exitCode === null && chrome.signalCode === null) chrome.kill('SIGKILL');
}
function pulisci() {
  if (profilo) try { fs.rmSync(profilo, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* resta in tmp */ }
}
process.on('exit', () => { chiudi(); pulisci(); });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1));

// due collaudi lanciati insieme: il secondo lascia scegliere la porta a Chrome
const libera = porta => new Promise(r => { const s = net.createServer(); s.once('error', () => r(false)); s.listen(porta, '127.0.0.1', () => s.close(() => r(true))); });

async function avviaChrome() {
  profilo = fs.mkdtempSync(path.join(os.tmpdir(), 'collaudo-'));
  chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${await libera(PORTA) ? PORTA : 0}`, `--user-data-dir=${profilo}`,
    '--no-first-run', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  // l'indirizzo DevTools arriva sull'uscita di errore di Chrome
  return new Promise((ok, no) => {
    let testo = '';
    const male = motivo => no(new Error(`Chrome non parte (${motivo}). Imposta la variabile CHROME.`));
    const attesa = setTimeout(() => male(CHROME), 15000);
    chrome.on('error', e => { clearTimeout(attesa); male(e.message); });
    chrome.on('exit', () => { clearTimeout(attesa); male(CHROME); });
    chrome.stderr.on('data', d => {
      testo = (testo + d).slice(-4000); // si continua a leggere, così Chrome non si blocca
      const m = testo.match(/DevTools listening on (ws:\/\/\S+)\s/);
      if (m) { clearTimeout(attesa); ok(m[1]); }
    });
  });
}

async function connetti(indirizzo) {
  const ws = new WebSocket(indirizzo), attese = new Map(), ascolti = new Map();
  let id = 0;
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('WebSocket DevTools non raggiungibile')); });
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id) {
      const a = attese.get(d.id); attese.delete(d.id);
      if (a) d.error ? a.no(new Error(d.error.message)) : a.ok(d.result);
    } else if (d.sessionId) ascolti.get(d.sessionId)?.(d);
  };
  const manda = (method, params = {}, sessionId) => new Promise((ok, no) => {
    attese.set(++id, { ok, no }); ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
  return { manda, ascolti };
}

/* ---------- Una finestra di prova ---------- */
async function finestra(cdp, nome) {
  const { targetId } = await cdp.manda('Target.createTarget', { url: 'about:blank', newWindow: true });
  const { sessionId } = await cdp.manda('Target.attachToTarget', { targetId, flatten: true });
  const c = (m, p) => cdp.manda(m, p, sessionId), errori = [];
  cdp.ascolti.set(sessionId, ({ method, params }) => {
    if (method === 'Runtime.exceptionThrown') errori.push(params.exceptionDetails.exception?.description || params.exceptionDetails.text);
    else if (method === 'Runtime.consoleAPICalled' && (params.type === 'error' || params.type === 'assert')) errori.push(params.args.map(a => a.value ?? a.description).join(' '));
    // la registrazione della voce è facoltativa: il suo 404 non è un errore
    else if (method === 'Log.entryAdded' && params.entry.level === 'error' && !/voce-masina\.m4a/.test(params.entry.url || '')) errori.push(`${params.entry.text} ${params.entry.url || ''}`);
  });
  await c('Page.enable'); await c('Runtime.enable'); await c('Log.enable');
  await c('Emulation.setTouchEmulationEnabled', { enabled: true });

  const t = {
    nome, c, errori,
    async ev(expression) {
      const r = await c('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    },
    async fino(expression, ms = 6000) {
      const fine = Date.now() + ms;
      do { try { if (await t.ev(expression)) return true; } catch { /* pagina in caricamento */ } await sl(40); } while (Date.now() < fine);
      return false;
    },
    schermo: (width, height) => c('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true }),
    async vai(url) {
      await c('Page.navigate', { url: 'about:blank' });
      const r = await c('Page.navigate', { url });
      if (r.errorText) throw new Error(`${url}: ${r.errorText}. Il server è acceso?`);
      if (!await t.fino(`location.href !== 'about:blank' && document.readyState === 'complete'`, 10000)) throw new Error(`${url} non si carica`);
    },
    tocco: (type, x, y) => c('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }),
    // riquadro di un elemento, solo se si vede davvero e non è coperto
    riquadro: selettore => t.ev(`(() => {
      const e = document.querySelector(${JSON.stringify(selettore)}); if (!e) return null;
      const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      const sopra = r.width && r.height && getComputedStyle(e).visibility !== 'hidden' && document.elementFromPoint(x, y);
      return sopra && (sopra === e || e.contains(sopra)) ? { x, y, w: r.width, h: r.height, dentro: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + .5 && r.bottom <= innerHeight + .5 } : null;
    })()`),
    async tocca(selettore) {
      const r = await t.riquadro(selettore);
      if (!r) return false;
      await t.tocco('touchStart', r.x, r.y); await t.tocco('touchEnd');
      return true;
    },
    async striscia(x, y, dx, dy) {
      // inviati di seguito senza attese: un frame lento non deve trasformare lo swipe in un tocco
      await Promise.all([t.tocco('touchStart', x, y), ...[.5, 1].map(k => t.tocco('touchMove', x + dx * k, y + dy * k)), t.tocco('touchEnd')]);
    },
    async scatto(etichetta, cartella = process.env.SCATTI) {
      if (!cartella) return '';
      fs.mkdirSync(cartella, { recursive: true });
      const file = path.join(cartella, `${nome}-${etichetta.replace(/[^a-z0-9]+/gi, '-')}.jpg`);
      const { data } = await c('Page.captureScreenshot', { format: 'jpeg', quality: 75 });
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
      return file;
    },
    async verifica(cosa, bene, dettaglio) {
      fatti++;
      if (bene) { console.log(`  ok   [${nome}] ${cosa}`); return true; }
      falliti++;
      let foto = '';
      try { foto = await t.scatto(cosa, process.env.SCATTI || path.join(os.tmpdir(), 'collaudo-falliti')); } catch { /* senza foto */ }
      console.log(`  NO   [${nome}] ${cosa}${dettaglio === undefined ? '' : ` -> ${JSON.stringify(dettaglio)}`}${foto ? ` (schermata: ${foto})` : ''}`);
      return false;
    }
  };
  return t;
}

/* ---------- Controlli comuni ---------- */
async function tasti(t, selettori, formato) {
  for (const s of selettori) {
    const r = await t.riquadro(s);
    await t.verifica(`tasto ${s} visibile, di almeno 44 px (${formato})`, r && r.w >= 44 && r.h >= 44 && r.dentro, r);
  }
}
async function noindex(t) {
  const robots = await t.ev(`document.querySelector('meta[name=robots]')?.content || ''`);
  await t.verifica('noindex', /noindex/.test(robots), robots);
}
// il tasto muto si riconosce da id, classe, etichetta o testo
async function muto(t, dove) {
  const sel = await t.ev(`(() => {
    const b = [...document.querySelectorAll('button')].find(e => e.getBoundingClientRect().width && /mut|audio|suon|sunet|🔊|🔇/i.test([e.id, e.className, e.ariaLabel, e.title, e.textContent].join(' ')));
    if (!b) return null; b.setAttribute('data-collaudo-muto', ''); return '[data-collaudo-muto]';
  })()`);
  const r = sel && await t.riquadro(sel);
  if (!await t.verifica(`tasto muto visibile, di almeno 44 px (${dove})`, r && r.w >= 44 && r.h >= 44 && r.dentro, r)) return;
  const prima = await t.ev('Suoni.muto');
  await t.tocca(sel);
  await t.verifica(`il tasto muto funziona (${dove})`, await t.fino(`Suoni.muto === ${!prima}`, 2000));
  await t.tocca(sel);
  await t.fino(`Suoni.muto === ${prima}`, 2000);
  await t.ev(`document.querySelector('[data-collaudo-muto]')?.removeAttribute('data-collaudo-muto')`);
}
// ogni suono viene calcolato fuori linea: deve produrre un segnale, il muto deve azzerarlo e restare salvato
async function suoni(t) {
  const r = await t.ev(`(async () => {
    const codice = await (await fetch('assets/suoni.js', { cache: 'no-store' })).text();
    const veri = [window.AudioContext, window.Suoni, localStorage.getItem('chisinau-muto')];
    let finto;
    window.AudioContext = function () {
      finto = new OfflineAudioContext(1, 44100 * 2, 44100);
      Object.defineProperty(finto, 'state', { get: () => 'running' });
      return finto;
    };
    let gesti = {};
    // gli ascolti della copia in prova si raccolgono qui, senza agganciarli alla pagina
    const carica = () => {
      const veroW = window.addEventListener, veroD = document.addEventListener;
      gesti = {};
      window.addEventListener = document.addEventListener = (tipo, f) => { gesti[tipo] = f; };
      try { (0, eval)(codice); } finally { window.addEventListener = veroW; document.addEventListener = veroD; }
      return window.Suoni;
    };
    const picco = async (nome, sblocca = true, gesto) => {
      const s = carica(); finto = null;
      if (gesto) gesti[gesto]?.({ type: gesto });
      else if (sblocca) s.sblocca();
      s.play(nome);
      if (!finto) return 0;
      let p = 0; for (const v of (await finto.startRendering()).getChannelData(0)) p = Math.max(p, Math.abs(v));
      return +p.toFixed(3);
    };
    try {
      localStorage.removeItem('chisinau-muto');
      const picchi = {};
      for (const n of ${JSON.stringify(SUONI)}) picchi[n] = await picco(n);
      const bloccato = await picco('salto', false), ignoto = await picco('boh');
      const daSolo = [];
      for (const g of ['touchend', 'pointerup', 'click', 'keydown']) daSolo.push(await picco('salto', false, g));
      const invertito = carica().alterna();
      const salvato = localStorage.getItem('chisinau-muto'), ricaricato = carica().muto, zitto = await picco('sacco');
      const riacceso = carica().alterna(), voce = await picco('sacco');
      return { picchi, daSolo, bloccato, ignoto, invertito, salvato, ricaricato, zitto, riacceso, voce };
    } finally {
      window.AudioContext = veri[0]; window.Suoni = veri[1];
      veri[2] === null ? localStorage.removeItem('chisinau-muto') : localStorage.setItem('chisinau-muto', veri[2]);
    }
  })()`);
  const muti = SUONI.filter(n => !(r.picchi[n] > .01 && r.picchi[n] < 1));
  await t.verifica(`i ${SUONI.length} suoni hanno un segnale, senza distorsione`, !muti.length, r.picchi);
  await t.verifica('si sblocca da solo con touchend, pointerup, click e keydown', r.daSolo.every(p => p > .01), r.daSolo);
  await t.verifica('nessun suono prima dello sblocco o con un nome sconosciuto', r.bloccato === 0 && r.ignoto === 0, r);
  await voce(t);
  await musica(t);
  await t.verifica('muto: zittisce, resta salvato e si può togliere', r.invertito === true && r.salvato === '1' && r.ricaricato === true && r.zitto === 0 && r.riacceso === false && r.voce > 0, r);
}
// La musica viene calcolata fuori linea, facendo avanzare a mano l'orologio delle note
const MUSICA = `async (scena, secondi, extra) => {
  const codice = await (await fetch('assets/suoni.js', { cache: 'no-store' })).text();
  const voceFile = window.fetch, veri = [window.AudioContext, window.Suoni, window.setInterval, window.clearInterval, localStorage.getItem('chisinau-muto')];
  const passo = 0.1, hz = 44100;
  let c, batti = null, vive = 0, massimo = 0; const vivi = [];
  window.AudioContext = function () {
    c = new OfflineAudioContext(1, Math.ceil(hz * secondi), hz);
    Object.defineProperty(c, 'state', { get: () => 'running' });
    // conta le sorgenti ancora agganciate
    for (const nome of ['createOscillator', 'createBufferSource']) {
      const crea = c[nome].bind(c);
      c[nome] = () => { const n = crea(), stop = n.stop.bind(n); vive++; massimo = Math.max(massimo, vive); n.stop = q => stop(q); n.addEventListener('ended', () => vive--); return n; };
    }
    return c;
  };
  window.setInterval = f => { batti = f; return 1; };
  window.clearInterval = () => { batti = null; };
  const veroW = window.addEventListener, veroD = document.addEventListener;
  try {
    localStorage.removeItem('chisinau-muto');
    window.addEventListener = document.addEventListener = () => {};
    try { (0, eval)(codice); } finally { window.addEventListener = veroW; document.addEventListener = veroD; }
    const s = window.Suoni;
    s.musica(scena); // prima dello sblocco: non deve suonare né fallire
    const prima = !!c;
    s.sblocca();
    await new Promise(r => setTimeout(r, 400)); // la voce registrata si carica e si decodifica
    for (let q = passo; q < secondi - 0.01; q += passo) c.suspend(q).then(() => {
      try { batti?.(); extra?.(s, c.currentTime); } finally { vivi.push(vive); c.resume(); }
    });
    const dati = (await c.startRendering()).getChannelData(0);
    return { dati, hz, prima, vivi, massimo };
  } finally {
    [window.AudioContext, window.Suoni, window.setInterval, window.clearInterval] = veri;
    veri[4] === null ? localStorage.removeItem('chisinau-muto') : localStorage.setItem('chisinau-muto', veri[4]);
  }
}`;
async function musica(t) {
  // due giri interi della corsa (16 battute a 140 bpm durano 13,7 s), con effetti sopra
  const r = await t.ev(`(async () => {
    const calcola = ${MUSICA};
    const rms = (d, hz, da, a) => { let s = 0; for (let i = da * hz | 0; i < (a * hz | 0); i++) s += d[i] * d[i]; return Math.sqrt(s / ((a - da) * hz)); };
    const picco = d => { let p = 0; for (const v of d) p = Math.max(p, Math.abs(v)); return +p.toFixed(3); };
    const nomi = ${JSON.stringify(SUONI)};
    let k = 0;
    const g = await calcola('corsa', 28, (s, q) => { if (q % 1 < 0.1) s.play(nomi[k++ % nomi.length]); if (Math.abs(q - 5) < 0.05) s.voce('masina', 'Test'); });
    const pulito = await calcola('menu', 6);
    let buchi = 0; for (let q = 0.5; q < 27; q += 0.5) if (rms(g.dati, g.hz, q, q + 0.5) < 0.01) buchi++;
    const zitta = await calcola('menu', 3, (s, q) => { if (Math.abs(q - 1) < 0.05) s.alterna(); });
    const natale = await calcola('natale', 3), intro = await calcola('intro', 3);
    return { prima: g.prima, picco: picco(g.dati), menu: picco(pulito.dati), buchi, massimo: g.massimo,
      inizio: Math.max(...g.vivi.slice(20, 137)), fine: Math.max(...g.vivi.slice(157, 275)),
      dopoMuto: picco(zitta.dati.subarray(zitta.hz * 1.6)), natale: picco(natale.dati), intro: picco(intro.dati) };
  })()`);
  await t.verifica('musica: parte solo dopo lo sblocco, suona in tutte le scene, giro senza buchi', !r.prima && r.menu > .05 && r.natale > .01 && r.intro > .05 && !r.buchi, r);
  await t.verifica('musica con effetti: nessuna distorsione, nodi stabili, il muto la zittisce', r.picco < .9 && r.massimo < 80 && r.fine <= r.inizio + 6 && r.dopoMuto < .001, r);
  console.log(`       [musica] picco corsa+effetti ${r.picco}, menu ${r.menu}; sorgenti agganciate: primo giro ${r.inizio}, secondo ${r.fine}`);
}
// Suoni.voce senza file registrato, con una sintesi vocale finta
async function voce(t) {
  const r = await t.ev(`(async () => {
    const codice = await (await fetch('assets/suoni.js', { cache: 'no-store' })).text();
    const nomi = ['AudioContext', 'Suoni', 'fetch', 'speechSynthesis', 'SpeechSynthesisUtterance'];
    const veri = nomi.map(n => Object.getOwnPropertyDescriptor(window, n));
    const metti = (n, value) => Object.defineProperty(window, n, { configurable: true, writable: true, value });
    const detto = []; let annulli = 0, richieste = 0, elenco = [{ lang: 'it-IT' }];
    try {
      metti('AudioContext', function () { const c = new OfflineAudioContext(1, 4410, 44100); Object.defineProperty(c, 'state', { get: () => 'running' }); return c; });
      metti('fetch', async () => { richieste++; return { ok: false }; });
      metti('SpeechSynthesisUtterance', function (testo) { this.text = testo; });
      metti('speechSynthesis', { getVoices: () => elenco, addEventListener() {}, speak: u => detto.push([u.text, u.lang]), cancel: () => annulli++ });
      const veroW = window.addEventListener, veroD = document.addEventListener;
      window.addEventListener = document.addEventListener = () => {};
      try { (0, eval)(codice); } finally { window.addEventListener = veroW; document.addEventListener = veroD; }
      const s = window.Suoni;
      if (s.muto) s.alterna();
      s.sblocca(); s.sblocca(); s.voce('masina', 'Test');
      const senzaRumena = detto.length;
      elenco = [{ lang: 'it-IT' }, { lang: 'ro-RO' }];
      // l'elenco arriva in ritardo: la copia nuova lo legge quando serve
      try { window.addEventListener = document.addEventListener = () => {}; (0, eval)(codice); } finally { window.addEventListener = veroW; document.addEventListener = veroD; }
      const b = window.Suoni; richieste = 0; b.sblocca(); b.sblocca();
      b.voce('masina', 'Unu'); b.voce('masina', 'Doi'); b.zitto(); b.voce('masina', 'Trei'); b.alterna(); b.voce('masina', 'Patru'); b.alterna();
      return { senzaRumena, detto, annulli, richieste };
    } finally {
      nomi.forEach((n, i) => veri[i] ? Object.defineProperty(window, n, veri[i]) : delete window[n]);
    }
  })()`);
  await t.verifica('voce: senza voce rumena resta in silenzio', r.senzaRumena === 0, r);
  await t.verifica('voce: solo rumena, una alla volta, zitto e muto la fermano, file chiesto una volta', JSON.stringify(r.detto) === '[["Unu","ro-RO"],["Trei","ro-RO"]]' && r.annulli === 2 && r.richieste === 1, r);
}
async function fineERiprova(t, stato, gioca) {
  await t.verifica('schermata di game over con frase', await t.fino(`!document.getElementById('over').hidden && document.getElementById('phrase').textContent.length > 3`, 3000));
  await t.scatto('game-over');
  await sl(650); // il gioco ignora un "Riprova" premuto troppo presto
  await t.tocca('#retry');
  await t.verifica('riprova: si va direttamente a play', await t.fino(`${stato} === 'play' && ${gioca}`, 1200), await t.ev(stato));
}

/* ---------- Intro di circa 3 secondi dopo "Gioca" ---------- */
// i primi istanti ignorano i tocchi: 0,3 s reali in 3D, 0,3 s di gioco in 2D (più lenti se il computer è carico)
async function introMatura(t) {
  await sl(350);
  await t.fino(`typeof g !== 'object' || !('intro' in g) || g.intro > .35`, 3000);
}
// un tocco sulla strada salta l'intro, se c'è
async function saltaIntro(t, stato, x, y) {
  if (!await t.fino(`${stato} === 'intro'`, 500)) return;
  await introMatura(t);
  await t.tocco('touchStart', x, y); await t.tocco('touchEnd');
}
// due controlli, ciascuno partendo dal menu; alla fine si sta giocando
async function intro(t, { indirizzo, pronto, stato, inSalto, x, y }) {
  await t.tocca('#play');
  const c1 = await t.fino(`${stato} === 'intro'`, 1500);
  if (c1) await introMatura(t);
  await t.tocco('touchStart', x, y); await t.tocco('touchEnd');
  const subito = await t.fino(`${stato} === 'play'`, 800);
  await sl(150);
  const salto = await t.ev(inSalto);
  await t.verifica("un tocco salta l'intro, senza far saltare l'eroe", c1 && subito && !salto, { intro: c1, subito, inSalto: salto });
  await t.vai(indirizzo);
  await t.fino(pronto, 20000);
  await t.tocca('#play');
  const c2 = await t.fino(`${stato} === 'intro'`, 1500);
  if (c2) await t.scatto('intro');
  const sola = await t.fino(`${stato} === 'play'`, 7000);
  await t.verifica("l'intro lasciata scorrere porta da sola a play", c2 && sola, { intro: c2, stato: await t.ev(stato) });
}

// la 3D è in rumeno: nessuna parola italiana nota, neppure in pannelli nascosti ed etichette
async function rumeno(t, dove) {
  const r = await t.ev(`(() => {
    const testo = [document.title, document.body.textContent, document.querySelector('meta[name=description]')?.content,
      ...[...document.querySelectorAll('[aria-label], [title]')].map(e => e.getAttribute('aria-label') || e.title)].join(' \\n ');
    const italiane = testo.match(/\\b(gioca|gioco|riprova|scatto|salto|vantaggio|sinistra|destra|versione|ho capito|carico|tocca|muto|buca|buche|sacchi|rubli|filobus|nuovo record|livello|natale|tastiera|telefono)\\b/gi);
    return { lang: document.documentElement.lang, italiane: [...new Set(italiane)] };
  })()`);
  await t.verifica(`lang="ro" e nessun testo italiano (${dove})`, r.lang === 'ro' && !r.italiane.length, r);
}

/* ---------- 3D ---------- */
async function prova3d(t) {
  const url = q => new URL(q, BASE).href;
  const pronto = `window.dbg && !document.getElementById('play').disabled`;
  // se anche start() passasse dall'intro, la si salta prima di preparare la scena
  const azzera = async dopo => { await t.ev('dbg.start()'); await saltaIntro(t, 'dbg.state', 195, 420); await t.fino(`dbg.state === 'play'`); await t.ev(dopo); };
  await t.schermo(390, 844);
  await t.vai(url('#debug'));
  if (!await t.verifica('avvio: menu pronto', await t.fino(pronto, 20000), t.errori)) return;
  await noindex(t);
  await t.scatto('menu');
  await rumeno(t, 'menu');
  await suoni(t);
  await muto(t, 'menu');
  await intro(t, { indirizzo: url('#debug'), pronto, stato: 'dbg.state', inSalto: 'dbg.g.jumps > 0 || dbg.g.y > 0', x: 195, y: 420 });
  if (!await t.verifica('avvio: si gioca e la strada scorre', await t.fino(`dbg.state === 'play' && dbg.g.dist > 1`, 8000))) return;

  await azzera('dbg.g.next = 1e9; dbg.g.carIn = 1e9');
  await tasti(t, ['#bLeft', '#bRight', '#bDash', '#bJump'], '390x844');
  await muto(t, 'in gioco');
  await t.scatto('gioco-verticale');
  await t.tocca('#bLeft');
  await t.verifica('tasto sinistra', await t.fino('dbg.g.lane === 0', 2000));
  await t.tocca('#bRight'); await t.tocca('#bRight');
  await t.verifica('tasto destra', await t.fino('dbg.g.lane === 2', 2000));
  await t.tocca('#bDash');
  await t.verifica('tasto scatto', await t.fino('dbg.g.cool > 0', 2000));
  await t.tocca('#bJump');
  await t.verifica('salto col tasto', await t.fino('dbg.g.jumps > 0 && dbg.g.y > .3', 3000));

  await azzera('dbg.g.next = 1e9; dbg.g.carIn = 1e9');
  await t.striscia(195, 420, -90, 0);
  await t.verifica('gesto: swipe a sinistra', await t.fino('dbg.g.lane === 0', 2000));
  await t.striscia(195, 420, 90, 0);
  await t.verifica('gesto: swipe a destra', await t.fino('dbg.g.lane === 1', 2000));
  await t.striscia(195, 380, 0, 90);
  await t.verifica('gesto: swipe in giù (scatto)', await t.fino('dbg.g.cool > 0', 2000));
  await t.tocco('touchStart', 195, 420); await t.tocco('touchEnd');
  await t.verifica('gesto: tocco (salto)', await t.fino('dbg.g.jumps > 0', 2000));

  await azzera('dbg.g.next = 1e9; dbg.g.carIn = 1e9; dbg.sack(1, -5, .05)');
  await t.verifica('sacco raccolto', await t.fino('dbg.g.bags === 1'));
  await azzera(`dbg.g.next = 1e9; dbg.g.carIn = 1e9; dbg.g.bags = 2; dbg.add('blogger', 1, -5, dbg.makeBlogger())`);
  await t.verifica('blogger: un sacco in cambio del filtro', await t.fino('dbg.g.bags === 1 && dbg.g.filter > 0'), await t.ev('[dbg.g.bags, dbg.g.filter]'));

  await azzera('dbg.g.next = 1e9; dbg.g.carIn = 0');
  await t.verifica('auto: investe chi non si sposta', await t.fino(`dbg.state === 'over'`, 12000), await t.ev('[dbg.state, !!dbg.g.car]'));
  await rumeno(t, 'game over');
  await fineERiprova(t, 'dbg.state', 'dbg.g.dist < 40');
  await azzera(`dbg.g.next = 1e9; dbg.g.carIn = 1e9; dbg.g.gap = .3; dbg.stumble('pit')`);
  await t.verifica('game over col filobus', await t.fino(`dbg.state === 'over'`));

  await t.schermo(844, 390);
  await t.vai(url('?livello=2#debug'));
  await t.fino(pronto, 20000);
  await t.tocca('#play');
  await saltaIntro(t, 'dbg.state', 422, 195);
  await t.verifica('livello 2 (orizzontale)', await t.fino(`dbg.state === 'play' && dbg.g.level === 2`, 8000));
  await t.ev('dbg.g.carIn = 1e9');
  await tasti(t, ['#bLeft', '#bRight', '#bDash', '#bJump'], '844x390');
  await rumeno(t, 'livello 2');
  await t.scatto('livello-2');
}

/* ---------- 2D ---------- */
async function prova2d(t) {
  const url = q => new URL('2d.html' + q, BASE).href;
  const azzera = async (dopo = 'g.next = 1e9; g.carIn = 1e9') => { await t.ev('start()'); await saltaIntro(t, 'state', 422, 160); await t.fino(`state === 'play'`); await t.ev(dopo); };
  await t.schermo(844, 390);
  await t.vai(url(''));
  if (!await t.verifica('avvio: menu pronto', await t.fino(`typeof state === 'string' && state === 'menu'`, 10000), t.errori)) return;
  await noindex(t);
  await t.scatto('menu');
  await suoni(t);
  await muto(t, 'menu');
  await intro(t, { indirizzo: url(''), pronto: `typeof state === 'string' && state === 'menu'`, stato: 'state', inSalto: 'g.jumps > 0 || g.y < 0', x: 422, y: 160 });
  if (!await t.verifica('avvio: si gioca e la strada scorre', await t.fino(`state === 'play' && g.dist > 20`, 5000))) return;

  await azzera();
  await tasti(t, ['#bDash', '#bJump'], '844x390');
  await muto(t, 'in gioco');
  await t.scatto('gioco');
  await t.tocca('#bJump');
  await t.verifica('salto col tasto', await t.fino('g.jumps > 0 && g.y < -20', 3000));
  await t.tocca('#bDash');
  await t.verifica('tasto scatto', await t.fino('g.cool > 0', 2000));

  await azzera();
  await t.tocco('touchStart', 422, 160); await t.tocco('touchEnd');
  await t.verifica('gesto: tocco (salto)', await t.fino('g.jumps > 0', 2000));
  await azzera();
  await t.striscia(422, 130, 0, 90);
  await t.verifica('gesto: swipe in giù (scatto)', await t.fino('g.cool > 0', 2000));

  await azzera('g.next = 1e9; g.carIn = 1e9; g.sacks = [{ x: heroX() + 60, y: -34 }]');
  await t.verifica('sacco raccolto', await t.fino('g.bags === 1'));
  await azzera('g.next = 1e9; g.carIn = 1e9; g.bags = 2; g.bloggers = [{ x: heroX() + 60, met: false, hue: .2 }]');
  await t.verifica('blogger: un sacco in cambio del filtro', await t.fino('g.bags === 1 && g.filter > 0'), await t.ev('[g.bags, g.filter]'));

  await azzera('g.next = 1e9; g.carIn = 0');
  await t.verifica('auto: investe chi non salta', await t.fino(`state === 'over'`, 12000), await t.ev('[state, !!g.car]'));
  await fineERiprova(t, 'state', 'g.dist < 800');
  await azzera('g.next = 1e9; g.carIn = 1e9; g.gap = .3; stumble()');
  await t.verifica('game over col filobus', await t.fino(`state === 'over'`));

  await t.vai(url('?livello=2'));
  await t.fino(`typeof start === 'function'`);
  await t.tocca('#play');
  await saltaIntro(t, 'state', 422, 160);
  await t.verifica('livello 2', await t.fino(`state === 'play' && g.level === 2`, 5000));
  await t.scatto('livello-2');
}

/* ---------- Esecuzione ---------- */
try {
  if (typeof WebSocket !== 'function') throw new Error('serve Node 22 o più recente');
  guardia = setTimeout(() => { console.error(`\nNO   tempo scaduto (58 s) dopo ${fatti} controlli, ${falliti} falliti: collaudo incompleto`); process.exit(1); }, 58000);
  const cdp = await connetti(await avviaChrome());
  const prove = [['3d', prova3d], ['2d', prova2d]].filter(([n]) => quale === 'tutto' || quale === n);
  // insieme, ognuna nella sua finestra
  await Promise.all(prove.map(async ([nome, prova]) => {
    const t = await finestra(cdp, nome);
    try { await prova(t); }
    catch (e) { await t.verifica('prova interrotta', false, String(e.message || e)); }
    await t.verifica('nessun errore in console', !t.errori.length, [...new Set(t.errori)].slice(0, 5));
  }));
} catch (e) {
  falliti++;
  console.error(`NO   ${e.message || e}`);
} finally {
  if (chrome?.pid && chrome.exitCode === null && chrome.signalCode === null) {
    const uscito = new Promise(r => chrome.once('exit', r));
    chiudi();
    await uscito;
  }
  clearTimeout(guardia);
}
console.log(`\n${fatti - Math.min(falliti, fatti)}/${fatti} controlli superati, ${falliti} falliti, ${((Date.now() - inizio) / 1000).toFixed(1)} s`);
process.exit(falliti ? 1 : 0);
