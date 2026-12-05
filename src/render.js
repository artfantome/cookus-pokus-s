// Dessin sur le canevas 384 x 216. Tout est en formes provisoires (rectangles de code, aucune image) dans la palette de la V5.5.
// Les vrais sprites vus du dessus restent à dessiner : on ne les invente pas.
//
// Mise en page (tuiles de 8 px) : ligne 0 = mur du haut (titre de la salle) ; lignes 1 à 23 = le terrain ; lignes 24 à 26 = mur du bas, qui porte le HUD :
//   à gauche   MARC (barre de PV) et DASH (recharge) ;
//   au centre  les 5 chants : touche, numéro d'arcane, et une barre d'ACCORD avec la cible du moment ;
//   à droite   la jauge du REFUS (cinq bandes de 20 : les cinq phases du Refus).
import { W, H, T, HP_MAX, PLAY_B, REFUS_MAX, PHASES, SHOT_HALF, EM_HP } from './config.js';
import { CHANTS, hzOf, fmtHz, fmtArc, accordOf } from './magic.js';
import { targetOf, phaseOf } from './game.js';

const C = {
  floor: '#0d0a1a', grid: '#120d22', wall: '#241a38', wallHi: '#3b2c58', edge: '#000000',
  ink: '#f4ead0', dim: '#8b86a0', red: '#ff3b1f', grn: '#4cd04c', gold: '#ffcf30', org: '#ff8c2b',
  track: '#2a2140', bg: '#07060c', teal: '#1fd6c1', pink: '#ff7ac8', white: '#ffffff', calm: '#9fe8ff', shade: 'rgba(7,6,12,0.78)',
};
const FONT = "8px 'Press Start 2P', ui-monospace, Menlo, Consolas, monospace";
// cases des chants (main.js s'en sert pour le clic de souris)
export const CELL_X0 = 98;
export const CELL_W = 36;
export const CELL_GAP = 2;
export const CELL_Y = 194;
export const CELL_H = 20;

// Couleur d'un accord : vert = on est juste, or = ça passe, orange = à peine, gris = rien.
export function accColor(a) { return a >= 0.75 ? C.grn : a >= 0.4 ? C.gold : a > 0 ? C.org : C.dim; }

export function fmtTime(t) {
  const tt = Math.round(Math.max(0, t) * 10);
  const m = Math.floor(tt / 600), s = (tt - m * 600) / 10;
  return String(m).padStart(2, '0') + ':' + s.toFixed(1).padStart(4, '0');
}

// Sol, grille et murs ne changent pas pendant une salle : dessinés une fois par salle.
let layer = null, layerFor = null;
function staticLayer(room) {
  if (layer && layerFor === room) return layer;
  layerFor = room;
  layer = document.createElement('canvas');
  layer.width = W; layer.height = H;
  const c = layer.getContext('2d');
  c.fillStyle = C.floor; c.fillRect(0, 0, W, H);
  c.fillStyle = C.grid;
  for (let i = 1; i < room.w; i++) c.fillRect(i * T, 0, 1, H);
  for (let j = 1; j < room.h; j++) c.fillRect(0, j * T, W, 1);
  const s = (i, j) => (i < 0 || j < 0 || i >= room.w || j >= room.h ? 1 : room.solid[j * room.w + i]);
  for (let j = 0; j < room.h; j++) {
    for (let i = 0; i < room.w; i++) {
      if (!room.solid[j * room.w + i]) continue;
      c.fillStyle = C.wall; c.fillRect(i * T, j * T, T, T);
      if (!s(i, j - 1)) { c.fillStyle = C.wallHi; c.fillRect(i * T, j * T, T, 1); }
      if (!s(i - 1, j)) { c.fillStyle = C.wallHi; c.fillRect(i * T, j * T, 1, T); }
      if (!s(i, j + 1)) { c.fillStyle = C.edge; c.fillRect(i * T, j * T + T - 1, T, 1); }
      if (!s(i + 1, j)) { c.fillStyle = C.edge; c.fillRect(i * T + T - 1, j * T, 1, T); }
    }
  }
  return layer;
}

function dText(c, str, x, y, col, align) {
  c.fillStyle = col; c.textAlign = align || 'left';
  c.fillText(str, Math.round(x), Math.round(y));
}

