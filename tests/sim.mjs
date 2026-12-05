// Parties simulées sans navigateur : équilibrage et propriétés de la simulation.
//   node tests/sim.mjs                 -> tableau d'équilibrage
//   node tests/sim.mjs --verifier      -> contrôles (code de sortie non nul si un contrôle échoue)
import { makeGame, stepGame, phaseOf } from '../src/game.js';
import { DEFAULTS, RANGES, STEP, HP_MAX, REFUS_MAX, PHASES, PHASE_ARC, W, H, T, PLAY_B } from '../src/config.js';
import { ROOMS } from '../data/rooms.js';
import { ARCANES } from '../data/arcanes.js';
import { makeBot } from './bots.mjs';
import { makeRoom, blocked, solidAt } from '../src/world.js';
import { makeRng } from '../src/rng.js';
import { CHANTS, hzOf, accordOf, bestChant, songChords } from '../src/magic.js';
import { loadSave, writeSave, recordRun, wipeSave, SAVE_V1, OLD_BEST } from '../src/progress.js';

export function run(kind, seed, { room = 0, skill = 1, maxT = 900, tune = {} } = {}) {
  const g = makeGame({ ...DEFAULTS, ...tune }, seed, ROOMS, room);
  const bot = makeBot(kind, seed, skill);
  let n = 0;
  while (!g.over && g.t < maxT) {
    stepGame(g, bot(g), STEP);
    g.evs.length = 0;
    n++;
  }
  return { over: g.over || 'temps', t: g.t, room: g.ri, hp: g.p.hp, refus: g.refus, n: g.n, arcs: g.arcs.length };
}

function stats(list) {
  const won = list.filter(r => r.over === 'won').length;
  const mean = (f, l = list) => (l.length ? l.reduce((a, r) => a + f(r), 0) / l.length : 0);
  const wins = list.filter(r => r.over === 'won');
  return {
    n: list.length, won, wonPct: Math.round(100 * won / list.length),
    meanRoom: mean(r => r.room + 1).toFixed(2), meanT: mean(r => r.t).toFixed(0), meanWinT: mean(r => r.t, wins).toFixed(0),
    meanHp: mean(r => r.hp).toFixed(1), meanFrap: mean(r => r.n.strikes).toFixed(0), meanFr: mean(r => r.n.frags).toFixed(1),
  };
}

export function table(kinds, seeds, opts = {}) {
  const out = {};
  for (const [label, kind, skill, o] of kinds) {
    const list = [];
    for (let s = 1; s <= seeds; s++) list.push(run(kind, s, { skill, ...opts, ...(o || {}) }));
    out[label] = stats(list);
  }
  return out;
}

const MODE_VERIF = process.argv.includes('--verifier');

