// Point d'entrée : scènes (début, jeu, parole, pause, fin), boucle à pas fixe, réglages, branchement des modules.
// Tranche jouable V6.0, étapes 1 à 5 : 4 salles puis le Refus ; frapper monte la jauge, chanter la baisse.
//   - la simulation vit dans game.js (sans écran, sans son) : ici on lit les commandes, on la fait avancer, on traduit ses évènements en sons et en effets ;
//   - les textes du Hibou, du Refus et de la mort sont ceux de la V5.5, mot pour mot.
import { STEP, SING_HEAL, ROOM_HEAL, FLEE_UP, PHASES, PLAY_B, DEFAULTS, RANGES } from './config.js';
import { ROOMS } from '../data/rooms.js';
import { ARCANES } from '../data/arcanes.js';
import { beep, notes, startSong, stopSong, setMuted, isMuted, audioStats } from './audio.js';
import { initInput, bindTouch, poll, move, take, held, takePick, takeCycle, pushPick, clearEvents, setUiOnly, setClickFilter } from './input.js';
import { makeGame, stepGame, targetOf } from './game.js';
import { CHANTS, hzOf, fmtHz, fmtArc } from './magic.js';
import { loadSave, writeSave, wipeSave, recordRun } from './progress.js';
import { makeView, pushToast, floatText, burst, stepView, stepToasts } from './view.js';
import { render, fmtTime, CELL_X0, CELL_W, CELL_GAP, CELL_Y, CELL_H } from './render.js';
import { ROWS, byId, setOverlay, buildPanel, syncPanel, copyText, tuneValue } from './ui.js';

const qs = location.search;
const TEST = /[?&]test(=|&|$)/.test(qs);                    // ?test : expose window.__cps pour les tests automatiques
const MANUAL = TEST && !/[?&]test=live/.test(qs);           // ?test : la simulation n'avance que par tick() ; ?test=live : temps réel
const seedM = /[?&]seed=(\d+)/.exec(qs);
const SEED = seedM ? Number(seedM[1]) : null;               // ?seed=N : même graine, même partie
const roomM = /[?&]room=([1-5])/.exec(qs);
const START_ROOM = roomM ? Number(roomM[1]) - 1 : 0;        // ?room=N : commencer à la salle N (5 = le Refus), pour essayer sans refaire le chemin
const REDUCED = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const INSTANT = REDUCED || TEST;                            // paroles affichées d'un coup (mouvement réduit, tests)
const LS_TUNE = 'cps_v6_tune2', LS_MUTE = 'cps_v6_mute';    // tune2 : les réglages de la tranche 1-2 n'ont plus le même sens
const N_ROOMS = ROOMS.length;

// Textes de la V5.5 (fonction boss), mot pour mot. Les lignes de butin qui n'ont pas d'objet dans cette tranche (lucidité, XP, plume) ne sont pas reprises.
const BOSS_PAGES = [
  "■ BOSS ACTIF DÉTECTÉ\nNOM : LE REFUS\nATK : élevée\nATTRACTION : aucune\nARCANE 02 · BETH, la maison\nFRÉQUENCE : 711,67 Hz\n\nL'air froid touche une peau neuve, et la peau refuse.\nIl ne charge pas. Il ne parle pas. Il refuse.",
  "Tu peux frapper. Tu peux fuir.\nMais tu es un chantonnier, et les chantonniers ont une autre option.",
];
const WIN_PAGES = [
  "Tu ne l'as pas battu.\nTu as chanté cinq souvenirs, et il a cessé de refuser.\nTu sors. Le monde existe.",
  "Le Refus replie ses ailes. Il ne disparaît pas : il devient un passage.\n\nLOOT DE ZONE :\n— Arcane 02 : L'Air Froid sur la Peau Neuve",
];

// ── stockage local : jamais bloquant (navigation privée, stockage refusé…) ──
function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* le jeu marche sans */ } }
const store = { get: lsGet, set: lsSet };

function clampTune(k, v) {
  const r = RANGES[k];
  v = Number(v);
  if (!isFinite(v)) return DEFAULTS[k];
  v = Math.min(r[1], Math.max(r[0], v));
  return Number((Math.round((v - r[0]) / r[2]) * r[2] + r[0]).toFixed(4));
}

