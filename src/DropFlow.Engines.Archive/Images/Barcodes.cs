// SPDX-License-Identifier: GPL-3.0-or-later
using System.Globalization;
using System.Text;
using ImageMagick;
using ImageMagick.Drawing;
using ZXing.OneD;

namespace DropFlow.Engines.Archive.Images;

/// <summary>
/// Linear barcodes for the QR designer (<c>img.qr</c> with <c>symbology</c>): Code 128, EAN-13, UPC-A, Code 39 and ITF. ZXing.Net (already a
/// dependency) encodes the bars; DropFlow draws them as PNG (Magick.NET) or SVG with the human-readable text below. EAN-13 and UPC-A take the
/// digits without the check digit (it is added) or with it (it is checked).
/// </summary>
public static class Barcodes
{
    public static readonly string[] Symbologies = ["code128", "ean13", "upca", "code39", "itf"];

    /// <summary>The text that goes into the code, validated (check digit added for EAN-13 and UPC-A). Throws <see cref="ArgumentException"/>.</summary>
    public static string Normalize(string symbology, string text)
    {
        var t = text.Trim();
        switch (symbology)
        {
            case "ean13": return WithCheckDigit(t, 12, "EAN-13");
            case "upca": return WithCheckDigit(t, 11, "UPC-A");
            case "itf":
                if (t.Length == 0 || t.Length % 2 != 0 || !t.All(char.IsAsciiDigit)) throw new ArgumentException("ITF needs an even number of digits (for example 12345678).");
                if (t.Length > 80) throw new ArgumentException("ITF holds at most 80 digits.");
                return t;
            case "code39":
                t = t.ToUpperInvariant();
                if (t.Length == 0 || t.Length > 80 || t.Any(c => !(char.IsAsciiLetterUpper(c) || char.IsAsciiDigit(c) || "-. $/+%".Contains(c))))
                    throw new ArgumentException("Code 39 takes up to 80 capital letters A-Z, digits and - . space $ / + %.");
                return t;
            case "code128":
                if (t.Length == 0 || t.Length > 80 || t.Any(c => c < 32 || c > 126)) throw new ArgumentException("Code 128 takes up to 80 plain ASCII characters (letters, digits, punctuation).");
                return t;
            default:
                throw new ArgumentException($"Unknown barcode type '{symbology}'. Use {string.Join(", ", Symbologies)}.");
        }
    }

    /// <summary>Adds (or checks) the GS1 check digit of an EAN-13 / UPC-A number.</summary>
    public static string WithCheckDigit(string digits, int length, string name)
    {
        if (!digits.All(char.IsAsciiDigit) || (digits.Length != length && digits.Length != length + 1))
            throw new ArgumentException($"{name} needs {length} digits (the check digit is added) or {length + 1} digits.");
        var check = CheckDigit(digits[..length]);
        if (digits.Length == length) return digits + check;
        if (digits[length] != check) throw new ArgumentException($"The check digit of this {name} number is wrong: it should end in {check}.");
        return digits;
    }

    /// <summary>GS1 mod-10: weights 3 and 1 from the right.</summary>
    public static char CheckDigit(string digits)
    {
        var sum = 0;
        for (var i = 0; i < digits.Length; i++)
        {
            var d = digits[digits.Length - 1 - i] - '0';
            sum += i % 2 == 0 ? d * 3 : d;
        }
        return (char)('0' + (10 - sum % 10) % 10);
    }

    /// <summary>The modules (true = bar) without quiet zones.</summary>
    public static bool[] Modules(string symbology, string text)
    {
        var content = Normalize(symbology, text);
        if (symbology == "upca") return new EAN13Writer().encode("0" + content);   // UPC-A is EAN-13 with a leading zero
        OneDimensionalCodeWriter writer = symbology switch
        {
            "ean13" => new EAN13Writer(),
            "code39" => new Code39Writer(),
            "itf" => new ITFWriter(),
            _ => new Code128Writer(),
        };
        return writer.encode(content);
    }

