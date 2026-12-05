# Salle et collisions (src/world.js) : grille de tuiles de 8 px, collisions maison, aucune physique moteur.
extends RefCounted
const C = preload("res://scripts/sim/cfg.gd")

static func make_room(d: Dictionary) -> Dictionary:
	var w := int(d["w"])
	var h := int(d["h"])
	var solid := PackedByteArray()
	solid.resize(w * h)
	for r in d["r"]:
		if str(r[4]) != "#":
			continue
		var x := int(r[0])
		var y := int(r[1])
		var rw := int(r[2])
		var rh := int(r[3])
		for j in range(y, y + rh):
			for i in range(x, x + rw):
				if i >= 0 and j >= 0 and i < w and j < h:
					solid[j * w + i] = 1
	var ex = null
	if d.has("x") and d["x"] != null:
		var xx: Array = d["x"]
		ex = {"x": float(xx[0]) * C.T, "y": float(xx[1]) * C.T, "w": float(xx[2]) * C.T, "h": float(xx[3]) * C.T}
	var em := []
	for e in d.get("e", []):
		em.append({"k": e["k"], "x": (float(e["x"]) + 0.5) * C.T, "y": (float(e["y"]) + 0.5) * C.T, "arc": float(e["arc"])})
	var frag := []
	for f in d.get("f", []):
		frag.append({"x": (float(f[0]) + 0.5) * C.T, "y": (float(f[1]) + 0.5) * C.T})
	return {
		"name": d["n"], "w": w, "h": h, "solid": solid,
		"start": [(float(d["s"][0]) + 0.5) * C.T, (float(d["s"][1]) + 0.5) * C.T],
		"exit": ex, "em": em, "frag": frag, "boss": bool(d.get("boss", false)),
	}

static func solid_at(room: Dictionary, px: float, py: float) -> bool:
	var i := int(floorf(px / C.T))
	var j := int(floorf(py / C.T))
	if i < 0 or j < 0 or i >= room["w"] or j >= room["h"]:
		return true
	return room["solid"][j * room["w"] + i] == 1

static func blocked(room: Dictionary, x: float, y: float, hw: float, hh: float) -> bool:
	var e := 1e-3
	return solid_at(room, x - hw, y - hh) or solid_at(room, x + hw - e, y - hh) \
		or solid_at(room, x - hw, y + hh - e) or solid_at(room, x + hw - e, y + hh - e)

# Avance par sous-pas de 2 px au plus, un axe après l'autre (on glisse le long des murs).
static func move_box(room: Dictionary, x: float, y: float, dx: float, dy: float, hw: float, hh: float) -> Dictionary:
	var hit_x := false
	var hit_y := false
	var n := maxi(1, int(ceilf(maxf(absf(dx), absf(dy)) / 2.0)))
	var sx := dx / n
	var sy := dy / n
	for k in range(n):
		if sx != 0.0:
			if not blocked(room, x + sx, y, hw, hh):
				x += sx
			else:
				hit_x = true
				x = _nudge(room, x, y, sx, 0.0, hw, hh)
		if sy != 0.0:
			if not blocked(room, x, y + sy, hw, hh):
				y += sy
			else:
				hit_y = true
				y = _nudge(room, x, y, 0.0, sy, hw, hh)
	return {"x": x, "y": y, "hitX": hit_x, "hitY": hit_y}

static func _nudge(room: Dictionary, x: float, y: float, sx: float, sy: float, hw: float, hh: float) -> float:
	var ex := signf(sx) * 0.25
	var ey := signf(sy) * 0.25
	for i in range(8):
		if sx != 0.0:
			if blocked(room, x + ex, y, hw, hh):
				break
			x += ex
		else:
			if blocked(room, x, y + ey, hw, hh):
				break
			y += ey
	return x if sx != 0.0 else y

static func in_exit(room: Dictionary, x: float, y: float) -> bool:
	var e = room["exit"]
	return e != null and x >= e["x"] and x < e["x"] + e["w"] and y >= e["y"] and y < e["y"] + e["h"] + C.T
