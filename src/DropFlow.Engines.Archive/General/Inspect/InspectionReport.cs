// SPDX-License-Identifier: GPL-3.0-or-later
using System.Globalization;
using System.Text;
using DropFlow.Core.Localization;

namespace DropFlow.Engines.Archive.General.Inspect;

/// <summary>What an inspection found about one file. Dates are null where they are not known (the website has no creation date).</summary>
public sealed record Inspection(
    string FileName,
    long Size,
    DetectedType Type,
    string Sha256,
    byte[] FirstBytes,
    DateTimeOffset? Created,
    DateTimeOffset? Modified)
{
    /// <summary>The file's own extension, lower-case without the dot ("" when it has none).</summary>
    public string Extension => ExtensionOf(FileName);

    /// <summary>The extension the content calls for when the current one is wrong, else null.</summary>
    public string? SuggestedExtension => ExtensionVerdict.Suggest(Type, Extension);

    public static string ExtensionOf(string fileName)
    {
        var dot = fileName.LastIndexOf('.');
        return dot > 0 && dot < fileName.Length - 1 ? fileName[(dot + 1)..].ToLowerInvariant() : "";
    }
}

/// <summary>Decides whether a file's extension fits its content (the same rule runs on the website).</summary>
public static class ExtensionVerdict
{
    /// <summary>
    /// The right extension when <paramref name="extension"/> is wrong, else null. A clear binary signature must list the extension (a missing
    /// extension counts as wrong when such files normally have one); text is only wrong when it wears a binary format's extension
    /// ("notes.jpg" that is plain text). Weak signatures and unknown content are never called wrong.
    /// </summary>
    public static string? Suggest(DetectedType type, string extension)
    {
        if (type.TextBased)
        {
            if (extension.Length == 0 || !FileSignatures.BinaryExtensions.Contains(extension) || type.Accepts.Contains(extension)) return null;
            return type.Ext.Length > 0 ? type.Ext : "txt";
        }
        if (!type.Confident || (type.Ext.Length == 0 && extension.Length == 0)) return null;
        if (type.Accepts.Contains(extension)) return null;
        return type.Ext.Length > 0 ? type.Ext : null;
    }
}

/// <summary>Writes the text of <c>name (inspection).txt</c> in English or Arabic.</summary>
public static class InspectionReport
{
    public const int DumpBytes = 512;

    public static string Build(Inspection i, string language, string? copyName = null)
    {
        var loc = ReportLanguage.Strings(language);
        string S(string key) => loc[$"report.inspect.{key}"];
        string F(string key, params object[] args) => string.Format(CultureInfo.InvariantCulture, S(key), args);

        var sb = new StringBuilder();
        void Line(string label, string value) => sb.Append(label).Append(": ").Append(value).Append('\n');

        sb.Append(S("title")).Append('\n');
        sb.Append(new string('=', 40)).Append('\n');
        Line(S("file"), i.FileName);
        Line(S("size"), SizeText(i.Size, S("bytes")));
        Line(S("type"), TypeText(i.Type, loc));
        Line(S("mime"), i.Type.Mime);
        if (i.Type.Detail is { Length: > 0 } detail) Line(S("details"), detail);

        var ext = i.Extension;
        var suggested = i.SuggestedExtension;
        string verdict;
        if (suggested is not null)
            verdict = ext.Length == 0
                ? F("extMissing", TypeText(i.Type, loc), suggested)
                : F("extWrong", ext, TypeText(i.Type, loc), suggested);
        else if (i.Type.Kind is "unknown" or "empty" || (!i.Type.Confident && !i.Type.TextBased))
            verdict = (ext.Length == 0 ? S("extNone") + " — " : "." + ext + " — ") + S("extUnsure");
        else
            verdict = (ext.Length == 0 ? S("extNone") : "." + ext) + " — " + S("extOk");
        Line(S("extension"), verdict);
        if (suggested is not null) sb.Append(copyName is null ? S("copyHint") : F("copyMade", copyName)).Append('\n');

        if (i.Type.Encoding is { } enc) Line(S("encoding"), EncodingText(enc, loc));
        Line("SHA-256", i.Sha256);
        if (i.Created is { } created) Line(S("created"), DateText(created));
        if (i.Modified is { } modified) Line(S("modified"), DateText(modified));

        sb.Append('\n').Append(F("hex", Math.Min(DumpBytes, i.FirstBytes.Length))).Append('\n');
        sb.Append(HexDump.Format(i.FirstBytes.AsSpan(0, Math.Min(DumpBytes, i.FirstBytes.Length))));
        sb.Append('\n').Append(S("neverRenamed")).Append('\n').Append(S("privacy")).Append('\n');
        return sb.ToString();
    }

