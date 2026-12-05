# Rejoue dans Godot les vecteurs et les parties enregistrées par la version web (specs/).
#   godot --headless --path godot --script res://tests/lancer_tests.gd
# Sortie : « ✓ N traces rejouées à l'identique » (code 0) ou le détail des écarts (code 1).
extends SceneTree

const C = preload("res://scripts/sim/cfg.gd")
const G = preload("res://scripts/sim/game.gd")
const E = preload("res://scripts/sim/enemies.gd")
const M = preload("res://scripts/sim/magic.gd")
const W = preload("res://scripts/sim/world.gd")
const J = preload("res://scripts/sim/mathjs.gd")
const Rng = preload("res://scripts/sim/rng.gd")
const Pr = preload("res://scripts/sim/progress.gd")

const TOL := 1e-6
var fails := 0
var checks := 0

func near(a: float, b: float) -> bool:
	return absf(a - b) <= TOL * maxf(1.0, maxf(absf(a), absf(b)))

# Compare deux valeurs JSON (nombres à 1e-6 relatif, le reste exact) ; ajoute les écarts à out.
func diff(a, b, path: String, out: Array) -> void:
	if out.size() > 5:
		return
	var ta := typeof(a)
	var tb := typeof(b)
	var na := ta == TYPE_INT or ta == TYPE_FLOAT
	var nb := tb == TYPE_INT or tb == TYPE_FLOAT
	if na and nb:
		if not near(float(a), float(b)):
			out.append("%s : %s ≠ %s" % [path, str(a), str(b)])
		return
	if ta == TYPE_ARRAY and tb == TYPE_ARRAY:
		if a.size() != b.size():
			out.append("%s : longueur %d ≠ %d" % [path, a.size(), b.size()])
			return
		for i in range(a.size()):
			diff(a[i], b[i], "%s[%d]" % [path, i], out)
		return
	if ta == TYPE_DICTIONARY and tb == TYPE_DICTIONARY:
		var keys := {}
		for k in a.keys():
			keys[k] = true
		for k in b.keys():
			keys[k] = true
		for k in keys.keys():
			if not a.has(k):
				out.append("%s.%s : absent à gauche (%s)" % [path, k, str(b[k])])
			elif not b.has(k):
				out.append("%s.%s : absent à droite (%s)" % [path, k, str(a[k])])
			else:
				diff(a[k], b[k], path + "." + str(k), out)
		return
	if ta != tb or a != b:
		out.append("%s : %s ≠ %s" % [path, JSON.stringify(a), JSON.stringify(b)])

func report(name: String, errs: Array, detail: String) -> void:
	checks += 1
	if errs.size() > 0:
		fails += 1
		print("✗ ", name)
		for e in errs.slice(0, 6):
			print("    ", e)
	else:
		print("✓ ", name, detail)

func read_json(path: String):
	var f := FileAccess.open(path, FileAccess.READ)
	if f == null:
		return null
	return JSON.parse_string(f.get_as_text())

# ── l'état comparé (même forme que tests/rejouer_traces.mjs) ──
func snap(g: Dictionary) -> Dictionary:
	var p: Dictionary = g["p"]
	var sx := 0.0
	var sy := 0.0
	var hx := 0.0
	var hy := 0.0
	for b in g["proj"]:
		sx += b["x"]
		sy += b["y"]
	for s in g["shots"]:
		hx += s["x"]
		hy += s["y"]
	var em := []
	for e in g["em"]:
		em.append([e["state"], e["calm"], e["hp"], e["cd"], e["n"], e["gap"], e["spin"]])
	var fr := []
	for f in g["frag"]:
		fr.append(1 if f["got"] else 0)
	return {
		"t": g["t"], "ri": g["ri"], "roomT": g["roomT"], "lvl": g["lvl"], "resolved": g["resolved"], "over": g["over"], "refus": g["refus"],
		"hp": p["hp"], "x": p["x"], "y": p["y"], "fx": p["fx"], "fy": p["fy"], "dashCd": p["dashCd"], "dashN": p["dashN"], "dashing": p["dashing"], "inv": p["inv"],
		"chant": p["chant"], "singing": p["singing"], "singT": p["singT"], "singCd": p["singCd"], "singBuf": p["singBuf"], "acc": p["acc"], "shotCd": p["shotCd"],
		"phase": g["boss"]["phase"] if g["boss"] != null else null, "bossArc": g["boss"]["arc"] if g["boss"] != null else null,
		"pt": g["sp"]["pt"] if g["sp"] != null else null,
		"em": em, "frag": fr,
		"nProj": g["proj"].size(), "sxProj": sx, "syProj": sy, "nShots": g["shots"].size(), "sxShots": hx, "syShots": hy,
		"arcs": g["arcs"].duplicate(), "n": g["n"].duplicate(),
	}

