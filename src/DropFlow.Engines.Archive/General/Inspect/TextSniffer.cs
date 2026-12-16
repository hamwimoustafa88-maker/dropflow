// SPDX-License-Identifier: GPL-3.0-or-later
using System.Text;

namespace DropFlow.Engines.Archive.General.Inspect;

/// <summary>
/// How the bytes of a text file are encoded. <paramref name="Name"/> is technical ("UTF-8", "UTF-16 LE", "Windows-1256"); <paramref name="Bom"/>
/// says the file starts with a byte-order mark; <paramref name="Guess"/> marks a best guess (no BOM, single-byte code page);
/// <paramref name="Script"/> is "arabic" or "western" for the code-page guesses.
/// </summary>
public sealed record TextEncodingInfo(string Name, bool Bom, bool Guess, string? Script = null, int BomLength = 0);

/// <summary>
/// Decides whether bytes are text and how they are encoded: byte-order marks (UTF-8, UTF-16, UTF-32), UTF-16 without a mark, valid UTF-8,
/// plain ASCII, and for other single-byte text a guess between Windows-1256 (Arabic) and Windows-1252 (Western). The same rules are
/// ported to the website (web/src/engine/lib/inspect/text-sniff.ts); shared fixtures keep them identical.
/// </summary>
public static class TextSniffer
{
    /// <summary>The encoding of <paramref name="head"/>, or null when the bytes are not text. <paramref name="truncated"/>: more bytes follow.</summary>
    public static TextEncodingInfo? Detect(ReadOnlySpan<byte> head, bool truncated)
    {
        if (head.Length == 0) return null;
        if (StartsWith(head, [0xEF, 0xBB, 0xBF])) return new("UTF-8", true, false, null, 3);
        if (StartsWith(head, [0xFF, 0xFE, 0x00, 0x00])) return new("UTF-32 LE", true, false, null, 4);
        if (StartsWith(head, [0x00, 0x00, 0xFE, 0xFF])) return new("UTF-32 BE", true, false, null, 4);
        if (StartsWith(head, [0xFF, 0xFE])) return Utf16Clean(head[2..], littleEndian: true) ? new("UTF-16 LE", true, false, null, 2) : null;
        if (StartsWith(head, [0xFE, 0xFF])) return Utf16Clean(head[2..], littleEndian: false) ? new("UTF-16 BE", true, false, null, 2) : null;

        var sample = head[..Math.Min(head.Length, 4096)];
        // UTF-16 without a mark: one byte of almost every pair is zero (ASCII-range text).
        if (sample.Length >= 8)
        {
            int zeroEven = 0, zeroOdd = 0, pairs = sample.Length / 2;
            for (var i = 0; i + 1 < sample.Length; i += 2)
            {
                if (sample[i] == 0) zeroEven++;
                if (sample[i + 1] == 0) zeroOdd++;
            }
            if (zeroOdd * 10 >= pairs * 7 && zeroEven * 20 <= pairs && Utf16Clean(head, true)) return new("UTF-16 LE", false, true);
            if (zeroEven * 10 >= pairs * 7 && zeroOdd * 20 <= pairs && Utf16Clean(head, false)) return new("UTF-16 BE", false, true);
        }

        var high = 0;
        foreach (var b in head)
        {
            if (b < 0x20 && b is not (0x09 or 0x0A or 0x0C or 0x0D or 0x1B)) return null;
            if (b == 0x7F) return null;
            if (b >= 0x80) high++;
        }
        if (high == 0) return new("ASCII", false, false);
        if (IsValidUtf8(head, truncated)) return new("UTF-8", false, false);
        return LooksArabic(head) ? new("Windows-1256", false, true, "arabic") : new("Windows-1252", false, true, "western");
    }

    /// <summary>True when UTF-16 code units hold no control characters other than tab, line breaks and form feed.</summary>
    private static bool Utf16Clean(ReadOnlySpan<byte> body, bool littleEndian)
    {
        var limit = Math.Min(body.Length - body.Length % 2, 4096);
        for (var i = 0; i + 1 < limit; i += 2)
        {
            var c = littleEndian ? body[i] | (body[i + 1] << 8) : (body[i] << 8) | body[i + 1];
            if (c < 0x20 && c is not (0x09 or 0x0A or 0x0C or 0x0D)) return false;
        }
        return true;
    }

