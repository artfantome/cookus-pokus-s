# Point d'entrée jouable (src/main.js) : écrans (début, jeu, paroles, pause, fin), boucle à pas fixe, réglages, branchement des modules.
# La simulation (scripts/sim) ne sait rien de l'écran ni du son : ici on lit les commandes, on la fait avancer,
# on traduit ses évènements en sons et en effets. Tout le texte vient de donnees/textes_fr.json.
extends Node2D
const C = preload("res://scripts/sim/cfg.gd")
const G = preload("res://scripts/sim/game.gd")
const M = preload("res://scripts/sim/magic.gd")
const Pr = preload("res://scripts/sim/progress.gd")
const K = preload("res://scripts/jeu/palette.gd")
const D = preload("res://scripts/jeu/dessin.gd")
const Vue = preload("res://scripts/jeu/vue.gd")
const Entrees = preload("res://scripts/jeu/entrees.gd")
const Son = preload("res://scripts/jeu/son.gd")

const STORE_PATH := "user://cps_store.json"
const KEY_TUNE := "cps_v6_tune2"
const KEY_MUTE := "cps_v6_mute"

var T: Dictionary                # textes
var font: FontFile
var salles: Array
var ranges: Dictionary
var defaults: Dictionary
var arcanes: Dictionary
var tune: Dictionary
var store: Dictionary = {}
var save: Dictionary
var g: Dictionary
var view := Vue.new()
var ent := Entrees.new()
var son: Son
var layer: Texture2D = null
var layer_for = null

var scene := "start"             # start | play | say | pause | dead | won
var panel_open := false
var dead_t := 0.0
var last = null
var now := 0.0
var acc := 0.0
var manual := false              # tests : la simulation n'avance que par tick()
var persist := true              # tests : ne rien écrire dans user://
var seed_fixed := -1
var start_room := 0
var sel := 0                     # entrée choisie dans le menu courant
var panel_sel := 0
var buttons: Array = []          # [{r: Rect2, id: String}] pour la souris
var wipe_arm := -1000.0
var say_pages: Array = []
var say_i := 0
var say_chars := 0.0
var say_typing := false
var say_done := ""
var result_lines: Dictionary = {}

func _ready() -> void:
	T = C.load_json("res://donnees/textes_fr.json")
	salles = C.salles()
	ranges = C.ranges()
	defaults = C.defaults()
	arcanes = C.load_json("res://donnees/arcanes_publics.json")
	if FileAccess.file_exists("res://donnees/arcanes.prive.json"):    # facultatif : les 91 titres (jamais publiés)
		arcanes = C.load_json("res://donnees/arcanes.prive.json")
	font = FontFile.new()
	font.load_dynamic_font("res://assets/fonts/PressStart2P.woff2")
	font.antialiasing = TextServer.FONT_ANTIALIASING_NONE
	font.hinting = TextServer.HINTING_NONE
	font.subpixel_positioning = TextServer.SUBPIXEL_POSITIONING_DISABLED
	font.multichannel_signed_distance_field = false
	son = Son.new()
	add_child(son)
	if "--test" in OS.get_cmdline_user_args():
		persist = false
	_load_store()
	tune = _load_tune()
	save = Pr.load_save(store)
	son.set_muted(store.get(KEY_MUTE, "0") == "1")
	g = G.make_game(tune, 1, salles, 0)      # décor derrière le menu de départ
	g["evs"].clear()
	_sync_ui()

# ── stockage local : ne bloque jamais ──
func _load_store() -> void:
	if not persist or not FileAccess.file_exists(STORE_PATH):
		return
	var f := FileAccess.open(STORE_PATH, FileAccess.READ)
	if f == null:
		return
	var d = JSON.parse_string(f.get_as_text())
	if typeof(d) == TYPE_DICTIONARY:
		store = d

func _flush_store() -> void:
	if not persist:
		return
	var f := FileAccess.open(STORE_PATH, FileAccess.WRITE)
	if f != null:
		f.store_string(JSON.stringify(store))

func _clamp_tune(k: String, v) -> float:
	var r: Array = ranges[k]
	var lo: float = r[0]
	var hi: float = r[1]
	var st: float = r[2]
	var x := float(v)
	if not is_finite(x):
		return defaults[k]
	x = clampf(x, lo, hi)
	var q: float = snappedf(x - lo, st) + lo
	return snappedf(q, 0.0001)

