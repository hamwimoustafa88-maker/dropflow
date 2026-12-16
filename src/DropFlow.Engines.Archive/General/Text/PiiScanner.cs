// SPDX-License-Identifier: GPL-3.0-or-later
using System.Text;
using System.Text.RegularExpressions;

namespace DropFlow.Engines.Archive.General.Text;

/// <summary>The kinds of personal data <c>txt.redact-pii</c> hides.</summary>
public enum PiiKind { Email, Phone, Iban, Card, Ip, Url }

/// <summary>A found piece: <c>Text[Start..End)</c> of the original text.</summary>
public readonly record struct PiiSpan(PiiKind Kind, int Start, int End);

/// <summary>
/// Finds personal data in text: e-mail addresses, phone numbers (international with + or 00, Lebanese and Gulf national forms, Arabic-Indic digits
/// too), IBANs (only when the mod-97 check digits are right), card numbers (only when the Luhn check passes), IPv4 and IPv6 addresses, and the
/// secret parts of links (passwords in the address, <c>token=</c>, <c>key=</c>, <c>signature=</c>… values). Pure and deterministic; the website runs
/// a line-by-line port (web/src/engine/lib/pii.ts) checked against the same fixtures.
/// </summary>
public static class PiiScanner
{
    public static readonly PiiKind[] AllKinds = [PiiKind.Email, PiiKind.Phone, PiiKind.Iban, PiiKind.Card, PiiKind.Ip, PiiKind.Url];

    private static readonly Regex Email = new("[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)*\\.[A-Za-z]{2,24}", RegexOptions.CultureInvariant);
    private static readonly Regex Url = new("[Hh][Tt][Tt][Pp][Ss]?://[^\\s<>\"'`]+", RegexOptions.CultureInvariant);
    private static readonly Regex Iban = new("[A-Z]{2}[0-9]{2}(?: ?[A-Z0-9]){11,30}", RegexOptions.CultureInvariant);
    private static readonly Regex Card = new("[0-9](?:[ -]?[0-9]){12,18}", RegexOptions.CultureInvariant);
    private static readonly Regex Ipv4 = new("[0-9]{1,3}\\.[0-9]{1,3}\\.[0-9]{1,3}\\.[0-9]{1,3}", RegexOptions.CultureInvariant);
    private static readonly Regex Ipv6 = new("[0-9A-Fa-f]{0,4}(?::[0-9A-Fa-f]{0,4}){2,7}(?:\\.[0-9]{1,3}){0,3}", RegexOptions.CultureInvariant);
    private static readonly Regex Phone = new("[+(]?[0-9][0-9 ().-]{4,24}[0-9]", RegexOptions.CultureInvariant);
    private static readonly Regex DateLike = new("^(?:[0-9]{4}[-./][0-9]{1,2}[-./][0-9]{1,2}|[0-9]{1,2}[-./][0-9]{1,2}[-./][0-9]{4})$", RegexOptions.CultureInvariant);

    private static readonly HashSet<string> SecretParameters = new(StringComparer.Ordinal)
    {
        "token", "access_token", "refresh_token", "id_token", "auth", "auth_token", "authorization", "key", "apikey", "api_key", "api-key", "secret",
        "client_secret", "password", "passwd", "pwd", "pass", "sig", "signature", "x-amz-signature", "x-amz-credential", "x-amz-security-token",
        "x-goog-signature", "x-goog-credential", "session", "sessionid", "session_id", "sid", "code", "jwt", "access_key", "private_token", "otp",
    };

    /// <summary>The text with Arabic-Indic (U+0660..) and Eastern Arabic-Indic (U+06F0..) digits turned into ASCII digits; same length.</summary>
    public static string NormalizeDigits(string text)
    {
        var chars = text.ToCharArray();
        for (var i = 0; i < chars.Length; i++)
        {
            var c = chars[i];
            if (c >= '٠' && c <= '٩') chars[i] = (char)('0' + (c - '٠'));
            else if (c >= '۰' && c <= '۹') chars[i] = (char)('0' + (c - '۰'));
        }
        return new string(chars);
    }