func replay(tr: Dictionary, salles: Array) -> Array:
	var g := G.make_game(tr["tune"], int(tr["graine"]), salles, int(tr["salle0"]))
	var evs := []
	var errs := []
	var pts := {}
	for p in tr["points"]:
		pts[int(p["k"])] = p["e"]
	var k := 0
	_take(g, evs, 0)
	_check(pts, k, g, errs)
	for c in tr["cmds"]:
		var n := int(c[0])
		var f := int(c[3])
		var cmd := {"mx": float(c[1]), "my": float(c[2]), "dash": (f & 1) != 0, "strike": (f & 2) != 0, "strikeHeld": (f & 4) != 0,
			"sing": (f & 8) != 0, "singHeld": (f & 16) != 0, "pick": int(c[4]), "cyc": int(c[5])}
		for i in range(n):
			G.step_game(g, cmd, C.STEP)
			k += 1
			_take(g, evs, k)
			_check(pts, k, g, errs)
			if errs.size() > 8:
				break
		if errs.size() > 8:
			break
	if k != int(tr["pas"]):
		errs.append("nombre de pas %d ≠ %d" % [k, int(tr["pas"])])
	var d := []
	diff(tr["evenements"], evs, "evenements", d)
	errs.append_array(d.slice(0, 5))
	return errs

func _take(g: Dictionary, evs: Array, k: int) -> void:
	for e in g["evs"]:
		var d: Dictionary = e.duplicate()
		d["pas"] = k
		evs.append(d)
	g["evs"].clear()

func _check(pts: Dictionary, k: int, g: Dictionary, errs: Array) -> void:
	if pts.has(k):
		var d := []
		diff(pts[k], snap(g), "pas%d" % k, d)
		if d.size() > 0:
			errs.append_array(d.slice(0, 3))