function loadTune() {
  const t = Object.assign({}, DEFAULTS);
  if (REDUCED) t.shake = 0;                                  // mouvement réduit : pas de secousses tant que le joueur ne les rallume pas
  const raw = lsGet(LS_TUNE);
  if (raw) {
    try {
      const o = JSON.parse(raw);
      for (const k in DEFAULTS) { if (o && k in o) t[k] = clampTune(k, o[k]); }
    } catch (e) { /* réglages illisibles : valeurs d'origine */ }
  }
  if (TEST) t.hitstop = 0;                                   // en test, un pas de simulation = un pas à l'écran
  return t;
}

const tune = loadTune();
const save = loadSave(store);
const view = makeView();
view.rm = REDUCED;
let g = makeGame(tune, SEED !== null ? SEED : 1, ROOMS, START_ROOM);   // décor derrière le menu de départ
g.evs.length = 0;
const canvas = byId('game');
const c2d = canvas.getContext('2d');
setMuted(lsGet(LS_MUTE) === '1');

let scene = 'start';        // start | play | say | pause | dead | won
let panelOpen = false;      // le panneau de réglages se pose par-dessus n'importe quelle scène
let deadT = 0;              // temps passé sur un écran de fin : un appui trop rapide ne relance pas la partie
let last = null;            // résultat de la dernière expédition (pour les tests et les écrans de fin)

function saveTune() { lsSet(LS_TUNE, JSON.stringify(tune)); }
function announce(s) {                                      // lecteur d'écran : région polie ; chaque annonce est un nouvel élément, donc aucune n'écrase la précédente
  const box = byId('live'), d = document.createElement('div');
  d.textContent = s; box.append(d);
  while (box.children.length > 4) box.firstElementChild.remove();
}
function toast(s, col, life) { pushToast(view, s, col, life); announce(s); }

// ── scènes et couches d'interface ──
function startText() {
  if (!save.runs && !save.best.time) return 'ARCANES OUVERTS ' + save.arcanes.length + '/91';
  return 'ARCANES OUVERTS ' + save.arcanes.length + '/91 · MEILLEURE EXPÉDITION : SALLE ' + Math.max(1, save.best.rooms) + '/' + N_ROOMS + ' · ' + fmtTime(save.best.time);
}

function syncUi() {
  document.body.dataset.scene = scene;
  setOverlay('ovStart', scene === 'start');
  setOverlay('ovSay', scene === 'say');
  setOverlay('ovPause', scene === 'pause');
  setOverlay('ovDead', scene === 'dead');
  setOverlay('ovWon', scene === 'won');
  setOverlay('panel', panelOpen);
  if (scene === 'start') byId('startSave').textContent = startText();
  // Sur les menus, les touches de jeu redeviennent des touches normales (Espace active le bouton, les flèches règlent les curseurs).
  setUiOnly(panelOpen || scene !== 'play');
}

function focusFor() {
  const ids = { start: 'btnStart', say: 'btnSayNext', pause: 'btnResume', dead: 'btnRestart', won: 'btnAgain' };
  const id = panelOpen ? 'btnClose' : ids[scene];
  const el = id ? byId(id) : null;
  if (el) { try { el.focus({ preventScroll: true }); } catch (e) { /* sans focus : la souris marche */ } }
  else if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
}

function setScene(s) { scene = s; syncUi(); focusFor(); }

// Un chant en cours ne survit pas à une interruption (pause, paroles) : on le coupe proprement.
function dropSong() {
  g.p.singing = false; g.p.singT = 0;
  stopSong();
}

function startRun() {
  const seed = SEED !== null ? SEED : (Math.random() * 4294967296) >>> 0;
  g = makeGame(tune, seed, ROOMS, START_ROOM);
  view.seen = {}; view.shake = view.flash = 0; view.freeze = 0; view.endT = 0;
  view.toasts.length = view.parts.length = view.floats.length = 0;
  last = null; panelOpen = false; deadT = 0;
  stopSong();
  clearEvents();
  setScene('play');
  handleEvents();                                              // l'évènement « room » du départ : conseils, ou paroles du Refus si ?room=5
}

function pause() { if (scene === 'play') { dropSong(); setScene('pause'); } }
function resume() { if (scene === 'pause' && !panelOpen) { clearEvents(); setScene('play'); } }

