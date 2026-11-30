// Salles, au format de la V5.5 : r = [x, y, l, h, symbole] en tuiles de 8 px ; "#" = mur plein ; s = case de départ.
// Grille de la V6.0 : 48 x 27 tuiles (384 x 216 px, 16:9). Un module plutôt qu'un fichier JSON : un navigateur
// n'importe pas du JSON depuis un fichier local sans serveur.
export const ROOMS = [
  {
    n: "SALLE D'ESSAI",
    w: 48, h: 27,
    s: [24, 21],
    r: [
      [0, 0, 48, 1, '#'], [0, 26, 48, 1, '#'], [0, 0, 1, 27, '#'], [47, 0, 1, 27, '#'],   // les 4 murs
      [11, 9, 2, 2, '#'], [35, 9, 2, 2, '#'], [11, 17, 2, 2, '#'], [35, 17, 2, 2, '#'],   // 4 piliers pour éprouver les collisions
    ],
  },
];
