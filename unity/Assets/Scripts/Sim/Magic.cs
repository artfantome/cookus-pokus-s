// Le chant : loi des fréquences, 5 mémoires chantées, accord (src/magic.js).
using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;

namespace CookusPokus.Sim
{
    public static class Magic
    {
        /// <summary>Arcane de chaque chant (index 0 à 4). Noms et accords : donnees/chants.json.</summary>
        public static readonly int[] CHANT_ARCS = { 1, 4, 47, 46, 78 };

        static Dictionary<string, object> cache;
        public static Dictionary<string, object> Chants() => cache ?? (cache = Json.Obj(Cfg.Data("chants")));
        public static void ResetCache() { cache = null; }

        public static string ChantName(int k) => (string)Json.Obj(Json.Arr(Chants()["chants"])[k])["name"];

        public static double HzOf(double n) => Cfg.HZ1 * Math.Pow(2.0, -(n - 1.0) / Cfg.ARC_STEPS);

        static readonly Regex NameRx = new Regex("^([A-G][#b]?)(.*)$");
        static readonly Regex BaseRx = new Regex("^[A-G][#b]?");

        public static double[] ChordFreqs(string name, string baseNote, double f0)
        {
            var notes = Json.Obj(Chants()["notes"]);
            var qual = Json.Obj(Chants()["qualite"]);
            var m = NameRx.Match(name);
            if (!m.Success || !notes.ContainsKey(m.Groups[1].Value) || !notes.ContainsKey(baseNote)) return new[] { f0 };
            int dd = (((int)Json.Num(notes[m.Groups[1].Value]) - (int)Json.Num(notes[baseNote])) % 12 + 12) % 12;
            var q = Json.Arr(qual.ContainsKey(m.Groups[2].Value) ? qual[m.Groups[2].Value] : qual[""]);
            var o = new double[q.Count];
            for (int i = 0; i < o.Length; i++) o[i] = f0 * Math.Pow(2.0, (dd + Json.Num(q[i])) / 12.0);
            return o;
        }

        /// <summary>Accords du chant k en fréquences, ou null si l'arcane n'a pas de progression écrite.</summary>
        public static double[][] SongChords(int k)
        {
            var c = Json.Obj(Json.Arr(Chants()["chants"])[k]);
            if (c["chords"] == null) return null;
            var ch = Json.Arr(c["chords"]);
            string b = BaseRx.Match((string)ch[0]).Value;
            var o = new double[ch.Count][];
            for (int i = 0; i < o.Length; i++) o[i] = ChordFreqs((string)ch[i], b, HzOf(Json.Num(c["arc"])) / 2.0);
            return o;
        }

        public static double AccordOf(double chantArc, double targetArc, double range) => Math.Max(0.0, 1.0 - Math.Abs(chantArc - targetArc) / Math.Max(1.0, range));

        public static int BestChant(double targetArc, double range)
        {
            int best = 0; double ba = -1.0;
            for (int i = 0; i < CHANT_ARCS.Length; i++)
            {
                double a = AccordOf(CHANT_ARCS[i], targetArc, range);
                if (a > ba + 1e-9) { ba = a; best = i; }
            }
            return best;
        }

        public static string FmtHz(double hz) => hz.ToString("F2", MathJs.Inv).Replace('.', ',');
        public static string FmtArc(int n) => n.ToString(MathJs.Inv).PadLeft(2, '0');

        public static string FmtTime(double t)
        {
            double tt = Math.Floor(Math.Max(0.0, t) * 10.0 + 0.5);
            double m = Math.Floor(tt / 600.0);
            double s = (tt - m * 600.0) / 10.0;
            string sec = s.ToString("F1", MathJs.Inv);
            if (sec.Length < 4) sec = "0" + sec;
            return ((int)m).ToString(MathJs.Inv).PadLeft(2, '0') + ":" + sec;
        }
    }
}