    /// <summary>Strict UTF-8 check (no overlongs, no surrogates). A sequence cut by the end of a truncated sample is allowed.</summary>
    public static bool IsValidUtf8(ReadOnlySpan<byte> b, bool truncated)
    {
        var i = 0;
        while (i < b.Length)
        {
            var c = b[i];
            if (c < 0x80) { i++; continue; }
            int need;
            int min;
            if (c >= 0xC2 && c <= 0xDF) { need = 1; min = 0x80; }
            else if (c >= 0xE0 && c <= 0xEF) { need = 2; min = 0x800; }
            else if (c >= 0xF0 && c <= 0xF4) { need = 3; min = 0x10000; }
            else return false;
            if (i + need >= b.Length)
            {
                if (!truncated) return false;
                // cut at the end of the sample: check the bytes that are there
                for (var k = i + 1; k < b.Length; k++) if ((b[k] & 0xC0) != 0x80) return false;
                return true;
            }
            var cp = c & (need == 1 ? 0x1F : need == 2 ? 0x0F : 0x07);
            for (var k = 1; k <= need; k++)
            {
                var n = b[i + k];
                if ((n & 0xC0) != 0x80) return false;
                cp = (cp << 6) | (n & 0x3F);
            }
            if (cp < min || cp > 0x10FFFF || (cp >= 0xD800 && cp <= 0xDFFF)) return false;
            i += need + 1;
        }
        return true;
    }

    /// <summary>
    /// Windows-1256 or Windows-1252? Arabic words are runs of high bytes that fall on Arabic letters of code page 1256; Western text has
    /// single accented letters between ASCII ones. Bytes that code page 1252 leaves undefined (0x81 0x8D 0x8F 0x90 0x9D) decide at once.
    /// </summary>
    public static bool LooksArabic(ReadOnlySpan<byte> b)
    {
        int high = 0, arabic = 0, runs = 0, run = 0;
        foreach (var c in b)
        {
            if (c is 0x81 or 0x8D or 0x8F or 0x90 or 0x9D) return true;
            if (c >= 0x80)
            {
                high++;
                if (IsArabicLetter1256(c)) arabic++;
                if (run == 0) runs++;
                run++;
            }
            else run = 0;
        }
        if (high == 0) return false;
        // arabic * 10 >= high * 7  and  average run >= 2.5 (high / runs >= 2.5  <=>  high * 2 >= runs * 5)
        return arabic * 10 >= high * 7 && high * 2 >= runs * 5;
    }

    private static bool IsArabicLetter1256(byte c) =>
        (c >= 0xC1 && c <= 0xD6) || (c >= 0xD8 && c <= 0xDF) || c == 0xE1 || (c >= 0xE3 && c <= 0xE6) || c == 0xEC || c == 0xED
        || c is 0x8A or 0x8E or 0x98 or 0xAA or 0xC0 or 0xA1 or 0xBA or 0xBF
        || (c >= 0xF0 && c <= 0xF3) || c is 0xF5 or 0xF6 or 0xF8 or 0xFA;

    /// <summary>
    /// The first characters of the text as a plain string for format checks ("&lt;?xml", "{"): UTF-16/32 are decoded, every other encoding
    /// is read byte by byte (only ASCII markers are looked for).
    /// </summary>
    public static string Preview(ReadOnlySpan<byte> head, TextEncodingInfo encoding, int maxChars = 4096)
    {
        var body = head[encoding.BomLength..];
        var sb = new StringBuilder();
        switch (encoding.Name)
        {
            case "UTF-16 LE":
            case "UTF-16 BE":
                for (var i = 0; i + 1 < body.Length && sb.Length < maxChars; i += 2)
                    sb.Append((char)(encoding.Name.EndsWith("LE") ? body[i] | (body[i + 1] << 8) : (body[i] << 8) | body[i + 1]));
                break;
            case "UTF-32 LE":
            case "UTF-32 BE":
                for (var i = 0; i + 3 < body.Length && sb.Length < maxChars; i += 4)
                {
                    var cp = encoding.Name.EndsWith("LE")
                        ? body[i] | (body[i + 1] << 8) | (body[i + 2] << 16) | (body[i + 3] << 24)
                        : (body[i] << 24) | (body[i + 1] << 16) | (body[i + 2] << 8) | body[i + 3];
                    sb.Append(cp is >= 0 and < 0x80 ? (char)cp : '?');
                }
                break;
            default:
                for (var i = 0; i < body.Length && sb.Length < maxChars; i++) sb.Append(body[i] < 0x80 ? (char)body[i] : '?');
                break;
        }
        return sb.ToString();
    }

    private static bool StartsWith(ReadOnlySpan<byte> b, ReadOnlySpan<byte> sig) => b.Length >= sig.Length && b[..sig.Length].SequenceEqual(sig);
}