    /// <summary>Every piece of the wanted kinds, in text order, never overlapping (secrets in links first, then e-mails, IBANs, cards, IP addresses, phones).</summary>
    public static List<PiiSpan> Find(string text, IReadOnlySet<PiiKind> kinds)
    {
        var t = NormalizeDigits(text);
        var found = new List<PiiSpan>();
        bool Free(int start, int end) => found.All(s => end <= s.Start || start >= s.End);
        void Add(PiiKind kind, int start, int end) { if (end > start && Free(start, end)) found.Add(new PiiSpan(kind, start, end)); }

        if (kinds.Contains(PiiKind.Url))
            foreach (Match m in Url.Matches(t))
                foreach (var (start, end) in UrlSecrets(t, m.Index, m.Index + TrimUrlEnd(m.Value)))
                    Add(PiiKind.Url, start, end);

        if (kinds.Contains(PiiKind.Email))
            foreach (Match m in Email.Matches(t))
                if (!IsAt(t, m.Index - 1, "A-Za-z0-9._%+-")) Add(PiiKind.Email, m.Index, m.Index + m.Length);

        if (kinds.Contains(PiiKind.Iban))
            foreach (Match m in Iban.Matches(t))
            {
                if (IsAt(t, m.Index - 1, "A-Za-z0-9")) continue;
                var end = m.Index + m.Length;
                // drop trailing groups (a following word in capitals) until the check digits are right
                while (true)
                {
                    var candidate = t[m.Index..end];
                    if (!IsAt(t, end, "A-Za-z0-9") && IbanValid(candidate.Replace(" ", ""))) { Add(PiiKind.Iban, m.Index, end); break; }
                    var space = candidate.LastIndexOf(' ');
                    if (space <= 4) break;
                    end = m.Index + space;
                }
            }

        if (kinds.Contains(PiiKind.Card))
            foreach (Match m in Card.Matches(t))
            {
                if (IsAt(t, m.Index - 1, "0-9") || IsAt(t, m.Index + m.Length, "0-9")) continue;
                var digits = Digits(m.Value);
                if (digits[0] is >= '2' and <= '6' && Luhn(digits)) Add(PiiKind.Card, m.Index, m.Index + m.Length);
            }

        if (kinds.Contains(PiiKind.Ip))
        {
            foreach (Match m in Ipv6.Matches(t))
            {
                if (IsAt(t, m.Index - 1, "0-9A-Za-z:.") || IsAt(t, m.Index + m.Length, "0-9A-Za-z:")) continue;
                if (Ipv6Valid(m.Value)) Add(PiiKind.Ip, m.Index, m.Index + m.Length);
            }
            foreach (Match m in Ipv4.Matches(t))
            {
                if (IsAt(t, m.Index - 1, "0-9A-Za-z.") || IsAt(t, m.Index + m.Length, "0-9")) continue;
                if (IsAt(t, m.Index + m.Length, ".") && IsAt(t, m.Index + m.Length + 1, "0-9")) continue;
                if (m.Value.Split('.').All(o => int.Parse(o, System.Globalization.CultureInfo.InvariantCulture) <= 255)) Add(PiiKind.Ip, m.Index, m.Index + m.Length);
            }
        }

        if (kinds.Contains(PiiKind.Phone))
            foreach (Match m in Phone.Matches(t))
            {
                var start = m.Index;
                var value = m.Value;
                // a "(" that is not closed belongs to the sentence, not the number
                if (value[0] == '(' && !value.Contains(')')) { start++; value = value[1..]; }
                if (IsAt(t, start - 1, "0-9A-Za-z+") || IsAt(t, start + value.Length, "0-9A-Za-z")) continue;
                if (PhoneValid(value)) Add(PiiKind.Phone, start, start + value.Length);
            }

        found.Sort((x, y) => x.Start.CompareTo(y.Start));
        return found;
    }

    /// <summary>A link may end with punctuation that belongs to the sentence ("see https://x.com/a." or "(https://x.com/a)").</summary>
    private static int TrimUrlEnd(string url)
    {
        var end = url.Length;
        while (end > 0 && url[end - 1] is '.' or ',' or ';' or ':' or '!' or '?' or ')' or ']' or '}' or '،' or '؛') end--;
        return end;
    }

