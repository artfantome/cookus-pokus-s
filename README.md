# Cookus Pokus S · V6.0 · tranche jouable

Un jeu d'esquive vu du dessus, en **un seul fichier HTML** (60 Ko, aucun média, aucun serveur).
La V6.0 prend le virage « le gameplay d'abord » : cette tranche ne sert qu'à répondre à une question —
*est-ce que se déplacer, dasher et esquiver les motifs du Refus est agréable, même quand on ne connaît rien de Bossarka ?*

Tout est en formes provisoires (rectangles de code, palette de la V5.5). Les vrais sprites vus du dessus restent à dessiner : on ne les invente pas.

## Jouer

- **En ligne** : ouvrir `docs/index.html` (voir « Publier » plus bas pour en faire une adresse web).
- **Hors ligne** : télécharger `docs/index.html` et le double-cliquer.

| | |
|---|---|
| Se déplacer | `WASD` · `ZQSD` · flèches · stick de la manette · stick tactile |
| Dash | `X` / `L` · clic molette · `B` de la manette · gros bouton DASH (tactile) |
| Pause | `P` · `Échap` · `Start` |
| Réglages en direct | `F2` ou bouton RÉGLAGES |
| Plein écran · son | `F` · `M` |

Marc a 20 PV, chaque coup en retire 2 puis donne 1,2 s d'invulnérabilité (règles de la V5.5). Le dash esquive les coups (réglable). Le score est le temps tenu ; le meilleur est gardé sur l'appareil.

## Réglages en direct (`F2`)

Vitesse de marche, vitesse / durée / recharge du dash, invulnérabilité pendant le dash, pression du Refus, motif (ou AUTO), durée d'un motif, montée par niveau.
Les valeurs changent tout de suite, se gardent sur l'appareil, et **COPIER LES VALEURS** met le réglage qui te plaît dans le presse-papiers : colle-le dans un message pour qu'il devienne la valeur par défaut (`src/config.js`).

## Ce qui est dans la tranche (étapes 1-2 du plan V6.0)

1. **Une seule couche de commandes** (clavier, manette, souris, tactile), déplacement en 8 directions à vitesse constante, dash, collisions pixel-près avec des piliers.
2. **Un tireur** qui rejoue les 5 motifs d'esquive du Refus de la V5.5 : chute, remontée, balayage, couronne de 12, mixte — mêmes types de projectiles, mêmes tailles, mêmes cadences (vitesses ×1,07 : arène de 360 px → monde de 384 px). Mort, GAME OVER (textes de la V5.5), recommencer.
   La difficulté monte avec le temps : un niveau par durée de motif, avec la règle de la V5.5 (+5 % de vitesse et +6 % de cadence par niveau, au lieu de la plafonner à 8 niveaux : sans montée, une partie ne finit jamais). Réglage `MONTÉE PAR NIVEAU` : 0 = rien ne monte.

**Pas encore** (étapes 3-5) : la jauge du Refus et les 5 chants avec leur « accord », les 4 salles / récompenses / sauvegarde v2, le Refus en 5 phases et l'écran de fin. Rien de tout cela n'est simulé.

## Construire et tester

```bash
python3 outils/build.py                     # -> dist/COOKUS-POKUS-S_V6-0_TRANCHE-E2.html
python3 outils/build.py --out docs/index.html   # le fichier publié

pip install playwright && playwright install chromium
python3 tests/t_e2.py                       # 25 tests dans un vrai Chromium + captures dans tests/out/
```

`outils/build.py` n'a besoin que de Python 3 : il colle les modules de `src/` dans l'ordre de leurs dépendances, glisse la police en base64 et vérifie la syntaxe (Node, s'il est là).
Pour travailler sans reconstruire : `python3 -m http.server` puis `http://localhost:8000/` (un navigateur refuse les modules JavaScript depuis `file://`).

Les tests ouvrent le jeu avec `?test&seed=N` : la simulation n'avance que par `tick()` (un pas = 1/60 s), donc tout est reproductible. `?seed=N` fonctionne aussi dans le jeu normal : même graine, même partie.

## Organisation

```
index.html          page et styles (la police est référencée, le build l'intègre)
src/config.js       constantes de la V6.0 et valeurs par défaut des réglages
src/main.js         scènes (début, jeu, pause, fin), boucle à pas fixe, réglages
src/input.js        clavier · manette · souris · tactile -> une seule couche
src/player.js       Marc : déplacement, dash, tampon d'appui
src/world.js        collisions
src/enemies.js      le tireur et ses 5 motifs
src/render.js       dessin sur canevas 384 x 216 (formes provisoires)
src/ui.js           panneau de réglages
src/audio.js        bips (oscillateurs, comme en V5.5)
src/rng.js          aléatoire reproductible
data/rooms.js       la salle d'essai, au format de salle de la V5.5
outils/build.py     assemblage en un fichier
tests/t_e2.py       tests automatiques
```

## Publier

Dépôt public : GitHub Pages sert `docs/index.html` gratuitement. *Settings → Pages → Build and deployment → Deploy from a branch → `main` / `/docs`*. L'adresse sera `https://artfantome.github.io/cookus-pokus-s/`.
Régénérer `docs/index.html` (commande ci-dessus) avant de pousser une version à faire jouer.

> Tant que le dépôt est public, tout ce qu'on y met est lisible par n'importe qui : le code et cette tranche (sans média) y ont leur place, les peintures et les 91 textes non.

## Polices et licence

La police *Press Start 2P* est sous licence SIL Open Font License 1.1 (`assets/fonts/OFL-PressStart2P.txt`).
Le code n'a pas encore de licence : sans fichier de licence, c'est « tous droits réservés » par défaut. C'est à l'auteur de choisir.
