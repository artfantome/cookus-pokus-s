// Le jeu jouable dans Unity : aucune scène à construire. Ajouter ce dossier à un projet vide suffit, le jeu démarre tout seul.
// Toute la règle du jeu vient de CookusPokus.Sim (testée hors Unity) ; ici : entrées, dessin, son, sauvegarde.
using System;
using System.Collections.Generic;
using CookusPokus.Sim;
using UnityEngine;
#if ENABLE_INPUT_SYSTEM && !ENABLE_LEGACY_INPUT_MANAGER
using UnityEngine.InputSystem;
#endif

namespace CookusPokus.Jeu
{
    public sealed class CookusBoot : MonoBehaviour
    {
        enum Etat { Titre, Jeu, Fin }

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void Demarrer()
        {
            if (FindFirstObjectByType<CookusBoot>() != null) return;
            var go = new GameObject("CookusPokus");
            DontDestroyOnLoad(go);
            go.AddComponent<CookusBoot>();
            go.AddComponent<AudioSource>();
        }

        // palette (src/render.js)
        static readonly Color32 FLOOR = SoftScreen.Hex("#0d0a1a"), WALL = SoftScreen.Hex("#241a38"), WALL_HI = SoftScreen.Hex("#3b2c58"), INK = SoftScreen.Hex("#f4ead0"),
            DIM = SoftScreen.Hex("#8b86a0"), RED = SoftScreen.Hex("#ff3b1f"), GRN = SoftScreen.Hex("#4cd04c"), GOLD = SoftScreen.Hex("#ffcf30"), ORG = SoftScreen.Hex("#ff8c2b"),
            TEAL = SoftScreen.Hex("#1fd6c1"), PINK = SoftScreen.Hex("#ff7ac8"), WHITE = SoftScreen.Hex("#ffffff"), BG = SoftScreen.Hex("#07060c"), CALM = SoftScreen.Hex("#9fe8ff");

        SoftScreen scr;
        Tune tune;
        List<object> salles;
        GameState g;
        Save save;
        readonly Dictionary<string, string> store = new Dictionary<string, string>();
        Etat etat = Etat.Titre;
        double acc;
        long graine = 1;
        string msg = "";
        double msgT;
        bool pDash, pStrike, pSing;
        int pPick = -1, pCyc;
        double tFlash;
        AudioSource aud;
        readonly Dictionary<string, AudioClip> sons = new Dictionary<string, AudioClip>();
        RunResult dernier;

        void Awake()
        {
            Cfg.ReadData = name =>
            {
                var ta = Resources.Load<TextAsset>("Donnees/" + name);
                if (ta == null) throw new InvalidOperationException("Donnée absente : Resources/Donnees/" + name + ".json (lancer outils/synchroniser_donnees.py)");
                return ta.text;
            };
            salles = Cfg.Salles();
            tune = Cfg.Defaults();
            scr = new SoftScreen();
            aud = GetComponent<AudioSource>();
            foreach (string k in new[] { Progress.SAVE_V2, Progress.SAVE_V1, Progress.OLD_BEST })
                if (PlayerPrefs.HasKey(k)) store[k] = PlayerPrefs.GetString(k);
            save = Progress.Load(store);
            MakeSounds();
        }

        // ── sons : de petites ondes synthétisées, pas de fichiers ──
        void MakeSounds()
        {
            sons["shot"] = Tone(880, 0.05, 0.15, 1); sons["hit"] = Tone(220, 0.08, 0.25, 2); sons["hurt"] = Tone(110, 0.25, 0.35, 2);
            sons["dash"] = Tone(520, 0.09, 0.15, 0); sons["calm"] = Tone(660, 0.3, 0.25, 0); sons["frag"] = Tone(1320, 0.12, 0.2, 0);
            sons["sing"] = Tone(440, 0.2, 0.15, 0); sons["won"] = Tone(784, 0.6, 0.3, 0); sons["dead"] = Tone(80, 0.7, 0.35, 2);
        }

