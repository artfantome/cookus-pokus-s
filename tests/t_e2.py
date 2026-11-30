#!/usr/bin/env python3
"""Tests automatiques de la tranche V6.0 (étapes 1-2), dans un vrai Chromium.

    python3 outils/build.py                 # produit dist/COOKUS-POKUS-S_V6-0_TRANCHE-E2.html
    python3 tests/t_e2.py [fichier.html]    # lance tous les tests ; code de sortie 1 si l'un échoue

Le jeu est ouvert avec ?test&seed=N : la simulation n'avance que par tick() (un pas = 1/60 s),
donc chaque test est déterministe, sans attente ni minuterie. Les captures vont dans tests/out/.

Prérequis : pip install playwright && playwright install chromium
"""
import json
import math
import pathlib
import sys
import time

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]
HTML = pathlib.Path(ARGS[0]).resolve() if ARGS else ROOT / 'dist' / 'COOKUS-POKUS-S_V6-0_TRANCHE-E2.html'
OUT = ROOT / 'tests' / 'out'
OUT.mkdir(parents=True, exist_ok=True)
URL = HTML.as_uri()

# Géométrie de la salle d'essai (data/rooms.js) : 48 x 27 tuiles de 8 px ; corps de Marc 8 x 8.
CX, CY = 192, 108                       # centre, libre de tout obstacle
PILLARS = [(88, 72, 104, 88), (280, 72, 296, 88), (88, 136, 104, 152), (280, 136, 296, 152)]


class Check(AssertionError):
    pass


def check(cond, msg):
    if not cond:
        raise Check(msg)


def near(got, want, tol, what):
    check(abs(got - want) <= tol, '%s : obtenu %.4f, attendu %.4f (± %g)' % (what, got, want, tol))


class G:
    """Une page de jeu isolée (stockage local neuf) qui note toute erreur de console."""

    def __init__(self, browser, query='test&seed=1', w=1280, h=720, quiet=False, **ctx):
        self.quiet = quiet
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
        if et is None and errs and not self.quiet:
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

    def start(self, hp=None):
        self.pg.click('#btnStart')
        if hp is not None:
            self.do('setHp', hp)
        return self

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
        """Laisse le navigateur livrer les évènements tactiles en attente (ils sont alignés sur les images)."""
        self.pg.evaluate('n => new Promise(r => { const f = k => k ? requestAnimationFrame(() => f(k - 1)) : r(); f(n); })', n)


TESTS = []


def test(fn):
    TESTS.append(fn)
    return fn


# ──────────────────────────────── démarrage et menus ────────────────────────────────

@test
def demarrage_sans_erreur(b):
    """Le jeu s'ouvre sans erreur, l'écran de début s'affiche, la police est chargée, le bouton COMMENCER a le focus."""
    with G(b, query='test') as g:
        s = g.st()
        check(s['scene'] == 'start', 'scène de départ : ' + s['scene'])
        check(g.pg.is_visible('#ovStart'), "l'écran de début n'est pas visible")
        check(g.pg.inner_text('#build') not in ('', '@@BUILD@@'), "numéro de build non remplacé")
        g.pg.wait_for_function('document.fonts.check("8px \\"Press Start 2P\\"")')
        check(g.pg.evaluate('document.activeElement.id') == 'btnStart', 'COMMENCER devrait avoir le focus')
        check(not g.pg.is_visible('#touch'), 'les commandes tactiles ne doivent pas apparaître sur un ordinateur')


@test
def menus_au_clavier(b):
    """Entrée et Espace activent le bouton qui a le focus (les touches de jeu ne sont pas captées dans les menus)."""
    for key in ('Enter', ' '):
        with G(b) as g:
            g.pg.keyboard.press(key)
            check(g.st()['scene'] == 'play', 'la touche %r ne lance pas la partie' % key)


@test
def fichier_leger(b):
    """Le jeu complet tient dans un seul fichier de moins de 100 Ko (hors médias, qui n'existent pas encore)."""
    size = HTML.stat().st_size
    check(size < 100 * 1024, 'fichier trop lourd : %.1f Ko' % (size / 1024))


