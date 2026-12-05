# Continuer Cookus Pokus S dans Godot ou Unity

Ce dossier contient tout ce qu'il faut pour sortir du fichier HTML unique sans rien perdre :

| Où | Quoi | État |
|---|---|---|
| `godot/` | La tranche V6.0 (cœur + écrans + son + entrées) en **Godot 4** | **Jouable et vérifié dans le vrai moteur** (19 parties rejouées à l'identique) |
| `unity/` | La même tranche en **Unity** (C#) | voir `unity/README_UNITY.md` pour ce qui est vérifié |
| `contenu/` | Tout le contenu de ta V5.12 (`index_1.html`) sorti en fichiers : images, polices, musiques, vidéo, scènes en pixels, sprites, **scénarios** (paroles et choix en arbres), constantes, 1 727 textes | vérifié octet pour octet (`verifier_contenu.py`) |
| `specs/` | `REGLES.md` (règles exactes), `traces/` + `vecteurs.json` (le contrat de test), `README.md` | web = référence |
| `donnees/` | Les données du jeu V6 (salles, constantes, chants, textes d'interface) lues par la web, Godot et Unity | une seule source |

## 1. Choisir une voie (recommandation)

- **Un seul moteur à terme ?** Godot : plus léger, scène/scripts en texte (git lisible), gratuit sans conditions, polices et audio faciles, le portage est complet. Unity si tu vises un studio, la console ou l'écosystème d'outils Unity.
- **Dans les deux cas** le travail se fait dans cet ordre : (1) refaire tourner les tests, (2) brancher le contenu de `contenu/` dans une scène, (3) ajouter les systèmes de la V5.12 un à un (§4), (4) rejouer les tests après chaque changement du cœur.

## 2. Principe : un cœur sans moteur, une vue par moteur

```
 donnees/*.json ──┐                       ┌── web   : src/*.js        (référence)
 specs/traces ────┼─► cœur de simulation ─┼── godot : scripts/sim/*.gd
 specs/REGLES.md ─┘   (pas fixe 1/60 s)   └── unity : Assets/Scripts/Sim/*.cs
                           │ évènements (room, singStart, hurt, calm, …)
                           ▼
                    vue : dessin, son, entrées, menus   (propre à chaque moteur)
```

Règle d'or : **le cœur ne connaît ni l'écran, ni le son, ni `delta`**. La vue lui donne une commande par pas (`mx, my, dash, strike, sing, pick, cyc`) et lit l'état et les évènements. C'est ce qui rend le jeu rejouable à l'identique et testable sans moteur.

### Correspondances

| Web (`src/`) | Godot 4 | Unity |
|---|---|---|
| `rng.js` (xorshift32) | `scripts/sim/rng.gd` (entiers 64 bits masqués à 32) | `Rng.cs` (`uint`, `unchecked`) |
| `Math.hypot`, `Math.round`, `\|0` | `mathjs.gd` (`hypot` V8 / Kahan, `floor(x+0.5)`) | `MathJs.cs` (idem, `double`) |
| `game.js stepGame(g, cmd, dt)` | `game.gd step_game(g, cmd, dt)` | `Game.StepGame(g, cmd, dt)` |
| `render.js` (canvas 384×216) | `dessin.gd` (`CanvasItem.draw_rect`, `draw_string`) | `SoftRenderer` (tampon de pixels) + `OnGUI` |
| `audio.js` (WebAudio) | `son.gd` (`AudioStreamWAV` calculé) | `Audio` (`AudioClip.Create`) |
| `input.js` | `entrees.gd` (clavier, souris, manette) | `Entrees` (Input System ou Input Manager) |
| `localStorage` | `user://cps_store.json` | `PlayerPrefs` / fichier JSON |
| boucle `requestAnimationFrame` + accumulateur | `_process` + accumulateur dans `main.gd` | `Update` + accumulateur |
| `fetch`/données incrustées | `res://donnees/*.json` | `Resources/Donnees/*.json` |

## 3. Pièges vérifiés (à lire avant de toucher au cœur)

1. **`Math.hypot` n'est pas `sqrt(x²+y²)`** : en JavaScript (V8) il normalise et additionne avec la méthode de Kahan ; les deux diffèrent au dernier bit dans 38 % des cas (`hypot(0.7071067811865476, 0.7071067811865476)` = 1.0000000000000002). Dans le jeu cela décide de sauts d'un pixel. Les deux portages recopient l'algorithme.
2. **`Math.round(x)` = `floor(x + 0.5)`** (pas l'arrondi « loin de zéro » de GDScript, pas l'arrondi « au pair » de .NET) ; **`x|0`** = troncature vers zéro ; les entiers du hasard sont en **32 bits non signés** (`>>> 0`).
3. **Pas de `Vector2`, de `float` 32 bits, de `PackedFloat32Array`, de `epsilon` « maison »** dans le cœur : tout est en double. `if (mv.x || mv.y)` est vrai pour 6e-17 : ne pas le remplacer par `is_zero_approx`.
4. **Godot** : l'analyseur JSON se trompe d'un dernier bit sur ~12 % des nombres à 17 chiffres (les valeurs courtes du jeu — 0.15, 717.17 — sont exactes). Les littéraux GDScript sont exacts. **Unity** : toujours `CultureInfo.InvariantCulture` (la virgule décimale française casse les nombres) et `double`.
5. Les comparaisons de tests sont à **1e-6 relatif** pour les nombres et exactes pour le reste (entiers, booléens, textes, évènements dans l'ordre).
6. Les formats : `toFixed(2)` de JavaScript et `"%.2f"` ne diffèrent que sur des égalités exactes (0.125) : sans effet sur les fréquences du jeu.

## 4. Passer de la V5.12 (`index_1.html`) au moteur

La V5.12 est un jeu **narratif** (une page, des `say()` / `ask()` en séquence) avec quatre mini-jeux. Rien n'y est caché : `contenu/` en sort tout. Voici où est chaque chose et comment la rebâtir.

### 4.1 Les scènes narratives (niveaux 2, 3, 4, le Corridor des cœurs, l'interlude, la ferme, l'épilogue)
- **Texte et enchaînement** : `contenu/scenarios/<fonction>.json` (`level`, `boss`, `pxScene`, `interlude`, `farming`, `epilogue`, `coeurs`). Chaque fichier est un arbre dans l'ordre du code : `say {texte, qui}` (qui = `null` pour le Hibou), `ask {choix}`, `si {test, alors, sinon}`, `boucle`, `carte`, `arcane`, `appel` (mini-jeu), `code` (le reste, avec les textes qu'il contient). Rien n'est inventé : tout est lu dans le code.
- **Textes des niveaux 2–4** : `contenu/donnees/CANON.json` (clés `rouge`, `lune`, `mot` : intro, fiche, butin, fin…) + les 91 arcanes (**privés**, `contenu/textes/prive/TR.json` : `[numéro, acte, titre, texte]`).
- **Réalisation moteur** : un lecteur de scénario de ~100 lignes suffit : une pile de nœuds, `say` → boîte de dialogue à effet machine à écrire (1 caractère / 22 ms, un bip toutes les 3 lettres : `beep(520, .02)`), `ask` → boutons numérotés 1, 2…, `appel` → lancer le mini-jeu et attendre. Dans Godot, un `await` par nœud ; dans Unity, une coroutine.
- La liste des niveaux et leur état : `contenu/donnees/L.json` (`[id, numéro, titre, statut]`). Arcanes débloqués : `[1, 16, 3, 10, 2]` pour les cartes de niveau (voir `map()`).

### 4.2 Les scènes en pixels indexés (Rouge, Lune, Mot : `PXS`, `NESI`)
- Fichiers : `contenu/scenes_pixels/PXS_r|PXS_l|NESI_nesi` en `.png` (image finale), `.json` (palette `pal` = 3 octets par couleur, `cyc` = groupes d'indices de palette à faire tourner) et `.indices.bin` (un octet d'indice par pixel).
- **Animation = rotation de palette (*color cycling*)** : toutes les 200 ms, pour chaque groupe `g` de `cyc`, la couleur de l'indice `g[j]` devient la couleur initiale de l'indice `g[(j+k) % len]` avec `k = temps/200 ms`. Aucune image n'est animée : seule la palette bouge.
- **Godot** : `Image` en `FORMAT_L8` + shader qui lit une palette `Texture2D` 256×1 mise à jour ; ou plus simple : `ImageTexture` recalculé 5 fois par seconde. **Unity** : même principe avec une texture 256×1 et un shader, ou `Texture2D.SetPixels32` à 5 Hz (image de 192×128 : négligeable).
- Marc (fantôme à capuche) est dessiné par-dessus : `contenu/sprites/*.png` (16×16 ; `idle`, `run`, `jump`, `fall`, `dash`, `grab`, `dead`), à l'échelle ×8 dans `*_x8.png`. Palette : `contenu/donnees/PAL.json`.

### 4.3 Le jeu des accords (`progGame`) — dans chaque scène à progression écrite
- Données : le texte de l'arcane contient « Am7, Dm7, E7. » ; `parseProg` lit la suite d'accords ; `chordHz(nom, base, f0)` donne les fréquences (`CQ` : intervalles par qualité, `NI` : notes ; **déjà portés** dans `scripts/sim/magic.gd` / `Magic.cs` et vérifiés).
- Règle : jusqu'à 4 accords distincts = 4 boutons (flèches ←↑→↓ ou 1 à 4). 3 manches : la vraie progression, puis deux suites au hasard (une de plus, deux de plus), jamais deux fois la même touche de suite. Le jeu joue la séquence (`W(700 ms)` par accord, `PG_T = 700`), le joueur la rejoue ; une faute rejoue l'écoute ; après 3 fautes un bouton « PASSER ». Sons : accord = oscillateurs triangle, gain `0,05 / √(nombre de notes)`, 20 ms d'attaque, 0,4 à 0,7 s de chute ; la musique de fond descend à 12 % pendant le jeu.
- Fréquence de l'arcane : `717,17 × 2^(−(n−1)/90)` — **la même loi que le chant de la V6.0**.

### 4.4 Le Pont (plateforme `climb`) — niveau 1, 3 salles `RMS`
- Salles : `contenu/donnees/RMS.json` (`n` nom, `e` sortie `r`/`u`, `s` départ en tuiles, `t` conseils [texte, secondes], `r` rectangles `[x, y, w, h, c]` avec `c` = `#` mur, `^` pointes, `*` fragment, `o` cristal de dash). Grille 40×22 tuiles de 8 px (écran 320×176).
- **Physique** (pas fixe 1/60, boîte 7×10, déplacement par sous-pas de 1 px) :
  marche 90 px/s ; accélération sol 1000, air 650 (400 sans direction), 400 pour freiner une course plus rapide ; gravité 900 (450 en tenant SAUT quand |vy| < 40) ; chute max 160 (30 en glissant sur un mur) ; saut vy = −105 maintenu 0,2 s ; « temps de coyote » 0,1 s ; tampon de saut 0,1 s ; dash 240 px/s pendant 0,15 s (diagonales, ×0,67 en sortie), recharge 0,2 s, **un seul dash en l'air** (rechargé au sol ou par un cristal vert, qui revient 2,5 s plus tard) ; accroche (Maj / V) : endurance 110, −45,5/s en montant, −10/s immobile ; montée −45 px/s, descente 80 ; saut de mur : vers l'extérieur vy −105, vx 130 ; contre le mur 27,5 d'endurance ; mort sur pointe ou chute (réapparition 0,6 s ; tous les 5 morts : « Hou... Sois fier de tes morts, petit fantôme. »). Fragments : 3 par traversée (`B`), compte final affiché ; progression mémorisée salle par salle (`cps_pont`).
- À refaire dans le moteur : un cœur sans moteur comme pour la V6 (même discipline, mêmes tests par traces). **Recommandation : rejouer ce niveau dans le cœur V6** (le déplacement vu du dessus et le dash existent déjà) plutôt que de recoder une plateforme latérale — c'est une décision de conception qui t'appartient.

### 4.5 Le Refus de la V5.12 (`boss` + `dodge`) — l'ancêtre de la V6.0
- `boss` : tour par tour, PV 20 et Refus 100. **ATTAQUER** : Refus +6. **CHANTER** : un des 5 souvenirs de `MEM` (dans l'ordre, en boucle), Refus −20, PV +4. **FUIR** : « Tu ne peux pas fuir un refus », Refus +10. Après chaque choix, **`dodge`** : un mini-jeu d'esquive de `5 + min(r,5) × 0,4` s (r = nombre de choix déjà faits), vitesse × `1 + min(r,8) × 0,08`, cadence ÷ `1 + min(r,8) × 0,06`, un motif par tour dans l'ordre `[CHUTE, REMONTÉE, BALAYAGE, COURONNE, MIXTE]`. Marc y va à 190 px/s au clavier (320 px/s vers le pointeur), un coup = −2 PV puis 1,2 s d'invulnérabilité. La partie se termine à PV ≤ 0 (« GAME OVER · CONTINUER ? ») ou Refus ≤ 0 (arcane 02 ouvert).
- **Les motifs de la V6.0 en viennent** : mêmes cinq motifs, mêmes cadences de base (0,24 / 0,26 / 0,4 / 0,9 / 0,3 s), mêmes dégâts et invulnérabilité ; les vitesses sont voisines (V5.12 : 150 / 140 / 130 / 85 px/s ; V6.0 : 160 / 150 / 139 / 91 × la pression).
- Dans la V6.0 le tour par tour a disparu : on chante *pendant* l'esquive (voir `specs/REGLES.md`). `scenarios/boss.json` garde les textes d'origine (annonce « BOSS ACTIF DÉTECTÉ », frappes, chants, fin « Le Refus replie ses ailes »).

### 4.6 Le Tarot (91 arcanes), la Quête de Passage, les crédits, l'écran-titre
- **Tarot** : `contenu/textes/prive/TR.json` (privé) + images `contenu/medias/images/AIM_*` (`a1a`… = toiles d'arcane ; `ART` : arcane → liste de toiles ; seules quelques arcanes ont une image, les autres affichent « toile à venir » dans ma V5.5 — à décider) + `donnees/ACTS.json` (8 actes), `RN.json` (chiffres romains).
- **Quête de Passage** (QdP : carte, feed, trace, jeu ; 5 lieux réels de Saint-Georges) : `donnees/PL.json`, `NEW.json`, `GEO.json` (coordonnées), `GL.json` (lieu → arcane / boss), `QT.json` (onglets). L'état local est dans `localStorage` (`qdp`).
- **Crédits** : `donnees/CREDITS.json` (suite `[type, texte]` : `t` titre, `p` paragraphe, `h` en-tête, `q` citation) ; défilement vertical lent, déclenchés quand les niveaux sont tous `[OK]` et que `cps_end` n'existe pas.
- **Écran-titre / intro** : `scenes_pixels/NESI_nesi.png` (la cartouche, 256×320) ; vidéo `medias/video/intro.mp4` (→ `medias_moteurs/video/intro.ogv` pour Godot ; `.mp4` direct pour Unity) ; musiques : `theme` (écran-titre, 334 s), `mus-2_suns` (229 s). Les quatre autres pistes (`2_Suns`, `Okus_Pokus`, `Okus_Pokus_Opus`, `Gregorian_Boss_Fight`) viennent du zip V5.12 et sont maintenant dans `medias/audio/` (mp3) et `medias_moteurs/audio/` (ogg). Correspondance niveau → musique, lue dans `MUS` du jeu : Pont et Rouge Rang = `2_Suns` ; Domaine de la Lune = `Okus_Pokus` ; Le Mot avant les mots = `Okus_Pokus_Opus` ; le Refus (combat) = `Gregorian_Boss_Fight` ; carte, Tarot et arcane = `NES_qcpunkscene_net`, `occult_cookus`, `occult_pokus` (**pas fournies** : le jeu reste silencieux là). Titre = `theme`.
- **Volumes** : `MVOL = {theme 0,7, boss 0,6, pont 0,62, rouge 0,6}` ; fondu `musFade`.

### 4.7 Sauvegardes de la V5.12 (clés `localStorage`)
`cps_save_v1` (`{s: état des niveaux, u: arcanes}`), `cps_pont` (salle du Pont atteinte), `cps_end` (crédits vus), `cps_interlude`, `qdp` (cartes QdP). La V6.0 lit déjà `cps_save_v1` pour les arcanes (`progress`).

## 5. Ce qui n'est PAS fait (honnêtement)

- Les systèmes de §4 (scènes narratives, jeu d'accords, plateforme, Tarot, QdP, crédits) ne sont **pas rebâtis** dans les moteurs : leurs données, textes, médias et règles sont sortis et documentés, pas réimplémentés. Le cœur jouable V6.0 est, lui, complet et testé.
- Rien n'a été **joué par un humain** (sensations, équilibre) : c'est ton rôle.
- **Unity** : voir `unity/README_UNITY.md`.
- **Export** (Windows, macOS, Linux, Android, web) : non essayé (modèles d'export absents du bac à sable).
- **Sprites** : toujours les formes provisoires pour la V6.0 ; les vrais sprites de Marc existent dans `contenu/sprites/` (fantôme à capuche, 16×16) et se branchent dans `dessin.gd` / `SoftRenderer`.