        static AudioClip Tone(double hz, double dur, double vol, int kind)
        {
            const int sr = 22050;
            int n = (int)(sr * dur);
            var d = new float[n];
            var rnd = new System.Random(7);
            for (int i = 0; i < n; i++)
            {
                double t = (double)i / sr, env = 1.0 - (double)i / n;
                double w = kind == 1 ? (Math.Sin(2 * Math.PI * hz * t) > 0 ? 1 : -1) : kind == 2 ? (rnd.NextDouble() * 2 - 1) : Math.Sin(2 * Math.PI * hz * t);
                d[i] = (float)(w * env * vol);
            }
            var c = AudioClip.Create("t", n, 1, sr, false);
            c.SetData(d, 0);
            return c;
        }

        void Play(string k) { if (sons.TryGetValue(k, out var c)) aud.PlayOneShot(c); }

        // ── entrées (ancien gestionnaire ou Input System) ──
        static bool Down(KeyCode k, string isk)
        {
#if ENABLE_LEGACY_INPUT_MANAGER
            return Input.GetKeyDown(k);
#elif ENABLE_INPUT_SYSTEM
            var kb = Keyboard.current; if (kb == null) return false;
            var c = kb[(Key)Enum.Parse(typeof(Key), isk, true)];
            return c != null && c.wasPressedThisFrame;
#else
            return false;
#endif
        }

        static bool Held(KeyCode k, string isk)
        {
#if ENABLE_LEGACY_INPUT_MANAGER
            return Input.GetKey(k);
#elif ENABLE_INPUT_SYSTEM
            var kb = Keyboard.current; if (kb == null) return false;
            var c = kb[(Key)Enum.Parse(typeof(Key), isk, true)];
            return c != null && c.isPressed;
#else
            return false;
#endif
        }

        void Update()
        {
            if (msgT > 0) msgT -= Time.unscaledDeltaTime;
            if (etat == Etat.Titre)
            {
                if (Down(KeyCode.Return, "Enter") || Down(KeyCode.Space, "Space") || Down(KeyCode.Z, "Z")) Commencer();
                if (Down(KeyCode.Backspace, "Backspace")) { save = Progress.Wipe(store); Ecrire(); Msg("Progression effacée"); }
                Draw();
                return;
            }
            if (etat == Etat.Fin)
            {
                if (Down(KeyCode.Return, "Enter") || Down(KeyCode.Space, "Space")) { etat = Etat.Titre; }
                Draw();
                return;
            }
            // un appui bref ne doit pas se perdre entre deux pas de simulation
            pDash |= Down(KeyCode.Space, "Space") || Down(KeyCode.LeftShift, "LeftShift");
            pStrike |= Down(KeyCode.J, "J") || Down(KeyCode.Z, "Z");
            pSing |= Down(KeyCode.K, "K") || Down(KeyCode.X, "X");
            KeyCode[] nums = { KeyCode.Alpha1, KeyCode.Alpha2, KeyCode.Alpha3, KeyCode.Alpha4, KeyCode.Alpha5 };
            string[] nm = { "Digit1", "Digit2", "Digit3", "Digit4", "Digit5" };
            for (int i = 0; i < 5; i++) if (Down(nums[i], nm[i])) pPick = i;
            if (Down(KeyCode.E, "E")) pCyc = 1;
            if (Down(KeyCode.Q, "Q")) pCyc = -1;

            acc += Math.Min(0.1, Time.unscaledDeltaTime);
            while (acc >= Cfg.STEP && g.over == null)
            {
                acc -= Cfg.STEP;
                double mx = (Held(KeyCode.RightArrow, "RightArrow") || Held(KeyCode.D, "D") ? 1 : 0) - (Held(KeyCode.LeftArrow, "LeftArrow") || Held(KeyCode.A, "A") ? 1 : 0);
                double my = (Held(KeyCode.DownArrow, "DownArrow") || Held(KeyCode.S, "S") ? 1 : 0) - (Held(KeyCode.UpArrow, "UpArrow") || Held(KeyCode.W, "W") ? 1 : 0);
                double l = MathJs.Hypot(mx, my);
                if (l > 1) { mx /= l; my /= l; }
                var cmd = new Cmd { mx = mx, my = my, dash = pDash, strike = pStrike, strikeHeld = Held(KeyCode.J, "J") || Held(KeyCode.Z, "Z"),
                    sing = pSing, singHeld = Held(KeyCode.K, "K") || Held(KeyCode.X, "X"), pick = pPick, cyc = pCyc };
                pDash = pStrike = pSing = false; pPick = -1; pCyc = 0;
                Game.StepGame(g, cmd, Cfg.STEP);
                Evenements();
            }
            if (g.over != null) Terminer();
            Draw();
        }

