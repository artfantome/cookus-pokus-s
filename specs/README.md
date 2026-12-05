# specs/ : le contrat que tout portage doit respecter

La version web (`src/*.js`) est la **référence**. Un portage (Godot, Unity…) prouve qu'il joue le même jeu en rejouant
des parties enregistrées et en retrouvant les mêmes états et les mêmes évènements. Rien ici ne dépend d'un moteur.

| Fichier | Contenu |
|---|---|
| `traces/*.json` | 19 parties jouées par la version web : commandes pas à pas, état toutes les `cadence` pas, tous les évènements |
| `vecteurs.json` | petites séries de valeurs à retrouver : aléatoire, fréquences, accords, collisions, sauvegarde, formats |
| `../donnees/*.json` | les données du jeu (constantes, salles, chants, textes) : lues par les portages, jamais recopiées à la main |
| `../tests/rejouer_traces.mjs` | la comparaison de référence (version web) : `node tests/rejouer_traces.mjs` |
| `../outils/generer_traces.mjs` | régénère les traces et les vecteurs (à refaire si les règles de `src/` changent) |

Les traces ont été produites avec Node 22 (moteur V8). C'est ce moteur qui définit `Math.hypot`, `Math.round`, etc. (voir « Pièges »).

## Format d'une trace

```
{ nom, description,
  graine,        // graine du générateur aléatoire (entier)
  salle0,        // salle de départ (0 à 4 ; 4 = le Refus)
  tune,          // réglages complets (les 20 valeurs de donnees/config.json "defaults", plus éventuellement noFire : 1 = aucun tir ; absent = faux)
  pas,           // nombre de pas simulés (1 pas = 1/60 s)
  cadence,       // un point d'état tous les `cadence` pas (plus le pas 0 et le dernier)
  cmds,          // commandes, en séries : [ [n, mx, my, drapeaux, pick, cyc], ... ] = n pas consécutifs avec la même commande
  points,        // [ { k: numéro de pas, e: état } ]
  evenements,    // [ { pas: numéro de pas, t: type, ... } ]
  final }        // état au dernier pas (+ over : 'won' | 'dead' | null)
```

- `drapeaux` : bit 1 = `dash`, 2 = `strike`, 4 = `strikeHeld`, 8 = `sing`, 16 = `singHeld`. `pick` : 0 à 4, ou -1 (aucun). `cyc` : -1, 0 ou +1. `mx`, `my` : nombres (peuvent être irrationnels, ex. cos 0,785…).
- Une commande est donnée **telle quelle** à `stepGame(g, cmd, 1/60)` ; le portage ne calcule aucune commande, il rejoue.
- Évènements : le champ `pas` est le numéro de pas où l'évènement a été émis (0 = à la création). Le reste est la charge de l'évènement :
  `room {i, boss}`, `singStart {k = index du chant 0..4, acc}`, `singDone {acc}`, `singCancel`, `dash`, `shot`, `hitBoss {x,y}`, `hitEm {x,y}`,
  `kill {x,y}`, `calm {arc,x,y}`, `frag {x,y}`, `resolved`, `flee`, `phase {ph,arc}`, `hurt`, `won`, `dead`.
  **Ordre** : tous les évènements d'un pas, dans l'ordre où la simulation les émet (voir `stepGame`, étapes 0 à 8).
