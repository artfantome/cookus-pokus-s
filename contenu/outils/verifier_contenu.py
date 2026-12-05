#!/usr/bin/env python3
"""Contrôle que contenu/ reflète exactement le fichier V5.x donné.
    python3 -I contenu/outils/verifier_contenu.py chemin/index_1.html [contenu]
Vérifie : chaque média du fichier est extrait octet pour octet (sha256), les fichiers du manifeste existent et ont le bon hachage,
les images/sons/vidéos convertis s'ouvrent, les scènes en pixels ont la bonne taille, les 91 arcanes sont présents (en privé), aucun
texte d'arcane n'est dans les fichiers publics. Code de sortie 0 si tout est ✓."""
import base64, hashlib, json, os, re, subprocess, sys
from PIL import Image

src = sys.argv[1]
out = os.path.abspath(sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
echecs = 0


def ok(c, msg):
    global echecs
    print(('✓ ' if c else '✗ ') + msg)
    if not c: echecs += 1


texte = open(src, encoding='utf-8').read()
man = json.load(open(os.path.join(out, 'MANIFEST.json'), encoding='utf-8'))
ok(man['source_sha256'] == hashlib.sha256(open(src, 'rb').read()).hexdigest(), 'le manifeste décrit bien ce fichier source')

# 1. tous les médias de la source sont dans le manifeste
attendus = set()
for m in re.finditer(r'data:[a-z]+/[a-z0-9.+-]+(?:;[a-z0-9=-]+)*;base64,([A-Za-z0-9+/=\s]+)', texte):
    attendus.add(hashlib.sha256(base64.b64decode(re.sub(r'\s+', '', m.group(1)))).hexdigest())
for m in re.finditer(r'<script type="text/plain" id="[^"]+">\s*([A-Za-z0-9+/=\s]{2000,}?)\s*</script>', texte):
    attendus.add(hashlib.sha256(base64.b64decode(re.sub(r'\s+', '', m.group(1)))).hexdigest())
connus = {f['sha256'] for f in man['fichiers']}
ok(attendus <= connus, 'les %d médias distincts du fichier sont tous extraits (%d manquants)' % (len(attendus), len(attendus - connus)))

# 2. les fichiers existent, bon hachage, s'ouvrent
mauvais = []
for f in man['fichiers']:
    p = os.path.join(out, f['chemin'])
    if not os.path.exists(p) or hashlib.sha256(open(p, 'rb').read()).hexdigest() != f['sha256']: mauvais.append(f['chemin'])
ok(not mauvais, '%d fichiers du manifeste présents et identiques%s' % (len(man['fichiers']), ' — écarts : ' + ', '.join(mauvais[:5]) if mauvais else ''))
img_ko = []
for f in man['fichiers']:
    if f['chemin'].endswith(('.png', '.jpg', '.webp')):
        try: Image.open(os.path.join(out, f['chemin'])).load()
        except Exception: img_ko.append(f['chemin'])
ok(not img_ko, 'toutes les images s\'ouvrent')
conv = os.path.join(out, 'medias_moteurs')
png = [x for d, _, fs in os.walk(os.path.join(conv, 'images')) for x in fs if x.endswith('.png')]
orig = [f for f in man['fichiers'] if f['chemin'].endswith(('.jpg', '.webp'))]
ok(len(png) >= len(orig), '%d images converties en PNG pour %d jpg/webp' % (len(png), len(orig)))
for d, ext in (('audio', '.ogg'), ('video', '.ogv'), ('polices', '.ttf')):
    n = len([1 for _, _, fs in os.walk(os.path.join(conv, d)) for x in fs if x.endswith(ext)])
    att = len([f for f in man['fichiers'] if f['chemin'].startswith('medias/' + d + '/')])
    ok(n == att and n > 0, '%s : %d convertis en %s pour %d originaux' % (d, n, ext, att))
for f in os.listdir(os.path.join(conv, 'audio')):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', os.path.join(conv, 'audio', f)], capture_output=True, text=True)
    try: ok(float(r.stdout) > 5, 'audio %s dure %.1f s' % (f, float(r.stdout)))
    except Exception: ok(False, 'audio illisible : ' + f)

# 3. scènes en pixels
for k, rel in man['scenes_pixels'].items():
    nom = os.path.splitext(os.path.basename(rel))[0]
    meta = json.load(open(os.path.join(out, 'scenes_pixels', nom + '.json'), encoding='utf-8'))
    ind = open(os.path.join(out, 'scenes_pixels', nom + '.indices.bin'), 'rb').read()
    im = Image.open(os.path.join(out, rel))
    ok(im.size == (meta['w'], meta['h']) and len(ind) == meta['w'] * meta['h'] and max(ind) < meta['couleurs'], 'scène %s : %dx%d, %d couleurs, indices valides' % (k, meta['w'], meta['h'], meta['couleurs']))

# 4. textes
ch = json.load(open(os.path.join(out, 'textes', 'chaines.json'), encoding='utf-8'))
ok(len(ch) > 1000 and any('Hibou' in c['texte'] or 'HIBOU' in c['texte'] for c in ch), '%d chaînes de texte lues' % len(ch))
priv = os.path.join(out, 'textes', 'prive', 'TR.json')
if os.path.exists(priv):
    tr = json.load(open(priv, encoding='utf-8'))
    ok(len(tr) == 91 and [r[0] for r in tr] == list(range(1, 92)), 'les 91 arcanes (privés) sont là, numérotés de 1 à 91')
    longs = [r[3] for r in tr if isinstance(r[3], str) and len(r[3]) > 80]
    pub = ''.join(open(os.path.join(dp, f), encoding='utf-8').read() for dp, dn, fs in os.walk(out) for f in fs if f.endswith('.json') and os.sep + 'prive' + os.sep not in os.path.join(dp, f))
    ok(longs and not any(t in pub for t in longs), 'aucun texte d\'arcane dans les fichiers publics (%d textes longs cherchés)' % len(longs))
for nom in ('L', 'CANON', 'RMS', 'CREDITS', 'MEM'):
    ok(os.path.exists(os.path.join(out, 'donnees', nom + '.json')), 'donnees/%s.json' % nom)
print('✓ contenu conforme à la source' if not echecs else '✗ %d contrôle(s) en échec' % echecs)
sys.exit(1 if echecs else 0)
