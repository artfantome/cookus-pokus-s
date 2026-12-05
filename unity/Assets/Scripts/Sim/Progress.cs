// Sauvegarde v2 (src/progress.js). `store` est un dictionnaire clé -> texte (la vue le range dans PlayerPrefs ou un fichier).
using System;
using System.Collections.Generic;

namespace CookusPokus.Sim
{
    public sealed class Save
    {
        public List<int> arcanes = new List<int>();
        public int fragments, runs, wins;
        public double bestTime, bestWin;
        public int bestRooms;
        public bool hasIgnore, ignoreV1;

        public Dictionary<string, object> ToObject()
        {
            var o = new Dictionary<string, object>
            {
                ["v"] = 2.0,
                ["arcanes"] = arcanes.ConvertAll(a => (object)(double)a),
                ["fragments"] = (double)fragments, ["runs"] = (double)runs, ["wins"] = (double)wins,
                ["best"] = new Dictionary<string, object> { ["time"] = bestTime, ["rooms"] = (double)bestRooms, ["win"] = bestWin },
            };
            if (hasIgnore) o["ignoreV1"] = ignoreV1;
            return o;
        }
    }

    public sealed class RunResult { public List<int> newArcs = new List<int>(); public bool newBestTime, newBestRooms, newBestWin; }
    public sealed class RunIn { public double time; public double rooms; public List<int> arcs = new List<int>(); public double frags; public bool won; }

    public static class Progress
    {
        public const string SAVE_V2 = "cps_save_v2", SAVE_V1 = "cps_save_v1", OLD_BEST = "cps_v6_best";

        static bool IsArc(object n) => MathJs.IsInteger(n) && (double)n >= 1 && (double)n <= 91;
        static int Nat(object v) { double x = MathJs.ToNum(v); return !double.IsNaN(x) && !double.IsInfinity(x) && x > 0 ? (int)Math.Floor(x) : 0; }
        static double Num(object v) { double x = MathJs.ToNum(v); return !double.IsNaN(x) && !double.IsInfinity(x) && x > 0 ? Math.Floor(x * 10.0 + 0.5) / 10.0 : 0.0; }

        static object ReadJson(Dictionary<string, string> store, string key)
        {
            if (!store.TryGetValue(key, out string raw) || raw == "") return null;
            object o = Json.Parse(raw);
            return o is Json.Fail ? null : o;
        }

        static void AddArcs(Save s, object list)
        {
            if (!(list is List<object> l)) return;
            foreach (object n in l) if (IsArc(n) && !s.arcanes.Contains((int)(double)n)) s.arcanes.Add((int)(double)n);
            s.arcanes.Sort();
        }

        public static Save Load(Dictionary<string, string> store)
        {
            var s = new Save();
            var v2 = ReadJson(store, SAVE_V2) as Dictionary<string, object>;
            if (v2 != null)
            {
                AddArcs(s, v2.TryGetValue("arcanes", out object a) ? a : null);
                s.fragments = Nat(v2.TryGetValue("fragments", out object fr) ? fr : null);
                s.runs = Nat(v2.TryGetValue("runs", out object ru) ? ru : null);
                s.wins = Nat(v2.TryGetValue("wins", out object wi) ? wi : null);
                if (v2.TryGetValue("best", out object bo) && bo is Dictionary<string, object> b)
                {
                    s.bestTime = Num(b.TryGetValue("time", out object bt) ? bt : null);
                    s.bestRooms = Math.Min(5, Nat(b.TryGetValue("rooms", out object br) ? br : null));
                    s.bestWin = Num(b.TryGetValue("win", out object bw) ? bw : null);
                }
            }
            else s.bestTime = Num(store.TryGetValue(OLD_BEST, out string ob) ? ob : null);
            s.hasIgnore = true;
            s.ignoreV1 = v2 != null && v2.TryGetValue("ignoreV1", out object ig) && ig is bool igb && igb;
            if (!s.ignoreV1 && ReadJson(store, SAVE_V1) is Dictionary<string, object> v1) AddArcs(s, v1.TryGetValue("u", out object u) ? u : null);
            return s;
        }

        public static void Write(Dictionary<string, string> store, Save s) { store[SAVE_V2] = Json.Stringify(s.ToObject()); }

        /// <summary>Efface tout ce qui vient de la V6 (la v1 n'est plus relue).</summary>
        public static Save Wipe(Dictionary<string, string> store)
        {
            var s = new Save { hasIgnore = true, ignoreV1 = true };
            Write(store, s);
            return s;
        }

        public static RunResult RecordRun(Save s, RunIn run)
        {
            var o = new RunResult();
            foreach (int n in run.arcs) if (n >= 1 && n <= 91 && !s.arcanes.Contains(n) && !o.newArcs.Contains(n)) o.newArcs.Add(n);
            foreach (int n in run.arcs) if (n >= 1 && n <= 91 && !s.arcanes.Contains(n)) s.arcanes.Add(n);
            s.arcanes.Sort();
            s.fragments += Nat(run.frags);
            s.runs++;
            double t = Num(run.time);
            int rooms = Math.Min(5, Nat(run.rooms));
            if (t > s.bestTime) { s.bestTime = t; o.newBestTime = s.runs > 1; }
            if (rooms > s.bestRooms) { s.bestRooms = rooms; o.newBestRooms = s.runs > 1; }
            if (run.won)
            {
                s.wins++;
                if (t > 0.0 && (s.bestWin == 0.0 || t < s.bestWin)) { s.bestWin = t; o.newBestWin = true; }
            }
            return o;
        }
    }
}