func _load_tune() -> Dictionary:
	var t: Dictionary = defaults.duplicate()
	var raw = store.get(KEY_TUNE, "")
	if raw != "":
		var o = JSON.parse_string(raw)
		if typeof(o) == TYPE_DICTIONARY:
			for k in defaults.keys():
				if o.has(k):
					t[k] = _clamp_tune(k, o[k])
	return t

func _save_tune() -> void:
	store[KEY_TUNE] = JSON.stringify(tune)
	_flush_store()

func _save_progress() -> void:
	Pr.write_save(store, save)
	_flush_store()

# ── textes ──
func fmt(s: String, args: Array) -> String:
	for i in range(args.size()):
		s = s.replace("{%d}" % i, str(args[i]))
	return s

func cut(s: String, width: int) -> Array:
	var out := []
	for para in s.split("\n"):
		if para == "":
			out.append("")
			continue
		var line := ""
		for w in para.split(" "):
			if line == "":
				line = w
			elif line.length() + 1 + w.length() <= width:
				line += " " + w
			else:
				out.append(line)
				line = w
		out.append(line)
	return out

func arc_name(n: float) -> String:
	var a = arcanes.get(str(int(n)), null)
	return " · " + a["t"] if a != null and a["t"] != "" else ""

func fmt_heal(x: float) -> String:
	var v := floorf(x * 10.0 + 0.5) / 10.0
	var s := str(v)
	if s.ends_with(".0"):
		s = s.substr(0, s.length() - 2)
	return s.replace(".", ",")

func toast(s: String, col: Color, life: float = 2.6) -> void:
	view.push_toast(s, col, life)

# ── scènes ──
func start_text() -> String:
	var n: int = save["arcanes"].size()
	if save["runs"] == 0 and save["best"]["time"] == 0.0:
		return fmt(T["debut"]["sauvegarde"], [n])
	return fmt(T["debut"]["sauvegarde_record"], [n, maxi(1, save["best"]["rooms"]), salles.size(), M.fmt_time(save["best"]["time"])])

func _sync_ui() -> void:
	ent.set_ui_only(panel_open or scene != "play")
	sel = 0

func set_scene(s: String) -> void:
	scene = s
	_sync_ui()

func drop_song() -> void:
	g["p"]["singing"] = false
	g["p"]["singT"] = 0.0
	son.stop_song()

func start_run(seed_value: int = -1, room: int = -1) -> void:
	var sd := seed_value
	if sd < 0:
		sd = seed_fixed if seed_fixed >= 0 else int(randi())
	g = G.make_game(tune, sd, salles, room if room >= 0 else start_room)
	view.reset()
	last = null
	panel_open = false
	dead_t = 0.0
	son.stop_song()
	ent.clear_events()
	set_scene("play")
	handle_events()

func pause_game() -> void:
	if scene == "play":
		drop_song()
		set_scene("pause")

func resume_game() -> void:
	if scene == "pause" and not panel_open:
		ent.clear_events()
		set_scene("play")

func open_panel() -> void:
	if panel_open:
		return
	if scene == "play":
		drop_song()
		scene = "pause"
	panel_open = true
	panel_sel = 0
	wipe_arm = -1000.0
	_sync_ui()

func close_panel() -> void:
	if not panel_open:
		return
	panel_open = false
	_sync_ui()

func toggle_mute() -> void:
	son.set_muted(not son.muted)
	store[KEY_MUTE] = "1" if son.muted else "0"
	_flush_store()
	toast(T["messages"]["son_coupe"] if son.muted else T["messages"]["son_active"], K.GOLD, 1.4)

func toggle_full() -> void:
	var w := get_window()
	w.mode = Window.MODE_WINDOWED if w.mode == Window.MODE_FULLSCREEN else Window.MODE_FULLSCREEN

# ── les paroles du Hibou : boîte en bas, texte machine à écrire, un appui passe à la suite ──
func say(pages: Array, done: String) -> void:
	drop_song()
	say_pages = pages
	say_i = 0
	say_done = done
	set_scene("say")
	say_show()

func say_show() -> void:
	say_chars = 0.0
	say_typing = true

func say_advance() -> void:
	if scene != "say":
		return
	if say_typing:
		say_typing = false
		say_chars = 1e9
		return
	if say_i < say_pages.size() - 1:
		say_i += 1
		say_show()
		return
	var d := say_done
	say_done = ""
	if d == "boss":
		ent.clear_events()
		set_scene("play")
	elif d == "won":
		dead_t = 0.0
		set_scene("won")

