# contenu/ : tout le contenu de la V5.12, sorti du fichier HTML

Généré par `python3 -I contenu/outils/extraire_v512.py <index_1.html> contenu` ; contrôlé par `python3 -I contenu/outils/verifier_contenu.py <index_1.html> contenu` (code 0 = ✓ tout est conforme).
Le fichier HTML est lu comme une donnée (jamais exécuté). **Ce dossier n'est pas versionné** (il contient tes œuvres et les 91 arcanes) : seuls les outils et ce README le sont.

| Dossier | Contenu |
|---|---|
| `medias/images` | images d'origine (webp/jpg/png) nommées d'après leur usage dans le code : `IM_*` (cartes de niveau), `AIM_*` (toiles d'arcanes, logo, hibou…), `css_flower`, `pc-mascot`, `poster_iav`, `lien_icon` |
| `medias/polices` | Press Start 2P, Public Sans (400/600/700), Fraunces (600/900) en woff2 (licence OFL) |
| `medias/audio` | `theme.m4a`, `mus-2_suns.m4a` (AAC) |
| `medias/video` | `intro.mp4` |
| `medias_moteurs/` | les mêmes en formats lus partout : images **png**, polices **ttf**, audio **ogg**, vidéo **ogv** (Godot ; Unity lit aussi le mp4) |
| `scenes_pixels/` | scènes à palette indexée (`PXS_r`, `PXS_l`, `NESI_nesi`) : `.png`, `.json` (palette, groupes de rotation `cyc`), `.indices.bin` |
| `sprites/` | Marc, fantôme à capuche, 16×16 (`idle0/1`, `run0-3`, `jump`, `fall`, `dash`, `grab0/1`, `dead0-3`) + versions ×8 |
| `scenarios/` | un arbre ordonné par scène (paroles, choix, branches, appels) : `level`, `boss`, `pxScene`, `interlude`, `farming`, `epilogue`, `coeurs`, `progGame` |
| `donnees/` | toutes les constantes littérales du script en JSON (`L`, `CANON`, `RMS`, `MEM`, `CREDITS`, `CQ`, `NI`, `PL`, `GEO`, `GL`, `ACTS`, `AIM`, `IM`, `PAL`, `SP`, `MVOL`, `MUSURL`…) ; `_liste_des_constantes.json` = inventaire |
| `textes/` | `chaines.json` (1 727 chaînes avec la fonction qui les contient), `html_statique.json` (textes de la page) ; `prive/TR.json` = les **91 arcanes** (jamais publiés) |
| `MANIFEST.json` | chemin, taille, sha256, rôle et alias de chaque média |

Médias absents du fichier source : `audio/2 Suns.mp3`, `Okus Pokus.mp3`, `Okus Pokus Opus.mp3`, `Gregorian Boss Fight.mp3` (`MUSURL`) : le jeu les cherche à côté du HTML ; ils n'ont pas été fournis.
Voir `../PORTAGE.md` §4 pour rebâtir chaque système.
