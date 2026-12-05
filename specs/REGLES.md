# Règles exactes de la tranche V6.0 (Cookus Pokus S)

Ce document décrit le jeu tel que le code de référence (`src/*.js`) le joue. Les valeurs chiffrées viennent de `donnees/config.json` ;
si une valeur ici diffère d'un fichier de `donnees/`, c'est le fichier qui a raison. Un portage est juste quand `specs/traces/` se rejoue à l'identique.

## 1. Le temps et l'espace

- Un **pas** dure 1/60 s. L'état du jeu ne change qu'en pas entiers ; le moteur d'affichage dessine entre deux pas.
- L'écran de jeu fait **384 × 216 px**. Les tuiles font **8 px** (grille 48 × 27). Lignes 0 : mur du haut ; 1 à 23 : terrain (jusqu'à y = 192, `PLAY_B`) ; 24 à 26 : mur du bas qui porte l'interface.
- Les coordonnées sont des nombres à virgule en **double précision**. Aucune vitesse n'est « vectorielle » du moteur : on additionne à la main.
- Le hasard est un **xorshift32** (`rng.js`) : graine → mélange murmur3 → suite. Il sert à : la position des émetteurs au départ (délai et rotation), les tirs du Refus (colonnes, côtés, choix du motif MIXTE). Rien d'autre.

## 2. Une salle

