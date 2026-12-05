#!/usr/bin/env python3
"""Tests automatiques de la tranche jouable V6.0 (étapes 1 à 5), dans un vrai Chromium.

    python3 outils/build.py                       # produit dist/COOKUS-POKUS-S_V6-0_TRANCHE-E5.html (textes privés si présents)
    python3 tests/t_v6.py [fichier.html]          # lance tous les tests ; code de sortie 1 si l'un échoue
    python3 tests/t_v6.py --only=chant            # ne lance que les tests dont le nom contient « chant »

Le jeu est ouvert avec ?test&seed=N[&room=N] : la simulation n'avance que par tick() (un pas = 1/60 s),
donc chaque test est déterministe, sans attente ni minuterie. Les captures vont dans tests/out/.
Le test « simulation_verificateur » lance aussi `node tests/sim.mjs --verifier` (le cœur du jeu sans navigateur).

Prérequis : pip install playwright && playwright install chromium
"""
import json
import math
import pathlib
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]
HTML = pathlib.Path(ARGS[0]).resolve() if ARGS else ROOT / 'dist' / 'COOKUS-POKUS-S_V6-0_TRANCHE-E5.html'
OUT = ROOT / 'tests' / 'out'
OUT.mkdir(parents=True, exist_ok=True)
URL = HTML.as_uri()

# Géométrie (data/rooms.js) : 48 x 27 tuiles de 8 px ; corps de Marc 8 x 8 ; terrain de la ligne 1 à la ligne 23.
CX, CY = 192, 108                       # point libre dans les salles 1 et 5, loin des piliers
START = (196, 172)                      # départ de chaque salle
PILLARS_1 = [(88, 96, 104, 112), (280, 96, 296, 112)]        # piliers de la salle 1
EXIT_X = (168, 216)                     # trou de sortie dans le mur du haut
CELL_X0, CELL_W, CELL_GAP, CELL_Y, CELL_H = 98, 36, 2, 194, 20      # cases des chants (render.js)

# Textes de la V5.5, mot pour mot (le jeu ne doit jamais les paraphraser).
BOSS_P1 = ("■ BOSS ACTIF DÉTECTÉ\nNOM : LE REFUS\nATK : élevée\nATTRACTION : aucune\nARCANE 02 · BETH, la maison\n"
           "FRÉQUENCE : 711,67 Hz\n\nL'air froid touche une peau neuve, et la peau refuse.\nIl ne charge pas. Il ne parle pas. Il refuse.")
BOSS_P2 = "Tu peux frapper. Tu peux fuir.\nMais tu es un chantonnier, et les chantonniers ont une autre option."
WIN_P1 = "Tu ne l'as pas battu.\nTu as chanté cinq souvenirs, et il a cessé de refuser.\nTu sors. Le monde existe."
WIN_P2 = "Le Refus replie ses ailes. Il ne disparaît pas : il devient un passage.\n\nLOOT DE ZONE :\n— Arcane 02 : L'Air Froid sur la Peau Neuve"


def hz(n):
    return 717.17 * 2 ** (-(n - 1) / 90)


def fmt_hz(x):
    return ('%.2f' % x).replace('.', ',')


class Check(AssertionError):
    pass


def check(cond, msg):
    if not cond:
        raise Check(msg)


def near(got, want, tol, what):
    check(abs(got - want) <= tol, '%s : obtenu %.4f, attendu %.4f (± %g)' % (what, got, want, tol))


class G:
    """Une page de jeu isolée (stockage local neuf) qui note toute erreur de console."""

    def __init__(self, browser, query='test&seed=1', w=1280, h=720, lenient=False, **ctx):
        self.lenient = lenient
        self.ctx = browser.new_context(viewport={'width': w, 'height': h}, **ctx)
        self.pg = self.ctx.new_page()
        self.errors = []
        self.pg.on('console', lambda m: self.errors.append('console.%s : %s' % (m.type, m.text)) if m.type in ('error', 'warning') else None)
        self.pg.on('pageerror', lambda e: self.errors.append('pageerror : %s' % e))
        self.pg.on('requestfailed', lambda r: self.errors.append('requête échouée : %s' % r.url[:100]))
        self.pg.goto(URL + '?' + query)
        self.pg.wait_for_function('window.__cps !== undefined')

    def __enter__(self):
        return self

    def __exit__(self, et, ev, tb):
        errs = list(self.errors)
        self.ctx.close()
        if et is None and errs and not self.lenient:
            raise Check('erreurs dans la console : ' + ' | '.join(errs[:3]))
        return False

    # état et pilotage
    def st(self):
        return self.pg.evaluate('window.__cps.state()')

    def tick(self, n=1):
        self.pg.evaluate('n => window.__cps.tick(n)', n)

    def do(self, fn, *a):
        return self.pg.evaluate('([f, a]) => window.__cps[f](...a)', [fn, list(a)])

    def projs(self):
        return self.pg.evaluate('window.__cps.projectiles()')

    def start(self, hp=None, quiet=False, skip=True):
        """Clique COMMENCER. quiet : plus aucun tir ennemi. skip : passe les paroles du Refus si la partie commence par elles."""
        self.pg.click('#btnStart')
        if quiet:
            self.do('quiet', True)
        if hp is not None:
            self.do('setHp', hp)
        if skip:
            self.skip_say()
        return self

    def skip_say(self):
        for _ in range(8):
            if self.st()['scene'] != 'say':
                return
            self.do('sayAdvance')

    def down(self, *keys):
        for k in keys:
            self.pg.keyboard.down(k)

    def up(self, *keys):
        for k in keys:
            self.pg.keyboard.up(k)

    def hold(self, key, n):
        self.pg.keyboard.down(key)
        self.tick(n)
        self.pg.keyboard.up(key)

    def tap(self, key, n=1):
        self.pg.keyboard.down(key)
        self.pg.keyboard.up(key)
        self.tick(n)

    def at(self, x, y):
        self.do('setPlayer', x, y)

    def frames(self, n=2):
        """Laisse le navigateur livrer les évènements en attente (ils sont alignés sur les images)."""
        self.pg.evaluate('n => new Promise(r => { const f = k => k ? requestAnimationFrame(() => f(k - 1)) : r(); f(n); })', n)

    def until(self, cond_js, step=10, cap=3000):
        """Fait avancer par paquets de `step` pas jusqu'à ce que l'expression JS soit vraie ; renvoie le nombre de pas."""
        n = 0
        while n < cap:
            if self.pg.evaluate('() => { const s = window.__cps.state(); return !!(' + cond_js + '); }'):
                return n
            self.tick(step)
            n += step
        raise Check('condition jamais vraie en %d pas : %s' % (cap, cond_js))

    def sing_full(self, key='v'):
        """Un chant entier : appui, puis le reste des 96 pas (1,6 s)."""
        self.tap(key, 1)
        self.tick(95)

    def toast(self, part):
        return any(part in t for t in self.st()['toasts'])

    def px(self, x, y):
        """Couleur d'un pixel du canevas (copié sur un canevas fait pour la lecture : pas d'avertissement du navigateur)."""
        return self.pg.evaluate("""([x, y]) => {
          let t = window.__px;
          if (!t) { const c = document.createElement('canvas'); c.width = 384; c.height = 216; t = window.__px = c.getContext('2d', { willReadFrequently: true }); }
          t.drawImage(document.getElementById('game'), 0, 0);
          return Array.from(t.getImageData(x, y, 1, 1).data);
        }""", [x, y])

    def cell_xy(self, k):
        r = self.pg.evaluate("(() => { const r = document.getElementById('game').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()")
        return (r['x'] + (CELL_X0 + k * (CELL_W + CELL_GAP) + CELL_W / 2) / 384 * r['w'], r['y'] + (CELL_Y + CELL_H / 2) / 216 * r['h'])


TESTS = []


def test(fn):
    TESTS.append(fn)
    return fn


def boss_game(b, seed=3, **kw):
    """Une partie qui commence dans la salle du Refus, paroles passées."""
    g = G(b, query='test&seed=%d&room=5' % seed, **kw)
    return g


# ──────────────────────────────── démarrage et menus ────────────────────────────────

@test
def demarrage_sans_erreur(b):
    """Le jeu s'ouvre sans erreur, l'écran de début s'affiche, la police est chargée, le bouton COMMENCER a le focus."""
    with G(b, query='test') as g:
        s = g.st()
        check(s['scene'] == 'start', 'scène de départ : ' + s['scene'])
        check(g.pg.is_visible('#ovStart'), "l'écran de début n'est pas visible")
        check(g.pg.inner_text('#build') not in ('', '@@BUILD@@'), 'numéro de build non remplacé')
        g.pg.wait_for_function('document.fonts.check("8px \\"Press Start 2P\\"")')
        check(g.pg.evaluate('document.activeElement.id') == 'btnStart', 'COMMENCER devrait avoir le focus')
        check(not g.pg.is_visible('#touch'), 'les commandes tactiles ne doivent pas apparaître sur un ordinateur')
        check('ARCANES OUVERTS 0/91' in g.pg.inner_text('#startSave'), 'ligne de sauvegarde : ' + g.pg.inner_text('#startSave'))


@test
def menus_au_clavier(b):
    """Entrée et Espace activent le bouton qui a le focus (les touches de jeu ne sont pas captées dans les menus)."""
    for key in ('Enter', ' '):
        with G(b) as g:
            g.pg.keyboard.press(key)
            check(g.st()['scene'] == 'play', 'la touche %r ne lance pas la partie' % key)


@test
def fichier_unique_et_leger(b):
    """Le jeu complet tient dans un seul fichier, sans aucune requête externe, de moins de 200 Ko."""
    size = HTML.stat().st_size
    check(size < 200 * 1024, 'fichier trop lourd : %.1f Ko' % (size / 1024))
    html = HTML.read_text('utf-8')
    for bad in ('src="http', "src='http", 'href="http', "@import", 'fetch(', 'XMLHttpRequest'):
        check(bad not in html, 'référence externe dans le fichier : ' + bad)
    with G(b, query='test') as g:
        g.start()
        g.tick(20)
        check(not g.errors, 'erreurs : %s' % g.errors)


# ──────────────────────────────── déplacement ────────────────────────────────

@test
def deplacement_touches(b):
    """WASD, ZQSD et flèches : chaque touche va dans sa direction à 120 px/s (2 px par pas)."""
    cases = [('ArrowUp', 0, -1), ('w', 0, -1), ('z', 0, -1), ('ArrowDown', 0, 1), ('s', 0, 1),
             ('ArrowLeft', -1, 0), ('a', -1, 0), ('q', -1, 0), ('ArrowRight', 1, 0), ('d', 1, 0)]
    with G(b) as g:
        g.start(quiet=True)
        for key, dx, dy in cases:
            g.at(CX, CY)
            g.hold(key, 10)
            s = g.st()
            near(s['x'] - CX, dx * 20, 0.01, key + ' (axe x)')
            near(s['y'] - CY, dy * 20, 0.01, key + ' (axe y)')


@test
def deplacement_diagonale(b):
    """Une diagonale va aussi vite qu'une ligne droite ; deux directions opposées s'annulent."""
    with G(b) as g:
        g.start(quiet=True)
        g.at(CX, CY)
        g.hold('d', 30)
        straight = g.st()['x'] - CX
        near(straight, 60, 0.01, 'ligne droite sur 30 pas')
        g.at(CX, CY)
        g.down('d', 's')
        g.tick(30)
        g.up('d', 's')
        s = g.st()
        near(math.hypot(s['x'] - CX, s['y'] - CY), straight, 0.01, 'distance en diagonale')
        near(s['x'] - CX, s['y'] - CY, 0.001, 'diagonale à 45 degrés')
        g.at(CX, CY)
        g.down('a', 'd')
        g.tick(20)
        g.up('a', 'd')
        near(g.st()['x'], CX, 0.001, 'gauche + droite')


@test
def murs_exterieurs(b):
    """Les quatre murs arrêtent Marc au pixel près (corps 8 x 8, murs d'une tuile) ; le mur du haut a un trou de sortie."""
    cases = [('a', (60, 60), 'x', 11.99, 12.3), ('d', (330, 60), 'x', 371.7, 372.01),
             ('w', (100, 60), 'y', 11.99, 12.3), ('s', (CX, 150), 'y', 187.7, 188.01)]
    with G(b) as g:
        g.start(quiet=True)
        for key, (x0, y0), axis, lo, hi in cases:
            g.at(x0, y0)
            g.hold(key, 150)
            v = g.st()[axis]
            check(lo <= v <= hi, 'mur %s : %s = %.3f, attendu entre %.2f et %.2f' % (key, axis, v, lo, hi))


@test
def piliers_et_glissement(b):
    """Les piliers bloquent de tous côtés ; en diagonale, Marc glisse le long du pilier sans jamais y entrer."""
    with G(b) as g:
        g.start(quiet=True)
        faces = [('d', (60, 104), 'x', 84.0), ('a', (330, 104), 'x', 300.0), ('s', (96, 80), 'y', 92.0), ('w', (96, 150), 'y', 116.0)]
        for key, (x0, y0), axis, want in faces:
            g.at(x0, y0)
            g.hold(key, 90)
            v = g.st()[axis]
            check(want - 0.01 <= v <= want + 0.26, 'pilier %s : %s = %.3f, attendu %.1f' % (key, axis, v, want))
        g.at(84, 70)
        g.down('d', 's')
        for i in range(100):
            g.tick(1)
            s = g.st()
            for (x0, y0, x1, y1) in PILLARS_1:
                inside = s['x'] + 4 > x0 + 1e-6 and s['x'] - 4 < x1 - 1e-6 and s['y'] + 4 > y0 + 1e-6 and s['y'] - 4 < y1 - 1e-6
                check(not inside, 'Marc est entré dans un pilier au pas %d (%.2f, %.2f)' % (i, s['x'], s['y']))
        g.up('d', 's')
        check(g.st()['x'] > 108, 'Marc devait glisser le long du pilier, il est resté à x = %.1f' % g.st()['x'])


# ──────────────────────────────── dash ────────────────────────────────