    /// <summary>The bars as runs: (start module, width in modules).</summary>
    private static List<(int Start, int Width)> Runs(bool[] modules)
    {
        var runs = new List<(int, int)>();
        for (var i = 0; i < modules.Length;)
        {
            if (!modules[i]) { i++; continue; }
            var j = i;
            while (j < modules.Length && modules[j]) j++;
            runs.Add((i, j - i));
            i = j;
        }
        return runs;
    }

    private const int Quiet = 10;  // modules of white space on each side

    /// <summary>Picture size for a width in pixels: a whole number of pixels per module, bars about a third as high as wide (at least 40 px).</summary>
    public static (int Module, int Width, int BarHeight, int TextHeight) Layout(int moduleCount, int width, bool showText)
    {
        var module = Math.Max(1, width / (moduleCount + 2 * Quiet));
        var total = module * (moduleCount + 2 * Quiet);
        var barHeight = Math.Max(40, total / 3);
        var textHeight = showText ? Math.Max(14, module * 6) : 0;
        return (module, total, barHeight, textHeight);
    }

    public static string RenderSvg(string symbology, string text, string color, string background, int width, bool showText)
    {
        var content = Normalize(symbology, text);
        var modules = Modules(symbology, content);
        var (module, total, barHeight, textHeight) = Layout(modules.Length, width, showText);
        var height = barHeight + textHeight + module * 4;
        var sb = new StringBuilder();
        sb.Append(CultureInfo.InvariantCulture, $"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"{total}\" height=\"{height}\" viewBox=\"0 0 {total} {height}\" shape-rendering=\"crispEdges\">\n");
        if (!background.Equals("transparent", StringComparison.OrdinalIgnoreCase))
            sb.Append(CultureInfo.InvariantCulture, $"<rect width=\"{total}\" height=\"{height}\" fill=\"{Attr(background)}\"/>\n");
        sb.Append(CultureInfo.InvariantCulture, $"<g fill=\"{Attr(color)}\">");
        foreach (var (start, w) in Runs(modules))
            sb.Append(CultureInfo.InvariantCulture, $"<rect x=\"{(Quiet + start) * module}\" y=\"{module * 2}\" width=\"{w * module}\" height=\"{barHeight}\"/>");
        sb.Append("</g>\n");
        if (showText)
            sb.Append(CultureInfo.InvariantCulture, $"<text x=\"{total / 2}\" y=\"{module * 2 + barHeight + textHeight - textHeight / 5}\" font-family=\"ui-monospace,Consolas,monospace\" font-size=\"{textHeight * 4 / 5}\" text-anchor=\"middle\" fill=\"{Attr(color)}\">{System.Security.SecurityElement.Escape(content)}</text>\n");
        sb.Append("</svg>\n");
        return sb.ToString();
    }

    public static byte[] RenderPng(string symbology, string text, string color, string background, int width, bool showText)
    {
        var content = Normalize(symbology, text);
        var modules = Modules(symbology, content);
        var (module, total, barHeight, textHeight) = Layout(modules.Length, width, showText);
        var height = barHeight + textHeight + module * 4;
        var fg = ParseColor(color);
        var bg = background.Equals("transparent", StringComparison.OrdinalIgnoreCase) ? MagickColors.Transparent : ParseColor(background);
        using var image = new MagickImage(bg, (uint)total, (uint)height);
        var draw = new Drawables().FillColor(fg).StrokeColor(MagickColors.Transparent);
        foreach (var (start, w) in Runs(modules))
            draw.Rectangle((Quiet + start) * module, module * 2, (Quiet + start + w) * module - 1, module * 2 + barHeight - 1);
        if (showText)
        {
            if (DropFlow.Engines.Common.FontFiles.DefaultSans() is { } font) draw.Font(font);
            draw.FontPointSize(textHeight * 0.8).TextAlignment(TextAlignment.Center).Text(total / 2.0, module * 2 + barHeight + textHeight * 0.8, content);
        }
        draw.Draw(image);
        image.Format = MagickFormat.Png;
        return image.ToByteArray();
    }

    private static MagickColor ParseColor(string text)
    {
        try { return new MagickColor(text.Trim()); }
        catch (Exception ex) when (ex is ArgumentException or MagickException) { throw new ArgumentException($"'{text}' is not a colour."); }
    }

    private static string Attr(string value) => System.Security.SecurityElement.Escape(value.Trim()) ?? "";
}
