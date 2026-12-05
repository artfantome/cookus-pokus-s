// Couche d'entrée unique : clavier, souris, manette et tactile fusionnés en actions.
// Le jeu ne lit jamais une touche : il lit move(), held('strike') et take('dash').
// (V5.5 : chaque système posait ses propres écouteurs clavier ; ici, un seul endroit.)
//
// Actions : déplacer, dash (appui), frapper (appui, ou maintenu pour enchaîner), chanter (appui, ou maintenu pour enchaîner),
// chant suivant / précédent, choisir le chant 1 à 5. Interface : pause, réglages, plein écran, son.

const kb = { left: 0, right: 0, up: 0, down: 0, dash: 0, strike: 0, sing: 0 };
const pad = { x: 0, y: 0, dash: 0, strike: 0, sing: 0, prev: [] };
const touch = { x: 0, y: 0, dash: 0, strike: 0, sing: 0 };
const mouse = { dash: 0, strike: 0 };
const ev = { dash: 0, strike: 0, sing: 0, next: 0, prev: 0, pause: 0, settings: 0, any: 0, full: 0, mute: 0, ok: 0 };
const picks = [];            // chants choisis au clavier (0 à 4), dans l'ordre des appuis
let uiOnly = false;
let clickFilter = null;      // main.js : renvoie vrai quand le clic tombe sur un élément du HUD (il ne frappe pas)

// Touches de jeu, comme la V5.5 (QWERTY et AZERTY). Les commandes d'interface sont dans SPECIAL.
const KEYMAP = {
  arrowleft: 'left', a: 'left', q: 'left',
  arrowright: 'right', d: 'right',
  arrowup: 'up', w: 'up', z: 'up',
  arrowdown: 'down', s: 'down',
  x: 'dash', l: 'dash',
  c: 'strike', k: 'strike', ' ': 'strike',
  v: 'sing', g: 'sing', shift: 'sing',
  e: 'next', r: 'prev',
};
const SPECIAL = { escape: 'pause', p: 'pause', f2: 'settings', f: 'full', m: 'mute' };
const PRESS = { dash: 1, strike: 1, sing: 1, next: 1, prev: 1 };   // actions qui comptent un appui (en plus d'être maintenues)

const isField = t => !!t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || '');
const onStage = t => !!(t && t.closest && t.closest('#stage'));

function clearHeld() {
  for (const k in kb) kb[k] = 0;
  touch.x = touch.y = 0; touch.dash = touch.strike = touch.sing = 0;
  mouse.dash = mouse.strike = 0;
}

export function setClickFilter(fn) { clickFilter = fn; }
export function setUiOnly(on) { uiOnly = !!on; if (on) clearHeld(); }
export function clearEvents() { for (const k in ev) ev[k] = 0; picks.length = 0; }
export function take(name) { if (ev[name] > 0) { ev[name]--; return true; } return false; }

// Chant choisi au clavier : 0 à 4, ou -1 s'il n'y a rien en attente.
export function takePick() { return picks.length ? picks.shift() : -1; }
export function pushPick(k) { picks.push(k); }

// Chant suivant (+1) ou précédent (-1) : somme des appuis en attente.
export function takeCycle() {
  const n = ev.next - ev.prev;
  ev.next = ev.prev = 0;
  return Math.max(-4, Math.min(4, n));
}

// Une action est-elle tenue, quelle que soit la source ?
export function held(name) {
  return !!(kb[name] || pad[name] || touch[name] || mouse[name]);
}

function onKeyDown(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  const sp = SPECIAL[k];
  if (sp) {
    // Les lettres ne doivent pas gêner la frappe dans un champ ; Échap et F2 passent toujours.
    if (k !== 'escape' && k !== 'f2' && isField(e.target)) return;
    if (!e.repeat) ev[sp]++;
    e.preventDefault();
    return;
  }
  if (isField(e.target)) return;
  if (!e.repeat) ev.any++;                       // « n'importe quelle touche » sert aux écrans de fin, menus compris
  if (uiOnly) return;
  // Chiffres 1 à 5 par leur position (e.code) : sur AZERTY la rangée du haut ne donne pas des chiffres sans Maj.
  const dm = /^(?:Digit|Numpad)([1-5])$/.exec(e.code || '');
  if (dm) { e.preventDefault(); if (!e.repeat) picks.push(Number(dm[1]) - 1); return; }
  const a = KEYMAP[k];
  if (!a) return;
  e.preventDefault();
  if (!kb[a] && PRESS[a]) ev[a]++;
  kb[a] = 1;
}

function onKeyUp(e) {
  const a = KEYMAP[e.key.toLowerCase()];
  if (a) kb[a] = 0;
}

// Souris : molette cliquée = dash ; clic gauche sur la scène = frapper (maintenu : enchaîne) ; molette = chant suivant / précédent.
function onMouseDown(e) {
  if (e.button !== 1) return;
  e.preventDefault();
  if (uiOnly) return;
  if (!mouse.dash) ev.dash++;
  mouse.dash = 1;
}

function onMouseUp(e) { if (e.button === 1) mouse.dash = 0; }

function onPointerDown(e) {
  if (e.pointerType === 'touch') { document.documentElement.classList.add('touch'); return; }
  if (e.pointerType !== 'mouse' || e.button !== 0 || uiOnly || !onStage(e.target)) return;
  if (clickFilter && clickFilter(e)) return;
  if (!mouse.strike) ev.strike++;
  mouse.strike = 1;
}

