// SPDX-License-Identifier: GPL-3.0-or-later
namespace DropFlow.Engines.Pdf.Cad;

internal readonly record struct Rgb(byte R, byte G, byte B)
{
    public static readonly Rgb Black = new(0, 0, 0);

    public static Rgb FromInt(int value) => new((byte)(value >> 16), (byte)(value >> 8), (byte)value);

    public string Hex => $"#{R:x2}{G:x2}{B:x2}";
}

/// <summary>
/// The AutoCAD Color Index: 1-9 are fixed colours, 10-249 are 24 hues (every 15 degrees) in five brightness steps, each full and pale,
/// and 250-255 are greys. Index 7 is "black or white, whichever contrasts with the background": DropFlow draws on white, so black.
/// </summary>
internal static class Aci
{
    private static readonly Rgb[] Table = Build();

    public static Rgb Color(int index) => index is >= 1 and <= 255 ? Table[index] : Rgb.Black;

    private static Rgb[] Build()
    {
        var t = new Rgb[256];
        int[] fixedColors = [0x000000, 0xFF0000, 0xFFFF00, 0x00FF00, 0x00FFFF, 0x0000FF, 0xFF00FF, 0x000000, 0x414141, 0x808080];
        for (var i = 0; i < fixedColors.Length; i++) t[i] = Rgb.FromInt(fixedColors[i]);
        // value (brightest channel) and the pale variant's lowest channel for the five steps
        int[] value = [255, 189, 129, 104, 79];
        int[] pale = [170, 126, 86, 69, 53];
        for (var i = 10; i <= 249; i++)
        {
            var hue = (i - 10) / 10 * 15.0;
            var step = (i % 10) / 2;
            var max = value[step];
            var min = i % 2 == 0 ? 0 : pale[step];
            t[i] = FromHue(hue, max, min);
        }
        int[] greys = [0x33, 0x50, 0x69, 0x82, 0xBE, 0xFF];
        for (var i = 0; i < greys.Length; i++) t[250 + i] = new Rgb((byte)greys[i], (byte)greys[i], (byte)greys[i]);
        return t;
    }

    /// <summary>HSV-style colour: the strongest channel is <paramref name="max"/>, the weakest <paramref name="min"/>.</summary>
    private static Rgb FromHue(double hue, int max, int min)
    {
        // red is full within 60 degrees of 0, green of 120, blue of 240, and fades to nothing over the next 60 degrees
        double Peak(double centre)
        {
            var d = Math.Abs(((hue - centre) % 360 + 540) % 360 - 180);
            return d <= 60 ? 1 : d >= 120 ? 0 : (120 - d) / 60;
        }
        byte C(double centre) => (byte)Math.Floor(min + (max - min) * Peak(centre));
        return new Rgb(C(0), C(120), C(240));
    }
}
