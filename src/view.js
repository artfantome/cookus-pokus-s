// Ce qui se voit sans changer le jeu : secousses, flash, particules, textes qui flottent, messages.
// Rien ici ne touche la simulation : on peut tout couper (secousses, flashs) sans changer une partie.
// Le hasard d'ici (Math.random) ne sert qu'au dessin : il n'entre jamais dans la simulation, qui a sa propre graine.

const MAX_PARTS = 220;

export function makeView() {
  return { shake: 0, flash: 0, flashCol: '#ff3b1f', toasts: [], parts: [], floats: [], freeze: 0, endT: 0, seen: {} };
}

// Un message court au milieu de l'écran. Un même texte n'est jamais affiché deux fois en même temps ; trois messages au plus.
export function pushToast(v, s, col, life = 2.6) {
  const same = v.toasts.find(o => o.s === s);
  if (same) { same.t = Math.max(same.t, life); return; }
  v.toasts.push({ s, col: col || '#ffcf30', t: life, life });
  while (v.toasts.length > 3) v.toasts.shift();
}

// Un petit texte qui monte depuis un point du monde (« +3 », « −2 », « ARC 03 »).
export function floatText(v, x, y, s, col, life = 0.9) {
  v.floats.push({ x, y, s, col, t: life, life });
  if (v.floats.length > 24) v.floats.shift();
}

// Une gerbe de carrés : n particules, vitesse max `speed` px/s, durée `life` s, gravité `grav` px/s².
export function burst(v, x, y, col, n, speed = 70, life = 0.5, grav = 0) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = speed * (0.35 + Math.random() * 0.65);
    v.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: life * (0.6 + Math.random() * 0.4), life, col, grav, sz: Math.random() < 0.3 ? 2 : 1 });
  }
  if (v.parts.length > MAX_PARTS) v.parts.splice(0, v.parts.length - MAX_PARTS);
}

// Les messages s'éteignent partout (menus compris) ; le reste ne bouge que pendant le jeu.
export function stepToasts(v, dt) {
  for (let i = v.toasts.length - 1; i >= 0; i--) { v.toasts[i].t -= dt; if (v.toasts[i].t <= 0) v.toasts.splice(i, 1); }
}

export function stepView(v, dt) {
  v.shake = Math.max(0, v.shake - dt);
  v.flash = Math.max(0, v.flash - dt);
  stepToasts(v, dt);
  for (let i = v.floats.length - 1; i >= 0; i--) {
    const f = v.floats[i];
    f.t -= dt; f.y -= 16 * dt;
    if (f.t <= 0) v.floats.splice(i, 1);
  }
  for (let i = v.parts.length - 1; i >= 0; i--) {
    const q = v.parts[i];
    q.t -= dt;
    if (q.t <= 0) { v.parts.splice(i, 1); continue; }
    q.vy += q.grav * dt; q.x += q.vx * dt; q.y += q.vy * dt;
    q.vx *= 1 - Math.min(1, 2.2 * dt); q.vy *= 1 - Math.min(1, 2.2 * dt);
  }
}
