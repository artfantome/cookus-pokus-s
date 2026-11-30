// Point d'entrée : scènes (début, jeu, pause, fin), boucle à pas fixe, réglages, branchement des modules.
// Tranche jouable V6.0, étapes 1-2 : se déplacer, dasher, esquiver les motifs du Refus, mourir, recommencer.
import { W, H, STEP, HIT, INVULN, HURT_HALF, DEFAULTS, RANGES } from './config.js';
import { ROOMS } from '../data/rooms.js';
import { makeRng } from './rng.js';
import { beep, setMuted, isMuted } from './audio.js';
import { initInput, bindTouch, poll, move, take, clearEvents, setUiOnly } from './input.js';
import { makeRoom } from './world.js';
import { makePlayer, stepPlayer } from './player.js';
import { makeSpawner, stepSpawner, stepProjectiles } from './enemies.js';
import { render, fmtTime } from './render.js';
import { ROWS, byId, setOverlay, buildPanel, syncPanel, copyText } from './ui.js';

const qs = location.search;
const TEST = /[?&]test(=|&|$)/.test(qs);                    // ?test : expose window.__cps pour les tests automatiques
const MANUAL = TEST && !/[?&]test=live/.test(qs);           // ?test : la simulation n'avance que par tick() ; ?test=live : temps réel
const seedM = /[?&]seed=(\d+)/.exec(qs);
const SEED = seedM ? Number(seedM[1]) : null;               // ?seed=N : même graine, même partie
const LS_TUNE = 'cps_v6_tune', LS_BEST = 'cps_v6_best', LS_MUTE = 'cps_v6_mute';

// ── stockage local : jamais bloquant (navigation privée, stockage refusé…) ──
function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* le jeu marche sans */ } }

function clampTune(k, v) {
  const r = RANGES[k];
  v = Number(v);
  if (!isFinite(v)) return DEFAULTS[k];
  v = Math.min(r[1], Math.max(r[0], v));
  return Number((Math.round((v - r[0]) / r[2]) * r[2] + r[0]).toFixed(4));
}

function loadTune() {
  const t = Object.assign({}, DEFAULTS);
  const raw = lsGet(LS_TUNE);
  if (raw) {
    try {
      const o = JSON.parse(raw);
      for (const k in DEFAULTS) { if (o && k in o) t[k] = clampTune(k, o[k]); }
    } catch (e) { /* réglages illisibles : valeurs d'origine */ }
  }
  return t;
}

const room = makeRoom(ROOMS[0]);
const tune = loadTune();
const g = {
  room, p: null, proj: [], tune, t: 0, shake: 0, toast: null,
  sp: makeSpawner(makeRng(1)), best: Number(lsGet(LS_BEST)) || 0,
};
const canvas = byId('game');
const ctx = canvas.getContext('2d');
setMuted(lsGet(LS_MUTE) === '1');

let scene = 'start';        // start | play | pause | dead
let panelOpen = false;      // le panneau de réglages se pose par-dessus n'importe quelle scène
let deadT = 0;              // temps passé sur l'écran de fin : un appui trop rapide ne relance pas la partie

function saveTune() { lsSet(LS_TUNE, JSON.stringify(tune)); }

// ── scènes et couches d'interface ──
function syncUi() {
  document.body.dataset.scene = scene;
  setOverlay('ovStart', scene === 'start');
  setOverlay('ovPause', scene === 'pause');
  setOverlay('ovDead', scene === 'dead');
  setOverlay('panel', panelOpen);
  // Sur les menus, les touches de jeu redeviennent des touches normales (Espace active le bouton, les flèches règlent les curseurs).
  setUiOnly(panelOpen || scene === 'start' || scene === 'pause');
}

function focusFor() {
  const id = panelOpen ? 'btnClose' : scene === 'start' ? 'btnStart' : scene === 'pause' ? 'btnResume' : scene === 'dead' ? 'btnRestart' : null;
  const el = id ? byId(id) : null;
  if (el) { try { el.focus({ preventScroll: true }); } catch (e) { /* sans focus : la souris marche */ } }
  else if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
}

function setScene(s) { scene = s; syncUi(); focusFor(); }