// Texte sur un bandeau sombre, centré en x et gardé dans l'écran : lisible par-dessus les tirs.
function dLabel(c, str, cx, y, col) {
  const w = str.length * 8 + 4;
  const x = Math.max(2, Math.min(W - 2 - w, Math.round(cx - w / 2)));
  c.fillStyle = C.shade; c.fillRect(x, Math.round(y) - 2, w, 11);
  dText(c, str, x + 2, y, col);
}

function dBar(c, x, y, w, h, frac, col) {
  c.fillStyle = C.ink; c.fillRect(x - 1, y - 1, w + 2, h + 2);
  c.fillStyle = C.track; c.fillRect(x, y, w, h);
  c.fillStyle = col; c.fillRect(x, y, Math.round(w * Math.max(0, Math.min(1, frac))), h);
}

// Anneau en pixels : `frac` de tour à partir du haut, dans le sens des aiguilles.
function ring(c, cx, cy, r, frac, col) {
  const n = Math.max(12, Math.ceil(r * 6.2832 * 0.95));
  const stop = Math.floor(n * Math.max(0, Math.min(1, frac)));
  c.fillStyle = col;
  for (let i = 0; i < stop; i++) {
    const a = -Math.PI / 2 + i / n * Math.PI * 2;
    c.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1);
  }
}

// Ligne pointillée qui avance de `phase` px : le « faisceau » du chant.
function dots(c, x0, y0, x1, y1, step, phase, col) {
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1;
  c.fillStyle = col;
  for (let s = phase % step; s < L; s += step) c.fillRect(Math.round(x0 + dx / L * s), Math.round(y0 + dy / L * s), 1, 1);
}

function bracket(c, x, y, r, col) {
  const L = 4;
  c.fillStyle = col;
  c.fillRect(x - r, y - r, L, 1); c.fillRect(x - r, y - r, 1, L);
  c.fillRect(x + r - L, y - r, L, 1); c.fillRect(x + r - 1, y - r, 1, L);
  c.fillRect(x - r, y + r - 1, L, 1); c.fillRect(x - r, y + r - L, 1, L);
  c.fillRect(x + r - L, y + r - 1, L, 1); c.fillRect(x + r - 1, y + r - L, 1, L);
}

function arrowUp(c, cx, cy, col) {
  c.fillStyle = col;
  for (let k = 0; k < 4; k++) c.fillRect(cx - k, cy + k, k * 2 + 1, 1);
  c.fillRect(cx - 1, cy + 4, 3, 3);
}

// Le Refus : losange rouge à cœur doré (forme provisoire). Il blanchit quand il est touché.
function drawBoss(c, b, now) {
  const r = 9 + Math.round(Math.sin(now * 3) * 1.5);
  const cx = Math.round(b.x), cy = Math.round(b.y);
  c.fillStyle = b.flash > 0 ? C.white : C.red;
  for (let k = -r; k <= r; k++) { const w = r - Math.abs(k); c.fillRect(cx - w, cy + k, w * 2 + 1, 1); }
  c.fillStyle = C.gold; c.fillRect(cx - 2, cy - 2, 4, 4);
}

