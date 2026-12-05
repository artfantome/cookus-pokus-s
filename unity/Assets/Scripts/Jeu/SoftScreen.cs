// Écran logiciel 384×216 : un tableau de pixels envoyé dans une texture, comme le canvas de la version web.
using UnityEngine;

namespace CookusPokus.Jeu
{
    public sealed class SoftScreen
    {
        public const int W = 384, H = 216;
        public readonly Texture2D tex;
        readonly Color32[] buf = new Color32[W * H];

        public SoftScreen()
        {
            tex = new Texture2D(W, H, TextureFormat.RGBA32, false) { filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp };
        }

        public static Color32 Hex(string h)
        {
            h = h.TrimStart('#');
            return new Color32(System.Convert.ToByte(h.Substring(0, 2), 16), System.Convert.ToByte(h.Substring(2, 2), 16), System.Convert.ToByte(h.Substring(4, 2), 16), 255);
        }

        public void Clear(Color32 c) { for (int i = 0; i < buf.Length; i++) buf[i] = c; }

        public void Rect(double x, double y, double w, double h, Color32 c)
        {
            int x0 = Mathf.Max(0, (int)System.Math.Round(x)), y0 = Mathf.Max(0, (int)System.Math.Round(y));
            int x1 = Mathf.Min(W, (int)System.Math.Round(x + w)), y1 = Mathf.Min(H, (int)System.Math.Round(y + h));
            for (int yy = y0; yy < y1; yy++)
                for (int xx = x0; xx < x1; xx++) buf[(H - 1 - yy) * W + xx] = c;   // Unity : l'origine d'une texture est en bas
        }

        public void Frame(double x, double y, double w, double h, Color32 c)
        {
            Rect(x, y, w, 1, c); Rect(x, y + h - 1, w, 1, c); Rect(x, y, 1, h, c); Rect(x + w - 1, y, 1, h, c);
        }

        public int TextWidth(string s) => s.Length * 8;

        public void Text(string s, int x, int y, Color32 c)
        {
            foreach (char ch in s)
            {
                int gi = Font8.Chars.IndexOf(ch);
                if (gi < 0) gi = Font8.Chars.IndexOf('?');
                var g = Font8.Glyphs[gi];
                for (int r = 0; r < 8; r++)
                    for (int b = 0; b < 8; b++)
                        if ((g[r] & (0x80 >> b)) != 0) Rect(x + b, y + r, 1, 1, c);
                x += 8;
            }
        }

        public void TextC(string s, int y, Color32 c) { Text(s, (W - TextWidth(s)) / 2, y, c); }

        public void Flip() { tex.SetPixels32(buf); tex.Apply(false); }
    }
}
