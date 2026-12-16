// SPDX-License-Identifier: GPL-3.0-or-later
using System.Buffers.Binary;
using System.Globalization;
using System.IO.Compression;

namespace DropFlow.Engines.Media.Preview;

/// <summary>How a waveform picture looks. Colours are "#RGB", "#RRGGBB" or (background only) "transparent".</summary>
public sealed record WaveformStyle(int Width = 1600, int Height = 400, bool Mirrored = true, string Color = WaveformPicture.DefaultColor,
    string Background = WaveformPicture.DefaultBackground, bool Axis = false);

/// <summary>
/// Draws a waveform picture (<c>aud.waveform</c>) from peak values: bars 3 px wide with a 1 px gap, mirrored around the middle or standing on
/// the bottom, and an optional time axis with labels drawn in DropFlow's own 5×7 pixel digits (no font needed, the same pixels everywhere).
/// Pure integer drawing into RGBA, then an own PNG encoder. The website ports it line by line (web/src/engine/lib/waveform.ts); a shared
/// fixture compares the SHA-256 of the pixels.
/// </summary>
public static class WaveformPicture
{
    public const string DefaultColor = "#6D4AFF";       // DropFlow violet
    public const string DefaultBackground = "#FBF9F6";  // warm paper
    public const string AxisColor = "#6B6577";
    public const int BarWidth = 3, Pitch = 4, AxisHeight = 28;