// Les trois états d'un émetteur : en colère (carré ou octogone, couleur de ses tirs), apaisé (contour clair qui respire), détruit (débris gris).
function drawEmitter(c, e, p, now) {
  const x = Math.round(e.x), y = Math.round(e.y);
  if (e.state === 'dead') {
    c.fillStyle = '#4a4560';
    c.fillRect(x - 5, y + 2, 3, 2); c.fillRect(x + 1, y - 3, 3, 3); c.fillRect(x - 2, y - 1, 2, 2); c.fillRect(x + 3, y + 3, 2, 2);
    return;
  }
  if (e.state === 'calm') {
    const r = 6 + Math.round(Math.sin(now * 2 + e.x));
    c.fillStyle = C.calm;
    c.fillRect(x - r, y - r, r * 2, 1); c.fillRect(x - r, y + r - 1, r * 2, 1);
    c.fillRect(x - r, y - r, 1, r * 2); c.fillRect(x + r - 1, y - r, 1, r * 2);
    c.fillStyle = C.bg; c.fillRect(x - 2, y - 2, 4, 4);
    return;
  }
  const col = e.k === 'ligne' ? C.teal : C.pink;
  const warn = (e.n > 0 || e.cd < 0.4) && ((now * 16) | 0) % 2 === 0;     // la salve part : le cœur clignote
  c.fillStyle = e.flash > 0 ? C.white : C.ink;
  if (e.k === 'ligne') c.fillRect(x - 7, y - 7, 14, 14);
  else { c.fillRect(x - 5, y - 7, 10, 14); c.fillRect(x - 7, y - 5, 14, 10); }
  c.fillStyle = C.bg;
  if (e.k === 'ligne') c.fillRect(x - 6, y - 6, 12, 12);
  else { c.fillRect(x - 4, y - 6, 8, 12); c.fillRect(x - 6, y - 4, 12, 8); }
  c.fillStyle = e.flash > 0 || warn ? C.white : col; c.fillRect(x - 3, y - 3, 6, 6);
  if (e.k === 'ligne') {                                                     // le point de visée : vers Marc
    const dx = p.x - e.x, dy = p.y - e.y, l = Math.hypot(dx, dy) || 1;
    c.fillStyle = col; c.fillRect(Math.round(x + dx / l * 10) - 1, Math.round(y + dy / l * 10) - 1, 2, 2);
  } else {                                                                   // la couronne : 12 points qui tournent, ceux de la salve
    c.fillStyle = warn ? C.white : col;
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2 + e.spin;
      c.fillRect(Math.round(x + Math.cos(a) * 11), Math.round(y + Math.sin(a) * 11), 1, 1);
    }
  }
  c.fillStyle = C.gold;                                                      // points de vie : on les voit baisser quand on frappe
  for (let i = 0; i < e.hp && i < EM_HP; i++) c.fillRect(x - 4 + i * 3, y - 12, 2, 2);
  if (e.calm > 0) ring(c, x, y, 12, e.calm, C.calm);                         // l'apaisement avance autour de lui
}

function drawProjectiles(c, list) {
  for (const b of list) {
    c.fillStyle = b.c;
    const x = Math.round(b.x), y = Math.round(b.y);
    if (b.X) {
      for (let k = -5; k <= 3; k += 2) { c.fillRect(x + k, y + k, 2, 2); c.fillRect(x + k, y - k - 2, 2, 2); }
    } else {
      c.fillRect(x - (b.w >> 1), y - (b.h >> 1), b.w, b.h);
    }
  }
}

function drawShots(c, list) {
  for (const s of list) {
    const x = Math.round(s.x), y = Math.round(s.y), h = SHOT_HALF;
    c.fillStyle = C.gold; c.fillRect(x - h, y - h, h * 2, h * 2);
    c.fillStyle = C.white; c.fillRect(x - 1, y - 1, 2, 2);
  }
}

// Marc : anneau de corps 10 x 10, carré doré 6 x 6 = zone qui reçoit les coups, point rouge = direction regardée.
function drawPlayer(c, p, now, rm) {
  for (let i = 0; i < p.trail.length; i++) {
    c.globalAlpha = 0.12 + 0.1 * i;
    c.fillStyle = C.gold;
    c.fillRect(Math.round(p.trail[i][0]) - 5, Math.round(p.trail[i][1]) - 5, 10, 10);
  }
  c.globalAlpha = 1;
  if (p.inv > 0 && !p.dashing) {                                              // coup reçu : il clignote (ou reste pâle si l'on a coupé les mouvements)
    if (rm) c.globalAlpha = 0.5;
    else if (((now * 14) | 0) % 2 === 0) return;
  }
  const x = Math.round(p.x), y = Math.round(p.y);
  c.fillStyle = C.ink; c.fillRect(x - 5, y - 5, 10, 10);
  c.fillStyle = C.bg; c.fillRect(x - 4, y - 4, 8, 8);
  c.fillStyle = C.gold; c.fillRect(x - 3, y - 3, 6, 6);
  if (p.singing) { c.fillStyle = C.bg; c.fillRect(x - 1, y, 2, 1 + (((now * 10) | 0) % 2)); }   // la bouche s'ouvre et se ferme
  else { c.fillStyle = C.red; c.fillRect(Math.round(x + p.fx * 7) - 1, Math.round(y + p.fy * 7) - 1, 2, 2); }
  c.globalAlpha = 1;
}

