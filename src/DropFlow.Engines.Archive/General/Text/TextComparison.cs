// SPDX-License-Identifier: GPL-3.0-or-later
using System.Globalization;
using System.Text;
using DropFlow.Core.Localization;

namespace DropFlow.Engines.Archive.General.Text;

/// <summary>How lines are matched: exactly, or ignoring differences in spaces and/or letter case.</summary>
public sealed record CompareOptions(bool IgnoreWhitespace = false, bool IgnoreCase = false);

/// <summary>One piece of a line in the side-by-side view; <paramref name="Changed"/> pieces are highlighted.</summary>
public readonly record struct Piece(string Text, bool Changed);

public enum RowKind { Equal, Changed, Deleted, Inserted, Gap }

/// <summary>
/// One row of the side-by-side view. Line numbers are 1-based (0 = no line on that side). A <see cref="RowKind.Gap"/> row stands for
/// <paramref name="Hidden"/> unchanged lines that are not shown.
/// </summary>
public sealed record CompareRow(RowKind Kind, int LeftNumber, IReadOnlyList<Piece> Left, int RightNumber, IReadOnlyList<Piece> Right, int Hidden = 0);

/// <summary>The comparison of two texts: the line runs, and the rows for the HTML page.</summary>
public sealed record Comparison(
    IReadOnlyList<string> A,
    IReadOnlyList<string> B,
    bool AFinalNewline,
    bool BFinalNewline,
    IReadOnlyList<DiffRun> Runs,
    IReadOnlyList<CompareRow> Rows,
    int Changed,
    int Added,
    int Removed)
{
    public bool Identical => Runs.All(r => r.Kind == DiffKind.Equal);
}

/// <summary>
/// <c>txt.compare</c>'s engine: a line diff (<see cref="SequenceDiff"/>), word highlights inside changed lines, a self-contained side-by-side HTML
/// page (no scripts, right-to-left aware) and a unified <c>.patch</c>. The website runs a line-by-line port (web/src/engine/lib/text-compare.ts);
/// shared fixtures check that both produce the same bytes.
/// </summary>
public static class TextComparison
{
    /// <summary>Unchanged lines shown around each change; longer unchanged stretches fold into one "N unchanged lines" row.</summary>
    public const int Context = 3;

    public static Comparison Compare(string textA, string textB, CompareOptions? options = null)
    {
        options ??= new CompareOptions();
        var (a, aNl) = TextFile.Lines(textA);
        var (b, bNl) = TextFile.Lines(textB);
        var ids = new Dictionary<string, int>(StringComparer.Ordinal);
        int[] Ids(List<string> lines) => lines.Select(l => Id(ids, Key(l, options))).ToArray();
        var runs = SequenceDiff.Diff(Ids(a), Ids(b));

        var rows = new List<CompareRow>();
        int changed = 0, added = 0, removed = 0;
        for (var r = 0; r < runs.Count; r++)
        {
            var run = runs[r];
            switch (run.Kind)
            {
                case DiffKind.Equal:
                    AddEqual(rows, a, b, run, first: r == 0, last: r == runs.Count - 1);
                    break;
                case DiffKind.Delete:
                {
                    var insert = r + 1 < runs.Count && runs[r + 1].Kind == DiffKind.Insert ? runs[r + 1] : (DiffRun?)null;
                    var deleted = run.AEnd - run.AStart;
                    var inserted = insert is { } ins ? ins.BEnd - ins.BStart : 0;
                    for (var k = 0; k < Math.Max(deleted, inserted); k++)
                    {
                        if (k < deleted && k < inserted)
                        {
                            var (left, right) = WordDiff(a[run.AStart + k], b[insert!.Value.BStart + k], options);
                            rows.Add(new CompareRow(RowKind.Changed, run.AStart + k + 1, left, insert.Value.BStart + k + 1, right));
                            changed++;
                        }
                        else if (k < deleted)
                        {
                            rows.Add(new CompareRow(RowKind.Deleted, run.AStart + k + 1, [new Piece(a[run.AStart + k], false)], 0, []));
                            removed++;
                        }
                        else
                        {
                            rows.Add(new CompareRow(RowKind.Inserted, 0, [], insert!.Value.BStart + k + 1, [new Piece(b[insert.Value.BStart + k], false)]));
                            added++;
                        }
                    }
                    if (insert is not null) r++;
                    break;
                }
                case DiffKind.Insert:
                    for (var k = run.BStart; k < run.BEnd; k++)
                    {
                        rows.Add(new CompareRow(RowKind.Inserted, 0, [], k + 1, [new Piece(b[k], false)]));
                        added++;
                    }
                    break;
            }
        }
        return new Comparison(a, b, aNl, bNl, runs, rows, changed, added, removed);
    }