# ──────────────────────────────── déplacement ────────────────────────────────

@test
def deplacement_touches(b):
    """WASD, ZQSD et flèches : chaque touche va dans sa direction à 120 px/s (2 px par pas)."""
    cases = [('ArrowUp', 0, -1), ('w', 0, -1), ('z', 0, -1), ('ArrowDown', 0, 1), ('s', 0, 1),
             ('ArrowLeft', -1, 0), ('a', -1, 0), ('q', -1, 0), ('ArrowRight', 1, 0), ('d', 1, 0)]
    with G(b) as g:
        g.start(1000)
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
        g.start(1000)
        g.at(CX, CY); g.hold('d', 30)
        straight = g.st()['x'] - CX
        near(straight, 60, 0.01, 'ligne droite sur 30 pas')
        g.at(CX, CY)
        g.down('d', 's'); g.tick(30); g.up('d', 's')
        s = g.st()
        near(math.hypot(s['x'] - CX, s['y'] - CY), straight, 0.01, 'distance en diagonale')
        near(s['x'] - CX, s['y'] - CY, 0.001, 'diagonale à 45 degrés')
        g.at(CX, CY)
        g.down('a', 'd'); g.tick(20); g.up('a', 'd')
        near(g.st()['x'], CX, 0.001, 'gauche + droite')


@test
def murs_exterieurs(b):
    """Les quatre murs arrêtent Marc au pixel près (corps 8 x 8, murs d'une tuile)."""
    # (touche, axe, borne basse, borne haute) : le corps s'arrête au plus à 0,25 px du mur
    cases = [('a', 'x', 11.99, 12.3), ('d', 'x', 371.7, 372.01), ('w', 'y', 11.99, 12.3), ('s', 'y', 203.7, 204.01)]
    with G(b) as g:
        g.start(1000)
        for key, axis, lo, hi in cases:
            g.at(CX, CY)
            g.hold(key, 150)
            v = g.st()[axis]
            check(lo <= v <= hi, 'mur %s : %s = %.3f, attendu entre %.2f et %.2f' % (key, axis, v, lo, hi))


@test
def piliers_et_glissement(b):
    """Les 4 piliers bloquent de tous côtés ; en diagonale, Marc glisse le long du pilier sans jamais y entrer."""
    with G(b) as g:
        g.start(1000)
        faces = [('d', (60, 80), 'x', 84.0), ('a', (330, 80), 'x', 300.0), ('s', (96, 100), 'y', 132.0), ('w', (96, 190), 'y', 156.0)]
        for key, (x0, y0), axis, want in faces:
            g.at(x0, y0)
            g.hold(key, 90)
            v = g.st()[axis]
            check(want - 0.01 <= v <= want + 0.26, 'pilier %s : %s = %.3f, attendu %.1f' % (key, axis, v, want))
        g.at(84, 60)
        g.down('d', 's')
        for i in range(100):
            g.tick(1)
            s = g.st()
            for (x0, y0, x1, y1) in PILLARS:
                inside = s['x'] + 4 > x0 + 1e-6 and s['x'] - 4 < x1 - 1e-6 and s['y'] + 4 > y0 + 1e-6 and s['y'] - 4 < y1 - 1e-6
                check(not inside, 'Marc est entré dans un pilier au pas %d (%.2f, %.2f)' % (i, s['x'], s['y']))
        g.up('d', 's')
        check(g.st()['x'] > 108, 'Marc devait glisser le long du pilier, il est resté à x = %.1f' % g.st()['x'])


# ──────────────────────────────── dash ────────────────────────────────

