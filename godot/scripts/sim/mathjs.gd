# Les fonctions numériques dont le résultat doit être celui de JavaScript (V8), au dernier bit près.
extends RefCounted

# Math.hypot de V8 : algorithme normalisé avec somme de Kahan. Ce n'est PAS sqrt(x*x + y*y) (38 % des cas diffèrent au dernier bit).
static func hypot(x: float, y: float) -> float:
	var a := absf(x)
	var b := absf(y)
	var mx := maxf(a, b)
	if mx == 0.0:
		return 0.0
	var sum := 0.0
	var comp := 0.0
	for v in [a, b]:
		var n: float = v / mx
		var s: float = n * n - comp
		var p := sum + s
		comp = (p - sum) - s
		sum = p
	return sqrt(sum) * mx

# Math.round : floor(x + 0.5) (GDScript round() arrondit loin de zéro, .NET au pair : tous deux différents).
static func jsround(x: float) -> float:
	return floorf(x + 0.5)

# Nombre(v) de JavaScript, limité à ce que la sauvegarde rencontre : NaN devient 0 ici (isFinite faux -> 0).
static func to_num(v) -> float:
	match typeof(v):
		TYPE_INT, TYPE_FLOAT:
			return float(v)
		TYPE_BOOL:
			return 1.0 if v else 0.0
		TYPE_STRING:
			var s: String = (v as String).strip_edges()
			if s == "":
				return 0.0
			if s.is_valid_float():
				return s.to_float()
			return NAN
		TYPE_NIL:
			return 0.0
	return NAN

static func is_integer(v) -> bool:
	return (typeof(v) == TYPE_INT) or (typeof(v) == TYPE_FLOAT and is_finite(v) and floorf(v) == v)
