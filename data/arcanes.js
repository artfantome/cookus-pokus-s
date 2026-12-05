// Titres d'arcanes montrés sur les écrans de fin : ARCANES[n] = { t: 'TITRE', x: 'texte' }.
// Ce fichier est la version PUBLIQUE : il ne contient que les six titres déjà lisibles dans le jeu (les paroles du Refus et les noms des cinq chants).
// Les 91 textes complets ne se publient pas (voir README) : outils/extraire_arcanes.py les lit dans une V5.x et écrit data/arcanes.prive.js
// (ignoré par git) ; outils/build.py le met à la place de ce fichier, sauf avec --public.
export const ARCANES = {
  1: { t: 'La Première Note Brayée', x: '' },
  2: { t: "L'Air Froid sur la Peau Neuve", x: '' },
  4: { t: 'Le Lait Amer', x: '' },
  46: { t: "La Chambre d'Hôtel numéro 13", x: '' },
  47: { t: 'Le Cœur en Cendrier', x: '' },
  78: { t: 'Le Carnet plein de ratures', x: '' },
};
