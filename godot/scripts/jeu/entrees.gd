# Couche d'entrée unique (src/input.js) : clavier, souris et manette fusionnés en actions.
# Le jeu ne lit jamais une touche : il lit move(), held("strike") et take("dash").
extends RefCounted
const J = preload("res://scripts/sim/mathjs.gd")

var kb := {"left": 0, "right": 0, "up": 0, "down": 0, "dash": 0, "strike": 0, "sing": 0}
var pad := {"x": 0.0, "y": 0.0, "dash": 0, "strike": 0, "sing": 0}
var mouse := {"dash": 0, "strike": 0}
var ev := {"dash": 0, "strike": 0, "sing": 0, "next": 0, "prev": 0, "pause": 0, "settings": 0, "any": 0, "full": 0, "mute": 0, "ok": 0,
	"up": 0, "down": 0, "left": 0, "right": 0}
var picks: Array = []
var ui_only := false
var pad_prev: Array = []

# Touches de jeu, comme la V5.5 (QWERTY et AZERTY) : lues par leur lettre (keycode logique), pas par leur position.
const KEYMAP := {
	KEY_LEFT: "left", KEY_A: "left", KEY_Q: "left",
	KEY_RIGHT: "right", KEY_D: "right",
	KEY_UP: "up", KEY_W: "up", KEY_Z: "up",
	KEY_DOWN: "down", KEY_S: "down",
	KEY_X: "dash", KEY_L: "dash",
	KEY_C: "strike", KEY_K: "strike", KEY_SPACE: "strike",
	KEY_V: "sing", KEY_G: "sing", KEY_SHIFT: "sing",
	KEY_E: "next", KEY_R: "prev",
}
const SPECIAL := {KEY_ESCAPE: "pause", KEY_P: "pause", KEY_F2: "settings", KEY_F: "full", KEY_M: "mute"}
const PRESS := ["dash", "strike", "sing", "next", "prev"]

func set_ui_only(on: bool) -> void:
	ui_only = on
	if on:
		for k in kb.keys():
			kb[k] = 0
		mouse["dash"] = 0
		mouse["strike"] = 0

func clear_events() -> void:
	for k in ev.keys():
		ev[k] = 0
	picks.clear()

func take(name: String) -> bool:
	if ev.get(name, 0) > 0:
		ev[name] -= 1
		return true
	return false

func take_pick() -> int:
	return picks.pop_front() if picks.size() > 0 else -1

func push_pick(k: int) -> void:
	picks.append(k)

func take_cycle() -> int:
	var n: int = ev["next"] - ev["prev"]
	ev["next"] = 0
	ev["prev"] = 0
	return clampi(n, -4, 4)

func held(name: String) -> bool:
	return kb.get(name, 0) != 0 or pad.get(name, 0) != 0 or mouse.get(name, 0) != 0

# Appelée par main.gd pour chaque InputEvent.
func on_event(e: InputEvent) -> void:
	if e is InputEventKey:
		var k: int = e.keycode
		var down: bool = e.pressed
		if not down:
			var a0 = KEYMAP.get(k, null)
			if a0 != null and kb.has(a0):
				kb[a0] = 0
			return
		if SPECIAL.has(k):
			if not e.echo:
				ev[SPECIAL[k]] += 1
			return
		if not e.echo:
			ev["any"] += 1
			if k == KEY_ENTER or k == KEY_KP_ENTER or k == KEY_SPACE:
				ev["ok"] += 1
			if k == KEY_UP: ev["up"] += 1
			if k == KEY_DOWN: ev["down"] += 1
			if k == KEY_LEFT: ev["left"] += 1
			if k == KEY_RIGHT: ev["right"] += 1
		if ui_only:
			return
		# chiffres 1 à 5 par leur position (sur AZERTY, la rangée du haut ne donne pas de chiffres sans Maj)
		var pk: int = e.physical_keycode
		if not e.echo and ((pk >= KEY_1 and pk <= KEY_5) or (k >= KEY_KP_1 and k <= KEY_KP_5)):
			picks.append((pk - KEY_1) if (pk >= KEY_1 and pk <= KEY_5) else (k - KEY_KP_1))
			return
		var a = KEYMAP.get(k, null)
		if a == null:
			return
		if kb.has(a):
			if kb[a] == 0 and PRESS.has(a):
				ev[a] += 1
			kb[a] = 1
		elif PRESS.has(a):
			ev[a] += 1
	elif e is InputEventMouseButton:
		var b: InputEventMouseButton = e
		if b.button_index == MOUSE_BUTTON_LEFT:
			if b.pressed and not ui_only:
				if mouse["strike"] == 0:
					ev["strike"] += 1
				mouse["strike"] = 1
			elif not b.pressed:
				mouse["strike"] = 0
			if b.pressed:
				ev["ok"] += 1
				ev["any"] += 1
		elif b.button_index == MOUSE_BUTTON_MIDDLE:
			if b.pressed and not ui_only:
				if mouse["dash"] == 0:
					ev["dash"] += 1
				mouse["dash"] = 1
			elif not b.pressed:
				mouse["dash"] = 0
		elif b.pressed and not ui_only and b.button_index == MOUSE_BUTTON_WHEEL_DOWN:
			ev["next"] += 1
		elif b.pressed and not ui_only and b.button_index == MOUSE_BUTTON_WHEEL_UP:
			ev["prev"] += 1

