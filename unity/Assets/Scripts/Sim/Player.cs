// Marc vu du dessus (src/player.js) : 8 directions, dash, collisions maison.
using System;
using System.Collections.Generic;

namespace CookusPokus.Sim
{
    public sealed class Player
    {
        public double x, y, hp = Cfg.HP_MAX, fx = 0, fy = -1, dashCd, dashDx, dashDy = -1, dashBuf, inv, singT, singCd, singBuf, acc, shotCd, flash;
        public int dashN, chant;
        public bool dashing, singing;
        public List<double[]> trail = new List<double[]>();

        public Player(Room room) { x = room.startX; y = room.startY; }

        /// <summary>mx,my : vecteur de déplacement (longueur ≤ 1). Renvoie true si un dash démarre ce pas.</summary>
        public bool Step(Room room, double mx, double my, bool pressDash, Tune tune, double dt, double speedMul)
        {
            bool dashStarted = false;
            inv = Math.Max(0.0, inv - dt);
            dashCd = Math.Max(0.0, dashCd - dt);
            dashBuf = pressDash ? 0.12 : Math.Max(0.0, dashBuf - dt);
            if (mx != 0.0 || my != 0.0)
            {
                double l = MathJs.Hypot(mx, my);
                fx = mx / l; fy = my / l;
            }
            if (dashN <= 0 && dashBuf > 0.0 && dashCd <= 0.0)
            {
                dashDx = fx; dashDy = fy;
                dashN = Math.Max(1, (int)MathJs.Round(tune.dashTime / dt));
                dashCd = Math.Max(tune.dashRecharge, dashN * dt);
                dashBuf = 0.0;
                dashStarted = true;
            }
            double vx, vy;
            if (dashN > 0)
            {
                vx = dashDx * tune.dashSpeed; vy = dashDy * tune.dashSpeed;
                dashN--; dashing = true;
                trail.Add(new[] { x, y });
                if (trail.Count > 4) trail.RemoveAt(0);
            }
            else
            {
                vx = mx * tune.walk * speedMul; vy = my * tune.walk * speedMul;
                dashing = false;
                if (trail.Count > 0) trail.RemoveAt(0);
            }
            var r = World.MoveBox(room, x, y, vx * dt, vy * dt, Cfg.BODY_HALF, Cfg.BODY_HALF);
            x = r.x; y = r.y;
            return dashStarted;
        }
    }
}