@test
def dash_distance_et_direction(b):
    """Dash = 330 px/s pendant 0,15 s = 49,5 px ; il part dans la direction tenue, sinon vers où Marc regarde (en haut au départ)."""
    with G(b) as g:
        g.start(quiet=True)
        g.at(CX, CY)
        g.tap('x', 15)
        s = g.st()
        near(s['y'] - CY, -49.5, 0.01, 'dash par défaut (vers le haut) : dy')
        near(s['x'] - CX, 0, 0.01, 'dash par défaut : dx')
        for key, dx, dy in (('d', 1, 0), ('a', -1, 0), ('s', 0, 1)):
            g.tick(60)
            g.at(CX, CY)
            g.hold(key, 1)                              # tourne Marc d'un pas dans la direction voulue
            x1, y1 = g.st()['x'], g.st()['y']
            g.tap('x', 15)
            s = g.st()
            near(s['x'] - x1, dx * 49.5, 0.01, 'dash vers le regard (' + key + ') : dx')
            near(s['y'] - y1, dy * 49.5, 0.01, 'dash vers le regard (' + key + ') : dy')
        g.do('start')
        g.skip_say()
        g.do('quiet', True)
        g.at(CX, CY)
        g.down('d')
        g.pg.keyboard.press('x')
        g.tick(1)
        g.up('d')
        g.tick(14)
        s = g.st()
        near(s['x'] - CX, 49.5, 0.01, 'dash vers la touche tenue : dx')
        near(s['y'] - CY, 0, 0.01, 'dash vers la touche tenue : dy')
        g.tick(60)
        g.at(CX, CY)
        g.down('d', 's')
        g.pg.keyboard.press('x')
        g.tick(1)
        g.up('d', 's')
        g.tick(14)
        s = g.st()
        near(s['x'] - CX, 49.5 * math.sqrt(0.5), 0.05, 'dash en diagonale : dx')
        near(s['y'] - CY, 49.5 * math.sqrt(0.5), 0.05, 'dash en diagonale : dy')


@test
def dash_recharge_et_tampon(b):
    """Recharge de 0,8 s ; un appui un peu trop tôt (0,12 s) est gardé en mémoire et part dès que le dash est prêt."""
    with G(b) as g:
        g.start(quiet=True)
        g.at(CX, CY)
        g.tap('x', 1)
        s = g.st()
        check(s['dashing'] and 0.79 < s['dashCd'] <= 0.8001, 'le dash devait démarrer et la recharge courir : %s' % {k: s[k] for k in ('dashing', 'dashCd')})
        g.tick(20)
        g.at(CX, CY)
        g.tap('x', 1)
        check(not g.st()['dashing'], 'un dash en pleine recharge ne devait pas partir')
        g.tick(10)
        check(not g.st()['dashing'], "l'appui trop ancien ne devait pas être gardé")
        g.tick(20)
        s = g.st()
        check(s['dashCd'] == 0 and not s['dashing'], 'la recharge devait être finie sans dash fantôme')
        g.at(CX, CY)
        g.tap('x', 1)
        g.tick(44)
        g.tap('x', 1)
        check(not g.st()['dashing'], 'trop tôt : pas encore de dash')
        g.tick(8)
        check(g.st()['dashing'], 'le dash gardé en mémoire devait partir dès que la recharge se termine')


@test
def dash_invulnerabilite(b):
    """Pendant le dash Marc esquive (réglable) ; après le dash, un coup fait de nouveau mal."""
    with G(b) as g:
        g.start(20, quiet=True)
        g.at(CX, CY)
        g.tap('x', 1)
        s = g.st()
        g.do('addProj', {'x': s['x'], 'y': s['y'], 'w': 6, 'h': 6})
        g.tick(2)
        check(g.st()['hp'] == 20, 'dash : Marc ne devait pas perdre de vie, PV = %s' % g.st()['hp'])
        g.tick(20)
        g.do('clearProj')
        s = g.st()
        g.do('addProj', {'x': s['x'], 'y': s['y'], 'w': 6, 'h': 6})
        g.tick(1)
        check(g.st()['hp'] == 18, 'après le dash, un coup doit faire 2 PV : PV = %s' % g.st()['hp'])
    with G(b) as g:
        g.start(20, quiet=True)
        g.do('setTune', 'dashInvuln', 0)
        g.at(CX, CY)
        g.tap('x', 1)
        s = g.st()
        g.do('addProj', {'x': s['x'], 'y': s['y'], 'w': 6, 'h': 6})
        g.tick(1)
        check(g.st()['hp'] == 18, 'sans invulnérabilité de dash, le coup doit porter : PV = %s' % g.st()['hp'])


@test
def dash_ne_traverse_rien(b):
    """À 600 px/s (le maximum du réglage), le dash s'arrête sur les murs et les piliers : aucune traversée."""
    with G(b) as g:
        g.start(quiet=True)
        g.do('setTune', 'dashSpeed', 600)
        g.do('setTune', 'dashTime', 0.3)
        g.at(60, 104)
        g.hold('d', 1)
        g.tap('x', 25)
        check(g.st()['x'] <= 84.01, 'le dash a traversé le pilier : x = %.2f' % g.st()['x'])
        g.tick(60)
        g.at(CX, 150)
        g.hold('s', 1)
        g.tap('x', 25)
        check(g.st()['y'] <= 188.01, 'le dash a traversé le mur du bas : y = %.2f' % g.st()['y'])
        g.tick(60)
        g.at(300, 60)
        g.hold('d', 1)
        g.tap('x', 25)
        check(g.st()['x'] <= 372.01, 'le dash a traversé le mur de droite : x = %.2f' % g.st()['x'])


@test
def dash_clic_molette(b):
    """Le clic molette dashe comme la touche X."""
    with G(b) as g:
        g.start(quiet=True)
        g.at(CX, CY)
        g.pg.mouse.move(400, 300)
        g.pg.mouse.down(button='middle')
        g.pg.mouse.up(button='middle')
        g.tick(15)
        near(g.st()['y'] - CY, -49.5, 0.01, 'dash au clic molette')


# ──────────────────────────────── choisir et chanter ────────────────────────────────

@test
def chant_choix_clavier_molette_clic(b):
    """Touches 1 à 5, E / R (en boucle), molette et clic sur une case choisissent le chant ; un clic sur une case ne tire pas."""
    with G(b) as g:
        g.start(quiet=True)
        check(g.st()['chant'] == 0, 'le chant 1 est choisi au départ')
        for i, key in enumerate('12345'):
            g.pg.keyboard.press(key)
            g.tick(1)
            check(g.st()['chant'] == i, 'la touche %s devait choisir le chant %d, obtenu %d' % (key, i, g.st()['chant']))
        g.pg.keyboard.press('2')
        g.tick(1)
        check(g.toast('ARC 04'), 'le nom du chant et son arcane devaient s\'afficher : %s' % g.st()['toasts'])
        g.pg.keyboard.press('1')
        g.tick(1)
        g.tap('r', 1)
        check(g.st()['chant'] == 4, 'R depuis le premier chant : le dernier (boucle)')
        g.tap('e', 1)
        check(g.st()['chant'] == 0, 'E depuis le dernier chant : le premier (boucle)')
        g.tap('e', 1)
        check(g.st()['chant'] == 1, 'E : chant suivant')
        g.pg.mouse.move(640, 300)
        g.pg.mouse.wheel(0, 100)
        g.frames(2)
        g.tick(1)
        check(g.st()['chant'] == 2, 'molette vers le bas : chant suivant, obtenu %d' % g.st()['chant'])
        g.pg.mouse.wheel(0, -100)
        g.frames(2)
        g.tick(1)
        check(g.st()['chant'] == 1, 'molette vers le haut : chant précédent')
        for k in (3, 0, 4):
            x, y = g.cell_xy(k)
            g.pg.mouse.click(x, y)
            g.tick(1)
            check(g.st()['chant'] == k, 'clic sur la case %d : chant %d' % (k + 1, g.st()['chant'] + 1))
        s = g.st()
        check(s['n']['strikes'] == 0 and s['shots'] == 0, 'un clic sur une case de chant ne doit pas tirer : %s' % s['n'])


@test
def accord_selon_l_ecart_d_arcanes(b):
    """Salle 1, cible = arcane 3 : accord = 1 − écart / 4. Chant 2 (arcane 4) : 0,75 ; chant 1 (arcane 1) : 0,5 ; les autres : 0."""
    with G(b) as g:
        g.start(quiet=True)
        check(g.st()['target']['arc'] == 3, 'la cible de la salle 1 porte l\'arcane 3')
        for k, want in enumerate((0.5, 0.75, 0, 0, 0)):
            g.pg.keyboard.press(str(k + 1))
            g.tick(1)
            near(g.st()['acc'], want, 1e-9, 'accord du chant %d avec l\'arcane 3' % (k + 1))
        g.do('setTune', 'accordRange', 12)                # une portée plus large accorde davantage
        g.pg.keyboard.press('3')
        g.tick(1)
        near(g.st()['acc'], 1 - 44 / 12, 0, 'accord du chant 3 à portée 12') if False else near(g.st()['acc'], 0, 1e-9, 'accord du chant 3 à portée 12 (44 pas : toujours rien)')
        g.pg.keyboard.press('2')
        g.tick(1)
        near(g.st()['acc'], 1 - 1 / 12, 1e-9, 'accord du chant 2 à portée 12')


@test
def chanter_un_chant_entier(b):
    """Un chant juste mené à terme (1,6 s) : la jauge baisse de 5 x accord, Marc regagne 1 PV x accord, et rien n'est rendu avant la fin."""
    with boss_game(b) as g:
        g.start(quiet=True)
        g.do('setRefus', 60)
        g.do('setHp', 10)
        g.pg.keyboard.press('3')                          # arcane 47 : celui du Refus entre 60 et 40
        g.tick(1)
        s = g.st()
        check(s['bossArc'] == 47 and s['phase'] == 2, 'à 60 le Refus porte l\'arcane 47 (phase 3/5) : %s' % {k: s[k] for k in ('bossArc', 'phase')})
        near(s['acc'], 1, 1e-9, 'accord exact')
        g.tap('v', 1)
        s = g.st()
        check(s['singing'], 'V devait lancer un chant')
        g.tick(47)                                        # à mi-chemin : 48 pas sur 96
        s = g.st()
        near(s['refus'], 60 - 2.5, 0.01, 'jauge à mi-chant')
        near(s['hp'], 10, 1e-9, 'aucun PV rendu avant la fin du chant')
        g.tick(47)                                        # 95 pas
        check(g.st()['singing'], 'le chant dure 96 pas')
        g.tick(1)
        s = g.st()
        check(not s['singing'], 'le chant devait être fini après 96 pas')
        near(s['refus'], 55, 0.01, 'jauge après un chant entier')
        near(s['hp'], 11, 1e-9, 'PV après un chant entier')
        check(s['n']['songs'] == 1, 'un chant compté')


@test
def chant_sans_accord_ne_change_rien(b):
    """Un chant trop éloigné de la cible (accord 0) ne baisse pas la jauge et ne soigne pas."""
    with boss_game(b) as g:
        g.start(quiet=True)
        g.do('setRefus', 60)
        g.do('setHp', 10)
        g.pg.keyboard.press('1')                          # arcane 1 contre 47
        g.tick(1)
        check(g.st()['acc'] == 0, 'accord nul attendu')
        g.sing_full()
        s = g.st()
        check(not s['singing'] and s['n']['songs'] == 1, 'le chant a bien eu lieu')
        near(s['refus'], 60, 1e-9, 'la jauge ne bouge pas')
        near(s['hp'], 10, 1e-9, 'aucun soin')


@test
def chanter_ralentit_marc(b):
    """Pendant un chant Marc marche à 35 % de sa vitesse (0,7 px par pas) : chanter expose."""
    with boss_game(b) as g:
        g.start(quiet=True)
        g.at(CX, CY)
        g.tap('v', 1)
        x0 = g.st()['x']
        g.down('d')
        g.tick(20)
        g.up('d')
        near(g.st()['x'] - x0, 20 * 0.7, 0.01, 'déplacement pendant un chant (19 pas de plus après le premier)') if False else None
        # le premier pas du chant est déjà ralenti : on mesure 20 pas de marche pendant le chant
        check(g.st()['singing'], 'le chant continue')
        g.tick(80)
        g.at(CX, CY)
        g.tick(40)                                        # chant fini et pause passée
        g.hold('d', 10)
        near(g.st()['x'] - CX, 20, 0.01, 'après le chant, la marche revient à 120 px/s')
    with boss_game(b) as g:
        g.start(quiet=True)
        g.do('setTune', 'singSlow', 100)
        g.at(CX, CY)
        g.tap('v', 1)
        g.hold('d', 10)
        near(g.st()['x'] - CX, 20, 0.01, 'à 100 %, chanter ne ralentit pas')
    with boss_game(b) as g:
        g.start(quiet=True)
        g.at(CX, CY)
        g.down('v', 'd')
        g.tick(10)
        g.up('v', 'd')
        near(g.st()['x'] - CX, 10 * 0.7, 0.01, 'dix pas pendant un chant : 7 px')


@test
def dash_interrompt_le_chant(b):
    """Le dash coupe le chant (sortie de secours) : pas de soin, la jauge n'a baissé que de la part chantée, et pas de nouveau chant tout de suite."""
    with boss_game(b) as g:
        g.start(quiet=True)
        g.do('setRefus', 60)
        g.do('setHp', 10)
        g.pg.keyboard.press('3')
        g.tick(1)
        g.tap('v', 1)
        g.tick(19)
        g.at(CX, CY)
        g.tap('x', 1)
        s = g.st()
        check(not s['singing'] and s['dashing'], 'le dash devait couper le chant : %s' % {k: s[k] for k in ('singing', 'dashing')})
        check(55 < s['refus'] < 60, 'la jauge ne doit avoir baissé que de la part chantée : %.3f' % s['refus'])
        near(s['hp'], 10, 1e-9, 'pas de soin pour un chant interrompu')
        g.tap('v', 1)
        check(not g.st()['singing'], 'pas de chant pendant le dash ni dans la pause qui suit')
        g.tick(60)
        g.tap('v', 1)
        check(g.st()['singing'], 'un nouveau chant est possible après la pause')


@test
def chanter_tampon_d_appui(b):
    """Un appui sur CHANTER pendant un dash (ou 0,2 s avant la fin de la pause) est gardé et part dès que c'est possible ; un appui bien trop tôt est perdu."""
    with boss_game(b) as g:
        g.start(quiet=True)
        g.tap('x', 1)
        g.tick(2)
        g.tap('v', 1)                                     # en plein dash
        check(not g.st()['singing'], 'pas de chant pendant le dash')
        g.tick(10)
        check(g.st()['singing'], 'le chant gardé en mémoire doit partir à la fin du dash')
    with boss_game(b) as g:
        g.start(quiet=True)
        g.sing_full()
        check(not g.st()['singing'], 'premier chant fini')
        g.tick(15)                                        # la pause dure 30 pas : il en reste 15 (0,25 s)
        g.tap('v', 1)
        check(not g.st()['singing'], 'trop tôt de 0,25 s : pas encore')
        g.tick(5)
        check(not g.st()['singing'], 'l\'appui est gardé 0,2 s (12 pas) : la pause se termine encore plus tard')
    with boss_game(b) as g:
        g.start(quiet=True)
        g.sing_full()
        g.tick(24)                                        # il reste 6 pas de pause (0,1 s)
        g.tap('v', 1)
        g.tick(8)
        check(g.st()['singing'], 'un appui 0,1 s avant la fin de la pause part tout seul')
        check(g.st()['n']['songs'] == 2, 'deuxième chant')


