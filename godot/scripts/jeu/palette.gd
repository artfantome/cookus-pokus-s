# Palette de la V5.5 (src/render.js), couleurs en hexadécimal.
extends RefCounted

const FLOOR := Color("#0d0a1a")
const GRID := Color("#120d22")
const WALL := Color("#241a38")
const WALL_HI := Color("#3b2c58")
const EDGE := Color("#000000")
const INK := Color("#f4ead0")
const DIM := Color("#8b86a0")
const RED := Color("#ff3b1f")
const GRN := Color("#4cd04c")
const GOLD := Color("#ffcf30")
const ORG := Color("#ff8c2b")
const TRACK := Color("#2a2140")
const BG := Color("#07060c")
const TEAL := Color("#1fd6c1")
const PINK := Color("#ff7ac8")
const WHITE := Color("#ffffff")
const CALM := Color("#9fe8ff")
const SHADE := Color(0.027, 0.024, 0.047, 0.78)
const HIT_TXT := Color("#ff7a5a")

# Couleur d'un accord : vert = juste, or = ça passe, orange = à peine, gris = rien.
static func acc_color(a: float) -> Color:
	if a >= 0.75:
		return GRN
	if a >= 0.4:
		return GOLD
	if a > 0.0:
		return ORG
	return DIM
