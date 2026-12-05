// Lecteur / écrivain JSON minimal, sans UnityEngine : les nombres sont lus en double avec la culture invariante (jamais la virgule française).
// Types rendus : Dictionary<string, object>, List<object>, double, string, bool, null.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace CookusPokus.Sim
{
    public static class Json
    {
        public static object Parse(string s)
        {
            int i = 0;
            try
            {
                object v = Value(s, ref i);
                Blanks(s, ref i);
                return i == s.Length ? v : Fail.Instance;
            }
            catch (Exception) { return Fail.Instance; }
        }

        /// <summary>Marqueur renvoyé par Parse quand le texte est illisible (distinct de null, qui est une valeur JSON valide).</summary>
        public sealed class Fail { public static readonly Fail Instance = new Fail(); }

        static void Blanks(string s, ref int i) { while (i < s.Length && (s[i] == ' ' || s[i] == '\t' || s[i] == '\r' || s[i] == '\n')) i++; }

        static object Value(string s, ref int i)
        {
            Blanks(s, ref i);
            char c = s[i];
            if (c == '{')
            {
                var d = new Dictionary<string, object>();
                i++; Blanks(s, ref i);
                if (s[i] == '}') { i++; return d; }
                while (true)
                {
                    Blanks(s, ref i);
                    string k = Str(s, ref i);
                    Blanks(s, ref i);
                    if (s[i++] != ':') throw new FormatException();
                    d[k] = Value(s, ref i);
                    Blanks(s, ref i);
                    if (s[i] == ',') { i++; continue; }
                    if (s[i] == '}') { i++; return d; }
                    throw new FormatException();
                }
            }
            if (c == '[')
            {
                var l = new List<object>();
                i++; Blanks(s, ref i);
                if (s[i] == ']') { i++; return l; }
                while (true)
                {
                    l.Add(Value(s, ref i));
                    Blanks(s, ref i);
                    if (s[i] == ',') { i++; continue; }
                    if (s[i] == ']') { i++; return l; }
                    throw new FormatException();
                }
            }
            if (c == '"') return Str(s, ref i);
            if (string.CompareOrdinal(s, i, "true", 0, 4) == 0) { i += 4; return true; }
            if (string.CompareOrdinal(s, i, "false", 0, 5) == 0) { i += 5; return false; }
            if (string.CompareOrdinal(s, i, "null", 0, 4) == 0) { i += 4; return null; }
            int j = i;
            while (j < s.Length && "+-0123456789.eE".IndexOf(s[j]) >= 0) j++;
            if (j == i) throw new FormatException();
            double v = double.Parse(s.Substring(i, j - i), NumberStyles.Float, CultureInfo.InvariantCulture);
            i = j;
            return v;
        }

        static string Str(string s, ref int i)
        {
            if (s[i] != '"') throw new FormatException();
            i++;
            var b = new StringBuilder();
            while (true)
            {
                char c = s[i++];
                if (c == '"') return b.ToString();
                if (c != '\\') { b.Append(c); continue; }
                char e = s[i++];
                switch (e)
                {
                    case 'n': b.Append('\n'); break;
                    case 't': b.Append('\t'); break;
                    case 'r': b.Append('\r'); break;
                    case 'b': b.Append('\b'); break;
                    case 'f': b.Append('\f'); break;
                    case 'u': b.Append((char)Convert.ToInt32(s.Substring(i, 4), 16)); i += 4; break;
                    default: b.Append(e); break;
                }
            }
        }

        public static string Stringify(object o)
        {
            var b = new StringBuilder();
            Write(b, o);
            return b.ToString();
        }

        static void Write(StringBuilder b, object o)
        {
            switch (o)
            {
                case null: b.Append("null"); break;
                case bool v: b.Append(v ? "true" : "false"); break;
                case string v:
                    b.Append('"');
                    foreach (char c in v)
                    {
                        if (c == '"') b.Append("\\\""); else if (c == '\\') b.Append("\\\\"); else if (c == '\n') b.Append("\\n");
                        else if (c == '\r') b.Append("\\r"); else if (c == '\t') b.Append("\\t"); else if (c < 32) b.Append("\\u").Append(((int)c).ToString("x4")); else b.Append(c);
                    }
                    b.Append('"');
                    break;
                case double v: b.Append(v.ToString("R", CultureInfo.InvariantCulture)); break;
                case int v: b.Append(v.ToString(CultureInfo.InvariantCulture)); break;
                case long v: b.Append(v.ToString(CultureInfo.InvariantCulture)); break;
                case System.Collections.IDictionary d:
                    b.Append('{');
                    bool first = true;
                    foreach (System.Collections.DictionaryEntry e in d) { if (!first) b.Append(','); first = false; Write(b, (string)e.Key); b.Append(':'); Write(b, e.Value); }
                    b.Append('}');
                    break;
                case System.Collections.IEnumerable l:
                    b.Append('[');
                    bool f2 = true;
                    foreach (object x in l) { if (!f2) b.Append(','); f2 = false; Write(b, x); }
                    b.Append(']');
                    break;
                default: throw new ArgumentException("type JSON inconnu : " + o.GetType());
            }
        }

        // ── accès tolérants (JSON → types) ──
        public static double Num(object o) => o is double d ? d : o is int i ? i : o is long l ? l : 0.0;
        public static Dictionary<string, object> Obj(object o) => (Dictionary<string, object>)o;
        public static List<object> Arr(object o) => (List<object>)o;
    }
}
