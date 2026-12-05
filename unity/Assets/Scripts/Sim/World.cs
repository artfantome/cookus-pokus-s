// Salle et collisions (src/world.js) : grille de tuiles de 8 px, collisions maison, aucune physique du moteur.
using System;
using System.Collections.Generic;

namespace CookusPokus.Sim
{
    public sealed class Exit { public double x, y, w, h; }
    public sealed class EmDef { public string k; public double x, y, arc; }
    public sealed class FragDef { public double x, y; }

    public sealed class Room
    {
        public string name;
        public int w, h;
        public byte[] solid;
        public double startX, startY;
        public Exit exit;
        public List<EmDef> em = new List<EmDef>();
        public List<FragDef> frag = new List<FragDef>();
        public bool boss;
    }

    public struct MoveResult { public double x, y; public bool hitX, hitY; }

    public static class World
    {
        public static Room MakeRoom(object def)
        {
            var d = Json.Obj(def);
            var room = new Room { name = (string)d["n"], w = (int)Json.Num(d["w"]), h = (int)Json.Num(d["h"]) };
            room.solid = new byte[room.w * room.h];
            foreach (object ro in Json.Arr(d["r"]))
            {
                var r = Json.Arr(ro);
                if ((string)r[4] != "#") continue;
                int x = (int)Json.Num(r[0]), y = (int)Json.Num(r[1]), rw = (int)Json.Num(r[2]), rh = (int)Json.Num(r[3]);
                for (int j = y; j < y + rh; j++)
                    for (int i = x; i < x + rw; i++)
                        if (i >= 0 && j >= 0 && i < room.w && j < room.h) room.solid[j * room.w + i] = 1;
            }
            if (d.TryGetValue("x", out object xo) && xo != null)
            {
                var xx = Json.Arr(xo);
                room.exit = new Exit { x = Json.Num(xx[0]) * Cfg.T, y = Json.Num(xx[1]) * Cfg.T, w = Json.Num(xx[2]) * Cfg.T, h = Json.Num(xx[3]) * Cfg.T };
            }
            if (d.TryGetValue("e", out object eo))
                foreach (object e0 in Json.Arr(eo))
                {
                    var e = Json.Obj(e0);
                    room.em.Add(new EmDef { k = (string)e["k"], x = (Json.Num(e["x"]) + 0.5) * Cfg.T, y = (Json.Num(e["y"]) + 0.5) * Cfg.T, arc = Json.Num(e["arc"]) });
                }
            if (d.TryGetValue("f", out object fo))
                foreach (object f0 in Json.Arr(fo))
                {
                    var f = Json.Arr(f0);
                    room.frag.Add(new FragDef { x = (Json.Num(f[0]) + 0.5) * Cfg.T, y = (Json.Num(f[1]) + 0.5) * Cfg.T });
                }
            var s = Json.Arr(d["s"]);
            room.startX = (Json.Num(s[0]) + 0.5) * Cfg.T;
            room.startY = (Json.Num(s[1]) + 0.5) * Cfg.T;
            room.boss = d.TryGetValue("boss", out object bo) && bo is bool bb && bb;
            return room;
        }

        public static bool SolidAt(Room room, double px, double py)
        {
            int i = (int)Math.Floor(px / Cfg.T), j = (int)Math.Floor(py / Cfg.T);
            if (i < 0 || j < 0 || i >= room.w || j >= room.h) return true;
            return room.solid[j * room.w + i] == 1;
        }

        public static bool Blocked(Room room, double x, double y, double hw, double hh)
        {
            const double e = 1e-3;
            return SolidAt(room, x - hw, y - hh) || SolidAt(room, x + hw - e, y - hh) || SolidAt(room, x - hw, y + hh - e) || SolidAt(room, x + hw - e, y + hh - e);
        }

        /// <summary>Avance par sous-pas de 2 px au plus, un axe après l'autre (on glisse le long des murs).</summary>
        public static MoveResult MoveBox(Room room, double x, double y, double dx, double dy, double hw, double hh)
        {
            bool hitX = false, hitY = false;
            int n = Math.Max(1, (int)Math.Ceiling(Math.Max(Math.Abs(dx), Math.Abs(dy)) / 2.0));
            double sx = dx / n, sy = dy / n;
            for (int k = 0; k < n; k++)
            {
                if (sx != 0.0)
                {
                    if (!Blocked(room, x + sx, y, hw, hh)) x += sx;
                    else { hitX = true; x = Nudge(room, x, y, sx, 0.0, hw, hh); }
                }
                if (sy != 0.0)
                {
                    if (!Blocked(room, x, y + sy, hw, hh)) y += sy;
                    else { hitY = true; y = Nudge(room, x, y, 0.0, sy, hw, hh); }
                }
            }
            return new MoveResult { x = x, y = y, hitX = hitX, hitY = hitY };
        }

        static double Nudge(Room room, double x, double y, double sx, double sy, double hw, double hh)
        {
            double ex = Math.Sign(sx) * 0.25, ey = Math.Sign(sy) * 0.25;
            for (int i = 0; i < 8; i++)
            {
                if (sx != 0.0) { if (Blocked(room, x + ex, y, hw, hh)) break; x += ex; }
                else { if (Blocked(room, x, y + ey, hw, hh)) break; y += ey; }
            }
            return sx != 0.0 ? x : y;
        }

        public static bool InExit(Room room, double x, double y)
        {
            var e = room.exit;
            return e != null && x >= e.x && x < e.x + e.w && y >= e.y && y < e.y + e.h + Cfg.T;
        }
    }
}
