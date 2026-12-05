# Captures d'écran du jeu dans le vrai moteur (nécessite un affichage : xvfb-run) :
#   xvfb-run -a -s "-screen 0 1280x720x24" godot --path godot --rendering-driver opengl3 --script res://tests/capture.gd -- --test sortie/
# Écrit des PNG 384 x 216 (et x3) dans le dossier donné (défaut : captures/).
extends SceneTree

const Main = preload("res://scenes/main.tscn")
var main: Node2D
var out := "captures/"

func shot(name: String) -> void:
	main.queue_redraw()
	await process_frame
	await process_frame
	await RenderingServer.frame_post_draw
	var img := root.get_viewport().get_texture().get_image()
	DirAccess.make_dir_recursive_absolute(out)
	img.save_png(out + name + ".png")
	print("capture ", name, " ", img.get_size())

func cmd(mx: float, my: float, flags: int = 0) -> void:
	pass

func run(n: int, keys: Array = []) -> void:
	for k in keys:
		main.ent.kb[k] = 1
	main.manual = true
	for i in range(n):
		main.frame_step()
	for k in keys:
		main.ent.kb[k] = 0

func _initialize() -> void:
	for a in OS.get_cmdline_user_args():
		if a.ends_with("/"):
			out = a
	main = Main.instantiate()
	root.add_child(main)
	await process_frame
	main.manual = true
	await shot("01_debut")
	main.start_run(7, 0)
	main.view.seen["start"] = 1
	run(1)
	await shot("02_salle1")
	main.tune["noFire"] = 1.0
	main.ent.set_ui_only(false)
	run(60, ["up", "left"])
	main.ent.kb["sing"] = 1
	run(50)
	await shot("03_chant")
	main.ent.kb["sing"] = 0
	main.tune["noFire"] = 0.0
	run(300)
	await shot("04_salle1_tirs")
	main.start_run(3, 4)
	run(150)
	await shot("05_paroles_refus")
	main.say_advance()
	main.say_advance()
	main.say_advance()
	main.say_advance()
	run(5)
	main.say_advance()
	run(600, ["right"])
	await shot("06_refus")
	main.g["refus"] = 25.0
	run(120)
	await shot("07_refus_phase5")
	main.pause_game()
	await shot("08_pause")
	main.open_panel()
	main.panel_sel = 12
	await shot("09_reglages")
	main.close_panel()
	main.resume_game()
	main.g["p"]["hp"] = 0.0
	run(2)
	run(80)
	await shot("10_mort")
	quit(0)
