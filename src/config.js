// Constantes de la tranche jouable V6.0.
// Les valeurs marquées « V5.5 » sont lues dans le code de la V5.5 livrée ; les autres sont des valeurs de départ, à régler en test
// (le panneau RÉGLAGES du jeu les change en direct).

export const W = 384;           // largeur du monde en pixels de jeu : 16:9, 48 tuiles de 8 px
export const H = 216;           // hauteur : 27 tuiles
export const T = 8;             // taille d'une tuile (V5.5 : 8 px)
export const STEP = 1 / 60;     // pas de simulation fixe

export const HP_MAX = 20;       // V5.5 : Marc 20 PV
export const HIT = 2;           // V5.5 : 2 PV par coup
export const INVULN = 1.2;      // V5.5 : 1,2 s d'invulnérabilité après un coup
export const HURT_HALF = 3;     // V5.5 : demi-boîte de contact joueur/projectile (6 x 6)
export const BODY_HALF = 4;     // boîte du corps contre les murs : 8 x 8

export const DEFAULTS = {
  walk: 120,          // px/s. V5.5 : marche de la plateforme 90 (x1,2 = 108) ; arène d'esquive 190 px/s (environ 0,5 écran/s)
  dashSpeed: 330,     // px/s. V5.5 : 240 (x1,2 = 288)
  dashTime: 0.15,     // s. V5.5 : 0,15
  dashRecharge: 0.8,  // s. Nouveau : sans sol, la recharge passe par un délai
  dashInvuln: 1,      // 1 = invulnérable pendant le dash. Nouveau, à juger
  pressure: 100,      // 0..100, jauge du Refus. V5.5 : pression = 0,55 + 0,0045 x Refus
  pattern: 0,         // 0 = rotation automatique, 1..5 = motif verrouillé
  phase: 6,           // s par motif. V5.5 : 5 s (+0,4 s par mauvais choix)
  ramp: 5,            // % de montée par niveau (un niveau = une durée de motif). 5 = règle de la V5.5 ; 0 = pas de montée
};

export const RANGES = {   // [min, max, pas]
  walk: [60, 240, 5],
  dashSpeed: [150, 600, 10],
  dashTime: [0.06, 0.3, 0.01],
  dashRecharge: [0.2, 3, 0.05],
  dashInvuln: [0, 1, 1],
  pressure: [0, 100, 1],
  pattern: [0, 5, 1],
  phase: [2, 15, 1],
  ramp: [0, 15, 1],
};