function startRun() {
  const rng = makeRng(SEED !== null ? SEED : (Math.random() * 4294967296) >>> 0);
  g.p = makePlayer(g.room);
  g.proj.length = 0;
  g.sp = makeSpawner(rng);
  g.t = 0; g.shake = 0;
  panelOpen = false;
  clearEvents();
  beep(330, 0.06);
  setScene('play');
}

function pause() { if (scene === 'play') setScene('pause'); }
function resume() { if (scene === 'pause' && !panelOpen) { clearEvents(); setScene('play'); } }

function openPanel() {
  if (panelOpen) return;
  if (scene === 'play') scene = 'pause';                    // le jeu s'arrête derrière le panneau
  panelOpen = true;
  syncPanel(ROWS, tune);
  byId('copyMsg').textContent = '';
  byId('copybox').hidden = true;
  syncUi(); focusFor();
}

function closePanel() {
  if (!panelOpen) return;
  panelOpen = false;
  syncUi(); focusFor();
}

function die() {
  const prev = g.best;
  g.p.hp = 0;
  if (g.t > prev) { g.best = g.t; lsSet(LS_BEST, String(g.best)); }
  byId('deadStats').textContent = g.t > prev && prev > 0
    ? 'NOUVEAU RECORD · ' + fmtTime(g.t)
    : 'TEMPS ' + fmtTime(g.t) + ' · MEILLEUR ' + fmtTime(g.best);
  deadT = 0;
  beep(70, 0.5, 'sawtooth');
  setScene('dead');
}

function toggleMute() {
  setMuted(!isMuted());
  lsSet(LS_MUTE, isMuted() ? '1' : '0');
  g.toast = { s: isMuted() ? 'SON COUPÉ' : 'SON ACTIVÉ', t: 1.4 };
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
    const v = k === 'dashInvuln' ? (tune[k] ? 'OUI' : 'NON') : k === 'pattern' && !tune[k] ? 'AUTO' : tune[k] + (unit ? ' ' + unit : '');
    lines.push(label + ' : ' + v);
  }
  lines.push(JSON.stringify(tune));
  return lines.join('\n');
}

// ── un pas de simulation ──
function step(dt) {
  const p = g.p, fx = {};
  while (take('strike')) { /* frapper et chanter arrivent aux étapes 3 et 4 */ }
  while (take('sing')) { /* idem */ }
  stepPlayer(p, g.room, move(), take('dash'), tune, dt, fx);
  if (fx.dash) beep(440, 0.05);
  stepSpawner(g.sp, tune, dt, g.proj);
  stepProjectiles(g.proj, dt);
  g.t += dt;
  if (g.shake > 0) g.shake -= dt;

  // V5.5 : zone de contact du joueur 6 x 6 ; 2 PV par coup ; 1,2 s d'invulnérabilité. Nouveau : le dash esquive (réglable).
  const safe = p.inv > 0 || (p.dashing && tune.dashInvuln);
  if (!safe) {
    for (let i = 0; i < g.proj.length; i++) {
      const b = g.proj[i];
      if (Math.abs(b.x - p.x) < HURT_HALF + b.w / 2 && Math.abs(b.y - p.y) < HURT_HALF + b.h / 2) {
        g.proj.splice(i, 1);
        p.hp -= HIT; p.inv = INVULN; g.shake = 0.18;
        beep(110, 0.16, 'sawtooth');
        break;
      }
    }
  }
  if (p.hp <= 0) die();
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
  if (scene === 'dead') {
    deadT += STEP;
    if (deadT < 0.7) { while (take('any')) { /* trop tôt : on jette */ } }
    else if (take('any') && !panelOpen) startRun();         // n'importe quelle touche relance, comme en V5.5
  } else {
    while (take('any')) { /* seul l'écran de fin s'en sert */ }
  }
}

function frameStep() {
  poll();
  uiEvents();
  if (g.toast) { g.toast.t -= STEP; if (g.toast.t <= 0) g.toast = null; }
  if (scene === 'play') step(STEP);
}

function draw(now) { render(ctx, g, now); }

