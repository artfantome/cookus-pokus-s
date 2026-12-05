# Constantes de la tranche jouable (miroir de donnees/config.json, vérifié par tests/lancer_tests.gd).
extends RefCounted

const W := 384.0
const H := 216.0
const T := 8.0
const STEP := 1.0 / 60.0
const PLAY_B := 192.0
const HP_MAX := 20.0
const HIT := 2.0
const INVULN := 1.2
const HURT_HALF := 3.0
const BODY_HALF := 4.0
const REFUS_MAX := 100.0
const SING_GAIN := 5.0
const SING_HEAL := 1.0
const FLEE_UP := 10.0
const BOSS_START := 100.0
const PHASES := 5
const PHASE_ARC := [2, 4, 47, 46, 78]
const ROOM_HEAL := 6.0
const CALM_PER_SONG := 0.25
const SHOT_SPEED := 260.0
const SHOT_HALF := 2.0
const EM_HALF := 7.0
const BOSS_HALF := 9.0
const EM_HP := 4
const FRAG_R := 8.0
const SING_CD := 0.5
const SING_BUF := 0.2
const HZ1 := 717.17
const ARC_STEPS := 90.0

# Réglages par défaut (donnees/config.json "defaults") : chargés à la demande.
static func load_json(path: String):
	var f := FileAccess.open(path, FileAccess.READ)
	if f == null:
		push_error("fichier introuvable : " + path)
		return null
	return JSON.parse_string(f.get_as_text())

static func defaults() -> Dictionary:
	return load_json("res://donnees/config.json")["defaults"].duplicate()

static func ranges() -> Dictionary:
	return load_json("res://donnees/config.json")["ranges"]

static func salles() -> Array:
	return load_json("res://donnees/salles.json")