function openPanel() {
  if (panelOpen) return;
  if (scene === 'play') { dropSong(); scene = 'pause'; }       // le jeu s'arrête derrière le panneau
  panelOpen = true;
  syncPanel(ROWS, tune);
  byId('copyMsg').textContent = '';
  byId('copybox').hidden = true;
  byId('btnWipe').textContent = 'EFFACER LA SAUVEGARDE';
  syncUi(); focusFor();
}

function closePanel() {
  if (!panelOpen) return;
  panelOpen = false;
  syncUi(); focusFor();
}

function toggleMute() {
  setMuted(!isMuted());
  lsSet(LS_MUTE, isMuted() ? '1' : '0');
  toast(isMuted() ? 'SON COUPÉ' : 'SON ACTIVÉ', '#ffcf30', 1.4);
}

function toggleFull() {
  try {
    if (document.fullscreenElement) { const a = document.exitFullscreen(); if (a && a.catch) a.catch(() => {}); }
    else if (document.documentElement.requestFullscreen) { const b = document.documentElement.requestFullscreen(); if (b && b.catch) b.catch(() => {}); }
  } catch (e) { /* plein écran refusé par le navigateur */ }
}

function tuneText() {
  const lines = ['Cookus Pokus S · V6.0 · réglages du test · build ' + byId('build').textContent];
  for (const [k, label, unit] of ROWS) {
    if (k === '#') { lines.push('— ' + label + ' —'); continue; }
    lines.push(label + ' : ' + tuneValue(k, unit, tune[k]));
  }
  lines.push(JSON.stringify(tune));
  return lines.join('\n');
}

// ── les paroles du Hibou (V5.5 : fonction say) : boîte en bas, texte machine à écrire, un appui passe à la suite ──
let sayPages = [], sayI = 0, sayDone = null, sayIv = 0, sayTyping = false;

function sayShow() {
  clearInterval(sayIv);
  const t = sayPages[sayI], el = byId('sayText');
  byId('sayFull').textContent = t;
  if (INSTANT) { el.textContent = t; sayTyping = false; return; }
  let i = 0;
  el.textContent = ''; sayTyping = true;
  sayIv = setInterval(() => {
    el.textContent = t.slice(0, ++i);
    if (i % 3 === 0) beep(520, 0.02);
    if (i >= t.length) { clearInterval(sayIv); sayTyping = false; }
  }, 22);
}

function say(pages, done) {
  dropSong();
  sayPages = pages; sayI = 0; sayDone = done;
  setScene('say');
  sayShow();
}

function sayAdvance() {
  if (scene !== 'say') return;
  if (sayTyping) {                                             // un appui pendant la frappe : tout le texte d'un coup
    clearInterval(sayIv); sayTyping = false;
    byId('sayText').textContent = sayPages[sayI];
    return;
  }
  if (sayI < sayPages.length - 1) { sayI++; sayShow(); focusFor(); return; }
  clearInterval(sayIv);
  const d = sayDone; sayDone = null;
  if (d) d();
}

// ── ce que la simulation raconte : sons, effets, messages ──
function arcName(n) { const a = ARCANES[n]; return a && a.t ? ' · ' + a.t : ''; }
function fmtHeal(x) { return String(Math.round(x * 10) / 10).replace('.', ','); }

function onRoom(e) {
  stopSong();
  view.parts.length = view.floats.length = 0;
  if (e.boss) {
    beep(110, 0.4, 'sawtooth');                                // V5.5 : le début du combat du Refus
    say(BOSS_PAGES, () => { clearEvents(); setScene('play'); });
    return;
  }
  beep(330, 0.06);
  announce('SALLE ' + (e.i + 1) + ' SUR ' + N_ROOMS);
  if (!view.seen.start && save.runs < 3) {                     // consignes de commande : au début de chaque expédition, pour les trois premières
    view.seen.start = 1;
    toast("CHANTE LE NUMÉRO LE PLUS PROCHE DE LA CIBLE", '#ffcf30', 6);
    toast('LA BARRE VERTE MONTRE LE BON CHANT', '#4cd04c', 6);
  }
}

