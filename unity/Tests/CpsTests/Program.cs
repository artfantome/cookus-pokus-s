// Rejoue les vecteurs et les 19 parties enregistrées par la version web (unity/Tests/specs).
//   cd unity/Tests/CpsTests && dotnet run -c Release
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using CookusPokus.Sim;

static class Program
{
    const double TOL = 1e-6;
    static int fails, checks;

    static bool Near(double a, double b) => Math.Abs(a - b) <= TOL * Math.Max(1.0, Math.Max(Math.Abs(a), Math.Abs(b)));

    static bool IsNum(object o) => o is double || o is int || o is long;

    static void Diff(object a, object b, string path, List<string> o)
    {
        if (o.Count > 5) return;
        if (IsNum(a) && IsNum(b)) { if (!Near(Convert.ToDouble(a), Convert.ToDouble(b))) o.Add($"{path} : {a} ≠ {b}"); return; }
        if (a is List<object> la && b is List<object> lb)
        {
            if (la.Count != lb.Count) { o.Add($"{path} : longueur {la.Count} ≠ {lb.Count}"); return; }
            for (int i = 0; i < la.Count; i++) Diff(la[i], lb[i], $"{path}[{i}]", o);
            return;
        }
        if (a is Dictionary<string, object> da && b is Dictionary<string, object> db)
        {
            foreach (var k in da.Keys.Union(db.Keys).ToList())
            {
                if (!da.ContainsKey(k)) o.Add($"{path}.{k} : absent à gauche ({Json.Stringify(db[k])})");
                else if (!db.ContainsKey(k)) o.Add($"{path}.{k} : absent à droite ({Json.Stringify(da[k])})");
                else Diff(da[k], db[k], path + "." + k, o);
            }
            return;
        }
        if (a == null && b == null) return;
        if (a == null || b == null || a.GetType() != b.GetType() || !a.Equals(b)) o.Add($"{path} : {Json.Stringify(a)} ≠ {Json.Stringify(b)}");
    }

    static void Report(string name, List<string> errs, string detail)
    {
        checks++;
        if (errs.Count > 0) { fails++; Console.WriteLine("✗ " + name); foreach (var e in errs.Take(6)) Console.WriteLine("    " + e); }
        else Console.WriteLine("✓ " + name + detail);
    }

    static object N(double d) => d;
    static List<object> L(params object[] xs) => xs.ToList();
    static object ReadJson(string path) { var o = Json.Parse(File.ReadAllText(path)); return o is Json.Fail ? null : o; }

    static Dictionary<string, object> Snap(GameState g)
    {
        var p = g.p;
        double sx = 0, sy = 0, hx = 0, hy = 0;
        foreach (var b in g.proj) { sx += b.x; sy += b.y; }
        foreach (var s in g.shots) { hx += s.x; hy += s.y; }
        var em = new List<object>();
        foreach (var e in g.em) em.Add(L(e.state, e.calm, (double)e.hp, e.cd, (double)e.n, e.gap, e.spin));
        var fr = new List<object>();
        foreach (var f in g.frag) fr.Add(f.got ? 1.0 : 0.0);
        var n = g.n;
        return new Dictionary<string, object>
        {
            ["t"] = g.t, ["ri"] = (double)g.ri, ["roomT"] = g.roomT, ["lvl"] = (double)g.lvl, ["resolved"] = g.resolved, ["over"] = g.over, ["refus"] = g.refus,
            ["hp"] = p.hp, ["x"] = p.x, ["y"] = p.y, ["fx"] = p.fx, ["fy"] = p.fy, ["dashCd"] = p.dashCd, ["dashN"] = (double)p.dashN, ["dashing"] = p.dashing, ["inv"] = p.inv,
            ["chant"] = (double)p.chant, ["singing"] = p.singing, ["singT"] = p.singT, ["singCd"] = p.singCd, ["singBuf"] = p.singBuf, ["acc"] = p.acc, ["shotCd"] = p.shotCd,
            ["phase"] = g.boss != null ? (object)(double)g.boss.phase : null, ["bossArc"] = g.boss != null ? (object)g.boss.arc : null,
            ["pt"] = g.sp != null ? (object)(double)g.sp.pt : null,
            ["em"] = em, ["frag"] = fr,
            ["nProj"] = (double)g.proj.Count, ["sxProj"] = sx, ["syProj"] = sy, ["nShots"] = (double)g.shots.Count, ["sxShots"] = hx, ["syShots"] = hy,
            ["arcs"] = g.arcs.Select(a => (object)(double)a).ToList(),
            ["n"] = new Dictionary<string, object> { ["frags"] = (double)n.frags, ["calmed"] = (double)n.calmed, ["kills"] = (double)n.kills, ["strikes"] = (double)n.strikes, ["hits"] = (double)n.hits, ["songs"] = (double)n.songs, ["flees"] = (double)n.flees, ["cleared"] = (double)n.cleared },
        };
    }