    /// <summary>"PNG (image)", "text", "unknown".</summary>
    public static string TypeText(DetectedType type, ILocalizer loc)
    {
        var kind = loc[$"report.kind.{type.Kind}"];
        return type.Format.Length == 0 ? kind : $"{type.Format} ({kind})";
    }

    public static string EncodingText(TextEncodingInfo enc, ILocalizer loc)
    {
        var notes = new List<string>();
        if (enc.Script is { } script) notes.Add(loc[$"report.enc.{script}"]);
        if (enc.Bom) notes.Add(loc["report.enc.bom"]);
        if (enc.Guess) notes.Add(loc["report.enc.guess"]);
        return notes.Count == 0 ? enc.Name : $"{enc.Name} ({string.Join(", ", notes)})";
    }

    /// <summary>"12,345 bytes (12.1 KB)"; below 1 KB only the bytes.</summary>
    public static string SizeText(long size, string bytesFormat)
    {
        var bytes = string.Format(CultureInfo.InvariantCulture, bytesFormat, Grouped(size));
        return size < 1024 ? bytes : $"{bytes} ({Human(size)})";
    }

    public static string Grouped(long n)
    {
        var digits = Math.Abs(n).ToString(CultureInfo.InvariantCulture);
        var sb = new StringBuilder();
        for (var i = 0; i < digits.Length; i++)
        {
            if (i > 0 && (digits.Length - i) % 3 == 0) sb.Append(',');
            sb.Append(digits[i]);
        }
        return (n < 0 ? "-" : "") + sb;
    }

    /// <summary>"12.1 KB", "3.4 MB": powers of 1024, one decimal.</summary>
    public static string Human(long size)
    {
        string[] units = ["KB", "MB", "GB", "TB"];
        double v = size / 1024.0;
        var u = 0;
        while (v >= 1024 && u < units.Length - 1) { v /= 1024; u++; }
        return (Math.Floor(v * 10 + 0.5) / 10).ToString("0.0", CultureInfo.InvariantCulture) + " " + units[u];
    }

    public static string DateText(DateTimeOffset when) => when.ToString("yyyy-MM-dd HH:mm:ss zzz", CultureInfo.InvariantCulture);
}

/// <summary>A <c>hexdump -C</c> style listing: offset, 16 bytes in two groups of eight, then the printable ASCII between bars.</summary>
public static class HexDump
{
    public static string Format(ReadOnlySpan<byte> bytes)
    {
        var sb = new StringBuilder();
        for (var row = 0; row < bytes.Length; row += 16)
        {
            sb.Append(row.ToString("x8", CultureInfo.InvariantCulture)).Append("  ");
            for (var k = 0; k < 16; k++)
            {
                if (row + k < bytes.Length) sb.Append(bytes[row + k].ToString("x2", CultureInfo.InvariantCulture)).Append(' ');
                else sb.Append("   ");
                if (k == 7) sb.Append(' ');
            }
            sb.Append(" |");
            for (var k = 0; k < 16 && row + k < bytes.Length; k++)
            {
                var c = bytes[row + k];
                sb.Append(c is >= 0x20 and < 0x7F ? (char)c : '.');
            }
            sb.Append("|\n");
        }
        return sb.ToString();
    }
}