# ── vecteurs ──
func test_vecteurs(V: Dictionary, salles: Array) -> void:
	var errs := []
	# constantes : le miroir GDScript = donnees/config.json
	var cs: GDScript = load("res://scripts/sim/cfg.gd")
	var cm: Dictionary = cs.get_script_constant_map()
	var cj: Dictionary = read_json("res://donnees/config.json")["constantes"]
	for k in cj.keys():
		if not cm.has(k):
			errs.append("constante absente : " + k)
		else:
			diff(cj[k], cm[k], "constante " + k, errs)
	report("constantes = donnees/config.json", errs, " (%d)" % cj.size())

	errs = []
	for seed_s in V["rng"].keys():
		var r := Rng.new(int(seed_s))
		var want: Array = V["rng"][seed_s]
		for i in range(want.size()):
			# Le tirage vaut s / 2^32 (exact) : on compare l'entier s, ce qui évite l'écart d'un dernier bit que fait l'analyseur JSON de Godot.
			var got := int(r.next() * 4294967296.0)
			var want_s := int(floorf(float(want[i]) * 4294967296.0 + 0.5))
			if got != want_s:
				errs.append("graine %s tirage %d : %d ≠ %d" % [seed_s, i, got, want_s])
				break
	report("aléatoire (xorshift32, exact)", errs, " (%d graines)" % V["rng"].size())

	errs = []
	for i in range(V["hz"].size()):
		diff(V["hz"][i], M.hz_of(float(i + 1)), "hz[%d]" % (i + 1), errs)
	for a in V["accord"]:
		diff(a["v"], M.accord_of(float(a["a"]), float(a["b"]), float(a["r"])), "accord", errs)
	for a in V["meilleurChant"]:
		diff(a["v"], M.best_chant(float(a["arc"]), float(a["r"])), "meilleurChant %s" % str(a["arc"]), errs)
	for a in V["phases"]:
		diff(a["v"], G.phase_of(float(a["refus"])), "phase %s" % str(a["refus"]), errs)
	for a in V["pression"]:
		diff(a["v"], E.pressure_factor(float(a["refus"])), "pression", errs)
	for a in V["montee"]:
		diff(a["v"], E.level_at(float(a["age"]), float(a["phase"])), "montee", errs)
	for a in V["difficulte"]:
		diff(a["v"], E.difficulty(float(a["pr"]), int(a["lvl"]), float(a["ramp"])), "difficulte", errs)
	diff(V["phaseArc"], C.PHASE_ARC, "phaseArc", errs)
	report("fréquences, accords, phases, pression, difficulté", errs, "")

	errs = []
	for a in V["accords"]:
		diff(a["v"], M.song_chords(int(a["k"])), "accords[%s]" % str(a["k"]), errs)
	for a in V["accordNommes"]:
		diff(a["v"], M.chord_freqs(a["nom"], a["base"], float(a["f0"])), "accordNommes " + a["nom"], errs)
	report("accords nommés (progressions des 5 chants)", errs, "")

	errs = []
	for a in V["format"]["hz"]:
		diff(a["v"], M.fmt_hz(float(a["x"])), "fmtHz %s" % str(a["x"]), errs)
	for a in V["format"]["arc"]:
		diff(a["v"], M.fmt_arc(int(a["x"])), "fmtArc", errs)
	for a in V["format"]["temps"]:
		diff(a["v"], M.fmt_time(float(a["x"])), "fmtTime %s" % str(a["x"]), errs)
	report("formats (virgule décimale, temps)", errs, "")

	errs = []
	var rooms := []
	for d in salles:
		rooms.append(W.make_room(d))
	for c in V["collisions"]:
		var r := W.move_box(rooms[int(c["salle"])], float(c["x"]), float(c["y"]), float(c["dx"]), float(c["dy"]), float(c["hw"]), float(c["hh"]))
		diff(c["v"], r, "collision", errs)
	report("collisions (moveBox)", errs, " (%d cas)" % V["collisions"].size())

	errs = []
	var sv: Dictionary = V["sauvegarde"]
	var mem := {}
	mem["cps_save_v1"] = JSON.stringify(sv["v1"])
	mem["cps_v6_best"] = sv["ancienRecord"]
	var et: Array = sv["etapes"]
	var s := Pr.load_save(mem)
	diff(et[0]["sortie"], s, "étape 0", errs)
	var r1 := Pr.record_run(s, {"time": 200.04, "rooms": 3, "arcs": [3, 48, 5], "frags": 4, "won": false})
	Pr.write_save(mem, s)
	diff(et[1]["retour"], r1, "étape 1 retour", errs)
	diff(et[1]["sortie"], s, "étape 1", errs)
	s = Pr.load_save(mem)
	diff(et[2]["sortie"], s, "étape 2", errs)
	var r2 := Pr.record_run(s, {"time": 90.25, "rooms": 7, "arcs": [3, 2], "frags": 1.9, "won": true})
	diff(et[3]["retour"], r2, "étape 3 retour", errs)
	diff(et[3]["sortie"], s, "étape 3", errs)
	var r3 := Pr.record_run(s, {"time": 95, "rooms": 5, "arcs": [], "frags": 0, "won": true})
	diff(et[4]["retour"], r3, "étape 4 retour", errs)
	diff(et[4]["sortie"], s, "étape 4", errs)
	Pr.wipe_save(mem)
	diff(et[5]["sortie"], Pr.load_save(mem), "étape 5", errs)
	mem["cps_save_v2"] = "{ pas du json"
	diff(et[6]["sortie"], Pr.load_save(mem), "étape 6", errs)
	mem["cps_save_v2"] = JSON.stringify({"v": 2, "arcanes": [7, 7, 0, 92, 3.5, "a", 12], "fragments": -4, "runs": "5", "wins": 2.9, "best": {"time": "abc", "rooms": 99, "win": 33.33}, "ignoreV1": true})
	diff(et[7]["sortie"], Pr.load_save(mem), "étape 7", errs)
	report("sauvegarde v2 (8 étapes)", errs, "")

func _init() -> void:
	var salles: Array = read_json("res://donnees/salles.json")
	var V = read_json("res://specs/vecteurs.json")
	if salles == null or V == null:
		print("✗ données introuvables (res://donnees, res://specs) : lancer outils/synchroniser_donnees.py")
		quit(1)
		return
	test_vecteurs(V, salles)
	var dir := DirAccess.open("res://specs/traces")
	var names := []
	for f in dir.get_files():
		if f.ends_with(".json"):
			names.append(f)
	names.sort()
	var only := ""
	for a in OS.get_cmdline_user_args():
		only = a
	var traces := 0
	for f in names:
		if only != "" and not f.contains(only):
			continue
		var tr = read_json("res://specs/traces/" + f)
		var t0 := Time.get_ticks_msec()
		var errs := replay(tr, salles)
		traces += 1
		report(tr["nom"], errs, " (%d pas, %d points, %d évènements, %d ms)" % [int(tr["pas"]), tr["points"].size(), tr["evenements"].size(), Time.get_ticks_msec() - t0])
	if fails > 0:
		print("✗ %d contrôle(s) en échec sur %d" % [fails, checks])
		quit(1)
	else:
		print("✓ %d traces rejouées à l'identique" % traces)
		quit(0)