        void Commencer()
        {
            graine = DateTime.Now.Ticks & 0x7fffffff;
            g = Game.MakeGame(tune, graine, salles);
            acc = 0; etat = Etat.Jeu; dernier = null;
        }

        void Terminer()
        {
            if (etat != Etat.Jeu) return;
            dernier = Progress.RecordRun(save, new RunIn { time = g.t, rooms = g.n.cleared + 1, arcs = g.arcs, frags = g.n.frags, won = g.over == "won" });
            Ecrire();
            etat = Etat.Fin;
        }

        void Ecrire()
        {
            Progress.Write(store, save);
            foreach (var kv in store) PlayerPrefs.SetString(kv.Key, kv.Value);
            PlayerPrefs.Save();
        }

        void Msg(string s) { msg = s; msgT = 2.5; }

        void Evenements()
        {
            foreach (var e in g.evs)
            {
                switch (e.t)
                {
                    case "shot": Play("shot"); break;
                    case "hitEm": case "hitBoss": Play("hit"); break;
                    case "hurt": Play("hurt"); tFlash = 0.15; break;
                    case "dash": Play("dash"); break;
                    case "singStart": Play("sing"); break;
                    case "calm": Play("calm"); Msg("Apaisé — arcane " + Magic.FmtArc((int)e.Num("arc"))); break;
                    case "frag": Play("frag"); break;
                    case "resolved": Msg("Salle résolue"); break;
                    case "flee": Msg("Fuite : le Refus monte"); break;
                    case "phase": Msg("Le Refus change de visage"); break;
                    case "won": Play("won"); break;
                    case "dead": Play("dead"); break;
                }
            }
            g.evs.Clear();
        }

        // ── dessin ──
        void Draw()
        {
            scr.Clear(BG);
            if (etat == Etat.Titre) DrawTitre();
            else
            {
                DrawSalle();
                if (etat == Etat.Fin) DrawFin();
            }
            scr.Flip();
            tFlash = Math.Max(0, tFlash - Time.unscaledDeltaTime);
        }

        void DrawTitre()
        {
            scr.TextC("COOKUS POKUS S", 50, GOLD);
            scr.TextC("Une aventure pour les enfants", 74, INK);
            scr.TextC("qui ont grandi sans finir", 86, INK);
            scr.TextC("ENTREE : jouer", 120, GRN);
            scr.TextC("Fleches/WASD bouger  ESPACE dash", 144, DIM);
            scr.TextC("J frapper  K chanter  1-5 / Q E chant", 156, DIM);
            scr.TextC("Arcanes : " + save.arcanes.Count + "/91  Parties : " + save.runs, 184, DIM);
            if (msgT > 0) scr.TextC(msg, 200, ORG);
        }

