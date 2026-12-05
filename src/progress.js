// Sauvegarde v2 (cps_save_v2) : ce qui reste d'une expédition à l'autre, et reprise de la v1.
//  - cps_save_v1 (V5.x) : { s: progression des niveaux, u: arcanes ouverts } ; seuls les arcanes ouverts sont repris ;
//  - cps_v6_best : ancien meilleur temps de la tranche étapes 1-2, repris comme « plus longue expédition ».
// Fonctions sans écran : `store` = { get(clé) -> texte | null, set(clé, texte) }, donc testables sans navigateur.
export const SAVE_V2 = 'cps_save_v2';
export const SAVE_V1 = 'cps_save_v1';
export const OLD_BEST = 'cps_v6_best';

export function emptySave() {
  return { v: 2, arcanes: [], fragments: 0, runs: 0, wins: 0, best: { time: 0, rooms: 0, win: 0 } };
}

const isArc = n => Number.isInteger(n) && n >= 1 && n <= 91;
const nat = v => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);
const num = v => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v) * 10) / 10 : 0);

function readJson(store, key) {
  try { const raw = store.get(key); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
}

function addArcs(save, list) {
  if (!Array.isArray(list)) return;
  for (const n of list) { if (isArc(n) && !save.arcanes.includes(n)) save.arcanes.push(n); }
  save.arcanes.sort((a, b) => a - b);
}

export function loadSave(store) {
  const s = emptySave();
  const v2 = readJson(store, SAVE_V2);
  if (v2 && typeof v2 === 'object') {
    addArcs(s, v2.arcanes);
    s.fragments = nat(v2.fragments); s.runs = nat(v2.runs); s.wins = nat(v2.wins);
    if (v2.best && typeof v2.best === 'object') {
      s.best.time = num(v2.best.time); s.best.rooms = Math.min(5, nat(v2.best.rooms)); s.best.win = num(v2.best.win);
    }
  } else {
    s.best.time = num(store.get(OLD_BEST));
  }
  s.ignoreV1 = !!(v2 && v2.ignoreV1);                        // posé par « effacer » : la v1 ne revient plus
  const v1 = s.ignoreV1 ? null : readJson(store, SAVE_V1);
  if (v1 && typeof v1 === 'object') addArcs(s, v1.u);        // les arcanes déjà ouverts dans la V5.x restent ouverts
  return s;
}

// Efface tout ce qui vient de la V6 (la sauvegarde de la V5.x n'est pas touchée, mais n'est plus relue).
export function wipeSave(store) {
  const s = emptySave();
  s.ignoreV1 = true;
  writeSave(store, s);
  return s;
}

export function writeSave(store, s) {
  try { store.set(SAVE_V2, JSON.stringify(s)); } catch (e) { /* le jeu marche sans sauvegarde */ }
}

// Ajoute une expédition terminée à la sauvegarde. run : { time, rooms (salle atteinte, 1 à 5), arcs, frags, won }.
// Renvoie ce qui est nouveau, pour l'écran de fin.
export function recordRun(s, run) {
  const newArcs = (run.arcs || []).filter(n => isArc(n) && !s.arcanes.includes(n));
  addArcs(s, run.arcs);
  s.fragments += nat(run.frags); s.runs += 1;
  const out = { newArcs, newBestTime: false, newBestRooms: false, newBestWin: false };
  const t = num(run.time), rooms = Math.min(5, nat(run.rooms));
  if (t > s.best.time) { s.best.time = t; out.newBestTime = s.runs > 1; }
  if (rooms > s.best.rooms) { s.best.rooms = rooms; out.newBestRooms = s.runs > 1; }
  if (run.won) {
    s.wins += 1;
    if (t > 0 && (s.best.win === 0 || t < s.best.win)) { s.best.win = t; out.newBestWin = true; }
  }
  return out;
}
