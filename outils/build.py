#!/usr/bin/env python3
"""Assemble le jeu en UN seul fichier HTML qui s'ouvre d'un double-clic, hors ligne.

Pourquoi : un navigateur refuse de charger des modules JavaScript depuis un fichier local (file://).
Ce script colle les modules de src/ dans l'ordre de leurs dépendances, glisse la police en base64
dans la page et vérifie la syntaxe. Aucune dépendance : Python 3 seulement (Node sert à la
vérification s'il est installé).

Règles des modules (le script s'arrête avec un message clair si l'une est enfreinte) :
  - imports sur une seule ligne : import { a, b } from './x.js';   (pas de « as », pas de « * »)
  - exports de déclarations : export const / let / function / class   (pas d'export { }, pas de default)
  - deux modules ne déclarent jamais le même nom au premier niveau (tout finit dans une seule portée)

Textes d'arcanes : data/arcanes.js (public, six titres) est remplacé par data/arcanes.prive.js (les 91 textes, ignoré par git)
quand ce dernier existe. `--public` l'ignore et vérifie qu'aucun texte privé ne s'est glissé dans le fichier produit.

Usage :  python3 outils/build.py [--out chemin.html] [--public] [--no-check]
"""
import argparse
import base64
import hashlib
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
ENTRY = ROOT / 'src' / 'main.js'
PAGE = ROOT / 'index.html'
FONT = ROOT / 'assets' / 'fonts' / 'PressStart2P.woff2'
MODULE_TAG = '<script type="module" src="./src/main.js"></script>'
FONT_URL = 'url("assets/fonts/PressStart2P.woff2")'
DEFAULT_OUT = ROOT / 'dist' / 'COOKUS-POKUS-S_V6-0_TRANCHE-E5.html'
ARC_PUBLIC = (ROOT / 'data' / 'arcanes.js').resolve()
ARC_PRIVATE = (ROOT / 'data' / 'arcanes.prive.js').resolve()
SOURCE_OVERRIDE = {}      # module -> fichier réellement lu à sa place (rempli par main)

IMPORT_RE = re.compile(r'^import\s*\{([^}]*)\}\s*from\s*[\'"]([^\'"]+)[\'"]\s*;?[ \t]*$', re.M)
STRAY_IMPORT_RE = re.compile(r'^[ \t]*import\b(?!\s*\()', re.M)
EXPORT_DECL_RE = re.compile(r'^export\s+((?:async\s+)?(?:const|let|var|function\*?|class)\s+)([A-Za-z_$][\w$]*)', re.M)
BAD_EXPORT_RE = re.compile(r'^export\s*(\{|default\b|\*)', re.M)
TOP_DECL_RE = re.compile(r'^(?:export\s+)?(?:async\s+)?(?:const|let|var|function\*?|class)\s+([A-Za-z_$][\w$]*)', re.M)


def fail(msg):
    print('ERREUR : ' + msg, file=sys.stderr)
    sys.exit(1)


def rel(p):
    try:
        return str(p.relative_to(ROOT))
    except ValueError:
        return str(p)


def read_src(path):
    return SOURCE_OVERRIDE.get(path, path).read_text('utf-8')


def exports_of(path):
    return {m.group(2) for m in EXPORT_DECL_RE.finditer(read_src(path))}


def collect(entry):
    """Renvoie la liste des modules dans l'ordre : chaque module après ceux qu'il importe."""
    order, done, stack = [], set(), []

    def visit(path):
        if path in stack:
            fail('import circulaire : ' + ' -> '.join(rel(p) for p in stack + [path]))
        if path in done:
            return
        stack.append(path)
        src = read_src(path)
        if BAD_EXPORT_RE.search(src):
            fail(rel(path) + " : « export { } », « export default » et « export * » ne sont pas pris en charge")
        for m in IMPORT_RE.finditer(src):
            target = (path.parent / m.group(2)).resolve()
            if not target.is_file():
                fail(rel(path) + ' : module introuvable ' + m.group(2))
            have = exports_of(target)
            for raw in m.group(1).split(','):
                name = raw.strip()
                if not name:
                    continue
                if not re.fullmatch(r'[A-Za-z_$][\w$]*', name):
                    fail(rel(path) + ' : import non pris en charge « ' + name + ' » (pas de « as »)')
                if name not in have:
                    fail(rel(path) + ' : « ' + name + ' » n\'est pas exporté par ' + rel(target))
            visit(target)
        if STRAY_IMPORT_RE.search(IMPORT_RE.sub('', src)):
            fail(rel(path) + ' : import à écrire sur une seule ligne : import { a, b } from \'./x.js\';')
        stack.pop()
        done.add(path)
        order.append(path)

    visit(entry.resolve())
    return order