        void DrawSalle()
        {
            var r = g.room;
            for (int ty = 0; ty < r.h; ty++)
                for (int tx = 0; tx < r.w; tx++)
                {
                    bool s = r.solid[ty * r.w + tx] != 0;
                    scr.Rect(tx * Cfg.T, ty * Cfg.T, Cfg.T, Cfg.T, s ? WALL : FLOOR);
                    if (s && ty > 0 && r.solid[(ty - 1) * r.w + tx] == 0) scr.Rect(tx * Cfg.T, ty * Cfg.T, Cfg.T, 1, WALL_HI);
                }
            if (r.exit != null && g.resolved) scr.Frame(r.exit.x, r.exit.y, r.exit.w, r.exit.h, GRN);
            foreach (var f in g.frag) if (!f.got) scr.Rect(f.x - 2, f.y - 2, 4, 4, GOLD);
            foreach (var e in g.em)
            {
                if (e.state == "dead") continue;
                var c = e.state == "calm" ? CALM : (e.flash > 0 ? WHITE : (e.k == "ligne" ? TEAL : PINK));
                scr.Rect(e.x - 6, e.y - 6, 12, 12, c);
                if (e.state == "on") scr.Rect(e.x - 6, e.y - 10, 12.0 * e.calm, 2, CALM);
            }
            if (g.boss != null) scr.Rect(g.boss.x - 9, g.boss.y - 9, 18, 18, g.boss.flash > 0 ? WHITE : RED);
            foreach (var b in g.proj) scr.Rect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, SoftScreen.Hex(b.c));
            foreach (var s in g.shots) scr.Rect(s.x - 2, s.y - 2, 4, 4, WHITE);
            var p = g.p;
            if (p.inv <= 0 || ((int)(g.t * 20) % 2 == 0)) scr.Rect(p.x - 4, p.y - 4, 8, 8, p.dashing ? TEAL : INK);
            if (p.singing) scr.Frame(p.x - 8 - (p.singT * 10) % 8, p.y - 8 - (p.singT * 10) % 8, 16 + 2 * ((p.singT * 10) % 8), 16 + 2 * ((p.singT * 10) % 8), Accord(p.acc));

            // barre du bas
            scr.Rect(0, 192, 384, 24, BG);
            scr.Text("PV", 4, 196, INK);
            scr.Rect(22, 197, 60, 6, WALL); scr.Rect(22, 197, 60.0 * p.hp / Cfg.HP_MAX, 6, p.hp < 6 ? RED : GRN);
            scr.Text("REFUS", 90, 196, INK);
            scr.Rect(132, 197, 80, 6, WALL); scr.Rect(132, 197, 80.0 * g.refus / Cfg.REFUS_MAX, 6, RED);
            for (int i = 0; i < Magic.CHANT_ARCS.Length; i++)
            {
                string t = (i + 1).ToString();
                if (i == p.chant) scr.Rect(224 + i * 18 - 1, 194, 18, 12, Accord(p.acc));
                scr.Text(t, 224 + i * 18 + 4, 196, i == p.chant ? BG : DIM);
            }
            scr.Text("Hz " + Magic.FmtHz(Magic.HzOf(Magic.CHANT_ARCS[p.chant])), 4, 206, DIM);
            scr.Text(Magic.FmtTime(g.t), 330, 196, INK);
            if (msgT > 0) scr.TextC(msg, 8, GOLD);
            if (tFlash > 0) scr.Frame(0, 0, 384, 216, RED);
        }

        static Color32 Accord(double a) => a >= 0.75 ? GRN : a >= 0.4 ? GOLD : a > 0 ? ORG : DIM;

        void DrawFin()
        {
            scr.Rect(60, 60, 264, 96, BG); scr.Frame(60, 60, 264, 96, INK);
            bool won = g.over == "won";
            scr.TextC(won ? "LE REFUS S'APAISE" : "TU T'ES REPOSE", 72, won ? GOLD : ORG);
            scr.TextC("Temps " + Magic.FmtTime(g.t) + "  Fragments " + g.n.frags, 96, INK);
            if (dernier != null && dernier.newArcs.Count > 0) scr.TextC(dernier.newArcs.Count + " nouvel(s) arcane(s)", 112, GRN);
            scr.TextC("ENTREE : revenir", 134, DIM);
        }

        void OnGUI()
        {
            if (scr == null) return;
            float s = Mathf.Max(1, Mathf.Floor(Mathf.Min((float)Screen.width / SoftScreen.W, (float)Screen.height / SoftScreen.H)));
            float w = SoftScreen.W * s, h = SoftScreen.H * s;
            GUI.DrawTexture(new Rect((Screen.width - w) / 2, (Screen.height - h) / 2, w, h), scr.tex, ScaleMode.StretchToFill, false);
        }
    }
}
