// Dessin. Tout est en formes provisoires (rectangles de code, aucune image) dans la palette de la V5.5.
// Les vrais sprites vus du dessus restent à dessiner : on ne les invente pas.
import { W, H, T, HP_MAX } from './config.js';
import { PATTERN_NAMES, SHOOTER } from './enemies.js';

const C = {
  floor: '#0d0a1a', grid: '#120d22', wall: '#241a38', wallHi: '#3b2c58', edge: '#000000',
  ink: '#f4ead0', dim: '#8b86a0', red: '#ff3b1f', grn: '#4cd04c', gold: '#ffcf30', track: '#2a2140', bg: '#07060c',
};
const FONT = "8px 'Press Start 2P', ui-monospace, Menlo, Consolas, monospace";
const HUD_TOP = 26;      // les boutons PAUSE / RÉGLAGES (coin haut droit de l'écran) restent au-dessus de cette ligne, même sur téléphone

export function fmtTime(t) {
  const tt = Math.round(Math.max(0, t) * 10);
  const m = Math.floor(tt / 600), s = (tt - m * 600) / 10;
  return String(m).padStart(2, '0') + ':' + s.toFixed(1).padStart(4, '0');
}

// Sol, grille et murs ne changent pas : dessinés une fois.
let layer = null;
function staticLayer(room) {
  if (layer) return layer;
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

function text(c, str, x, y, col, align) {
  c.fillStyle = col; c.textAlign = align || 'left';
  c.fillText(str, Math.round(x), Math.round(y));
}

function bar(c, x, y, w, h, frac, col) {
  c.fillStyle = C.ink; c.fillRect(x - 1, y - 1, w + 2, h + 2);
  c.fillStyle = C.track; c.fillRect(x, y, w, h);
  c.fillStyle = col; c.fillRect(x, y, Math.round(w * Math.max(0, Math.min(1, frac))), h);
}

// Le Refus : losange rouge à cœur doré (forme provisoire).
function drawShooter(c, now) {
  const r = 9 + Math.round(Math.sin(now * 3) * 1.5);
  const cx = Math.round(SHOOTER.x), cy = Math.round(SHOOTER.y);
  c.fillStyle = C.red;
  for (let k = -r; k <= r; k++) { const w = r - Math.abs(k); c.fillRect(cx - w, cy + k, w * 2 + 1, 1); }
  c.fillStyle = C.gold; c.fillRect(cx - 2, cy - 2, 4, 4);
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

// Marc : anneau de corps 10 x 10, carré doré 6 x 6 = zone qui reçoit les coups, point rouge = direction regardée.
function drawPlayer(c, p, now) {
  for (let i = 0; i < p.trail.length; i++) {
    c.globalAlpha = 0.12 + 0.1 * i;
    c.fillStyle = C.gold;
    c.fillRect(Math.round(p.trail[i][0]) - 5, Math.round(p.trail[i][1]) - 5, 10, 10);
  }
  c.globalAlpha = 1;
  if (p.inv > 0 && !p.dashing && ((now * 14) | 0) % 2 === 0) return;     // clignote après un coup
  const x = Math.round(p.x), y = Math.round(p.y);
  c.fillStyle = C.ink; c.fillRect(x - 5, y - 5, 10, 10);
  c.fillStyle = C.bg; c.fillRect(x - 4, y - 4, 8, 8);
  c.fillStyle = C.gold; c.fillRect(x - 3, y - 3, 6, 6);
  c.fillStyle = C.red; c.fillRect(Math.round(x + p.fx * 7) - 1, Math.round(y + p.fy * 7) - 1, 2, 2);
}

function drawHud(c, g) {
  c.font = FONT; c.textBaseline = 'top';
  const p = g.p, tune = g.tune;
  text(c, 'MARC', 12, HUD_TOP, C.ink);
  const hpf = p ? p.hp / HP_MAX : 1;
  bar(c, 12, HUD_TOP + 11, 80, 6, hpf, hpf > 0.5 ? C.grn : hpf > 0.25 ? C.gold : C.red);
  text(c, 'REFUS', W - 12, HUD_TOP, C.ink, 'right');
  bar(c, W - 92, HUD_TOP + 11, 80, 6, tune.pressure / 100, C.red);
  if (p) text(c, 'NIV ' + (g.sp.lv + 1), W - 12, HUD_TOP + 21, C.dim, 'right');
  text(c, '711,67 HZ', SHOOTER.x, SHOOTER.y + 14, C.dim, 'center');
  if (g.toast) text(c, g.toast.s, W / 2, 62, C.gold, 'center');
  if (!p) return;
  text(c, 'DASH', 12, H - 27, C.dim);
  const ready = p.dashCd <= 0;
  bar(c, 12, H - 16, 44, 5, ready ? 1 : 1 - p.dashCd / Math.max(0.01, tune.dashRecharge), ready ? C.gold : C.dim);
  text(c, 'MOTIF ' + (g.sp.pt + 1) + '/5 · ' + PATTERN_NAMES[g.sp.pt] + (tune.pattern ? ' (FIXE)' : ''), W / 2, H - 25, C.dim, 'center');
  text(c, fmtTime(g.t), W - 12, H - 25, C.ink, 'right');
}

export function render(c, g, now) {
  c.imageSmoothingEnabled = false;
  c.fillStyle = C.bg; c.fillRect(0, 0, W, H);
  const sh = g.shake > 0;
  const ox = sh ? ((Math.random() * 5) | 0) - 2 : 0, oy = sh ? ((Math.random() * 5) | 0) - 2 : 0;
  c.save();
  c.translate(ox, oy);
  c.drawImage(staticLayer(g.room), 0, 0);
  drawShooter(c, now);
  if (g.p) { drawProjectiles(c, g.proj); drawPlayer(c, g.p, now); }
  c.restore();
  drawHud(c, g);
}