    /// <summary>The secret parts of one link: the "user:password" before the host, and the values of secret query or fragment parameters.</summary>
    private static List<(int Start, int End)> UrlSecrets(string t, int start, int end)
    {
        var spans = new List<(int, int)>();
        var scheme = t.IndexOf("://", start, end - start, StringComparison.Ordinal);
        var hostStart = scheme + 3;
        var pathStart = hostStart;
        while (pathStart < end && t[pathStart] is not ('/' or '?' or '#')) pathStart++;
        var at = t.LastIndexOf('@', pathStart - 1, pathStart - hostStart);
        if (pathStart > hostStart && at >= hostStart) spans.Add((hostStart, at));

        var p = pathStart;
        while (p < end)
        {
            if (t[p] is '?' or '&' or '#' or ';')
            {
                var nameStart = p + 1;
                var eq = nameStart;
                while (eq < end && t[eq] is not ('=' or '&' or '#' or ';')) eq++;
                if (eq < end && t[eq] == '=')
                {
                    var name = t[nameStart..eq].ToLowerInvariant();
                    var valueEnd = eq + 1;
                    while (valueEnd < end && t[valueEnd] is not ('&' or '#' or ';')) valueEnd++;
                    if (valueEnd > eq + 1 && (SecretParameters.Contains(name) || name.EndsWith("token", StringComparison.Ordinal) || name.EndsWith("secret", StringComparison.Ordinal)))
                        spans.Add((eq + 1, valueEnd));
                    p = valueEnd;
                    continue;
                }
                p = eq;
                continue;
            }
            p++;
        }
        return spans;
    }

    public static bool IbanValid(string iban)
    {
        if (iban.Length is < 15 or > 34) return false;
        var rearranged = iban[4..] + iban[..4];
        var mod = 0;
        foreach (var c in rearranged)
        {
            if (c >= '0' && c <= '9') mod = (mod * 10 + (c - '0')) % 97;
            else if (c >= 'A' && c <= 'Z') mod = (mod * 100 + (c - 'A' + 10)) % 97;
            else return false;
        }
        return mod == 1;
    }

    public static bool Luhn(string digits)
    {
        var sum = 0;
        var doubled = false;
        for (var i = digits.Length - 1; i >= 0; i--)
        {
            var d = digits[i] - '0';
            if (doubled) { d *= 2; if (d > 9) d -= 9; }
            sum += d;
            doubled = !doubled;
        }
        return sum % 10 == 0;
    }

    public static bool Ipv6Valid(string value)
    {
        if (value.Length < 6) return false;
        var v = value;
        var groupsForV4 = 0;
        var lastColon = v.LastIndexOf(':');
        if (v.IndexOf('.') >= 0)
        {
            var v4 = v[(lastColon + 1)..].Split('.');
            if (v4.Length != 4 || v4.Any(o => o.Length == 0 || o.Length > 3 || !o.All(char.IsAsciiDigit) || int.Parse(o, System.Globalization.CultureInfo.InvariantCulture) > 255)) return false;
            v = v[..(lastColon + 1)] + "0:0";
            groupsForV4 = 1;
        }
        var doubleAt = v.IndexOf("::", StringComparison.Ordinal);
        if (doubleAt >= 0 && v.IndexOf("::", doubleAt + 1, StringComparison.Ordinal) >= 0) return false;
        var parts = v.Split(':');
        var filled = 0;
        for (var i = 0; i < parts.Length; i++)
        {
            var part = parts[i];
            if (part.Length == 0)
            {
                // only allowed as part of "::" (and at the very start or end next to it)
                if (doubleAt < 0) return false;
                continue;
            }
            if (part.Length > 4 || !part.All(char.IsAsciiHexDigit)) return false;
            filled++;
        }
        if (doubleAt < 0 ? filled != 8 : filled > 7) return false;
        return filled >= 3 || groupsForV4 > 0;
    }

