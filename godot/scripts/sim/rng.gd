# Générateur xorshift32 : même graine, même suite que la version web (src/rng.js).
# Les entiers GDScript font 64 bits : on masque à 32 bits après chaque décalage et chaque produit.
extends RefCounted

const M := 0xFFFFFFFF
var s: int = 0

func _init(seed_value: int) -> void:
	s = seed_value & M
	s ^= s >> 16
	s = (s * 0x85ebca6b) & M
	s ^= s >> 13
	s = (s * 0xc2b2ae35) & M
	s ^= s >> 16
	s &= M
	if s == 0:
		s = 0x9e3779b9

# Tirage dans [0, 1[ en double, comme `s / 4294967296` côté web.
func next() -> float:
	s ^= (s << 13) & M
	s ^= s >> 17
	s ^= (s << 5) & M
	return float(s) / 4294967296.0
