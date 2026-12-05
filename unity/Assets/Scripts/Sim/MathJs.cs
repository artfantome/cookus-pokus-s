// Les fonctions numériques dont le résultat doit être celui de JavaScript (V8), au dernier bit près.
using System;
using System.Globalization;

namespace CookusPokus.Sim
{
    public static class MathJs
    {
        public static readonly CultureInfo Inv = CultureInfo.InvariantCulture;

        /// <summary>Math.hypot de V8 : normalisé, somme de Kahan. Différent de Math.Sqrt(x*x+y*y) dans ~38 % des cas.</summary>
        public static double Hypot(double x, double y)
        {
            double a = Math.Abs(x), b = Math.Abs(y), mx = Math.Max(a, b);
            if (mx == 0.0) return 0.0;
            double sum = 0.0, comp = 0.0;
            for (int k = 0; k < 2; k++)
            {
                double n = (k == 0 ? a : b) / mx;
                double s = n * n - comp;
                double p = sum + s;
                comp = (p - sum) - s;
                sum = p;
            }
            return Math.Sqrt(sum) * mx;
        }

        /// <summary>Math.round : floor(x + 0.5). (.NET Math.Round arrondit au pair : différent.)</summary>
        public static double Round(double x) => Math.Floor(x + 0.5);

        public static bool IsInteger(object v) => v is double d && !double.IsInfinity(d) && !double.IsNaN(d) && Math.Floor(d) == d;

        /// <summary>Number(v) de JavaScript pour ce que la sauvegarde rencontre ; NaN si illisible.</summary>
        public static double ToNum(object v)
        {
            switch (v)
            {
                case double d: return d;
                case int i: return i;
                case bool b: return b ? 1 : 0;
                case null: return 0;
                case string s:
                    s = s.Trim();
                    if (s.Length == 0) return 0;
                    return double.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out double r) ? r : double.NaN;
            }
            return double.NaN;
        }
    }
}
