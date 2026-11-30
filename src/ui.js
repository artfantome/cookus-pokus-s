// Interface en DOM (menus, réglages) : lisible au clavier, au toucher et par lecteur d'écran. Le jeu, lui, est sur canevas.

export const ROWS = [
  ['walk', 'VITESSE DE MARCHE', 'px/s'],
  ['dashSpeed', 'VITESSE DU DASH', 'px/s'],
  ['dashTime', 'DURÉE DU DASH', 's'],
  ['dashRecharge', 'RECHARGE DU DASH', 's'],
  ['dashInvuln', 'INVULNÉRABLE PENDANT LE DASH', ''],
  ['pressure', 'PRESSION DU REFUS', ''],
  ['pattern', 'MOTIF (0 = AUTO)', ''],
  ['phase', "DURÉE D'UN MOTIF", 's'],
  ['ramp', 'MONTÉE PAR NIVEAU', '%'],
];

export const byId = id => document.getElementById(id);

export function setOverlay(id, on) { byId(id).classList.toggle('on', !!on); }

export function buildPanel(rows, ranges, tune, handlers) {
  const box = byId('rows');
  box.textContent = '';
  for (const [key, label] of rows) {
    const r = ranges[key];
    const row = document.createElement('div');
    row.className = 'row';
    const lab = document.createElement('label');
    lab.textContent = label; lab.htmlFor = 'rg_' + key;
    const inp = document.createElement('input');
    inp.id = 'rg_' + key;
    if (key === 'dashInvuln') {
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
    const i = byId('rg_' + key), o = byId('ou_' + key);
    if (!i || !o) continue;
    if (key === 'dashInvuln') {
      i.checked = !!tune[key];
      o.textContent = tune[key] ? 'OUI' : 'NON';
    } else {
      i.value = tune[key];
      const v = Math.round(tune[key] * 100) / 100;
      o.textContent = key === 'pattern' ? (v ? String(v) : 'AUTO') : v + (unit ? ' ' + unit : '');
    }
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
