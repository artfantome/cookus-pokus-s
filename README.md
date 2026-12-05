# Cookus Pokus S · V6.0 · tranche jouable (étapes 1 à 5)

Un jeu vu du dessus, en **un seul fichier HTML** (aucun média, aucun serveur, s'ouvre d'un double-clic).
La V6.0 prend le virage « le gameplay d'abord ». Cette tranche ne sert qu'à répondre à une question :

> *Est-ce que jouer à COOKUS POKUS S est amusant, même lorsqu'on ne connaît absolument rien à Bossarka ?*

Tout est en formes provisoires (rectangles de code, palette de la V5.5). Les vrais sprites vus du dessus restent à dessiner : on ne les invente pas.

## En trente secondes

Tu es Marc. Quatre salles, puis le Refus. Dans chaque salle, des émetteurs te tirent dessus. Chaque cible porte un **numéro d'arcane** (et sa fréquence). Tu as deux façons d'agir :

- **FRAPPER** (tir rapide) : tu les abîmes, mais **le Refus monte** : ses tirs vont plus vite et plus fort.
- **CHANTER** (lent, tu avances à 35 % de ta vitesse, donc tu es exposé) : choisis parmi 5 chants celui dont le **numéro est le plus proche de celui de la cible**. Plus il est juste (barre verte sous la case), plus le chant baisse le Refus, te soigne et **apaise** la cible. Un émetteur apaisé **ouvre son arcane** ; un émetteur détruit n'ouvre rien.

Quand tous les émetteurs d'une salle sont apaisés ou détruits, la salle est résolue (+6 PV) et la sortie, en haut, mène à la suivante. Quitter une salle sans l'avoir résolue **nourrit le Refus** (+10). Dans la salle du Refus, il porte cinq arcanes l'un après l'autre (un par bande de 20 points de jauge) : à toi de suivre ses changements. Jauge à 0 : il n'est pas battu, il est apaisé.

## Commandes

