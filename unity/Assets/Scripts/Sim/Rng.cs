// Générateur xorshift32 : même graine, même suite que la version web (src/rng.js) et que le portage Godot.
namespace CookusPokus.Sim
{
    public sealed class Rng
    {
        uint s;
        public Rng(long seed)
        {
            unchecked
            {
                s = (uint)(seed & 0xFFFFFFFFL);
                s ^= s >> 16; s *= 0x85ebca6bu;
                s ^= s >> 13; s *= 0xc2b2ae35u;
                s ^= s >> 16;
                if (s == 0) s = 0x9e3779b9u;
            }
        }
        public uint State => s;
        /// <summary>Tirage dans [0, 1[ : s / 2^32, exact en double.</summary>
        public double Next()
        {
            unchecked
            {
                s ^= s << 13; s ^= s >> 17; s ^= s << 5;
                return s / 4294967296.0;
            }
        }
    }
}