    private static int Id(Dictionary<string, int> ids, string key)
    {
        if (!ids.TryGetValue(key, out var id)) ids[key] = id = ids.Count;
        return id;
    }

    /// <summary>The text used to match lines: spaces collapsed and trimmed when ignoring them, lower case when ignoring case.</summary>
    public static string Key(string line, CompareOptions options)
    {
        var key = line;
        if (options.IgnoreWhitespace)
        {
            var sb = new StringBuilder();
            var space = false;
            foreach (var c in key)
            {
                if (IsSpace(c)) { space = sb.Length > 0; continue; }
                if (space) sb.Append(' ');
                space = false;
                sb.Append(c);
            }
            key = sb.ToString();
        }
        if (options.IgnoreCase) key = key.ToLowerInvariant();
        return key;
    }

    private static void AddEqual(List<CompareRow> rows, IReadOnlyList<string> a, IReadOnlyList<string> b, DiffRun run, bool first, bool last)
    {
        var count = run.AEnd - run.AStart;
        var head = first ? 0 : Math.Min(Context, count);
        var tail = last ? 0 : Math.Min(Context, count - head);
        if (first && last) { head = count; tail = 0; }               // identical texts: show them whole
        if (count - head - tail <= 1) { head = count; tail = 0; }    // folding a single line saves nothing
        for (var k = 0; k < head; k++) rows.Add(EqualRow(a, b, run.AStart + k, run.BStart + k));
        var hidden = count - head - tail;
        if (hidden > 0) rows.Add(new CompareRow(RowKind.Gap, 0, [], 0, [], hidden));
        for (var k = count - tail; k < count; k++) rows.Add(EqualRow(a, b, run.AStart + k, run.BStart + k));
    }

    private static CompareRow EqualRow(IReadOnlyList<string> a, IReadOnlyList<string> b, int i, int j) =>
        new(RowKind.Equal, i + 1, [new Piece(a[i], false)], j + 1, [new Piece(b[j], false)]);

    // ---- words ----------------------------------------------------------------------------------------------------------------------

    /// <summary>Spaces of the comparison: ASCII space and tab, no-break and other Unicode spaces (an explicit list, the same on the website).</summary>
    public static bool IsSpace(char c) => c is ' ' or '\t' or '\u000B' or '\u000C' or ' ' or ' ' or ' ' or ' ' or '　' or '﻿'
        || (c >= ' ' && c <= ' ');

    private const string UnicodePunctuation = "،؛؟«»“”‘’—–…٪٫٬۔•·¡¿§¶";

    /// <summary>Punctuation: ASCII other than letters, digits and underscore, plus a fixed list of Arabic and typographic marks.</summary>
    public static bool IsPunctuation(char c) =>
        c < 0x80 ? !(char.IsAsciiLetterOrDigit(c) || c == '_') && !IsSpace(c) : UnicodePunctuation.Contains(c);

    /// <summary>Words (any other characters, every script), single punctuation marks and runs of spaces.</summary>
    public static List<string> Tokens(string line)
    {
        var tokens = new List<string>();
        var i = 0;
        while (i < line.Length)
        {
            var c = line[i];
            var j = i + 1;
            if (IsSpace(c)) { while (j < line.Length && IsSpace(line[j])) j++; }
            else if (!IsPunctuation(c)) { while (j < line.Length && !IsSpace(line[j]) && !IsPunctuation(line[j])) j++; }
            tokens.Add(line[i..j]);
            i = j;
        }
        return tokens;
    }

