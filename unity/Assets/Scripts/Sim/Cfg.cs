// Constantes de la tranche jouable (miroir de donnees/config.json, vérifié par les tests) et chargement des données.
using System;
using System.Collections.Generic;

namespace CookusPokus.Sim
{
    public static class Cfg
    {
        public const double W = 384, H = 216, T = 8, STEP = 1.0 / 60.0, PLAY_B = 192, HP_MAX = 20, HIT = 2, INVULN = 1.2, HURT_HALF = 3, BODY_HALF = 4;
        public const double REFUS_MAX = 100, SING_GAIN = 5, SING_HEAL = 1, FLEE_UP = 10, BOSS_START = 100, ROOM_HEAL = 6, CALM_PER_SONG = 0.25;
        public const double SHOT_SPEED = 260, SHOT_HALF = 2, EM_HALF = 7, BOSS_HALF = 9, FRAG_R = 8, SING_CD = 0.5, SING_BUF = 0.2, HZ1 = 717.17, ARC_STEPS = 90;
        public const int PHASES = 5, EM_HP = 4;
        public static readonly int[] PHASE_ARC = { 2, 4, 47, 46, 78 };

        /// <summary>Lit un fichier de donnees/ par son nom (sans extension). Les tests le branchent sur le disque ; Unity sur Resources.</summary>
        public static Func<string, string> ReadData = name => throw new InvalidOperationException("Cfg.ReadData n'est pas branché");

        public static object Data(string name) => Json.Parse(ReadData(name));
        public static List<object> Salles() => Json.Arr(Data("salles"));
        public static Tune Defaults() => Tune.FromDict(Json.Obj(Json.Obj(Data("config"))["defaults"]));
        public static Dictionary<string, object> Ranges() => Json.Obj(Json.Obj(Data("config"))["ranges"]);
    }

    /// <summary>Les 20 réglages de test (donnees/config.json) + noFire (tests : 1 = aucun tir).</summary>
    public sealed class Tune
    {
        public double walk, dashSpeed, dashTime, dashRecharge, dashInvuln, pressure, pattern, phase, ramp, singTime, singSlow, density, singHeat,
            accordRange, strikeUp, strikeRate, autoChant, startGauge, shake, hitstop, noFire;

        public static readonly string[] Keys = { "walk", "dashSpeed", "dashTime", "dashRecharge", "dashInvuln", "pressure", "pattern", "phase", "ramp", "singTime", "singSlow",
            "density", "singHeat", "accordRange", "strikeUp", "strikeRate", "autoChant", "startGauge", "shake", "hitstop" };

        public double Get(string k)
        {
            switch (k)
            {
                case "walk": return walk; case "dashSpeed": return dashSpeed; case "dashTime": return dashTime; case "dashRecharge": return dashRecharge;
                case "dashInvuln": return dashInvuln; case "pressure": return pressure; case "pattern": return pattern; case "phase": return phase;
                case "ramp": return ramp; case "singTime": return singTime; case "singSlow": return singSlow; case "density": return density;
                case "singHeat": return singHeat; case "accordRange": return accordRange; case "strikeUp": return strikeUp; case "strikeRate": return strikeRate;
                case "autoChant": return autoChant; case "startGauge": return startGauge; case "shake": return shake; case "hitstop": return hitstop;
                case "noFire": return noFire;
            }
            throw new ArgumentException(k);
        }

        public void Set(string k, double v)
        {
            switch (k)
            {
                case "walk": walk = v; break; case "dashSpeed": dashSpeed = v; break; case "dashTime": dashTime = v; break; case "dashRecharge": dashRecharge = v; break;
                case "dashInvuln": dashInvuln = v; break; case "pressure": pressure = v; break; case "pattern": pattern = v; break; case "phase": phase = v; break;
                case "ramp": ramp = v; break; case "singTime": singTime = v; break; case "singSlow": singSlow = v; break; case "density": density = v; break;
                case "singHeat": singHeat = v; break; case "accordRange": accordRange = v; break; case "strikeUp": strikeUp = v; break; case "strikeRate": strikeRate = v; break;
                case "autoChant": autoChant = v; break; case "startGauge": startGauge = v; break; case "shake": shake = v; break; case "hitstop": hitstop = v; break;
                case "noFire": noFire = v; break;
                default: throw new ArgumentException(k);
            }
        }

        public static Tune FromDict(Dictionary<string, object> d)
        {
            var t = new Tune();
            foreach (var kv in d) if (kv.Value is double v) { try { t.Set(kv.Key, v); } catch (ArgumentException) { } }
            return t;
        }

        public Tune Clone() { var t = new Tune(); foreach (var k in Keys) t.Set(k, Get(k)); t.noFire = noFire; return t; }
    }
}
