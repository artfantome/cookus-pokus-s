// Marc vu du dessus : déplacement dans 8 directions (vitesse constante, diagonales comprises) et dash.
// V5.5 : le dash allait dans la direction tenue, ou dans celle où Marc regardait si rien n'était tenu.
import { BODY_HALF, HP_MAX } from './config.js';
import { moveBox } from './world.js';

export function makePlayer(room) {
  return {
    x: room.start[0], y: room.start[1], hp: HP_MAX,
    fx: 0, fy: -1,                       // direction regardée (au départ : vers le fond de la salle)
    dashN: 0, dashCd: 0, dashDx: 0, dashDy: -1, dashBuf: 0, dashing: false,
    inv: 0, trail: [],
    chant: 0,                            // chant choisi (0 à 4)
    singing: false, singT: 0, singCd: 0, singBuf: 0, acc: 0,   // chant en cours : temps écoulé, pause avant le suivant, accord du moment
    shotCd: 0, flash: 0,
  };
}

// mv : vecteur de déplacement (longueur <= 1) ; pressDash : appui sur dash ce pas ; fx : drapeaux pour les sons.
// speedMul : part de la vitesse de marche (chanter ralentit) ; le dash n'est pas ralenti.
export function stepPlayer(p, room, mv, pressDash, tune, dt, fx, speedMul = 1) {
  p.inv = Math.max(0, p.inv - dt);
  p.dashCd = Math.max(0, p.dashCd - dt);
  p.dashBuf = pressDash ? 0.12 : Math.max(0, p.dashBuf - dt);   // un appui un peu trop tôt compte quand même
  if (mv.x || mv.y) { const l = Math.hypot(mv.x, mv.y); p.fx = mv.x / l; p.fy = mv.y / l; }

  if (p.dashN <= 0 && p.dashBuf > 0 && p.dashCd <= 0) {
    p.dashDx = p.fx; p.dashDy = p.fy;
    p.dashN = Math.max(1, Math.round(tune.dashTime / dt));
    p.dashCd = Math.max(tune.dashRecharge, p.dashN * dt);       // la recharge court dès le début du dash
    p.dashBuf = 0;
    fx.dash = true;
  }

  let vx, vy;
  if (p.dashN > 0) {
    vx = p.dashDx * tune.dashSpeed; vy = p.dashDy * tune.dashSpeed;
    p.dashN--; p.dashing = true;
    p.trail.push([p.x, p.y]); if (p.trail.length > 4) p.trail.shift();
  } else {
    vx = mv.x * tune.walk * speedMul; vy = mv.y * tune.walk * speedMul;
    p.dashing = false;
    if (p.trail.length) p.trail.shift();
  }
  const r = moveBox(room, p.x, p.y, vx * dt, vy * dt, BODY_HALF, BODY_HALF);
  p.x = r.x; p.y = r.y;
}