// Le chant : un anneau se referme autour de Marc pendant la mélodie, un faisceau pointillé va vers la cible. Couleur = accord.
function drawSong(c, g, now) {
  const p = g.p;
  if (!p.singing) return;
  const col = accColor(p.acc), tgt = targetOf(g), x = Math.round(p.x), y = Math.round(p.y);
  const prog = Math.min(1, p.singT / g.tune.singTime);
  ring(c, x, y, 11, prog, col);
  ring(c, x, y, 7 + ((now * 22) % 12), 1, 'rgba(244,234,208,0.25)');
  if (tgt && p.acc > 0) dots(c, x, y, tgt.x, tgt.y, 6, now * 40, col);
  dLabel(c, CHANTS[p.chant].name, p.x, p.y - 26, col);
}

function drawExit(c, room, resolved, now) {
  const e = room.exit;
  if (!e) return;
  const cx = e.x + e.w / 2, by = resolved ? Math.round(Math.sin(now * 5) * 1.5) : 0;
  arrowUp(c, Math.round(cx), 11 + by, resolved ? C.gold : C.dim);
}

function drawFragments(c, list, now) {
  for (const f of list) {
    if (f.got) continue;
    const x = Math.round(f.x), y = Math.round(f.y + Math.sin(now * 3 + f.x) * 1.2);
    c.fillStyle = C.gold;
    for (let k = -3; k <= 3; k++) { const w = 3 - Math.abs(k); c.fillRect(x - w, y + k, w * 2 + 1, 1); }
    c.fillStyle = C.white; c.fillRect(x, y - 1, 1, 2);
  }
}

function drawParticles(c, v) {
  for (const q of v.parts) {
    c.globalAlpha = Math.max(0, Math.min(1, q.t / (q.life * 0.5)));
    c.fillStyle = q.col;
    c.fillRect(Math.round(q.x), Math.round(q.y), q.sz, q.sz);
  }
  c.globalAlpha = 1;
  for (const f of v.floats) {
    c.globalAlpha = Math.max(0, Math.min(1, f.t / (f.life * 0.5)));
    c.fillStyle = C.shade; c.fillRect(Math.round(f.x - f.s.length * 4 - 1), Math.round(f.y - 2), f.s.length * 8 + 2, 10);
    dText(c, f.s, f.x, f.y, f.col, 'center');
  }
  c.globalAlpha = 1;
}

// Cases des chants : touche, numéro d'arcane, barre d'accord avec la cible. La case choisie est cerclée d'or.
function drawChants(c, g) {
  const p = g.p, tgt = targetOf(g);
  for (let i = 0; i < CHANTS.length; i++) {
    const x = CELL_X0 + i * (CELL_W + CELL_GAP), y = CELL_Y, sel = i === p.chant;
    const a = tgt ? accordOf(CHANTS[i].arc, tgt.arc, g.tune.accordRange) : 0;
    c.fillStyle = sel ? C.gold : C.dim; c.fillRect(x, y, CELL_W, CELL_H);
    c.fillStyle = C.bg; c.fillRect(x + (sel ? 2 : 1), y + (sel ? 2 : 1), CELL_W - (sel ? 4 : 2), CELL_H - (sel ? 4 : 2));
    dText(c, String(i + 1), x + 5, y + 4, sel ? C.gold : C.ink);
    dText(c, fmtArc(CHANTS[i].arc), x + 17, y + 4, sel ? C.ink : C.dim);
    c.fillStyle = C.track; c.fillRect(x + 4, y + 13, CELL_W - 8, 3);
    c.fillStyle = accColor(a); c.fillRect(x + 4, y + 13, Math.round((CELL_W - 8) * a), 3);
    if (sel && p.singing) { c.fillStyle = C.white; c.fillRect(x + 4, y + 17, Math.round((CELL_W - 8) * Math.min(1, p.singT / g.tune.singTime)), 1); }
  }
}

