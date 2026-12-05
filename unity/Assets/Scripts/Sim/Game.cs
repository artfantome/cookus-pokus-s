// Toute la simulation d'une expédition, sans écran ni son (src/game.js). Un état, un pas.
// Les évènements (g.evs) disent ce qui s'est passé : la vue joue le son et affiche le texte.
using System;
using System.Collections.Generic;

namespace CookusPokus.Sim
{
    public struct Cmd
    {
        public double mx, my;
        public bool dash, strike, strikeHeld, sing, singHeld;
        public int pick, cyc;     // pick : 0..4 ou -1 ; cyc : +1 / -1 / 0
    }

    public sealed class Boss { public double x = Enemies.SHOOTER_X, y = Enemies.SHOOTER_Y, arc; public int phase; public double flash; }
    public sealed class Frag { public double x, y; public bool got; }

    /// <summary>Un évènement : type + champs (x, y, arc, k, acc, i, boss, ph…).</summary>
    public sealed class Ev
    {
        public string t;
        public Dictionary<string, object> d = new Dictionary<string, object>();
        public Ev(string type) { t = type; }
        public Ev With(string k, object v) { d[k] = v; return this; }
        public double Num(string k) => Json.Num(d[k]);
    }

    public sealed class Counts { public int frags, calmed, kills, strikes, hits, songs, flees, cleared; }

    public sealed class GameState
    {
        public Tune tune;
        public List<Room> rooms = new List<Room>();
        public Rng rng;
        public int ri;
        public Room room;
        public Player p;
        public List<Proj> proj = new List<Proj>();
        public List<Shot> shots = new List<Shot>();
        public List<Emitter> em = new List<Emitter>();
        public List<Frag> frag = new List<Frag>();
        public Spawner sp;
        public Boss boss;
        public double refus, t, roomT;
        public int lvl;
        public bool resolved;
        public string over;      // null | "won" | "dead"
        public List<int> arcs = new List<int>();
        public List<Ev> evs = new List<Ev>();
        public Counts n = new Counts();
    }

    public static class Game
    {
        const double EPS = 1e-9;

        /// <summary>5 bandes de 20 points : Refus 100 à 80 = phase 0 ... 20 à 0 = phase 4.</summary>
        public static int PhaseOf(double refus) => Math.Max(0, Math.Min(Cfg.PHASES - 1, (int)Math.Floor((Cfg.REFUS_MAX - refus) / (Cfg.REFUS_MAX / Cfg.PHASES))));

        static double Clamp(double v, double a, double b) => Math.Max(a, Math.Min(b, v));

        public static GameState MakeGame(Tune tune, long seed, List<object> defs, int startRoom = 0)
        {
            var g = new GameState { tune = tune, rng = new Rng(seed) };
            foreach (object d in defs) g.rooms.Add(World.MakeRoom(d));
            g.p = new Player(g.rooms[0]);
            g.refus = tune.startGauge;
            EnterRoom(g, startRoom);
            return g;
        }

        static void EnterRoom(GameState g, int i)
        {
            var room = g.rooms[i]; var p = g.p;
            g.ri = i; g.room = room; g.roomT = 0.0; g.lvl = 0; g.resolved = false;
            g.proj.Clear(); g.shots.Clear();
            p.x = room.startX; p.y = room.startY; p.fx = 0.0; p.fy = -1.0; p.dashN = 0; p.dashing = false; p.dashBuf = 0.0;
            p.trail.Clear(); p.singing = false; p.singT = 0.0; p.singBuf = 0.0; p.shotCd = 0.0;
            g.em = new List<Emitter>();
            foreach (var d in room.em) g.em.Add(Enemies.MakeEmitter(d, g.rng));
            g.frag = new List<Frag>();
            foreach (var f in room.frag) g.frag.Add(new Frag { x = f.x, y = f.y });
            g.sp = null; g.boss = null;
            if (room.boss)
            {
                g.refus = Cfg.BOSS_START;
                g.sp = new Spawner(g.rng);
                g.boss = new Boss { phase = 0, arc = Cfg.PHASE_ARC[0] };
            }
            g.evs.Add(new Ev("room").With("i", (double)i).With("boss", room.boss));
        }

        /// <summary>La cible du chant et de la frappe : le Refus, ou l'émetteur actif le plus proche de Marc. Renvoie (x, y, arc) via les deux objets.</summary>
        public static bool TargetOf(GameState g, out double tx, out double ty, out double tarc, out Emitter em)
        {
            em = null;
            if (g.boss != null) { tx = g.boss.x; ty = g.boss.y; tarc = g.boss.arc; return true; }
            double bd = double.PositiveInfinity;
            foreach (var e in g.em)
            {
                if (e.state != "on") continue;
                double d = (e.x - g.p.x) * (e.x - g.p.x) + (e.y - g.p.y) * (e.y - g.p.y);
                if (d < bd) { bd = d; em = e; }
            }
            if (em == null) { tx = ty = tarc = 0; return false; }
            tx = em.x; ty = em.y; tarc = em.arc;
            return true;
        }