    /// <summary>Phone numbers: international (+ or 00), Lebanese mobiles and landlines, Gulf mobiles (05x xxx xxxx, xxxx xxxx), other national numbers starting with 0 written with separators.</summary>
    public static bool PhoneValid(string value)
    {
        if (DateLike.IsMatch(value)) return false;
        if (value.Count(c => c == '(') != value.Count(c => c == ')')) return false;
        var digits = Digits(value);
        var separated = value.Any(c => c is ' ' or '-' or '.' or '(' or ')');
        if (value[0] == '+') return digits.Length is >= 8 and <= 15;
        if (digits.StartsWith("00", StringComparison.Ordinal)) return digits.Length is >= 10 and <= 15 && digits[2] != '0';
        if (Regex.IsMatch(digits, "^(?:03[0-9]{6}|7[01689][0-9]{6}|81[0-9]{6}|0[1-9][0-9]{6})$")) return true;   // Lebanon
        if (Regex.IsMatch(digits, "^05[0-9]{8}$")) return true;                                                     // Saudi Arabia, UAE mobiles
        if (Regex.IsMatch(value, "^[3-9][0-9]{3}[ -][0-9]{4}$")) return true;                                       // Kuwait, Qatar, Bahrain, Oman
        return separated && Regex.IsMatch(digits, "^0[0-9]{8,11}$");
    }

    private static string Digits(string value)
    {
        var sb = new StringBuilder();
        foreach (var c in value) if (c >= '0' && c <= '9') sb.Append(c);
        return sb.ToString();
    }

    /// <summary>True when <c>t[index]</c> exists and is in the set ("A-Za-z0-9._%+-": ranges and single characters).</summary>
    private static bool IsAt(string t, int index, string set)
    {
        if (index < 0 || index >= t.Length) return false;
        var c = t[index];
        for (var i = 0; i < set.Length; i++)
        {
            if (i + 2 < set.Length && set[i + 1] == '-') { if (c >= set[i] && c <= set[i + 2]) return true; i += 2; }
            else if (set[i] == c) return true;
        }
        return false;
    }

    // ---- masking ----------------------------------------------------------------------------------------------------------------------

    public static string Label(PiiKind kind) => kind switch
    {
        PiiKind.Email => "[EMAIL]",
        PiiKind.Phone => "[PHONE]",
        PiiKind.Iban => "[IBAN]",
        PiiKind.Card => "[CARD]",
        PiiKind.Ip => "[IP]",
        _ => "[SECRET]",
    };

    /// <summary>
    /// The text with every span hidden. <paramref name="mask"/>: <c>label</c> ("[EMAIL]"), <c>stars</c> (each letter and digit becomes *, the
    /// rest stays), <c>partial</c> (keeps a little to tell items apart: the first letter of an e-mail and its domain, the last digits of numbers).
    /// </summary>
    public static string Apply(string text, IReadOnlyList<PiiSpan> spans, string mask)
    {
        var sb = new StringBuilder(text.Length);
        var pos = 0;
        foreach (var span in spans)
        {
            sb.Append(text, pos, span.Start - pos);
            var value = text[span.Start..span.End];
            sb.Append(mask switch
            {
                "stars" => Stars(value, 0),
                "partial" => Partial(span.Kind, value),
                _ => Label(span.Kind),
            });
            pos = span.End;
        }
        sb.Append(text, pos, text.Length - pos);
        return sb.ToString();
    }

    private static bool Hideable(char c) => char.IsAsciiLetterOrDigit(c) || (c >= '٠' && c <= '٩') || (c >= '۰' && c <= '۹');

    /// <summary>Every letter and digit becomes *, except the last <paramref name="keep"/> of them.</summary>
    private static string Stars(string value, int keep)
    {
        var total = value.Count(Hideable);
        var sb = new StringBuilder(value.Length);
        var seen = 0;
        foreach (var c in value)
        {
            if (!Hideable(c)) { sb.Append(c); continue; }
            seen++;
            sb.Append(seen > total - keep ? c : '*');
        }
        return sb.ToString();
    }

    private static string Partial(PiiKind kind, string value)
    {
        switch (kind)
        {
            case PiiKind.Email:
                var at = value.IndexOf('@');
                return value[..1] + "***" + value[at..];
            case PiiKind.Phone:
                return Stars(value, 2);
            case PiiKind.Card:
                return Stars(value, 4);
            case PiiKind.Iban:
                return value[..2] + Stars(value[2..], 4);
            case PiiKind.Ip:
                var cut = value.IndexOfAny(['.', ':']);
                return value[..(cut + 1)] + Stars(value[(cut + 1)..], 0);
            default:
                return "***";
        }
    }
}
