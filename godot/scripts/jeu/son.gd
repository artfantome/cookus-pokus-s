# Sons synthétisés (aucun fichier audio) : mêmes fonctions et même volume que src/audio.js.
# Un chant joue les accords de son arcane (ou la note de l'arcane s'il n'a pas de progression). Les échantillons sont calculés une fois puis gardés.
extends Node
const M = preload("res://scripts/sim/magic.gd")

const RATE := 22050
var muted := false
var stats := {"beeps": 0, "notes": 0, "songs": 0, "last": 0.0}
var _pool: Array = []
var _next := 0
var _song: AudioStreamPlayer
var _cache: Dictionary = {}

func _ready() -> void:
	for i in range(8):
		var p := AudioStreamPlayer.new()
		add_child(p)
		_pool.append(p)
	_song = AudioStreamPlayer.new()
	add_child(_song)

func set_muted(m: bool) -> void:
	muted = m
	if muted:
		stop_song()

static func _osc(w: String, ph: float) -> float:
	var f := fposmod(ph, 1.0)
	match w:
		"square":
			return 1.0 if f < 0.5 else -1.0
		"sawtooth":
			return 2.0 * f - 1.0
		"triangle":
			return 4.0 * absf(f - 0.5) - 1.0
	return sin(f * TAU)

static func _to_stream(buf: PackedFloat32Array) -> AudioStreamWAV:
	var bytes := PackedByteArray()
	bytes.resize(buf.size() * 2)
	for i in range(buf.size()):
		bytes.encode_s16(i * 2, int(clampf(buf[i], -1.0, 1.0) * 32767.0))
	var s := AudioStreamWAV.new()
	s.format = AudioStreamWAV.FORMAT_16_BITS
	s.mix_rate = RATE
	s.stereo = false
	s.data = bytes
	return s

# Enveloppe exponentielle de a vers b entre t0 et t1 (comme exponentialRampToValueAtTime).
static func _expramp(a: float, b: float, u: float) -> float:
	return a * pow(b / a, clampf(u, 0.0, 1.0))

func _beep_stream(f: float, t: float, w: String) -> AudioStreamWAV:
	var key := "b%s:%s:%s" % [f, t, w]
	if _cache.has(key):
		return _cache[key]
	var n := int(t * RATE)
	var buf := PackedFloat32Array()
	buf.resize(n)
	for i in range(n):
		buf[i] = _osc(w, f * i / RATE) * _expramp(0.04, 1e-4, float(i) / n)
	var s := _to_stream(buf)
	_cache[key] = s
	return s

func _play(s: AudioStream) -> void:
	var p: AudioStreamPlayer = _pool[_next]
	_next = (_next + 1) % _pool.size()
	p.stream = s
	p.play()

func beep(f: float = 440.0, t: float = 0.08, w: String = "square") -> void:
	if muted:
		return
	stats["beeps"] += 1
	stats["last"] = f
	_play(_beep_stream(f, t, w))

# Petite suite de notes : [[fréquence, délai en s], ...] ; chaque note dure 0,09 s.
func notes(list: Array, w: String = "triangle") -> void:
	if muted:
		return
	stats["notes"] += 1
	var key := "n%s:%s" % [str(list), w]
	if not _cache.has(key):
		var total := 0.0
		for fd in list:
			total = maxf(total, fd[1] + 0.1)
		var n := int(total * RATE)
		var buf := PackedFloat32Array()
		buf.resize(n)
		for fd in list:
			var i0 := int(fd[1] * RATE)
			var len := int(0.09 * RATE)
			for i in range(len):
				var u := float(i) / RATE
				var env := _expramp(1e-4, 0.045, u / 0.01) if u < 0.01 else _expramp(0.045, 1e-4, (u - 0.01) / 0.08)
				if i0 + i < n:
					buf[i0 + i] += _osc(w, fd[0] * u) * env
		_cache[key] = _to_stream(buf)
	_play(_cache[key])

func stop_song() -> void:
	if _song != null and _song.playing:
		_song.stop()

# Joue le chant k sur `dur` secondes : ses accords l'un après l'autre (ou sa note unique).
func start_song(k: int, dur: float) -> void:
	if muted:
		return
	stats["songs"] += 1
	var key := "s%d:%s" % [k, dur]
	if not _cache.has(key):
		var chords = M.song_chords(k)
		var sets: Array = chords if chords != null else [[M.hz_of(float(M.CHANT_ARCS[k]))]]
		var seg: float = dur / sets.size()
		var n := int((dur * 1.1 + 0.05) * RATE)
		var buf := PackedFloat32Array()
		buf.resize(n)
		for si in range(sets.size()):
			var fs: Array = sets[si]
			var amp := 0.05 / sqrt(float(fs.size()))
			var i0 := int((0.01 + si * seg) * RATE)
			var len := int(seg * 1.05 * RATE)
			for f in fs:
				for i in range(len):
					var u := float(i) / RATE
					var env := _expramp(1e-4, amp, u / 0.03) if u < 0.03 else _expramp(amp, 1e-4, (u - 0.03) / (seg * 1.05 - 0.03))
					if i0 + i < n:
						buf[i0 + i] += _osc("triangle" if chords != null else "sine", f * u) * env
		_cache[key] = _to_stream(buf)
	_song.stream = _cache[key]
	_song.play()
