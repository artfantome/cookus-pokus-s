// Rejoue les traces de specs/traces avec la simulation web et compare : c'est la référence de la comparaison que font les portages.
//   node tests/rejouer_traces.mjs [nom-de-trace]
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { makeGame, stepGame } from '../src/game.js';
import { STEP } from '../src/config.js';
import { ROOMS } from '../data/rooms.js';

const ici = dirname(fileURLToPath(import.meta.url));
const dossier = join(ici, '..', 'specs', 'traces');
const TOL = 1e-6;
const near = (a, b) => Math.abs(a - b) <= TOL * Math.max(1, Math.abs(a), Math.abs(b));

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

function diff(a, b, path, out) {
  if (out.length > 5) return;
  if (typeof a === 'number' && typeof b === 'number') { if (!near(a, b)) out.push(path + ' : ' + a + ' ≠ ' + b); return; }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) { out.push(path + ' : longueur ' + a.length + ' ≠ ' + b.length); return; }
    a.forEach((v, i) => diff(v, b[i], path + '[' + i + ']', out));
    return;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], path + '.' + k, out);
    return;
  }
  if (a !== b) out.push(path + ' : ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b));
}

function rejouer(tr) {
  const g = makeGame(tr.tune, tr.graine, ROOMS, tr.salle0);
  const evs = [];
  const take = k => { for (const e of g.evs) evs.push({ pas: k, ...e }); g.evs.length = 0; };
  take(0);
  const pts = new Map(tr.points.map(p => [p.k, p.e]));
  let k = 0;
  const errs = [];
  const check = () => { if (pts.has(k)) { const d = []; diff(pts.get(k), snap(g), 'pas' + k, d); if (d.length) errs.push(...d.slice(0, 3)); } };
  check();
  for (const [n, mx, my, f, pick, cyc] of tr.cmds) {
    const cmd = { mx, my, dash: !!(f & 1), strike: !!(f & 2), strikeHeld: !!(f & 4), sing: !!(f & 8), singHeld: !!(f & 16), pick, cyc };
    for (let i = 0; i < n; i++) { stepGame(g, cmd, STEP); k++; take(k); check(); if (errs.length > 8) break; }
    if (errs.length > 8) break;
  }
  if (k !== tr.pas) errs.push('nombre de pas ' + k + ' ≠ ' + tr.pas);
  const d = [];
  diff(tr.evenements, evs, 'evenements', d);
  errs.push(...d.slice(0, 5));
  return errs;
}

const only = process.argv[2];
let bad = 0, n = 0;
for (const f of readdirSync(dossier).filter(f => f.endsWith('.json')).sort()) {
  if (only && !f.includes(only)) continue;
  const tr = JSON.parse(readFileSync(join(dossier, f), 'utf-8'));
  const errs = rejouer(tr);
  n++;
  if (errs.length) { bad++; console.log('✗ ' + tr.nom); errs.slice(0, 6).forEach(e => console.log('    ' + e)); }
  else console.log('✓ ' + tr.nom + ' (' + tr.pas + ' pas, ' + tr.points.length + ' points, ' + tr.evenements.length + ' évènements)');
}
console.log(bad ? '✗ ' + bad + ' trace(s) en échec sur ' + n : '✓ ' + n + ' traces rejouées à l\'identique');
process.exit(bad ? 1 : 0);