@test
def chants_enchaines_en_gardant_la_touche(b):
    """Garder la touche enchaîne les chants, avec 0,5 s de pause entre deux ; lâcher la touche laisse finir le chant en cours."""
    with boss_game(b) as g:
        g.start(quiet=True)
        g.do('setRefus', 60)
        g.pg.keyboard.press('3')
        g.tick(1)
        g.down('v')
        g.tick(2 * 126 + 60)                              # un chant = 96 pas + 30 pas de pause : départs aux pas 1, 127, 253
        g.up('v')
        n = g.st()['n']['songs']
        check(n == 3, 'trois chants lancés en 312 pas (départs aux pas 1, 127 et 253), obtenu %d' % n)
        g.tick(150)
        s = g.st()
        check(s['n']['songs'] == 3 and not s['singing'], 'touche lâchée : plus de nouveau chant (%d chants)' % s['n']['songs'])


# ──────────────────────────────── frapper ────────────────────────────────

@test
def frapper_monte_le_refus(b):
    """Le tir de base file à 260 px/s vers la cible ; il touche le Refus : jauge +3 (V5.5 : « il s'épaissit »)."""
    with boss_game(b) as g:
        g.start(quiet=True)
        g.do('setRefus', 50)
        g.tap('c', 1)
        s = g.st()
        check(s['shots'] == 1 and s['n']['strikes'] == 1, 'un tir devait partir : %s' % {k: s[k] for k in ('shots', 'n')})
        g.until('s.n.hits === 1', 1, 80)
        s = g.st()
        near(s['refus'], 53, 1e-9, 'la jauge monte de 3 par tir qui touche')
        check(s['shots'] == 0, 'le tir qui touche disparaît')
        check(g.toast('Tu frappes. Le Refus ne recule pas.') and g.toast("Il s'épaissit."), 'textes de la V5.5 : %s' % s['toasts'])


@test
def frapper_cadence_et_pas_pendant_un_chant(b):
    """Tenir la touche tire 4 fois par seconde ; on ne frappe pas pendant un chant ni pendant un dash."""
    with boss_game(b) as g:
        g.start(quiet=True)
        g.do('setRefus', 50)
        g.hold('c', 60)
        n = g.st()['n']['strikes']
        check(n == 4, '4 tirs en 60 pas, obtenu %d' % n)
    with boss_game(b) as g:
        g.start(quiet=True)
        g.tap('v', 1)
        g.hold('c', 40)
        check(g.st()['n']['strikes'] == 0, 'aucun tir pendant un chant')
    with boss_game(b) as g:
        g.start(quiet=True)
        g.tap('x', 1)
        g.hold('c', 5)
        check(g.st()['n']['strikes'] == 0, 'aucun tir pendant un dash')
    with boss_game(b) as g:
        g.start(quiet=True)
        g.do('setTune', 'strikeRate', 10)
        g.hold('c', 60)
        check(g.st()['n']['strikes'] == 10, '10 tirs par seconde au réglage maximum : %d' % g.st()['n']['strikes'])


@test
def frapper_vise_l_emetteur_le_plus_proche(b):
    """Dans une salle à deux émetteurs, la cible est le plus proche de Marc ; le tir part vers elle."""
    with G(b, query='test&seed=2&room=2') as g:
        g.start(quiet=True)
        g.at(60, 100)
        g.tick(1)
        check(g.st()['target']['arc'] == 48, 'près de l\'émetteur de gauche : arcane 48')
        g.at(330, 100)
        g.tick(1)
        check(g.st()['target']['arc'] == 5, 'près de l\'émetteur de droite : arcane 5')
        g.at(60, 100)
        g.tap('c', 1)
        s = g.st()
        check(s['shots'] == 1, 'un tir')
        g.at(300, 100)
        g.tick(1)
        check(g.st()['target']['arc'] == 5, 'la cible change quand Marc bouge')


@test
def detruire_ne_donne_rien(b):
    """Quatre tirs détruisent un émetteur : son arcane reste fermé (V6.0 : « l'apaiser est la seule voie »), mais la salle est résolue."""
    with G(b, query='test&seed=2') as g:
        g.start(20, quiet=True)
        g.do('setHp', 10)
        g.down('c')
        g.until("s.em[0].state !== 'on'", 5, 600)
        g.up('c')
        s = g.st()
        check(s['em'][0]['state'] == 'dead', 'émetteur détruit : %s' % s['em'][0])
        check(s['n']['kills'] == 1 and s['n']['calmed'] == 0 and s['arcs'] == [], 'aucun arcane pour un émetteur détruit : %s' % {k: s[k] for k in ('n', 'arcs')})
        near(s['refus'], 50 + 4 * 3, 1e-9, 'quatre tirs : jauge +12')
        check(s['resolved'], 'la salle est résolue quand plus aucun émetteur ne reste actif')
        near(s['hp'], 16, 1e-9, 'salle résolue : +6 PV')
        check(g.toast('DÉTRUIT : SON ARCANE RESTE FERMÉ') and g.toast('SALLE APAISÉE'), 'messages : %s' % s['toasts'])


@test
def apaiser_un_emetteur_ouvre_son_arcane(b):
    """Six chants accordés à 0,75 apaisent l'émetteur de la salle 1 : son arcane 3 s'ouvre, la salle est résolue (+6 PV)."""
    with G(b, query='test&seed=2') as g:
        g.start(quiet=True)
        g.do('setHp', 10)
        g.pg.keyboard.press('2')
        g.tick(1)
        near(g.st()['acc'], 0.75, 1e-9, 'accord du chant 2 avec l\'arcane 3')
        g.down('v')
        g.until("s.em[0].state !== 'on'", 5, 1500)
        g.up('v')
        s = g.st()
        check(s['em'][0]['state'] == 'calm', 'émetteur apaisé : %s' % s['em'][0])
        check(s['arcs'] == [3] and s['n']['calmed'] == 1 and s['n']['kills'] == 0, 'arcane 3 ouvert : %s' % {k: s[k] for k in ('arcs', 'n')})
        check(s['resolved'], 'salle résolue')
        near(s['refus'], 30, 0.6, 'cinq chants et un tiers à 3,75 : la jauge a baissé de 20')
        near(s['hp'], 10 + 5 * 0.75 + 6, 0.01, 'cinq chants soignent, le sixième est coupé par l\'apaisement, la salle rend 6')
        check(g.toast('APAISÉ · ARCANE 03 OUVERT') and g.toast('SALLE APAISÉE'), 'messages : %s' % s['toasts'])
        check(s['sound']['notes'] >= 2, "l'apaisement et la salle résolue ont un son")


@test
def apaiser_demande_un_bon_chant(b):
    """Avec un chant sans accord on ne peut pas apaiser, et la jauge du Refus ne baisse pas."""
    with G(b, query='test&seed=2') as g:
        g.start(quiet=True)
        g.pg.keyboard.press('3')
        g.tick(1)
        g.down('v')
        g.tick(500)
        g.up('v')
        s = g.st()
        check(s['em'][0]['state'] == 'on' and s['em'][0]['calm'] == 0, 'rien ne doit être apaisé : %s' % s['em'][0])
        near(s['refus'], 50, 1e-9, 'jauge inchangée')
        check(s['n']['songs'] >= 3, 'les chants ont bien eu lieu')


@test
def auto_chant_aide(b):
    """Réglage « chant choisi par le jeu » : le chant le plus juste est pris tout seul, à chaque phase du Refus."""
    with boss_game(b) as g:
        g.start(quiet=True)
        g.do('setTune', 'autoChant', 1)
        want = {100: (0, 2), 70: (1, 4), 50: (2, 47), 30: (3, 46), 10: (4, 78)}
        for refus, (k, arc) in want.items():
            g.do('setRefus', refus)
            g.tick(2)
            s = g.st()
            check(s['bossArc'] == arc and s['chant'] == k, 'jauge %d : arcane %s, chant %s (attendu %d, %d)' % (refus, s['bossArc'], s['chant'] + 1, arc, k + 1))
        g.do('setRefus', 100)
        g.tick(2)
        check(g.st()['acc'] == 0.75, "arcane 2 : le chant 1 (arcane 1) l'accorde à 0,75")


# ──────────────────────────────── salles, sortie, fuite ────────────────────────────────

@test
def salles_une_par_une(b):
    """Chaque salle se charge avec ses émetteurs et ses fragments ; la salle 5 est celle du Refus (sans sortie)."""
    want = {1: ([3], 2), 2: ([48, 5], 2), 3: ([79, 45, 6], 3), 4: ([1, 47, 78], 3), 5: ([], 0)}
    for n, (arcs, frags) in want.items():
        with G(b, query='test&seed=4&room=%d' % n) as g:
            g.start(quiet=True)
            s = g.st()
            check(s['room'] == n - 1, 'salle %d attendue, obtenu %d' % (n, s['room'] + 1))
            check([e['arc'] for e in s['em']] == arcs, 'salle %d : émetteurs %s' % (n, [e['arc'] for e in s['em']]))
            check(len(s['frag']) == frags, 'salle %d : %d fragments, obtenu %d' % (n, frags, len(s['frag'])))
            check((s['exit'] is None) == (n == 5), 'salle %d : sortie %s' % (n, s['exit']))
            near(s['x'], START[0], 1e-9, 'départ x')
            near(s['y'], START[1], 1e-9, 'départ y')
            g.pg.screenshot(path=str(OUT / ('salle_%d.png' % n)))


@test
def fragments_ramasses(b):
    """Marcher sur un fragment le ramasse (+1 au compteur du haut) ; il ne se ramasse qu'une fois."""
    with G(b, query='test&seed=2') as g:
        g.start(quiet=True)
        f = g.st()['frag'][0]
        g.at(f['x'], f['y'] + 20)
        g.hold('w', 10)
        s = g.st()
        check(s['n']['frags'] == 1 and s['frag'][0]['got'], 'fragment ramassé : %s' % s['n'])
        g.at(f['x'], f['y'] + 20)
        g.hold('w', 10)
        check(g.st()['n']['frags'] == 1, 'un fragment ne se ramasse pas deux fois')
        g.tick(1)
        check(g.pg.evaluate("() => document.getElementById('game').width") == 384, 'canevas 384 de large')


@test
def sortie_resolue_puis_salle_suivante(b):
    """Salle résolue : la sortie (en haut) mène à la salle 2 sans toucher à la jauge ; Marc repart du bas, les tirs sont effacés."""
    with G(b, query='test&seed=2') as g:
        g.start(quiet=True)
        g.down('c')
        g.until("s.resolved", 5, 600)
        g.up('c')
        gauge = g.st()['refus']
        g.at(196, 30)
        g.hold('w', 8)                                    # 30 -> 14 px : la sortie se franchit sous y = 16
        s = g.st()
        check(s['room'] == 1, 'la salle 2 devait commencer : salle %d' % (s['room'] + 1))
        near(s['refus'], gauge, 1e-9, 'sortir d\'une salle résolue ne touche pas la jauge')
        check(s['n']['cleared'] == 1 and s['n']['flees'] == 0, 'compteurs : %s' % s['n'])
        near(s['y'], START[1], 1e-9, 'Marc repart du bas de la salle')
        check(len(s['em']) == 2 and not s['resolved'] and s['roomT'] < 0.2, 'salle 2 neuve : %s' % {k: s[k] for k in ('resolved', 'roomT')})
        check('SALLE 2 SUR 5' in g.st()['liveAll'], 'annonce pour lecteur d\'écran : %s' % g.st()['liveAll'])


@test
def fuir_nourrit_le_refus(b):
    """Quitter une salle sans l'avoir résolue : jauge +10 (V5.5 : « Tu ne peux pas fuir un refus »)."""
    with G(b, query='test&seed=2') as g:
        g.start(quiet=True)
        check(g.st()['refus'] == 50, 'jauge de départ 50')
        g.at(196, 30)
        g.hold('w', 12)
        s = g.st()
        check(s['room'] == 1 and s['n']['flees'] == 1, 'fuite vers la salle 2 : %s' % {k: s[k] for k in ('room', 'n')})
        near(s['refus'], 60, 1e-9, 'jauge +10')
        check(g.toast('Tu ne peux pas fuir un refus.') and g.toast('REFUS +10'), 'textes de la V5.5 : %s' % s['toasts'])


@test
def sortie_seulement_par_le_trou(b):
    """Le mur du haut est plein hors du trou de sortie ; dans la salle du Refus il n'y a pas de sortie du tout."""
    with G(b) as g:
        g.start(quiet=True)
        g.at(120, 60)
        g.hold('w', 80)
        s = g.st()
        check(s['room'] == 0 and s['y'] < 13, 'hors du trou, le mur arrête Marc : salle %d, y = %.1f' % (s['room'] + 1, s['y']))
    with boss_game(b) as g:
        g.start(quiet=True)
        g.at(196, 30)
        g.hold('w', 60)
        s = g.st()
        check(s['room'] == 4 and s['y'] < 13 and s['exit'] is None, 'la salle du Refus est fermée : %s' % {k: s[k] for k in ('room', 'y', 'exit')})


