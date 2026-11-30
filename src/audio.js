// Sons synthétisés (aucun fichier audio) : même fonction beep() que la V5.5, même volume.
let ac = null;
let muted = false;

export function setMuted(m) { muted = !!m; }
export function isMuted() { return muted; }

export function beep(f = 440, t = 0.08, w = 'square') {
  if (muted) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === 'suspended') ac.resume();
    const o = ac.createOscillator(), v = ac.createGain();
    o.type = w; o.frequency.value = f; v.gain.value = 0.04;
    o.connect(v); v.connect(ac.destination);
    o.start();
    v.gain.exponentialRampToValueAtTime(1e-4, ac.currentTime + t);
    o.stop(ac.currentTime + t);
  } catch (e) { /* pas de son : le jeu continue */ }
}