- 5 salles (`donnees/salles.json`) : 4 salles à émetteurs, puis la salle du **Refus**. Chaque salle a une case de départ, des murs (rectangles `#`), des fragments, des émetteurs (type `ligne` ou `couronne`, arcane de 1 à 91) et, sauf la dernière, une sortie (rectangle d'une tuile + 1 de haut en bas).
- Les **murs** arrêtent Marc, les tirs de Marc et les projectiles. Les bords de l'écran comptent comme des murs pour Marc.
- Entrer dans une salle : Marc repart de la case de départ, regard vers le haut ; dash, chant et projectiles sont remis à zéro ; la montée de difficulté repart de 0.
- **Quitter** une salle par la sortie : si elle n'est pas « apaisée », la jauge du Refus **monte de 10** (fuite) ; sinon on la compte comme réussie.
- Une salle est **apaisée** quand tous ses émetteurs sont calmés ou détruits : Marc récupère **6 PV** (max 20).

## 3. Marc

- 20 PV maximum. Un projectile qui touche (zone 6 × 6 centrée) retire **2 PV** et rend invulnérable **1,2 s**. Le dash rend aussi invulnérable (réglage `dashInvuln`).
- **Marcher** : 120 px/s dans la direction demandée (vecteur de longueur ≤ 1, diagonales comprises, `hypot` de V8). Pendant un chant : 35 % de cette vitesse.
- **Dash** : 330 px/s pendant 0,15 s (9 pas) dans la direction regardée (ou la dernière direction non nulle), recharge 0,8 s (au moins la durée du dash). Une demande de dash est gardée 0,12 s (tampon). Un dash **interrompt le chant** (événement `singCancel`).
- **Frapper** : un tir toutes les 1/4 s (réglage `strikeRate`), visé sur la cible (Refus, ou émetteur actif le plus proche), sinon droit devant ; vitesse 260 px/s. Impossible en chantant ou en dashant. Chaque tir qui touche fait **monter la jauge du Refus de 3** (`strikeUp`) — frapper rend le Refus plus fort ; émetteur : −1 PV d'émetteur (4 PV), détruit à 0.
- **Collision** : Marc est une boîte de 8 × 8 qui avance par sous-pas de 2 px au plus, un axe après l'autre ; contre un mur il glisse (poussée de 0,25 px, 8 fois).

## 4. Le chant (le cœur du jeu)

- 5 chants (`donnees/chants.json`) : touches 1 à 5. Arcanes **1, 4, 47, 46, 78**. La fréquence d'un arcane n est `717,17 × 2^(−(n−1)/90)` Hz.
- **Accord** entre un chant et la cible : `max(0, 1 − |arc_chant − arc_cible| / portée)`, portée = 4 par défaut. 1 = juste ; 0 = rien.
- **Chanter** : un appui lance un chant de **1,6 s** (96 pas) ; garder la touche enchaîne. Entre deux chants : repos de 0,5 s. Une pression est mémorisée 0,2 s (tampon). Impossible en dashant.
- Pendant le chant, par pas : la jauge du Refus baisse de `5 × accord × (pas / durée)` ; contre un émetteur, son « calme » monte de `0,25 × accord × (pas / durée)` (il est calmé à 1,0, soit 4 chants parfaits). Les adversaires tirent **1,5 ×** plus vite pendant un chant.
- Fin du chant : si accord > 0, Marc regagne `1 × accord` PV. Événement `singDone`.
- Le Refus change d'arcane de cible selon sa phase : **2, 4, 47, 46, 78** (5 phases de 20 points de jauge : 100–80 = phase 1 … 20–0 = phase 5). Le bon chant est donc, dans l’ordre, le 1, le 2, le 3, le 4 puis le 5 : c’est ce que le joueur découvre.
- **Victoire** : jauge du Refus à 0 et PV > 0. **Défaite** : PV à 0. La jauge est bornée à [0, 100] ; elle commence à 50 en salle 1 et à 100 dans la salle du Refus.

## 5. Les adversaires

- **Pression** = 0,55 + 0,0045 × jauge (ou valeur forcée). **Niveau** de la salle = min(40, ⌊temps dans la salle / 6 s⌋). Difficulté : vitesse = pression + niveau × 0,05 × (montée/5) ; cadence = pression + niveau × 0,06 × (montée/5). La cadence est multipliée par la densité (2,5) et, en chantant, par 1,5.
- **Émetteur `ligne`** : salve de 4 tirs visés (105 px/s × vitesse, 0,22 s / cadence d'écart), puis repos 1,9 s / cadence. **Émetteur `couronne`** : 12 projectiles en cercle (72 px/s × vitesse), la rotation avance de 0,35 rad à chaque salve, repos 2,3 s / cadence. Le premier tir part après 0,9 à 1,8 s (hasard).
- **Le Refus** (salle 5) : un tireur fixe en (192, 30). Cinq motifs, un par phase : **CHUTE** (colonnes qui tombent, 160 px/s), **REMONTÉE** (depuis le bas, 150 px/s, une fois sur deux une chute en plus), **BALAYAGE** (croix qui traversent, 139 px/s), **COURONNE** (12 projectiles, 91 px/s), **MIXTE** (un des quatre au hasard). Cadences de base : 0,24 / 0,26 / 0,4 / 0,9 / 0,3 s, divisées par la cadence calculée ci-dessus.
- Les projectiles disparaissent au bord (6 px de marge) et contre les murs.

## 6. L'ordre exact d'un pas (`stepGame`)

0. La jauge est bornée ; si on est face au Refus, sa **phase** suit la jauge (événement `phase`, le motif change sauf motif forcé).
1. Le chant choisi : touche 1–5 (`pick`), molette (`cyc`) ou « chant choisi par le jeu » ; l'accord avec la cible est recalculé.
2. Le chant : tampon, repos (tolérance 1e-9), départ, effets du pas, fin.
3. Déplacement et dash (un dash annule le chant).
4. Frappe, puis déplacement des tirs de Marc et leurs impacts.
5. Les adversaires tirent, les projectiles avancent.
6. Les coups reçus (au plus un par pas).
7. Fragments ramassés (rayon 8 px), salle apaisée, sortie.
8. Fin : victoire / défaite.

Les **évènements** (`room`, `singStart`, `singDone`, `singCancel`, `dash`, `shot`, `hitBoss`, `hitEm`, `kill`, `calm`, `hurt`, `frag`, `resolved`, `flee`, `phase`, `won`, `dead`) sont la seule chose que le son et l'affichage lisent.

## 7. La sauvegarde v2

`{ v: 2, arcanes: [entiers 1–91 triés], fragments, runs, wins, best: { time, rooms (≤ 5), win } }`. Lecture tolérante : texte abîmé → ignoré ; nombres mal formés → 0 ; arcanes hors 1–91 ou non entiers → ignorés. Les arcanes de la V5 (`cps_save_v1`) sont fusionnés sauf après un effacement. Détail et cas limites : `specs/vecteurs.json` > `sauvegarde` (8 étapes).

## 8. Les réglages de test

20 réglages (`donnees/config.json` > `ranges`, le triplet est [min, max, pas]). Ils modifient la simulation (vitesse, durée du dash, densité…) ou l'aide (chant choisi par le jeu, secousses). Un portage doit les clamper et les arrondir au pas comme `_clamp_tune` (Godot) / `clamp` de `src/config.js`.