@test
def le_refus_entree_paroles_et_depart(b):
    """Salle 5 : le Hibou lit les deux pages de la V5.5 (mot pour mot), puis le combat commence, jauge à 100, phase 1/5, arcane 2."""
    with boss_game(b) as g:
        g.pg.click('#btnStart')
        s = g.st()
        check(s['scene'] == 'say' and g.pg.is_visible('#ovSay'), 'les paroles du Refus devaient s\'afficher')
        check(s['say']['n'] == 2 and s['say']['text'] == BOSS_P1, 'page 1 : %r' % s['say']['text'])
        check(g.pg.evaluate("document.getElementById('sayFull').textContent") == BOSS_P1, 'le texte complet est lisible par un lecteur d\'écran')
        g.tick(30)
        check(g.st()['t'] == 0, 'rien ne bouge pendant les paroles')
        g.do('sayAdvance')
        s = g.st()
        check(s['say']['i'] == 1 and s['say']['text'] == BOSS_P2, 'page 2 : %r' % s['say']['text'])
        g.pg.click('#btnSayNext')
        s = g.st()
        check(s['scene'] == 'play', 'le bouton SUITE lance le combat : %s' % s['scene'])
        check(s['refus'] == 100 and s['phase'] == 0 and s['bossArc'] == 2, 'départ du combat : %s' % {k: s[k] for k in ('refus', 'phase', 'bossArc')})
        check(s['target']['arc'] == 2 and s['em'] == [], 'la cible est le Refus, arcane 2')
        g.tick(30)
        check(g.st()['t'] > 0.4, 'le temps repart')
        # le clavier passe aussi les paroles : Entrée
    with boss_game(b) as g:
        g.pg.click('#btnStart')
        g.pg.keyboard.press('Enter')
        g.pg.keyboard.press('Enter')
        check(g.st()['scene'] in ('say', 'play'), 'scène : %s' % g.st()['scene'])
        for _ in range(3):
            if g.st()['scene'] == 'say':
                g.pg.keyboard.press('Enter')
        check(g.st()['scene'] == 'play', 'Entrée passe les paroles : %s' % g.st()['scene'])


@test
def phases_du_refus(b):
    """Cinq bandes de 20 points de jauge = cinq phases, un arcane et un motif chacune ; la phase change avec un message à chaque fois."""
    arcs = [2, 4, 47, 46, 78]
    with boss_game(b) as g:
        g.start(quiet=True)
        for ph, (top, mid) in enumerate(((100, 90), (79.9, 70), (59.9, 50), (39.9, 30), (19.9, 10))):
            g.do('setRefus', top if ph else 100)
            g.tick(2)
            s = g.st()
            check(s['phase'] == ph and s['bossArc'] == arcs[ph], 'jauge %.1f : phase %d, arcane %s' % (top, s['phase'] + 1, s['bossArc']))
            check(s['pt'] == ph, 'le motif suit la phase : motif %d attendu, obtenu %d' % (ph, s['pt']))
            if ph:
                label = 'PHASE %d/5 · ARC %02d · %s HZ' % (ph + 1, arcs[ph], fmt_hz(hz(arcs[ph])))
                check(g.toast(label), 'message de phase « %s » : %s' % (label, s['toasts']))
            g.do('setRefus', mid)
            g.tick(2)
            check(g.st()['phase'] == ph, 'milieu de bande : toujours la phase %d' % (ph + 1))
        # frontières exactes
        for v, ph in ((100, 0), (80.001, 0), (80, 1), (60.001, 1), (60, 2), (40.001, 2), (40, 3), (20.001, 3), (20, 4), (0.5, 4)):
            g.do('setRefus', v)
            g.tick(1)
            check(g.st()['phase'] == ph, 'jauge %s : phase %d attendue, obtenu %d' % (v, ph + 1, g.st()['phase'] + 1))
    with boss_game(b) as g:                               # un motif verrouillé ne change pas avec la phase
        g.start(1000)
        g.do('setTune', 'pattern', 3)
        g.tick(2)
        for v in (70, 50, 30, 10):
            g.do('setRefus', v)
            g.tick(2)
            check(g.st()['pt'] == 2, 'motif verrouillé sur le 3 : motif %d à la jauge %d' % (g.st()['pt'] + 1, v))
        check(g.st()['phase'] == 4, 'les phases avancent quand même : %d' % g.st()['phase'])


@test
def victoire_et_ecran_de_fin(b):
    """Jauge à 0 : le Refus est apaisé (jamais tué), l'arcane 2 s'ouvre, le Hibou lit la fin de la V5.5, puis l'écran TRAVERSÉ et la sauvegarde."""
    with boss_game(b) as g:
        g.start(quiet=True)
        g.do('setRefus', 0.1)
        g.do('setTune', 'autoChant', 1)
        g.do('setHp', 7)
        g.tick(1)
        g.tap('v', 1)
        g.until('s.over', 1, 60)
        s = g.st()
        check(s['over'] == 'won' and 2 in s['arcs'], 'victoire et arcane 2 : %s' % {k: s[k] for k in ('over', 'arcs')})
        check(s['scene'] == 'play', 'la victoire se laisse voir avant les paroles')
        g.tick(70)                                        # 1,1 s de pause sur l'image avant le Hibou
        s = g.st()
        check(s['scene'] == 'say' and s['say']['text'] == WIN_P1, 'fin, page 1 : %r' % s['say'])
        g.do('sayAdvance')
        s = g.st()
        check(s['say']['text'] == WIN_P2, 'fin, page 2 : %r' % s['say']['text'])
        g.do('sayAdvance')
        s = g.st()
        check(s['scene'] == 'won' and g.pg.is_visible('#ovWon'), 'écran de fin : %s' % s['scene'])
        txt = g.pg.inner_text('#ovWon')
        check('[OK] TRAVERSÉ' in txt and 'LE REFUS APAISÉ' in txt and 'TEMPS' in txt, 'texte de fin : ' + txt[:120])
        check('ARCANES OUVERTS : 02' in txt and 'TAROT : 1/91' in txt, 'arcanes : ' + txt)
        check(s['save']['wins'] == 1 and s['save']['runs'] == 1 and s['save']['arcanes'] == [2] and s['save']['best']['win'] > 0, 'sauvegarde : %s' % s['save'])
        check(g.pg.evaluate("JSON.parse(localStorage.getItem('cps_save_v2')).wins") == 1, 'la sauvegarde est écrite')
        g.pg.screenshot(path=str(OUT / 'fin_victoire.png'))
        g.tick(50)
        g.tap('a', 1)
        s = g.st()
        check(s['scene'] == 'say' and s['room'] == 4 and s['over'] is None, 'une touche relance (ici dans la salle 5 : ?room=5, donc avec les paroles du Refus) : %s' % s['scene'])


# ──────────────────────────────── le tireur du Refus : motifs, pression, montée ────────────────────────────────

FIRST_VOLLEY_JS = """() => {
  let i = 0;
  while (window.__cps.state().proj === 0 && i < 400) { window.__cps.tick(1); i++; }
  return { steps: i, list: window.__cps.projectiles() };
}"""

SPAWNS_JS = """n => {                                   // compte les chutes nées pendant n pas (vues une seule fois, à leur première position)
  let c = 0;
  for (let i = 0; i < n; i++) {
    window.__cps.tick(1);
    for (const b of window.__cps.projectiles()) { if (b.k === 'chute' && Math.abs(b.y - (8 + b.vy / 60)) < 1e-6) c++; }
  }
  return c;
}"""

KINDS_JS = """n => {
  const seen = {};
  for (let i = 0; i < n; i++) { window.__cps.tick(1); for (const b of window.__cps.projectiles()) seen[b.k] = (seen[b.k] || 0) + 1; }
  return seen;
}"""


@test
def motifs_du_refus(b):
    """Les 4 types de projectiles de la V5.5 (chute, remontée, balayage, couronne de 12) avec leurs tailles et vitesses."""
    want = {1: ('chute', 160, 5, 15), 2: ('remontee', 150, 5, 19), 3: ('balayage', 139, 12, 12), 4: ('couronne', 91, 6, 6)}
    for pat, (kind, speed, w, h) in want.items():
        with boss_game(b) as g:
            g.start(1000)
            g.do('setTune', 'pattern', pat)
            g.do('setTune', 'pressure', 100)
            r = g.pg.evaluate(FIRST_VOLLEY_JS)
            check(r['steps'] < 100, 'motif %d : aucun projectile après %d pas' % (pat, r['steps']))
            mine = [p for p in r['list'] if p['k'] == kind]
            check(mine, 'motif %d : aucun projectile de type %s (%s)' % (pat, kind, [p['k'] for p in r['list']]))
            p0 = mine[0]
            near(math.hypot(p0['vx'], p0['vy']), speed, 0.01, 'motif %d (%s) : vitesse' % (pat, kind))
            check(p0['w'] == w and p0['h'] == h, 'motif %d (%s) : taille %sx%s' % (pat, kind, p0['w'], p0['h']))
            if kind == 'couronne':
                check(len(mine) == 12, 'la couronne doit compter 12 projectiles, pas %d' % len(mine))
            if kind == 'chute':
                check(p0['vx'] == 0 and p0['vy'] > 0, 'une chute tombe tout droit')
            if kind == 'remontee':
                check(p0['vx'] == 0 and p0['vy'] < 0, 'une remontée monte tout droit')
            if kind == 'balayage':
                check(p0['vy'] == 0 and abs(p0['vx']) == 139, "un balayage file à l'horizontale")
    with boss_game(b) as g:
        g.start(1000)
        g.do('setTune', 'pattern', 5)
        g.do('setTune', 'pressure', 100)
        seen = g.pg.evaluate(KINDS_JS, 420)
        check(len(seen) >= 3, 'le motif MIXTE devait tirer plusieurs types : %s' % seen)


@test
def pression_suit_la_jauge(b):
    """Pression = 0,55 + 0,0045 x jauge du Refus (V5.5) : à 100, les chutes tombent à 160 px/s ; à 50, 124 ; à 20, 102,4. Réglable en fixe."""
    for gauge, factor in ((100, 1.0), (50, 0.775), (20, 0.64)):
        with boss_game(b) as g:
            g.start(1000)
            g.do('setTune', 'pattern', 1)
            g.do('setRefus', gauge)
            r = g.pg.evaluate(FIRST_VOLLEY_JS)
            near(r['list'][0]['vy'], 160 * factor, 0.01, 'chute à jauge %d' % gauge)
    with boss_game(b) as g:                               # pression forcée : la jauge ne compte plus
        g.start(1000)
        g.do('setTune', 'pattern', 1)
        g.do('setRefus', 20)
        g.do('setTune', 'pressure', 100)
        r = g.pg.evaluate(FIRST_VOLLEY_JS)
        near(r['list'][0]['vy'], 160, 0.01, 'pression forcée à 100')
    with boss_game(b) as g:                               # la cadence suit aussi : plus de salves quand la jauge est haute
        g.start(1000)
        g.do('setTune', 'pattern', 1)
        counts = []
        for gauge in (100, 20):
            g.do('setRefus', gauge)
            g.do('clearProj')
            counts.append(g.pg.evaluate(SPAWNS_JS, 240))
        check(counts[0] > counts[1] >= 2, 'la cadence doit augmenter avec la jauge : %s salves en 4 s' % counts)


@test
def montee_par_niveau(b):
    """Un niveau par durée de montée (6 s) ; vitesse = pression + niveau x 0,05 x (montée / 5) : à 5 %, règle de la V5.5 ; à 0 %, rien ne monte."""
    for ramp, want in ((5, 176.0), (10, 192.0), (0, 160.0)):
        with boss_game(b) as g:
            g.start(1000)
            g.do('setTune', 'pattern', 1)
            g.do('setTune', 'pressure', 100)
            g.do('setTune', 'ramp', ramp)
            g.tick(750)                                  # 12,5 s : niveau d'indice 2 (affiché NIV 3)
            check(g.st()['lvl'] == 2, "niveau d'indice 2 attendu, obtenu %s" % g.st()['lvl'])
            g.do('clearProj')
            r = g.pg.evaluate(FIRST_VOLLEY_JS)
            near(r['list'][0]['vy'], want, 0.01, "vitesse d'une chute avec montée %d %%" % ramp)


# ──────────────────────────────── dégâts, mort, pause ────────────────────────────────

@test
def degats_et_invulnerabilite(b):
    """Un coup = 2 PV (V5.5), puis 1,2 s d'invulnérabilité ; la zone de contact fait 6 x 6."""
    with G(b) as g:
        g.start(20, quiet=True)
        s = g.st()
        g.do('addProj', {'x': s['x'], 'y': s['y'], 'w': 6, 'h': 6})
        g.tick(1)
        s = g.st()
        check(s['hp'] == 18, 'un coup doit faire 2 PV : PV = %s' % s['hp'])
        near(s['inv'], 1.2, 0.001, 'invulnérabilité juste après le coup')
        check(s['proj'] == 0, 'le projectile qui touche doit disparaître')
        g.do('addProj', {'x': s['x'], 'y': s['y'], 'w': 6, 'h': 6})
        g.tick(30)
        check(g.st()['hp'] == 18, "pendant l'invulnérabilité, aucun nouveau coup")
        g.do('clearProj')
        g.tick(45)
        s = g.st()
        check(s['inv'] == 0, "l'invulnérabilité devait être finie : %s" % s['inv'])
        g.do('addProj', {'x': s['x'], 'y': s['y'], 'w': 6, 'h': 6})
        g.tick(1)
        check(g.st()['hp'] == 16, 'après 1,2 s, un coup refait mal')
    with G(b) as g:                                     # zone de contact : 5,5 px touche, 6,5 px passe à côté
        g.start(20, quiet=True)
        s = g.st()
        g.do('addProj', {'x': s['x'] + 6.5, 'y': s['y'], 'w': 6, 'h': 6})
        g.tick(1)
        check(g.st()['hp'] == 20, 'à 6,5 px, pas de contact')
        g.do('clearProj')
        g.do('addProj', {'x': s['x'] + 5.5, 'y': s['y'], 'w': 6, 'h': 6})
        g.tick(1)
        check(g.st()['hp'] == 18, 'à 5,5 px, contact')


