# Dessin sur 384 x 216 (src/render.js). Formes provisoires : rectangles, aucune image ; palette de la V5.5.
# Mise en page (tuiles de 8 px) : ligne 0 = mur du haut ; 1 à 23 = terrain ; 24 à 26 = mur du bas qui porte le HUD.
extends RefCounted
const C = preload("res://scripts/sim/cfg.gd")
const E = preload("res://scripts/sim/enemies.gd")
const G = preload("res://scripts/sim/game.gd")
const M = preload("res://scripts/sim/magic.gd")
const K = preload("res://scripts/jeu/palette.gd")

const CELL_X0 := 98
const CELL_W := 36
const CELL_GAP := 2
const CELL_Y := 194
const CELL_H := 20

static func rd(x: float) -> float:
	return floorf(x + 0.5)

static func r(c: CanvasItem, x: float, y: float, w: float, h: float, col: Color) -> void:
	c.draw_rect(Rect2(x, y, w, h), col, true)

# ── texte : police à chasse fixe de 8 px ; ▶ et ■ ne sont pas dans la police, on les dessine ──
static func text(c: CanvasItem, font: Font, s: String, x: float, y: float, col: Color, align: String = "left") -> void:
	var w := s.length() * 8
	var x0 := rd(x)
	if align == "right":
		x0 -= w
	elif align == "center":
		x0 -= rd(w / 2.0)
	var y0 := rd(y)
	for i in range(s.length()):
		var ch := s[i]
		var cx := x0 + i * 8
		if ch == "▶":
			for k in range(4):
				r(c, cx + 1 + k, y0 + 1 + k, 1, 7 - 2 * k, col)
		elif ch == "■":
			r(c, cx + 1, y0 + 1, 6, 6, col)
		elif ch == "─":
			r(c, cx, y0 + 3, 8, 2, col)
		elif ch != " ":
			c.draw_string(font, Vector2(cx, y0 + 8), ch, HORIZONTAL_ALIGNMENT_LEFT, -1, 8, col)

# Texte sur bandeau sombre, centré en x et gardé dans l'écran.
static func label(c: CanvasItem, font: Font, s: String, cx: float, y: float, col: Color) -> void:
	var w := s.length() * 8 + 4
	var x := maxf(2.0, minf(C.W - 2.0 - w, rd(cx - w / 2.0)))
	r(c, x, rd(y) - 2, w, 11, K.SHADE)
	text(c, font, s, x + 2, y, col)

static func bar(c: CanvasItem, x: float, y: float, w: float, h: float, frac: float, col: Color) -> void:
	r(c, x - 1, y - 1, w + 2, h + 2, K.INK)
	r(c, x, y, w, h, K.TRACK)
	r(c, x, y, rd(w * clampf(frac, 0.0, 1.0)), h, col)

# Anneau en pixels : `frac` de tour à partir du haut, dans le sens des aiguilles.
static func ring(c: CanvasItem, cx: float, cy: float, rad: float, frac: float, col: Color) -> void:
	var n := maxi(12, int(ceilf(rad * 6.2832 * 0.95)))
	var stop := int(floorf(n * clampf(frac, 0.0, 1.0)))
	for i in range(stop):
		var a := -PI / 2.0 + float(i) / n * PI * 2.0
		r(c, rd(cx + cos(a) * rad), rd(cy + sin(a) * rad), 1, 1, col)

static func dots(c: CanvasItem, x0: float, y0: float, x1: float, y1: float, step: float, phase: float, col: Color) -> void:
	var dx := x1 - x0
	var dy := y1 - y0
	var l := sqrt(dx * dx + dy * dy)
	if l == 0.0:
		l = 1.0
	var s := fposmod(phase, step)
	while s < l:
		r(c, rd(x0 + dx / l * s), rd(y0 + dy / l * s), 1, 1, col)
		s += step

