// Constantes de la tranche jouable V6.0.
// Les valeurs marquées « V5.5 » sont lues dans le code de la V5.5 livrée ; les autres sont des valeurs de départ, à régler en test
// (le panneau RÉGLAGES du jeu change celles qui sont dans DEFAULTS en direct).

export const W = 384;           // largeur du monde en pixels de jeu : 16:9, 48 tuiles de 8 px
export const H = 216;           // hauteur : 27 tuiles
export const T = 8;             // taille d'une tuile (V5.5 : 8 px)
export const STEP = 1 / 60;     // pas de simulation fixe
export const PLAY_B = 192;      // bas du terrain : en dessous, un mur de 3 tuiles porte le HUD

export const HP_MAX = 20;       // V5.5 : Marc 20 PV
export const HIT = 2;           // V5.5 : 2 PV par coup
export const INVULN = 1.2;      // V5.5 : 1,2 s d'invulnérabilité après un coup
export const HURT_HALF = 3;     // V5.5 : demi-boîte de contact joueur/projectile (6 x 6)
export const BODY_HALF = 4;     // boîte du corps contre les murs : 8 x 8

// ── la jauge du Refus (0 à 100) et ce qui la fait bouger ──
export const REFUS_MAX = 100;
export const SING_GAIN = 5;     // V5.5 : CHANTER −20 par tour ; en temps réel, un chant entier parfaitement accordé retire 5 (valeur de départ, à régler en test)
export const SING_HEAL = 1;     // V5.5 : CHANTER +4 PV par tour ; en temps réel, +1 par chant entier mené à son terme, au prorata de l'accord
export const FLEE_UP = 10;      // V5.5 : FUIR +10 (ici : quitter une salle sans l'avoir résolue)
export const BOSS_START = 100;  // V5.5 : le Refus commence à 100
export const PHASES = 5;        // 5 phases, une par mémoire chantée : une bande de 20 points de jauge chacune
export const PHASE_ARC = [2, 4, 47, 46, 78];   // arcane porté par le Refus à chaque phase (doc de comparaison V6.0)

// ── le chant et la frappe : valeurs de départ, à juger en test ──
export const ROOM_HEAL = 6;     // PV rendus quand une salle est résolue
export const CALM_PER_SONG = 0.25;   // part d'un ennemi apaisée par un chant entier parfaitement accordé : 4 chants
export const SHOT_SPEED = 260;  // px/s
export const SHOT_HALF = 2;     // demi-boîte du tir de base (4 x 4)
export const EM_HALF = 7;       // demi-boîte d'un émetteur (ce qu'un tir touche)
export const BOSS_HALF = 9;     // demi-boîte du Refus
export const EM_HP = 4;         // tirs de base pour détruire un émetteur
export const FRAG_R = 8;        // distance de ramassage d'un fragment
export const SING_CD = 0.5;     // pause entre deux chants (s)
export const SING_BUF = 0.2;    // un appui sur CHANTER un peu trop tôt (pendant un dash, ou juste avant la fin de la pause) est gardé 0,2 s
export const HZ1 = 717.17;      // V5.5 : loi des fréquences Hz(n) = 717,17 x 2^(-(n-1)/90)
export const ARC_STEPS = 90;    // 90 pas = une octave ; 13,33 cents par arcane

export const DEFAULTS = {
  walk: 120,          // px/s. V5.5 : marche de la plateforme 90 (x1,2 = 108) ; arène d'esquive 190 px/s (environ 0,5 écran/s)
  dashSpeed: 330,     // px/s. V5.5 : 240 (x1,2 = 288)
  dashTime: 0.15,     // s. V5.5 : 0,15
  dashRecharge: 0.8,  // s. Nouveau : sans sol, la recharge passe par un délai
  dashInvuln: 1,      // 1 = invulnérable pendant le dash. Nouveau, à juger
  pressure: 0,        // 0 = AUTO : la pression suit la jauge du Refus (V5.5 : 0,55 + 0,0045 x Refus). 1..100 = jauge forcée à cette valeur
  pattern: 0,         // 0 = AUTO : le motif suit la phase du Refus. 1..5 = motif verrouillé
  phase: 6,           // s par niveau de montée : plus une salle dure, plus la pression monte
  ramp: 5,            // % de montée par niveau. 5 = règle de la V5.5 ; 0 = pas de montée
  singTime: 1.6,      // s pour un chant entier. Nouveau
  singSlow: 35,       // % de la vitesse de marche pendant un chant : chanter expose
  density: 2.5,       // x la cadence de tous les tirs (1 = cadences de la V5.5 telles quelles : trop calmes pour un combat en temps réel)
  singHeat: 1.5,      // x la cadence des tirs pendant un chant : « le Refus écoute malgré lui » ; 1 = aucun effet
  accordRange: 4,     // écart d'arcanes (en pas de 13,33 cents) au-delà duquel un chant n'accorde plus rien
  strikeUp: 3,        // points de jauge gagnés par tir qui touche. V5.5 : ATTAQUER +6 par action
  strikeRate: 4,      // tirs de base par seconde en maintenant la touche
  autoChant: 0,       // 1 = le jeu choisit le chant le plus juste (aide)
  startGauge: 50,     // jauge au début de l'expédition (le combat du Refus repart toujours de 100, comme en V5.5)
  shake: 1,           // 1 = secousses d'écran et flashs rouges quand Marc est touché ; 0 = aucun (confort). Ne change pas la partie
  hitstop: 50,        // ms d'arrêt sur image quand Marc est touché (0 = aucun). Ne change pas la partie : seulement le temps réel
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
  singTime: [0.4, 3, 0.1],
  singSlow: [0, 100, 5],
  singHeat: [1, 3, 0.1],
  density: [0.5, 4, 0.1],
  accordRange: [1, 12, 1],
  strikeUp: [0, 10, 1],
  strikeRate: [1, 10, 1],
  autoChant: [0, 1, 1],
  startGauge: [0, 100, 5],
  shake: [0, 1, 1],
  hitstop: [0, 120, 10],
};