    /// <summary>The two versions of a changed line, split into pieces with the words that differ marked.</summary>
    public static (List<Piece> Left, List<Piece> Right) WordDiff(string left, string right, CompareOptions options)
    {
        var ta = Tokens(left);
        var tb = Tokens(right);
        var ids = new Dictionary<string, int>(StringComparer.Ordinal);
        string TokenKey(string t) => options.IgnoreWhitespace && IsSpace(t[0]) ? " " : options.IgnoreCase ? t.ToLowerInvariant() : t;
        var runs = SequenceDiff.Diff(ta.Select(t => Id(ids, TokenKey(t))).ToArray(), tb.Select(t => Id(ids, TokenKey(t))).ToArray(), 2_000_000);
        var l = new List<Piece>();
        var r = new List<Piece>();
        foreach (var run in runs)
        {
            if (run.AEnd > run.AStart) Append(l, string.Concat(ta.Skip(run.AStart).Take(run.AEnd - run.AStart)), run.Kind != DiffKind.Equal);
            if (run.BEnd > run.BStart) Append(r, string.Concat(tb.Skip(run.BStart).Take(run.BEnd - run.BStart)), run.Kind != DiffKind.Equal);
        }
        return (l, r);
    }

    private static void Append(List<Piece> pieces, string text, bool changed)
    {
        if (text.Length == 0) return;
        if (pieces.Count > 0 && pieces[^1].Changed == changed) pieces[^1] = new Piece(pieces[^1].Text + text, changed);
        else pieces.Add(new Piece(text, changed));
    }

    // ---- unified patch -------------------------------------------------------------------------------------------------------------

    /// <summary>A unified diff (<c>diff -u</c> / <c>git apply</c>) with <see cref="Context"/> lines of context. Empty when the texts are identical.</summary>
    public static string Patch(Comparison c, string nameA, string nameB)
    {
        if (c.Identical) return "";
        // every line of A and B with its kind, in diff order
        var ops = new List<(char Op, int A, int B)>();
        foreach (var run in c.Runs)
        {
            switch (run.Kind)
            {
                case DiffKind.Equal:
                    for (var k = 0; k < run.AEnd - run.AStart; k++) ops.Add((' ', run.AStart + k, run.BStart + k));
                    break;
                case DiffKind.Delete:
                    for (var k = run.AStart; k < run.AEnd; k++) ops.Add(('-', k, -1));
                    break;
                default:
                    for (var k = run.BStart; k < run.BEnd; k++) ops.Add(('+', -1, k));
                    break;
            }
        }

        var sb = new StringBuilder();
        sb.Append("--- a/").Append(nameA).Append('\n').Append("+++ b/").Append(nameB).Append('\n');
        var i = 0;
        while (i < ops.Count)
        {
            while (i < ops.Count && ops[i].Op == ' ') i++;
            if (i >= ops.Count) break;
            var start = Math.Max(0, i - Context);
            // extend the hunk while the next change is close enough for the contexts to touch
            var end = i;
            while (true)
            {
                while (end < ops.Count && ops[end].Op != ' ') end++;
                var gap = end;
                while (gap < ops.Count && ops[gap].Op == ' ') gap++;
                if (gap < ops.Count && gap - end <= 2 * Context) { end = gap; continue; }
                end = Math.Min(ops.Count, end + Context);
                break;
            }

            int aStart = -1, bStart = -1, aCount = 0, bCount = 0, aBefore = 0, bBefore = 0;
            for (var k = 0; k < start; k++) { if (ops[k].Op != '+') aBefore++; if (ops[k].Op != '-') bBefore++; }
            for (var k = start; k < end; k++)
            {
                if (ops[k].Op != '+') { if (aStart < 0) aStart = ops[k].A; aCount++; }
                if (ops[k].Op != '-') { if (bStart < 0) bStart = ops[k].B; bCount++; }
            }
            sb.Append("@@ -").Append(Range(aCount == 0 ? aBefore : aStart + 1, aCount)).Append(" +").Append(Range(bCount == 0 ? bBefore : bStart + 1, bCount)).Append(" @@\n");
            for (var k = start; k < end; k++)
            {
                var (op, ai, bi) = ops[k];
                var line = op == '+' ? c.B[bi] : c.A[ai];
                sb.Append(op).Append(line).Append('\n');
                var noNewline = op switch
                {
                    '-' => ai == c.A.Count - 1 && !c.AFinalNewline,
                    '+' => bi == c.B.Count - 1 && !c.BFinalNewline,
                    _ => (ai == c.A.Count - 1 && !c.AFinalNewline) || (bi == c.B.Count - 1 && !c.BFinalNewline),
                };
                if (noNewline) sb.Append("\\ No newline at end of file\n");
            }
            i = end;
        }
        return sb.ToString();
    }