export function initInput() {
  addEventListener('keydown', onKeyDown);
  addEventListener('keyup', onKeyUp);
  addEventListener('mousedown', onMouseDown);
  addEventListener('mouseup', onMouseUp);
  addEventListener('pointerdown', onPointerDown, true);
  addEventListener('pointerup', e => { if (e.pointerType === 'mouse' && e.button === 0) mouse.strike = 0; }, true);
  addEventListener('auxclick', e => { if (e.button === 1) e.preventDefault(); });
  addEventListener('wheel', e => {
    if (uiOnly || !onStage(e.target) || !e.deltaY) return;
    e.preventDefault();
    ev[e.deltaY > 0 ? 'next' : 'prev']++;
  }, { passive: false });
  addEventListener('contextmenu', e => { if (onStage(e.target)) e.preventDefault(); });
  addEventListener('blur', clearHeld);
}

// Manette : stick gauche ou croix pour bouger, A = frapper, B = dash (comme la V5.5), X = chanter,
// LB / RB = chant précédent / suivant, Start = pause.
export function poll() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  let gp = null;
  for (let i = 0; i < pads.length; i++) { if (pads[i]) { gp = pads[i]; break; } }
  if (!gp) {
    pad.x = pad.y = 0; pad.dash = pad.strike = pad.sing = 0; pad.prev = [];
    return;
  }
  const b = i => !!(gp.buttons[i] && gp.buttons[i].pressed);
  let ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
  const m = Math.hypot(ax, ay);
  if (m < 0.25) { ax = ay = 0; } else { const s = Math.min(1, (m - 0.25) / 0.75) / m; ax *= s; ay *= s; }
  const dx = (b(15) ? 1 : 0) - (b(14) ? 1 : 0), dy = (b(13) ? 1 : 0) - (b(12) ? 1 : 0);
  if (dx || dy) { const l = Math.hypot(dx, dy); ax = dx / l; ay = dy / l; }
  pad.x = ax; pad.y = ay;
  pad.strike = b(0) ? 1 : 0; pad.dash = b(1) ? 1 : 0; pad.sing = b(2) ? 1 : 0;
  const now = [];
  for (let i = 0; i < 16; i++) now[i] = b(i);
  if (!uiOnly) {
    if (now[1] && !pad.prev[1]) ev.dash++;
    if (now[0] && !pad.prev[0]) ev.strike++;
    if (now[2] && !pad.prev[2]) ev.sing++;
    if (now[5] && !pad.prev[5]) ev.next++;
    if (now[4] && !pad.prev[4]) ev.prev++;
  }
  if (now[9] && !pad.prev[9]) ev.pause++;
  if (now[0] && !pad.prev[0]) ev.ok++;           // A valide les paroles du Hibou
  if (now.some((v, i) => v && !pad.prev[i] && i !== 9)) ev.any++;
  pad.prev = now;
}

// Vecteur de déplacement : longueur 1 au maximum, diagonales comprises. La source la plus engagée l'emporte.
export function move() {
  let kx = kb.right - kb.left, ky = kb.down - kb.up;
  if (kx || ky) { const l = Math.hypot(kx, ky); kx /= l; ky /= l; }
  let best = { x: kx, y: ky }, bm = Math.hypot(kx, ky);
  for (const s of [pad, touch]) {
    const mm = Math.hypot(s.x, s.y);
    if (mm > bm) { best = { x: s.x, y: s.y }; bm = mm; }
  }
  return best;
}

// Commandes tactiles : stick flottant dans la moitié gauche de l'écran ; à droite, DASH, FRAPPER, CHANTER et CHANT ▶.
export function bindTouch({ zone, base, thumb, dash, strike, sing, next }) {
  const R = 44;
  let id = null, ox = 0, oy = 0;
  const show = on => { base.style.display = thumb.style.display = on ? 'block' : 'none'; };
  const place = (cx, cy, tx, ty) => {
    base.style.left = cx + 'px'; base.style.top = cy + 'px';
    thumb.style.left = tx + 'px'; thumb.style.top = ty + 'px';
  };
  zone.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || uiOnly) return;
    e.preventDefault();
    id = e.pointerId; ox = e.clientX; oy = e.clientY;
    try { zone.setPointerCapture(id); } catch (_) { /* sans capture : le glissement reste suivi dans la zone */ }
    touch.x = touch.y = 0;
    place(ox, oy, ox, oy); show(true);
  });
  zone.addEventListener('pointermove', e => {
    if (e.pointerId !== id) return;
    let dx = e.clientX - ox, dy = e.clientY - oy;
    const m = Math.hypot(dx, dy);
    if (m > R) { const k = (m - R) / m; ox += dx * k; oy += dy * k; dx = e.clientX - ox; dy = e.clientY - oy; }   // le centre suit le pouce
    if (Math.hypot(dx, dy) < 8) { touch.x = touch.y = 0; }
    else { touch.x = dx / R; touch.y = dy / R; const l = Math.hypot(touch.x, touch.y); if (l > 1) { touch.x /= l; touch.y /= l; } }
    place(ox, oy, ox + touch.x * R, oy + touch.y * R);
  });
  const end = e => {
    if (e.pointerId !== id) return;
    id = null; touch.x = touch.y = 0; show(false);
  };
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);

  // Bouton tenu : compte un appui à la pose du doigt, reste « tenu » jusqu'au relâchement.
  const holdButton = (el, key) => {
    el.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (uiOnly) return;
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* idem */ }
      if (!touch[key]) ev[key]++;
      touch[key] = 1; el.classList.add('on');
    });
    const up = () => { touch[key] = 0; el.classList.remove('on'); };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
  };
  holdButton(dash, 'dash');
  if (strike) holdButton(strike, 'strike');
  if (sing) holdButton(sing, 'sing');
  if (next) {
    next.addEventListener('pointerdown', e => { e.preventDefault(); if (!uiOnly) { ev.next++; next.classList.add('on'); } });
    const up = () => next.classList.remove('on');
    next.addEventListener('pointerup', up);
    next.addEventListener('pointercancel', up);
  }
}
