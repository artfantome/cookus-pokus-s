# Toute la simulation d'une expédition, sans écran ni son (src/game.js). Un état (Dictionary), un pas.
# Les évènements (g["evs"]) disent ce qui s'est passé : la présentation joue le son et affiche le texte.
extends RefCounted
const C = preload("res://scripts/sim/cfg.gd")
const Rng = preload("res://scripts/sim/rng.gd")
const W = preload("res://scripts/sim/world.gd")
const P = preload("res://scripts/sim/player.gd")
const E = preload("res://scripts/sim/enemies.gd")
const M = preload("res://scripts/sim/magic.gd")
const J = preload("res://scripts/sim/mathjs.gd")

const EPS := 1e-9

# 5 bandes de 20 points : Refus 100 à 80 = phase 0 ... 20 à 0 = phase 4.
static func phase_of(refus: float) -> int:
	return maxi(0, mini(C.PHASES - 1, int(floorf((C.REFUS_MAX - refus) / (C.REFUS_MAX / C.PHASES)))))

static func clampf_(v: float, a: float, b: float) -> float:
	return maxf(a, minf(b, v))

# defs : tableau de salles (donnees/salles.json) ; tune : réglages (donnees/config.json "defaults", + noFire éventuel).
static func make_game(tune: Dictionary, seed_value: int, defs: Array, start_room: int = 0) -> Dictionary:
	var rooms := []
	for d in defs:
		rooms.append(W.make_room(d))
	var g := {
		"tune": tune, "rooms": rooms, "rng": Rng.new(seed_value), "ri": -1, "room": null, "p": P.make_player(rooms[0]),
		"proj": [], "shots": [], "em": [], "frag": [], "sp": null, "boss": null,
		"refus": float(tune["startGauge"]), "t": 0.0, "roomT": 0.0, "lvl": 0, "resolved": false, "over": null,
		"arcs": [], "evs": [],
		"n": {"frags": 0, "calmed": 0, "kills": 0, "strikes": 0, "hits": 0, "songs": 0, "flees": 0, "cleared": 0},
	}
	_enter_room(g, start_room)
	return g

static func _enter_room(g: Dictionary, i: int) -> void:
	var room: Dictionary = g["rooms"][i]
	var p: Dictionary = g["p"]
	g["ri"] = i
	g["room"] = room
	g["roomT"] = 0.0
	g["lvl"] = 0
	g["resolved"] = false
	g["proj"].clear()
	g["shots"].clear()
	p["x"] = room["start"][0]
	p["y"] = room["start"][1]
	p["fx"] = 0.0
	p["fy"] = -1.0
	p["dashN"] = 0
	p["dashing"] = false
	p["dashBuf"] = 0.0
	p["trail"].clear()
	p["singing"] = false
	p["singT"] = 0.0
	p["singBuf"] = 0.0
	p["shotCd"] = 0.0
	g["em"] = []
	for d in room["em"]:
		g["em"].append(E.make_emitter(d, g["rng"]))
	g["frag"] = []
	for f in room["frag"]:
		g["frag"].append({"x": f["x"], "y": f["y"], "got": false})
	g["sp"] = null
	g["boss"] = null
	if room["boss"]:
		g["refus"] = C.BOSS_START
		g["sp"] = E.make_spawner(g["rng"])
		g["boss"] = {"x": E.SHOOTER_X, "y": E.SHOOTER_Y, "phase": 0, "arc": float(C.PHASE_ARC[0]), "flash": 0.0}
	g["evs"].append({"t": "room", "i": i, "boss": room["boss"]})

# La cible du chant et de la frappe : le Refus, ou l'émetteur actif le plus proche de Marc.
static func target_of(g: Dictionary):
	if g["boss"] != null:
		return g["boss"]
	var best = null
	var bd := INF
	var p: Dictionary = g["p"]
	for e in g["em"]:
		if e["state"] != "on":
			continue
		var d: float = (e["x"] - p["x"]) * (e["x"] - p["x"]) + (e["y"] - p["y"]) * (e["y"] - p["y"])
		if d < bd:
			bd = d
			best = e
	return best

static func pressure_now(g: Dictionary) -> float:
	var t: Dictionary = g["tune"]
	return E.pressure_factor(t["pressure"] if t["pressure"] > 0.0 else g["refus"])

static func _cancel_song(g: Dictionary) -> void:
	var p: Dictionary = g["p"]
	if not p["singing"]:
		return
	p["singing"] = false
	p["singT"] = 0.0
	p["singCd"] = C.SING_CD
	g["evs"].append({"t": "singCancel"})

static func _calm_emitter(g: Dictionary, e: Dictionary) -> void:
	e["state"] = "calm"
	e["calm"] = 1.0
	g["n"]["calmed"] += 1
	if not g["arcs"].has(int(e["arc"])):
		g["arcs"].append(int(e["arc"]))
	g["evs"].append({"t": "calm", "arc": e["arc"], "x": e["x"], "y": e["y"]})

