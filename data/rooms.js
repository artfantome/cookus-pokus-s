// Salles, au format de la V5.5 : r = [x, y, l, h, symbole] en tuiles de 8 px ; "#" = mur plein ; s = case de départ.
// Grille de la V6.0 : 48 x 27 tuiles (384 x 216 px, 16:9). Les 3 dernières lignes sont un mur épais : c'est là que vit le HUD,
// le terrain de jeu va donc de la ligne 1 à la ligne 23. Un module plutôt qu'un fichier JSON : un navigateur n'importe pas
// du JSON depuis un fichier local sans serveur.
//
// Champs ajoutés en V6.0 :  x : sortie [x, y, l, h] (un trou dans le mur du haut)
//                           e : émetteurs { k: 'ligne' | 'couronne', x, y, arc }    f : fragments [x, y]    boss : salle du Refus
// Les numéros d'arcane des émetteurs sont des valeurs de départ (décision 5 du document : c'est de la création, Marc tranche) :
// ils sont choisis à 1 ou 2 pas des 5 chants pour que chaque chant serve quelque part.
// Une expédition : 4 salles puis le Refus.

// Murs du pourtour ; gap = [x, largeur] du trou de sortie dans le mur du haut (absent : mur plein).
const murs = gap => [
  ...(gap ? [[0, 0, gap[0], 1, '#'], [gap[0] + gap[1], 0, 48 - gap[0] - gap[1], 1, '#']] : [[0, 0, 48, 1, '#']]),
  [0, 24, 48, 3, '#'], [0, 0, 1, 27, '#'], [47, 0, 1, 27, '#'],
];
const SORTIE = [21, 6];   // trou de 6 tuiles au centre du mur du haut

export const ROOMS = [
  {
    n: 'SALLE 1', w: 48, h: 27, s: [24, 21], x: [21, 0, 6, 1],
    r: [...murs(SORTIE), [11, 12, 2, 2, '#'], [35, 12, 2, 2, '#']],
    e: [{ k: 'ligne', x: 24, y: 6, arc: 3 }],
    f: [[5, 5], [42, 5]],
  },
  {
    n: 'SALLE 2', w: 48, h: 27, s: [24, 21], x: [21, 0, 6, 1],
    r: [...murs(SORTIE), [11, 9, 2, 2, '#'], [35, 9, 2, 2, '#'], [11, 17, 2, 2, '#'], [35, 17, 2, 2, '#']],
    e: [{ k: 'ligne', x: 9, y: 6, arc: 48 }, { k: 'couronne', x: 39, y: 6, arc: 5 }],
    f: [[24, 13], [5, 22]],
  },
  {
    n: 'SALLE 3', w: 48, h: 27, s: [24, 21], x: [21, 0, 6, 1],
    r: [...murs(SORTIE), [16, 12, 6, 1, '#'], [26, 12, 6, 1, '#'], [6, 17, 2, 2, '#'], [40, 17, 2, 2, '#']],
    e: [{ k: 'couronne', x: 24, y: 5, arc: 79 }, { k: 'ligne', x: 6, y: 9, arc: 45 }, { k: 'ligne', x: 42, y: 9, arc: 6 }],
    f: [[24, 15], [4, 4], [43, 4]],
  },
  {
    n: 'SALLE 4', w: 48, h: 27, s: [24, 21], x: [21, 0, 6, 1],
    r: [...murs(SORTIE), [8, 8, 2, 2, '#'], [38, 8, 2, 2, '#'], [23, 13, 2, 2, '#'], [8, 18, 2, 2, '#'], [38, 18, 2, 2, '#']],
    e: [{ k: 'couronne', x: 14, y: 5, arc: 1 }, { k: 'couronne', x: 34, y: 5, arc: 47 }, { k: 'ligne', x: 24, y: 9, arc: 78 }],
    f: [[4, 4], [43, 4], [24, 17]],
  },
  {
    n: 'SALLE 5 · LE REFUS', w: 48, h: 27, s: [24, 21], boss: true,
    r: [...murs(null), [11, 9, 2, 2, '#'], [35, 9, 2, 2, '#'], [11, 17, 2, 2, '#'], [35, 17, 2, 2, '#']],
  },
];
