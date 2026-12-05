// Les adversaires (src/enemies.js) : le tireur du Refus (5 motifs) et les émetteurs des salles.
using System;
using System.Collections.Generic;

namespace CookusPokus.Sim
{
    public sealed class Proj
    {
        public double x, y, vx, vy, w, h, age;
        public string c, k;
        public bool X;
    }

    public sealed class Shot { public double x, y, vx, vy; }

    public sealed class Emitter
    {
        public string k, state = "on";
        public double x, y, arc, calm, cd, gap, spin, flash;
        public int hp = Cfg.EM_HP, n;
    }

    public struct Difficulty { public double speed, rate; }

    public sealed class Spawner
    {
        public Rng rng;
        public int pt;
        public double t, sp = 0.5;
        public Spawner(Rng r) { rng = r; }
    }

    public static class Enemies
    {
        public static readonly string[] PATTERN_NAMES = { "CHUTE", "REMONTÉE", "BALAYAGE", "COURONNE", "MIXTE" };
        static readonly double[] CADENCE = { 0.24, 0.26, 0.4, 0.9, 0.3 };
        public const double SHOOTER_X = Cfg.W / 2.0, SHOOTER_Y = 30.0;
        public const int RAMP_CAP = 40;

        public static double PressureFactor(double refus) => 0.55 + Math.Max(0.0, Math.Min(100.0, refus)) * 0.0045;
        public static int LevelAt(double age, double phase) => Math.Min(RAMP_CAP, (int)Math.Floor(age / phase));

        public static Difficulty Difficulty(double pr, int level, double ramp)
        {
            double k = ramp / 5.0;
            return new Difficulty { speed = pr + level * 0.05 * k, rate = pr + level * 0.06 * k };
        }

        static void SpawnOne(Spawner s, int ty, double sd, List<Proj> o)
        {
            var R = s.rng;
            if (ty == 0)
            {
                double x = 8.0 + R.Next() * (Cfg.W - 16.0);
                o.Add(new Proj { x = x, y = 8, vx = 0, vy = 160.0 * sd, w = 5, h = 15, c = "#1fd6c1", k = "chute" });
            }
            if (ty == 1)
            {
                double x = 8.0 + R.Next() * (Cfg.W - 16.0);
                o.Add(new Proj { x = x, y = Cfg.PLAY_B - 4.0, vx = 0, vy = -150.0 * sd, w = 5, h = 19, c = "#ede7ff", k = "remontee" });
            }
            if (ty == 2)
            {
                bool left = R.Next() < 0.5;
                double y = 24.0 + R.Next() * (Cfg.H - 72.0);
                o.Add(new Proj { x = left ? 8.0 : Cfg.W - 8.0, y = y, vx = (left ? 1.0 : -1.0) * 139.0 * sd, vy = 0, w = 12, h = 12, c = "#ffffff", k = "balayage", X = true });
            }
            if (ty == 3)
            {
                for (int i = 0; i < 12; i++)
                {
                    double a = (double)i / 12.0 * Math.PI * 2.0 + s.t;
                    o.Add(new Proj { x = SHOOTER_X, y = SHOOTER_Y, vx = Math.Cos(a) * 91.0 * sd, vy = Math.Sin(a) * 91.0 * sd, w = 6, h = 6, c = "#ff7ac8", k = "couronne" });
                }
            }
        }

        public static void SetPattern(Spawner s, int pt)
        {
            if (s.pt == pt) return;
            s.pt = pt; s.t = 0.0; s.sp = Math.Min(s.sp, 0.5);
        }

        /// <summary>forced : 0 = le motif posé par la phase ; 1..5 = motif verrouillé.</summary>
        public static void StepSpawner(Spawner s, Difficulty dif, int forced, double dt, List<Proj> o)
        {
            s.t += dt;
            if (forced != 0) SetPattern(s, forced - 1);
            s.sp -= dt;
            if (s.sp <= 0.0)
            {
                s.sp = CADENCE[s.pt] / dif.rate;
                int ty = s.pt < 4 ? s.pt : (int)(s.rng.Next() * 4.0);
                SpawnOne(s, ty, dif.speed, o);
                if (s.pt == 1 && s.rng.Next() < 0.5) SpawnOne(s, 0, dif.speed, o);
            }
        }

        public static Emitter MakeEmitter(EmDef d, Rng rng)
        {
            double cd = 0.9 + rng.Next() * 0.9;
            double spin = rng.Next() * 6.283;
            return new Emitter { k = d.k, x = d.x, y = d.y, arc = d.arc, cd = cd, spin = spin };
        }

        public static void StepEmitter(Emitter e, Difficulty dif, double dt, double px, double py, List<Proj> o)
        {
            e.flash = Math.Max(0.0, e.flash - dt);
            if (e.state != "on") return;
            e.cd -= dt;
            if (e.k == "ligne")
            {
                if (e.n > 0)
                {
                    e.gap -= dt;
                    if (e.gap <= 0.0)
                    {
                        double dx = px - e.x, dy = py - e.y;
                        double l = MathJs.Hypot(dx, dy);
                        if (l == 0.0) l = 1.0;
                        double v = 105.0 * dif.speed;
                        o.Add(new Proj { x = e.x, y = e.y, vx = dx / l * v, vy = dy / l * v, w = 5, h = 5, c = "#1fd6c1", k = "ligne" });
                        e.n--;
                        e.gap = 0.22 / dif.rate;
                    }
                }
                else if (e.cd <= 0.0)
                {
                    e.n = 4; e.gap = 0.0; e.cd = 1.9 / dif.rate;
                }
            }
            else if (e.cd <= 0.0)
            {
                for (int i = 0; i < 12; i++)
                {
                    double a = (double)i / 12.0 * Math.PI * 2.0 + e.spin;
                    double v = 72.0 * dif.speed;
                    o.Add(new Proj { x = e.x, y = e.y, vx = Math.Cos(a) * v, vy = Math.Sin(a) * v, w = 6, h = 6, c = "#ff7ac8", k = "couronne" });
                }
                e.spin += 0.35;
                e.cd = 2.3 / dif.rate;
            }
        }

        /// <summary>Les projectiles disparaissent contre le bord et les murs. Compacte sans réordonner.</summary>
        public static void StepProjectiles(List<Proj> list, double dt, Room room)
        {
            int j = 0;
            for (int i = 0; i < list.Count; i++)
            {
                var b = list[i];
                b.x += b.vx * dt; b.y += b.vy * dt; b.age += dt;
                if (b.x < 6.0 || b.x > Cfg.W - 6.0 || b.y < 6.0 || b.y > Cfg.H - 6.0) continue;
                if (room != null && World.SolidAt(room, b.x, b.y)) continue;
                list[j++] = b;
            }
            list.RemoveRange(j, list.Count - j);
        }
    }
}