    private static string Range(int start, int count) =>
        count == 1 ? start.ToString(CultureInfo.InvariantCulture) : $"{start.ToString(CultureInfo.InvariantCulture)},{count.ToString(CultureInfo.InvariantCulture)}";

    // ---- HTML ----------------------------------------------------------------------------------------------------------------------

    /// <summary>The self-contained side-by-side page (no scripts, no outside resources) in English or Arabic.</summary>
    public static string Html(Comparison c, string nameA, string nameB, string language, CompareOptions? options = null)
    {
        options ??= new CompareOptions();
        var loc = ReportLanguage.Strings(language);
        string S(string key) => loc[$"report.compare.{key}"];
        string F(string key, params object[] args) => string.Format(CultureInfo.InvariantCulture, S(key), args);
        var lang = loc.Language;
        var dir = lang == "ar" ? "rtl" : "ltr";

        var sb = new StringBuilder();
        sb.Append("<!DOCTYPE html>\n<html lang=\"").Append(lang).Append("\" dir=\"").Append(dir).Append("\">\n<head>\n<meta charset=\"utf-8\">\n");
        sb.Append("<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<meta name=\"generator\" content=\"DropFlow\">\n");
        sb.Append("<title>").Append(Escape(S("title"))).Append(" — ").Append(Escape(nameA)).Append(" ↔ ").Append(Escape(nameB)).Append("</title>\n");
        sb.Append("<style>\n").Append(Css).Append("</style>\n</head>\n<body>\n<header>\n");
        sb.Append("<h1>").Append(Escape(S("title"))).Append("</h1>\n");
        sb.Append("<p class=\"files\"><span class=\"tag\">A</span> <bdi>").Append(Escape(nameA)).Append("</bdi> <span class=\"tag\">B</span> <bdi>").Append(Escape(nameB)).Append("</bdi></p>\n");
        sb.Append("<p class=\"stats\">").Append(Escape(c.Identical ? S("identical") : F("stats", c.Changed, c.Added, c.Removed)));
        if (options.IgnoreWhitespace) sb.Append(" · ").Append(Escape(S("ignoredSpace")));
        if (options.IgnoreCase) sb.Append(" · ").Append(Escape(S("ignoredCase")));
        sb.Append("</p>\n</header>\n<main>\n<table>\n<colgroup><col class=\"n\"><col><col class=\"n\"><col></colgroup>\n");
        sb.Append("<thead><tr><th class=\"n\">#</th><th>A</th><th class=\"n\">#</th><th>B</th></tr></thead>\n<tbody>\n");
        foreach (var row in c.Rows)
        {
            if (row.Kind == RowKind.Gap)
            {
                sb.Append("<tr class=\"gap\"><td colspan=\"4\">").Append(Escape(F("gap", row.Hidden))).Append("</td></tr>\n");
                continue;
            }
            var cls = row.Kind switch { RowKind.Changed => "chg", RowKind.Deleted => "del", RowKind.Inserted => "ins", _ => "eq" };
            sb.Append("<tr class=\"").Append(cls).Append("\">");
            Cell(sb, row.LeftNumber, row.Left, "del", row.Kind is RowKind.Changed or RowKind.Deleted ? "a" : null);
            Cell(sb, row.RightNumber, row.Right, "ins", row.Kind is RowKind.Changed or RowKind.Inserted ? "b" : null);
            sb.Append("</tr>\n");
        }
        sb.Append("</tbody>\n</table>\n</main>\n<footer>").Append(Escape(S("privacy"))).Append("</footer>\n</body>\n</html>\n");
        return sb.ToString();
    }