@test
def dash_distance_et_direction(b):
    """Dash = 330 px/s pendant 0,15 s = 49,5 px ; il part dans la direction tenue, sinon vers où Marc regarde (en haut au départ)."""
    with G(b) as g:
        g.start(1000)
        g.at(CX, CY)
        g.tap('x', 15)
        s = g.st()
        near(s['y'] - CY, -49.5, 0.01, 'dash par défaut (vers le haut) : dy')
        near(s['x'] - CX, 0, 0.01, 'dash par défaut : dx')
        # sans touche tenue : le dash part là où Marc regardait (sa dernière direction)
        for key, dx, dy in (('d', 1, 0), ('a', -1, 0), ('s', 0, 1)):
            g.tick(60)                                  # laisse la recharge se terminer
            g.at(CX, CY)
            g.hold(key, 1)                              # tourne Marc d'un pas dans la direction voulue
            x1, y1 = g.st()['x'], g.st()['y']
            g.tap('x', 15)
            s = g.st()
            near(s['x'] - x1, dx * 49.5, 0.01, 'dash vers le regard (' + key + ') : dx')
            near(s['y'] - y1, dy * 49.5, 0.01, 'dash vers le regard (' + key + ') : dy')
        # touche tenue au moment de l'appui : elle l'emporte sur le regard
        g.do('start')
        g.do('setHp', 1000)
        g.at(CX, CY)                                    # Marc regarde en haut au départ
        g.down('d'); g.pg.keyboard.press('x'); g.tick(1); g.up('d'); g.tick(14)
        s = g.st()
        near(s['x'] - CX, 49.5, 0.01, 'dash vers la touche tenue : dx')
        near(s['y'] - CY, 0, 0.01, 'dash vers la touche tenue : dy')
        g.tick(60)
        g.at(CX, CY)
        g.down('d', 's'); g.pg.keyboard.press('x'); g.tick(1); g.up('d', 's'); g.tick(14)
        s = g.st()
        near(s['x'] - CX, 49.5 * math.sqrt(0.5), 0.05, 'dash en diagonale : dx')
        near(s['y'] - CY, 49.5 * math.sqrt(0.5), 0.05, 'dash en diagonale : dy')


@test
def dash_recharge_et_tampon(b):
    """Recharge de 0,8 s ; un appui un peu trop tôt (0,12 s) est gardé en mémoire et part dès que le dash est prêt."""
    with G(b) as g:
        g.start(1000)
        g.at(CX, CY)
        g.tap('x', 1)                                   # pas S0 : le dash démarre, la recharge de 0,8 s aussi
        s = g.st()
        check(s['dashing'] and 0.79 < s['dashCd'] <= 0.8001, 'le dash devait démarrer et la recharge courir : %s' % s)
        g.tick(20)                                      # S0 + 20 : encore 0,47 s à attendre
        g.at(CX, CY)
        g.tap('x', 1)                                   # S0 + 21 : trop tôt
        check(not g.st()['dashing'], 'un dash en pleine recharge ne devait pas partir')
        g.tick(10)                                      # S0 + 31 : le tampon (0,12 s) est périmé, la recharge court encore
        check(not g.st()['dashing'], "l'appui trop ancien ne devait pas être gardé")
        g.tick(20)                                      # S0 + 51 : recharge finie, aucun appui en attente
        s = g.st()
        check(s['dashCd'] == 0 and not s['dashing'], 'la recharge devait être finie sans dash fantôme : %s' % s)
        # tampon : après un dash, on appuie 4 pas avant la fin de la recharge
        g.at(CX, CY)
        g.tap('x', 1)                                   # pas S1 : nouveau dash
        g.tick(44)                                      # S1 + 45 : la recharge finit vers S1 + 48
        g.tap('x', 1)
        check(not g.st()['dashing'], 'trop tôt : pas encore de dash')
        g.tick(8)                                       # S1 + 53 : le dash gardé en mémoire est parti vers S1 + 49
        check(g.st()['dashing'], 'le dash gardé en mémoire devait partir dès que la recharge se termine')


