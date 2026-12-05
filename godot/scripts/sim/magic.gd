# Le chant : loi des fréquences, 5 mémoires chantées, accord (src/magic.js).
extends RefCounted
const C = preload("res://scripts/sim/cfg.gd")

# Arcane de chaque chant (index 0 à 4). Noms et accords : donnees/chants.json.
const CHANT_ARCS := [1, 4, 47, 46, 78]

static var _chants_cache = null

static func chants() -> Dictionary:
	if _chants_cache == null:
		_chants_cache = C.load_json("res://donnees/chants.json")
	return _chants_cache

static func hz_of(n: float) -> float:
	return C.HZ1 * pow(2.0, -(n - 1.0) / C.ARC_STEPS)

static func chord_freqs(name: String, base: String, f0: float) -> Array:
	var d := chants()
	var notes: Dictionary = d["notes"]
	var qual: Dictionary = d["qualite"]
	var rx := RegEx.new()
	rx.compile("^([A-G][#b]?)(.*)$")
	var m := rx.search(name)
	if m == null or not notes.has(m.get_string(1)) or not notes.has(base):
		return [f0]
	var dd := (int(notes[m.get_string(1)]) - int(notes[base]) + 12) % 12
	var q: Array = qual[m.get_string(2)] if qual.has(m.get_string(2)) else qual[""]
	var out := []
	for i in q:
		out.append(f0 * pow(2.0, (float(dd) + float(i)) / 12.0))
	return out

# Accords du chant k en fréquences, ou null si l'arcane n'a pas de progression écrite.
static func song_chords(k: int):
	var c = chants()["chants"][k]
	if c["chords"] == null:
		return null
	var rx := RegEx.new()
	rx.compile("^[A-G][#b]?")
	var base := rx.search(c["chords"][0]).get_string()
	var out := []
	for n in c["chords"]:
		out.append(chord_freqs(n, base, hz_of(float(c["arc"])) / 2.0))
	return out

static func accord_of(chant_arc: float, target_arc: float, rng_: float) -> float:
	return maxf(0.0, 1.0 - absf(chant_arc - target_arc) / maxf(1.0, rng_))

static func best_chant(target_arc: float, rng_: float) -> int:
	var best := 0
	var ba := -1.0
	for i in range(CHANT_ARCS.size()):
		var a := accord_of(float(CHANT_ARCS[i]), target_arc, rng_)
		if a > ba + 1e-9:
			ba = a
			best = i
	return best

static func fmt_hz(hz: float) -> String:
	return ("%.2f" % hz).replace(".", ",")

static func fmt_arc(n: int) -> String:
	return str(n).pad_zeros(2)

static func fmt_time(t: float) -> String:
	var tt := floorf(maxf(0.0, t) * 10.0 + 0.5)
	var m := floorf(tt / 600.0)
	var s := (tt - m * 600.0) / 10.0
	var sec := "%.1f" % s
	if sec.length() < 4:
		sec = "0" + sec
	return str(int(m)).pad_zeros(2) + ":" + sec
