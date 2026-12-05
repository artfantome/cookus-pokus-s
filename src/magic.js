// Le chant : la loi des fréquences de la V5.5, les 5 mémoires chantées, l'accord.
//
// Règle (document de comparaison V6.0) : tout ennemi porte un numéro d'arcane, donc une fréquence.
// Un chant l'accorde quand l'écart entre les deux numéros est petit ; chaque pas vaut 13,33 cents.
// L'accord va de 0 (trop loin) à 1 (même numéro) ; il règle la force du chant.
import { HZ1, ARC_STEPS } from './config.js';

export function hzOf(n) { return HZ1 * Math.pow(2, -(n - 1) / ARC_STEPS); }

// Les 5 mémoires de la V5.5 (tableau MEM), dans l'ordre où la V5.5 les chante, avec leur numéro d'arcane.
// chords : la progression d'accords de l'arcane, lue dans son texte par la V5.7 (aucun accord écrit pour l'arcane 78).
// L'effet propre de chaque chant n'est pas écrit : c'est de la création (décision 5), il s'écrit avec Marc.
export const CHANTS = [
  { arc: 1, name: 'La Première Note Brayée', chords: ['Cm7', 'Fm7', 'G7'] },
  { arc: 4, name: 'Le Lait Amer', chords: ['Cmaj7', 'Gmaj7', 'Fmaj7'] },
  { arc: 47, name: 'Le Cœur en Cendrier', chords: ['A', 'E', 'D'] },
  { arc: 46, name: "La Chambre d'Hôtel numéro 13", chords: ['Am7', 'Dm7', 'E7'] },
  { arc: 78, name: 'Le Carnet plein de ratures', chords: null },
];

// V5.7 : intervalles des accords (en demi-tons) et position des notes.
export const QUALITY = {
  '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], add9: [0, 4, 7, 14],
  madd9: [0, 3, 7, 14], sus4: [0, 5, 7], sus2: [0, 2, 7], dim: [0, 3, 6], m7b5: [0, 3, 6, 10], '9': [0, 4, 7, 10, 14], '6': [0, 4, 7, 9],
};
export const NOTE = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };

// Fréquences d'un accord, transposé pour que la fondamentale du premier accord de la progression tombe sur f0.
export function chordFreqs(name, base, f0) {
  const m = /^([A-G][#b]?)(.*)$/.exec(name);
  if (!m || !(m[1] in NOTE) || !(base in NOTE)) return [f0];
  const d = (NOTE[m[1]] - NOTE[base] + 12) % 12;
  return (QUALITY[m[2]] || QUALITY['']).map(i => f0 * Math.pow(2, (d + i) / 12));
}

// Les accords du chant k en fréquences, ou null si l'arcane n'a pas de progression écrite.
export function songChords(k) {
  const c = CHANTS[k];
  if (!c.chords) return null;
  const base = /^[A-G][#b]?/.exec(c.chords[0])[0];
  return c.chords.map(n => chordFreqs(n, base, hzOf(c.arc) / 2));
}

export function stepsBetween(a, b) { return Math.abs(a - b); }

// Accord d'un chant (numéro d'arcane) avec une cible : 1 à l'unisson, 0 à `range` pas ou plus.
export function accordOf(chantArc, targetArc, range) {
  return Math.max(0, 1 - stepsBetween(chantArc, targetArc) / Math.max(1, range));
}

export function bestChant(targetArc, range) {
  let best = 0, ba = -1;
  for (let i = 0; i < CHANTS.length; i++) {
    const a = accordOf(CHANTS[i].arc, targetArc, range);
    if (a > ba + 1e-9) { ba = a; best = i; }
  }
  return best;
}

// 711,67 -> « 711,67 » (virgule décimale, comme dans les textes de la V5.5)
export function fmtHz(hz) { return hz.toFixed(2).replace('.', ','); }
export function fmtArc(n) { return String(n).padStart(2, '0'); }
