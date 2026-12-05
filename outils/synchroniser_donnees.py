#!/usr/bin/env python3
"""Copie donnees/*.json dans les projets moteurs (Godot, Unity) : un seul endroit à modifier, les autres suivent.
   python3 outils/synchroniser_donnees.py          # copie
   python3 outils/synchroniser_donnees.py --verif  # ne copie rien ; code de sortie 1 si une copie diffère
Les projets ne peuvent pas lire un dossier hors d'eux-mêmes une fois exportés : d'où la copie."""
import filecmp, os, shutil, sys

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# (dossier source, dossier cible) : les données du jeu et le contrat de test (specs/) vont dans chaque projet.
PAIRES = [
    ('donnees', 'godot/donnees'), ('donnees', 'unity/Assets/Resources/Donnees'),
    ('specs', 'godot/specs'), ('specs', 'unity/Tests/specs'),
    ('specs/traces', 'godot/specs/traces'), ('specs/traces', 'unity/Tests/specs/traces'),
]


def main():
    verif = '--verif' in sys.argv
    ecart = 0
    for rel_src, rel_dst in PAIRES:
        source, cible = os.path.join(RACINE, rel_src), os.path.join(RACINE, rel_dst)
        projet = os.path.join(RACINE, rel_dst.split('/')[0])
        if not os.path.isdir(projet):
            continue                                   # le projet n'existe pas (encore)
        noms = sorted(f for f in os.listdir(source) if f.endswith('.json'))
        if not verif:
            os.makedirs(cible, exist_ok=True)
        for n in noms:
            src, dst = os.path.join(source, n), os.path.join(cible, n)
            if verif:
                if not os.path.exists(dst) or not filecmp.cmp(src, dst, shallow=False):
                    print('écart :', os.path.relpath(dst, RACINE)); ecart += 1
            else:
                shutil.copyfile(src, dst)
        print(('vérifié : ' if verif else 'copié : ') + rel_src + ' -> ' + rel_dst + ' (' + str(len(noms)) + ' fichiers)')
    return 1 if ecart else 0


if __name__ == '__main__':
    sys.exit(main())
