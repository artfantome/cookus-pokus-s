#!/usr/bin/env python3
"""Convertit les médias extraits en formats lus par Godot ET Unity :
   images (webp/jpg) -> png ; polices woff2 -> ttf ; audio m4a/mp4 -> ogg (Godot, Unity) + wav ; vidéo mp4 -> ogv (Godot) + mp4 (Unity, gardé)."""
import os, subprocess, sys
from PIL import Image

out = sys.argv[1]
n = {'png': 0, 'ttf': 0, 'ogg': 0, 'ogv': 0}


def run(*a):
    return subprocess.run(a, capture_output=True, text=True).returncode == 0


for dossier, _, fichiers in os.walk(os.path.join(out, 'medias')):
    for f in sorted(fichiers):
        p = os.path.join(dossier, f)
        base, ext = os.path.splitext(f)
        base = base.replace(' ', '_')   # pas d'espace dans les noms destinés aux moteurs
        conv = os.path.join(out, 'medias_moteurs', os.path.basename(dossier))
        if ext in ('.webp', '.jpg'):
            os.makedirs(conv, exist_ok=True)
            cible = os.path.join(conv, base + '.png')
            if os.path.exists(cible): cible = os.path.join(conv, base + '_' + ext[1:] + '.png')   # deux médias de même nom (jpg et webp)
            Image.open(p).convert('RGBA' if ext == '.webp' else 'RGB').save(cible); n['png'] += 1
        elif ext == '.woff2':
            from fontTools.ttLib import TTFont
            os.makedirs(conv, exist_ok=True)
            t = TTFont(p); t.flavor = None; t.save(os.path.join(conv, base + '.ttf')); n['ttf'] += 1
        elif ext in ('.m4a', '.mp3') or (ext == '.mp4' and 'audio' in dossier):
            os.makedirs(conv, exist_ok=True)
            if run('ffmpeg', '-y', '-v', 'error', '-i', p, '-vn', '-c:a', 'libvorbis', '-q:a', '5', os.path.join(conv, base + '.ogg')): n['ogg'] += 1
        elif ext == '.mp4' and 'video' in dossier:
            os.makedirs(conv, exist_ok=True)
            if run('ffmpeg', '-y', '-v', 'error', '-i', p, '-c:v', 'libtheora', '-q:v', '6', '-c:a', 'libvorbis', '-q:a', '4', os.path.join(conv, base + '.ogv')): n['ogv'] += 1
print('conversions :', n)
