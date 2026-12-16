// SPDX-License-Identifier: GPL-3.0-or-later
using System.Globalization;
using System.Text;

namespace DropFlow.Engines.Pdf.Cad;

/// <summary>
/// Plain text from TEXT and MTEXT values: control codes (%%d, %%c, %%p...), \U+XXXX escapes, and MTEXT formatting (fonts, heights,
/// colours, underline toggles, stacked fractions) removed. MTEXT paragraph breaks (\P) become new lines. Arabic letters pass through.
/// </summary>
internal static class DxfText
{
    /// <summary>A TEXT/ATTRIB value: %% codes and \U+XXXX escapes.</summary>
    public static string Plain(string value) => Percent(Unicode(value));

    /// <summary>An MTEXT value, as lines.</summary>
    public static string[] MText(string value)
    {
        var s = Unicode(value);
        var sb = new StringBuilder(s.Length);
        for (var i = 0; i < s.Length; i++)
        {
            var c = s[i];
            if (c is '{' or '}') continue;
            if (c != '\\' || i + 1 >= s.Length) { sb.Append(c); continue; }

            var code = s[++i];
            switch (code)
            {
                case 'P' or 'X' or 'N': sb.Append('\n'); break;
                case '~': sb.Append(' '); break;
                case '\\' or '{' or '}': sb.Append(code); break;
                case 'L' or 'l' or 'O' or 'o' or 'K' or 'k': break;   // underline / overline / strike-through on or off
                case 'S':
                {
                    // stacked text "\S1/2;", "\S+0.1^-0.1;", "\S1#2;" becomes "1/2"
                    var end = s.IndexOf(';', i + 1);
                    if (end < 0) end = s.Length;
                    sb.Append(s[(i + 1)..end].Replace('^', '/').Replace('#', '/'));
                    i = end;
                    break;
                }
                case 'A' or 'C' or 'c' or 'f' or 'F' or 'H' or 'Q' or 'T' or 'W' or 'p':
                {
                    var end = s.IndexOf(';', i + 1);
                    i = end < 0 ? s.Length : end;
                    break;
                }
                default: sb.Append(code); break;
            }
        }
        return Percent(sb.ToString()).Split('\n');
    }

    /// <summary>\U+0627 escapes (older files store non-ASCII letters this way) and \M+nXXXX double-byte escapes (dropped).</summary>
    private static string Unicode(string s)
    {
        if (!s.Contains("\\U+", StringComparison.OrdinalIgnoreCase) && !s.Contains("\\M+", StringComparison.OrdinalIgnoreCase)) return s;
        var sb = new StringBuilder(s.Length);
        for (var i = 0; i < s.Length; i++)
        {
            if (s[i] == '\\' && i + 6 < s.Length && (s[i + 1] is 'U' or 'u') && s[i + 2] == '+'
                && int.TryParse(s.AsSpan(i + 3, 4), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out var cp))
            {
                sb.Append(cp is >= 0xD800 and <= 0xDFFF ? '�' : (char)cp);
                i += 6;
                continue;
            }
            if (s[i] == '\\' && i + 7 < s.Length && (s[i + 1] is 'M' or 'm') && s[i + 2] == '+')
            {
                i += 7;
                continue;
            }
            sb.Append(s[i]);
        }
        return sb.ToString();
    }

    /// <summary>%%d degree, %%c diameter, %%p plus-minus, %%% percent, %%nnn a character code; %%u/%%o/%%k toggles removed.</summary>
    private static string Percent(string s)
    {
        if (!s.Contains("%%", StringComparison.Ordinal)) return s;
        var sb = new StringBuilder(s.Length);
        for (var i = 0; i < s.Length; i++)
        {
            if (s[i] != '%' || i + 2 >= s.Length || s[i + 1] != '%') { sb.Append(s[i]); continue; }
            var c = char.ToLowerInvariant(s[i + 2]);
            switch (c)
            {
                case 'd': sb.Append('°'); i += 2; break;
                case 'c': sb.Append('Ø'); i += 2; break;
                case 'p': sb.Append('±'); i += 2; break;
                case '%': sb.Append('%'); i += 2; break;
                case 'u' or 'o' or 'k': i += 2; break;
                default:
                    if (char.IsAsciiDigit(c) && i + 4 < s.Length && int.TryParse(s.AsSpan(i + 2, 3), NumberStyles.None, CultureInfo.InvariantCulture, out var code))
                    {
                        sb.Append((char)code);
                        i += 4;
                    }
                    else sb.Append('%');
                    break;
            }
        }
        return sb.ToString();
    }
}
