# Parcours automatique de la couche jouable (sans affichage) : écrans, pause, réglages, mort, victoire, sauvegarde.
#   godot --headless --path godot --script res://tests/jeu_fumee.gd
extends SceneTree

const Main = preload("res://scenes/main.tscn")
var main: Node2D
var fails := 0

func ok(cond: bool, name: String) -> void:
	if cond:
		print("✓ ", name)
	else:
		fails += 1
		print("✗ ", name)

func run(n: int) -> void:
	for i in range(n):
		main.frame_step()

func press(name: String) -> void:
	main.ent.ev[name] += 1

func _initialize() -> void:
	main = Main.instantiate()
	root.add_child(main)
	await process_frame
	main.manual = true
	main.persist = false
	ok(main.scene == "start", "écran de départ")
	press("ok")
	run(1)
	ok(main.scene == "play", "Entrée lance l'expédition")
	main.ent.kb["up"] = 1
	main.ent.kb["strike"] = 1
	run(120)
	ok(main.g["n"]["strikes"] > 0 and main.g["p"]["y"] < 172.0, "déplacement et tirs")
	main.ent.kb["up"] = 0
	main.ent.kb["strike"] = 0
	press("pause")
	run(1)
	ok(main.scene == "pause", "pause")
	press("settings")
	run(1)
	ok(main.panel_open, "panneau de réglages")
	press("right")
	run(1)
	var changed: bool = main.tune["walk"] != 120.0
	ok(changed, "réglage modifié à la flèche droite")
	press("settings")
	run(1)
	press("pause")
	run(1)
	ok(main.scene == "play" and not main.panel_open, "reprise")
	main.tune = main.defaults.duplicate()
	main.g["tune"] = main.tune
	# mort
	main.g["p"]["hp"] = 0.0
	run(1)
	ok(main.g["over"] == "dead", "mort détectée")
	run(80)
	ok(main.scene == "dead", "écran de fin (mort)")
	ok(main.save["runs"] == 1, "expédition enregistrée")
	run(50)
	press("any")
	run(1)
	ok(main.scene == "play", "n'importe quelle touche relance")
	# victoire : le Refus
	main.start_run(5, 4)
	run(1)
	ok(main.scene == "say", "paroles du Refus au début du combat")
	for i in range(6):
		run(120)
		main.say_advance()
		if main.scene == "play":
			break
	ok(main.scene == "play", "le combat commence après les paroles")
	main.g["refus"] = 0.0
	run(1)
	ok(main.g["over"] == "won", "Refus apaisé : victoire")
	run(100)
	ok(main.scene == "say" and main.say_done == "won", "paroles de victoire")
	for i in range(6):
		run(120)
		main.say_advance()
	ok(main.scene == "won", "écran de victoire")
	ok(main.save["wins"] == 1 and main.save["arcanes"].has(2), "victoire et arcane 02 enregistrés")
	# partie jouée entièrement par un bot simple, 3 expéditions, sans erreur
	for r in range(3):
		main.start_run(100 + r, 0)
		main.tune["density"] = 1.0
		var steps := 0
		while main.scene != "dead" and main.scene != "won" and steps < 12000:
			if main.scene == "say":
				main.say_advance()
			var g: Dictionary = main.g
			main.ent.kb["sing"] = 1 if int(g["t"] * 60.0) % 200 < 140 else 0
			main.ent.kb["strike"] = 0
			main.ent.kb["left"] = 1 if (steps / 90) % 2 == 0 else 0
			main.ent.kb["right"] = 1 - main.ent.kb["left"]
			run(1)
			steps += 1
		for k in main.ent.kb.keys():
			main.ent.kb[k] = 0
		ok(steps > 100, "expédition au bot %d : %d pas, écran %s" % [r, steps, main.scene])
	main.queue_redraw()
	await process_frame
	if fails > 0:
		print("✗ %d contrôle(s) en échec" % fails)
		quit(1)
	else:
		print("✓ parcours de jeu complet sans erreur")
		quit(0)