static func bracket(c: CanvasItem, x: float, y: float, rad: float, col: Color) -> void:
	var l := 4.0
	r(c, x - rad, y - rad, l, 1, col)
	r(c, x - rad, y - rad, 1, l, col)
	r(c, x + rad - l, y - rad, l, 1, col)
	r(c, x + rad - 1, y - rad, 1, l, col)
	r(c, x - rad, y + rad - 1, l, 1, col)
	r(c, x - rad, y + rad - l, 1, l, col)
	r(c, x + rad - l, y + rad - 1, l, 1, col)
	r(c, x + rad - 1, y + rad - l, 1, l, col)

static func arrow_up(c: CanvasItem, cx: float, cy: float, col: Color) -> void:
	for k in range(4):
		r(c, cx - k, cy + k, k * 2 + 1, 1, col)
	r(c, cx - 1, cy + 4, 3, 3, col)

# Sol, grille et murs : dessinés une fois par salle dans une image (comme le calque du web).
static func static_layer(room: Dictionary) -> ImageTexture:
	var img := Image.create(int(C.W), int(C.H), false, Image.FORMAT_RGBA8)
	img.fill(K.FLOOR)
	var w: int = room["w"]
	var h: int = room["h"]
	var t := int(C.T)
	for i in range(1, w):
		img.fill_rect(Rect2i(i * t, 0, 1, int(C.H)), K.GRID)
	for j in range(1, h):
		img.fill_rect(Rect2i(0, j * t, int(C.W), 1), K.GRID)
	var solid: PackedByteArray = room["solid"]
	var s := func(i: int, j: int) -> int:
		return 1 if (i < 0 or j < 0 or i >= w or j >= h) else solid[j * w + i]
	for j in range(h):
		for i in range(w):
			if solid[j * w + i] == 0:
				continue
			img.fill_rect(Rect2i(i * t, j * t, t, t), K.WALL)
			if s.call(i, j - 1) == 0:
				img.fill_rect(Rect2i(i * t, j * t, t, 1), K.WALL_HI)
			if s.call(i - 1, j) == 0:
				img.fill_rect(Rect2i(i * t, j * t, 1, t), K.WALL_HI)
			if s.call(i, j + 1) == 0:
				img.fill_rect(Rect2i(i * t, j * t + t - 1, t, 1), K.EDGE)
			if s.call(i + 1, j) == 0:
				img.fill_rect(Rect2i(i * t + t - 1, j * t, 1, t), K.EDGE)
	return ImageTexture.create_from_image(img)

static func boss(c: CanvasItem, b: Dictionary, now: float) -> void:
	var rad := 9 + int(rd(sin(now * 3.0) * 1.5))
	var cx := rd(b["x"])
	var cy := rd(b["y"])
	var col: Color = K.WHITE if b["flash"] > 0.0 else K.RED
	for k in range(-rad, rad + 1):
		var w := rad - absi(k)
		r(c, cx - w, cy + k, w * 2 + 1, 1, col)
	r(c, cx - 2, cy - 2, 4, 4, K.GOLD)