@test
def dash_invulnerabilite(b):
    """Pendant le dash Marc esquive (réglable) ; après le dash, un coup fait de nouveau mal."""
    with G(b) as g:
        g.start(20)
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
        g.start(20)
        g.do('setTune', 'dashInvuln', 0)
        g.at(CX, CY)
        g.tap('x', 1)
        s = g.st()
        g.do('addProj', {'x': s['x'], 'y': s['y'], 'w': 6, 'h': 6})
        g.tick(1)
        check(g.st()['hp'] == 18, "sans invulnérabilité de dash, le coup doit porter : PV = %s" % g.st()['hp'])


@test
def dash_ne_traverse_rien(b):
    """À 600 px/s (le maximum du réglage), le dash s'arrête sur les murs et les piliers : aucune traversée."""
    with G(b) as g:
        g.start(1000)
        g.do('setTune', 'dashSpeed', 600)
        g.do('setTune', 'dashTime', 0.3)
        g.at(60, 80)
        g.hold('d', 1)
        g.tap('x', 25)
        s = g.st()
        check(s['x'] <= 84.01, 'le dash a traversé le pilier : x = %.2f' % s['x'])
        g.tick(60)
        g.at(CX, CY)
        g.hold('s', 1)
        g.tap('x', 25)
        check(g.st()['y'] <= 204.01, 'le dash a traversé le mur du bas : y = %.2f' % g.st()['y'])
        g.tick(60)
        g.at(300, CY)
        g.hold('d', 1)
        g.tap('x', 25)
        check(g.st()['x'] <= 372.01, 'le dash a traversé le mur de droite : x = %.2f' % g.st()['x'])


@test
def dash_clic_molette(b):
    """Le clic molette dasher comme la touche X."""
    with G(b) as g:
        g.start(1000)
        g.at(CX, CY)
        g.pg.mouse.move(400, 300)
        g.pg.mouse.down(button='middle')
        g.pg.mouse.up(button='middle')
        g.tick(15)
        near(g.st()['y'] - CY, -49.5, 0.01, 'dash au clic molette')


# ──────────────────────────────── manette et tactile ────────────────────────────────

PAD_JS = """() => {
  window.__pad = { id: 'fake', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0],
                   buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  navigator.getGamepads = () => [window.__pad];
}"""


@test
def manette(b):
    """Manette simulée : stick (avec zone morte et vitesse proportionnelle), croix, B = dash, Start = pause."""
    with G(b) as g:
        g.start(1000)
        g.pg.evaluate(PAD_JS)
        g.at(CX, CY)
        g.pg.evaluate('window.__pad.axes[0] = 1')
        g.tick(10)
        near(g.st()['x'] - CX, 20, 0.01, 'stick à fond à droite')
        g.pg.evaluate('window.__pad.axes[0] = 0.1')
        g.at(CX, CY); g.tick(10)
        near(g.st()['x'] - CX, 0, 0.001, 'zone morte du stick')
        g.pg.evaluate('window.__pad.axes[0] = 0.625')
        g.at(CX, CY); g.tick(10)
        near(g.st()['x'] - CX, 10, 0.01, 'stick à moitié penché')
        g.pg.evaluate('window.__pad.axes[0] = 0')
        g.pg.evaluate('window.__pad.buttons[13].pressed = true')
        g.at(CX, CY); g.tick(10)
        near(g.st()['y'] - CY, 20, 0.01, 'croix directionnelle (bas)')
        g.pg.evaluate('window.__pad.buttons[13].pressed = false')
        g.tick(1)
        g.pg.evaluate('window.__pad.buttons[1].pressed = true')                 # B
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
def tactile(b):
    """Téléphone en paysage : le bouton COMMENCER se touche, le stick flottant déplace Marc, le gros bouton DASH dashe."""
    with G(b, w=844, h=390, has_touch=True, is_mobile=True) as g:
        check(g.pg.evaluate("document.documentElement.classList.contains('touch')"), "les commandes tactiles devraient s'afficher")
        r = g.pg.locator('#btnStart').bounding_box()
        g.pg.touchscreen.tap(r['x'] + r['width'] / 2, r['y'] + r['height'] / 2)
        check(g.st()['scene'] == 'play', 'toucher COMMENCER devait lancer la partie')
        g.do('setHp', 1000)
        check(g.pg.is_visible('#btnDash'), 'le bouton DASH devrait être visible')
        cdp = g.ctx.new_cdp_session(g.pg)
        g.at(CX, CY)
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': 150, 'y': 250, 'id': 1}]})
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': 200, 'y': 250, 'id': 1}]})
        g.frames()
        g.tick(10)
        near(g.st()['x'] - CX, 20, 0.01, 'stick tactile à fond à droite')
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': 200, 'y': 211, 'id': 1}]})
        g.frames()
        g.at(CX, CY); g.tick(10)
        s = g.st()
        check(s['x'] - CX > 5 and s['y'] - CY < -1, 'stick tactile en diagonale haut-droite : (%.2f, %.2f)' % (s['x'] - CX, s['y'] - CY))
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        g.frames()
        g.at(CX, CY); g.tick(10)
        near(g.st()['x'] - CX, 0, 0.001, 'doigt levé : Marc doit s\'arrêter')
        d = g.pg.locator('#btnDash').bounding_box()
        g.pg.touchscreen.tap(d['x'] + d['width'] / 2, d['y'] + d['height'] / 2)
        g.tick(1)
        check(g.st()['dashing'], 'toucher DASH devait lancer le dash')