# ── ce que la simulation raconte : sons, effets, messages ──
func on_room(e: Dictionary) -> void:
	son.stop_song()
	view.parts.clear()
	view.floats.clear()
	if e["boss"]:
		son.beep(110, 0.4, "sawtooth")
		say(T["paroles_refus"], "boss")
		return
	son.beep(330, 0.06)
	if not view.seen.has("start") and save["runs"] < 3:
		view.seen["start"] = 1
		toast(T["messages"]["consigne_1"], K.GOLD, 6.0)
		toast(T["messages"]["consigne_2"], K.GRN, 6.0)

func handle_events() -> void:
	var evs: Array = g["evs"]
	var p: Dictionary = g["p"]
	var m: Dictionary = T["messages"]
	for e in evs:
		match e["t"]:
			"room":
				on_room(e)
			"singStart":
				son.start_song(int(e["k"]), tune["singTime"])
			"singDone":
				if e["acc"] > 0.0:
					son.notes([[880, 0], [1175, 0.08]])
					view.float_text(p["x"], p["y"] - 12, fmt(m["pv_gagnes"], [fmt_heal(C.SING_HEAL * e["acc"])]), K.GRN)
				else:
					son.beep(110, 0.1, "sawtooth")
					view.float_text(p["x"], p["y"] - 12, m["sans_accord"], K.DIM)
			"singCancel":
				son.stop_song()
			"dash":
				son.beep(440, 0.05)
				view.burst(p["x"], p["y"], K.GOLD, 5, 60, 0.25)
			"shot":
				son.beep(200, 0.05, "sawtooth")
			"hitBoss":
				son.beep(130, 0.07, "sawtooth")
				view.burst(e["x"], e["y"], K.RED, 6, 70, 0.3)
				view.float_text(e["x"], e["y"] - 8, "+" + str(int(tune["strikeUp"])), K.RED)
				if not view.seen.has("hitBoss"):
					view.seen["hitBoss"] = 1
					toast(m["frapper_boss_1"], K.HIT_TXT)
					toast(m["frapper_boss_2"], K.HIT_TXT)
			"hitEm":
				son.beep(150, 0.05, "sawtooth")
				view.burst(e["x"], e["y"], K.WHITE, 5, 60, 0.25)
				view.float_text(e["x"], e["y"] - 8, "+" + str(int(tune["strikeUp"])), K.RED)
				if not view.seen.has("hitEm"):
					view.seen["hitEm"] = 1
					toast(m["frapper_ennemi"], K.HIT_TXT)
			"kill":
				son.beep(90, 0.15, "sawtooth")
				view.burst(e["x"], e["y"], K.DIM, 14, 90, 0.5, 120)
				if not view.seen.has("kill"):
					view.seen["kill"] = 1
					toast(m["detruit"], K.DIM)
			"calm":
				son.notes([[660, 0], [880, 0.09], [1320, 0.18]])
				view.burst(e["x"], e["y"], K.CALM, 18, 80, 0.7)
				view.float_text(e["x"], e["y"] - 14, "ARC " + M.fmt_arc(int(e["arc"])), K.CALM, 1.4)
				toast(fmt(m["apaise"], [M.fmt_arc(int(e["arc"])), arc_name(e["arc"])]), K.CALM)
			"hurt":
				son.beep(110, 0.16, "sawtooth")
				view.burst(p["x"], p["y"], K.RED, 10, 90, 0.4)
				view.float_text(p["x"], p["y"] - 12, "-2", K.RED)
				if tune["shake"] != 0.0:
					view.shake = 0.18
					view.flash = 0.25
					view.flash_col = K.RED
				view.freeze = int(floorf(tune["hitstop"] / (1000.0 * C.STEP) + 0.5))
			"frag":
				son.beep(990, 0.08)
				view.burst(e["x"], e["y"], K.GOLD, 8, 50, 0.4)
				view.float_text(e["x"], e["y"] - 8, "+1", K.GOLD)
			"resolved":
				son.notes([[523, 0], [659, 0.09], [784, 0.18], [1047, 0.27]])
				toast(fmt(m["salle_apaisee"], [int(C.ROOM_HEAL)]), K.GRN, 3.2)
			"flee":
				son.beep(150, 0.2, "sawtooth")
				toast(m["fuite_1"], K.HIT_TXT)
				toast(fmt(m["fuite_2"], [int(C.FLEE_UP)]), K.HIT_TXT)
				if tune["shake"] != 0.0:
					view.shake = 0.2
			"phase":
				son.notes([[392, 0], [330, 0.08], [262, 0.16]], "sawtooth")
				toast(fmt(m["phase"], [int(e["ph"]) + 1, C.PHASES, M.fmt_arc(int(e["arc"])), M.fmt_hz(M.hz_of(e["arc"]))]), K.GOLD, 3.0)
				if tune["shake"] != 0.0:
					view.shake = 0.15
			"won":
				son.stop_song()
				son.notes([[523, 0], [659, 0.1], [784, 0.2], [1047, 0.3], [1319, 0.45]])
				view.burst(g["boss"]["x"], g["boss"]["y"], K.GOLD, 40, 120, 1.1)
				view.burst(g["boss"]["x"], g["boss"]["y"], K.WHITE, 24, 80, 1.1)
				view.end_t = 0.0
			"dead":
				son.stop_song()
				son.beep(70, 0.5, "sawtooth")
				view.burst(p["x"], p["y"], K.RED, 30, 110, 0.9, 80)
				view.burst(p["x"], p["y"], K.GOLD, 16, 80, 0.9, 80)
				if tune["shake"] != 0.0:
					view.shake = 0.4
					view.flash = 0.35
					view.flash_col = K.RED
				view.end_t = 0.0
	evs.clear()

