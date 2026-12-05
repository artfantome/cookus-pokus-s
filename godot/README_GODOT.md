# Cookus Pokus S · portage Godot 4 (tranche V6.0)

Le même jeu que la version web (`../src/`), dans Godot 4.4 ou plus récent (écrit et vérifié avec **Godot 4.7**, moteur GL Compatibility).
Ouvrir le dossier `godot/` dans l'éditeur Godot, puis F5.

## Ce qui est vérifié (dans le vrai moteur, sans éditeur)

```
cd godot
godot --headless --import                                              # une seule fois : prépare .godot/
godot --headless --script res://tests/lancer_tests.gd                  # ✓ 19 traces rejouées à l'identique
godot --headless --script res://tests/jeu_fumee.gd                     # ✓ parcours de jeu complet sans erreur
xvfb-run -a -s "-screen 0 1280x720x24" godot --rendering-driver opengl3 \
    --script res://tests/capture.gd -- --test captures/                # captures PNG 384x216 de tous les écrans
```

`lancer_tests.gd` rejoue les 19 parties enregistrées par la version web (`specs/traces/`, `specs/vecteurs.json`) et retrouve les **mêmes états
et les mêmes évènements** (nombres à 1e-6 près, le reste à l'identique) : générateur aléatoire, fréquences, accords, collisions, sauvegarde, formats.
Ce test est la preuve que le cœur est fidèle. **Relancez-le après chaque changement du dossier `scripts/sim/`.**

Non vérifié ici : le rendu sur carte graphique réelle, le son sur une vraie sortie audio (le serveur de test n'en a pas), la manette, l'export
(les modèles d'export ne sont pas installés dans le bac à sable : *Projet > Exporter* les propose en un clic).

## Organisation

| Dossier | Rôle |
|---|---|
| `scripts/sim/` | **Le cœur du jeu**, sans écran ni son : `game.gd` (un pas de simulation), `player`, `enemies`, `magic`, `world`, `progress`, `rng`, `cfg` (constantes), `mathjs` (fonctions identiques à JavaScript : hypot, round, Number) |
| `scripts/jeu/` | La couche jouable : `main.gd` (écrans, boucle, réglages), `dessin.gd` (rendu), `entrees.gd` (clavier, souris, manette), `son.gd` (sons calculés), `vue.gd` (effets), `palette.gd` |
| `donnees/` | Données du jeu (salles, constantes, chants, textes) : **copies** de `../donnees/`, mises à jour par `python3 ../outils/synchroniser_donnees.py` |
| `specs/` | Parties enregistrées de la version web (copie de `../specs/`) |
| `assets/fonts/` | Press Start 2P (licence OFL) |
| `tests/` | `lancer_tests.gd`, `jeu_fumee.gd`, `capture.gd` |

## Règles à respecter quand vous continuez

1. **Le cœur reste en double précision et sans moteur** : pas de `Vector2`, pas de `CharacterBody2D`, pas de `delta` du moteur. Le pas est fixe (1/60 s) et `main.gd` appelle `G.step_game` 0, 1 ou plusieurs fois par image. Sinon les parties ne se rejouent plus à l'identique.
2. Le **dessin et le son ne touchent jamais l'état de la simulation** (`g`) : ils le lisent. Les évènements `g["evs"]` disent ce qui s'est passé.
3. Pour changer une règle du jeu : la changer d'abord dans la version web (`../src/`), régénérer les traces (`node ../outils/generer_traces.mjs`), recopier (`synchroniser_donnees.py`), puis corriger ce portage jusqu'à ce que `lancer_tests.gd` repasse. Ou bien décider que Godot devient la référence : alors régénérer les traces à partir de Godot.
4. Aucun texte n'est écrit dans le code du jeu : tout vient de `donnees/textes_fr.json` (ne rien inventer : ajouter un texte est une décision d'auteur).
5. Les 91 textes d'arcanes ne sont **pas** dans ce dossier. Pour les voir à l'écran, placez votre propre `donnees/arcanes.prive.json` (même forme que `arcanes_publics.json`) : il est ignoré par git.

## Pièges rencontrés (vérifiés)

- `Math.hypot` de JavaScript n'est pas `sqrt(x*x+y*y)` : voir `mathjs.gd`.
- L'analyseur JSON de Godot se trompe d'un dernier bit sur ~12 % des nombres à 17 chiffres (les valeurs courtes du jeu, comme 0.15 ou 717.17, sont exactes). Les tests comparent donc les nombres à 1e-6 et le générateur aléatoire par son état entier.
- `wrap()` est une fonction globale de GDScript : ne pas nommer une fonction ainsi.
- `String.pad_zeros` complète les chiffres, pas la chaîne.
- La police ne contient pas ▶ ■ ─ : `dessin.gd` les dessine.

## Pour aller plus loin

Remplacer les formes provisoires par de vrais sprites : tout le dessin est dans `scripts/jeu/dessin.gd` (une fonction par objet) ; Marc, l'émetteur et le Refus se remplacent chacun par un `draw_texture` ou par des nœuds `Sprite2D`/`AnimatedSprite2D` sans toucher à `scripts/sim/`. Le contenu graphique et sonore de la V5.12 est extrait dans `../contenu/` (voir `../PORTAGE.md`).