function drawHud(c, g, v, now) {
  c.font = FONT; c.textBaseline = 'top';
  const p = g.p, tune = g.tune;
  // mur du haut : où l'on est ; le niveau de montée et le temps finissent à x = 288 (les boutons PAUSE et RÉGLAGES de la page couvrent le coin droit)
  const roomsN = g.rooms.length;
  dText(c, g.boss ? 'REFUS · PHASE ' + (g.boss.phase + 1) + '/' + PHASES : g.room.name + '/' + roomsN + ' · FRAG ' + g.n.frags, 8, 1, C.ink);
  dText(c, 'NIV ' + (g.lvl + 1) + ' · ' + fmtTime(g.t), 288, 1, C.dim, 'right');
  // à gauche : PV et dash
  const hpf = p.hp / HP_MAX;
  const low = hpf <= 0.3 && !v.rm && ((now * 4) | 0) % 2 === 0;
  dText(c, 'MARC', 6, 195, C.ink);
  dBar(c, 41, 196, 48, 6, hpf, low ? C.ink : hpf > 0.5 ? C.grn : hpf > 0.25 ? C.gold : C.red);
  dText(c, 'DASH', 6, 206, C.dim);
  const ready = p.dashCd <= 0;
  dBar(c, 41, 207, 48, 5, ready ? 1 : 1 - p.dashCd / Math.max(0.01, tune.dashRecharge), ready ? C.gold : C.dim);
  // au centre : les chants
  drawChants(c, g);
  // à droite : le Refus
  const refus = tune.pressure > 0 ? tune.pressure : g.refus;
  dText(c, 'REFUS', 292, 195, C.ink);
  dText(c, String(Math.round(refus)), 378, 195, tune.pressure > 0 ? C.org : C.gold, 'right');
  dBar(c, 293, 207, 84, 5, refus / REFUS_MAX, C.red);
  c.fillStyle = C.bg;
  for (let k = 1; k < PHASES; k++) c.fillRect(293 + Math.round(84 * k / PHASES) - 1, 207, 1, 5);   // cinq bandes de 20 : cinq phases
  if (g.boss) {                                                              // la bande où l'on est : un trait blanc sous la jauge
    const ph = phaseOf(g.refus), x0 = 293 + Math.round(84 * (PHASES - 1 - ph) / PHASES), x1 = 293 + Math.round(84 * (PHASES - ph) / PHASES);
    c.fillStyle = C.white; c.fillRect(x0, 213, x1 - x0, 2);
  }
}

function drawToasts(c, v) {
  c.font = FONT; c.textBaseline = 'top';
  let y = 84;
  for (const t of v.toasts) {
    c.globalAlpha = Math.max(0, Math.min(1, t.t / 0.5));
    dLabel(c, t.s, W / 2, y, t.col);
    y += 13;
  }
  c.globalAlpha = 1;
}

export function render(c, g, v, now) {
  c.imageSmoothingEnabled = false;
  c.fillStyle = C.bg; c.fillRect(0, 0, W, H);
  const sh = v.shake > 0 && !v.rm;
  const ox = sh ? ((Math.random() * 5) | 0) - 2 : 0, oy = sh ? ((Math.random() * 5) | 0) - 2 : 0;
  c.save();
  c.translate(ox, oy);
  c.drawImage(staticLayer(g.room), 0, 0);
  drawExit(c, g.room, g.resolved, now);
  drawFragments(c, g.frag, now);
  for (const e of g.em) drawEmitter(c, e, g.p, now);
  if (g.boss) drawBoss(c, g.boss, now);
  drawShots(c, g.shots);
  drawProjectiles(c, g.proj);
  const tgt = targetOf(g);
  if (tgt && !g.over) {
    const a = accordOf(CHANTS[g.p.chant].arc, tgt.arc, g.tune.accordRange);
    bracket(c, Math.round(tgt.x), Math.round(tgt.y), g.boss ? 13 : 10, accColor(a));
    c.font = FONT; c.textBaseline = 'top';
    dLabel(c, 'ARC ' + fmtArc(tgt.arc) + ' · ' + fmtHz(hzOf(tgt.arc)) + ' HZ', tgt.x, tgt.y + (g.boss ? 15 : 13), C.dim);
  }
  for (const e of g.em) {                                                     // les émetteurs qui ne sont pas la cible : leur numéro seulement
    if (e.state === 'on' && e !== tgt) { c.font = FONT; c.textBaseline = 'top'; dText(c, fmtArc(e.arc), e.x, e.y + 10, C.dim, 'center'); }
  }
  drawSong(c, g, now);
  drawPlayer(c, g.p, now, v.rm);
  drawParticles(c, v);
  c.restore();
  if (v.flash > 0 && !v.rm) { c.globalAlpha = Math.min(0.3, v.flash * 1.2); c.fillStyle = v.flashCol; c.fillRect(0, 0, W, PLAY_B); c.globalAlpha = 1; }
  drawHud(c, g, v, now);
  drawToasts(c, v);
}
