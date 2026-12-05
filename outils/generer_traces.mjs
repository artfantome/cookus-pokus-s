// Génère les « traces de référence » : des parties jouées par la version web, enregistrées pas à pas.
//   node outils/generer_traces.mjs        ->  specs/traces/*.json  +  specs/vecteurs.json
//
// Une trace contient les commandes données à la simulation à chaque pas (1/60 s), l'état toutes les `cadence` pas, et tous les évènements.
// Un portage (Godot, Unity...) rejoue les commandes et doit retrouver les mêmes états et les mêmes évènements :
// c'est la preuve qu'il joue le même jeu. Aucune commande n'est calculée par le portage : il ne fait que rejouer.
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { makeGame, stepGame, phaseOf } from '../src/game.js';
import { DEFAULTS, STEP, PHASE_ARC } from '../src/config.js';
import { ROOMS } from '../data/rooms.js';
import { makeRng } from '../src/rng.js';
import { CHANTS, hzOf, accordOf, bestChant, songChords, chordFreqs, fmtHz, fmtArc } from '../src/magic.js';
import { pressureFactor, levelAt, difficulty } from '../src/enemies.js';
import { makeRoom, moveBox } from '../src/world.js';
import { loadSave, writeSave, recordRun, wipeSave } from '../src/progress.js';
import { fmtTime } from '../src/render.js';
import { makeBot } from '../tests/bots.mjs';

const ici = dirname(fileURLToPath(import.meta.url));
const dossier = join(ici, '..', 'specs');
mkdirSync(join(dossier, 'traces'), { recursive: true });

// ── commandes : un pas = un objet { mx, my, dash, strike, strikeHeld, sing, singHeld, pick, cyc } ──
const FLAGS = { dash: 1, strike: 2, strikeHeld: 4, sing: 8, singHeld: 16 };
function pack(c) {
  let f = 0;
  for (const k in FLAGS) if (c[k]) f |= FLAGS[k];
  return [c.mx || 0, c.my || 0, f, c.pick === undefined ? -1 : c.pick, c.cyc || 0];
}
function unpack(a) {
  return { mx: a[0], my: a[1], dash: !!(a[2] & 1), strike: !!(a[2] & 2), strikeHeld: !!(a[2] & 4), sing: !!(a[2] & 8), singHeld: !!(a[2] & 16), pick: a[3], cyc: a[4] };
}
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

function snap(g) {
  const p = g.p;
  let sx = 0, sy = 0, hx = 0, hy = 0;
  for (const b of g.proj) { sx += b.x; sy += b.y; }
  for (const s of g.shots) { hx += s.x; hy += s.y; }
  return {
    t: g.t, ri: g.ri, roomT: g.roomT, lvl: g.lvl, resolved: g.resolved, over: g.over, refus: g.refus,
    hp: p.hp, x: p.x, y: p.y, fx: p.fx, fy: p.fy, dashCd: p.dashCd, dashN: p.dashN, dashing: p.dashing, inv: p.inv,
    chant: p.chant, singing: p.singing, singT: p.singT, singCd: p.singCd, singBuf: p.singBuf, acc: p.acc, shotCd: p.shotCd,
    phase: g.boss ? g.boss.phase : null, bossArc: g.boss ? g.boss.arc : null, pt: g.sp ? g.sp.pt : null,
    em: g.em.map(e => [e.state, e.calm, e.hp, e.cd, e.n, e.gap, e.spin]),
    frag: g.frag.map(f => (f.got ? 1 : 0)),
    nProj: g.proj.length, sxProj: sx, syProj: sy, nShots: g.shots.length, sxShots: hx, syShots: hy,
    arcs: g.arcs.slice(), n: { ...g.n },
  };
}

// Joue une partie : `source(g, k)` rend la commande du pas k (un bot, ou un flux enregistré).
function jouer({ nom, description, seed, room = 0, tune = {}, maxSteps, cadence, source }) {
  const T = { ...DEFAULTS, ...tune };
  const g = makeGame(T, seed, ROOMS, room);
  const evs = [];
  const take = k => { for (const e of g.evs) evs.push({ pas: k, ...e }); g.evs.length = 0; };
  take(0);
  const runs = [];
  const points = [{ k: 0, e: snap(g) }];
  let k = 0;
  while (!g.over && k < maxSteps) {
    const cmd = source(g, k);
    const a = pack(cmd);
    const last = runs[runs.length - 1];
    if (last && same(last.slice(1), a)) last[0]++; else runs.push([1, ...a]);
    stepGame(g, unpack(a), STEP);     // la simulation lit exactement ce qui est enregistré
    k++;
    take(k);
    if (k % cadence === 0) points.push({ k, e: snap(g) });
  }
  if (!points.length || points[points.length - 1].k !== k) points.push({ k, e: snap(g) });
  return { nom, description, graine: seed, salle0: room, tune: T, pas: k, cadence, cmds: runs, points, evenements: evs, final: { over: g.over || null, ...snap(g) } };
}

