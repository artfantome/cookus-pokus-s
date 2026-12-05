// Toute la simulation d'une expédition, sans écran ni son : un état, un pas.
// main.js lit les commandes (clavier, manette, tactile) et les passe ici ; render.js dessine l'état ;
// les évènements (g.evs) disent ce qui s'est passé pour que main.js joue le son et affiche le texte.
//
// Règles (document de comparaison V6.0, « Les trois mécaniques ») :
//  - la jauge du Refus (0 à 100) règle la pression : vitesse et cadence des projectiles, formule de la V5.5 ;
//  - FRAPPER (tir de base, rapide) la monte ; CHANTER (lent, expose Marc) la baisse ; quitter une salle sans la résoudre la monte ;
//  - un chant accorde sa cible selon l'écart d'arcanes : plus il est petit, plus l'effet est fort ;
//  - le Refus a 5 phases, une par mémoire chantée : l'arcane qu'il porte change à chaque bande de 20 points de jauge.
import { W, H, HP_MAX, HIT, INVULN, HURT_HALF, REFUS_MAX, SING_GAIN, SING_HEAL, FLEE_UP, BOSS_START, PHASES, PHASE_ARC,
  ROOM_HEAL, CALM_PER_SONG, SHOT_SPEED, SHOT_HALF, EM_HALF, BOSS_HALF, FRAG_R, SING_CD, SING_BUF } from './config.js';
import { makeRng } from './rng.js';
import { makeRoom, solidAt, inExit } from './world.js';
import { makePlayer, stepPlayer } from './player.js';
import { SHOOTER, pressureFactor, levelAt, difficulty, makeSpawner, setPattern, stepSpawner, makeEmitter, stepEmitter, stepProjectiles } from './enemies.js';
import { CHANTS, accordOf, bestChant } from './magic.js';