# ──────────────────────────────── le tireur et ses motifs ────────────────────────────────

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
        with G(b) as g:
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
                check(p0['vy'] == 0 and abs(p0['vx']) == 139, 'un balayage file à l\'horizontale')
    with G(b) as g:
        g.start(1000)
        g.do('setTune', 'pattern', 5)
        seen = g.pg.evaluate(KINDS_JS, 420)
        check(len(seen) >= 3, 'le motif MIXTE devait tirer plusieurs types : %s' % seen)


@test
def pression_du_refus(b):
    """La pression règle la vitesse : 0,55 + 0,0045 x pression (V5.5). À 0 : 55 % ; à 100 : 100 %."""
    for pressure, factor in ((0, 0.55), (100, 1.0)):
        with G(b) as g:
            g.start(1000)
            g.do('setTune', 'pattern', 1)
            g.do('setTune', 'pressure', pressure)
            r = g.pg.evaluate(FIRST_VOLLEY_JS)
            near(r['list'][0]['vy'], 160 * factor, 0.01, 'chute à pression %d' % pressure)
    with G(b) as g:                                     # la cadence suit aussi : plus de salves à pression forte
        counts = []
        for i, pressure in enumerate((0, 100)):
            if i == 0:
                g.start(1000)
            else:
                g.do('start')
                g.do('setHp', 1000)
            g.do('setTune', 'pattern', 1)
            g.do('setTune', 'pressure', pressure)
            counts.append(g.pg.evaluate(SPAWNS_JS, 120))
        check(counts[1] > counts[0] >= 2, 'la cadence doit augmenter avec la pression : %s salves en 2 s' % counts)


@test
def montee_par_niveau(b):
    """Un niveau par durée de motif ; vitesse = pression + niveau x 0,05 x (montée / 5) : à 5 %, règle de la V5.5 ; à 0 %, rien ne monte."""
    for ramp, want in ((5, 176.0), (10, 192.0), (0, 160.0)):
        with G(b) as g:
            g.start(1000)
            g.do('setTune', 'pattern', 1)
            g.do('setTune', 'ramp', ramp)
            g.tick(750)                                  # 12,5 s avec 6 s par motif : niveau d'indice 2 (affiché NIV 3)
            check(g.st()['lv'] == 2, "niveau d'indice 2 attendu, obtenu %s" % g.st()['lv'])
            g.do('clearProj')
            r = g.pg.evaluate(FIRST_VOLLEY_JS)
            near(r['list'][0]['vy'], want, 0.01, "vitesse d'une chute avec montée %d %%" % ramp)