| | |
|---|---|
| Se déplacer | `WASD` · `ZQSD` · flèches · stick de la manette · stick tactile |
| Frapper | `C` · `K` · `Espace` · clic gauche · `A` · bouton FRAPPER (maintenir = enchaîner) |
| Chanter | `V` · `G` · `Maj` · `X` de la manette · bouton CHANTER (maintenir = enchaîner les chants) |
| Choisir le chant | `1` à `5` · `E` / `R` · molette · clic sur la case · `LB` / `RB` · bouton CHANT > |
| Dash | `X` · `L` · clic molette · `B` · bouton DASH (il coupe le chant en cours : c'est la sortie de secours) |
| Pause | `P` · `Échap` · `Start` |
| Réglages en direct | `F2` ou bouton RÉGLAGES |
| Plein écran · son | `F` · `M` |

Marc a 20 PV ; chaque coup en retire 2 puis donne 1,2 s d'invulnérabilité (règles de la V5.5). Pendant le dash, il esquive (réglable).

## Réglages en direct (`F2`)

Vingt réglages en quatre groupes : Marc (marche, dash), frapper et chanter (cadence, gain de jauge par tir, durée d'un chant, vitesse pendant un chant, portée de l'accord), le Refus (pression, motif, montée par niveau, densité des tirs, tirs pendant un chant, jauge au départ), aides et affichage (**chant choisi par le jeu**, secousses et flashs, arrêt sur image).
Les valeurs changent tout de suite et se gardent sur l'appareil. **COPIER LES VALEURS** met ton réglage dans le presse-papiers : colle-le dans un message pour qu'il devienne la valeur par défaut (`src/config.js`).

`?room=N` (1 à 5) commence à la salle N (5 = le Refus) ; `?seed=N` donne toujours la même partie.

## Sauvegarde

Les arcanes ouverts, les fragments, le nombre d'expéditions et les records restent sur l'appareil (`cps_save_v2`). La V6 reprend les arcanes déjà ouverts dans la V5.x (`cps_save_v1`, jamais modifiée) et l'ancien meilleur temps. **EFFACER LA SAUVEGARDE** (panneau des réglages, deux clics) remet tout à zéro et la V5.x n'est plus relue.

## Ce que la tranche est, et n'est pas (limites honnêtes)

**Vérifié par des machines** : les règles ci-dessus, la loi des fréquences de la V5.5, les textes de la V5.5 repris mot pour mot, l'enchaînement complet des quatre salles et du Refus, la sauvegarde, l'accessibilité de base, la mise en page sur dix tailles d'écran.

**Pas vérifié, parce que personne ne l'a joué** : si c'est amusant, et si la difficulté est juste. Les joueurs automatiques gagnent facilement (un chanteur immobile bat le Refus en une minute) : l'équilibre reste à juger avec de vraies mains, d'où les réglages. Les valeurs de départ (durée d'un chant, 6 chants pour apaiser à 0,75 d'accord, densité des tirs...) sont des valeurs de départ.

**Pas encore fait** :
- **L'effet propre de chaque chant** (ce que « La Première Note Brayée » fait de plus que baisser le Refus) : c'est de la création, décision 5 du document de comparaison ; elle s'écrit avec l'auteur. Aujourd'hui les cinq chants ne diffèrent que par leur arcane, leurs accords sonores (lus dans les textes par la V5.7) et leur nom.
- **Une utilité aux fragments et aux arcanes ouverts** : ils se comptent et se gardent, mais n'achètent ni ne débloquent rien encore.
- **La variété du « roguelike »** : quatre salles écrites à la main, toujours dans le même ordre ; seuls les tirs et leurs rythmes changent d'une partie à l'autre (graine). Plus de salles = du contenu à dessiner.
- **Les numéros d'arcane des émetteurs** (3, 48, 5, 79, 45, 6, 1, 47, 78) sont provisoires : choisis à un ou deux pas des cinq chants pour que chacun serve quelque part.
- Les vrais sprites, la musique des écrans carte/Tarot, le Tarot (écran des 91 arcanes). Les quatre MP3 du jeu narratif sont maintenant dans `contenu/`.

## Les 91 textes d'arcanes ne sont pas dans ce dépôt

Les textes complets des arcanes ne se publient pas. Le dépôt ne contient que six titres déjà lisibles dans le jeu (`data/arcanes.js`). Pour jouer avec les titres des 91 arcanes sur ta machine :

```bash
python3 outils/extraire_arcanes.py chemin/vers/Cookus-Pokus-S_ArtFantome_v5-7.html   # écrit data/arcanes.prive.js (ignoré par git)
python3 outils/build.py                                                               # fichier de jeu privé : titres des 91 arcanes
python3 outils/build.py --public --out docs/index.html                                # fichier publiable : aucun texte privé, et le script vérifie qu'aucun ne s'y est glissé
```

## Construire et tester

```bash
python3 outils/build.py                       # -> dist/COOKUS-POKUS-S_V6-0_TRANCHE-E5.html (textes privés si data/arcanes.prive.js existe)
python3 outils/build.py --public --out docs/index.html   # le fichier publié

node tests/sim.mjs --verifier                 # 130 contrôles du cœur du jeu, sans navigateur (loi des fréquences, accord, jauge, phases, sauvegarde...)
node tests/sim.mjs                            # tableau d'équilibrage : joueurs automatiques (inactif, frappeur, chanteur, esquiveur)

pip install playwright && playwright install chromium
python3 tests/t_v6.py                         # 65 tests dans un vrai Chromium (50 s) + captures dans tests/out/
python3 tests/t_v6.py --only=chant            # seulement les tests dont le nom contient « chant »
```

`outils/build.py` n'a besoin que de Python 3 : il colle les modules de `src/` dans l'ordre de leurs dépendances (imports sur une ligne, exports de déclarations, noms uniques au premier niveau), glisse la police en base64 et vérifie la syntaxe avec Node s'il est là.
Pour travailler sans reconstruire : `python3 -m http.server` puis `http://localhost:8000/` (un navigateur refuse les modules JavaScript depuis `file://`).

Les tests ouvrent le jeu avec `?test&seed=N` : la simulation n'avance que par `tick()` (un pas = 1/60 s), donc tout est reproductible. `?test=live` la laisse tourner en temps réel.

## Organisation

```
index.html            page et styles (la police est référencée, le build l'intègre)
src/config.js         constantes de la V6.0 et valeurs par défaut des réglages
src/rng.js            aléatoire reproductible
src/world.js          salle et collisions
src/player.js         Marc : déplacement, dash, tampon d'appui
src/enemies.js        le tireur du Refus (5 motifs de la V5.5) et les émetteurs des salles
src/magic.js          loi des fréquences, les 5 chants, accord, accords musicaux
src/game.js           toute la simulation d'une expédition (sans écran ni son)
src/progress.js       sauvegarde v2 et reprise de la v1
src/input.js          clavier · manette · souris · tactile -> une seule couche
src/audio.js          bips et chants (oscillateurs, comme en V5.5)
src/view.js           secousses, particules, messages : ce qui se voit sans changer la partie
src/render.js         dessin sur canevas 384 x 216 (formes provisoires)
src/ui.js             panneau de réglages
src/main.js           scènes (début, jeu, paroles, pause, fin), boucle à pas fixe, branchements
data/rooms.js         les 4 salles et celle du Refus, au format de salle de la V5.5
data/arcanes.js       titres publics ; data/arcanes.prive.js : les 91 textes (jamais publié)
outils/build.py       assemblage en un fichier ; outils/extraire_arcanes.py : lit les 91 textes dans une V5.x
tests/t_v6.py         65 tests dans un navigateur ; tests/sim.mjs et tests/bots.mjs : simulation sans navigateur
```

## Publier

Dépôt public : GitHub Pages sert `docs/index.html` gratuitement. *Settings → Pages → Build and deployment → Deploy from a branch → `main` / `/docs`*. L'adresse sera `https://artfantome.github.io/cookus-pokus-s/`.
Régénérer `docs/index.html` avec `--public` (commande ci-dessus) avant de pousser une version à faire jouer.

> Tant que le dépôt est public, tout ce qu'on y met est lisible par n'importe qui : le code et cette tranche (sans média) y ont leur place, les peintures et les 91 textes non.

## Polices et licence

La police *Press Start 2P* est sous licence SIL Open Font License 1.1 (`assets/fonts/OFL-PressStart2P.txt`).
Le code n'a pas encore de licence : sans fichier de licence, c'est « tous droits réservés » par défaut. C'est à l'auteur de choisir.

## Continuer dans Godot ou Unity

Lire **`PORTAGE.md`** d'abord. En bref :

| Dossier | Contenu |
|---|---|
| `donnees/` | Les données du jeu (salles, constantes, chants, textes d'interface) : source unique lue par la web, Godot et Unity. |
| `specs/` | `REGLES.md` (règles en français), `vecteurs.json` et 19 parties enregistrées (`specs/traces/`) : la référence que chaque portage doit rejouer à l'identique. |
| `godot/` | Projet Godot 4 jouable. Test : `godot --headless --path godot --script res://tests/lancer_tests.gd`. |
| `unity/` | Projet Unity (cœur C# + vue minimale). Test : `cd unity/Tests/CpsTests && dotnet run -c Release`. |
| `contenu/` | Extraction de la V5.12 (outils versionnés ; le contenu lui-même reste personnel, hors dépôt). |

Après toute modification de `donnees/` ou `specs/` : `python3 outils/synchroniser_donnees.py`.