static func emitter(c: CanvasItem, e: Dictionary, p: Dictionary, now: float) -> void:
	var x := rd(e["x"])
	var y := rd(e["y"])
	if e["state"] == "dead":
		var d := Color("#4a4560")
		r(c, x - 5, y + 2, 3, 2, d)
		r(c, x + 1, y - 3, 3, 3, d)
		r(c, x - 2, y - 1, 2, 2, d)
		r(c, x + 3, y + 3, 2, 2, d)
		return
	if e["state"] == "calm":
		var rad := 6 + int(rd(sin(now * 2.0 + e["x"])))
		r(c, x - rad, y - rad, rad * 2, 1, K.CALM)
		r(c, x - rad, y + rad - 1, rad * 2, 1, K.CALM)
		r(c, x - rad, y - rad, 1, rad * 2, K.CALM)
		r(c, x + rad - 1, y - rad, 1, rad * 2, K.CALM)
		r(c, x - 2, y - 2, 4, 4, K.BG)
		return
	var col: Color = K.TEAL if e["k"] == "ligne" else K.PINK
	var warn: bool = (e["n"] > 0 or e["cd"] < 0.4) and int(now * 16.0) % 2 == 0
	var body: Color = K.WHITE if e["flash"] > 0.0 else K.INK
	if e["k"] == "ligne":
		r(c, x - 7, y - 7, 14, 14, body)
		r(c, x - 6, y - 6, 12, 12, K.BG)
	else:
		r(c, x - 5, y - 7, 10, 14, body)
		r(c, x - 7, y - 5, 14, 10, body)
		r(c, x - 4, y - 6, 8, 12, K.BG)
		r(c, x - 6, y - 4, 12, 8, K.BG)
	r(c, x - 3, y - 3, 6, 6, K.WHITE if (e["flash"] > 0.0 or warn) else col)
	if e["k"] == "ligne":
		var dx: float = p["x"] - e["x"]
		var dy: float = p["y"] - e["y"]
		var l := sqrt(dx * dx + dy * dy)
		if l == 0.0:
			l = 1.0
		r(c, rd(x + dx / l * 10) - 1, rd(y + dy / l * 10) - 1, 2, 2, col)
	else:
		var pc: Color = K.WHITE if warn else col
		for i in range(12):
			var a: float = float(i) / 12.0 * PI * 2.0 + e["spin"]
			r(c, rd(x + cos(a) * 11), rd(y + sin(a) * 11), 1, 1, pc)
	for i in range(mini(int(e["hp"]), C.EM_HP)):
		r(c, x - 4 + i * 3, y - 12, 2, 2, K.GOLD)
	if e["calm"] > 0.0:
		ring(c, x, y, 12, e["calm"], K.CALM)

static func projectiles(c: CanvasItem, list: Array) -> void:
	for b in list:
		var col := Color(b["c"])
		var x := rd(b["x"])
		var y := rd(b["y"])
		if b.has("X"):
			for k in range(-5, 4, 2):
				r(c, x + k, y + k, 2, 2, col)
				r(c, x + k, y - k - 2, 2, 2, col)
		else:
			r(c, x - (int(b["w"]) >> 1), y - (int(b["h"]) >> 1), b["w"], b["h"], col)

static func shots(c: CanvasItem, list: Array) -> void:
	for s in list:
		var x := rd(s["x"])
		var y := rd(s["y"])
		var h := C.SHOT_HALF
		r(c, x - h, y - h, h * 2, h * 2, K.GOLD)
		r(c, x - 1, y - 1, 2, 2, K.WHITE)

# Marc : anneau de corps 10 x 10, carré doré 6 x 6 = zone qui reçoit les coups, point rouge = direction regardée.
static func player(c: CanvasItem, p: Dictionary, now: float, reduced: bool) -> void:
	var tr: Array = p["trail"]
	for i in range(tr.size()):
		var col := K.GOLD
		col.a = 0.12 + 0.1 * i
		r(c, rd(tr[i][0]) - 5, rd(tr[i][1]) - 5, 10, 10, col)
	var alpha := 1.0
	if p["inv"] > 0.0 and not p["dashing"]:
		if reduced:
			alpha = 0.5
		elif int(now * 14.0) % 2 == 0:
			return
	var x := rd(p["x"])
	var y := rd(p["y"])
	var ink := K.INK
	ink.a = alpha
	var gold := K.GOLD
	gold.a = alpha
	r(c, x - 5, y - 5, 10, 10, ink)
	r(c, x - 4, y - 4, 8, 8, K.BG)
	r(c, x - 3, y - 3, 6, 6, gold)
	if p["singing"]:
		r(c, x - 1, y, 2, 1 + (int(now * 10.0) % 2), K.BG)
	else:
		r(c, rd(x + p["fx"] * 7) - 1, rd(p["fy"] * 7 + y) - 1, 2, 2, K.RED)

static func song(c: CanvasItem, font: Font, g: Dictionary, now: float) -> void:
	var p: Dictionary = g["p"]
	if not p["singing"]:
		return
	var col := K.acc_color(p["acc"])
	var tgt = G.target_of(g)
	var x := rd(p["x"])
	var y := rd(p["y"])
	var prog := minf(1.0, p["singT"] / g["tune"]["singTime"])
	ring(c, x, y, 11, prog, col)
	var pulse := K.INK
	pulse.a = 0.25
	ring(c, x, y, 7.0 + fmod(now * 22.0, 12.0), 1.0, pulse)
	if tgt != null and p["acc"] > 0.0:
		dots(c, x, y, tgt["x"], tgt["y"], 6.0, now * 40.0, col)
	label(c, font, M.chants()["chants"][p["chant"]]["name"], p["x"], p["y"] - 26, col)