function handleEvents() {
  const evs = g.evs, p = g.p;
  for (let i = 0; i < evs.length; i++) {
    const e = evs[i];
    switch (e.t) {
      case 'room': onRoom(e); break;
      case 'singStart': startSong(e.k, tune.singTime); break;
      case 'singDone':
        if (e.acc > 0) { notes([[880, 0], [1175, 0.08]]); floatText(view, p.x, p.y - 12, '+' + fmtHeal(SING_HEAL * e.acc) + ' PV', '#4cd04c'); }
        else { beep(110, 0.1, 'sawtooth'); floatText(view, p.x, p.y - 12, 'SANS ACCORD', '#8b86a0'); }
        break;
      case 'singCancel': stopSong(); break;
      case 'dash': beep(440, 0.05); burst(view, p.x, p.y, '#ffcf30', 5, 60, 0.25); break;
      case 'shot': beep(200, 0.05, 'sawtooth'); break;           // V5.5 : le bip d'ATTAQUER, raccourci pour le tir rapide
      case 'hitBoss':
        beep(130, 0.07, 'sawtooth');
        burst(view, e.x, e.y, '#ff3b1f', 6, 70, 0.3);
        floatText(view, e.x, e.y - 8, '+' + tune.strikeUp, '#ff3b1f');
        if (!view.seen.hitBoss) { view.seen.hitBoss = 1; toast('Tu frappes. Le Refus ne recule pas.', '#ff7a5a'); toast("Il s'épaissit.", '#ff7a5a'); }
        break;
      case 'hitEm':
        beep(150, 0.05, 'sawtooth');
        burst(view, e.x, e.y, '#ffffff', 5, 60, 0.25);
        floatText(view, e.x, e.y - 8, '+' + tune.strikeUp, '#ff3b1f');
        if (!view.seen.hitEm) { view.seen.hitEm = 1; toast('FRAPPER FAIT MONTER LE REFUS', '#ff7a5a'); }
        break;
      case 'kill':
        beep(90, 0.15, 'sawtooth');
        burst(view, e.x, e.y, '#8b86a0', 14, 90, 0.5, 120);
        if (!view.seen.kill) { view.seen.kill = 1; toast("DÉTRUIT : SON ARCANE RESTE FERMÉ", '#8b86a0'); }
        break;
      case 'calm':
        notes([[660, 0], [880, 0.09], [1320, 0.18]]);
        burst(view, e.x, e.y, '#9fe8ff', 18, 80, 0.7);
        floatText(view, e.x, e.y - 14, 'ARC ' + fmtArc(e.arc), '#9fe8ff', 1.4);
        toast('APAISÉ · ARCANE ' + fmtArc(e.arc) + ' OUVERT' + arcName(e.arc), '#9fe8ff');
        break;
      case 'hurt':
        beep(110, 0.16, 'sawtooth');
        burst(view, p.x, p.y, '#ff3b1f', 10, 90, 0.4);
        floatText(view, p.x, p.y - 12, '-2', '#ff3b1f');
        if (tune.shake) { view.shake = 0.18; view.flash = 0.25; view.flashCol = '#ff3b1f'; }
        view.freeze = Math.round(tune.hitstop / (1000 * STEP));
        break;
      case 'frag':
        beep(990, 0.08);
        burst(view, e.x, e.y, '#ffcf30', 8, 50, 0.4);
        floatText(view, e.x, e.y - 8, '+1', '#ffcf30');
        break;
      case 'resolved':
        notes([[523, 0], [659, 0.09], [784, 0.18], [1047, 0.27]]);
        toast('SALLE APAISÉE · +' + ROOM_HEAL + ' PV · SORTIE EN HAUT', '#4cd04c', 3.2);
        break;
      case 'flee':
        beep(150, 0.2, 'sawtooth');                            // V5.5 : le bip de FUIR et son texte
        toast('Tu ne peux pas fuir un refus.', '#ff7a5a');
        toast('REFUS +' + FLEE_UP, '#ff7a5a');
        if (tune.shake) view.shake = 0.2;
        break;
      case 'phase':
        notes([[392, 0], [330, 0.08], [262, 0.16]], 'sawtooth');
        toast('PHASE ' + (e.ph + 1) + '/' + PHASES + ' · ARC ' + fmtArc(e.arc) + ' · ' + fmtHz(hzOf(e.arc)) + ' HZ', '#ffcf30', 3);
        if (tune.shake) view.shake = 0.15;
        break;
      case 'won':
        stopSong();
        notes([[523, 0], [659, 0.1], [784, 0.2], [1047, 0.3], [1319, 0.45]]);
        burst(view, g.boss.x, g.boss.y, '#ffcf30', 40, 120, 1.1);
        burst(view, g.boss.x, g.boss.y, '#ffffff', 24, 80, 1.1);
        view.endT = 0;
        break;
      case 'dead':
        stopSong();
        beep(70, 0.5, 'sawtooth');                             // V5.5 : le bip de la mort
        burst(view, p.x, p.y, '#ff3b1f', 30, 110, 0.9, 80);
        burst(view, p.x, p.y, '#ffcf30', 16, 80, 0.9, 80);
        if (tune.shake) { view.shake = 0.4; view.flash = 0.35; view.flashCol = '#ff3b1f'; }
        view.endT = 0;
        break;
      default: break;
    }
  }
  evs.length = 0;
}