        public static double PressureNow(GameState g) => Enemies.PressureFactor(g.tune.pressure > 0.0 ? g.tune.pressure : g.refus);

        static void CancelSong(GameState g)
        {
            var p = g.p;
            if (!p.singing) return;
            p.singing = false; p.singT = 0.0; p.singCd = Cfg.SING_CD;
            g.evs.Add(new Ev("singCancel"));
        }

        static void CalmEmitter(GameState g, Emitter e)
        {
            e.state = "calm"; e.calm = 1.0; g.n.calmed++;
            if (!g.arcs.Contains((int)e.arc)) g.arcs.Add((int)e.arc);
            g.evs.Add(new Ev("calm").With("arc", e.arc).With("x", e.x).With("y", e.y));
        }

        static void KillEmitter(GameState g, Emitter e)
        {
            e.state = "dead"; g.n.kills++;
            g.evs.Add(new Ev("kill").With("x", e.x).With("y", e.y));
        }

        static void LeaveRoom(GameState g)
        {
            if (!g.resolved)
            {
                g.refus = Clamp(g.refus + Cfg.FLEE_UP, 0.0, Cfg.REFUS_MAX);
                g.n.flees++;
                g.evs.Add(new Ev("flee"));
            }
            else g.n.cleared++;
            EnterRoom(g, g.ri + 1);
        }

