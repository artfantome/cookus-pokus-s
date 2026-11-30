// Le tireur : les 5 motifs d'esquive du Refus de la V5.5, tels quels, dans la salle.
// V5.5 (fonction dodge) : 4 types de projectiles ; le motif n°5 en tire un au hasard à chaque salve.
// Les vitesses et tailles de la V5.5 sont multipliées par 1,07 (arène de 360 px de large -> monde de 384 px).
import { W, H } from './config.js';

export const PATTERN_NAMES = ['CHUTE', 'REMONTÉE', 'BALAYAGE', 'COURONNE', 'MIXTE'];
const CADENCE = [0.24, 0.26, 0.4, 0.9, 0.3];        // V5.5 : délai entre deux salves, divisé par la pression
export const SHOOTER = { x: W / 2, y: 30 };         // V5.5 : la couronne part du haut au centre

// V5.5 : pression = 0,55 + 0,0045 x Refus ; elle règle la vitesse des projectiles et la cadence.
export function pressureFactor(refus) { return 0.55 + Math.max(0, Math.min(100, refus)) * 0.0045; }

// V5.5 : vitesse = pression + min(manches, 8) x 0,05 ; la cadence se divise par pression + min(manches, 8) x 0,06.
// Ici la montée suit le temps (un niveau par durée de motif) et va plus haut que 8 : sans cela, une partie ne finit jamais.
export const RAMP_CAP = 40;
export function levelAt(age, phase) { return Math.min(RAMP_CAP, Math.floor(age / phase)); }
export function difficulty(tune, level) {
  const pr = pressureFactor(tune.pressure), k = tune.ramp / 5;      // ramp = 5 : règle de la V5.5
  return { speed: pr + level * 0.05 * k, rate: pr + level * 0.06 * k };
}

export function makeSpawner(rng) { return { rng, pt: 0, rd: 0, phaseT: 0, sp: 0.5, t: 0, age: 0, lv: 0 }; }

function spawnOne(s, ty, sd, out) {
  const R = s.rng;
  if (ty === 0) out.push({ x: 8 + R() * (W - 16), y: 8, vx: 0, vy: 160 * sd, w: 5, h: 15, c: '#1fd6c1', k: 'chute' });
  if (ty === 1) out.push({ x: 8 + R() * (W - 16), y: H - 8, vx: 0, vy: -150 * sd, w: 5, h: 19, c: '#ede7ff', k: 'remontee' });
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

export function stepSpawner(s, tune, dt, out) {
  s.t += dt; s.phaseT += dt; s.age += dt;
  s.lv = levelAt(s.age, tune.phase);
  if (tune.pattern === 0) {
    if (s.phaseT >= tune.phase) { s.phaseT = 0; s.t = 0; s.rd++; s.pt = s.rd % 5; }
  } else if (s.pt !== tune.pattern - 1) {
    s.pt = tune.pattern - 1; s.phaseT = 0; s.t = 0;
  }
  s.sp -= dt;
  if (s.sp <= 0) {
    const dif = difficulty(tune, s.lv);
    s.sp = CADENCE[s.pt] / dif.rate;
    const ty = s.pt < 4 ? s.pt : (s.rng() * 4) | 0;
    spawnOne(s, ty, dif.speed, out);
    if (s.pt === 1 && s.rng() < 0.5) spawnOne(s, 0, dif.speed, out);   // V5.5 : la remontée lâche aussi une chute une fois sur deux
  }
}

export function stepProjectiles(list, dt) {
  let j = 0;
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.x < 6 || b.x > W - 6 || b.y < 6 || b.y > H - 6) continue;   // contre le mur : disparaît
    list[j++] = b;
  }
  list.length = j;
}