static func exit_arrow(c: CanvasItem, room: Dictionary, resolved: bool, now: float) -> void:
	var e = room["exit"]
	if e == null:
		return
	var cx: float = e["x"] + e["w"] / 2.0
	var by: float = rd(sin(now * 5.0) * 1.5) if resolved else 0.0
	arrow_up(c, rd(cx), 11 + by, K.GOLD if resolved else K.DIM)

static func fragments(c: CanvasItem, list: Array, now: float) -> void:
	for f in list:
		if f["got"]:
			continue
		var x := rd(f["x"])
		var y := rd(f["y"] + sin(now * 3.0 + f["x"]) * 1.2)
		for k in range(-3, 4):
			var w := 3 - absi(k)
			r(c, x - w, y + k, w * 2 + 1, 1, K.GOLD)
		r(c, x, y - 1, 1, 2, K.WHITE)

static func particles(c: CanvasItem, font: Font, v) -> void:
	for q in v.parts:
		var col: Color = q["col"]
		col.a = clampf(q["t"] / (q["life"] * 0.5), 0.0, 1.0)
		r(c, rd(q["x"]), rd(q["y"]), q["sz"], q["sz"], col)
	for f in v.floats:
		var a := clampf(f["t"] / (f["life"] * 0.5), 0.0, 1.0)
		var sh := K.SHADE
		sh.a *= a
		var s: String = f["s"]
		r(c, rd(f["x"] - s.length() * 4 - 1), rd(f["y"] - 2), s.length() * 8 + 2, 10, sh)
		var col: Color = f["col"]
		col.a = a
		text(c, font, s, f["x"], f["y"], col, "center")

static func chants(c: CanvasItem, font: Font, g: Dictionary) -> void:
	var p: Dictionary = g["p"]
	var tgt = G.target_of(g)
	var list: Array = M.chants()["chants"]
	for i in range(list.size()):
		var x := CELL_X0 + i * (CELL_W + CELL_GAP)
		var y := CELL_Y
		var sel: bool = i == p["chant"]
		var a: float = M.accord_of(float(list[i]["arc"]), tgt["arc"], g["tune"]["accordRange"]) if tgt != null else 0.0
		r(c, x, y, CELL_W, CELL_H, K.GOLD if sel else K.DIM)
		var o := 2 if sel else 1
		r(c, x + o, y + o, CELL_W - 2 * o, CELL_H - 2 * o, K.BG)
		text(c, font, str(i + 1), x + 5, y + 4, K.GOLD if sel else K.INK)
		text(c, font, M.fmt_arc(int(list[i]["arc"])), x + 17, y + 4, K.INK if sel else K.DIM)
		r(c, x + 4, y + 13, CELL_W - 8, 3, K.TRACK)
		r(c, x + 4, y + 13, rd((CELL_W - 8) * a), 3, K.acc_color(a))
		if sel and p["singing"]:
			r(c, x + 4, y + 17, rd((CELL_W - 8) * minf(1.0, p["singT"] / g["tune"]["singTime"])), 1, K.WHITE)