@test
def mort_ecran_de_fin_et_recommencer(b):
    """À 0 PV : la mort se voit 0,9 s, puis GAME OVER (textes de la V5.5) avec salle et temps ; un appui trop rapide ne relance pas ; puis n'importe quelle touche relance."""
    with G(b) as g:
        g.start(2, quiet=True)
        s = g.st()
        g.do('addProj', {'x': s['x'], 'y': s['y'], 'w': 6, 'h': 6})
        g.tick(1)
        s = g.st()
        check(s['over'] == 'dead' and s['hp'] == 0 and s['scene'] == 'play', 'Marc tombe mais la scène se laisse voir : %s' % {k: s[k] for k in ('over', 'hp', 'scene')})
        g.tick(40)
        check(g.st()['scene'] == 'play', 'la mort se laisse voir environ 0,9 s avant l\'écran de fin')
        g.tick(20)
        s = g.st()
        check(s['scene'] == 'dead' and g.pg.is_visible('#ovDead'), "l'écran GAME OVER devait s'afficher")
        txt = g.pg.inner_text('#ovDead')
        check('GAME OVER' in txt and "Le Refus ne t'a pas frappé plus fort." in txt and "Il t'a juste empêché d'avancer." in txt, 'texte GAME OVER : ' + txt[:90])
        check('Sois fier de tes morts. Elles font aussi partie du pont.' in txt, 'dernière ligne de la V5.5')
        check('SALLE 1/5' in g.pg.inner_text('#deadStats') and 'TEMPS' in g.pg.inner_text('#deadStats'), 'salle et temps : ' + g.pg.inner_text('#deadStats'))
        check('APAISÉS 0' in g.pg.inner_text('#deadMore'), 'compteurs : ' + g.pg.inner_text('#deadMore'))
        check('AUCUN ARCANE OUVERT' in g.pg.inner_text('#deadArcs'), 'arcanes : ' + g.pg.inner_text('#deadArcs'))
        check(g.pg.evaluate("JSON.parse(localStorage.getItem('cps_save_v2')).runs") == 1, 'la sauvegarde v2 est écrite')
        g.pg.screenshot(path=str(OUT / 'fin_mort.png'))
        g.tap('a', 10)
        check(g.st()['scene'] == 'dead', 'un appui à 0,17 s ne doit pas relancer (garde de 0,7 s)')
        g.tick(40)
        g.tap('a', 1)
        s = g.st()
        check(s['scene'] == 'play' and s['hp'] == 20 and s['t'] < 0.1 and s['room'] == 0, 'une touche après la garde relance : %s' % {k: s[k] for k in ('scene', 'hp', 't')})
        g.do('quiet', True)
        g.do('setHp', 2)
        s = g.st()
        g.do('addProj', {'x': s['x'], 'y': s['y'], 'w': 6, 'h': 6})
        g.tick(70)
        check(g.st()['scene'] == 'dead', 'deuxième mort')
        g.pg.click('#btnRestart')
        check(g.st()['scene'] == 'play', 'le bouton RECOMMENCER relance')


@test
def pause_et_perte_de_focus(b):
    """P et Échap mettent en pause et reprennent ; le temps et les projectiles s'arrêtent ; fenêtre inactive = pause ; la pause coupe le chant."""
    with boss_game(b) as g:
        g.start(1000)
        g.tick(80)
        g.tap('p', 1)
        check(g.st()['scene'] == 'pause' and g.pg.is_visible('#ovPause'), 'P devait mettre en pause')
        t0, n0 = g.st()['t'], g.projs()
        g.tick(60)
        check(g.st()['t'] == t0 and g.projs() == n0, 'rien ne doit bouger en pause')
        g.tap('Escape', 1)
        check(g.st()['scene'] == 'play', 'Échap devait reprendre')
        g.pg.evaluate("window.dispatchEvent(new Event('blur'))")
        check(g.st()['scene'] == 'pause', 'perdre le focus doit mettre en pause')
        g.pg.click('#btnResume')
        check(g.st()['scene'] == 'play', 'le bouton REPRENDRE reprend')
        g.pg.evaluate("Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange'))")
        check(g.st()['scene'] == 'pause', 'un onglet caché doit mettre en pause')
    with boss_game(b) as g:
        g.start(quiet=True)
        g.tap('v', 1)
        g.tick(20)
        check(g.st()['singing'], 'le chant est en cours')
        g.tap('p', 1)
        s = g.st()
        check(s['scene'] == 'pause' and not s['singing'], 'la pause coupe le chant en cours : %s' % {k: s[k] for k in ('scene', 'singing')})
        g.tap('p', 1)
        g.tick(5)
        check(not g.st()['singing'], 'reprendre ne relance pas le chant')


# ──────────────────────────────── réglages et son ────────────────────────────────

@test
def reglages_en_direct_et_memoire(b):
    """F2 ouvre le panneau (le jeu s'arrête derrière), les curseurs changent le jeu tout de suite, la valeur survit au rechargement."""
    with G(b, permissions=['clipboard-read', 'clipboard-write']) as g:
        g.start(quiet=True)
        g.tap('F2', 1)
        s = g.st()
        check(s['panelOpen'] and s['scene'] == 'pause' and g.pg.is_visible('#panel'), 'F2 devait ouvrir le panneau')
        check(g.pg.locator('#rows .row').count() == 20 and g.pg.locator('#rows h3').count() == 4, 'le panneau devait avoir 20 réglages en 4 groupes')
        check(g.pg.evaluate('[...document.querySelectorAll("#rows input")].every(i => i.labels.length === 1)'), 'chaque réglage doit avoir une étiquette')
        g.pg.evaluate("() => { const i = document.getElementById('rg_walk'); i.value = 200; i.dispatchEvent(new Event('input', { bubbles: true })); }")
        check(g.st()['tune']['walk'] == 200, 'le curseur devait changer la vitesse')
        check(g.pg.inner_text('#ou_walk') == '200 px/s', 'valeur affichée : ' + g.pg.inner_text('#ou_walk'))
        g.pg.evaluate("() => { const i = document.getElementById('rg_autoChant'); i.checked = true; i.dispatchEvent(new Event('change', { bubbles: true })); }")
        check(g.st()['tune']['autoChant'] == 1 and g.pg.inner_text('#ou_autoChant') == 'OUI', 'la case du chant automatique devait se cocher')
        g.pg.click('#btnCopy')
        g.pg.wait_for_function("document.getElementById('copyMsg').textContent !== ''")
        check(g.pg.inner_text('#copyMsg') in ('COPIÉ.', 'SÉLECTIONNE LE TEXTE CI-DESSOUS ET COPIE-LE.'), 'message de copie : ' + g.pg.inner_text('#copyMsg'))
        try:
            clip = g.pg.evaluate('navigator.clipboard.readText()')
            check('VITESSE DE MARCHE : 200 px/s' in clip and '"walk":200' in clip and 'CHANT CHOISI PAR LE JEU : OUI' in clip, 'contenu copié : ' + clip[:120])
        except Check:
            raise
        except Exception as e:                           # lecture du presse-papiers parfois refusée sans interface
            print('      (lecture du presse-papiers non vérifiée : %s)' % str(e)[:60])
        g.tap('Escape', 1)
        check(not g.st()['panelOpen'] and g.st()['scene'] == 'pause', 'Échap devait fermer le panneau et laisser la pause')
        g.tap('Escape', 1)
        check(g.st()['scene'] == 'play', 'Échap devait reprendre la partie')
        g.at(CX, CY)
        g.hold('d', 10)
        near(g.st()['x'] - CX, 200 / 60 * 10, 0.01, "la nouvelle vitesse doit s'appliquer tout de suite")
        g.pg.reload()
        g.pg.wait_for_function('window.__cps !== undefined')
        check(g.st()['tune']['walk'] == 200 and g.st()['tune']['autoChant'] == 1, 'les réglages doivent survivre au rechargement')
        g.tap('F2', 1)
        g.pg.click('#btnReset')
        t = g.st()['tune']
        check(t['walk'] == 120 and t['autoChant'] == 0 and t['density'] == 2.5, "VALEURS D'ORIGINE doit tout remettre : %s" % t)
        g.pg.evaluate("localStorage.setItem('cps_v6_tune2', '{\"walk\": 99999, \"pressure\": \"abc\", \"zzz\": 1, \"singTime\": 0.01}')")
        g.pg.reload()
        g.pg.wait_for_function('window.__cps !== undefined')
        t = g.st()['tune']
        check(t['walk'] == 240 and t['pressure'] == 0 and t['singTime'] == 0.4 and 'zzz' not in t, 'valeurs hors limites ou illisibles : %s' % {k: t[k] for k in ('walk', 'pressure', 'singTime')})
        g.pg.evaluate("localStorage.setItem('cps_v6_tune2', '{pas du json')")
        g.pg.reload()
        g.pg.wait_for_function('window.__cps !== undefined')
        check(g.st()['tune']['walk'] == 120, 'des réglages illisibles redonnent les valeurs d\'origine')


@test
def son_coupe_memorise(b):
    """M coupe le son et s'en souvient ; en sourdine, aucun son n'est émis ; sinon dash, chant et coup font du bruit."""
    with G(b) as g:
        g.start(20, quiet=True)
        n0 = g.st()['sound']
        g.tap('x', 1)
        n1 = g.st()['sound']
        check(n1['beeps'] > n0['beeps'], 'le dash doit faire un bip')
        g.tick(15)
        g.tap('v', 1)
        check(g.st()['sound']['songs'] == n1['songs'] + 1, 'un chant doit jouer sa mélodie')
        g.tick(150)
        g.tap('m', 1)
        s = g.st()
        check(s['muted'] and g.pg.evaluate("localStorage.getItem('cps_v6_mute')") == '1', 'M devait couper le son')
        check(g.toast('SON COUPÉ'), 'message : %s' % s['toasts'])
        snd = s['sound']
        g.tick(60)
        g.tap('x', 1)
        g.tap('v', 1)
        g.tick(10)
        check(g.st()['sound'] == snd, 'en sourdine, aucun son : %s -> %s' % (snd, g.st()['sound']))
        g.pg.reload()
        g.pg.wait_for_function('window.__cps !== undefined')
        check(g.st()['muted'], 'le son coupé doit être retenu')
        g.tap('m', 1)
        check(not g.st()['muted'], 'M rallume le son')


# ──────────────────────────────── reproductibilité et vitesse ────────────────────────────────

@test
def determinisme(b):
    """Même graine et mêmes touches = même partie, au pixel près ; une autre graine donne une autre partie."""
    runs = {}
    for name, seed in (('a', 7), ('b', 7), ('c', 8)):
        with boss_game(b, seed=seed) as g:
            g.start(1000)
            g.tick(100)
            g.down('d')
            g.tick(60)
            g.up('d')
            g.pg.keyboard.press('3')
            g.tap('v', 1)
            g.tick(120)
            g.hold('c', 60)
            g.tick(200)
            runs[name] = json.dumps([g.st(), g.projs()], sort_keys=True)
    check(runs['a'] == runs['b'], 'deux parties de même graine diffèrent')
    check(runs['a'] != runs['c'], 'deux graines différentes donnent la même partie')


@test
def fluidite(b):
    """Une image (simulation + dessin) coûte bien moins que les 16,7 ms d'un pas, même salle du Refus à pleine densité de tirs."""
    with boss_game(b) as g:
        g.start(1000)
        g.do('setTune', 'density', 4)
        g.do('setTune', 'pattern', 4)
        g.tap('v', 1)
        ms = g.pg.evaluate("() => { const t0 = performance.now(); for (let i = 0; i < 400; i++) window.__cps.tick(1); return (performance.now() - t0) / 400; }")
        check(ms < 6, 'une image prend %.2f ms (limite 6 ms, un pas dure 16,7 ms)' % ms)
        print('      (%.2f ms par image, simulation et dessin compris)' % ms)


PAD_JS = """() => {
  window.__pad = { id: 'fake', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0],
                   buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  navigator.getGamepads = () => [window.__pad];
}"""


# ──────────────────────────────── sauvegarde v2 ────────────────────────────────

def reload(g):
    g.pg.reload()
    g.pg.wait_for_function('window.__cps !== undefined')


@test
def sauvegarde_reprise_v1_et_ancien_record(b):
    """La V6 reprend les arcanes ouverts de la V5.x (cps_save_v1) et l'ancien meilleur temps ; les valeurs absurdes sont écartées, rien ne plante."""
    with G(b) as g:
        g.pg.evaluate("""() => { localStorage.setItem('cps_save_v1', JSON.stringify({ s: { a: 1 }, u: [2, 5, 33, 91, 200, -1, 'x', 5.5, 0] }));
                                 localStorage.setItem('cps_v6_best', '73.4'); }""")
        reload(g)
        s = g.st()
        check(s['save']['arcanes'] == [2, 5, 33, 91], 'arcanes repris de la V5 : %s' % s['save']['arcanes'])
        near(s['save']['best']['time'], 73.4, 0.01, 'ancien record')
        txt = g.pg.inner_text('#startSave')
        check('ARCANES OUVERTS 4/91' in txt and 'MEILLEURE EXPÉDITION : SALLE 1/5 · 01:13.4' in txt, 'écran de début : ' + txt)
    with G(b) as g:                                     # v1 illisible, v2 illisible : on repart de zéro sans erreur
        g.pg.evaluate("() => { localStorage.setItem('cps_save_v1', '{pas du json'); localStorage.setItem('cps_save_v2', '[1, 2'); }")
        reload(g)
        check(g.st()['save']['arcanes'] == [] and g.st()['save']['runs'] == 0, 'sauvegardes illisibles : %s' % g.st()['save'])
    with G(b) as g:                                     # v2 avec des valeurs étranges
        g.pg.evaluate("""() => localStorage.setItem('cps_save_v2', JSON.stringify({ v: 2, arcanes: [7, 7, 999, 'a', 3, 2.5], fragments: '12', runs: -4, wins: 2.9,
                         best: { time: 'x', rooms: 99, win: 5 } }))""")
        reload(g)
        v = g.st()['save']
        check(v['arcanes'] == [3, 7] and v['fragments'] == 12 and v['runs'] == 0 and v['wins'] == 2 and v['best']['rooms'] == 5 and v['best']['time'] == 0 and v['best']['win'] == 5,
              'valeurs normalisées : %s' % v)
    with G(b) as g:                                     # le stockage local refusé ne casse pas le jeu
        g.pg.add_init_script("Object.defineProperty(window, 'localStorage', { get() { throw new Error('refusé'); } });")
        reload(g)
        g.start(quiet=True)
        g.tick(30)
        check(g.st()['scene'] == 'play', 'le jeu marche sans stockage local')