    static void Take(GameState g, List<object> evs, int k)
    {
        foreach (var e in g.evs)
        {
            var d = new Dictionary<string, object> { ["t"] = e.t, ["pas"] = (double)k };
            foreach (var kv in e.d) d[kv.Key] = kv.Value is int i ? (double)i : kv.Value;
            evs.Add(d);
        }
        g.evs.Clear();
    }

    static List<string> Replay(Dictionary<string, object> tr, List<object> salles)
    {
        var errs = new List<string>();
        var g = Game.MakeGame(Tune.FromDict(Json.Obj(tr["tune"])), (long)Json.Num(tr["graine"]), salles, (int)Json.Num(tr["salle0"]));
        var evs = new List<object>();
        var pts = new Dictionary<int, object>();
        foreach (object po in Json.Arr(tr["points"])) { var p = Json.Obj(po); pts[(int)Json.Num(p["k"])] = p["e"]; }
        int k = 0;
        Take(g, evs, 0); Check(pts, k, g, errs);
        foreach (object co in Json.Arr(tr["cmds"]))
        {
            var c = Json.Arr(co);
            int n = (int)Json.Num(c[0]), f = (int)Json.Num(c[3]);
            var cmd = new Cmd { mx = Json.Num(c[1]), my = Json.Num(c[2]), dash = (f & 1) != 0, strike = (f & 2) != 0, strikeHeld = (f & 4) != 0, sing = (f & 8) != 0, singHeld = (f & 16) != 0, pick = (int)Json.Num(c[4]), cyc = (int)Json.Num(c[5]) };
            for (int i = 0; i < n; i++)
            {
                Game.StepGame(g, cmd, Cfg.STEP);
                k++; Take(g, evs, k); Check(pts, k, g, errs);
                if (errs.Count > 8) break;
            }
            if (errs.Count > 8) break;
        }
        if (k != (int)Json.Num(tr["pas"])) errs.Add($"nombre de pas {k} ≠ {Json.Num(tr["pas"])}");
        var d = new List<string>();
        Diff(tr["evenements"], evs, "evenements", d);
        errs.AddRange(d.Take(5));
        return errs;
    }

    static void Check(Dictionary<int, object> pts, int k, GameState g, List<string> errs)
    {
        if (!pts.TryGetValue(k, out object want)) return;
        var d = new List<string>();
        Diff(want, Snap(g), $"pas{k}", d);
        errs.AddRange(d.Take(3));
    }

    static Dictionary<string, object> RunOut(RunResult r) => new Dictionary<string, object>
    {
        ["newArcs"] = r.newArcs.Select(a => (object)(double)a).ToList(), ["newBestTime"] = r.newBestTime, ["newBestRooms"] = r.newBestRooms, ["newBestWin"] = r.newBestWin,
    };

    static RunIn Run(double time, double rooms, int[] arcs, double frags, bool won) => new RunIn { time = time, rooms = rooms, arcs = arcs.ToList(), frags = frags, won = won };