static func _kill_emitter(g: Dictionary, e: Dictionary) -> void:
	e["state"] = "dead"
	g["n"]["kills"] += 1
	g["evs"].append({"t": "kill", "x": e["x"], "y": e["y"]})

static func _leave_room(g: Dictionary) -> void:
	if not g["resolved"]:
		g["refus"] = clampf_(g["refus"] + C.FLEE_UP, 0.0, C.REFUS_MAX)
		g["n"]["flees"] += 1
		g["evs"].append({"t": "flee"})
	else:
		g["n"]["cleared"] += 1
	_enter_room(g, g["ri"] + 1)

# cmd : { mx, my, dash, strike, strikeHeld, sing, singHeld, pick (0..4 ou -1), cyc (+1 / -1 / 0) }
static func step_game(g: Dictionary, cmd: Dictionary, dt: float) -> void:
	if g["over"] != null:
		return
	var p: Dictionary = g["p"]
	var tune: Dictionary = g["tune"]
	var ev: Array = g["evs"]
	g["t"] += dt
	g["roomT"] += dt
	g["lvl"] = E.level_at(g["roomT"], tune["phase"])
	if g["boss"] != null and g["boss"]["flash"] > 0.0:
		g["boss"]["flash"] -= dt
	p["flash"] = maxf(0.0, p["flash"] - dt)

	# 0. les phases du Refus suivent la jauge
	g["refus"] = clampf_(g["refus"], 0.0, C.REFUS_MAX)
	if g["boss"] != null:
		var ph := phase_of(g["refus"])
		if ph != g["boss"]["phase"]:
			g["boss"]["phase"] = ph
			g["boss"]["arc"] = float(C.PHASE_ARC[ph])
			if int(tune["pattern"]) == 0:
				E.set_pattern(g["sp"], ph)
			ev.append({"t": "phase", "ph": ph, "arc": g["boss"]["arc"]})

	# 1. le chant choisi et son accord avec la cible
	var tgt = target_of(g)
	var nc: int = M.CHANT_ARCS.size()
	var pick := int(cmd["pick"])
	var cyc := int(cmd["cyc"])
	if pick >= 0 and pick < nc:
		p["chant"] = pick
	if cyc != 0:
		p["chant"] = posmod(p["chant"] + cyc, nc)
	if tune["autoChant"] != 0.0 and tgt != null:
		p["chant"] = M.best_chant(tgt["arc"], tune["accordRange"])
	p["acc"] = M.accord_of(float(M.CHANT_ARCS[p["chant"]]), tgt["arc"], tune["accordRange"]) if tgt != null else 0.0

	# 2. chanter : un appui lance un chant entier ; garder la touche enchaîne les chants
	p["singCd"] = maxf(0.0, p["singCd"] - dt)
	p["singBuf"] = C.SING_BUF if cmd["sing"] else maxf(0.0, p["singBuf"] - dt)
	if not p["singing"] and p["singCd"] <= EPS and not p["dashing"] and p["dashN"] <= 0 and (cmd["singHeld"] or p["singBuf"] > 0.0):
		p["singing"] = true
		p["singT"] = 0.0
		p["singBuf"] = 0.0
		g["n"]["songs"] += 1
		ev.append({"t": "singStart", "k": p["chant"], "acc": p["acc"]})
	if p["singing"]:
		var k: float = dt / tune["singTime"]
		p["singT"] += dt
		if tgt != null and p["acc"] > 0.0:
			g["refus"] -= C.SING_GAIN * p["acc"] * k
			if g["boss"] == null:
				tgt["calm"] += C.CALM_PER_SONG * p["acc"] * k
				if tgt["calm"] >= 1.0:
					_calm_emitter(g, tgt)
		if p["singT"] >= tune["singTime"] - 1e-9:
			p["singing"] = false
			p["singT"] = 0.0
			p["singCd"] = C.SING_CD
			if tgt != null and p["acc"] > 0.0:
				p["hp"] = minf(C.HP_MAX, p["hp"] + C.SING_HEAL * p["acc"])
			ev.append({"t": "singDone", "acc": p["acc"]})

	# 3. déplacement et dash (un dash interrompt le chant)
	var fx := {}
	P.step_player(p, g["room"], {"x": cmd["mx"], "y": cmd["my"]}, cmd["dash"], tune, dt, fx, (tune["singSlow"] / 100.0) if p["singing"] else 1.0)
	if fx.has("dash"):
		_cancel_song(g)
		ev.append({"t": "dash"})

	# 4. frapper : tir de base visé sur la cible (sinon devant Marc)
	p["shotCd"] = maxf(0.0, p["shotCd"] - dt)
	if (cmd["strike"] or cmd["strikeHeld"]) and not p["singing"] and not p["dashing"] and p["shotCd"] <= EPS:
		var dx: float = p["fx"]
		var dy: float = p["fy"]
		var t2 = target_of(g)
		if t2 != null:
			dx = t2["x"] - p["x"]
			dy = t2["y"] - p["y"]
			var l := J.hypot(dx, dy)
			if l == 0.0:
				l = 1.0
			dx /= l
			dy /= l
		g["shots"].append({"x": p["x"], "y": p["y"], "vx": dx * C.SHOT_SPEED, "vy": dy * C.SHOT_SPEED})
		p["shotCd"] = 1.0 / tune["strikeRate"]
		g["n"]["strikes"] += 1
		ev.append({"t": "shot"})
	var i: int = g["shots"].size() - 1
	while i >= 0:
		var s: Dictionary = g["shots"][i]
		s["x"] += s["vx"] * dt
		s["y"] += s["vy"] * dt
		var gone: bool = s["x"] < 4.0 or s["x"] > C.W - 4.0 or s["y"] < 4.0 or s["y"] > C.H - 4.0 or W.solid_at(g["room"], s["x"], s["y"])
		if not gone and g["boss"] != null:
			if absf(s["x"] - g["boss"]["x"]) < C.BOSS_HALF + C.SHOT_HALF and absf(s["y"] - g["boss"]["y"]) < C.BOSS_HALF + C.SHOT_HALF:
				g["refus"] = clampf_(g["refus"] + tune["strikeUp"], 0.0, C.REFUS_MAX)
				g["boss"]["flash"] = 0.1
				g["n"]["hits"] += 1
				gone = true
				ev.append({"t": "hitBoss", "x": s["x"], "y": s["y"]})
		elif not gone:
			for e in g["em"]:
				if e["state"] != "on":
					continue
				if absf(s["x"] - e["x"]) < C.EM_HALF + C.SHOT_HALF and absf(s["y"] - e["y"]) < C.EM_HALF + C.SHOT_HALF:
					e["hp"] -= 1
					e["flash"] = 0.1
					g["n"]["hits"] += 1
					gone = true
					g["refus"] = clampf_(g["refus"] + tune["strikeUp"], 0.0, C.REFUS_MAX)
					ev.append({"t": "hitEm", "x": s["x"], "y": s["y"]})
					if e["hp"] <= 0:
						_kill_emitter(g, e)
					break
		if gone:
			g["shots"].remove_at(i)
		i -= 1

	# 5. les adversaires tirent
	var dif := E.difficulty(pressure_now(g), g["lvl"], tune["ramp"])
	dif["rate"] *= tune["density"]
	if p["singing"]:
		dif["rate"] *= tune["singHeat"]
	if tune.get("noFire", 0) == 0:
		if g["sp"] != null:
			E.step_spawner(g["sp"], dif, int(tune["pattern"]), dt, g["proj"])
		for e in g["em"]:
			E.step_emitter(e, dif, dt, p["x"], p["y"], g["proj"])
	E.step_projectiles(g["proj"], dt, g["room"])

	# 6. coups reçus
	var safe: bool = p["inv"] > 0.0 or (p["dashing"] and tune["dashInvuln"] != 0.0)
	if not safe:
		for j in range(g["proj"].size()):
			var b: Dictionary = g["proj"][j]
			if absf(b["x"] - p["x"]) < C.HURT_HALF + b["w"] / 2.0 and absf(b["y"] - p["y"]) < C.HURT_HALF + b["h"] / 2.0:
				g["proj"].remove_at(j)
				p["hp"] -= C.HIT
				p["inv"] = C.INVULN
				ev.append({"t": "hurt"})
				break

	# 7. fragments, salle résolue, sortie
	for f in g["frag"]:
		if not f["got"] and J.hypot(f["x"] - p["x"], f["y"] - p["y"]) < C.FRAG_R:
			f["got"] = true
			g["n"]["frags"] += 1
			ev.append({"t": "frag", "x": f["x"], "y": f["y"]})
	if g["boss"] == null and not g["resolved"] and g["em"].size() > 0:
		var all_off := true
		for e in g["em"]:
			if e["state"] == "on":
				all_off = false
				break
		if all_off:
			g["resolved"] = true
			p["hp"] = minf(C.HP_MAX, p["hp"] + C.ROOM_HEAL)
			ev.append({"t": "resolved"})
	if g["room"]["exit"] != null and p["hp"] > 0.0 and W.in_exit(g["room"], p["x"], p["y"]):
		_leave_room(g)

	# 8. fin d'expédition
	g["refus"] = clampf_(g["refus"], 0.0, C.REFUS_MAX)
	if g["boss"] != null and g["refus"] <= 0.0 and p["hp"] > 0.0:
		g["over"] = "won"
		if not g["arcs"].has(C.PHASE_ARC[0]):
			g["arcs"].append(C.PHASE_ARC[0])
		ev.append({"t": "won"})
	elif p["hp"] <= 0.0:
		p["hp"] = 0.0
		g["over"] = "dead"
		ev.append({"t": "dead"})
