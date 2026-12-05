// Les adversaires : le tireur du Refus (les 5 motifs d'esquive de la V5.5, tels quels) et les émetteurs des salles.
// V5.5 (fonction dodge) : 4 types de projectiles ; le motif n°5 en tire un au hasard à chaque salve.
// Les vitesses et tailles de la V5.5 sont multipliées par 1,07 (arène de 360 px de large -> monde de 384 px).
import { W, H, PLAY_B, EM_HP } from './config.js';
import { solidAt } from './world.js';

export const PATTERN_NAMES = ['CHUTE', 'REMONTÉE', 'BALAYAGE', 'COURONNE', 'MIXTE'];
const CADENCE = [0.24, 0.26, 0.4, 0.9, 0.3];        // V5.5 : délai entre deux salves, divisé par la pression
export const SHOOTER = { x: W / 2, y: 30 };         // V5.5 : la couronne part du haut au centre

// V5.5 : pression = 0,55 + 0,0045 x Refus ; elle règle la vitesse des projectiles et la cadence.
export function pressureFactor(refus) { return 0.55 + Math.max(0, Math.min(100, refus)) * 0.0045; }

// V5.5 : vitesse = pression + min(manches, 8) x 0,05 ; la cadence se divise par pression + min(manches, 8) x 0,06.
// Ici la montée suit le temps passé dans la salle (un niveau par `phase` secondes) : sans cela, un joueur qui ne fait que
// esquiver ne serait jamais pressé.
export const RAMP_CAP = 40;
export function levelAt(age, phase) { return Math.min(RAMP_CAP, Math.floor(age / phase)); }
export function difficulty(pr, level, ramp) {       // pr : facteur de pression ; ramp : % de montée par niveau (5 = V5.5)
  const k = ramp / 5;
  return { speed: pr + level * 0.05 * k, rate: pr + level * 0.06 * k };
}

// ── le tireur du Refus ──
export function makeSpawner(rng) { return { rng, pt: 0, t: 0, sp: 0.5 }; }

function spawnOne(s, ty, sd, out) {
  const R = s.rng;
  if (ty === 0) out.push({ x: 8 + R() * (W - 16), y: 8, vx: 0, vy: 160 * sd, w: 5, h: 15, c: '#1fd6c1', k: 'chute' });
  if (ty === 1) out.push({ x: 8 + R() * (W - 16), y: PLAY_B - 4, vx: 0, vy: -150 * sd, w: 5, h: 19, c: '#ede7ff', k: 'remontee' });
  if (ty === 2) {
    const left = R() < 0.5;
    out.push({ x: left ? 8 : W - 8, y: 24 + R() * (H - 72), vx: (left ? 1 : -1) * 139 * sd, vy: 0, w: 12, h: 12, c: '#ffffff', k: 'balayage', X: true });
  }
  if (ty === 3) {
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2 + s.t;
      out.push({ x: SHOOTER.x, y: SHOOTER.y, vx: Math.cos(a) * 91 * sd, vy: Math.sin(a) * 91 * sd, w: 6, h: 6, c: '#ff7ac8', k: 'couronne' });
    }
  }
}

// Change de motif (changement de phase du Refus) : le prochain tir arrive vite, la couronne repart de son angle zéro.
export function setPattern(s, pt) {
  if (s.pt === pt) return;
  s.pt = pt; s.t = 0; s.sp = Math.min(s.sp, 0.5);
}

// forced : 0 = le motif est celui que la phase a posé ; 1..5 = motif verrouillé (réglage de test)
export function stepSpawner(s, dif, forced, dt, out) {
  s.t += dt;
  if (forced) setPattern(s, forced - 1);
  s.sp -= dt;
  if (s.sp <= 0) {
    s.sp = CADENCE[s.pt] / dif.rate;
    const ty = s.pt < 4 ? s.pt : (s.rng() * 4) | 0;
    spawnOne(s, ty, dif.speed, out);
    if (s.pt === 1 && s.rng() < 0.5) spawnOne(s, 0, dif.speed, out);   // V5.5 : la remontée lâche aussi une chute une fois sur deux
  }
}

// ── les émetteurs des salles : les deux comportements tirés des projectiles existants ──
//   ligne    : une salve de 4 tirs visés sur Marc (projectile carré de la couronne, couleur de la chute)
//   couronne : 12 projectiles en cercle, comme la couronne du Refus, qui tourne un peu à chaque salve
export function makeEmitter(def, rng) {
  return { k: def.k, x: def.x, y: def.y, arc: def.arc, hp: EM_HP, calm: 0, state: 'on', cd: 0.9 + rng() * 0.9, n: 0, gap: 0, spin: rng() * 6.283, flash: 0 };
}

export function stepEmitter(e, dif, dt, px, py, out) {
  e.flash = Math.max(0, e.flash - dt);
  if (e.state !== 'on') return;
  e.cd -= dt;
  if (e.k === 'ligne') {
    if (e.n > 0) {
      e.gap -= dt;
      if (e.gap <= 0) {
        const dx = px - e.x, dy = py - e.y, l = Math.hypot(dx, dy) || 1, v = 105 * dif.speed;
        out.push({ x: e.x, y: e.y, vx: dx / l * v, vy: dy / l * v, w: 5, h: 5, c: '#1fd6c1', k: 'ligne' });
        e.n--; e.gap = 0.22 / dif.rate;
      }
    } else if (e.cd <= 0) { e.n = 4; e.gap = 0; e.cd = 1.9 / dif.rate; }
  } else if (e.cd <= 0) {
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2 + e.spin, v = 72 * dif.speed;
      out.push({ x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, w: 6, h: 6, c: '#ff7ac8', k: 'couronne' });
    }
    e.spin += 0.35; e.cd = 2.3 / dif.rate;
  }
}

// Les projectiles disparaissent contre les murs et les piliers : les obstacles servent d'abri.
export function stepProjectiles(list, dt, room) {
  let j = 0;
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    b.x += b.vx * dt; b.y += b.vy * dt; b.age = (b.age || 0) + dt;   // l'âge sert aux joueurs automatiques (ils ne voient pas un tir tout juste parti)
    if (b.x < 6 || b.x > W - 6 || b.y < 6 || b.y > H - 6) continue;   // contre le bord : disparaît
    if (room && solidAt(room, b.x, b.y)) continue;
    list[j++] = b;
  }
  list.length = j;
}