function bot(kind, seed, skill) {
  const b = makeBot(kind, seed, skill);
  return g => b(g);
}

// Fuyard : file droit vers la sortie sans rien résoudre (la salle 4 a un mur sur la colonne de départ : il la contourne par la droite).
// Couvre le chemin « quitter une salle non résolue » (évènement flee, jauge du Refus +10) ; une fois dans la salle du Refus, il ne fait plus rien.
function fuyard() {
  return g => {
    if (g.ri >= 4) return { mx: 0, my: 0 };
    if (g.ri === 3 && g.p.x < 208 && g.p.y > 96) return { mx: 1, my: 0 };
    return { mx: 0, my: -1 };
  };
}

// flux de commandes au hasard (comme le contrôle d'invariants de tests/sim.mjs), mais enregistré
function fuzz(seed) {
  const rng = makeRng(seed * 977);
  let cmd = { mx: 0, my: 0 };
  return (g, k) => {
    if (k % 20 === 0) {
      const a = rng() * 7;
      cmd = { mx: rng() < 0.2 ? 0 : Math.cos(a), my: rng() < 0.2 ? 0 : Math.sin(a), strikeHeld: rng() < 0.2, singHeld: rng() < 0.5, pick: rng() < 0.3 ? (rng() * 5) | 0 : -1, cyc: rng() < 0.1 ? 1 : 0 };
    }
    return { ...cmd, dash: rng() < 0.01, strike: rng() < 0.02, sing: rng() < 0.02 };
  };
}

const SC = [
  { nom: 'expedition_esquiveur_10_graine1', description: "Esquiveur parfait : traverse les 4 salles puis apaise le Refus (parcours complet).", seed: 1, room: 0, maxSteps: 40000, cadence: 120, source: bot('esquiveur', 1, 1) },
  { nom: 'expedition_esquiveur_06_graine2', description: "Esquiveur à 0,6 : parcours complet, avec des erreurs.", seed: 2, room: 0, maxSteps: 40000, cadence: 120, source: bot('esquiveur', 2, 0.6) },
  { nom: 'expedition_esquiveur_03_graine5', description: "Esquiveur distrait (0,3) : traverse quand même, mais avec beaucoup de coups reçus.", seed: 5, room: 0, maxSteps: 40000, cadence: 120, source: bot('esquiveur', 5, 0.3) },
  { nom: 'refus_esquiveur_06_graine3', description: "Le Refus seul : cinq phases, chants accordés, victoire.", seed: 3, room: 4, maxSteps: 30000, cadence: 60, source: bot('esquiveur', 3, 0.6) },
  { nom: 'refus_chanteur_graine1', description: "Chanteur immobile contre le Refus : motifs et phases, sans jamais bouger.", seed: 1, room: 4, maxSteps: 30000, cadence: 60, source: bot('chanteur', 1, 1) },
  { nom: 'salle1_frappeur_graine1', description: "Frappeur sans fin : tirs de Marc, émetteurs détruits, jauge qui monte, mort.", seed: 1, room: 0, maxSteps: 3000, cadence: 30, source: bot('frappeur', 1, 1) },
  { nom: 'salle1_inactif_graine1', description: "Inactif : Marc ne fait rien et tombe.", seed: 1, room: 0, maxSteps: 30000, cadence: 30, source: bot('inactif', 1, 1) },
  { nom: 'salle1_chanteur_sans_tir', description: "Chanteur sans aucun tir (réglage de test noFire) : apaise les émetteurs, salle résolue, PV rendus.", seed: 1, room: 0, tune: { noFire: 1 }, maxSteps: 1800, cadence: 30, source: bot('chanteur', 1, 1) },
  { nom: 'variante_aides_motif_verrouille', description: "Chant choisi par le jeu, motif 3 verrouillé, pas de montée, tirs 1,5x.", seed: 4, room: 1, tune: { autoChant: 1, pattern: 3, ramp: 0, density: 1.5 }, maxSteps: 12000, cadence: 60, source: bot('esquiveur', 4, 0.6) },
  { nom: 'variante_dash_nu_chant_court', description: "Dash sans invulnérabilité, chant d'une seconde, 7 tirs par seconde.", seed: 6, room: 2, tune: { dashInvuln: 0, singTime: 1, strikeRate: 7 }, maxSteps: 12000, cadence: 60, source: bot('esquiveur', 6, 0.6) },
  { nom: 'variante_pression_fixe_refus', description: "Pression forcée à 60, tirs inchangés pendant un chant, jauge de départ 80, dans la salle du Refus.", seed: 7, room: 4, tune: { pressure: 60, singHeat: 1, startGauge: 80 }, maxSteps: 12000, cadence: 60, source: bot('esquiveur', 7, 0.8) },
  { nom: 'fuite_sans_resoudre', description: "Marc file vers la sortie dans chaque salle sans rien résoudre : 4 fuites (le Refus monte de 10 à chaque fois), puis il ne fait plus rien devant le Refus.", seed: 8, room: 0, maxSteps: 12000, cadence: 60, source: fuyard() },
  ...[1, 2, 3, 4, 5, 6].map(s => ({ nom: 'hasard_graine' + s + '_salle' + ((s % 5) + 1), description: "Commandes au hasard (dash, tirs, chants, changements de chant) pendant 2400 pas.", seed: s, room: s % 5, maxSteps: 2400, cadence: 30, source: fuzz(s) })),
  { nom: 'hasard_aides_graine9', description: "Commandes au hasard, chant automatique, motif 5 verrouillé.", seed: 9, room: 4, tune: { autoChant: 1, pattern: 5 }, maxSteps: 2400, cadence: 30, source: fuzz(9) },
];

