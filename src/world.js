// Salle et collisions. Une salle suit le format de la V5.5 : r = [x, y, l, h, symbole] sur grille de tuiles.
// Seul « # » (mur plein) est lu comme obstacle. Les autres champs de la salle (V6.0) :
//   x : rectangle de sortie en tuiles [x, y, l, h] (un trou dans le mur du haut) ; absent = pas de sortie (salle du Refus)
//   e : émetteurs [{ k: 'ligne' | 'couronne', x, y, arc }] (tuiles) ; f : fragments [[x, y]] (tuiles) ; boss : vrai pour la salle du Refus
import { T } from './config.js';

export function makeRoom(def) {
  const w = def.w, h = def.h, solid = new Uint8Array(w * h);
  for (const [x, y, rw, rh, c] of def.r) {
    if (c !== '#') continue;
    for (let j = y; j < y + rh; j++) {
      for (let i = x; i < x + rw; i++) { if (i >= 0 && j >= 0 && i < w && j < h) solid[j * w + i] = 1; }
    }
  }
  const mid = (a) => (a + 0.5) * T;
  return {
    name: def.n, w, h, solid, start: [mid(def.s[0]), mid(def.s[1])],
    exit: def.x ? { x: def.x[0] * T, y: def.x[1] * T, w: def.x[2] * T, h: def.x[3] * T } : null,
    em: (def.e || []).map(e => ({ k: e.k, x: mid(e.x), y: mid(e.y), arc: e.arc })),
    frag: (def.f || []).map(f => ({ x: mid(f[0]), y: mid(f[1]) })),
    boss: !!def.boss,
  };
}

export function solidAt(room, px, py) {
  const i = Math.floor(px / T), j = Math.floor(py / T);
  if (i < 0 || j < 0 || i >= room.w || j >= room.h) return true;
  return room.solid[j * room.w + i] === 1;
}

// Boîte centrée en (x, y), demi-côtés hw et hh. Valable tant que la boîte ne dépasse pas une tuile.
export function blocked(room, x, y, hw, hh) {
  const e = 1e-3;
  return solidAt(room, x - hw, y - hh) || solidAt(room, x + hw - e, y - hh)
    || solidAt(room, x - hw, y + hh - e) || solidAt(room, x + hw - e, y + hh - e);
}

// Avance par sous-pas de 2 px au plus (pas de traversée de mur, même à 600 px/s), un axe après l'autre : on glisse le long des murs.
export function moveBox(room, x, y, dx, dy, hw, hh) {
  let hitX = false, hitY = false;
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 2));
  const sx = dx / n, sy = dy / n;
  for (let k = 0; k < n; k++) {
    if (sx) {
      if (!blocked(room, x + sx, y, hw, hh)) x += sx;
      else { hitX = true; x = nudge(room, x, y, sx, 0, hw, hh); }
    }
    if (sy) {
      if (!blocked(room, x, y + sy, hw, hh)) y += sy;
      else { hitY = true; y = nudge(room, x, y, 0, sy, hw, hh); }
    }
  }
  return { x, y, hitX, hitY };
}

// Colle la boîte au mur par pas de 0,25 px.
function nudge(room, x, y, sx, sy, hw, hh) {
  const ex = Math.sign(sx) * 0.25, ey = Math.sign(sy) * 0.25;
  for (let i = 0; i < 8; i++) {
    if (sx) { if (blocked(room, x + ex, y, hw, hh)) break; x += ex; }
    else { if (blocked(room, x, y + ey, hw, hh)) break; y += ey; }
  }
  return sx ? x : y;
}

// Un point est-il dans le rectangle de sortie de la salle ?
export function inExit(room, x, y) {
  const e = room.exit;
  return !!e && x >= e.x && x < e.x + e.w && y >= e.y && y < e.y + e.h + T;
}