    private static void Cell(StringBuilder sb, int number, IReadOnlyList<Piece> pieces, string mark, string? side)
    {
        sb.Append("<td class=\"n\">");
        if (number > 0) sb.Append(number.ToString(CultureInfo.InvariantCulture));
        sb.Append("</td><td dir=\"auto\"");
        if (number == 0) sb.Append(" class=\"none\"");
        else if (side is not null) sb.Append(" class=\"").Append(side).Append('"');
        sb.Append('>');
        foreach (var piece in pieces)
        {
            if (piece.Changed) sb.Append('<').Append(mark).Append('>').Append(Escape(piece.Text)).Append("</").Append(mark).Append('>');
            else sb.Append(Escape(piece.Text));
        }
        sb.Append("</td>");
    }

    public static string Escape(string text)
    {
        var sb = new StringBuilder(text.Length);
        foreach (var ch in text)
        {
            switch (ch)
            {
                case '&': sb.Append("&amp;"); break;
                case '<': sb.Append("&lt;"); break;
                case '>': sb.Append("&gt;"); break;
                case '"': sb.Append("&quot;"); break;
                case '\'': sb.Append("&#39;"); break;
                default: sb.Append(ch); break;
            }
        }
        return sb.ToString();
    }

    /// <summary>DropFlow's palette (violet and mint on warm paper), light and dark.</summary>
    private const string Css =
        ":root{color-scheme:light dark;--bg:#fbf9f6;--fg:#1d1a24;--muted:#6b6577;--line:#e7e2ec;--a:#fde8ec;--a-strong:#f6b8c4;--b:#dcf7ec;--b-strong:#9fe5c8;--tag:#6d4aff}\n"
        + "@media (prefers-color-scheme:dark){:root{--bg:#16141b;--fg:#ece8f3;--muted:#a39bb2;--line:#2c2833;--a:#3a1f27;--a-strong:#6e2e3e;--b:#143128;--b-strong:#1f6048;--tag:#a993ff}}\n"
        + "*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,\"Segoe UI\",Tahoma,\"Noto Sans Arabic\",sans-serif}\n"
        + "header,footer{padding:16px 20px}h1{margin:0 0 6px;font-size:22px}.files{margin:0 0 4px}.stats,footer{color:var(--muted);margin:0}\n"
        + ".tag{display:inline-block;min-width:1.6em;text-align:center;border-radius:6px;background:var(--tag);color:#fff;font-weight:700;font-size:13px}\n"
        + "main{overflow-x:auto;padding:0 20px}table{width:100%;border-collapse:collapse;table-layout:fixed;font:13px/1.45 ui-monospace,Consolas,\"Cascadia Mono\",\"Courier New\",monospace}\n"
        + "col.n{width:4.5em}th{text-align:start;color:var(--muted);font-weight:600;border-bottom:1px solid var(--line);padding:4px 8px}\n"
        + "td{vertical-align:top;padding:1px 8px;white-space:pre-wrap;overflow-wrap:anywhere;border-bottom:1px solid var(--line)}\n"
        + "td.n{color:var(--muted);text-align:end;user-select:none}td.a{background:var(--a)}td.b{background:var(--b)}td.none{background:repeating-linear-gradient(135deg,transparent 0 6px,var(--line) 6px 7px)}\n"
        + "del{background:var(--a-strong);text-decoration:line-through;border-radius:3px}ins{background:var(--b-strong);text-decoration:none;border-radius:3px}\n"
        + "tr.gap td{text-align:center;color:var(--muted);background:var(--line);font-style:italic}\n";
}