# ── fin d'expédition : sauvegarde, puis l'écran de fin ──
func finish_run() -> void:
	var won: bool = g["over"] == "won"
	var n: Dictionary = g["n"]
	var r := Pr.record_run(save, {"time": g["t"], "rooms": g["ri"] + 1, "arcs": g["arcs"], "frags": n["frags"], "won": won})
	_save_progress()
	var b: Dictionary = T["bilan"]
	var head: String
	if won:
		head = fmt(b["tete_victoire"], [M.fmt_time(g["t"])]) + (b["record"] if r["newBestWin"] else "")
	else:
		head = fmt(b["tete_mort"], [int(g["ri"]) + 1, salles.size(), M.fmt_time(g["t"])]) + (b["record"] if (r["newBestTime"] or r["newBestRooms"]) else "")
	var arcs_line: String
	if r["newArcs"].size() > 0:
		var parts := []
		for a in r["newArcs"]:
			parts.append(M.fmt_arc(int(a)) + arc_name(a))
		arcs_line = fmt(b["arcanes_ouverts"], [" · ".join(parts)])
	else:
		arcs_line = b["aucun_nouveau"] if g["arcs"].size() > 0 else b["aucun"]
	result_lines = {
		"head": head,
		"more": fmt(b["detail"], [n["calmed"], n["kills"], n["frags"], n["songs"]]),
		"arcs": arcs_line + "\n" + fmt(b["tarot"], [save["arcanes"].size()]),
	}
	last = {"won": won, "newArcs": r["newArcs"].duplicate(), "time": g["t"], "room": int(g["ri"]) + 1}
	dead_t = 0.0
	if won:
		say(T["paroles_victoire"], "won")
	else:
		set_scene("dead")

# ── un pas de simulation ──
func sim_step(dt: float) -> void:
	var mv := ent.move()
	var before: int = g["p"]["chant"]
	G.step_game(g, {
		"mx": mv["x"], "my": mv["y"], "dash": ent.take("dash"),
		"strike": ent.take("strike"), "strikeHeld": ent.held("strike"),
		"sing": ent.take("sing"), "singHeld": ent.held("sing"),
		"pick": ent.take_pick(), "cyc": ent.take_cycle(),
	}, dt)
	handle_events()
	if g["p"]["chant"] != before and tune["autoChant"] == 0.0 and g["over"] == null:
		var ch: Dictionary = M.chants()["chants"][g["p"]["chant"]]
		toast(fmt(T["messages"]["chant"], [ch["name"], M.fmt_arc(int(ch["arc"]))]), K.INK, 1.6)