// ── fin d'expédition : sauvegarde, puis l'écran de fin ──
function arcLines(r) {
  const lines = [];
  if (r.newArcs.length) lines.push('ARCANES OUVERTS : ' + r.newArcs.map(n => fmtArc(n) + arcName(n)).join(' · '));
  else lines.push(g.arcs.length ? 'AUCUN NOUVEL ARCANE' : 'AUCUN ARCANE OUVERT');
  lines.push('TAROT : ' + save.arcanes.length + '/91');
  return lines.join('\n');
}

function statLines(won, r) {
  const n = g.n;
  const head = (won ? 'LE REFUS APAISÉ' : 'SALLE ' + (g.ri + 1) + '/' + N_ROOMS) + ' · TEMPS ' + fmtTime(g.t)
    + (won ? (r.newBestWin ? ' · NOUVEAU RECORD' : '') : (r.newBestTime || r.newBestRooms ? ' · NOUVEAU RECORD' : ''));
  const more = 'APAISÉS ' + n.calmed + ' · DÉTRUITS ' + n.kills + ' · FRAGMENTS ' + n.frags + ' · CHANTS ' + n.songs;
  return { head, more };
}

function finishRun() {
  const won = g.over === 'won';
  const r = recordRun(save, { time: g.t, rooms: g.ri + 1, arcs: g.arcs, frags: g.n.frags, won });
  writeSave(store, save);
  const s = statLines(won, r);
  const who = won ? 'won' : 'dead';
  byId(who + 'Stats').textContent = s.head;
  byId(who + 'More').textContent = s.more;
  byId(who + 'Arcs').textContent = arcLines(r);
  last = { won, newArcs: r.newArcs.slice(), time: g.t, room: g.ri + 1, head: s.head, more: s.more };
  deadT = 0;
  if (won) say(WIN_PAGES, () => { deadT = 0; setScene('won'); });
  else setScene('dead');
}

// ── un pas de simulation ──
function step(dt) {
  const mv = move(), before = g.p.chant;
  stepGame(g, {
    mx: mv.x, my: mv.y, dash: take('dash'),
    strike: take('strike'), strikeHeld: held('strike'),
    sing: take('sing'), singHeld: held('sing'),
    pick: takePick(), cyc: takeCycle(),
  }, dt);
  handleEvents();
  if (g.p.chant !== before && !tune.autoChant && !g.over) {
    const k = g.p.chant;
    toast('« ' + CHANTS[k].name + ' » · ARC ' + fmtArc(CHANTS[k].arc), '#f4ead0', 1.6);
  }
}

function uiEvents() {
  if (take('full')) toggleFull();
  if (take('mute')) toggleMute();
  if (take('settings')) { if (panelOpen) closePanel(); else openPanel(); }
  if (take('pause')) {
    if (panelOpen) closePanel();
    else if (scene === 'play') pause();
    else if (scene === 'pause') resume();
  }
  if (take('ok') && scene === 'say' && !panelOpen) sayAdvance();     // A de la manette passe les paroles
  while (take('ok')) { /* seul le Hibou s'en sert */ }
  if (scene === 'dead' || scene === 'won') {
    deadT += STEP;
    if (deadT < 0.7) { while (take('any')) { /* trop tôt : on jette */ } }
    else if (take('any') && !panelOpen) startRun();            // n'importe quelle touche relance, comme en V5.5
  } else {
    while (take('any')) { /* seuls les écrans de fin s'en servent */ }
  }
}

