// SPDX-License-Identifier: GPL-3.0-or-later
using System.Globalization;
using System.Text;
using DropFlow.Core.Localization;
using DropFlow.Engines.Archive.General.Inspect;

namespace DropFlow.Engines.Archive.General.Duplicates;

/// <summary>Files with the same content: their size, their SHA-256 and where they are (paths, or names on the website).</summary>
public sealed record DuplicateGroup(long Size, string Sha256, IReadOnlyList<string> Paths)
{
    /// <summary>Bytes that keeping one copy would free.</summary>
    public long Wasted => Size * (Paths.Count - 1);
}

/// <summary>What was searched: how many files, their total size, the folders and files the user chose, and what could not be read.</summary>
public sealed record DuplicateScan(int Files, long Bytes, int Folders, int ChosenFiles, IReadOnlyList<DuplicateGroup> Groups, IReadOnlyList<string> Unreadable, int EmptySkipped);

/// <summary>
/// Groups files by size and then by SHA-256, and writes <c>duplicates (report).txt</c> and <c>.csv</c>. Shared by the Windows tool and the website
/// (web/src/engine/lib/duplicates.ts), which must produce the same text for the same groups.
/// </summary>
public static class DuplicatesReport
{
    /// <summary>Puts groups in a stable order: most wasted bytes first, then by the first path (ordinal), paths sorted inside.</summary>
    public static IReadOnlyList<DuplicateGroup> Order(IEnumerable<DuplicateGroup> groups) =>
        groups
            .Select(g => g with { Paths = g.Paths.OrderBy(p => p, StringComparer.Ordinal).ToList() })
            .OrderByDescending(g => g.Wasted)
            .ThenBy(g => g.Paths[0], StringComparer.Ordinal)
            .ToList();

    public static string Text(DuplicateScan scan, string language)
    {
        var loc = ReportLanguage.Strings(language);
        string S(string key) => loc[$"report.dup.{key}"];
        string F(string key, params object[] args) => string.Format(CultureInfo.InvariantCulture, S(key), args);

        var sb = new StringBuilder();
        sb.Append(S("title")).Append('\n').Append(new string('=', 40)).Append('\n');
        sb.Append(F("searched", InspectionReport.Grouped(scan.Files), SizeText(scan.Bytes, loc), scan.Folders, scan.ChosenFiles)).Append('\n');
        var duplicates = scan.Groups.Sum(g => g.Paths.Count);
        var wasted = scan.Groups.Sum(g => g.Wasted);
        sb.Append(scan.Groups.Count == 0 ? S("none") : F("found", scan.Groups.Count, duplicates, SizeText(wasted, loc))).Append('\n');
        if (scan.EmptySkipped > 0) sb.Append(F("emptySkipped", scan.EmptySkipped)).Append('\n');
        sb.Append(S("safe")).Append('\n');

        for (var i = 0; i < scan.Groups.Count; i++)
        {
            var g = scan.Groups[i];
            sb.Append('\n').Append(F("group", i + 1, g.Paths.Count, SizeText(g.Size, loc))).Append('\n');
            sb.Append("SHA-256: ").Append(g.Sha256).Append('\n');
            foreach (var path in g.Paths) sb.Append("  ").Append(path).Append('\n');
        }

        if (scan.Unreadable.Count > 0)
        {
            sb.Append('\n').Append(F("unreadable", scan.Unreadable.Count)).Append('\n');
            foreach (var path in scan.Unreadable) sb.Append("  ").Append(path).Append('\n');
        }
        sb.Append('\n').Append(S("privacy")).Append('\n');
        return sb.ToString();
    }

    /// <summary>One row per file: group, SHA-256, size in bytes, copies in the group, path. Header row in English (column names are data).</summary>
    public static string Csv(DuplicateScan scan)
    {
        var sb = new StringBuilder("group,sha256,size_bytes,copies,path\r\n");
        for (var i = 0; i < scan.Groups.Count; i++)
        {
            var g = scan.Groups[i];
            foreach (var path in g.Paths)
                sb.Append(i + 1).Append(',').Append(g.Sha256).Append(',').Append(g.Size.ToString(CultureInfo.InvariantCulture)).Append(',')
                  .Append(g.Paths.Count).Append(',').Append(CsvField(path)).Append("\r\n");
        }
        return sb.ToString();
    }

    /// <summary>A CSV field, quoted when needed. A value that a spreadsheet would run as a formula (= + - @) gets a leading apostrophe.</summary>
    public static string CsvField(string value)
    {
        if (value.Length > 0 && value[0] is '=' or '+' or '-' or '@' or '\t' or '\r') value = "'" + value;
        return value.IndexOfAny([',', '"', '\r', '\n']) < 0 && !value.StartsWith(' ') && !value.EndsWith(' ') ? value : "\"" + value.Replace("\"", "\"\"") + "\"";
    }

    private static string SizeText(long size, ILocalizer loc) => InspectionReport.SizeText(size, loc["report.inspect.bytes"]);
}