def bundle(order):
    owner, parts = {}, []
    for path in order:
        src = read_src(path)
        for name in TOP_DECL_RE.findall(src):
            if name in owner and owner[name] != path:
                fail('« ' + name + ' » est déclaré dans ' + rel(owner[name]) + ' et dans ' + rel(path)
                     + ' : change l\'un des deux noms')
            owner[name] = path
        body = IMPORT_RE.sub('', src)
        body = EXPORT_DECL_RE.sub(lambda m: m.group(1) + m.group(2), body)
        shown = rel(SOURCE_OVERRIDE.get(path, path))
        parts.append('// ── ' + shown + ' ' + '─' * max(2, 60 - len(shown)) + '\n' + body.strip('\n') + '\n')
    js = "(() => {\n'use strict';\n" + '\n'.join(parts) + '})();\n'
    return js.replace('</script', '<\\/script')


def leak_check(js):
    """Version publique : aucun extrait d'un texte privé ne doit se retrouver dans le fichier produit."""
    priv = ARC_PRIVATE.read_text('utf-8')
    for m in re.finditer(r'x: "((?:[^"\\]|\\.)*)"', priv):
        txt = m.group(1)
        if len(txt) >= 60 and txt[:40] in js:
            fail('un texte d\'arcane privé se trouve dans la version publique : « ' + txt[:40] + '… »')


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--out', default=str(DEFAULT_OUT), help='fichier HTML à produire')
    ap.add_argument('--public', action='store_true', help="version publique : n'embarque pas les textes d'arcanes privés")
    ap.add_argument('--no-check', action='store_true', help='ne pas vérifier la syntaxe avec Node')
    args = ap.parse_args()

    private = (not args.public) and ARC_PRIVATE.is_file()
    if private:
        SOURCE_OVERRIDE[ARC_PUBLIC] = ARC_PRIVATE

    html = PAGE.read_text('utf-8')
    if MODULE_TAG not in html:
        fail('index.html : balise ' + MODULE_TAG + ' introuvable')
    if FONT_URL not in html:
        fail('index.html : référence de police ' + FONT_URL + ' introuvable')
    if not FONT.is_file():
        fail('police absente : ' + rel(FONT))

    order = collect(ENTRY)
    js = bundle(order)
    if args.public and ARC_PRIVATE.is_file():
        leak_check(js)

    font64 = base64.b64encode(FONT.read_bytes()).decode('ascii')
    out_html = html.replace(FONT_URL, 'url(data:font/woff2;base64,' + font64 + ')')
    build_id = hashlib.sha1((js + out_html).encode('utf-8')).hexdigest()[:7]
    out_html = out_html.replace(MODULE_TAG, '<script>\n' + js + '</script>')
    out_html = out_html.replace('@@BUILD@@', build_id)

    if not args.no_check:
        node = shutil.which('node')
        if node:
            with tempfile.TemporaryDirectory() as d:
                tmp = pathlib.Path(d) / 'bundle.js'
                tmp.write_text(js, 'utf-8')
                r = subprocess.run([node, '--check', str(tmp)], capture_output=True, text=True)
                if r.returncode:
                    fail('syntaxe JavaScript invalide :\n' + r.stderr)
        else:
            print('(Node absent : syntaxe non vérifiée)')

    out = pathlib.Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(out_html, 'utf-8')
    print('OK  %s  %.1f Ko  build %s  (%d modules, textes d\'arcanes : %s)' % (out, out.stat().st_size / 1024, build_id, len(order), 'PRIVÉS' if private else 'publics'))
    for p in order:
        print('    ' + rel(p))


if __name__ == '__main__':
    main()
