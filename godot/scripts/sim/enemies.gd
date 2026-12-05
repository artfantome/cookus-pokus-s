# Les adversaires (src/enemies.js) : le tireur du Refus (5 motifs) et les émetteurs des salles.
extends RefCounted
const C = preload("res://scripts/sim/cfg.gd")
const W = preload("res://scripts/sim/world.gd")
const J = preload("res://scripts/sim/mathjs.gd")
const Rng = preload("res://scripts/sim/rng.gd")

const PATTERN_NAMES := ["CHUTE", "REMONTÉE", "BALAYAGE", "COURONNE", "MIXTE"]
const CADENCE := [0.24, 0.26, 0.4, 0.9, 0.3]
const SHOOTER_X := C.W / 2.0
const SHOOTER_Y := 30.0
const RAMP_CAP := 40

static func pressure_factor(refus: float) -> float:
	return 0.55 + maxf(0.0, minf(100.0, refus)) * 0.0045

static func level_at(age: float, phase: float) -> int:
	return mini(RAMP_CAP, int(floorf(age / phase)))

static func difficulty(pr: float, level: int, ramp: float) -> Dictionary:
	var k := ramp / 5.0
	return {"speed": pr + level * 0.05 * k, "rate": pr + level * 0.06 * k}

static func make_spawner(rng: Rng) -> Dictionary:
	return {"rng": rng, "pt": 0, "t": 0.0, "sp": 0.5}

static func _spawn_one(s: Dictionary, ty: int, sd: float, out: Array) -> void:
	var R: Rng = s["rng"]
	if ty == 0:
		var x := 8.0 + R.next() * (C.W - 16.0)
		out.append({"x": x, "y": 8.0, "vx": 0.0, "vy": 160.0 * sd, "w": 5.0, "h": 15.0, "c": "#1fd6c1", "k": "chute"})
	if ty == 1:
		var x := 8.0 + R.next() * (C.W - 16.0)
		out.append({"x": x, "y": C.PLAY_B - 4.0, "vx": 0.0, "vy": -150.0 * sd, "w": 5.0, "h": 19.0, "c": "#ede7ff", "k": "remontee"})
	if ty == 2:
		var left := R.next() < 0.5
		var y := 24.0 + R.next() * (C.H - 72.0)
		out.append({"x": 8.0 if left else C.W - 8.0, "y": y, "vx": (1.0 if left else -1.0) * 139.0 * sd, "vy": 0.0, "w": 12.0, "h": 12.0, "c": "#ffffff", "k": "balayage", "X": true})
	if ty == 3:
		for i in range(12):
			var a: float = float(i) / 12.0 * PI * 2.0 + s["t"]
			out.append({"x": SHOOTER_X, "y": SHOOTER_Y, "vx": cos(a) * 91.0 * sd, "vy": sin(a) * 91.0 * sd, "w": 6.0, "h": 6.0, "c": "#ff7ac8", "k": "couronne"})

static func set_pattern(s: Dictionary, pt: int) -> void:
	if s["pt"] == pt:
		return
	s["pt"] = pt
	s["t"] = 0.0
	s["sp"] = minf(s["sp"], 0.5)

# forced : 0 = le motif posé par la phase ; 1..5 = motif verrouillé.
static func step_spawner(s: Dictionary, dif: Dictionary, forced: int, dt: float, out: Array) -> void:
	s["t"] += dt
	if forced != 0:
		set_pattern(s, forced - 1)
	s["sp"] -= dt
	if s["sp"] <= 0.0:
		s["sp"] = CADENCE[s["pt"]] / dif["rate"]
		var ty: int
		if s["pt"] < 4:
			ty = s["pt"]
		else:
			ty = int(s["rng"].next() * 4.0)
		_spawn_one(s, ty, dif["speed"], out)
		if s["pt"] == 1 and s["rng"].next() < 0.5:
			_spawn_one(s, 0, dif["speed"], out)

# Émetteurs des salles : « ligne » (salve de 4 tirs visés) et « couronne » (12 projectiles en cercle).
static func make_emitter(d: Dictionary, rng: Rng) -> Dictionary:
	var cd := 0.9 + rng.next() * 0.9
	var spin := rng.next() * 6.283
	return {"k": d["k"], "x": d["x"], "y": d["y"], "arc": d["arc"], "hp": C.EM_HP, "calm": 0.0, "state": "on",
		"cd": cd, "n": 0, "gap": 0.0, "spin": spin, "flash": 0.0}

static func step_emitter(e: Dictionary, dif: Dictionary, dt: float, px: float, py: float, out: Array) -> void:
	e["flash"] = maxf(0.0, e["flash"] - dt)
	if e["state"] != "on":
		return
	e["cd"] -= dt
	if e["k"] == "ligne":
		if e["n"] > 0:
			e["gap"] -= dt
			if e["gap"] <= 0.0:
				var dx: float = px - e["x"]
				var dy: float = py - e["y"]
				var l := J.hypot(dx, dy)
				if l == 0.0:
					l = 1.0
				var v: float = 105.0 * dif["speed"]
				out.append({"x": e["x"], "y": e["y"], "vx": dx / l * v, "vy": dy / l * v, "w": 5.0, "h": 5.0, "c": "#1fd6c1", "k": "ligne"})
				e["n"] -= 1
				e["gap"] = 0.22 / dif["rate"]
		elif e["cd"] <= 0.0:
			e["n"] = 4
			e["gap"] = 0.0
			e["cd"] = 1.9 / dif["rate"]
	elif e["cd"] <= 0.0:
		for i in range(12):
			var a: float = float(i) / 12.0 * PI * 2.0 + e["spin"]
			var v: float = 72.0 * dif["speed"]
			out.append({"x": e["x"], "y": e["y"], "vx": cos(a) * v, "vy": sin(a) * v, "w": 6.0, "h": 6.0, "c": "#ff7ac8", "k": "couronne"})
		e["spin"] += 0.35
		e["cd"] = 2.3 / dif["rate"]

# Les projectiles disparaissent contre le bord et les murs (les obstacles servent d'abri). Compacte sans réordonner.
static func step_projectiles(list: Array, dt: float, room) -> void:
	var j := 0
	for i in range(list.size()):
		var b: Dictionary = list[i]
		b["x"] += b["vx"] * dt
		b["y"] += b["vy"] * dt
		b["age"] = b.get("age", 0.0) + dt
		if b["x"] < 6.0 or b["x"] > C.W - 6.0 or b["y"] < 6.0 or b["y"] > C.H - 6.0:
			continue
		if room != null and W.solid_at(room, b["x"], b["y"]):
			continue
		list[j] = b
		j += 1
	list.resize(j)
