# Cookus Pokus S — projet Unity

Ce dossier est un projet Unity (6000.x, Unity 2022 LTS convient aussi) qui contient **la même règle de jeu que la version web et que le projet Godot**, plus une vue minimale jouable.

## Ouvrir et jouer
1. Unity Hub → *Add project from disk* → ce dossier `unity/`.
2. **Edit ▸ Project Settings ▸ Player ▸ Active Input Handling = Both** (le code gère l'ancien gestionnaire et l'Input System ; « Both » évite tout souci).
3. Ouvrir n'importe quelle scène (même vide) et appuyer sur Play : `CookusBoot` se lance tout seul (`RuntimeInitializeOnLoadMethod`), il n'y a rien à poser dans la scène.

Touches : flèches/WASD bouger · Espace ou Maj dash · J/Z frapper · K/X chanter · 1–5 ou Q/E choisir le chant · Entrée jouer · Retour arrière (titre) efface la progression.

## Organisation
| Dossier | Rôle |
|---|---|
| `Assets/Scripts/Sim/` | Le cœur : C# pur, **aucune référence à UnityEngine** (asmdef `noEngineReferences`). Port ligne à ligne de `src/*.js`. |
| `Assets/Scripts/Jeu/` | La vue : `CookusBoot` (boucle, entrées, sons synthétisés, sauvegarde PlayerPrefs), `SoftScreen` (écran 384×216 en pixels), `Font8` (police 8×8 tirée de Press Start 2P). |
| `Assets/Resources/Donnees/` | Les données du jeu (salles, chants, config…) — **copies** de `../donnees/`. |
| `Tests/CpsTests/` | Tests hors Unity : `dotnet run -c Release` rejoue les vecteurs et les 19 parties enregistrées par la version web. |
| `Tests/CompileCheck/` | Vérifie que la vue compile contre de faux `UnityEngine` (`dotnet build`). |

Les données se synchronisent depuis la racine : `python3 outils/synchroniser_donnees.py` (option `--verif` pour contrôler sans copier). Ne jamais éditer les copies.

## Ce qui est vérifié, et ce qui ne l'est pas
**Vérifié** (dotnet 8, sans Unity) :
- le cœur C# donne **exactement** les mêmes états et évènements que la version web sur 19 parties (jusqu'à 23 000 pas), plus les vecteurs (aléatoire, fréquences, accords, collisions, sauvegarde) ;
- la vue compile contre des stubs d'UnityEngine.

**Non vérifié — je n'ai pas pu ouvrir Unity ici** :
- l'import du projet dans l'éditeur, le rendu réel, le son, la manette (non gérée), le build ;
- la compatibilité exacte des noms de touches de l'Input System selon la version du paquet.
Si quelque chose casse à l'ouverture, c'est dans `Assets/Scripts/Jeu/` (quelques centaines de lignes) ; le cœur, lui, est testé.

## Pièges de portage (importants si vous réécrivez la vue)
- `double` partout, jamais `float` ni `Vector2` dans le cœur : la simulation doit rester identique au bit près à la version web.
- `MathJs.Hypot` n'est pas `Math.Sqrt(x*x+y*y)` : JavaScript utilise un algorithme normalisé ; remplacer change des parties.
- Le hasard est un xorshift32 sur `uint` en `unchecked` ; ne pas utiliser `System.Random` dans le cœur.
- Pas pour la simulation : `Cfg.STEP = 1/60` fixe ; la vue accumule le temps réel et appelle `Game.StepGame` autant de fois que nécessaire.
- Les évènements (`g.evs`) sont la seule voie vers le son et les messages ; vider la liste après lecture.
- Rien du texte narratif privé (les 91 arcanes) n'est dans ce projet.