@test
def rotation_automatique(b):
    """En mode AUTO les 5 motifs défilent dans l'ordre, un toutes les `phase` secondes ; un motif verrouillé ne bouge pas."""
    with G(b) as g:
        g.start(1000)
        g.do('setTune', 'phase', 2)
        check(g.st()['pt'] == 0, 'on commence par la chute')
        g.tick(125)
        check(g.st()['pt'] == 1, 'après 2 s : motif 2, obtenu %s' % g.st()['pt'])
        g.tick(125)
        check(g.st()['pt'] == 2, 'après 4 s : motif 3')
        g.tick(125 * 3)
        s = g.st()
        check(s['rd'] >= 5 and s['pt'] == s['rd'] % 5, 'les motifs doivent boucler : %s' % {k: s[k] for k in ('rd', 'pt')})
    with G(b) as g:
        g.start(1000)
        g.do('setTune', 'pattern', 3)
        g.tick(1000)
        check(g.st()['pt'] == 2, 'un motif verrouillé ne doit pas changer')


# ──────────────────────────────── dégâts, mort, pause ────────────────────────────────

@test
def degats_et_invulnerabilite(b):
    """Un coup = 2 PV (V5.5), puis 1,2 s d'invulnérabilité ; la zone de contact fait 6 x 6."""
    with G(b) as g:
        g.start(20)
        s = g.st()
        g.do('addProj', {'x': s['x'], 'y': s['y'], 'w': 6, 'h': 6})
        g.tick(1)
        s = g.st()
        check(s['hp'] == 18, 'un coup doit faire 2 PV : PV = %s' % s['hp'])
        near(s['inv'], 1.2, 0.001, "invulnérabilité juste après le coup")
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
        g.start(20)
        s = g.st()
        g.do('addProj', {'x': s['x'] + 6.5, 'y': s['y'], 'w': 6, 'h': 6})
        g.tick(1)
        check(g.st()['hp'] == 20, 'à 6,5 px, pas de contact')
        g.do('clearProj')
        g.do('addProj', {'x': s['x'] + 5.5, 'y': s['y'], 'w': 6, 'h': 6})
        g.tick(1)
        check(g.st()['hp'] == 18, 'à 5,5 px, contact')


@test
def mort_et_recommencer(b):
    """À 0 PV : GAME OVER (textes de la V5.5), record gardé, un appui trop rapide ne relance pas, puis n'importe quelle touche relance."""
    with G(b) as g:
        g.start(2)
        s = g.st()
        g.do('addProj', {'x': s['x'], 'y': s['y'], 'w': 6, 'h': 6})
        g.tick(1)
        check(g.st()['scene'] == 'dead', 'la scène devait être « dead »')
        check(g.pg.is_visible('#ovDead'), "l'écran GAME OVER devait s'afficher")
        txt = g.pg.inner_text('#ovDead')
        check('GAME OVER' in txt and "Le Refus ne t'a pas frappé plus fort." in txt, 'texte GAME OVER : ' + txt[:80])
        check('TEMPS' in g.pg.inner_text('#deadStats'), 'le temps de survie devait être affiché')
        check(g.pg.evaluate("Number(localStorage.getItem('cps_v6_best')) > 0"), 'le meilleur temps devait être gardé')
        g.tap('a', 10)
        check(g.st()['scene'] == 'dead', 'un appui à 0,17 s ne doit pas relancer (garde de 0,7 s)')
        g.tick(40)
        g.tap('a', 1)
        s = g.st()
        check(s['scene'] == 'play' and s['hp'] == 20 and s['t'] < 0.1, 'une touche après la garde relance : %s' % {k: s[k] for k in ('scene', 'hp', 't')})
        g.do('setHp', 2)
        s = g.st()
        g.do('addProj', {'x': s['x'], 'y': s['y'], 'w': 6, 'h': 6})
        g.tick(1)
        check(g.st()['scene'] == 'dead', 'deuxième mort')
        g.pg.click('#btnRestart')
        check(g.st()['scene'] == 'play', 'le bouton RECOMMENCER relance')


