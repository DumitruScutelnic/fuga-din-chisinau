# Fuga din Chișinău

Runner satirico per browser: un eroe in carrozzina, sacchi di rubli da raccogliere, buche, auto spericolate, blogger a pagamento e un filobus sovietico arrugginito (linea 4) alle calcagna. Con 10 sacchi si arriva al livello 2, a Natale.

I testi del gioco sono in rumeno. Personaggi e situazioni sono inventati.

**Gioca:** <https://dumitruscutelnic.github.io/fuga-din-chisinau/>

## Due versioni

| Versione | Pagina | Come si presenta |
|---|---|---|
| 3D (principale) | `index.html` | Visuale da dietro su tre corsie, specchietto retrovisore. Telefono in verticale o in orizzontale |
| 2D | `2d.html` | Corsa di lato. Telefono in orizzontale |

Dal menu di ciascuna si passa all'altra. Dopo l'avvio parte una breve intro: un tocco la salta. "Riprova" riporta subito in corsa.

## Comandi 3D

| Azione | Telefono | Tastiera |
|---|---|---|
| Cambio corsia | Tasti ◀ ▶ o swipe a destra e sinistra | Frecce destra e sinistra, oppure A e D |
| Salto | Tasto salto, tocco o swipe in su | Spazio, freccia su o W |
| Salto più alto | Ancora salto mentre sei in aria | Ancora salto mentre sei in aria |
| Scatto | Tasto scatto o swipe in giù | Freccia giù o S |
| Muto | Tasto con l'altoparlante | M |

## Comandi 2D

| Azione | Telefono | Tastiera |
|---|---|---|
| Salto | Tasto salto o tocco | Spazio o freccia su |
| Salto più alto | Secondo tocco in aria | Spazio di nuovo in aria |
| Scatto | Tasto scatto o swipe in giù | Freccia giù |

Per provare subito il Natale aggiungi `?livello=2` all'indirizzo.

## A schermo intero sul telefono

- **Android e iPad:** il gioco va a schermo intero quando premi Start; il tasto con le quattro frecce entra ed esce.
- **iPhone:** tocca "Ecran complet" nel menu e segui i tre passi (Partajare, poi "Adaugă la ecranul principal"). Apri il gioco dalla nuova icona.

Quando passa un'auto si sente una voce in rumeno. Se manca la registrazione (`assets/voce-masina.m4a`) la legge il telefono, solo se ha una voce rumena.

## Prova in locale

Serve un server: la versione 3D non parte aprendo il file con un doppio clic.

### Sul computer

Dalla cartella del progetto:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Poi apri <http://127.0.0.1:8000>. Il server risponde solo a questo computer.

### Dal telefono

Un server aperto alla rete mostra a chiunque tutto quello che c'è nella cartella. Servi quindi una copia con i soli file del gioco (se il server per il computer è acceso, fermalo prima):

```sh
copia="$(mktemp -d)"
cp -R index.html 2d.html assets "$copia"/
python3 -m http.server 8000 --directory "$copia"
```

1. Collega telefono e computer alla stessa rete Wi-Fi.
2. Trova l'indirizzo IP del computer (su macOS: `ipconfig getifaddr en0`; su Linux: `hostname -I`; su Windows: `ipconfig`).
3. Sul telefono apri `http://INDIRIZZO-IP:8000`, per esempio `http://192.168.1.20:8000`.

Spegni il server con Ctrl+C. Dopo una modifica ai file rifai la copia.

L'audio parte dal primo tocco. Su iPhone il gioco chiede di suonare anche con l'interruttore su silenzioso; se non senti nulla, alza il volume multimediale o usa il tasto con l'altoparlante.

## Collaudo

Servono Google Chrome e Node 22 o più recente, nessun pacchetto da installare. Con il server acceso:

```sh
node strumenti/collauda.mjs          # tutte e due le versioni
node strumenti/collauda.mjs 3d       # solo la 3D
node strumenti/collauda.mjs 2d       # solo la 2D
```

Esce con 1 se un controllo fallisce. Variabili facoltative:

| Variabile | A cosa serve |
|---|---|
| `CHROME` | Percorso dell'eseguibile di Chrome, se non è quello standard |
| `URL_GIOCO` | Indirizzo del gioco (predefinito `http://127.0.0.1:8000/`) |
| `SCATTI` | Cartella in cui salvare le schermate |

## Tecnica

HTML5 e JavaScript puro, nessuna build. La 2D usa Canvas; la 3D usa [Three.js](https://threejs.org/), incluso in `assets/three/` e distribuito con licenza MIT (vedi [`assets/three/LICENSE`](assets/three/LICENSE)). I suoni sono generati al momento con Web Audio API.