    private static readonly int[] TickSteps = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 14400];

    /// <summary>5×7 glyphs for 0-9 and ':' (each row 5 bits, high bit on the left).</summary>
    private static readonly Dictionary<char, int[]> Glyphs = new()
    {
        ['0'] = [0x0E, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0E],
        ['1'] = [0x04, 0x0C, 0x04, 0x04, 0x04, 0x04, 0x0E],
        ['2'] = [0x0E, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1F],
        ['3'] = [0x1F, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0E],
        ['4'] = [0x02, 0x06, 0x0A, 0x12, 0x1F, 0x02, 0x02],
        ['5'] = [0x1F, 0x10, 0x1E, 0x01, 0x01, 0x11, 0x0E],
        ['6'] = [0x06, 0x08, 0x10, 0x1E, 0x11, 0x11, 0x0E],
        ['7'] = [0x1F, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
        ['8'] = [0x0E, 0x11, 0x11, 0x0E, 0x11, 0x11, 0x0E],
        ['9'] = [0x0E, 0x11, 0x11, 0x0F, 0x01, 0x02, 0x0C],
        [':'] = [0x00, 0x0C, 0x0C, 0x00, 0x0C, 0x0C, 0x00],
    };

    /// <summary>How many bars fit in a picture of this width.</summary>
    public static int BarsFor(int width) => Math.Max(1, width / Pitch);

    /// <summary>Parses "#RGB", "#RRGGBB" or "transparent" into RGBA; null when invalid.</summary>
    public static byte[]? ParseColor(string text, bool allowTransparent)
    {
        var t = text.Trim().ToLowerInvariant();
        if (allowTransparent && t is "transparent" or "none") return [0, 0, 0, 0];
        if (t.StartsWith('#')) t = t[1..];
        if (t.Length == 3) t = string.Concat(t.Select(c => $"{c}{c}"));
        if (t.Length != 6 || !t.All(char.IsAsciiHexDigit)) return null;
        return [byte.Parse(t[..2], NumberStyles.HexNumber), byte.Parse(t[2..4], NumberStyles.HexNumber), byte.Parse(t[4..], NumberStyles.HexNumber), 255];
    }

    /// <summary>"0:05", "1:30", "1:02:03".</summary>
    public static string TimeLabel(int seconds, bool hours)
    {
        var h = seconds / 3600;
        var m = seconds / 60 % 60;
        var s = seconds % 60;
        return hours ? $"{h}:{m:00}:{s:00}" : $"{seconds / 60}:{s:00}";
    }

    /// <summary>The RGBA pixels (row by row) of the picture for <paramref name="peaks"/> (one per bar, 0..1).</summary>
    public static byte[] Render(IReadOnlyList<double> peaks, WaveformStyle style, double durationSeconds)
    {
        int w = style.Width, h = style.Height;
        var fg = ParseColor(style.Color, false) ?? throw new ArgumentException($"'{style.Color}' is not a colour.");
        var bg = ParseColor(style.Background, true) ?? throw new ArgumentException($"'{style.Background}' is not a colour.");
        var axisColor = ParseColor(AxisColor, false)!;
        var pixels = new byte[w * h * 4];
        Fill(pixels, w, 0, 0, w, h, bg);

        var axis = style.Axis && durationSeconds > 0 && h > AxisHeight + 20;
        var plotH = axis ? h - AxisHeight : h;
        var n = BarsFor(w);
        var offset = (w - n * Pitch + (Pitch - BarWidth)) / 2;
        for (var i = 0; i < n; i++)
        {
            var v = i < peaks.Count ? Math.Clamp(peaks[i], 0, 1) : 0;
            int barH, y0;
            if (style.Mirrored)
            {
                barH = Math.Max(1, (int)Math.Floor(v * (plotH - 2) + 0.5));
                y0 = (plotH - barH) / 2;
            }
            else
            {
                barH = Math.Max(1, (int)Math.Floor(v * (plotH - 1) + 0.5));
                y0 = plotH - barH;
            }
            Fill(pixels, w, offset + i * Pitch, y0, BarWidth, barH, fg);
        }

        if (axis) DrawAxis(pixels, w, plotH, durationSeconds, axisColor);
        return pixels;
    }

    private static void DrawAxis(byte[] pixels, int w, int plotH, double duration, byte[] color)
    {
        Fill(pixels, w, 0, plotH, w, 1, color);
        var step = TickSteps[^1];
        foreach (var candidate in TickSteps)
            if (candidate / duration * w >= 90) { step = candidate; break; }
        var hours = duration >= 3600;
        var prevRight = int.MinValue;
        for (var k = 0; k * step <= duration; k++)
        {
            var x = (int)Math.Floor(k * step / duration * (w - 1) + 0.5);
            Fill(pixels, w, x, plotH + 1, 1, 5, color);
            var label = TimeLabel(k * step, hours);
            var textW = label.Length * 12 - 2;
            var left = Math.Clamp(x - textW / 2, 0, Math.Max(0, w - textW));
            if (left < prevRight + 6) continue;
            DrawText(pixels, w, left, plotH + 9, label, color);
            prevRight = left + textW;
        }
    }

    private static void DrawText(byte[] pixels, int w, int left, int top, string text, byte[] color)
    {
        for (var c = 0; c < text.Length; c++)
        {
            var glyph = Glyphs[text[c]];
            for (var row = 0; row < 7; row++)
                for (var col = 0; col < 5; col++)
                    if ((glyph[row] & (0x10 >> col)) != 0) Fill(pixels, w, left + c * 12 + col * 2, top + row * 2, 2, 2, color);
        }
    }

    private static void Fill(byte[] pixels, int w, int x, int y, int fw, int fh, byte[] color)
    {
        var h = pixels.Length / 4 / w;
        int x0 = Math.Max(0, x), y0 = Math.Max(0, y), x1 = Math.Min(w, x + fw), y1 = Math.Min(h, y + fh);
        for (var yy = y0; yy < y1; yy++)
            for (var xx = x0; xx < x1; xx++)
            {
                var p = (yy * w + xx) * 4;
                pixels[p] = color[0];
                pixels[p + 1] = color[1];
                pixels[p + 2] = color[2];
                pixels[p + 3] = color[3];
            }
    }

    // ---- PNG ---------------------------------------------------------------------------------------------------------------------

    /// <summary>An 8-bit RGBA PNG of the pixels (filter "none", zlib).</summary>
    public static byte[] EncodePng(byte[] rgba, int width, int height)
    {
        using var raw = new MemoryStream();
        using (var z = new ZLibStream(raw, CompressionLevel.Optimal, leaveOpen: true))
        {
            for (var y = 0; y < height; y++)
            {
                z.WriteByte(0);
                z.Write(rgba, y * width * 4, width * 4);
            }
        }
        using var png = new MemoryStream();
        png.Write([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
        var ihdr = new byte[13];
        BinaryPrimitives.WriteInt32BigEndian(ihdr, width);
        BinaryPrimitives.WriteInt32BigEndian(ihdr.AsSpan(4), height);
        ihdr[8] = 8;  // bit depth
        ihdr[9] = 6;  // RGBA
        Chunk(png, "IHDR", ihdr);
        Chunk(png, "IDAT", raw.ToArray());
        Chunk(png, "IEND", []);
        return png.ToArray();
    }

    private static void Chunk(Stream s, string type, byte[] data)
    {
        Span<byte> len = stackalloc byte[4];
        BinaryPrimitives.WriteInt32BigEndian(len, data.Length);
        s.Write(len);
        var typeBytes = System.Text.Encoding.ASCII.GetBytes(type);
        s.Write(typeBytes);
        s.Write(data);
        var crc = Crc32(typeBytes, data);
        BinaryPrimitives.WriteUInt32BigEndian(len, crc);
        s.Write(len);
    }

    private static readonly uint[] CrcTable = MakeCrcTable();

    private static uint[] MakeCrcTable()
    {
        var table = new uint[256];
        for (uint n = 0; n < 256; n++)
        {
            var c = n;
            for (var k = 0; k < 8; k++) c = (c & 1) != 0 ? 0xEDB88320 ^ (c >> 1) : c >> 1;
            table[n] = c;
        }
        return table;
    }

    private static uint Crc32(byte[] a, byte[] b)
    {
        var c = 0xFFFFFFFFu;
        foreach (var x in a) c = CrcTable[(c ^ x) & 0xFF] ^ (c >> 8);
        foreach (var x in b) c = CrcTable[(c ^ x) & 0xFF] ^ (c >> 8);
        return c ^ 0xFFFFFFFFu;
    }
}