    static void TestVecteurs(Dictionary<string, object> V, List<object> salles, string donnees)
    {
        var errs = new List<string>();
        var cj = Json.Obj(Json.Obj(ReadJson(Path.Combine(donnees, "config.json")))["constantes"]);
        var cfg = typeof(Cfg);
        foreach (var kv in cj)
        {
            var f = cfg.GetField(kv.Key, BindingFlags.Public | BindingFlags.Static);
            if (f == null) { errs.Add("constante absente : " + kv.Key); continue; }
            object v = f.GetValue(null);
            object w = v is int[] ia ? ia.Select(x => (object)(double)x).ToList() : (object)Convert.ToDouble(v);
            Diff(kv.Value, w, "constante " + kv.Key, errs);
        }
        Report("constantes = donnees/config.json", errs, $" ({cj.Count})");

        errs = new List<string>();
        var rngs = Json.Obj(V["rng"]);
        foreach (var kv in rngs)
        {
            var r = new Rng(long.Parse(kv.Key));
            var want = Json.Arr(kv.Value);
            for (int i = 0; i < want.Count; i++)
            {
                long got = (long)(r.Next() * 4294967296.0);
                long ws = (long)Math.Floor(Json.Num(want[i]) * 4294967296.0 + 0.5);
                if (got != ws) { errs.Add($"graine {kv.Key} tirage {i} : {got} ≠ {ws}"); break; }
            }
        }
        Report("aléatoire (xorshift32, exact)", errs, $" ({rngs.Count} graines)");

        errs = new List<string>();
        var hz = Json.Arr(V["hz"]);
        for (int i = 0; i < hz.Count; i++) Diff(hz[i], Magic.HzOf(i + 1), $"hz[{i + 1}]", errs);
        foreach (object o in Json.Arr(V["accord"])) { var a = Json.Obj(o); Diff(a["v"], Magic.AccordOf(Json.Num(a["a"]), Json.Num(a["b"]), Json.Num(a["r"])), "accord", errs); }
        foreach (object o in Json.Arr(V["meilleurChant"])) { var a = Json.Obj(o); Diff(a["v"], (double)Magic.BestChant(Json.Num(a["arc"]), Json.Num(a["r"])), "meilleurChant", errs); }
        foreach (object o in Json.Arr(V["phases"])) { var a = Json.Obj(o); Diff(a["v"], (double)Game.PhaseOf(Json.Num(a["refus"])), "phase", errs); }
        foreach (object o in Json.Arr(V["pression"])) { var a = Json.Obj(o); Diff(a["v"], Enemies.PressureFactor(Json.Num(a["refus"])), "pression", errs); }
        foreach (object o in Json.Arr(V["montee"])) { var a = Json.Obj(o); Diff(a["v"], (double)Enemies.LevelAt(Json.Num(a["age"]), Json.Num(a["phase"])), "montee", errs); }
        foreach (object o in Json.Arr(V["difficulte"]))
        {
            var a = Json.Obj(o);
            var d = Enemies.Difficulty(Json.Num(a["pr"]), (int)Json.Num(a["lvl"]), Json.Num(a["ramp"]));
            Diff(a["v"], new Dictionary<string, object> { ["speed"] = d.speed, ["rate"] = d.rate }, "difficulte", errs);
        }
        Diff(V["phaseArc"], Cfg.PHASE_ARC.Select(x => (object)(double)x).ToList(), "phaseArc", errs);
        Report("fréquences, accords, phases, pression, difficulté", errs, "");

        errs = new List<string>();
        foreach (object o in Json.Arr(V["accords"]))
        {
            var a = Json.Obj(o);
            var sc = Magic.SongChords((int)Json.Num(a["k"]));
            Diff(a["v"], sc == null ? null : sc.Select(r => (object)r.Select(x => (object)x).ToList()).ToList(), $"accords[{a["k"]}]", errs);
        }
        foreach (object o in Json.Arr(V["accordNommes"]))
        {
            var a = Json.Obj(o);
            Diff(a["v"], Magic.ChordFreqs((string)a["nom"], (string)a["base"], Json.Num(a["f0"])).Select(x => (object)x).ToList(), "accordNommes " + a["nom"], errs);
        }
        Report("accords nommés (progressions des 5 chants)", errs, "");

        errs = new List<string>();
        var fm = Json.Obj(V["format"]);
        foreach (object o in Json.Arr(fm["hz"])) { var a = Json.Obj(o); Diff(a["v"], Magic.FmtHz(Json.Num(a["x"])), "fmtHz " + a["x"], errs); }
        foreach (object o in Json.Arr(fm["arc"])) { var a = Json.Obj(o); Diff(a["v"], Magic.FmtArc((int)Json.Num(a["x"])), "fmtArc", errs); }
        foreach (object o in Json.Arr(fm["temps"])) { var a = Json.Obj(o); Diff(a["v"], Magic.FmtTime(Json.Num(a["x"])), "fmtTime " + a["x"], errs); }
        Report("formats (virgule décimale, temps)", errs, "");

        errs = new List<string>();
        var rooms = salles.Select(World.MakeRoom).ToList();
        var cols = Json.Arr(V["collisions"]);
        foreach (object o in cols)
        {
            var c = Json.Obj(o);
            var r = World.MoveBox(rooms[(int)Json.Num(c["salle"])], Json.Num(c["x"]), Json.Num(c["y"]), Json.Num(c["dx"]), Json.Num(c["dy"]), Json.Num(c["hw"]), Json.Num(c["hh"]));
            Diff(c["v"], new Dictionary<string, object> { ["x"] = r.x, ["y"] = r.y, ["hitX"] = r.hitX, ["hitY"] = r.hitY }, "collision", errs);
        }
        Report("collisions (moveBox)", errs, $" ({cols.Count} cas)");

        errs = new List<string>();
        var sv = Json.Obj(V["sauvegarde"]);
        var mem = new Dictionary<string, string> { ["cps_save_v1"] = Json.Stringify(sv["v1"]), ["cps_v6_best"] = Convert.ToString(sv["ancienRecord"], MathJs.Inv) };
        var et = Json.Arr(sv["etapes"]);
        Func<int, string, object> E = (i, k) => Json.Obj(et[i])[k];
        var s = Progress.Load(mem);
        Diff(E(0, "sortie"), s.ToObject(), "étape 0", errs);
        var r1 = Progress.RecordRun(s, Run(200.04, 3, new[] { 3, 48, 5 }, 4, false));
        Progress.Write(mem, s);
        Diff(E(1, "retour"), RunOut(r1), "étape 1 retour", errs); Diff(E(1, "sortie"), s.ToObject(), "étape 1", errs);
        s = Progress.Load(mem);
        Diff(E(2, "sortie"), s.ToObject(), "étape 2", errs);
        var r2 = Progress.RecordRun(s, Run(90.25, 7, new[] { 3, 2 }, 1.9, true));
        Diff(E(3, "retour"), RunOut(r2), "étape 3 retour", errs); Diff(E(3, "sortie"), s.ToObject(), "étape 3", errs);
        var r3 = Progress.RecordRun(s, Run(95, 5, new int[0], 0, true));
        Diff(E(4, "retour"), RunOut(r3), "étape 4 retour", errs); Diff(E(4, "sortie"), s.ToObject(), "étape 4", errs);
        Progress.Wipe(mem);
        Diff(E(5, "sortie"), Progress.Load(mem).ToObject(), "étape 5", errs);
        mem["cps_save_v2"] = "{ pas du json";
        Diff(E(6, "sortie"), Progress.Load(mem).ToObject(), "étape 6", errs);
        mem["cps_save_v2"] = "{\"v\":2,\"arcanes\":[7,7,0,92,3.5,\"a\",12],\"fragments\":-4,\"runs\":\"5\",\"wins\":2.9,\"best\":{\"time\":\"abc\",\"rooms\":99,\"win\":33.33},\"ignoreV1\":true}";
        Diff(E(7, "sortie"), Progress.Load(mem).ToObject(), "étape 7", errs);
        Report("sauvegarde v2 (8 étapes)", errs, "");
    }