@test
def pause_et_perte_de_focus(b):
    """P et Échap mettent en pause et reprennent ; le temps et les projectiles s'arrêtent ; fenêtre inactive = pause."""
    with G(b) as g:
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
        check(g.st()['scene'] == 'pause', "un onglet caché doit mettre en pause")


# ──────────────────────────────── réglages ────────────────────────────────

@test
def reglages_en_direct_et_memoire(b):
    """F2 ouvre le panneau (le jeu s'arrête derrière), les curseurs changent le jeu tout de suite, la valeur survit au rechargement."""
    with G(b, permissions=['clipboard-read', 'clipboard-write']) as g:
        g.start(1000)
        g.tap('F2', 1)
        s = g.st()
        check(s['panelOpen'] and s['scene'] == 'pause' and g.pg.is_visible('#panel'), 'F2 devait ouvrir le panneau')
        check(g.pg.locator('#rows .row').count() == 9, 'le panneau devait avoir 9 réglages')
        check(g.pg.evaluate('[...document.querySelectorAll("#rows input")].every(i => i.labels.length === 1)'), 'chaque réglage doit avoir une étiquette')
        g.pg.evaluate("() => { const i = document.getElementById('rg_walk'); i.value = 200; i.dispatchEvent(new Event('input', { bubbles: true })); }")
        check(g.st()['tune']['walk'] == 200, 'le curseur devait changer la vitesse')
        check(g.pg.inner_text('#ou_walk') == '200 px/s', 'valeur affichée : ' + g.pg.inner_text('#ou_walk'))
        g.pg.evaluate("() => { const i = document.getElementById('rg_dashInvuln'); i.checked = false; i.dispatchEvent(new Event('change', { bubbles: true })); }")
        check(g.st()['tune']['dashInvuln'] == 0, "la case d'invulnérabilité devait se décocher")
        g.pg.click('#btnCopy')
        g.pg.wait_for_function("document.getElementById('copyMsg').textContent !== ''")
        check(g.pg.inner_text('#copyMsg') in ('COPIÉ.', 'SÉLECTIONNE LE TEXTE CI-DESSOUS ET COPIE-LE.'), 'message de copie : ' + g.pg.inner_text('#copyMsg'))
        try:
            clip = g.pg.evaluate('navigator.clipboard.readText()')
            check('VITESSE DE MARCHE : 200 px/s' in clip and '"walk":200' in clip, 'contenu copié : ' + clip[:120])
        except Check:
            raise
        except Exception as e:                           # lecture du presse-papiers parfois refusée sans interface
            print('      (lecture du presse-papiers non vérifiée : %s)' % str(e)[:60])
        g.tap('Escape', 1)
        check(not g.st()['panelOpen'] and g.st()['scene'] == 'pause', 'Échap devait fermer le panneau et laisser la pause')
        g.tap('Escape', 1)
        check(g.st()['scene'] == 'play', 'Échap devait reprendre la partie')
        g.at(CX, CY); g.hold('d', 10)
        near(g.st()['x'] - CX, 200 / 60 * 10, 0.01, 'la nouvelle vitesse doit s\'appliquer tout de suite')
        g.pg.reload()
        g.pg.wait_for_function('window.__cps !== undefined')
        check(g.st()['tune']['walk'] == 200 and g.st()['tune']['dashInvuln'] == 0, 'les réglages doivent survivre au rechargement')
        g.tap('F2', 1)
        g.pg.click('#btnReset')
        check(g.st()['tune']['walk'] == 120 and g.st()['tune']['dashInvuln'] == 1, "VALEURS D'ORIGINE doit tout remettre")
        g.pg.evaluate("localStorage.setItem('cps_v6_tune', '{\"walk\": 99999, \"pressure\": \"abc\", \"zzz\": 1}')")
        g.pg.reload()
        g.pg.wait_for_function('window.__cps !== undefined')
        t = g.st()['tune']
        check(t['walk'] == 240 and t['pressure'] == 100 and 'zzz' not in t, 'valeurs hors limites ou illisibles : %s' % t)