# Manette : stick gauche ou croix pour bouger, A = frapper, B = dash (comme la V5.5), X = chanter, LB / RB = chant précédent / suivant, Start = pause.
func poll() -> void:
	var pads := Input.get_connected_joypads()
	if pads.is_empty():
		pad["x"] = 0.0
		pad["y"] = 0.0
		pad["dash"] = 0
		pad["strike"] = 0
		pad["sing"] = 0
		pad_prev = []
		return
	var id: int = pads[0]
	var b := func(btn: int) -> bool: return Input.is_joy_button_pressed(id, btn)
	var ax := Input.get_joy_axis(id, JOY_AXIS_LEFT_X)
	var ay := Input.get_joy_axis(id, JOY_AXIS_LEFT_Y)
	var m := J.hypot(ax, ay)
	if m < 0.25:
		ax = 0.0
		ay = 0.0
	else:
		var s := minf(1.0, (m - 0.25) / 0.75) / m
		ax *= s
		ay *= s
	var dx := (1.0 if b.call(JOY_BUTTON_DPAD_RIGHT) else 0.0) - (1.0 if b.call(JOY_BUTTON_DPAD_LEFT) else 0.0)
	var dy := (1.0 if b.call(JOY_BUTTON_DPAD_DOWN) else 0.0) - (1.0 if b.call(JOY_BUTTON_DPAD_UP) else 0.0)
	if dx != 0.0 or dy != 0.0:
		var l := J.hypot(dx, dy)
		ax = dx / l
		ay = dy / l
	pad["x"] = ax
	pad["y"] = ay
	# A (bas) = frapper, B (droite) = dash, X (gauche) = chanter : indices du bouton « Xbox » de Godot
	var now: Array = []
	for i in range(16):
		now.append(b.call(i))
	pad["strike"] = 1 if now[JOY_BUTTON_A] else 0
	pad["dash"] = 1 if now[JOY_BUTTON_B] else 0
	pad["sing"] = 1 if now[JOY_BUTTON_X] else 0
	var was := func(i: int) -> bool: return pad_prev.size() > i and pad_prev[i]
	if not ui_only:
		if now[JOY_BUTTON_B] and not was.call(JOY_BUTTON_B): ev["dash"] += 1
		if now[JOY_BUTTON_A] and not was.call(JOY_BUTTON_A): ev["strike"] += 1
		if now[JOY_BUTTON_X] and not was.call(JOY_BUTTON_X): ev["sing"] += 1
		if now[JOY_BUTTON_RIGHT_SHOULDER] and not was.call(JOY_BUTTON_RIGHT_SHOULDER): ev["next"] += 1
		if now[JOY_BUTTON_LEFT_SHOULDER] and not was.call(JOY_BUTTON_LEFT_SHOULDER): ev["prev"] += 1
	if now[JOY_BUTTON_START] and not was.call(JOY_BUTTON_START): ev["pause"] += 1
	if now[JOY_BUTTON_A] and not was.call(JOY_BUTTON_A): ev["ok"] += 1
	for i in range(16):
		if now[i] and not was.call(i) and i != JOY_BUTTON_START:
			ev["any"] += 1
	pad_prev = now

# Vecteur de déplacement : longueur 1 au maximum, diagonales comprises. La source la plus engagée l'emporte.
func move() -> Dictionary:
	var kx: float = kb["right"] - kb["left"]
	var ky: float = kb["down"] - kb["up"]
	if kx != 0.0 or ky != 0.0:
		var l := J.hypot(kx, ky)
		kx /= l
		ky /= l
	var best := {"x": kx, "y": ky}
	var bm := J.hypot(kx, ky)
	var mm := J.hypot(pad["x"], pad["y"])
	if mm > bm:
		best = {"x": pad["x"], "y": pad["y"]}
	return best