    static int Main(string[] args)
    {
        string root = AppContext.BaseDirectory;
        string dir = Directory.GetCurrentDirectory();
        string specs = Path.GetFullPath(Path.Combine(dir, "../specs"));
        string donnees = Path.GetFullPath(Path.Combine(dir, "../../Assets/Resources/Donnees"));
        if (!File.Exists(Path.Combine(specs, "vecteurs.json")) || !Directory.Exists(donnees))
        {
            Console.WriteLine("✗ données introuvables : lancer outils/synchroniser_donnees.py, puis dotnet run depuis unity/Tests/CpsTests");
            return 1;
        }
        Cfg.ReadData = name => File.ReadAllText(Path.Combine(donnees, name + ".json"));
        var salles = Json.Arr(ReadJson(Path.Combine(donnees, "salles.json")));
        var V = Json.Obj(ReadJson(Path.Combine(specs, "vecteurs.json")));
        TestVecteurs(V, salles, donnees);
        string only = args.Length > 0 ? args[0] : "";
        int traces = 0;
        foreach (var f in Directory.GetFiles(Path.Combine(specs, "traces"), "*.json").OrderBy(x => x, StringComparer.Ordinal))
        {
            if (only != "" && !Path.GetFileName(f).Contains(only)) continue;
            var tr = Json.Obj(ReadJson(f));
            var sw = System.Diagnostics.Stopwatch.StartNew();
            var errs = Replay(tr, salles);
            traces++;
            Report((string)tr["nom"], errs, $" ({Json.Num(tr["pas"])} pas, {Json.Arr(tr["points"]).Count} points, {Json.Arr(tr["evenements"]).Count} évènements, {sw.ElapsedMilliseconds} ms)");
        }
        if (fails > 0) { Console.WriteLine($"✗ {fails} contrôle(s) en échec sur {checks}"); return 1; }
        Console.WriteLine($"✓ {traces} traces rejouées à l'identique");
        return 0;
    }
}
