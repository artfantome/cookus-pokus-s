// Joueurs automatiques pour les essais d'équilibrage et les tests de la simulation (sans navigateur).
// Un bot lit l'état du jeu et rend une commande, au même format que main.js.
//   inactif  : ne touche à rien
//   frappeur : frappe sans arrêt, n'esquive pas
//   chanteur : chante sans arrêt au bon chant, n'esquive pas
//   esquiveur(skill) : esquive en prévoyant les trajectoires, chante quand la prévision est sûre, fonce à la sortie quand la salle est résolue.
//     skill 0..1 : à 1 il ne rate presque rien ; plus bas, il a des absences (délai de réaction aléatoire).
import { BODY_HALF, HURT_HALF, W, H, T } from '../src/config.js';
import { moveBox, blocked } from '../src/world.js';
import { targetOf, pressureNow } from '../src/game.js';
import { CHANTS, accordOf } from '../src/magic.js';
import { makeRng } from '../src/rng.js';

export const NOOP = { mx: 0, my: 0, dash: false, strike: false, strikeHeld: false, sing: false, singHeld: false, pick: -1, cyc: 0 };

const DIRS = [[0, 0]];
for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; DIRS.push([Math.cos(a), Math.sin(a)]); }

function bestChantFor(g, tgt) {
  let b = 0, ba = -1;
  CHANTS.forEach((c, i) => { const a = accordOf(c.arc, tgt.arc, g.tune.accordRange); if (a > ba + 1e-9) { ba = a; b = i; } });
  return b;
}

// Risque d'une trajectoire : somme des contacts prévus avec les projectiles, pondérés par leur imminence.
// speed : vitesse du joueur ; dur : durée simulée ; dashFirst : durée initiale d'un dash (invulnérable).
function risk(g, vx, vy, speed, dur, dashSpeed = 0, dashDur = 0, seen = 0) {
  const p = g.p;
  let x = p.x, y = p.y, r = 0;
  const dt = 1 / 30;
  const inv0 = Math.max(0, p.inv);
  for (let t = dt; t <= dur + 1e-9; t += dt) {
    const dashing = t <= dashDur;
    const sp = dashing ? dashSpeed : speed;
    const m = moveBox(g.room, x, y, vx * sp * dt, vy * sp * dt, BODY_HALF, BODY_HALF);
    x = m.x; y = m.y;
    if (dashing || t <= inv0) continue;       // invulnérable : pas de coup possible
    for (const b of g.proj) {
      if ((b.age || 0) < seen) continue;          // tir trop récent : le joueur ne l'a pas encore vu
      const bx = b.x + b.vx * t, by = b.y + b.vy * t;
      if (Math.abs(bx - x) < HURT_HALF + b.w / 2 + 1.5 && Math.abs(by - y) < HURT_HALF + b.h / 2 + 1.5) r += 1 / (0.4 + t);
    }
  }
  return { r, x, y };
}

export function makeBot(kind, seed = 1, skill = 1) {
  const rng = makeRng(seed ^ 0x9e3779b9);
  let lapse = 0, last = NOOP, wasSinging = false;
  return function think(g) {
    const p = g.p, tune = g.tune;
    if (kind === 'inactif') return NOOP;
    const tgt = targetOf(g);
    if (kind === 'frappeur') return { ...NOOP, strikeHeld: true };
    if (kind === 'chanteur') return { ...NOOP, singHeld: true, pick: tgt ? bestChantFor(g, tgt) : -1 };
    // esquiveur
    if (lapse > 0) { lapse -= 1 / 60; return { ...last, dash: false, sing: false }; }
    if (rng() < (1 - skill) * 0.02) { lapse = 0.12 + rng() * 0.25; return last; }

    const walk = tune.walk, slow = walk * tune.singSlow / 100;
    const seen = 0.45 - 0.4 * skill;            // délai de réaction : 0,05 s à skill 1 ; 0,33 s à skill 0,3
    const cmd = { ...NOOP, pick: tgt ? bestChantFor(g, tgt) : -1 };
    const dashReady = p.dashCd <= 0 && !p.dashing;
    const horizon = 0.5;

    // 1. destination souhaitée : la sortie si la salle est résolue ; sinon, sans but (rester au large des bords)
    let gx = null, gy = null;
    if (g.resolved && g.room.exit) { gx = g.room.exit.x + g.room.exit.w / 2; gy = 4; }

    // 2. prévoir : rester sur place, marcher dans 8 directions
    let bestV = [0, 0], bestScore = Infinity;
    for (const [dx, dy] of DIRS) {
      const rr = risk(g, dx, dy, p.singing ? slow : walk, horizon, 0, 0, seen);
      let score = rr.r * 10;
      if (gx !== null) score += Math.hypot(gx - rr.x, gy - rr.y) * 0.02;
      else {                                      // loin des bords et des murs
        const mx = Math.min(rr.x, W - rr.x), my = Math.min(rr.y - 8, 184 - rr.y);
        score += (mx < 24 ? (24 - mx) * 0.05 : 0) + (my < 24 ? (24 - my) * 0.05 : 0);
      }
      if (dx === 0 && dy === 0) score -= 0.01;
      if (score < bestScore) { bestScore = score; bestV = [dx, dy]; }
    }
    cmd.mx = bestV[0]; cmd.my = bestV[1];

    // 3. danger immédiat malgré tout : dash dans la direction qui laisse le moins de risque après le dash
    const stay = risk(g, bestV[0], bestV[1], p.singing ? slow : walk, 0.18, 0, 0, seen);
    if (stay.r > 0 && dashReady) {
      let bd = null, bs = Infinity;
      for (const [dx, dy] of DIRS.slice(1)) {
        const rr = risk(g, dx, dy, walk, 0.5, tune.dashSpeed, tune.dashTime, seen);
        const s = rr.r * 10 + (gx !== null ? Math.hypot(gx - rr.x, gy - rr.y) * 0.01 : 0);
        if (s < bs) { bs = s; bd = [dx, dy]; }
      }
      if (bd && bs < stay.r * 10) { cmd.dash = true; cmd.mx = bd[0]; cmd.my = bd[1]; }
    }

    // 4. chanter si rester sur place est sûr pendant tout le chant ; frapper : jamais (frapper nourrit le Refus)
    if (!cmd.dash && tgt && !g.resolved) {
      const song = risk(g, 0, 0, 0, p.singing ? Math.max(0.3, tune.singTime - p.singT) : tune.singTime, 0, 0, seen);
      if (song.r === 0 && p.singCd <= 0) { cmd.mx = 0; cmd.my = 0; cmd.singHeld = true; }
      else if (p.singing && song.r === 0) { cmd.mx = 0; cmd.my = 0; cmd.singHeld = true; }
    }
    last = cmd;
    return cmd;
  };
}
