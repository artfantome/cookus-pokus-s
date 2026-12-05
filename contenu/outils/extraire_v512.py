#!/usr/bin/env python3
"""Extrait tout le contenu du jeu V5.x (fichier unique) vers des fichiers que Godot et Unity lisent directement.

    python3 -I contenu/outils/extraire_v512.py  chemin/index_1.html  [dossier_sortie=contenu]  [dossier_audio_mp3]

Le fichier HTML est une DONNÉE : il n'est jamais exécuté. Les médias sont repérés dans le texte, les constantes et les chaînes sont lues
par analyse syntaxique (acorn, sans évaluation). Écrit :
  medias/images, medias/polices, medias/audio, medias/video   (octets d'origine, noms tirés de l'usage dans le code)
  donnees/<NOM>.json     toutes les constantes littérales du script (niveaux, canon, salles de plateforme, sprites, quête…)
  textes/chaines.json    toutes les chaînes du script avec leur fonction ; textes/html_statique.json les textes de la page
  scenes_pixels/         les scènes en pixels indexés (PXS, NESI) décodées en PNG + JSON de palette
  sprites/               les sprites 16x16 (SP) rendus en PNG
  textes/prive/          les textes d'arcanes (jamais publiés)
  MANIFEST.json          chemin, taille, sha256, rôle de chaque fichier
"""
import base64, hashlib, html.parser, json, os, re, shutil, subprocess, sys

ICI = os.path.dirname(os.path.abspath(__file__))
EXT = {'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'font/woff2': 'woff2', 'video/mp4': 'mp4', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/wav': 'wav'}
DATA_RE = re.compile(r'data:([a-z]+/[a-z0-9.+-]+)((?:;[a-z0-9=-]+)*);base64,([A-Za-z0-9+/=\s]+)')


def sniff(b):
    if b[:3] == b'\xff\xd8\xff': return 'jpg'
    if b[:8] == b'\x89PNG\r\n\x1a\n': return 'png'
    if b[:4] == b'RIFF' and b[8:12] == b'WEBP': return 'webp'
    if b[:4] == b'wOF2': return 'woff2'
    if b[4:8] == b'ftyp': return 'mp4'
    if b[:3] == b'ID3' or b[:2] == b'\xff\xfb': return 'mp3'
    if b[:4] == b'OggS': return 'ogg'
    return 'bin'


def ffprobe_types(path):
    try:
        out = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', path], capture_output=True, text=True, timeout=60).stdout
        return set(out.split())
    except Exception:
        return set()


def nom_sur(s):
    return re.sub(r'[^A-Za-z0-9_.-]+', '_', s).strip('_') or 'x'


def proprietaires(texte):
    """Position de chaque « const X={ » / « Object.assign(X,{ » : sert à nommer les clés d'un grand objet d'images."""
    return [(m.start(), m.group(1) or m.group(2)) for m in re.finditer(r'(?:const|let|var)\s+(\w+)\s*=\s*\{|Object\.assign\((\w+),\s*\{', texte)]


def contexte(avant, pos=0, props=()):
    """Devine ce qu'est un média d'après les ~600 caractères qui le précèdent. Renvoie (dossier, nom)."""
    m = re.search(r'@font-face\{[^}]*?font-family:"([^"]+)"[^}]*?font-weight:(\d+)[^}]*$', avant[-500:])
    if m: return 'polices', nom_sur(m.group(1)) + '-' + m.group(2)
    m = re.search(r'--([\w-]+)\s*:\s*url\(["\']?$', avant)
    if m: return 'images', 'css_' + nom_sur(m.group(1))
    m = re.search(r'<video[^>]*\bid="([^"]+)"[^>]*\bposter="$', avant[-300:])
    if m: return 'images', 'poster_' + nom_sur(m.group(1))
    m = re.search(r'<(?:img|video|source|audio)[^>]*\bid="([^"]+)"[^>]*\bsrc="$', avant[-300:])
    if m: return 'images', nom_sur(m.group(1))
    m = re.search(r'<link[^>]*\brel="([^"]+)"[^>]*\bhref="$', avant[-300:])
    if m: return 'images', 'lien_' + nom_sur(m.group(1))
    m = re.search(r'\b(\w+)\s*=\s*new Audio\(["\']$', avant[-200:])
    if m: return 'audio', nom_sur(m.group(1)).lower()
    m = re.search(r'\b(AIM|IM|ART)\.(\w+)\s*=\s*["\']$', avant[-200:])
    if m: return 'images', m.group(1) + '_' + nom_sur(m.group(2))
    m = re.search(r'(?:"([^"]+)"|\b([A-Za-z_$][\w$]*))\s*:\s*["\']$', avant[-200:])
    if m:
        cle = m.group(1) or m.group(2)
        owner = 'IMG'
        for p0, nom in props:
            if p0 < pos: owner = nom
            else: break
        return 'images', nom_sur(owner) + '_' + nom_sur(cle)
    return 'images', None