@test
def sauvegarde_apres_expeditions(b):
    """Une expédition gardée : arcane ouvert, compteurs, record battu (« NOUVEAU RECORD » dès la deuxième), écran de début mis à jour."""
    with G(b, query='test&seed=2') as g:
        g.start(quiet=True)
        g.pg.keyboard.press('2')
        g.tick(1)
        g.down('v')
        g.until("s.em[0].state !== 'on'", 10, 1500)
        g.up('v')
        g.until('!s.singing', 5, 300)
        g.do('setHp', 2)
        s = g.st()
        g.do('addProj', {'x': s['x'], 'y': s['y'], 'w': 6, 'h': 6})
        g.tick(70)
        s = g.st()
        check(s['scene'] == 'dead' and s['save']['arcanes'] == [3] and s['save']['runs'] == 1, 'première expédition gardée : %s' % s['save'])
        check('NOUVEAU RECORD' not in g.pg.inner_text('#deadStats'), 'la première expédition ne bat aucun record')
        check('ARCANES OUVERTS : 03' in g.pg.inner_text('#deadArcs') and 'TAROT : 1/91' in g.pg.inner_text('#deadArcs'), 'arcanes : ' + g.pg.inner_text('#deadArcs'))
        check('APAISÉS 1' in g.pg.inner_text('#deadMore') and 'CHANTS 6' in g.pg.inner_text('#deadMore'), 'compteurs : ' + g.pg.inner_text('#deadMore'))
        t1 = s['save']['best']['time']
        g.tick(50)
        g.tap('a', 1)                                    # deuxième expédition : plus longue
        g.do('quiet', True)
        g.tick(1500)
        g.do('setHp', 2)
        s = g.st()
        g.do('addProj', {'x': s['x'], 'y': s['y'], 'w': 6, 'h': 6})
        g.tick(70)
        s = g.st()
        check(s['scene'] == 'dead' and s['save']['best']['time'] > t1 and s['save']['runs'] == 2, 'deuxième expédition : %s' % s['save'])
        check('NOUVEAU RECORD' in g.pg.inner_text('#deadStats'), 'record battu annoncé : ' + g.pg.inner_text('#deadStats'))
        check('AUCUN NOUVEL ARCANE' in g.pg.inner_text('#deadArcs') or 'AUCUN ARCANE OUVERT' in g.pg.inner_text('#deadArcs'), 'pas de nouvel arcane : ' + g.pg.inner_text('#deadArcs'))
        reload(g)
        txt = g.pg.inner_text('#startSave')
        check('ARCANES OUVERTS 1/91' in txt and 'MEILLEURE EXPÉDITION : SALLE 1/5' in txt, 'écran de début : ' + txt)


@test
def effacer_la_sauvegarde(b):
    """EFFACER LA SAUVEGARDE demande un second clic ; après, plus d'arcane, plus de record, et la V5.x n'est plus relue (mais pas touchée)."""
    with G(b) as g:
        g.pg.evaluate("""() => { localStorage.setItem('cps_save_v1', JSON.stringify({ s: {}, u: [2, 5, 33] }));
                                 localStorage.setItem('cps_save_v2', JSON.stringify({ v: 2, arcanes: [3], fragments: 4, runs: 2, wins: 1, best: { time: 50, rooms: 3, win: 90 } })); }""")
        reload(g)
        check(g.st()['save']['arcanes'] == [2, 3, 5, 33], 'v1 et v2 réunies : %s' % g.st()['save']['arcanes'])
        g.pg.click('#btnSet2') if g.pg.is_visible('#btnSet2') else g.pg.click('#gear')
        check(g.pg.is_visible('#panel'), 'le panneau est ouvert')
        g.pg.click('#btnWipe')
        check(g.pg.inner_text('#btnWipe') == 'SÛR ? CLIQUE ENCORE' and g.st()['save']['runs'] == 2, 'un seul clic ne suffit pas')
        g.pg.click('#btnWipe')
        check(g.pg.inner_text('#btnWipe') == 'SAUVEGARDE EFFACÉE', 'second clic : effacé')
        v = g.st()['save']
        check(v['arcanes'] == [] and v['runs'] == 0 and v['fragments'] == 0 and v['best']['time'] == 0, 'sauvegarde vide : %s' % v)
        reload(g)
        check(g.st()['save']['arcanes'] == [], 'après rechargement, la V5.x ne revient pas : %s' % g.st()['save']['arcanes'])
        check(json.loads(g.pg.evaluate("localStorage.getItem('cps_save_v1')"))['u'] == [2, 5, 33], 'la sauvegarde V5.x n\'est pas touchée')
        check('ARCANES OUVERTS 0/91' in g.pg.inner_text('#startSave'), g.pg.inner_text('#startSave'))
    with G(b) as g:                                     # deux clics trop espacés ne comptent pas comme une confirmation
        g.pg.evaluate("localStorage.setItem('cps_save_v2', JSON.stringify({ v: 2, arcanes: [3], runs: 1 }))")
        reload(g)
        g.pg.click('#gear')
        g.pg.click('#btnWipe')
        g.pg.evaluate("performance.now = (f => () => f.call(performance) + 5000)(performance.now)")
        g.pg.click('#btnWipe')
        check(g.pg.inner_text('#btnWipe') == 'SÛR ? CLIQUE ENCORE' and g.st()['save']['arcanes'] == [3], 'un second clic après 3 s redemande confirmation')


@test
def conseils_des_trois_premieres_expeditions(b):
    """Les deux consignes de commande s'affichent au début des trois premières expéditions seulement."""
    tips = ('CHANTE LE NUMÉRO LE PLUS PROCHE DE LA CIBLE', 'LA BARRE VERTE MONTRE LE BON CHANT')
    with G(b) as g:
        g.start(quiet=True)
        check(all(g.toast(t) for t in tips), 'consignes attendues : %s' % g.st()['toasts'])
        g.tick(400)
        check(not g.st()['toasts'], 'les consignes finissent par disparaître')
    with G(b) as g:
        g.pg.evaluate("localStorage.setItem('cps_save_v2', JSON.stringify({ v: 2, runs: 3 }))")
        reload(g)
        g.start(quiet=True)
        check(not any(g.toast(t) for t in tips), 'après trois expéditions, plus de consigne : %s' % g.st()['toasts'])


# ──────────────────────────────── accessibilité et ressenti ────────────────────────────────

@test
def mouvement_reduit(b):
    """Avec « réduire les animations » : pas de secousse ni de flash au coup reçu (le joueur peut les rallumer)."""
    with G(b, reduced_motion='reduce') as g:
        s = g.st()
        check(s['rm'] and s['tune']['shake'] == 0, 'mouvement réduit : secousses coupées par défaut : %s' % {k: s[k] for k in ('rm',)})
        g.start(20, quiet=True)
        s = g.st()
        g.do('addProj', {'x': s['x'], 'y': s['y'], 'w': 6, 'h': 6})
        g.tick(1)
        s = g.st()
        check(s['hp'] == 18 and s['shake'] == 0 and s['flash'] == 0, 'coup reçu sans secousse ni flash : %s' % {k: s[k] for k in ('hp', 'shake', 'flash')})
    with G(b) as g:
        g.start(20, quiet=True)
        s = g.st()
        g.do('addProj', {'x': s['x'], 'y': s['y'], 'w': 6, 'h': 6})
        g.tick(1)
        s = g.st()
        check(s['shake'] > 0.1 and s['flash'] > 0.1 and s['parts'] > 0, 'coup reçu : secousse, flash et particules : %s' % {k: s[k] for k in ('shake', 'flash', 'parts')})
        g.tick(40)
        s = g.st()
        check(s['shake'] == 0 and s['flash'] == 0, 'secousse et flash sont brefs')
    with G(b) as g:
        g.start(20, quiet=True)
        g.do('setTune', 'shake', 0)
        s = g.st()
        g.do('addProj', {'x': s['x'], 'y': s['y'], 'w': 6, 'h': 6})
        g.tick(1)
        s = g.st()
        check(s['hp'] == 18 and s['shake'] == 0 and s['flash'] == 0, 'réglage SECOUSSES coupé : aucun effet, la partie ne change pas')


@test
def arret_sur_image(b):
    """Quand Marc est touché le jeu se fige 3 pas (50 ms) pour que le coup se sente ; réglable, 0 = aucun ; ne change pas la partie."""
    with G(b) as g:
        g.start(20, quiet=True)
        g.do('setTune', 'hitstop', 50)
        s = g.st()
        g.do('addProj', {'x': s['x'], 'y': s['y'], 'w': 6, 'h': 6})
        g.tick(1)
        s = g.st()
        check(s['freeze'] == 3, 'arrêt sur image de 3 pas : %s' % s['freeze'])
        t0 = s['t']
        g.tick(3)
        check(g.st()['t'] == t0, 'le temps de jeu ne bouge pas pendant l\'arrêt')
        g.tick(1)
        check(g.st()['t'] > t0, 'puis le jeu reprend')
    with G(b) as g:
        g.start(20, quiet=True)
        s = g.st()
        g.do('addProj', {'x': s['x'], 'y': s['y'], 'w': 6, 'h': 6})
        g.tick(1)
        check(g.st()['freeze'] == 0, 'en test, pas d\'arrêt sur image par défaut')


@test
def lecteur_d_ecran_et_roles(b):
    """Région vocale polie pour les annonces (salle, messages), canevas décrit, fenêtres étiquetées, focus placé sur le bon bouton à chaque écran."""
    with G(b) as g:
        check(g.pg.get_attribute('#live', 'aria-live') == 'polite' and g.pg.get_attribute('#live', 'role') == 'status', 'région vocale')
        check('Marc' in (g.pg.get_attribute('#game', 'aria-label') or '') and g.pg.get_attribute('#game', 'role') == 'img', 'canevas décrit')
        for id_ in ('ovStart', 'ovSay', 'ovPause', 'ovDead', 'ovWon', 'panel'):
            check(g.pg.get_attribute('#' + id_, 'role') == 'dialog' and g.pg.get_attribute('#' + id_, 'aria-label'), '%s : fenêtre étiquetée' % id_)
        check(g.pg.evaluate('document.documentElement.lang') == 'fr', 'langue de la page')
        g.pg.click('#btnStart')
        g.do('quiet', True)
        check('SALLE 1 SUR 5' in g.st()['liveAll'], 'annonce de la salle (sans être écrasée par les consignes) : %r' % g.st()['liveAll'])
        check(g.pg.evaluate('document.activeElement === document.body'), 'pendant le jeu, aucun bouton ne garde le focus')
        g.pg.keyboard.press('3')
        g.tick(1)
        check('ARC 47' in g.st()['live'], 'le chant choisi est annoncé : %r' % g.st()['live'])
        g.tap('p', 1)
        check(g.pg.evaluate('document.activeElement.id') == 'btnResume', 'pause : focus sur REPRENDRE')
        g.tap('p', 1)
        g.do('setHp', 2)
        s = g.st()
        g.do('addProj', {'x': s['x'], 'y': s['y'], 'w': 6, 'h': 6})
        g.tick(70)
        check(g.pg.evaluate('document.activeElement.id') == 'btnRestart', 'fin : focus sur RECOMMENCER')
    with boss_game(b) as g:
        g.pg.click('#btnStart')
        check(g.pg.evaluate('document.activeElement.id') == 'btnSayNext', 'paroles : focus sur SUITE')


# ──────────────────────────────── ce qui se voit : pixels du HUD ────────────────────────────────

def rgb(px):
    return tuple(px[:3])


RED, GRN, GOLD, TRACK, INK = (255, 59, 31), (76, 208, 76), (255, 207, 48), (42, 33, 64), (244, 234, 208)


@test
def hud_jauge_du_refus_et_pv(b):
    """Dans l'image : la jauge du Refus se remplit en rouge au prorata, les PV de Marc passent du vert à l'or, les cases de chant montrent l'accord."""
    with G(b) as g:
        g.start(20, quiet=True)
        g.tick(2)
        check(rgb(g.px(300, 209)) == RED and rgb(g.px(370, 209)) == TRACK, 'jauge à 50 : rouge à gauche, vide à droite : %s %s' % (g.px(300, 209), g.px(370, 209)))
        g.do('setRefus', 100)
        g.tick(2)
        check(rgb(g.px(370, 209)) == RED, 'jauge à 100 : pleine')
        g.do('setRefus', 5)
        g.tick(2)
        check(rgb(g.px(300, 209)) == TRACK or rgb(g.px(296, 209)) == RED, 'jauge à 5 : presque vide')
        check(rgb(g.px(60, 198)) == GRN, 'PV pleins : vert : %s' % (g.px(60, 198),))
        g.do('setHp', 8)
        g.tick(2)
        check(rgb(g.px(50, 198)) == GOLD, 'PV à 8 sur 20 : or : %s' % (g.px(50, 198),))
        check(rgb(g.px(80, 198)) == TRACK, 'PV à 8 sur 20 : la barre est vide à droite')
        # cases des chants, salle 1 (cible : arcane 3) : chant 2 vert (0,75), chant 1 or (0,5), chant 3 vide
        check(rgb(g.px(142, 208)) == GRN, 'case 2 : accord 0,75 en vert : %s' % (g.px(142, 208),))
        check(rgb(g.px(104, 208)) == GOLD, 'case 1 : accord 0,5 en or : %s' % (g.px(104, 208),))
        check(rgb(g.px(180, 208)) == TRACK, 'case 3 : aucun accord')
        g.pg.keyboard.press('2')
        g.tick(2)
        check(rgb(g.px(136 + 1, 195)) == GOLD or rgb(g.px(136, 196)) == GOLD or rgb(g.px(137, 196)) == GOLD, 'la case choisie est cerclée d\'or : %s' % (g.px(136, 196),))
        g.pg.screenshot(path=str(OUT / 'hud_salle1.png'))


@test
def hud_phases_du_refus(b):
    """Dans la salle du Refus la bande de la phase en cours est soulignée en blanc sous la jauge, et elle suit la jauge."""
    with boss_game(b) as g:
        g.start(quiet=True)
        for gauge, x in ((90, 370), (70, 352), (50, 335), (30, 317), (10, 300)):
            g.do('setRefus', gauge)
            g.tick(2)
            check(rgb(g.px(x, 214)) == (255, 255, 255), 'jauge %d : bande soulignée en x = %d : %s' % (gauge, x, g.px(x, 214)))
        g.do('setRefus', 90)
        g.tick(2)
        check(rgb(g.px(300, 214)) != (255, 255, 255), 'seule la bande en cours est soulignée')
        g.pg.screenshot(path=str(OUT / 'hud_refus.png'))


# ──────────────────────────────── souris, manette, tactile ────────────────────────────────

@test
def souris_frapper_et_cases(b):
    """Clic gauche sur la scène = frapper (maintenu : enchaîne) ; la molette choisit le chant ; en menu, un clic ne tire pas."""
    with boss_game(b) as g:
        g.pg.click('#btnStart')
        g.pg.click('#btnSayNext')
        g.pg.click('#btnSayNext')
        g.do('quiet', True)
        check(g.st()['scene'] == 'play' and g.st()['n']['strikes'] == 0, 'les clics des menus ne tirent pas : %s' % g.st()['n'])
        g.pg.mouse.click(640, 300)
        g.tick(1)
        check(g.st()['n']['strikes'] == 1, 'un clic gauche tire une fois : %s' % g.st()['n'])
        g.tick(30)
        g.pg.mouse.move(640, 300)
        g.pg.mouse.down()
        g.tick(60)
        g.pg.mouse.up()
        check(g.st()['n']['strikes'] == 1 + 4, 'clic maintenu 1 s : 4 tirs de plus : %s' % g.st()['n'])
        g.tick(30)
        check(g.st()['n']['strikes'] == 5, 'plus de tir quand le bouton est relâché')
        g.pg.mouse.click(640, 300, button='right')
        g.tick(1)
        check(g.st()['n']['strikes'] == 5, 'le clic droit ne tire pas')


