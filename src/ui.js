// Interface en DOM (menus, réglages) : lisible au clavier, au toucher et par lecteur d'écran. Le jeu, lui, est sur canevas.

// ['#', titre] = un titre de groupe ; [clé, libellé, unité] = un réglage.
export const ROWS = [
  ['#', 'MARC'],
  ['walk', 'VITESSE DE MARCHE', 'px/s'],
  ['dashSpeed', 'VITESSE DU DASH', 'px/s'],
  ['dashTime', 'DURÉE DU DASH', 's'],
  ['dashRecharge', 'RECHARGE DU DASH', 's'],
  ['dashInvuln', 'INVULNÉRABLE PENDANT LE DASH', ''],
  ['#', 'FRAPPER ET CHANTER'],
  ['strikeRate', 'TIRS PAR SECONDE', '/s'],
  ['strikeUp', 'REFUS GAGNÉ PAR TIR TOUCHÉ', ''],
  ['singTime', "DURÉE D'UN CHANT", 's'],
  ['singSlow', "VITESSE PENDANT UN CHANT", '%'],
  ['accordRange', "PORTÉE DE L'ACCORD (ARCANES)", ''],
  ['#', 'LE REFUS'],
  ['pressure', 'PRESSION DU REFUS', ''],
  ['pattern', 'MOTIF', ''],
  ['phase', "DURÉE D'UN NIVEAU DE MONTÉE", 's'],
  ['ramp', 'MONTÉE PAR NIVEAU', '%'],
  ['density', 'DENSITÉ DES TIRS', 'x'],
  ['singHeat', 'TIRS PENDANT UN CHANT', 'x'],
  ['startGauge', 'JAUGE AU DÉPART', ''],
  ['#', 'AIDES ET AFFICHAGE'],
  ['autoChant', 'CHANT CHOISI PAR LE JEU', ''],
  ['shake', 'SECOUSSES ET FLASHS', ''],
  ['hitstop', 'ARRÊT SUR IMAGE (COUP REÇU)', 'ms'],
];

const BOOLS = new Set(['dashInvuln', 'autoChant', 'shake']);       // cases à cocher
const AUTO0 = new Set(['pressure', 'pattern']);                    // 0 veut dire « le jeu décide »

export const byId = id => document.getElementById(id);

export function setOverlay(id, on) { byId(id).classList.toggle('on', !!on); }

// Valeur d'un réglage en texte (panneau et « COPIER LES VALEURS »).
export function tuneValue(key, unit, v) {
  if (BOOLS.has(key)) return v ? 'OUI' : 'NON';
  if (AUTO0.has(key) && !v) return 'AUTO';
  return String(Math.round(v * 100) / 100).replace('.', ',') + (unit ? ' ' + unit : '');   // virgule décimale, comme les textes du jeu
}

export function buildPanel(rows, ranges, tune, handlers) {
  const box = byId('rows');
  box.textContent = '';
  for (const [key, label] of rows) {
    if (key === '#') {
      const h = document.createElement('h3');
      h.className = 'grp'; h.textContent = label;
      box.append(h);
      continue;
    }
    const r = ranges[key];
    const row = document.createElement('div');
    row.className = 'row';
    const lab = document.createElement('label');
    lab.textContent = label; lab.htmlFor = 'rg_' + key;
    const inp = document.createElement('input');
    inp.id = 'rg_' + key;
    if (BOOLS.has(key)) {
      inp.type = 'checkbox';
      inp.onchange = () => handlers.change(key, inp.checked ? 1 : 0);
    } else {
      inp.type = 'range'; inp.min = r[0]; inp.max = r[1]; inp.step = r[2];
      inp.oninput = () => handlers.change(key, Number(inp.value));
    }
    const out = document.createElement('output');
    out.id = 'ou_' + key;
    row.append(lab, inp, out);
    box.append(row);
  }
  syncPanel(rows, tune);
}

export function syncPanel(rows, tune) {
  for (const [key, , unit] of rows) {
    if (key === '#') continue;
    const i = byId('rg_' + key), o = byId('ou_' + key);
    if (!i || !o) continue;
    if (BOOLS.has(key)) i.checked = !!tune[key]; else i.value = tune[key];
    o.textContent = tuneValue(key, unit, tune[key]);
  }
}

// Copie dans le presse-papiers ; si le navigateur refuse, affiche le texte à sélectionner à la main.
export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch (e) { /* on passe à la copie manuelle */ }
  const ta = byId('copybox');
  ta.hidden = false; ta.value = text; ta.focus(); ta.select();
  try { return document.execCommand('copy'); } catch (e) { return false; }
}