func ui_events() -> void:
	if ent.take("full"):
		toggle_full()
	if ent.take("mute"):
		toggle_mute()
	if ent.take("settings"):
		if panel_open:
			close_panel()
		else:
			open_panel()
	if ent.take("pause"):
		if panel_open:
			close_panel()
		elif scene == "play":
			pause_game()
		elif scene == "pause":
			resume_game()
	if panel_open:
		panel_input()
		return
	match scene:
		"start":
			if ent.take("ok") or ent.take("any"):
				start_run()
		"say":
			if ent.take("ok"):
				say_advance()
		"pause":
			menu_input(["resume", "settings"])
		"dead", "won":
			dead_t += C.STEP
			if dead_t < 0.7:
				while ent.take("any"):
					pass
			elif ent.take("any"):
				start_run()
	if scene != "start" and scene != "pause" and scene != "dead" and scene != "won":
		while ent.take("any"):
			pass
	while ent.take("ok") and scene != "say":
		pass

func menu_input(ids: Array) -> void:
	if ent.take("down"):
		sel = (sel + 1) % ids.size()
	if ent.take("up"):
		sel = posmod(sel - 1, ids.size())
	if ent.take("ok"):
		activate(ids[sel])
	while ent.take("any"):
		pass

func activate(id: String) -> void:
	match id:
		"start", "restart", "again":
			start_run()
		"resume":
			resume_game()
		"settings":
			open_panel()
		"close":
			close_panel()
		"reset":
			tune = defaults.duplicate()
			g["tune"] = tune
			_save_tune()
		"copy":
			DisplayServer.clipboard_set(tune_text())
		"wipe":
			var t := Time.get_ticks_msec() / 1000.0
			if t - wipe_arm > 3.0:
				wipe_arm = t
			else:
				wipe_arm = -1000.0
				save = Pr.wipe_save(store)
				_flush_store()

func tune_text() -> String:
	var lines := ["Cookus Pokus S · V6.0 · réglages du test (Godot)"]
	for row in T["reglages"]["lignes"]:
		if row[0] == "#":
			lines.append("— " + row[1] + " —")
		else:
			lines.append(row[1] + " : " + tune_value(row[0], row[2], tune[row[0]]))
	lines.append(JSON.stringify(tune))
	return "\n".join(lines)

func tune_value(key: String, unit: String, v: float) -> String:
	var rg: Dictionary = T["reglages"]
	if key in rg["cases_a_cocher"]:
		return rg["oui"] if v != 0.0 else rg["non"]
	if key in rg["zero_veut_dire_auto"] and v == 0.0:
		return rg["auto"]
	var x := floorf(v * 100.0 + 0.5) / 100.0
	var s := str(x)
	if s.ends_with(".0"):
		s = s.substr(0, s.length() - 2)
	return s.replace(".", ",") + (" " + unit if unit != "" else "")

# Entrées du panneau de réglages : liste des réglages puis 4 actions.
func panel_items() -> Array:
	var items := []
	for row in T["reglages"]["lignes"]:
		if row[0] != "#":
			items.append(row[0])
	items.append_array(["reset", "copy", "wipe", "close"])
	return items

func panel_input() -> void:
	var items := panel_items()
	if ent.take("down"):
		panel_sel = (panel_sel + 1) % items.size()
	if ent.take("up"):
		panel_sel = posmod(panel_sel - 1, items.size())
	var id: String = items[panel_sel]
	var dir := (1 if ent.take("right") else 0) - (1 if ent.take("left") else 0)
	if ranges.has(id) and dir != 0:
		var r: Array = ranges[id]
		if id in T["reglages"]["cases_a_cocher"]:
			tune[id] = 0.0 if tune[id] != 0.0 else 1.0
		else:
			tune[id] = _clamp_tune(id, tune[id] + dir * r[2])
		_save_tune()
	if ent.take("ok"):
		if ranges.has(id):
			if id in T["reglages"]["cases_a_cocher"]:
				tune[id] = 0.0 if tune[id] != 0.0 else 1.0
				_save_tune()
		else:
			activate(id)
	while ent.take("any"):
		pass

func frame_step() -> void:
	ent.poll()
	ui_events()
	if scene != "play":
		if scene == "say" and say_typing:
			say_chars += C.STEP / 0.022            # un caractère toutes les 22 ms, comme la version web
			if say_chars >= say_pages[say_i].length():
				say_typing = false
		view.step_toasts(C.STEP)
		return
	if view.freeze > 0:
		view.freeze -= 1
		return
	view.step(C.STEP)
	if g["over"] != null:
		view.end_t += C.STEP
		if view.end_t >= (0.9 if g["over"] == "dead" else 1.1):
			finish_run()
		return
	sim_step(C.STEP)

func _process(delta: float) -> void:
	now += delta
	if not manual:
		acc += minf(delta, 0.1)
		while acc >= C.STEP:
			frame_step()
			acc -= C.STEP
	queue_redraw()