class Textes(html.parser.HTMLParser):
    """Textes visibles de la page (hors scripts et styles) avec l'identifiant de leur élément."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.pile, self.out, self.skip = [], [], 0
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in ('script', 'style'): self.skip += 1
        self.pile.append((tag, a.get('id') or a.get('class') or ''))
        for k in ('alt', 'aria-label', 'title', 'placeholder'):
            if a.get(k) and not self.skip: self.out.append({'element': tag, 'id': a.get('id', ''), 'attribut': k, 'texte': a[k]})
    def handle_endtag(self, tag):
        if tag in ('script', 'style'): self.skip = max(0, self.skip - 1)
        if self.pile: self.pile.pop()
    def handle_data(self, d):
        t = d.strip()
        if t and not self.skip and self.pile:
            tag, ident = self.pile[-1]
            self.out.append({'element': tag, 'id': ident, 'texte': t})


def main():
    if len(sys.argv) < 2:
        print(__doc__); return 2
    src_path = sys.argv[1]
    out = os.path.abspath(sys.argv[2] if len(sys.argv) > 2 else os.path.join(ICI, '..'))
    scratch = os.path.join(out, '.travail')
    for d in ('medias', 'medias_moteurs', 'donnees', 'textes', 'scenes_pixels', 'sprites', 'scenarios'):
        shutil.rmtree(os.path.join(out, d), ignore_errors=True)       # on repart de zéro : sinon les noms s'accumulent
    for d in ('medias/images', 'medias/polices', 'medias/audio', 'medias/video', 'donnees', 'textes/prive', 'scenes_pixels', 'sprites', 'scenarios'):
        os.makedirs(os.path.join(out, d), exist_ok=True)
    shutil.rmtree(scratch, ignore_errors=True)
    os.makedirs(scratch)
    texte = open(src_path, encoding='utf-8').read()
    manifest, vus, compteur = [], {}, [0]
    props = proprietaires(texte)

    def ecrire(dossier, nom, octets, role, mime=''):
        ext = sniff(octets)
        if ext == 'mp4' and dossier == 'audio': ext = 'm4a'
        h = hashlib.sha256(octets).hexdigest()
        if h in vus:
            vus[h]['alias'].append(nom)
            return vus[h]['chemin']
        compteur[0] += 1
        if not nom: nom = 'inconnu_%02d' % compteur[0]
        rel = 'medias/%s/%s.%s' % (dossier, nom, ext)
        k = 2
        while os.path.exists(os.path.join(out, rel)):
            rel = 'medias/%s/%s_%d.%s' % (dossier, nom, k, ext); k += 1
        open(os.path.join(out, rel), 'wb').write(octets)
        e = {'chemin': rel, 'octets': len(octets), 'sha256': h, 'mime': mime, 'role': role, 'alias': []}
        manifest.append(e); vus[h] = e
        return rel

    # 1. médias en données (data:) : on les remplace par un repère @@asset:chemin@@ dans le texte du script
    def sub(m):
        octets = base64.b64decode(re.sub(r'\s+', '', m.group(3)))
        dossier, nom = contexte(texte[max(0, m.start() - 600):m.start()], m.start(), props)
        ext = sniff(octets)
        if ext == 'woff2': dossier = 'polices'
        elif ext in ('mp4',):
            p = os.path.join(scratch, 'sonde.mp4'); open(p, 'wb').write(octets)
            t = ffprobe_types(p)
            dossier = 'video' if 'video' in t else 'audio'
        elif ext in ('mp3', 'ogg'): dossier = 'audio'
        rel = ecrire(dossier, nom, octets, 'data-uri', m.group(1))
        return '@@asset:' + rel + '@@'
    reduit = DATA_RE.sub(sub, texte)

    # 2. blocs <script> de données (text/plain en base64) : vidéo d'intro et musiques
    def sub_b64(m):
        ident = m.group(1)
        corps = re.sub(r'\s+', '', m.group(2))
        try:
            octets = base64.b64decode(corps, validate=True)
        except Exception:
            return m.group(0)
        p = os.path.join(scratch, 'sonde.bin'); open(p, 'wb').write(octets)
        t = ffprobe_types(p)
        dossier = 'video' if 'video' in t else 'audio'
        rel = ecrire(dossier, nom_sur(ident.replace('-b64', '')), octets, 'script#' + ident, 'text/plain;base64')
        return '<script type="text/plain" id="%s">@@asset:%s@@</script>' % (ident, rel)
    reduit = re.sub(r'<script type="text/plain" id="([^"]+)">\s*([A-Za-z0-9+/=\s]{2000,}?)\s*</script>', sub_b64, reduit)
    open(os.path.join(scratch, 'page_reduite.html'), 'w', encoding='utf-8').write(reduit)

    # 3. scripts : constantes et chaînes (analyse syntaxique)
    constantes, liste, chaines = {}, [], []
    for i, m in enumerate(re.finditer(r'<script(?![^>]*type="text/plain")[^>]*>(.*?)</script>', reduit, re.S)):
        js = m.group(1)
        if len(js) < 200: continue
        p = os.path.join(scratch, 'script_%d.js' % i)
        open(p, 'w', encoding='utf-8').write(js)
        pc, ps = os.path.join(scratch, 'c_%d.json' % i), os.path.join(scratch, 's_%d.json' % i)
        r = subprocess.run(['node', os.path.join(ICI, 'extraire_ast.mjs'), p, pc, ps], capture_output=True, text=True)
        if r.returncode != 0:
            print('script', i, 'illisible :', r.stderr[-300:]); continue
        r2 = subprocess.run(['node', os.path.join(ICI, 'extraire_scenarios.mjs'), p, os.path.join(out, 'scenarios')], capture_output=True, text=True)
        if r2.stdout.strip(): print(r2.stdout.strip())
        if r2.returncode != 0: print('scénarios, erreur :', r2.stderr[-400:])
        d = json.load(open(pc, encoding='utf-8'))
        constantes.update(d['constantes']); liste += [dict(x, script=i) for x in d['liste']]
        chaines += [dict(x, script=i) for x in json.load(open(ps, encoding='utf-8'))]
    json.dump(liste, open(os.path.join(out, 'donnees', '_liste_des_constantes.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

    # 4. scènes en pixels indexés et sprites
    from PIL import Image
    scenes = {}
    for nom in ('PXS', 'NESI'):
        c = constantes.get(nom)
        if not c: continue
        items = c if 'px' not in c else {nom.lower(): c}
        for k, sc in items.items():
            if not isinstance(sc, dict) or 'px' not in sc: continue
            px = base64.b64decode(sc['px'])
            w, h, pal = sc['w'], sc['h'], sc['pal']
            nb = len(pal) // 3
            if len(px) != w * h: print('scène', nom, k, ': taille inattendue', len(px), w * h); continue
            img = Image.new('RGB', (w, h))
            img.putdata([tuple(pal[3 * min(b, nb - 1):3 * min(b, nb - 1) + 3]) for b in px])
            rel = 'scenes_pixels/%s_%s.png' % (nom, nom_sur(k))
            img.save(os.path.join(out, rel))
            meta = {k2: v for k2, v in sc.items() if k2 != 'px'}
            meta.update({'source': nom, 'cle': k, 'png': rel, 'couleurs': nb, 'indices_base64_octet_par_pixel': True})
            json.dump(meta, open(os.path.join(out, 'scenes_pixels', '%s_%s.json' % (nom, nom_sur(k))), 'w', encoding='utf-8'), ensure_ascii=False)
            open(os.path.join(out, 'scenes_pixels', '%s_%s.indices.bin' % (nom, nom_sur(k))), 'wb').write(px)
            scenes[nom + ':' + k] = rel
            sc['px'] = '@@indices:%s_%s.indices.bin@@' % (nom, nom_sur(k))
    sp, pal = constantes.get('SP'), constantes.get('PAL')
    if isinstance(sp, dict) and isinstance(pal, dict):
        def couleur(ch):
            v = pal.get(ch)
            if not v: return (0, 0, 0, 0)
            if isinstance(v, str) and v.startswith('#'):
                v = v[1:]; v = ''.join(c * 2 for c in v) if len(v) == 3 else v
                return (int(v[0:2], 16), int(v[2:4], 16), int(v[4:6], 16), 255)
            return (0, 0, 0, 0)
        for k, rows in sp.items():
            if not (isinstance(rows, list) and rows and isinstance(rows[0], str)): continue
            w, h = max(len(r) for r in rows), len(rows)
            img = Image.new('RGBA', (w, h))
            img.putdata([couleur(ch) for r in rows for ch in r.ljust(w, '.')])
            img.save(os.path.join(out, 'sprites', nom_sur(k) + '.png'))
            img.resize((w * 8, h * 8), Image.NEAREST).save(os.path.join(out, 'sprites', nom_sur(k) + '_x8.png'))

    # 5. constantes → donnees/*.json (les 91 arcanes à part, en privé)
    prives = [k for k, v in constantes.items() if isinstance(v, list) and len(v) >= 80 and all(isinstance(x, list) and len(x) >= 4 and isinstance(x[2], str) for x in v[:5])]
    etat = {k: v for k, v in constantes.items() if not isinstance(v, (list, dict))}
    json.dump(etat, open(os.path.join(out, 'donnees', '_variables_simples.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    for k, v in constantes.items():
        if k in etat: continue
        dest = os.path.join(out, 'textes', 'prive', k + '.json') if k in prives else os.path.join(out, 'donnees', k + '.json')
        json.dump(v, open(dest, 'w', encoding='utf-8'), ensure_ascii=False, indent=None, separators=(',', ':'))
    # 6. chaînes et textes de la page
    def propre(c):
        t = c['texte']
        return not t.startswith('@@asset:') and len(t.strip()) > 0
    ch = [c for c in chaines if propre(c)]
    # les chaînes des constantes privées ne vont pas dans le fichier public
    privees = set()
    for k in prives:
        def collecte(x):
            if isinstance(x, str): privees.add(x)
            elif isinstance(x, list): [collecte(y) for y in x]
        collecte(constantes[k])
    publiques = [c for c in ch if c['texte'] not in privees or len(c['texte']) < 12]
    json.dump(publiques, open(os.path.join(out, 'textes', 'chaines.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    tp = Textes(); tp.feed(re.sub(r'@@asset:[^@]+@@', '', reduit))
    json.dump(tp.out, open(os.path.join(out, 'textes', 'html_statique.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)

    # 6 bis. musiques livrées à côté du HTML (MUSURL : audio/*.mp3), données en 3e argument : copiées telles quelles et inscrites au manifeste
    if len(sys.argv) > 3:
        for f in sorted(os.listdir(sys.argv[3])):
            if f.lower().endswith('.mp3'):
                octets = open(os.path.join(sys.argv[3], f), 'rb').read()
                shutil.copyfile(os.path.join(sys.argv[3], f), os.path.join(out, 'medias', 'audio', f))
                manifest.append({'chemin': 'medias/audio/' + f, 'octets': len(octets), 'sha256': hashlib.sha256(octets).hexdigest(), 'mime': 'audio/mpeg', 'role': 'musique externe (MUSURL)', 'alias': []})

    # 7. conversions pour les moteurs
    conv = subprocess.run([sys.executable, '-I', os.path.join(ICI, 'convertir_medias.py'), out], capture_output=True, text=True)
    print(conv.stdout.strip())
    if conv.returncode != 0: print(conv.stderr[-600:])

    manifest.sort(key=lambda e: e['chemin'])
    for f in ('MANIFEST.json',):
        json.dump({'source': os.path.basename(src_path), 'source_sha256': hashlib.sha256(open(src_path, 'rb').read()).hexdigest(),
                   'fichiers': manifest, 'scenes_pixels': scenes, 'constantes_privees': prives,
                   'nombre_constantes': len(constantes), 'nombre_chaines': len(publiques)},
                  open(os.path.join(out, f), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    shutil.rmtree(scratch, ignore_errors=True)
    print('médias :', len(manifest), '· constantes :', len(constantes), '· chaînes :', len(publiques), '· privées :', prives)
    return 0


if __name__ == '__main__':
    sys.exit(main())