@test
def manette_complete(b):
    """Manette simulée : stick (zone morte, vitesse proportionnelle), croix, A = frapper, B = dash, X = chanter, LB / RB = chant, Start = pause."""
    with boss_game(b) as g:
        g.start(quiet=True)
        g.pg.evaluate(PAD_JS)
        g.at(CX, CY)
        g.pg.evaluate('window.__pad.axes[0] = 1')
        g.tick(10)
        near(g.st()['x'] - CX, 20, 0.01, 'stick à fond à droite')
        g.pg.evaluate('window.__pad.axes[0] = 0.1')
        g.at(CX, CY)
        g.tick(10)
        near(g.st()['x'] - CX, 0, 0.001, 'zone morte du stick')
        g.pg.evaluate('window.__pad.axes[0] = 0.625')
        g.at(CX, CY)
        g.tick(10)
        near(g.st()['x'] - CX, 10, 0.01, 'stick à moitié penché')
        g.pg.evaluate('window.__pad.axes[0] = 0')
        g.pg.evaluate('window.__pad.buttons[13].pressed = true')
        g.at(CX, CY)
        g.tick(10)
        near(g.st()['y'] - CY, 20, 0.01, 'croix directionnelle (bas)')
        g.pg.evaluate('window.__pad.buttons[13].pressed = false')
        g.tick(1)
        g.pg.evaluate('window.__pad.buttons[0].pressed = true')                 # A : frapper
        g.tick(1)
        check(g.st()['n']['strikes'] == 1, 'A devait frapper')
        g.tick(30)
        check(g.st()['n']['strikes'] >= 3, 'A maintenu enchaîne les tirs : %d' % g.st()['n']['strikes'])
        g.pg.evaluate('window.__pad.buttons[0].pressed = false')
        g.tick(30)
        g.pg.evaluate('window.__pad.buttons[5].pressed = true')                 # RB : chant suivant
        g.tick(1)
        g.pg.evaluate('window.__pad.buttons[5].pressed = false')
        g.tick(1)
        check(g.st()['chant'] == 1, 'RB : chant suivant, obtenu %d' % g.st()['chant'])
        g.pg.evaluate('window.__pad.buttons[4].pressed = true')                 # LB : chant précédent
        g.tick(1)
        g.pg.evaluate('window.__pad.buttons[4].pressed = false')
        g.tick(1)
        check(g.st()['chant'] == 0, 'LB : chant précédent')
        g.pg.evaluate('window.__pad.buttons[2].pressed = true')                 # X : chanter
        g.tick(1)
        g.pg.evaluate('window.__pad.buttons[2].pressed = false')
        check(g.st()['singing'], 'X devait lancer un chant')
        g.tick(120)
        g.pg.evaluate('window.__pad.buttons[1].pressed = true')                 # B : dash
        g.at(CX, CY)
        g.tick(1)
        check(g.st()['dashing'], 'B devait lancer le dash')
        g.pg.evaluate('window.__pad.buttons[1].pressed = false')
        g.tick(15)
        g.pg.evaluate('window.__pad.buttons[9].pressed = true')                 # Start
        g.tick(1)
        check(g.st()['scene'] == 'pause', 'Start devait mettre en pause')
        g.pg.evaluate('window.__pad.buttons[9].pressed = false')
        g.tick(1)
        g.pg.evaluate('window.__pad.buttons[9].pressed = true')
        g.tick(1)
        check(g.st()['scene'] == 'play', 'Start devait reprendre la partie')


@test
def manette_passe_les_paroles_et_relance(b):
    """A de la manette passe les paroles du Hibou ; n'importe quel bouton relance après une fin d'expédition."""
    with boss_game(b) as g:
        g.pg.evaluate(PAD_JS)
        g.pg.click('#btnStart')
        check(g.st()['scene'] == 'say', 'paroles')
        g.pg.evaluate('window.__pad.buttons[0].pressed = true')
        g.tick(1)
        g.pg.evaluate('window.__pad.buttons[0].pressed = false')
        g.tick(1)
        check(g.st()['say']['i'] == 1, 'A passe à la page suivante : %s' % g.st()['say'])
        g.pg.evaluate('window.__pad.buttons[0].pressed = true')
        g.tick(1)
        g.pg.evaluate('window.__pad.buttons[0].pressed = false')
        g.tick(1)
        check(g.st()['scene'] == 'play', 'A passe la dernière page : %s' % g.st()['scene'])
        g.do('quiet', True)
        g.do('setHp', 2)
        s = g.st()
        g.do('addProj', {'x': s['x'], 'y': s['y'], 'w': 6, 'h': 6})
        g.tick(70)
        check(g.st()['scene'] == 'dead', 'mort')
        g.tick(50)
        g.pg.evaluate('window.__pad.buttons[3].pressed = true')
        g.tick(1)
        g.pg.evaluate('window.__pad.buttons[3].pressed = false')
        check(g.st()['scene'] in ('say', 'play'), 'un bouton de la manette relance : %s' % g.st()['scene'])


@test
def tactile_combat(b):
    """Téléphone en paysage : le stick flottant déplace Marc, DASH dashe, FRAPPER tire, CHANTER chante, CHANT > change de chant."""
    with G(b, w=844, h=390, has_touch=True, is_mobile=True) as g:
        check(g.pg.evaluate("document.documentElement.classList.contains('touch')"), 'les commandes tactiles devraient s\'afficher')
        r = g.pg.locator('#btnStart').bounding_box()
        g.pg.touchscreen.tap(r['x'] + r['width'] / 2, r['y'] + r['height'] / 2)
        check(g.st()['scene'] == 'play', 'toucher COMMENCER devait lancer la partie')
        g.do('quiet', True)
        for id_ in ('btnDash', 'btnStrike', 'btnSing', 'btnNext'):
            check(g.pg.is_visible('#' + id_), 'le bouton %s devrait être visible' % id_)
        cdp = g.ctx.new_cdp_session(g.pg)
        g.at(CX, CY)
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': 150, 'y': 250, 'id': 1}]})
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': 200, 'y': 250, 'id': 1}]})
        g.frames()
        g.tick(10)
        near(g.st()['x'] - CX, 20, 0.01, 'stick tactile à fond à droite')
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        g.frames()
        g.at(CX, CY)
        g.tick(10)
        near(g.st()['x'] - CX, 0, 0.001, "doigt levé : Marc doit s'arrêter")

        def tap(id_):
            d = g.pg.locator('#' + id_).bounding_box()
            g.pg.touchscreen.tap(d['x'] + d['width'] / 2, d['y'] + d['height'] / 2)

        tap('btnStrike')
        g.tick(1)
        check(g.st()['n']['strikes'] == 1, 'toucher FRAPPER devait tirer')
        tap('btnNext')
        g.tick(1)
        check(g.st()['chant'] == 1 and g.toast('ARC 04'), 'toucher CHANT > devait passer au chant 2 : %s' % g.st()['chant'])
        tap('btnSing')
        g.tick(1)
        check(g.st()['singing'], 'toucher CHANTER devait lancer un chant')
        g.tick(120)
        tap('btnDash')
        g.tick(1)
        check(g.st()['dashing'], 'toucher DASH devait lancer le dash')


# ──────────────────────────────── écrans, mise en page, captures ────────────────────────────────

SCREENS = [
    ('1920x1080', 1920, 1080, 1, {}),
    ('1366x768', 1366, 768, 1, {}),
    ('1536x864_dpr1.25', 1536, 864, 1.25, {}),
    ('844x390_tel_paysage', 844, 390, 3, {'has_touch': True, 'is_mobile': True}),
    ('667x375_petit_tel', 667, 375, 2, {'has_touch': True, 'is_mobile': True}),
    ('390x844_tel_portrait', 390, 844, 3, {'has_touch': True, 'is_mobile': True}),
]


def tap_start(g, extra):
    if extra.get('has_touch'):
        r = g.pg.locator('#btnStart').bounding_box()
        g.pg.touchscreen.tap(r['x'] + r['width'] / 2, r['y'] + r['height'] / 2)
    else:
        g.pg.click('#btnStart')


@test
def ecrans_et_captures(b):
    """Le jeu tient dans chaque format (16:9, sans défilement, pixels nets), et les captures sont écrites dans tests/out/."""
    for name, w, h, dpr, extra in SCREENS:
        with G(b, w=w, h=h, device_scale_factor=dpr, **extra) as g:
            g.pg.screenshot(path=str(OUT / ('ecran_%s_0_debut.png' % name)))
            tap_start(g, extra)
            g.do('setHp', 14)
            g.tick(230)
            g.pg.screenshot(path=str(OUT / ('ecran_%s_1_jeu.png' % name)))
            m = g.pg.evaluate("""() => { const r = document.getElementById('game').getBoundingClientRect();
              return { x: r.x, y: r.y, w: r.width, h: r.height, iw: innerWidth, ih: innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, dpr: devicePixelRatio }; }""")
            check(m['x'] >= -0.5 and m['y'] >= -0.5 and m['x'] + m['w'] <= m['iw'] + 0.5 and m['y'] + m['h'] <= m['ih'] + 0.5, '%s : le jeu déborde de la fenêtre %s' % (name, m))
            near(m['w'] / m['h'], 16 / 9, 0.01, name + ' : rapport 16:9')
            check(m['sw'] <= m['iw'] and m['sh'] <= m['ih'], '%s : la page défile (%s)' % (name, m))
            dev_scale = m['w'] * m['dpr'] / 384
            if name in ('1920x1080', '1536x864_dpr1.25'):
                near(dev_scale, round(dev_scale), 0.01, name + ' : échelle entière en pixels écran (netteté)')
            if name == '1920x1080':
                near(m['w'], 1920, 0.5, 'plein cadre à 1920 x 1080')
    with G(b) as g:                                      # panneau, pause, fin de partie sur un grand écran
        g.start(quiet=True)
        g.tick(30)
        g.tap('F2', 1)
        g.pg.screenshot(path=str(OUT / 'ecran_panneau.png'))
        g.tap('Escape', 1)
        g.pg.screenshot(path=str(OUT / 'ecran_pause.png'))
        g.tap('Escape', 1)
    with G(b, w=390, h=844, has_touch=True, is_mobile=True) as g:
        check(g.pg.is_visible('#rotate'), "en portrait sur téléphone, l'invite à tourner l'appareil doit s'afficher")


PHONES = [(568, 320), (640, 360), (667, 375), (740, 360), (780, 360), (812, 375), (844, 390), (896, 414), (932, 430), (1024, 768)]


@test
def tactile_mise_en_page_telephones(b):
    """Sur tous les téléphones en paysage : COMMENCER se voit sans défiler, les 4 boutons tactiles sont entiers, ne se chevauchent pas, ne couvrent ni le HUD ni les boutons PAUSE / RÉGLAGES."""
    problems = []
    for (w, h) in PHONES:
        with G(b, w=w, h=h, device_scale_factor=2, has_touch=True, is_mobile=True) as g:
            tag = '%dx%d' % (w, h)
            st = g.pg.evaluate("""() => { const r = document.getElementById('btnStart').getBoundingClientRect(); return { t: r.top, b: r.bottom, iw: innerWidth, ih: innerHeight }; }""")
            if st['t'] < 0 or st['b'] > st['ih']:
                problems.append('%s : COMMENCER hors écran (%.0f à %.0f sur %d)' % (tag, st['t'], st['b'], st['ih']))
            g.pg.locator('#btnStart').scroll_into_view_if_needed()
            tap_start(g, {'has_touch': True})
            g.do('quiet', True)
            g.tick(5)
            m = g.pg.evaluate("""() => {
              const R = id => { const r = document.getElementById(id).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
              const c = R('game');
              return { c, iw: innerWidth, ih: innerHeight,
                       btn: { dash: R('btnDash'), strike: R('btnStrike'), sing: R('btnSing'), next: R('btnNext') },
                       top: { pause: R('pauseBtn'), gear: R('gear') } };
            }""")
            c = m['c']
            cw, ch = c['r'] - c['l'], c['b'] - c['t']
            hud_top = c['t'] + 192 / 216 * ch
            boxes = dict(m['btn'])
            for k, r in boxes.items():
                if r['l'] < -0.5 or r['t'] < -0.5 or r['r'] > m['iw'] + 0.5 or r['b'] > m['ih'] + 0.5:
                    problems.append('%s : bouton %s hors de l\'écran %s' % (tag, k, {a: round(v) for a, v in r.items()}))
                if r['b'] > hud_top + 0.5 and r['r'] > c['l'] and r['l'] < c['r']:
                    problems.append('%s : bouton %s couvre le HUD (bas %.0f > haut du HUD %.0f)' % (tag, k, r['b'], hud_top))
            names = list(boxes)
            for i in range(len(names)):
                for j in range(i + 1, len(names)):
                    a, o = boxes[names[i]], boxes[names[j]]
                    if min(a['r'], o['r']) - max(a['l'], o['l']) > 1 and min(a['b'], o['b']) - max(a['t'], o['t']) > 1:
                        problems.append('%s : %s et %s se chevauchent' % (tag, names[i], names[j]))
            # le texte du haut (NIV / temps) finit à x = 288 du monde : les boutons PAUSE / RÉGLAGES ne doivent pas le couvrir
            header_right = c['l'] + 288 / 384 * cw
            if m['top']['pause']['l'] < header_right - 0.5:
                problems.append('%s : PAUSE (x = %.0f) couvre le texte du haut (fin à %.0f)' % (tag, m['top']['pause']['l'], header_right))
            for k, r in m['top'].items():
                if r['r'] > m['iw'] + 0.5 or r['l'] < 0:
                    problems.append('%s : bouton %s hors de l\'écran' % (tag, k))
    check(not problems, 'mise en page téléphone :\n         ' + '\n         '.join(problems))