static func hud(c: CanvasItem, font: Font, g: Dictionary, v, now: float) -> void:
	var p: Dictionary = g["p"]
	var tune: Dictionary = g["tune"]
	var n: Dictionary = g["n"]
	var head: String
	if g["boss"] != null:
		head = "REFUS · PHASE %d/%d" % [int(g["boss"]["phase"]) + 1, C.PHASES]
	else:
		head = "%s/%d · FRAG %d" % [g["room"]["name"], g["rooms"].size(), n["frags"]]
	text(c, font, head, 8, 1, K.INK)
	text(c, font, "NIV %d · %s" % [int(g["lvl"]) + 1, M.fmt_time(g["t"])], 288, 1, K.DIM, "right")
	var hpf: float = p["hp"] / C.HP_MAX
	var low: bool = hpf <= 0.3 and not v.rm and int(now * 4.0) % 2 == 0
	text(c, font, "MARC", 6, 195, K.INK)
	bar(c, 41, 196, 48, 6, hpf, K.INK if low else (K.GRN if hpf > 0.5 else (K.GOLD if hpf > 0.25 else K.RED)))
	text(c, font, "DASH", 6, 206, K.DIM)
	var ready: bool = p["dashCd"] <= 0.0
	bar(c, 41, 207, 48, 5, 1.0 if ready else 1.0 - p["dashCd"] / maxf(0.01, tune["dashRecharge"]), K.GOLD if ready else K.DIM)
	chants(c, font, g)
	var refus: float = tune["pressure"] if tune["pressure"] > 0.0 else g["refus"]
	text(c, font, "REFUS", 292, 195, K.INK)
	text(c, font, str(int(rd(refus))), 378, 195, K.ORG if tune["pressure"] > 0.0 else K.GOLD, "right")
	bar(c, 293, 207, 84, 5, refus / C.REFUS_MAX, K.RED)
	for k in range(1, C.PHASES):
		r(c, 293 + rd(84.0 * k / C.PHASES) - 1, 207, 1, 5, K.BG)
	if g["boss"] != null:
		var ph := G.phase_of(g["refus"])
		var x0 := 293 + rd(84.0 * (C.PHASES - 1 - ph) / C.PHASES)
		var x1 := 293 + rd(84.0 * (C.PHASES - ph) / C.PHASES)
		r(c, x0, 213, x1 - x0, 2, K.WHITE)

static func toasts(c: CanvasItem, font: Font, v) -> void:
	var y := 84.0
	for t in v.toasts:
		var col: Color = t["col"]
		col.a = clampf(t["t"] / 0.5, 0.0, 1.0)
		label(c, font, t["s"], C.W / 2.0, y, col)
		y += 13

# La scène de jeu entière. `layer` : calque statique de la salle.
static func scene(c: CanvasItem, font: Font, g: Dictionary, v, now: float, layer: Texture2D) -> void:
	r(c, 0, 0, C.W, C.H, K.BG)
	var off := Vector2.ZERO
	if v.shake > 0.0 and not v.rm:
		off = Vector2(v.rng.randi_range(-2, 2), v.rng.randi_range(-2, 2))
	c.draw_set_transform(off, 0.0, Vector2.ONE)
	c.draw_texture(layer, Vector2.ZERO)
	exit_arrow(c, g["room"], g["resolved"], now)
	fragments(c, g["frag"], now)
	for e in g["em"]:
		emitter(c, e, g["p"], now)
	if g["boss"] != null:
		boss(c, g["boss"], now)
	shots(c, g["shots"])
	projectiles(c, g["proj"])
	var tgt = G.target_of(g)
	if tgt != null and g["over"] == null:
		var a: float = M.accord_of(float(M.CHANT_ARCS[g["p"]["chant"]]), tgt["arc"], g["tune"]["accordRange"])
		bracket(c, rd(tgt["x"]), rd(tgt["y"]), 13 if g["boss"] != null else 10, K.acc_color(a))
		label(c, font, "ARC %s · %s HZ" % [M.fmt_arc(int(tgt["arc"])), M.fmt_hz(M.hz_of(tgt["arc"]))], tgt["x"], tgt["y"] + (15 if g["boss"] != null else 13), K.DIM)
	for e in g["em"]:
		if e["state"] == "on" and e != tgt:
			text(c, font, M.fmt_arc(int(e["arc"])), e["x"], e["y"] + 10, K.DIM, "center")
	song(c, font, g, now)
	player(c, g["p"], now, v.rm)
	particles(c, font, v)
	c.draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
	if v.flash > 0.0 and not v.rm:
		var fc: Color = v.flash_col
		fc.a = minf(0.3, v.flash * 1.2)
		r(c, 0, 0, C.W, C.PLAY_B, fc)
	hud(c, font, g, v, now)
	toasts(c, font, v)
