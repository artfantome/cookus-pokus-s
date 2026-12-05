# Sauvegarde v2 (src/progress.js). `store` est un Dictionary clé -> texte (la présentation le range dans user://cps_store.json).
# Les fonctions sont sans écran : testables sans moteur graphique.
extends RefCounted
const J = preload("res://scripts/sim/mathjs.gd")

const SAVE_V2 := "cps_save_v2"
const SAVE_V1 := "cps_save_v1"
const OLD_BEST := "cps_v6_best"

static func empty_save() -> Dictionary:
	return {"v": 2, "arcanes": [], "fragments": 0, "runs": 0, "wins": 0, "best": {"time": 0.0, "rooms": 0, "win": 0.0}}

static func _is_arc(n) -> bool:
	return J.is_integer(n) and n >= 1 and n <= 91

static func _nat(v) -> int:
	var x := J.to_num(v)
	return int(floorf(x)) if (is_finite(x) and x > 0.0) else 0

static func _num(v) -> float:
	var x := J.to_num(v)
	return floorf(x * 10.0 + 0.5) / 10.0 if (is_finite(x) and x > 0.0) else 0.0

static func _read_json(store: Dictionary, key: String):
	var raw = store.get(key, null)
	if raw == null or raw == "":
		return null
	var j := JSON.new()                # JSON.new().parse ne signale pas d'erreur à la console pour un texte abîmé
	return j.data if j.parse(raw) == OK else null

static func _add_arcs(save: Dictionary, list) -> void:
	if typeof(list) != TYPE_ARRAY:
		return
	for n in list:
		if _is_arc(n) and not save["arcanes"].has(int(n)):
			save["arcanes"].append(int(n))
	save["arcanes"].sort()

static func load_save(store: Dictionary) -> Dictionary:
	var s := empty_save()
	var v2 = _read_json(store, SAVE_V2)
	if v2 != null and typeof(v2) == TYPE_DICTIONARY:
		_add_arcs(s, v2.get("arcanes"))
		s["fragments"] = _nat(v2.get("fragments"))
		s["runs"] = _nat(v2.get("runs"))
		s["wins"] = _nat(v2.get("wins"))
		var b = v2.get("best")
		if typeof(b) == TYPE_DICTIONARY:
			s["best"]["time"] = _num(b.get("time"))
			s["best"]["rooms"] = mini(5, _nat(b.get("rooms")))
			s["best"]["win"] = _num(b.get("win"))
	else:
		s["best"]["time"] = _num(store.get(OLD_BEST, null))
	s["ignoreV1"] = v2 != null and typeof(v2) == TYPE_DICTIONARY and bool(v2.get("ignoreV1", false))
	var v1 = null if s["ignoreV1"] else _read_json(store, SAVE_V1)
	if v1 != null and typeof(v1) == TYPE_DICTIONARY:
		_add_arcs(s, v1.get("u"))
	return s

static func write_save(store: Dictionary, s: Dictionary) -> void:
	store[SAVE_V2] = JSON.stringify(s)

# Efface tout ce qui vient de la V6 (la v1 n'est plus relue).
static func wipe_save(store: Dictionary) -> Dictionary:
	var s := empty_save()
	s["ignoreV1"] = true
	write_save(store, s)
	return s

# run : { time, rooms, arcs, frags, won }. Renvoie ce qui est nouveau pour l'écran de fin.
static func record_run(s: Dictionary, run: Dictionary) -> Dictionary:
	var new_arcs := []
	for n in run.get("arcs", []):
		if _is_arc(n) and not s["arcanes"].has(int(n)):
			new_arcs.append(int(n))
	_add_arcs(s, run.get("arcs", []))
	s["fragments"] += _nat(run.get("frags", 0))
	s["runs"] += 1
	var out := {"newArcs": new_arcs, "newBestTime": false, "newBestRooms": false, "newBestWin": false}
	var t := _num(run.get("time", 0))
	var rooms := mini(5, _nat(run.get("rooms", 0)))
	if t > s["best"]["time"]:
		s["best"]["time"] = t
		out["newBestTime"] = s["runs"] > 1
	if rooms > s["best"]["rooms"]:
		s["best"]["rooms"] = rooms
		out["newBestRooms"] = s["runs"] > 1
	if run.get("won", false):
		s["wins"] += 1
		if t > 0.0 and (s["best"]["win"] == 0.0 or t < s["best"]["win"]):
			s["best"]["win"] = t
			out["newBestWin"] = true
	return out
