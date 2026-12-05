# Marc vu du dessus (src/player.js) : 8 directions, dash, collisions maison.
extends RefCounted
const C = preload("res://scripts/sim/cfg.gd")
const W = preload("res://scripts/sim/world.gd")
const J = preload("res://scripts/sim/mathjs.gd")

static func make_player(room: Dictionary) -> Dictionary:
	return {
		"x": room["start"][0], "y": room["start"][1], "hp": C.HP_MAX,
		"fx": 0.0, "fy": -1.0,
		"dashN": 0, "dashCd": 0.0, "dashDx": 0.0, "dashDy": -1.0, "dashBuf": 0.0, "dashing": false,
		"inv": 0.0, "trail": [],
		"chant": 0,
		"singing": false, "singT": 0.0, "singCd": 0.0, "singBuf": 0.0, "acc": 0.0,
		"shotCd": 0.0, "flash": 0.0,
	}

# mv : {x, y} (longueur <= 1) ; fx : drapeaux pour les sons ; speed_mul : chanter ralentit (le dash non).
static func step_player(p: Dictionary, room: Dictionary, mv: Dictionary, press_dash: bool, tune: Dictionary, dt: float, fx: Dictionary, speed_mul: float = 1.0) -> void:
	p["inv"] = maxf(0.0, p["inv"] - dt)
	p["dashCd"] = maxf(0.0, p["dashCd"] - dt)
	p["dashBuf"] = 0.12 if press_dash else maxf(0.0, p["dashBuf"] - dt)
	if mv["x"] != 0.0 or mv["y"] != 0.0:
		var l := J.hypot(mv["x"], mv["y"])
		p["fx"] = mv["x"] / l
		p["fy"] = mv["y"] / l

	if p["dashN"] <= 0 and p["dashBuf"] > 0.0 and p["dashCd"] <= 0.0:
		p["dashDx"] = p["fx"]
		p["dashDy"] = p["fy"]
		p["dashN"] = maxi(1, int(J.jsround(tune["dashTime"] / dt)))
		p["dashCd"] = maxf(tune["dashRecharge"], p["dashN"] * dt)
		p["dashBuf"] = 0.0
		fx["dash"] = true

	var vx: float
	var vy: float
	if p["dashN"] > 0:
		vx = p["dashDx"] * tune["dashSpeed"]
		vy = p["dashDy"] * tune["dashSpeed"]
		p["dashN"] -= 1
		p["dashing"] = true
		p["trail"].append([p["x"], p["y"]])
		if p["trail"].size() > 4:
			p["trail"].pop_front()
	else:
		vx = mv["x"] * tune["walk"] * speed_mul
		vy = mv["y"] * tune["walk"] * speed_mul
		p["dashing"] = false
		if p["trail"].size() > 0:
			p["trail"].pop_front()
	var r := W.move_box(room, p["x"], p["y"], vx * dt, vy * dt, C.BODY_HALF, C.BODY_HALF)
	p["x"] = r["x"]
	p["y"] = r["y"]
