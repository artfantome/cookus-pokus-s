// Générateur pseudo-aléatoire xorshift32 : même graine, même suite (tests reproductibles).
export function makeRng(seed) {
  let s = seed >>> 0;
  // Mélange de la graine (finaliseur de murmur3) : sans lui, les petites graines (1, 2, 3…) donnent des premiers tirages minuscules et collés.
  s ^= s >>> 16; s = Math.imul(s, 0x85ebca6b) >>> 0;
  s ^= s >>> 13; s = Math.imul(s, 0xc2b2ae35) >>> 0;
  s ^= s >>> 16; s >>>= 0;
  if (!s) s = 0x9e3779b9;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}
