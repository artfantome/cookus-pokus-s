// Faux UnityEngine, juste assez pour vérifier que la vue (Assets/Scripts/Jeu) compile. Ce n'est PAS Unity.
using System;
namespace UnityEngine
{
    public struct Color32 { public byte r, g, b, a; public Color32(byte r, byte g, byte b, byte a) { this.r = r; this.g = g; this.b = b; this.a = a; } }
    public struct Rect { public Rect(float x, float y, float w, float h) { } }
    public enum TextureFormat { RGBA32 }
    public enum FilterMode { Point }
    public enum TextureWrapMode { Clamp }
    public enum ScaleMode { StretchToFill }
    public enum RuntimeInitializeLoadType { AfterSceneLoad }
    public enum KeyCode { Return, Space, Z, Backspace, LeftShift, J, K, X, E, Q, D, A, S, W, RightArrow, LeftArrow, DownArrow, UpArrow, Alpha1, Alpha2, Alpha3, Alpha4, Alpha5 }
    public class RuntimeInitializeOnLoadMethodAttribute : Attribute { public RuntimeInitializeOnLoadMethodAttribute(RuntimeInitializeLoadType t) { } }
    public static class Mathf { public static int Max(int a, int b) => Math.Max(a, b); public static int Min(int a, int b) => Math.Min(a, b); public static float Max(float a, float b) => Math.Max(a, b); public static float Min(float a, float b) => Math.Min(a, b); public static float Floor(float a) => (float)Math.Floor(a); }
    public class Object { public static T FindFirstObjectByType<T>() where T : Object => null; public static void DontDestroyOnLoad(Object o) { } }
    public class Component : Object { public T GetComponent<T>() => default; }
    public class GameObject : Object { public GameObject(string n) { } public T AddComponent<T>() where T : Component, new() => new T(); }
    public class MonoBehaviour : Component { }
    public class Texture : Object { }
    public class Texture2D : Texture { public Texture2D(int w, int h, TextureFormat f, bool m) { } public FilterMode filterMode; public TextureWrapMode wrapMode; public void SetPixels32(Color32[] c) { } public void Apply(bool b) { } }
    public class TextAsset : Object { public string text; }
    public static class Resources { public static T Load<T>(string p) where T : Object => null; }
    public class AudioClip : Object { public static AudioClip Create(string n, int l, int c, int f, bool s) => new AudioClip(); public bool SetData(float[] d, int o) => true; }
    public class AudioSource : Component { public void PlayOneShot(AudioClip c) { } }
    public static class PlayerPrefs { public static bool HasKey(string k) => false; public static string GetString(string k) => ""; public static void SetString(string k, string v) { } public static void Save() { } }
    public static class Time { public static float unscaledDeltaTime; }
    public static class Screen { public static int width, height; }
    public static class GUI { public static void DrawTexture(Rect r, Texture t, ScaleMode m, bool a) { } }
    public static class Input { public static bool GetKeyDown(KeyCode k) => false; public static bool GetKey(KeyCode k) => false; }
}