// ── boucle : pas fixe de 1/60 s, dessin à chaque image ──
let lastTs = 0, acc = 0;
function loop(ts) {
  requestAnimationFrame(loop);
  const now = ts / 1000;
  let dt = now - lastTs; lastTs = now;
  if (!(dt > 0)) dt = 0;
  if (dt > 0.1) dt = 0.1;                                   // onglet réveillé : pas de rattrapage géant
  if (!MANUAL) { acc += dt; while (acc >= STEP) { frameStep(); acc -= STEP; } }
  draw(now);
}

// Mise à l'échelle : pixels entiers de l'écran quand la perte reste faible (netteté), sinon plein cadre.
function fit() {
  const dpr = window.devicePixelRatio || 1;
  const s0 = Math.min(innerWidth * dpr / W, innerHeight * dpr / H);
  const k = Math.floor(s0);
  const s = k >= 1 && k / s0 >= 0.88 ? k : s0;
  canvas.style.width = (Math.floor(W * s) / dpr) + 'px';
  canvas.style.height = (Math.floor(H * s) / dpr) + 'px';
}

function boot() {
  initInput();
  bindTouch({ zone: byId('zone'), base: byId('stickBase'), thumb: byId('stickThumb'), dash: byId('btnDash') });
  if (window.matchMedia && matchMedia('(pointer: coarse)').matches) document.documentElement.classList.add('touch');

  buildPanel(ROWS, RANGES, tune, {
    change: (k, v) => { tune[k] = clampTune(k, v); saveTune(); syncPanel(ROWS, tune); },
  });
  byId('btnStart').onclick = startRun;
  byId('btnRestart').onclick = startRun;
  byId('btnResume').onclick = resume;
  byId('btnSet2').onclick = openPanel;
  byId('btnClose').onclick = closePanel;
  byId('btnReset').onclick = () => { Object.assign(tune, DEFAULTS); saveTune(); syncPanel(ROWS, tune); };
  byId('btnCopy').onclick = async () => {
    const ok = await copyText(tuneText());
    byId('copyMsg').textContent = ok ? 'COPIÉ.' : 'SÉLECTIONNE LE TEXTE CI-DESSOUS ET COPIE-LE.';
  };
  byId('pauseBtn').onclick = e => {
    e.currentTarget.blur();
    if (panelOpen) return;
    if (scene === 'play') pause(); else if (scene === 'pause') resume();
  };
  byId('gear').onclick = e => { e.currentTarget.blur(); if (panelOpen) closePanel(); else openPanel(); };

  addEventListener('resize', fit);
  addEventListener('orientationchange', fit);
  addEventListener('blur', () => { if (scene === 'play') pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && scene === 'play') pause(); });

  fit();
  syncUi(); focusFor();
  requestAnimationFrame(loop);
}

if (TEST) {
  // Prises pour les tests automatiques (tests/t_e2.py). Absentes du jeu normal.
  window.__cps = {
    state() {
      const p = g.p;
      return {
        scene, panelOpen, t: g.t, best: g.best, muted: isMuted(), tune: Object.assign({}, tune),
        hp: p ? p.hp : null, x: p ? p.x : null, y: p ? p.y : null, fx: p ? p.fx : null, fy: p ? p.fy : null,
        dashCd: p ? p.dashCd : null, dashN: p ? p.dashN : null, dashing: p ? p.dashing : null, inv: p ? p.inv : null,
        proj: g.proj.length, pt: g.sp.pt, rd: g.sp.rd, lv: g.sp.lv,
      };
    },
    projectiles() { return g.proj.map(b => ({ k: b.k, x: b.x, y: b.y, vx: b.vx, vy: b.vy, w: b.w, h: b.h })); },
    tick(n = 1) { for (let i = 0; i < n; i++) frameStep(); draw(performance.now() / 1000); },
    start: startRun,
    setTune(k, v) { tune[k] = clampTune(k, v); saveTune(); syncPanel(ROWS, tune); },
    setPlayer(x, y) { g.p.x = x; g.p.y = y; },
    setHp(v) { g.p.hp = v; },
    addProj(b) { g.proj.push(Object.assign({ x: 0, y: 0, vx: 0, vy: 0, w: 6, h: 6, c: '#ffffff', k: 'test' }, b)); },
    clearProj() { g.proj.length = 0; },
    seedSpawner(n) { g.sp.rng = makeRng(n); },
  };
}

boot();