        public static void StepGame(GameState g, Cmd cmd, double dt)
        {
            if (g.over != null) return;
            var p = g.p; var tune = g.tune; var ev = g.evs;
            g.t += dt; g.roomT += dt;
            g.lvl = Enemies.LevelAt(g.roomT, tune.phase);
            if (g.boss != null && g.boss.flash > 0.0) g.boss.flash -= dt;
            p.flash = Math.Max(0.0, p.flash - dt);

            // 0. les phases du Refus suivent la jauge
            g.refus = Clamp(g.refus, 0.0, Cfg.REFUS_MAX);
            if (g.boss != null)
            {
                int ph = PhaseOf(g.refus);
                if (ph != g.boss.phase)
                {
                    g.boss.phase = ph; g.boss.arc = Cfg.PHASE_ARC[ph];
                    if ((int)tune.pattern == 0) Enemies.SetPattern(g.sp, ph);
                    ev.Add(new Ev("phase").With("ph", (double)ph).With("arc", g.boss.arc));
                }
            }

            // 1. le chant choisi et son accord avec la cible
            bool has = TargetOf(g, out double tx, out double ty, out double tarc, out Emitter tem);
            int nc = Magic.CHANT_ARCS.Length;
            if (cmd.pick >= 0 && cmd.pick < nc) p.chant = cmd.pick;
            if (cmd.cyc != 0) p.chant = (((p.chant + cmd.cyc) % nc) + nc) % nc;
            if (tune.autoChant != 0.0 && has) p.chant = Magic.BestChant(tarc, tune.accordRange);
            p.acc = has ? Magic.AccordOf(Magic.CHANT_ARCS[p.chant], tarc, tune.accordRange) : 0.0;

            // 2. chanter
            p.singCd = Math.Max(0.0, p.singCd - dt);
            p.singBuf = cmd.sing ? Cfg.SING_BUF : Math.Max(0.0, p.singBuf - dt);
            if (!p.singing && p.singCd <= EPS && !p.dashing && p.dashN <= 0 && (cmd.singHeld || p.singBuf > 0.0))
            {
                p.singing = true; p.singT = 0.0; p.singBuf = 0.0; g.n.songs++;
                ev.Add(new Ev("singStart").With("k", (double)p.chant).With("acc", p.acc));
            }
            if (p.singing)
            {
                double k = dt / tune.singTime;
                p.singT += dt;
                if (has && p.acc > 0.0)
                {
                    g.refus -= Cfg.SING_GAIN * p.acc * k;
                    if (g.boss == null)
                    {
                        tem.calm += Cfg.CALM_PER_SONG * p.acc * k;
                        if (tem.calm >= 1.0) CalmEmitter(g, tem);
                    }
                }
                if (p.singT >= tune.singTime - 1e-9)
                {
                    p.singing = false; p.singT = 0.0; p.singCd = Cfg.SING_CD;
                    if (has && p.acc > 0.0) p.hp = Math.Min(Cfg.HP_MAX, p.hp + Cfg.SING_HEAL * p.acc);
                    ev.Add(new Ev("singDone").With("acc", p.acc));
                }
            }

            // 3. déplacement et dash (un dash interrompt le chant)
            bool dashed = p.Step(g.room, cmd.mx, cmd.my, cmd.dash, tune, dt, p.singing ? tune.singSlow / 100.0 : 1.0);
            if (dashed) { CancelSong(g); ev.Add(new Ev("dash")); }

            // 4. frapper
            p.shotCd = Math.Max(0.0, p.shotCd - dt);
            if ((cmd.strike || cmd.strikeHeld) && !p.singing && !p.dashing && p.shotCd <= EPS)
            {
                double dx = p.fx, dy = p.fy;
                if (TargetOf(g, out double t2x, out double t2y, out double t2a, out Emitter t2e))
                {
                    dx = t2x - p.x; dy = t2y - p.y;
                    double l = MathJs.Hypot(dx, dy);
                    if (l == 0.0) l = 1.0;
                    dx /= l; dy /= l;
                }
                g.shots.Add(new Shot { x = p.x, y = p.y, vx = dx * Cfg.SHOT_SPEED, vy = dy * Cfg.SHOT_SPEED });
                p.shotCd = 1.0 / tune.strikeRate;
                g.n.strikes++;
                ev.Add(new Ev("shot"));
            }
            for (int i = g.shots.Count - 1; i >= 0; i--)
            {
                var s = g.shots[i];
                s.x += s.vx * dt; s.y += s.vy * dt;
                bool gone = s.x < 4.0 || s.x > Cfg.W - 4.0 || s.y < 4.0 || s.y > Cfg.H - 4.0 || World.SolidAt(g.room, s.x, s.y);
                if (!gone && g.boss != null)
                {
                    if (Math.Abs(s.x - g.boss.x) < Cfg.BOSS_HALF + Cfg.SHOT_HALF && Math.Abs(s.y - g.boss.y) < Cfg.BOSS_HALF + Cfg.SHOT_HALF)
                    {
                        g.refus = Clamp(g.refus + tune.strikeUp, 0.0, Cfg.REFUS_MAX);
                        g.boss.flash = 0.1; g.n.hits++; gone = true;
                        ev.Add(new Ev("hitBoss").With("x", s.x).With("y", s.y));
                    }
                }
                else if (!gone)
                {
                    foreach (var e in g.em)
                    {
                        if (e.state != "on") continue;
                        if (Math.Abs(s.x - e.x) < Cfg.EM_HALF + Cfg.SHOT_HALF && Math.Abs(s.y - e.y) < Cfg.EM_HALF + Cfg.SHOT_HALF)
                        {
                            e.hp--; e.flash = 0.1; g.n.hits++; gone = true;
                            g.refus = Clamp(g.refus + tune.strikeUp, 0.0, Cfg.REFUS_MAX);
                            ev.Add(new Ev("hitEm").With("x", s.x).With("y", s.y));
                            if (e.hp <= 0) KillEmitter(g, e);
                            break;
                        }
                    }
                }
                if (gone) g.shots.RemoveAt(i);
            }

            // 5. les adversaires tirent
            var dif = Enemies.Difficulty(PressureNow(g), g.lvl, tune.ramp);
            dif.rate *= tune.density;
            if (p.singing) dif.rate *= tune.singHeat;
            if (tune.noFire == 0.0)
            {
                if (g.sp != null) Enemies.StepSpawner(g.sp, dif, (int)tune.pattern, dt, g.proj);
                foreach (var e in g.em) Enemies.StepEmitter(e, dif, dt, p.x, p.y, g.proj);
            }
            Enemies.StepProjectiles(g.proj, dt, g.room);

            // 6. coups reçus
            bool safe = p.inv > 0.0 || (p.dashing && tune.dashInvuln != 0.0);
            if (!safe)
            {
                for (int j = 0; j < g.proj.Count; j++)
                {
                    var b = g.proj[j];
                    if (Math.Abs(b.x - p.x) < Cfg.HURT_HALF + b.w / 2.0 && Math.Abs(b.y - p.y) < Cfg.HURT_HALF + b.h / 2.0)
                    {
                        g.proj.RemoveAt(j);
                        p.hp -= Cfg.HIT; p.inv = Cfg.INVULN;
                        ev.Add(new Ev("hurt"));
                        break;
                    }
                }
            }

            // 7. fragments, salle résolue, sortie
            foreach (var f in g.frag)
                if (!f.got && MathJs.Hypot(f.x - p.x, f.y - p.y) < Cfg.FRAG_R)
                {
                    f.got = true; g.n.frags++;
                    ev.Add(new Ev("frag").With("x", f.x).With("y", f.y));
                }
            if (g.boss == null && !g.resolved && g.em.Count > 0)
            {
                bool allOff = true;
                foreach (var e in g.em) if (e.state == "on") { allOff = false; break; }
                if (allOff)
                {
                    g.resolved = true;
                    p.hp = Math.Min(Cfg.HP_MAX, p.hp + Cfg.ROOM_HEAL);
                    ev.Add(new Ev("resolved"));
                }
            }
            if (g.room.exit != null && p.hp > 0.0 && World.InExit(g.room, p.x, p.y)) LeaveRoom(g);

            // 8. fin d'expédition
            g.refus = Clamp(g.refus, 0.0, Cfg.REFUS_MAX);
            if (g.boss != null && g.refus <= 0.0 && p.hp > 0.0)
            {
                g.over = "won";
                if (!g.arcs.Contains(Cfg.PHASE_ARC[0])) g.arcs.Add(Cfg.PHASE_ARC[0]);
                ev.Add(new Ev("won"));
            }
            else if (p.hp <= 0.0)
            {
                p.hp = 0.0; g.over = "dead";
                ev.Add(new Ev("dead"));
            }
        }
    }
}