let total = 0;
const rows = [];
for (const sc of SC) {
  const tr = jouer(sc);
  const txt = JSON.stringify(tr);
  writeFileSync(join(dossier, 'traces', sc.nom + '.json'), txt + '\n', 'utf-8');
  total += txt.length;
  const types = {};
  for (const e of tr.evenements) types[e.t] = (types[e.t] || 0) + 1;
  rows.push({ trace: sc.nom, pas: tr.pas, fin: tr.final.over || '(maxSteps)', salle: tr.final.ri + 1, t: +tr.final.t.toFixed(1), evts: tr.evenements.length, ko: (txt.length / 1024).toFixed(0) });
  tr.__types = types;
}
console.table(rows);
console.log('total traces : ' + (total / 1024).toFixed(0) + ' Ko');

// ── vecteurs : de petites séries de valeurs à retrouver (aléatoire, fréquences, accords, collisions, sauvegarde, formats) ──
const V = {};
V.rng = {};
for (const s of [0, 1, 2, 7, 12345, 3735928559, 4294967295]) { const r = makeRng(s); V.rng[s] = Array.from({ length: 24 }, () => r()); }
V.hz = Array.from({ length: 91 }, (_, i) => hzOf(i + 1));
V.accord = [];
for (const [a, b, r] of [[1, 1, 4], [1, 3, 4], [1, 5, 4], [4, 6, 4], [47, 46, 4], [78, 90, 4], [10, 12, 6], [12, 10, 6], [5, 5, 1], [5, 6, 1], [5, 7, 1], [3, 7, 12], [3, 7, 0.5]]) V.accord.push({ a, b, r, v: accordOf(a, b, r) });
V.meilleurChant = [];
for (const [arc, r] of [[1, 4], [2, 4], [3, 4], [4, 4], [5, 4], [6, 4], [45, 4], [46, 4], [47, 4], [48, 4], [78, 4], [79, 4], [20, 4], [20, 30]]) V.meilleurChant.push({ arc, r, v: bestChant(arc, r) });
V.phases = [100, 90, 81, 80.5, 80, 79.9, 61, 60, 59, 41, 40, 39, 21, 20, 19, 1, 0, -5, 150].map(r => ({ refus: r, v: phaseOf(r) }));
V.pression = [0, 10, 50, 80, 100, 130, -5].map(r => ({ refus: r, v: pressureFactor(r) }));
V.montee = [[0, 6], [5.9, 6], [6, 6], [30, 6], [239.9, 6], [10000, 6], [7, 2]].map(([age, phase]) => ({ age, phase, v: levelAt(age, phase) }));
V.difficulte = [];
for (const [pr, lvl, ramp] of [[0.55, 0, 5], [0.7, 3, 5], [1, 10, 5], [1, 10, 0], [1, 10, 10], [1.01, 40, 15]]) V.difficulte.push({ pr, lvl, ramp, v: difficulty(pr, lvl, ramp) });
V.accords = CHANTS.map((c, i) => ({ k: i, v: songChords(i) }));
V.accordNommes = ['C', 'Cm', 'G7', 'Am7', 'Fmaj7', 'Dm7b5', 'Bb', 'F#', 'Gsus4', 'Dadd9', 'Em9', 'A9', 'X'].map(n => ({ nom: n, base: 'C', f0: 261.63, v: chordFreqs(n, 'C', 261.63) }));
V.format = {
  hz: [717.17, 711.67, 358.5849, 100, 99.995, 0.004].map(x => ({ x, v: fmtHz(x) })),
  arc: [1, 9, 10, 46, 91].map(x => ({ x, v: fmtArc(x) })),
  temps: [0, 0.04, 0.05, 9.96, 59.94, 60, 61.5, 599.95, 600, 3725.3, -3].map(x => ({ x, v: fmtTime(x) })),
};
V.collisions = [];
{
  const salles = ROOMS.map(makeRoom);
  const essais = [
    [0, 24, 164, 0, -300, 4, 4], [0, 24, 164, 300, 0, 4, 4], [0, 12 * 8, 12 * 8, 20, 0, 4, 4], [0, 100, 100, -400, -400, 4, 4], [0, 190, 40, 2.5, 600, 4, 4],
    [1, 30, 100, 600, 0, 4, 4], [2, 150, 90, 0, 3, 4, 4], [2, 150, 105, 0, -9, 4, 4], [3, 24 * 8 - 3, 13 * 8 + 3, 0, 5, 4, 4], [4, 40, 40, 5.5, 4.5, 4, 4], [4, 10, 100, -50, 50, 4, 4],
  ];
  for (const [i, x, y, dx, dy, hw, hh] of essais) { const r = moveBox(salles[i], x, y, dx, dy, hw, hh); V.collisions.push({ salle: i, x, y, dx, dy, hw, hh, v: r }); }
}
{
  const mem = {};
  const store = { get: k => (k in mem ? mem[k] : null), set: (k, v) => { mem[k] = v; } };
  const etapes = [];
  const nouveau = () => loadSave(store);
  mem.cps_save_v1 = JSON.stringify({ s: {}, u: [2, 5, 33, 999, 'x', 2.5, 0, 91] });
  mem.cps_v6_best = '123.46';
  let sv = nouveau();
  etapes.push({ op: 'charger(v1 + ancien record)', sortie: JSON.parse(JSON.stringify(sv)) });
  const r1 = recordRun(sv, { time: 200.04, rooms: 3, arcs: [3, 48, 5], frags: 4, won: false });
  writeSave(store, sv);
  etapes.push({ op: 'enregistrer({time:200.04,rooms:3,arcs:[3,48,5],frags:4,won:false})', retour: r1, sortie: JSON.parse(JSON.stringify(sv)) });
  sv = nouveau();
  etapes.push({ op: 'recharger', sortie: JSON.parse(JSON.stringify(sv)) });
  const r2 = recordRun(sv, { time: 90.25, rooms: 7, arcs: [3, 2], frags: 1.9, won: true });
  etapes.push({ op: 'enregistrer({time:90.25,rooms:7,arcs:[3,2],frags:1.9,won:true})', retour: r2, sortie: JSON.parse(JSON.stringify(sv)) });
  const r3 = recordRun(sv, { time: 95, rooms: 5, arcs: [], frags: 0, won: true });
  etapes.push({ op: 'enregistrer({time:95,rooms:5,won:true})', retour: r3, sortie: JSON.parse(JSON.stringify(sv)) });
  wipeSave(store);
  etapes.push({ op: 'effacer puis recharger', sortie: JSON.parse(JSON.stringify(nouveau())) });
  mem.cps_save_v2 = '{ pas du json';
  etapes.push({ op: 'v2 illisible, v1 toujours là', sortie: JSON.parse(JSON.stringify(nouveau())) });
  mem.cps_save_v2 = JSON.stringify({ v: 2, arcanes: [7, 7, 0, 92, 3.5, 'a', 12], fragments: -4, runs: '5', wins: 2.9, best: { time: 'abc', rooms: 99, win: 33.33 }, ignoreV1: true });
  etapes.push({ op: 'v2 abîmé (valeurs hors limites)', sortie: JSON.parse(JSON.stringify(nouveau())) });
  V.sauvegarde = { v1: { s: {}, u: [2, 5, 33, 999, 'x', 2.5, 0, 91] }, ancienRecord: '123.46', etapes };
}
V.phaseArc = PHASE_ARC;
writeFileSync(join(dossier, 'vecteurs.json'), JSON.stringify(V, null, 1) + '\n', 'utf-8');
console.log('specs/vecteurs.json écrit');
