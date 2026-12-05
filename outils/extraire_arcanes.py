#!/usr/bin/env python3
"""Lit les 91 textes d'arcanes dans une V5.x du jeu et écrit data/arcanes.prive.js.

Les textes sont dans la V5.x sous la forme  const TR=[[1,0,"TITRE","texte"],[2,0,...],...];
Ce fichier n'entre jamais dans le dépôt public (il est dans .gitignore) : `outils/build.py` s'en sert pour les
fichiers de jeu privés et l'ignore avec --public.

Usage :  python3 outils/extraire_arcanes.py chemin/vers/Cookus-Pokus-S_ArtFantome_v5-7.html

Le fichier lu est traité comme des données : il n'est jamais exécuté (un petit lecteur de tableaux JavaScript, sans Node).
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'arcanes.prive.js'
START_RE = re.compile(r'const\s+TR\s*=\s*\[')
ESC = {'n': '\n', 't': '\t', 'r': '\r', 'b': '\b', 'f': '\f', 'v': '\v', '0': '\0'}


class Lecteur:
    """Lit un tableau JavaScript fait de tableaux, de nombres et de chaînes ; refuse tout le reste."""

    def __init__(self, s, i):
        self.s, self.i = s, i

    def blancs(self):
        s = self.s
        while self.i < len(s) and s[self.i] in ' \t\r\n':
            self.i += 1

    def valeur(self):
        self.blancs()
        c = self.s[self.i]
        if c == '[':
            return self.tableau()
        if c in '"\'':
            return self.chaine()
        m = re.compile(r'-?\d+(?:\.\d+)?').match(self.s, self.i)
        if m:
            self.i = m.end()
            return float(m.group()) if '.' in m.group() else int(m.group())
        raise ValueError('valeur inattendue à la position %d : %r' % (self.i, self.s[self.i:self.i + 30]))

    def tableau(self):
        self.i += 1
        out = []
        while True:
            self.blancs()
            if self.s[self.i] == ']':
                self.i += 1
                return out
            out.append(self.valeur())
            self.blancs()
            if self.s[self.i] == ',':
                self.i += 1
            elif self.s[self.i] != ']':
                raise ValueError('« , » ou « ] » attendu à la position %d' % self.i)

    def chaine(self):
        q = self.s[self.i]
        self.i += 1
        out = []
        while True:
            c = self.s[self.i]
            if c == q:
                self.i += 1
                return ''.join(out)
            if c == '\\':
                self.i += 1
                e = self.s[self.i]
                if e == 'u':
                    out.append(chr(int(self.s[self.i + 1:self.i + 5], 16)))
                    self.i += 5
                    continue
                if e == 'x':
                    out.append(chr(int(self.s[self.i + 1:self.i + 3], 16)))
                    self.i += 3
                    continue
                out.append(ESC.get(e, e))      # \' \" \\ et le reste : le caractère lui-même
                self.i += 1
                continue
            out.append(c)
            self.i += 1


def main():
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    src = pathlib.Path(sys.argv[1])
    if not src.is_file():
        print('Fichier introuvable : %s' % src)
        return 2
    html = src.read_text('utf-8', errors='replace')
    starts = list(START_RE.finditer(html))
    if len(starts) != 1:
        print('Attendu : une seule déclaration « const TR=[ » dans %s, trouvé %d' % (src.name, len(starts)))
        return 1
    try:
        rows = Lecteur(html, starts[0].end() - 1).tableau()
    except (ValueError, IndexError) as e:
        print('Tableau illisible : %s' % e)
        return 1
    arcs = {}
    for r in rows:
        if not (isinstance(r, list) and len(r) >= 4 and isinstance(r[0], int) and isinstance(r[2], str) and isinstance(r[3], str)):
            print('Ligne inattendue : %r' % (r,))
            return 1
        arcs[r[0]] = {'t': r[2], 'x': r[3]}
    if sorted(arcs) != list(range(1, 92)):
        print('Attendu les arcanes 1 à 91, trouvé %d arcanes (de %s à %s)' % (len(arcs), min(arcs), max(arcs)))
        return 1
    lines = ['// Généré par outils/extraire_arcanes.py à partir de %s.' % src.name,
             '// NE PAS PUBLIER : les 91 textes des arcanes ne vont pas dans le dépôt public (ce fichier est dans .gitignore).',
             'export const ARCANES = {']
    for n in sorted(arcs):
        lines.append('  %d: { t: %s, x: %s },' % (n, json.dumps(arcs[n]['t'], ensure_ascii=False), json.dumps(arcs[n]['x'], ensure_ascii=False)))
    lines.append('};')
    OUT.write_text('\n'.join(lines) + '\n', 'utf-8')
    print('OK  %d arcanes -> %s  (%.1f Ko)' % (len(arcs), OUT.relative_to(ROOT), OUT.stat().st_size / 1024))
    return 0


if __name__ == '__main__':
    sys.exit(main())