function frameStep() {
  poll();
  uiEvents();
  if (scene !== 'play') { stepToasts(view, STEP); return; }
  if (view.freeze > 0) { view.freeze--; return; }              // arrêt sur image : tout se fige un instant quand Marc est touché
  stepView(view, STEP);
  if (g.over) {
    view.endT += STEP;                                         // la mort ou la victoire se laisse voir avant l'écran de fin
    if (view.endT >= (g.over === 'dead' ? 0.9 : 1.1)) finishRun();
    return;
  }
  step(STEP);
}

function draw(now) { render(c2d, g, view, now); }

// ── boucle : pas fixe de 1/60 s, dessin à chaque image ──
let lastTs = 0, acc = 0;
function loop(ts) {
  requestAnimationFrame(loop);
  const now = ts / 1000;
  let dt = now - lastTs; lastTs = now;
  if (!(dt > 0)) dt = 0;
  if (dt > 0.1) dt = 0.1;                                      // onglet réveillé : pas de rattrapage géant
  if (!MANUAL) { acc += dt; while (acc >= STEP) { frameStep(); acc -= STEP; } }
  draw(now);
}

// Mise à l'échelle : pixels entiers de l'écran quand la perte reste faible (netteté), sinon plein cadre.
function fit() {
  const dpr = window.devicePixelRatio || 1;
  const s0 = Math.min(innerWidth * dpr / 384, innerHeight * dpr / 216);
  const k = Math.floor(s0);
  const s = k >= 1 && k / s0 >= 0.88 ? k : s0;
  canvas.style.width = (Math.floor(384 * s) / dpr) + 'px';
  canvas.style.height = (Math.floor(216 * s) / dpr) + 'px';
  // les boutons tactiles se posent juste au-dessus du HUD du canevas (qui n'est pas au bord de l'écran quand l'écran n'est pas en 16:9)
  const r = canvas.getBoundingClientRect();
  if (r.height) document.documentElement.style.setProperty('--hudb', Math.max(0, Math.round(innerHeight - (r.top + r.height * PLAY_B / 216) + 8)) + 'px');
}

// Quelle case de chant est sous le pointeur ? (-1 : aucune). Les coordonnées de l'écran sont ramenées au monde 384 x 216.
function cellAt(e) {
  const r = canvas.getBoundingClientRect();
  if (!r.width || !r.height) return -1;
  const x = (e.clientX - r.left) / r.width * 384, y = (e.clientY - r.top) / r.height * 216;
  if (y < CELL_Y || y >= CELL_Y + CELL_H) return -1;
  const k = Math.floor((x - CELL_X0) / (CELL_W + CELL_GAP));
  if (k < 0 || k >= CHANTS.length) return -1;
  const x0 = CELL_X0 + k * (CELL_W + CELL_GAP);
  return x >= x0 && x < x0 + CELL_W ? k : -1;
}

function boot() {
  initInput();
  setClickFilter(e => cellAt(e) >= 0);                         // un clic sur une case de chant ne tire pas
  bindTouch({ zone: byId('zone'), base: byId('stickBase'), thumb: byId('stickThumb'), dash: byId('btnDash'), strike: byId('btnStrike'), sing: byId('btnSing'), next: byId('btnNext') });
  if (window.matchMedia && matchMedia('(pointer: coarse)').matches) document.documentElement.classList.add('touch');

  buildPanel(ROWS, RANGES, tune, {
    change: (k, v) => { tune[k] = clampTune(k, v); saveTune(); syncPanel(ROWS, tune); },
  });
  byId('btnStart').onclick = startRun;
  byId('btnRestart').onclick = () => { if (scene === 'dead') startRun(); };
  byId('btnAgain').onclick = () => { if (scene === 'won') startRun(); };
  byId('btnResume').onclick = resume;
  byId('btnSet2').onclick = openPanel;
  byId('btnClose').onclick = closePanel;
  byId('ovSay').onclick = sayAdvance;                          // un clic n'importe où (le bouton compris) passe à la suite
  byId('btnReset').onclick = () => { Object.assign(tune, DEFAULTS); if (REDUCED) tune.shake = 0; saveTune(); syncPanel(ROWS, tune); };
  byId('btnCopy').onclick = async () => {
    const ok = await copyText(tuneText());
    byId('copyMsg').textContent = ok ? 'COPIÉ.' : 'SÉLECTIONNE LE TEXTE CI-DESSOUS ET COPIE-LE.';
  };
  let wipeArm = -1e9;                                          // effacer demande deux clics rapprochés (le premier arme, le second dans les 3 s efface)
  byId('btnWipe').onclick = e => {
    const now = performance.now();
    if (now - wipeArm > 3000) { wipeArm = now; e.currentTarget.textContent = 'SÛR ? CLIQUE ENCORE'; return; }
    wipeArm = -1e9;
    Object.assign(save, wipeSave(store));
    e.currentTarget.textContent = 'SAUVEGARDE EFFACÉE';
    syncUi();
  };
  byId('pauseBtn').onclick = e => {
    e.currentTarget.blur();
    if (panelOpen) return;
    if (scene === 'play') pause(); else if (scene === 'pause') resume();
  };
  byId('gear').onclick = e => { e.currentTarget.blur(); if (panelOpen) closePanel(); else openPanel(); };
  canvas.addEventListener('pointerdown', e => {                // clic de souris sur une case : choisit ce chant
    if (e.pointerType !== 'mouse' || e.button !== 0 || scene !== 'play') return;
    const k = cellAt(e);
    if (k >= 0) pushPick(k);
  });

  addEventListener('resize', fit);
  addEventListener('orientationchange', fit);
  addEventListener('blur', () => { if (scene === 'play') pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && scene === 'play') pause(); });

  fit();
  syncUi(); focusFor();
  requestAnimationFrame(loop);
}