func _input(e: InputEvent) -> void:
	ent.on_event(e)
	if e is InputEventMouseButton and e.pressed and e.button_index == MOUSE_BUTTON_LEFT:
		click(get_local_mouse_position())

# Clic de souris : cases de chant en jeu ; boutons et lignes des menus.
func click(pos: Vector2) -> void:
	if scene == "play" and not panel_open:
		var k := cell_at(pos)
		if k >= 0:
			ent.push_pick(k)
			ent.ev["strike"] = maxi(0, ent.ev["strike"] - 1)
			ent.mouse["strike"] = 0
		return
	for b in buttons:
		if b["r"].has_point(pos):
			if panel_open and b["id"].begins_with("row:"):
				panel_sel = int(b["id"].substr(4))
			elif scene == "say":
				pass
			else:
				activate(b["id"])
			return
	if scene == "say" and not panel_open:
		say_advance()

func cell_at(pos: Vector2) -> int:
	if pos.y < D.CELL_Y or pos.y >= D.CELL_Y + D.CELL_H:
		return -1
	var k := int(floorf((pos.x - D.CELL_X0) / (D.CELL_W + D.CELL_GAP)))
	if k < 0 or k >= M.CHANT_ARCS.size():
		return -1
	var x0 := D.CELL_X0 + k * (D.CELL_W + D.CELL_GAP)
	return k if pos.x >= x0 and pos.x < x0 + D.CELL_W else -1

# ── dessin ──
func _draw() -> void:
	if layer_for != g["room"]:
		layer_for = g["room"]
		layer = D.static_layer(g["room"])
	D.scene(self, font, g, view, now, layer)
	buttons.clear()
	if panel_open:
		draw_panel()
	else:
		match scene:
			"start": draw_start()
			"say": draw_say()
			"pause": draw_pause()
			"dead": draw_end(false)
			"won": draw_end(true)

func shade(a: float = 0.82) -> void:
	var c := K.BG
	c.a = a
	D.r(self, 0, 0, C.W, C.H, c)

func big(s: String, y: float, col: Color) -> void:
	draw_set_transform(Vector2(0, 0), 0.0, Vector2(2, 2))
	D.text(self, font, s, C.W / 4.0, y / 2.0, col, "center")
	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

func lines_at(list: Array, y: float, step: float, col: Color, width: int = 46) -> float:
	for s in list:
		for l in cut(s, width):
			D.text(self, font, l, C.W / 2.0, y, col, "center")
			y += step
	return y

func button(id: String, label: String, y: float, selected: bool) -> void:
	var w := label.length() * 8 + 16
	var x := rd_(C.W / 2.0 - w / 2.0)
	var col := K.GOLD if selected else K.DIM
	D.r(self, x, y - 3, w, 15, col)
	D.r(self, x + 1, y - 2, w - 2, 13, K.BG)
	D.text(self, font, label, C.W / 2.0, y + 1, K.GOLD if selected else K.INK, "center")
	buttons.append({"r": Rect2(x, y - 3, w, 15), "id": id})

static func rd_(x: float) -> float:
	return floorf(x + 0.5)

func draw_start() -> void:
	shade(0.95)
	var d: Dictionary = T["debut"]
	big(T["titre"], 8, K.INK)
	D.text(self, font, T["sous_titre"], C.W / 2.0, 28, K.GOLD, "center")
	var y := lines_at(d["texte"], 41, 9, K.INK)
	y = lines_at([d["aide"]], y + 1, 9, K.DIM)
	y += 4
	for row in d["commandes"]:
		var lab: String = row[0]
		var keys: String = row[1]
		if lab.length() + keys.length() + 1 <= 47:
			D.text(self, font, lab, 4, y, K.INK)
			D.text(self, font, keys, 380, y, K.DIM, "right")
			y += 9
		else:
			D.text(self, font, lab, 4, y, K.INK)
			y += 9
			D.text(self, font, keys, 380, y, K.DIM, "right")
			y += 9
	y = lines_at([start_text()], y + 3, 9, K.GOLD)
	button("start", d["commencer"], y + 3, true)
	D.text(self, font, fmt(d["pied"], ["GODOT " + str(Engine.get_version_info()["major"]) + "." + str(Engine.get_version_info()["minor"])]), C.W / 2.0, 207, K.DIM, "center")