@test
def fenetres_atteignables_sur_petit_ecran(b):
    """Début, paroles, pause, fin et réglages : sur un petit écran le haut de la fenêtre n'est jamais coupé et chaque bouton est atteignable."""
    problems = []
    for (w, h) in ((568, 320), (667, 375), (844, 390)):
        with G(b, query='test&seed=3&room=5', w=w, h=h, has_touch=True, is_mobile=True) as g:
            tag = '%dx%d' % (w, h)

            def audit(name, boxid, btnid):
                m = g.pg.evaluate("""([box, btn]) => { const o = document.getElementById(box), f = o.firstElementChild;
                  const r = f.getBoundingClientRect(), bb = document.getElementById(btn).getBoundingClientRect();
                  return { top: r.top, scroll: o.scrollTop, canScroll: o.scrollHeight > o.clientHeight + 1, bt: bb.top, bb: bb.bottom, ih: innerHeight }; }""", [boxid, btnid])
                if m['top'] < -0.5:
                    problems.append('%s : %s : le haut est coupé (%.0f px au-dessus de l\'écran)' % (tag, name, -m['top']))
                if (m['bb'] > m['ih'] + 0.5 or m['bt'] < -0.5) and not m['canScroll']:
                    problems.append('%s : %s : le bouton est hors écran et la fenêtre ne défile pas' % (tag, name))

            audit('début', 'ovStart', 'btnStart')
            g.pg.locator('#btnStart').scroll_into_view_if_needed()
            tap_start(g, {'has_touch': True})
            audit('paroles', 'ovSay', 'btnSayNext')
            g.do('sayAdvance')
            g.do('sayAdvance')
            g.do('quiet', True)
            g.tick(5)
            g.do('setHp', 2)
            s = g.st()
            g.do('addProj', {'x': s['x'], 'y': s['y'], 'w': 6, 'h': 6})
            g.tick(70)
            audit('fin', 'ovDead', 'btnRestart')
            g.do('start')
            g.skip_say()
            g.tick(3)
            g.pg.evaluate("document.getElementById('pauseBtn').click()")
            audit('pause', 'ovPause', 'btnResume')
            g.pg.evaluate("document.getElementById('btnSet2').click()")
            audit('réglages', 'panel', 'btnClose')
            bb = g.pg.evaluate("document.getElementById('btnClose').getBoundingClientRect().bottom")
            ih = g.pg.evaluate('innerHeight')
            if bb > ih + 0.5:
                problems.append('%s : réglages : FERMER n\'est pas visible sans défiler (bas à %.0f sur %d)' % (tag, bb, ih))
    check(not problems, 'fenêtres sur petit écran :\n         ' + '\n         '.join(problems))


# ──────────────────────────────── une expédition entière, du hasard, et le cœur sans navigateur ────────────────────────────────

@test
def expedition_complete_en_navigateur(b):
    """Quatre salles puis le Refus, jouées jusqu'au bout dans la page (sans tirs ennemis, chant automatique) : sorties, paroles, 5 phases, victoire, sauvegarde."""
    with G(b, query='test&seed=5') as g:
        g.start(quiet=True)
        g.do('setTune', 'autoChant', 1)
        rooms = [[3], [48, 5], [79, 45, 6], [1, 47, 78]]
        for i, arcs in enumerate(rooms):
            s = g.st()
            check(s['room'] == i and [e['arc'] for e in s['em']] == arcs, 'salle %d attendue : %s' % (i + 1, {k: s[k] for k in ('room',)}))
            g.at(196, 150)
            g.down('v')
            g.until('s.resolved', 20, 6000)
            g.up('v')
            g.until('!s.singing', 5, 300)
            s = g.st()
            check(s['resolved'] and all(e['state'] == 'calm' for e in s['em']), 'salle %d résolue en apaisant : %s' % (i + 1, [e['state'] for e in s['em']]))
            g.at(196, 30)
            g.hold('w', 8)
        s = g.st()
        check(s['room'] == 4 and s['scene'] == 'say', 'le Refus commence par ses paroles : %s' % {k: s[k] for k in ('room', 'scene')})
        check(s['n']['cleared'] == 4 and s['n']['flees'] == 0, 'quatre salles quittées une fois résolues : %s' % s['n'])
        g.skip_say()
        check(g.st()['scene'] == 'play' and g.st()['refus'] == 100, 'le combat commence à 100')
        g.down('v')
        seen = []
        n = 0
        while not g.st()['over'] and n < 12000:
            g.tick(10)
            n += 10
            ph = g.st()['phase']
            if not seen or seen[-1] != ph:
                seen.append(ph)
        g.up('v')
        s = g.st()
        check(s['over'] == 'won', 'le Refus est apaisé : %s' % {k: s[k] for k in ('over', 'refus')})
        check(seen == [0, 1, 2, 3, 4], 'les cinq phases se suivent dans l\'ordre : %s' % seen)
        g.tick(70)
        check(g.st()['scene'] == 'say' and g.st()['say']['text'] == WIN_P1, 'paroles de fin')
        g.skip_say()
        s = g.st()
        check(s['scene'] == 'won', 'écran TRAVERSÉ : %s' % s['scene'])
        want = sorted({3, 48, 5, 79, 45, 6, 1, 47, 78, 2})
        check(s['save']['arcanes'] == want, 'arcanes ouverts : %s (attendu %s)' % (s['save']['arcanes'], want))
        check(s['last']['won'] and s['n']['calmed'] == 9 and s['n']['kills'] == 0, 'bilan : %s' % {k: s[k] for k in ('last', 'n')})
        txt = g.pg.inner_text('#ovWon')
        check('APAISÉS 9' in txt and 'TAROT : 10/91' in txt, 'écran de fin : ' + txt[:200])
        g.pg.screenshot(path=str(OUT / 'fin_expedition.png'))
        print('      (expédition simulée : %.0f s de jeu)' % s['t'])


FUZZ_JS = """([seed, n]) => {
  let a = (seed >>> 0) || 1;
  const rnd = () => { a ^= a << 13; a >>>= 0; a ^= a >>> 17; a ^= a << 5; a >>>= 0; return a / 4294967296; };
  const K = { left: ['ArrowLeft', 'ArrowLeft'], right: ['ArrowRight', 'ArrowRight'], up: ['ArrowUp', 'ArrowUp'], down: ['ArrowDown', 'ArrowDown'],
              strike: ['c', 'KeyC'], sing: ['v', 'KeyV'], dash: ['x', 'KeyX'] };
  const held = {};
  const fire = (type, key, code) => window.dispatchEvent(new KeyboardEvent(type, { key, code, bubbles: true, cancelable: true }));
  const press = k => { if (!held[k]) { held[k] = 1; fire('keydown', K[k][0], K[k][1]); } };
  const release = k => { if (held[k]) { held[k] = 0; fire('keyup', K[k][0], K[k][1]); } };
  const out = { bad: [], scenes: {}, deaths: 0, wins: 0, flees: 0, maxRoom: 0, cleared: 0, calmed: 0, ticks: 0 };
  let lastScene = '';
  for (let i = 0; i < n; i++) {
    const s0 = window.__cps.state();
    out.scenes[s0.scene] = (out.scenes[s0.scene] || 0) + 1;
    if (s0.scene !== lastScene) { if (s0.scene === 'dead') out.deaths++; if (s0.scene === 'won') out.wins++; lastScene = s0.scene; }
    if (s0.scene === 'say') { window.__cps.sayAdvance(); window.__cps.tick(1); continue; }
    if (s0.scene === 'dead' || s0.scene === 'won') {
      for (const k in held) release(k);
      if (rnd() < 0.1) fire('keydown', 'a', 'KeyA'), fire('keyup', 'a', 'KeyA');
      window.__cps.tick(5); continue;
    }
    if (s0.scene !== 'play') { window.__cps.tick(1); continue; }
    out.maxRoom = Math.max(out.maxRoom, s0.room); out.cleared = Math.max(out.cleared, s0.n.cleared); out.flees = Math.max(out.flees, s0.n.flees); out.calmed = Math.max(out.calmed, s0.n.calmed);
    if (i % 25 === 0) {
      if (!Number.isFinite(s0.x) || !Number.isFinite(s0.y) || s0.x < 3.9 || s0.x > 380.1 || s0.y < 3.9 || s0.y > 212) out.bad.push('position ' + s0.x + ',' + s0.y);
      if (!(s0.hp <= 20 && s0.hp >= 0)) out.bad.push('pv ' + s0.hp);
      if (!(s0.refus >= 0 && s0.refus <= 100)) out.bad.push('jauge ' + s0.refus);
      if (!(s0.acc >= 0 && s0.acc <= 1)) out.bad.push('accord ' + s0.acc);
      if (!(s0.chant >= 0 && s0.chant <= 4)) out.bad.push('chant ' + s0.chant);
      for (const e of s0.em) if (!(e.calm >= 0 && e.hp >= 0)) out.bad.push('émetteur ' + JSON.stringify(e));
    }
    if (rnd() < 0.08) {
      const r = rnd();
      if (r < 0.40) { const k = ['left', 'right', 'up', 'down'][(rnd() * 4) | 0]; held[k] ? release(k) : press(k); }
      else if (r < 0.52) { held.strike ? release('strike') : press('strike'); }
      else if (r < 0.68) { held.sing ? release('sing') : press('sing'); }
      else if (r < 0.76) { press('dash'); release('dash'); }
      else if (r < 0.90) { const d = 1 + ((rnd() * 5) | 0); fire('keydown', String(d), 'Digit' + d); fire('keyup', String(d), 'Digit' + d); }
      else if (r < 0.95) { fire('keydown', 'e', 'KeyE'); fire('keyup', 'e', 'KeyE'); }
      else { fire('keydown', 'r', 'KeyR'); fire('keyup', 'r', 'KeyR'); }
    }
    if (s0.resolved && rnd() < 0.5) {                      // salle résolue : on prend la sortie
      release('down'); press('up');
      if (s0.x < 190) press('right'); else release('right');
      if (s0.x > 202) press('left'); else release('left');
    }
    window.__cps.tick(2); out.ticks += 2;
  }
  return out;
}"""


@test
def parties_au_hasard_sans_rien_casser(b):
    """30 000 pas de touches tirées au hasard (déplacements, tirs, chants, dash, choix de chant, morts, relances) : aucune erreur, aucune valeur absurde."""
    for seed in (11, 12):
        with G(b, query='test&seed=%d' % seed) as g:
            g.start()
            r = g.pg.evaluate(FUZZ_JS, [seed * 7919, 15000])
            check(not r['bad'], 'valeurs absurdes (graine %d) : %s' % (seed, r['bad'][:4]))
            check(r['deaths'] >= 1 or r['maxRoom'] >= 1, 'le hasard doit avoir fait vivre la partie : %s' % {k: r[k] for k in ('deaths', 'maxRoom', 'wins')})
            print('      (graine %d : %d morts, %d victoires, salle %d atteinte, %d apaisés)' % (seed, r['deaths'], r['wins'], r['maxRoom'] + 1, r['calmed']))


@test
def simulation_verificateur(b):
    """Le cœur du jeu sans navigateur (node tests/sim.mjs --verifier) : loi des fréquences, accord, jauge, phases, sauvegarde, 130 contrôles."""
    import shutil
    node = shutil.which('node')
    if not node:
        print('      (Node absent : vérificateur sauté)')
        return
    r = subprocess.run([node, str(ROOT / 'tests' / 'sim.mjs'), '--verifier'], capture_output=True, text=True, timeout=240)
    check(r.returncode == 0, 'le vérificateur a échoué :\n' + (r.stdout + r.stderr)[-800:])
    check('contrôles passés' in r.stdout, 'sortie inattendue : ' + r.stdout[-200:])
    print('      (%s)' % r.stdout.strip().split('\n')[-1])


@test
def version_publique_sans_textes_prives(b):
    """Le fichier publié (--public) ne contient aucun des 91 textes d'arcanes ; le fichier de jeu privé, lui, les contient (le détecteur détecte)."""
    import re
    import shutil
    import tempfile
    priv_file = ROOT / 'data' / 'arcanes.prive.js'
    if not priv_file.is_file():
        print('      (data/arcanes.prive.js absent : test sauté)')
        return
    texts = [m.group(1) for m in re.finditer(r'x: "((?:[^"\\]|\\.)*)"', priv_file.read_text('utf-8')) if len(m.group(1)) >= 60]
    check(len(texts) >= 80, 'le fichier privé devrait contenir ~91 textes, trouvé %d' % len(texts))

    def leaks(html):
        return sum(1 for t in texts if t[:40] in html)

    with tempfile.TemporaryDirectory() as d:
        out = pathlib.Path(d) / 'public.html'
        r = subprocess.run([sys.executable, str(ROOT / 'outils' / 'build.py'), '--public', '--out', str(out)], capture_output=True, text=True, timeout=120)
        check(r.returncode == 0 and out.is_file(), 'la construction publique a échoué : ' + (r.stdout + r.stderr)[-400:])
        check("publics" in r.stdout, 'la construction publique doit le dire : ' + r.stdout[:160])
        pub = out.read_text('utf-8')
        check(leaks(pub) == 0, 'la version publique contient %d textes privés' % leaks(pub))
        check(out.stat().st_size < 140 * 1024, 'version publique de %.1f Ko' % (out.stat().st_size / 1024))
    docs = ROOT / 'docs' / 'index.html'
    if docs.is_file():
        check(leaks(docs.read_text('utf-8')) == 0, 'docs/index.html (publié) contient des textes privés')
    if 'TRANCHE-E5' in HTML.name and 'public' not in HTML.name:
        n = leaks(HTML.read_text('utf-8'))
        check(n == 0 or n >= 80, 'le fichier testé contient une partie seulement des textes privés (%d)' % n)


# @@SUITE@@  (les tests ajoutés plus tard s'insèrent au-dessus de cette ligne)

def main():
    if not HTML.is_file():
        print("Fichier introuvable : %s (lance d'abord python3 outils/build.py)" % HTML)
        return 2
    only = [a[len('--only='):] for a in sys.argv[1:] if a.startswith('--only=')]
    fails = 0
    ran = 0
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for fn in TESTS:
            if only and not any(o in fn.__name__ for o in only):
                continue
            ran += 1
            t0 = time.time()
            try:
                fn(browser)
                print('  OK     %-38s %5.1f s   %s' % (fn.__name__, time.time() - t0, (fn.__doc__ or '').strip().split('\n')[0][:72]))
            except Exception as e:                       # noqa: BLE001 : on veut tout rapporter
                fails += 1
                print('  ÉCHEC  %-38s %5.1f s' % (fn.__name__, time.time() - t0))
                print('         ' + ('%s' % e).replace('\n', '\n         '))
        browser.close()
    print('\n%d test(s), %d échec(s)  —  %s (%.1f Ko)' % (ran, fails, HTML.name, HTML.stat().st_size / 1024))
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(main())