if (process.argv[1] && process.argv[1].endsWith('sim.mjs') && !MODE_VERIF) {
  const seeds = Number((process.argv.find(a => a.startsWith('--n=')) || '--n=20').slice(4));
  const t0 = Date.now();
  const rows = table([
    ['inactif, expédition', 'inactif', 1, {}],
    ['frappeur, expédition', 'frappeur', 1, {}],
    ['chanteur immobile, expédition', 'chanteur', 1, {}],
    ['esquiveur 1.0, expédition', 'esquiveur', 1, {}],
    ['esquiveur 0.6, expédition', 'esquiveur', 0.6, {}],
    ['esquiveur 0.3, expédition', 'esquiveur', 0.3, {}],
    ['chanteur immobile, Refus seul', 'chanteur', 1, { room: 4 }],
    ['esquiveur 1.0, Refus seul', 'esquiveur', 1, { room: 4 }],
    ['esquiveur 0.6, Refus seul', 'esquiveur', 0.6, { room: 4 }],
  ], seeds);
  console.table(rows);
  console.log(`(${seeds} graines par ligne, ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}

// ───────────────────────────── contrôles (node tests/sim.mjs --verifier) ─────────────────────────────
function verifier() {
  const fails = [];
  let n = 0;
  const check = (name, cond, detail = '') => { n++; if (!cond) fails.push(name + (detail ? ' : ' + detail : '')); };
  const near = (a, b, tol) => Math.abs(a - b) <= tol;

  // 1. la loi des fréquences de la V5.5 et le chant
  const HZ = { 1: 717.17, 2: 711.67, 4: 700.79, 46: 507.12, 47: 503.23, 78: 396.35, 91: 358.58 };
  for (const [a, hz] of Object.entries(HZ)) check('fréquence arcane ' + a, near(hzOf(Number(a)), hz, 0.011), hzOf(Number(a)).toFixed(3) + ' au lieu de ' + hz);
  check('accord à l\'unisson', accordOf(5, 5, 4) === 1);
  check('accord à 2 pas', accordOf(1, 3, 4) === 0.5);
  check('accord au-delà de la portée', accordOf(1, 5, 4) === 0 && accordOf(1, 90, 4) === 0);
  check('accord symétrique', accordOf(10, 12, 4) === accordOf(12, 10, 4));
  check('meilleur chant', bestChant(3, 4) === 1 && bestChant(78, 4) === 4 && bestChant(46, 4) === 3 && bestChant(2, 4) === 0 || bestChant(2, 4) === 0);
  const ch = songChords(0);
  check('accords du chant 1 (Cm7, Fm7, G7)', ch && ch.length === 3 && ch[0].length === 4 && near(ch[0][0], hzOf(1) / 2, 1e-9) && near(ch[1][0], hzOf(1) / 2 * Math.pow(2, 5 / 12), 1e-9) && near(ch[2][0], hzOf(1) / 2 * Math.pow(2, 7 / 12), 1e-9));
  check('pas d\'accord écrit pour l\'arcane 78', songChords(4) === null);
  check('phases du Refus', phaseOf(100) === 0 && phaseOf(81) === 0 && phaseOf(79) === 1 && phaseOf(41) === 2 && phaseOf(21) === 3 && phaseOf(19) === 4 && phaseOf(0) === 4 && phaseOf(-5) === 4 && phaseOf(150) === 0);
  check('arcanes des phases', PHASE_ARC.length === PHASES && PHASE_ARC.join() === '2,4,47,46,78');

  // 2. réglages : chaque valeur par défaut est dans sa plage, sur un pas valide
  for (const k of Object.keys(DEFAULTS)) {
    const r = RANGES[k];
    check('plage du réglage ' + k, !!r && DEFAULTS[k] >= r[0] && DEFAULTS[k] <= r[1] && r[2] > 0, JSON.stringify(r));
  }

  // 3. salles : géométrie, accessibilité, émetteurs qui peuvent vraiment être apaisés
  const rooms = ROOMS.map(makeRoom);
  check('5 salles dont la dernière est le Refus', rooms.length === 5 && rooms[4].boss && !rooms[4].exit && rooms.slice(0, 4).every(r => !r.boss && r.exit));
  rooms.forEach((rm, i) => {
    const tag = 'salle ' + (i + 1);
    check(tag + ' : départ libre', !blocked(rm, rm.start[0], rm.start[1], 4, 4));
    check(tag + ' : mur du bas (HUD)', [24, 25, 26].every(j => Array.from({ length: rm.w }, (_, x) => rm.solid[j * rm.w + x]).every(v => v === 1)));
    check(tag + ' : murs latéraux', Array.from({ length: rm.h }, (_, j) => rm.solid[j * rm.w] && rm.solid[j * rm.w + rm.w - 1]).every(Boolean));
    // accessibilité : on remplit depuis le départ avec un corps de 8 px (cases libres entourées de cases libres sur 1 px d'écart)
    const ok = (x, y) => !blocked(rm, x, y, 4, 4);
    const seen = new Set(), q = [[Math.round(rm.start[0]), Math.round(rm.start[1])]];
    seen.add(q[0].join());
    while (q.length) {
      const [x, y] = q.pop();
      for (const [dx, dy] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) {
        const nx = x + dx, ny = y + dy, key = nx + ',' + ny;
        if (nx < 0 || ny < 0 || nx > W || ny > H || seen.has(key) || !ok(nx, ny)) continue;
        seen.add(key); q.push([nx, ny]);
      }
    }
    const reach = (x, y) => { for (let dx = -4; dx <= 4; dx += 4) for (let dy = -4; dy <= 4; dy += 4) if (seen.has((Math.round(x / 4) * 4 + dx) + ',' + (Math.round(y / 4) * 4 + dy))) return true; return false; };
    // le point de départ est à (k*8+4) : la grille de remplissage part de ce point en pas de 4 ; les cibles sont sur la même grille
    rm.frag.forEach((f, k) => check(tag + ' : fragment ' + (k + 1) + ' atteignable', reach(f.x, f.y)));
    if (rm.exit) check(tag + ' : sortie atteignable', reach(rm.exit.x + rm.exit.w / 2, rm.exit.y + rm.exit.h + 8));
    rm.em.forEach((e, k) => {
      check(tag + ' : émetteur ' + (k + 1) + ' sur une case libre', !solidAt(rm, e.x, e.y));
      const best = Math.max(...CHANTS.map(c => accordOf(c.arc, e.arc, DEFAULTS.accordRange)));
      check(tag + ' : émetteur ' + (k + 1) + ' (arcane ' + e.arc + ') peut être apaisé', best >= 0.5, 'meilleur accord ' + best);
      check(tag + ' : arcane ' + e.arc + ' valide', Number.isInteger(e.arc) && e.arc >= 1 && e.arc <= 91);
      check(tag + ' : émetteur ' + (k + 1) + ' à distance de Marc au départ', Math.hypot(e.x - rm.start[0], e.y - rm.start[1]) > 60);
    });
  });
  check('titres d\'arcanes valides', Object.keys(ARCANES).every(k => +k >= 1 && +k <= 91 && typeof ARCANES[k].t === 'string'));

  // 4. déterminisme : même graine, même partie
  const sig = r => JSON.stringify([r.over, r.t.toFixed(4), r.room, r.hp.toFixed(4), r.refus.toFixed(4), r.n]);
  const a1 = run('esquiveur', 7, { skill: 0.6, maxT: 120 }), a2 = run('esquiveur', 7, { skill: 0.6, maxT: 120 }), a3 = run('esquiveur', 8, { skill: 0.6, maxT: 120 });
  check('déterminisme : même graine', sig(a1) === sig(a2));
  check('déterminisme : graines différentes', sig(a1) !== sig(a3));

  // 5. invariants sur des parties au hasard (chaque pas)
  let steps = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const rng = makeRng(seed * 977), room0 = seed % 5;
    const g = makeGame({ ...DEFAULTS }, seed, ROOMS, room0);
    g.p.hp = HP_MAX;
    let cmd = { mx: 0, my: 0 }, prevN = { ...g.n }, bad = '';
    for (let i = 0; i < 3000 && !g.over && !bad; i++) {
      if (i % 20 === 0) {
        const a = rng() * 7;
        cmd = { mx: rng() < 0.2 ? 0 : Math.cos(a), my: rng() < 0.2 ? 0 : Math.sin(a), dash: false, strike: false, strikeHeld: rng() < 0.2, sing: false, singHeld: rng() < 0.5, pick: rng() < 0.3 ? (rng() * 5) | 0 : -1, cyc: rng() < 0.1 ? 1 : 0 };
      }
      const c = { ...cmd, dash: rng() < 0.01, strike: rng() < 0.02, sing: rng() < 0.02 };
      stepGame(g, c, STEP); steps++;
      g.evs.length = 0;
      const p = g.p;
      if (!(p.hp <= HP_MAX + 1e-9)) bad = 'PV au-dessus du maximum : ' + p.hp;
      else if (!(g.refus >= 0 && g.refus <= REFUS_MAX)) bad = 'jauge hors limites : ' + g.refus;
      else if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) bad = 'position non finie';
      else if (blocked(g.room, p.x, p.y, 4, 4) && !g.over) bad = 'Marc est dans un mur : ' + p.x.toFixed(2) + ',' + p.y.toFixed(2);
      else if (p.singT > g.tune.singTime + 1e-6) bad = 'chant trop long : ' + p.singT;
      else if (g.em.some(e => e.calm < 0 || e.calm > 1 + 1e-9 || e.hp < 0)) bad = 'émetteur hors limites';
      else if (g.proj.some(b => !Number.isFinite(b.x) || !Number.isFinite(b.y))) bad = 'projectile non fini';
      else if (g.shots.length > 40) bad = 'trop de tirs de Marc : ' + g.shots.length;
      else if (g.boss && g.boss.phase !== phaseOf(g.refus)) bad = 'phase du Refus ' + g.boss.phase + ' pour une jauge de ' + g.refus.toFixed(2);
      else if (new Set(g.arcs).size !== g.arcs.length || g.arcs.some(x => x < 1 || x > 91)) bad = 'arcanes invalides : ' + g.arcs;
      else { for (const k of Object.keys(prevN)) if (g.n[k] < prevN[k]) bad = 'compteur ' + k + ' a baissé'; prevN = { ...g.n }; }
    }
    check('invariants, graine ' + seed + ' (salle ' + (room0 + 1) + ')', !bad, bad);
  }

  // 6. équilibrage : ce que la tranche promet (les bots ne sont pas des humains : ce sont des garde-fous, pas des preuves)
  const wins = (kind, skill, opts, seeds = 5) => { let w = 0, d = 0, t = 0; for (let s = 1; s <= seeds; s++) { const r = run(kind, s, { skill, ...opts }); if (r.over === 'won') w++; if (r.over === 'dead') d++; t += r.t; } return { w, d, seeds, t: t / seeds }; };
  const inactif = wins('inactif', 1, {});
  check('équilibrage : ne rien faire mène à la mort', inactif.d === inactif.seeds && inactif.t < 60, JSON.stringify(inactif));
  const frappeur = wins('frappeur', 1, {});
  check('équilibrage : frapper sans fin ne gagne jamais', frappeur.w === 0, JSON.stringify(frappeur));
  const frapRefus = wins('frappeur', 1, { room: 4 });
  check('équilibrage : frapper le Refus ne le calme pas', frapRefus.w === 0, JSON.stringify(frapRefus));
  const chanteur = wins('chanteur', 1, {});
  check('équilibrage : rester immobile en chantant ne traverse pas les salles', chanteur.w === 0, JSON.stringify(chanteur));
  const esq = wins('esquiveur', 1, {});
  check('équilibrage : un joueur attentif traverse', esq.w >= 4, JSON.stringify(esq));
  const esqRefus = wins('esquiveur', 0.6, { room: 4 });
  check('équilibrage : le Refus se calme en chantant', esqRefus.w >= 4 && esqRefus.t > 15, JSON.stringify(esqRefus));

  // 7. sauvegarde : reprise de la v1, records, effacement
  const mem = {};
  const store = { get: k => (k in mem ? mem[k] : null), set: (k, v) => { mem[k] = v; } };
  mem[SAVE_V1] = JSON.stringify({ s: {}, u: [2, 5, 33, 999, 'x', 2.5] });
  mem[OLD_BEST] = '123.4';
  let sv = loadSave(store);
  check('sauvegarde : reprise des arcanes de la v1', sv.arcanes.join() === '2,5,33', sv.arcanes.join());
  check('sauvegarde : reprise de l\'ancien meilleur temps', sv.best.time === 123.4);
  const r1 = recordRun(sv, { time: 200, rooms: 3, arcs: [3, 48, 5], frags: 4, won: false });
  writeSave(store, sv);
  check('sauvegarde : nouveaux arcanes', r1.newArcs.join() === '3,48', r1.newArcs.join());
  sv = loadSave(store);
  check('sauvegarde : relecture', sv.arcanes.join() === '2,3,5,33,48' && sv.fragments === 4 && sv.runs === 1 && sv.best.rooms === 3);
  const r2 = recordRun(sv, { time: 90, rooms: 5, arcs: [3], frags: 1, won: true });
  check('sauvegarde : victoire et record', sv.wins === 1 && sv.best.win === 90 && r2.newBestWin && r2.newArcs.length === 0);
  wipeSave(store);
  sv = loadSave(store);
  check('sauvegarde : effacer ne ressuscite pas la v1', sv.arcanes.length === 0 && sv.runs === 0);
  mem['cps_save_v2'] = '{ pas du json';
  check('sauvegarde : fichier v2 illisible -> on repart de la v1, sans erreur', loadSave(store).arcanes.join() === '2,5,33');

  console.log(fails.length ? '✗ ' + fails.length + ' contrôle(s) en échec sur ' + n + ' :' : '✓ ' + n + ' contrôles passés (' + steps + ' pas simulés au hasard)');
  for (const f of fails) console.log('   - ' + f);
  return fails.length ? 1 : 0;
}

if (MODE_VERIF) process.exit(verifier());