- État (`points[].e` et `final`) : `t, ri, roomT, lvl, resolved, over, refus, hp, x, y, fx, fy, dashCd, dashN, dashing, inv, chant, singing, singT, singCd, singBuf, acc, shotCd`,
  `phase, bossArc, pt` (null quand il n'y a pas de Refus dans la salle), `em` = pour chaque émetteur `[state, calm, hp, cd, n, gap, spin]`,
  `frag` = pour chaque fragment 0 ou 1, `nProj, sxProj, syProj` (nombre de projectiles, somme de leurs x, somme de leurs y), `nShots, sxShots, syShots` (idem pour les tirs de Marc),
  `arcs` (arcanes ouverts, **dans l'ordre d'ouverture**, pas triés) et `n` = `{frags, calmed, kills, strikes, hits, songs, flees, cleared}`.

## Comment rejouer

```
g = makeGame(tr.tune, tr.graine, SALLES, tr.salle0)         // émet l'évènement room au pas 0
évènements = take(0) ; comparer(points[k=0])
pour chaque [n, mx, my, f, pick, cyc] de tr.cmds :
    cmd = { mx, my, dash: f&1, strike: f&2, strikeHeld: f&4, sing: f&8, singHeld: f&16, pick, cyc }
    n fois : stepGame(g, cmd, 1/60) ; k++ ; take(k) ; si k est un point : comparer
vérifier k == tr.pas ; comparer la liste d'évènements à tr.evenements (même ordre, mêmes champs)
```

**Comparaison** : nombres à 1e-6 près en relatif (`|a-b| <= 1e-6 × max(1, |a|, |b|)`), entiers / booléens / chaînes / null exacts, tableaux de même longueur et même ordre.
Le but n'est pas la précision à 1e-6 (un portage correct est exact à 1e-12 ou mieux) mais de ne pas faire échouer un test pour un dernier bit de `sin`/`cos`/`pow` qui diffère d'une bibliothèque à l'autre.

## Vecteurs (`vecteurs.json`)

| Clé | À retrouver |
|---|---|
| `rng` | pour chaque graine (clé, entier non signé 32 bits), les 24 premiers tirages de `makeRng(graine)` (exacts) |
| `hz` | `hzOf(n)` pour n = 1 à 91 |
| `accord` | `{a, b, r, v}` : `accordOf(a, b, r) = v` |
| `meilleurChant` | `{arc, r, v}` : `bestChant(arc, r) = v` (index 0..4) |
| `phases`, `pression`, `montee`, `difficulte` | `phaseOf(refus)`, `pressureFactor(refus)`, `levelAt(age, phase)`, `difficulty(pr, lvl, ramp)` |
| `accords` | `songChords(k)` pour les 5 chants (null pour le 5ᵉ) |
| `accordNommes` | `chordFreqs(nom, base, f0)` |
| `format` | `fmtHz`, `fmtArc`, `fmtTime` : chaînes exactes (virgule décimale) |
| `collisions` | `moveBox(salle, x, y, dx, dy, hw, hh)` → `{x, y, hitX, hitY}` |
| `sauvegarde` | suite d'opérations sur un « store » clé → texte : `loadSave`, `recordRun`, `writeSave`, `wipeSave` ; chaque étape donne la sortie attendue |
| `phaseArc` | `[2, 4, 47, 46, 78]` |

## Pièges de portage (vérifiés, pas supposés)

1. **`Math.hypot`** de V8 n'est pas `sqrt(x*x + y*y)` : c'est un algorithme normalisé avec somme de Kahan. Les deux diffèrent au dernier bit dans ~38 % des cas
   (`Math.hypot(0.7071067811865476, 0.7071067811865476)` = 1.0000000000000002). Le cœur utilise `hypot` pour normaliser les directions, la distance aux fragments et la visée.
   Portez l'algorithme : `a=|x|, b=|y|, max=max(a,b)` ; si `max == 0` rendre 0 ; `sum=0, comp=0` ; pour `v` dans `[a, b]` : `n=v/max ; s=n*n-comp ; p=sum+s ; comp=(p-sum)-s ; sum=p` ; rendre `sqrt(sum)*max`.
2. **`Math.round(x)`** = `floor(x + 0.5)`. `Math.Round` de .NET arrondit au pair (banker's) ; `round()` de GDScript arrondit « loin de zéro » (différent pour les négatifs).
3. **`x | 0`** tronque vers zéro (ici toujours sur des valeurs positives : `(rng() * 4) | 0`).
4. **Générateur** : xorshift32 sur des entiers non signés 32 bits, graine mélangée par le finaliseur de murmur3 (`Math.imul`). Masquer à 32 bits après chaque décalage et chaque produit
   (les entiers GDScript font 64 bits ; en C# utiliser `uint` dans un bloc `unchecked`). Le tirage est `s / 4294967296.0` en double.
5. **Tout en double (64 bits)**. Pas de `Vector2`, `Color`, `PackedFloat32Array`, `float` C#, `Mathf`, `UnityEngine.Vector2` dans le cœur : ils sont en 32 bits et une partie de 40 000 pas ne le pardonne pas.
   Les `float` de GDScript sont des doubles (OK) ; les `Vector2` non.
6. **Pas de comparaison « à peu près »** (`is_equal_approx`, `Mathf.Approximately`) : le cœur compare exactement, sauf là où le code web écrit lui-même `EPS = 1e-9` ou `1e-9` / `1e-3` / `ε`.
   `if (mv.x || mv.y)` est vrai pour 6e-17 : testez `!= 0`, pas une tolérance.
7. **Pas fixe uniquement** : la simulation avance par `STEP = 1/60` exactement (constante double `1.0/60.0`), jamais par le `delta` du moteur. Le temps s'accumule en double : `g.t += dt`.
   Un accumulateur côté moteur appelle `stepGame` 0, 1 ou plusieurs fois par image (voir `src/main.js`).
8. **Ordre des tirages aléatoires** : un seul générateur partagé par la partie. À l'entrée d'une salle : un `makeEmitter` par émetteur (dans l'ordre des salles : tire `cd` puis `spin`), puis, pour la salle du Refus, `makeSpawner` (qui garde le même générateur, sans tirer).
   `spawnOne` tire dans l'ordre d'écriture (`x` avant `y`, `left` avant `y`) ; le motif 5 (MIXTE) tire `(rng()*4)|0` avant `spawnOne` ; le motif 2 (REMONTÉE) tire un 2ᵉ nombre (`rng() < 0.5`) **seulement** après le premier `spawnOne`.
9. **Ordre des listes** : `g.proj`, `g.shots`, `g.em` gardent l'ordre d'insertion ; `stepProjectiles` compacte sans réordonner ; les tirs de Marc se parcourent à l'envers avec retrait ; le premier projectile qui touche Marc est retiré, puis `break`.
10. **Nombres décimaux** : lire le JSON en double exact (`double.Parse` avec `CultureInfo.InvariantCulture` en C#). Écrire `toFixed(2)` : `printf`/`ToString("F2")` arrondissent les égalités exactes au pair, JavaScript au supérieur ; sans conséquence ici (les valeurs ne tombent jamais pile), mais les vecteurs `format` le vérifient.
11. **Sans sol, sans physique moteur** : collisions maison (`moveBox`) sur grille de tuiles de 8 px. N'utilisez ni `CharacterBody2D` ni `Rigidbody` pour le cœur : ils ne rendraient pas les mêmes positions.

## Vérifier

```
node tests/rejouer_traces.mjs              # référence web : « ✓ 19 traces rejouées à l'identique »
godot --headless --path godot --script res://tests/lancer_tests.gd        # portage Godot : même ligne
cd unity/Tests/CpsTests && dotnet run -c Release                          # portage Unity (C# hors éditeur) : même ligne
```
