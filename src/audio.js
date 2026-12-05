// Sons synthétisés (aucun fichier audio) : même fonction beep() que la V5.5, même volume.
// Un chant joue les accords de son arcane (progression lue dans le texte de l'arcane par la V5.7) ; sans accords, la note de l'arcane.
import { CHANTS, hzOf, songChords } from './magic.js';

let ac = null;
let muted = false;
let song = null;          // chant en cours : { out } (nœud de gain qu'on coupe pour l'interrompre)

// Compteurs pour les tests automatiques : combien de sons ont été vraiment émis (rien n'est compté en sourdine).
export const audioStats = { beeps: 0, notes: 0, songs: 0, last: 0 };

export function setMuted(m) { muted = !!m; if (muted) stopSong(); }
export function isMuted() { return muted; }

function actx() {
  ac = ac || new (window.AudioContext || window.webkitAudioContext)();
  if (ac.state === 'suspended') ac.resume();
  return ac;
}

export function beep(f = 440, t = 0.08, w = 'square') {
  if (muted) return;
  audioStats.beeps++; audioStats.last = f;
  try {
    const a = actx();
    const o = a.createOscillator(), v = a.createGain();
    o.type = w; o.frequency.value = f; v.gain.value = 0.04;
    o.connect(v); v.connect(a.destination);
    o.start();
    v.gain.exponentialRampToValueAtTime(1e-4, a.currentTime + t);
    o.stop(a.currentTime + t);
  } catch (e) { /* pas de son : le jeu continue */ }
}

// Petite suite de notes (apaisement, salle résolue...) : [fréquence, délai en s] ; chaque note dure 0,09 s.
export function notes(list, w = 'triangle') {
  if (muted) return;
  audioStats.notes++;
  try {
    const a = actx();
    list.forEach(([f, d]) => {
      const o = a.createOscillator(), v = a.createGain(), t0 = a.currentTime + d;
      o.type = w; o.frequency.value = f;
      v.gain.setValueAtTime(1e-4, t0);
      v.gain.exponentialRampToValueAtTime(0.045, t0 + 0.01);
      v.gain.exponentialRampToValueAtTime(1e-4, t0 + 0.09);
      o.connect(v); v.connect(a.destination);
      o.start(t0); o.stop(t0 + 0.1);
    });
  } catch (e) { /* idem */ }
}

export function stopSong() {
  if (!song) return;
  try { song.out.gain.setTargetAtTime(0, ac.currentTime, 0.02); } catch (e) { /* idem */ }
  song = null;
}

// Joue le chant k sur `dur` secondes : ses accords l'un après l'autre (ou sa note unique).
export function startSong(k, dur) {
  if (muted) return;
  audioStats.songs++;
  try {
    const a = actx();
    stopSong();
    const out = a.createGain(); out.gain.value = 1; out.connect(a.destination);
    const chords = songChords(k);
    const sets = chords || [[hzOf(CHANTS[k].arc)]];
    const seg = dur / sets.length, t0 = a.currentTime + 0.01;
    sets.forEach((fs, i) => {
      const at = t0 + i * seg, amp = 0.05 / Math.sqrt(fs.length);
      fs.forEach(f => {
        const o = a.createOscillator(), v = a.createGain();
        o.type = chords ? 'triangle' : 'sine'; o.frequency.value = f;
        v.gain.setValueAtTime(1e-4, at);
        v.gain.exponentialRampToValueAtTime(amp, at + 0.03);
        v.gain.exponentialRampToValueAtTime(1e-4, at + seg * 1.05);
        o.connect(v); v.connect(out);
        o.start(at); o.stop(at + seg * 1.1);
      });
    });
    song = { out };
  } catch (e) { /* idem */ }
}