@test
def son_coupe_memorise(b):
    """M coupe le son et s'en souvient."""
    with G(b) as g:
        g.tap('m', 1)
        check(g.st()['muted'] and g.pg.evaluate("localStorage.getItem('cps_v6_mute')") == '1', 'M devait couper le son')
        g.pg.reload()
        g.pg.wait_for_function('window.__cps !== undefined')
        check(g.st()['muted'], 'le son coupé doit être retenu')


# ──────────────────────────────── reproductibilité ────────────────────────────────

@test
def determinisme(b):
    """Même graine = même partie, au pixel près ; une autre graine donne une autre partie."""
    runs = {}
    for name, seed in (('a', 7), ('b', 7), ('c', 8)):
        with G(b, query='test&seed=%d' % seed) as g:
            g.start(1000)
            g.tick(500)
            runs[name] = json.dumps([g.st(), g.projs()], sort_keys=True)
    check(runs['a'] == runs['b'], 'deux parties de même graine diffèrent')
    check(runs['a'] != runs['c'], 'deux graines différentes donnent la même partie')


# ──────────────────────────────── écrans et captures ────────────────────────────────

SCREENS = [
    ('1920x1080', 1920, 1080, 1, {}),
    ('1366x768', 1366, 768, 1, {}),
    ('1536x864_dpr1.25', 1536, 864, 1.25, {}),
    ('844x390_tel_paysage', 844, 390, 3, {'has_touch': True, 'is_mobile': True}),
    ('390x844_tel_portrait', 390, 844, 3, {'has_touch': True, 'is_mobile': True}),
]


@test
def ecrans_et_captures(b):
    """Le jeu tient dans chaque format (16:9, sans défilement, pixels nets), et les captures sont écrites dans tests/out/."""
    for name, w, h, dpr, extra in SCREENS:
        with G(b, w=w, h=h, device_scale_factor=dpr, **extra) as g:
            g.pg.screenshot(path=str(OUT / ('ecran_%s_0_debut.png' % name)))
            if extra.get('has_touch'):
                r = g.pg.locator('#btnStart').bounding_box()
                g.pg.touchscreen.tap(r['x'] + r['width'] / 2, r['y'] + r['height'] / 2)
            else:
                g.start()
            g.do('setHp', 14)
            g.do('seedSpawner', 11)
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
    with G(b) as g:                                      # panneau et fin de partie sur un grand écran
        g.start(1000)
        g.tick(30)
        g.tap('F2', 1)
        g.pg.screenshot(path=str(OUT / 'ecran_panneau.png'))
        g.tap('Escape', 1)
        g.tap('Escape', 1)
        g.do('setHp', 2)
        s = g.st()
        g.do('addProj', {'x': s['x'], 'y': s['y'], 'w': 6, 'h': 6})
        g.tick(1)
        g.pg.screenshot(path=str(OUT / 'ecran_fin.png'))
    with G(b, w=390, h=844, has_touch=True, is_mobile=True) as g:
        check(g.pg.is_visible('#rotate'), "en portrait sur téléphone, l'invite à tourner l'appareil doit s'afficher")


def main():
    if not HTML.is_file():
        print('Fichier introuvable : %s (lance d\'abord python3 outils/build.py)' % HTML)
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
                print('  OK     %-34s %5.1f s   %s' % (fn.__name__, time.time() - t0, (fn.__doc__ or '').strip().split('\n')[0][:70]))
            except Exception as e:                       # noqa: BLE001 : on veut tout rapporter
                fails += 1
                print('  ÉCHEC  %-34s %5.1f s' % (fn.__name__, time.time() - t0))
                print('         ' + ('%s' % e).replace('\n', '\n         '))
        browser.close()
    print('\n%d test(s), %d échec(s)  —  %s (%.1f Ko)' % (ran, fails, HTML.name, HTML.stat().st_size / 1024))
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(main())
