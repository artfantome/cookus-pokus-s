# Ce qui se voit sans changer le jeu (src/view.js) : secousses, flash, particules, textes flottants, messages.
# Le hasard d'ici ne sert qu'au dessin : il n'entre jamais dans la simulation, qui a sa propre graine.
extends RefCounted

const MAX_PARTS := 220
var shake := 0.0
var flash := 0.0
var flash_col := Color("#ff3b1f")
var toasts: Array = []
var parts: Array = []
var floats: Array = []
var freeze := 0
var end_t := 0.0
var seen: Dictionary = {}
var rm := false            # mouvement réduit
var rng := RandomNumberGenerator.new()

func reset() -> void:
	shake = 0.0
	flash = 0.0
	freeze = 0
	end_t = 0.0
	seen = {}
	toasts.clear()
	parts.clear()
	floats.clear()

# Un message court au milieu de l'écran. Un même texte n'apparaît pas deux fois ; trois messages au plus.
func push_toast(s: String, col: Color = Color("#ffcf30"), life: float = 2.6) -> void:
	for o in toasts:
		if o["s"] == s:
			o["t"] = maxf(o["t"], life)
			return
	toasts.append({"s": s, "col": col, "t": life, "life": life})
	while toasts.size() > 3:
		toasts.pop_front()

func float_text(x: float, y: float, s: String, col: Color, life: float = 0.9) -> void:
	floats.append({"x": x, "y": y, "s": s, "col": col, "t": life, "life": life})
	if floats.size() > 24:
		floats.pop_front()

func burst(x: float, y: float, col: Color, n: int, speed: float = 70.0, life: float = 0.5, grav: float = 0.0) -> void:
	for i in range(n):
		var a := rng.randf() * TAU
		var s := speed * (0.35 + rng.randf() * 0.65)
		parts.append({"x": x, "y": y, "vx": cos(a) * s, "vy": sin(a) * s, "t": life * (0.6 + rng.randf() * 0.4), "life": life, "col": col, "grav": grav, "sz": 2 if rng.randf() < 0.3 else 1})
	if parts.size() > MAX_PARTS:
		parts = parts.slice(parts.size() - MAX_PARTS)

func step_toasts(dt: float) -> void:
	for i in range(toasts.size() - 1, -1, -1):
		toasts[i]["t"] -= dt
		if toasts[i]["t"] <= 0.0:
			toasts.remove_at(i)

func step(dt: float) -> void:
	shake = maxf(0.0, shake - dt)
	flash = maxf(0.0, flash - dt)
	step_toasts(dt)
	for i in range(floats.size() - 1, -1, -1):
		var f: Dictionary = floats[i]
		f["t"] -= dt
		f["y"] -= 16.0 * dt
		if f["t"] <= 0.0:
			floats.remove_at(i)
	for i in range(parts.size() - 1, -1, -1):
		var q: Dictionary = parts[i]
		q["t"] -= dt
		if q["t"] <= 0.0:
			parts.remove_at(i)
			continue
		q["vy"] += q["grav"] * dt
		q["x"] += q["vx"] * dt
		q["y"] += q["vy"] * dt
		q["vx"] *= 1.0 - minf(1.0, 2.2 * dt)
		q["vy"] *= 1.0 - minf(1.0, 2.2 * dt)