if (TEST) {
  // Prises pour les tests automatiques (tests/). Absentes du jeu normal.
  window.__cps = {
    state() {
      const p = g.p, tg = targetOf(g);
      return {
        scene, panelOpen, muted: isMuted(), tune: Object.assign({}, tune), save: JSON.parse(JSON.stringify(save)), last,
        t: g.t, room: g.ri, roomT: g.roomT, lvl: g.lvl, resolved: g.resolved, over: g.over, refus: g.refus,
        phase: g.boss ? g.boss.phase : null, bossArc: g.boss ? g.boss.arc : null,
        hp: p.hp, x: p.x, y: p.y, fx: p.fx, fy: p.fy, dashCd: p.dashCd, dashN: p.dashN, dashing: p.dashing, inv: p.inv,
        chant: p.chant, singing: p.singing, singT: p.singT, acc: p.acc,
        target: tg ? { arc: tg.arc, x: tg.x, y: tg.y } : null,
        em: g.em.map(e => ({ k: e.k, x: e.x, y: e.y, arc: e.arc, state: e.state, calm: e.calm, hp: e.hp })),
        frag: g.frag.map(f => ({ x: f.x, y: f.y, got: f.got })),
        proj: g.proj.length, shots: g.shots.length, arcs: g.arcs.slice(), n: Object.assign({}, g.n),
        pt: g.sp ? g.sp.pt : null, toasts: view.toasts.map(o => o.s), freeze: view.freeze, parts: view.parts.length,
        say: scene === 'say' ? { i: sayI, n: sayPages.length, typing: sayTyping, text: sayPages[sayI] } : null,
        exit: g.room.exit, shake: view.shake, flash: view.flash, endT: view.endT, rm: !!view.rm, sound: Object.assign({}, audioStats),
        live: byId('live').lastElementChild ? byId('live').lastElementChild.textContent : '', liveAll: [...byId('live').children].map(e => e.textContent), ri: g.ri, seen: Object.assign({}, view.seen),
      };
    },
    projectiles() { return g.proj.map(b => ({ k: b.k, x: b.x, y: b.y, vx: b.vx, vy: b.vy, w: b.w, h: b.h })); },
    tick(n = 1) { for (let i = 0; i < n; i++) frameStep(); draw(performance.now() / 1000); },
    start: startRun,
    setTune(k, v) { tune[k] = clampTune(k, v); saveTune(); syncPanel(ROWS, tune); },
    setPlayer(x, y) { g.p.x = x; g.p.y = y; },
    setHp(v) { g.p.hp = v; },
    setRefus(v) { g.refus = v; },
    addProj(b) { g.proj.push(Object.assign({ x: 0, y: 0, vx: 0, vy: 0, w: 6, h: 6, c: '#ffffff', k: 'test' }, b)); },
    clearProj() { g.proj.length = 0; },
    quiet(on) { tune.noFire = on ? 1 : 0; if (on) g.proj.length = 0; },     // plus aucun tir (les tests de déplacement n'ont pas à subir les ennemis)
    sayAdvance,
    wipe() { Object.assign(save, wipeSave(store)); },
  };
}

boot();