// 5 bandes de 20 points : Refus 100 à 80 = phase 0, ... 20 à 0 = phase 4.
export function phaseOf(refus) {
  return Math.max(0, Math.min(PHASES - 1, Math.floor((REFUS_MAX - refus) / (REFUS_MAX / PHASES))));
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const EPS = 1e-9;          // les délais se comptent en pas de 1/60 s : 0,5 s = 30 pas, pas 31 à cause d'un reste d'arrondi

export function makeGame(tune, seed, defs, startRoom = 0) {
  const rooms = defs.map(makeRoom);
  const g = {
    tune, rooms, rng: makeRng(seed), ri: -1, room: null, p: makePlayer(rooms[0]),
    proj: [], shots: [], em: [], frag: [], sp: null, boss: null,
    refus: tune.startGauge, t: 0, roomT: 0, lvl: 0, resolved: false, over: null,
    arcs: [], evs: [],
    n: { frags: 0, calmed: 0, kills: 0, strikes: 0, hits: 0, songs: 0, flees: 0, cleared: 0 },
  };
  enterRoom(g, startRoom);
  return g;
}

function enterRoom(g, i) {
  const room = g.rooms[i], p = g.p;
  g.ri = i; g.room = room; g.roomT = 0; g.lvl = 0; g.resolved = false;
  g.proj.length = 0; g.shots.length = 0;
  p.x = room.start[0]; p.y = room.start[1]; p.fx = 0; p.fy = -1;
  p.dashN = 0; p.dashing = false; p.dashBuf = 0; p.trail.length = 0;
  p.singing = false; p.singT = 0; p.singBuf = 0; p.shotCd = 0;
  g.em = room.em.map(d => makeEmitter(d, g.rng));
  g.frag = room.frag.map(f => ({ x: f.x, y: f.y, got: false }));
  g.sp = null; g.boss = null;
  if (room.boss) {
    g.refus = BOSS_START;                                  // V5.5 : le combat du Refus repart de 100
    g.sp = makeSpawner(g.rng);
    g.boss = { x: SHOOTER.x, y: SHOOTER.y, phase: 0, arc: PHASE_ARC[0], flash: 0 };
  }
  g.evs.push({ t: 'room', i, boss: room.boss });
}

// La cible du chant et de la frappe : le Refus, ou l'émetteur actif le plus proche de Marc.
export function targetOf(g) {
  if (g.boss) return g.boss;
  let best = null, bd = Infinity;
  for (const e of g.em) {
    if (e.state !== 'on') continue;
    const d = (e.x - g.p.x) * (e.x - g.p.x) + (e.y - g.p.y) * (e.y - g.p.y);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

export function pressureNow(g) {
  return pressureFactor(g.tune.pressure > 0 ? g.tune.pressure : g.refus);
}

function cancelSong(g) {
  const p = g.p;
  if (!p.singing) return;
  p.singing = false; p.singT = 0; p.singCd = SING_CD;
  g.evs.push({ t: 'singCancel' });
}

function calmEmitter(g, e) {
  e.state = 'calm'; e.calm = 1; g.n.calmed++;
  if (!g.arcs.includes(e.arc)) g.arcs.push(e.arc);       // apaiser un ennemi ouvre son arcane
  g.evs.push({ t: 'calm', arc: e.arc, x: e.x, y: e.y });
}

function killEmitter(g, e) {
  e.state = 'dead'; g.n.kills++;
  g.evs.push({ t: 'kill', x: e.x, y: e.y });
}

function leaveRoom(g) {
  if (!g.resolved) {
    g.refus = clamp(g.refus + FLEE_UP, 0, REFUS_MAX);    // V5.5 : « Tu ne peux pas fuir un refus » : fuir le nourrit
    g.n.flees++;
    g.evs.push({ t: 'flee' });
  } else {
    g.n.cleared++;
  }
  enterRoom(g, g.ri + 1);
}

// cmd : { mx, my (déplacement, longueur <= 1), dash (appui), strike (appui), strikeHeld, sing (appui), singHeld, pick (0..4 ou -1), cyc (+1 / -1) }
export function stepGame(g, cmd, dt) {
  if (g.over) return;
  const p = g.p, tune = g.tune, ev = g.evs;
  g.t += dt; g.roomT += dt;
  g.lvl = levelAt(g.roomT, tune.phase);
  if (g.boss && g.boss.flash > 0) g.boss.flash -= dt;
  p.flash = Math.max(0, p.flash - dt);

  // 0. les phases du Refus suivent la jauge (elle a bougé au pas précédent) : l'accord se mesure toujours contre l'arcane que le Refus porte maintenant
  g.refus = clamp(g.refus, 0, REFUS_MAX);
  if (g.boss) {
    const ph = phaseOf(g.refus);
    if (ph !== g.boss.phase) {
      g.boss.phase = ph; g.boss.arc = PHASE_ARC[ph];
      if (!tune.pattern) setPattern(g.sp, ph);              // motif verrouillé (réglage) : la phase ne le change pas
      ev.push({ t: 'phase', ph, arc: g.boss.arc });
    }
  }

  // 1. le chant choisi et son accord avec la cible
  const tgt = targetOf(g), nC = CHANTS.length;
  if (cmd.pick >= 0 && cmd.pick < nC) p.chant = cmd.pick;
  if (cmd.cyc) p.chant = (((p.chant + cmd.cyc) % nC) + nC) % nC;
  if (tune.autoChant && tgt) p.chant = bestChant(tgt.arc, tune.accordRange);
  p.acc = tgt ? accordOf(CHANTS[p.chant].arc, tgt.arc, tune.accordRange) : 0;

  // 2. chanter : un appui lance un chant entier ; garder la touche enchaîne les chants
  p.singCd = Math.max(0, p.singCd - dt);
  p.singBuf = cmd.sing ? SING_BUF : Math.max(0, p.singBuf - dt);      // comme le dash : un appui un peu trop tôt n'est pas perdu
  if (!p.singing && p.singCd <= EPS && !p.dashing && p.dashN <= 0 && (cmd.singHeld || p.singBuf > 0)) {
    p.singing = true; p.singT = 0; p.singBuf = 0; g.n.songs++;
    ev.push({ t: 'singStart', k: p.chant, acc: p.acc });
  }
  if (p.singing) {
    const k = dt / tune.singTime;
    p.singT += dt;
    if (tgt && p.acc > 0) {
      g.refus -= SING_GAIN * p.acc * k;                      // V5.5 : −20 pour un chant entier
      if (!g.boss) {
        tgt.calm += CALM_PER_SONG * p.acc * k;
        if (tgt.calm >= 1) calmEmitter(g, tgt);
      }
    }
    if (p.singT >= tune.singTime - 1e-9) {
      p.singing = false; p.singT = 0; p.singCd = SING_CD;
      if (tgt && p.acc > 0) p.hp = Math.min(HP_MAX, p.hp + SING_HEAL * p.acc);   // V5.5 : +4 PV
      ev.push({ t: 'singDone', acc: p.acc });
    }
  }

  // 3. déplacement et dash (un dash interrompt le chant : c'est la sortie de secours)
  const fx = {};
  stepPlayer(p, g.room, { x: cmd.mx, y: cmd.my }, cmd.dash, tune, dt, fx, p.singing ? tune.singSlow / 100 : 1);
  if (fx.dash) { cancelSong(g); ev.push({ t: 'dash' }); }

  // 4. frapper : tir de base visé sur la cible (sinon devant Marc)
  p.shotCd = Math.max(0, p.shotCd - dt);
  if ((cmd.strike || cmd.strikeHeld) && !p.singing && !p.dashing && p.shotCd <= EPS) {
    let dx = p.fx, dy = p.fy;
    const t2 = targetOf(g);
    if (t2) { dx = t2.x - p.x; dy = t2.y - p.y; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l; }
    g.shots.push({ x: p.x, y: p.y, vx: dx * SHOT_SPEED, vy: dy * SHOT_SPEED });
    p.shotCd = 1 / tune.strikeRate; g.n.strikes++;
    ev.push({ t: 'shot' });
  }
  for (let i = g.shots.length - 1; i >= 0; i--) {
    const s = g.shots[i];
    s.x += s.vx * dt; s.y += s.vy * dt;
    let gone = s.x < 4 || s.x > W - 4 || s.y < 4 || s.y > H - 4 || solidAt(g.room, s.x, s.y);
    if (!gone && g.boss) {
      if (Math.abs(s.x - g.boss.x) < BOSS_HALF + SHOT_HALF && Math.abs(s.y - g.boss.y) < BOSS_HALF + SHOT_HALF) {
        g.refus = clamp(g.refus + tune.strikeUp, 0, REFUS_MAX);   // V5.5 : « Tu frappes. Le Refus ne recule pas. Il s'épaissit. »
        g.boss.flash = 0.1; g.n.hits++; gone = true;
        ev.push({ t: 'hitBoss', x: s.x, y: s.y });
      }
    } else if (!gone) {
      for (const e of g.em) {
        if (e.state !== 'on') continue;
        if (Math.abs(s.x - e.x) < EM_HALF + SHOT_HALF && Math.abs(s.y - e.y) < EM_HALF + SHOT_HALF) {
          e.hp--; e.flash = 0.1; g.n.hits++; gone = true;
          g.refus = clamp(g.refus + tune.strikeUp, 0, REFUS_MAX);
          ev.push({ t: 'hitEm', x: s.x, y: s.y });
          if (e.hp <= 0) killEmitter(g, e);
          break;
        }
      }
    }
    if (gone) g.shots.splice(i, 1);
  }

  // 5. les adversaires tirent ; la pression suit la jauge (formule de la V5.5) et monte avec le temps passé dans la salle
  const dif = difficulty(pressureNow(g), g.lvl, tune.ramp);
  dif.rate *= tune.density;
  if (p.singing) dif.rate *= tune.singHeat;                 // chanter attire les tirs : l'exposition est réelle
  if (!tune.noFire) {                                       // noFire : interrupteur des tests (hors réglages) : plus aucun tir
    if (g.sp) stepSpawner(g.sp, dif, tune.pattern, dt, g.proj);
    for (const e of g.em) stepEmitter(e, dif, dt, p.x, p.y, g.proj);
  }
  stepProjectiles(g.proj, dt, g.room);

  // 6. coups reçus : zone de contact 6 x 6 ; 2 PV ; 1,2 s d'invulnérabilité ; le dash esquive (réglable)
  const safe = p.inv > 0 || (p.dashing && tune.dashInvuln);
  if (!safe) {
    for (let i = 0; i < g.proj.length; i++) {
      const b = g.proj[i];
      if (Math.abs(b.x - p.x) < HURT_HALF + b.w / 2 && Math.abs(b.y - p.y) < HURT_HALF + b.h / 2) {
        g.proj.splice(i, 1);
        p.hp -= HIT; p.inv = INVULN;
        ev.push({ t: 'hurt' });
        break;
      }
    }
  }

  // 7. fragments, salle résolue, sortie
  for (const f of g.frag) {
    if (!f.got && Math.hypot(f.x - p.x, f.y - p.y) < FRAG_R) { f.got = true; g.n.frags++; ev.push({ t: 'frag', x: f.x, y: f.y }); }
  }
  if (!g.boss && !g.resolved && g.em.length && g.em.every(e => e.state !== 'on')) {
    g.resolved = true;
    p.hp = Math.min(HP_MAX, p.hp + ROOM_HEAL);
    ev.push({ t: 'resolved' });
  }
  if (g.room.exit && p.hp > 0 && inExit(g.room, p.x, p.y)) leaveRoom(g);

  // 8. fin d'expédition : le Refus est apaisé (jamais tué), ou Marc tombe
  g.refus = clamp(g.refus, 0, REFUS_MAX);
  if (g.boss && g.refus <= 0 && p.hp > 0) {
    g.over = 'won';
    if (!g.arcs.includes(PHASE_ARC[0])) g.arcs.push(PHASE_ARC[0]);   // V5.5 : « Arcane 02 » est la récompense de zone
    ev.push({ t: 'won' });
  } else if (p.hp <= 0) {
    p.hp = 0; g.over = 'dead';
    ev.push({ t: 'dead' });
  }
}
