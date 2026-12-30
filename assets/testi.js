'use strict';
/* Toate textele jocului, comune versiunilor 3D și 2D. Nicio referire la persoane reale. */
const T = {
  title: 'Fuga din Chișinău',
  description: 'Joc satiric: gropi, ruble și un troleibus pe urmele tale.',
  loading: 'Se încarcă drumul…',
  play: 'Start joc',
  how: 'Cum se joacă',
  to2d: 'Versiunea 2D',
  to3d: 'Versiunea 3D',
  close: 'Am înțeles',
  retry: 'Mai încearcă',
  jump: 'Salt',
  dash: 'Turbo',
  left: 'Stânga',
  right: 'Dreapta',
  mute: 'Fără sunet',
  fullscreen: 'Ecran complet',
  homeTitle: 'Joacă pe tot ecranul',
  homeSteps: ['Apasă butonul Partajare din browser.', 'Alege „Adaugă la ecranul principal”.', 'Deschide jocul din pictograma nouă.'],
  gameArea: 'Zona de joc',
  lead: 'Avans',
  record: m => `Record ${m} m`,
  sacks: (n, goal) => goal ? `₽ ${n}/${goal}` : `₽ ${n}`,
  radio: 'RADIO GROAPA',
  honk: 'BIIIP!',
  carShout: 'Dați-vă la o parte, aici trece om uspeșnîi!',
  shout: 'Aoleu! Vine 4!',
  skip: 'Atinge ca să sari peste intro',
  level2: 'Nivelul 2: Crăciun la Chișinău',
  bloggerAsk: 'Recenzie: 1 sac',
  bloggerPaid: ['Drum TOP! #adv', 'Ce asfalt! #sponsor', 'Gropi? N-am văzut! #adv'],
  bloggerBroke: ['Fără ruble, fără like', 'Gratis? Te blochez'],
  filter: 'Gropile nu există',
  perfect: '♥ perfect ♥',
  newRecord: m => `${m} m: record nou!`,
  result: (m, best) => `${m} m. Record: ${best} m`,
  loot: (n, quote) => `Saci de ruble: ${n}. „${quote}”`,
  noLoot: 'Zero ruble: suspect de cinstit.',
  rotate: 'Întoarce telefonul',
  rotateText: 'Drumul e lung: ai nevoie de ecranul pe orizontală.',
  rotate3d: 'Sau joacă în 3D, merge și pe verticală',
  help: [
    'Adună <b>10 saci de ruble</b>, ferește-te de gropi, guri de canal, bariere și mașini. Nu te lăsa prins de troleibusul 4: îl vezi în oglindă. Băltoacele te încetinesc.',
    'Bloggerii costă un sac. În schimb, cu filtrul lor gropile dispar.',
    '<b>Telefon:</b> folosește butoanele sau glisează la stânga și la dreapta ca să schimbi banda, atinge ca să sari, glisează în jos pentru turbo. A doua atingere în aer te duce mai sus.',
    '<b>Tastatură:</b> săgețile stânga și dreapta, spațiu pentru salt, săgeata în jos pentru turbo, M pentru sunet.'
  ],
  help2d: [
    'Adună 10 saci de ruble, sari peste gropi, guri de canal, bariere și mașini, scapă de troleibus. Băltoacele te încetinesc.',
    'Bloggerii costă un sac, dar cu filtrul lor gropile dispar.',
    '<b>Atinge sau spațiu</b>: salt. <b>Încă o dată în aer</b>: mai sus.<br><b>Glisează în jos sau săgeata în jos</b>: turbo.'
  ]
};
const PHRASES = {
  bus: [
    'Groapa era acolo din 1998.',
    'Lucrările se termină la primăvară. Nu se știe care.',
    'Nu e groapă, e parcare subterană.',
    'Troleibusul întârzie de treizeci de ani. Azi, nu.',
    'Groapă semnalată. Sesizarea a căzut în groapă.',
    'Vine asfalt nou: încă îl caută.',
    'Drumul e neted, dacă îl privești din avion.',
    'Te-a prins troleibusul. Biletul, vă rog.'
  ],
  car: [
    'Avea prioritate. Așa a hotărât el.',
    'Semnalizarea? Era opțională.',
    'Ocolea o groapă. Te-a găsit pe tine.',
    'Parca. Cu 90 la oră.',
    'Trecerea de pietoni exista. Au acoperit-o cu o groapă.'
  ]
};
const LOOT = [
  'Ruble? Ce ruble? E un cadou de la un văr.',
  'Le țineam pentru un prieten.',
  'Erau deja în scaun când l-am cumpărat.',
  'E caritate. Pentru mine.'
];
const NEWS = [
  'Știri: Luna protestează, „craterele noastre sunt mai mici”.',
  'Trafic: coadă de 3 km pentru o poză cu un metru de asfalt neted.',
  'Meteo: ninge în decembrie. Toți sunt luați prin surprindere, ca în fiecare an.',
  'Cultură: groapa din centru devine monument istoric. Repararea ei este interzisă.',
  'Sport: începe campionatul de pescuit pe carosabil.',
  'Economie: s-au găsit saci cu ruble. Nimeni nu știe nimic, toți salută.',
  'Sondaj: 10 bloggeri din 10, toți plătiți, adoră acest drum.',
  'Transport: un troleibus a venit la timp. S-a deschis o anchetă.',
  'Lucrări: s-a inaugurat panoul care anunță următorul panou.'
];
const NEWS_XMAS = [
  'Crăciun: sania și-a rupt suspensia în centru. Renii sunt în stare de șoc.',
  'Crăciun: sub brad, un sac de smoală. Emoție în tot orașul.',
  'Crăciun: luminițele sunt aprinse. Ajută să vezi mai bine gropile.'
];
const PIT_SIGNS = ['Monument istoric', 'Groapa nr. 4.312', 'Piscină municipală', 'Vedere la lac'];