func draw_say() -> void:
	var y0 := 88.0
	D.r(self, 8, y0, 368, 124, K.INK)
	D.r(self, 9, y0 + 1, 366, 122, K.BG)
	D.text(self, font, T["parole"]["nom"], 14, y0 + 6, K.GOLD)
	var text: String = say_pages[say_i]
	var shown := text if not say_typing else text.substr(0, int(say_chars))
	var y := y0 + 18
	var all := cut(shown, 46)
	for l in all:
		D.text(self, font, l, 14, y, K.INK)
		y += 9
	if not say_typing:
		D.text(self, font, T["parole"]["suite"], 370, y0 + 112, K.GOLD, "right")

func draw_pause() -> void:
	shade()
	big(T["pause"]["titre"], 70, K.INK)
	button("resume", T["pause"]["reprendre"], 100, sel == 0)
	button("settings", T["pause"]["reglages"], 122, sel == 1)

func draw_end(won: bool) -> void:
	shade(0.88)
	var y := 20.0
	if won:
		big(T["victoire"]["titre"], y, K.GOLD)
	else:
		big(T["mort"]["titre"], y, K.RED)
	y += 28
	y = lines_at([result_lines.get("head", "")], y, 10, K.INK, 48)
	y = lines_at([result_lines.get("more", "")], y + 2, 10, K.DIM, 48)
	y = lines_at([result_lines.get("arcs", "")], y + 6, 10, K.CALM, 48)
	if not won:
		y = lines_at(T["mort"]["lignes"], y + 10, 10, K.INK)
		y = lines_at([T["mort"]["pied"]], y + 4, 10, K.DIM)
	var lab: String = T["victoire"]["recommencer"] if won else T["mort"]["recommencer"]
	button("restart", lab, 190, true)

func draw_panel() -> void:
	shade(0.93)
	var rg: Dictionary = T["reglages"]
	D.text(self, font, rg["titre"], C.W / 2.0, 3, K.GOLD, "center")
	# liste : titres de groupe et réglages ; défilement pour garder la ligne choisie visible
	var rows := []     # [kind, label, key, unit, item_index]
	var idx := 0
	for row in rg["lignes"]:
		if row[0] == "#":
			rows.append(["h", row[1], "", "", -1])
		else:
			rows.append(["s", row[1], row[0], row[2], idx])
			idx += 1
	var vis := 15
	var sel_row := 0
	for i in range(rows.size()):
		if rows[i][4] == panel_sel:
			sel_row = i
	var top := clampi(sel_row - vis / 2, 0, maxi(0, rows.size() - vis))
	var y := 15.0
	for i in range(top, mini(rows.size(), top + vis)):
		var rw: Array = rows[i]
		if rw[0] == "h":
			D.text(self, font, rw[1], 6, y, K.GOLD)
		else:
			var on: bool = rw[4] == panel_sel
			if on:
				D.r(self, 2, y - 2, 380, 11, K.TRACK)
			D.text(self, font, rw[1], 10, y, K.INK if on else K.DIM)
			D.text(self, font, tune_value(rw[2], rw[3], tune[rw[2]]), 378, y, K.GOLD if on else K.INK, "right")
			buttons.append({"r": Rect2(2, y - 2, 380, 11), "id": "row:%d" % rw[4]})
		y += 10
	var iy := 167.0
	for l in cut(rg["info"], 46):
		D.text(self, font, l, 6, iy, K.DIM)
		iy += 9
	var items := panel_items()
	var base := items.size() - 4
	var wipe_txt: String = rg["effacer_confirme"] if (Time.get_ticks_msec() / 1000.0 - wipe_arm) <= 3.0 else rg["effacer"]
	var defs := [["reset", rg["origine"]], ["copy", rg["copier"]], ["wipe", wipe_txt], ["close", rg["fermer"]]]
	var x := 4.0
	for i in range(4):
		var lab: String = defs[i][1]
		var w := lab.length() * 8 + 6
		var on: bool = panel_sel == base + i
		if i == 2:
			x = 4.0
		var by := 187.0 if i < 2 else 201.0
		D.r(self, x, by, w, 13, K.GOLD if on else K.DIM)
		D.r(self, x + 1, by + 1, w - 2, 11, K.BG)
		D.text(self, font, lab, x + 3, by + 4, K.GOLD if on else K.INK)
		buttons.append({"r": Rect2(x, by, w, 13), "id": defs[i][0]})
		x += w + 4
