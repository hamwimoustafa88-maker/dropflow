// SPDX-License-Identifier: GPL-3.0-or-later
using System.Diagnostics;
using System.Text;
using DropFlow.Core.Catalog;
using DropFlow.Core.Localization;
using DropFlow.Core.Operations;

namespace DropFlow.Engines.Archive.General.Text;

/// <summary>
/// <c>txt.compare</c> (exactly two text files: txt, md, csv, tsv, json, xml, html, srt, vtt, log…): writes <c>name (comparison).html</c>, a
/// self-contained side-by-side page with the changed words highlighted (right-to-left aware, no scripts), and <c>name (comparison).patch</c>, a
/// unified diff, beside the first file. Options: <c>ignoreWhitespace</c>, <c>ignoreCase</c>, <c>language</c> (of the page: auto, en, ar).
/// </summary>
public sealed class TextCompareConverter : IConverter
{
    public const string OperationId = "txt.compare";

    /// <summary>The text formats the tool is offered for (canonical extensions).</summary>
    public static readonly IReadOnlySet<string> Extensions = new HashSet<string>(StringComparer.Ordinal)
    {
        "txt", "md", "csv", "tsv", "json", "jsonl", "xml", "html", "xhtml", "srt", "vtt", "log", "yaml", "ini", "cfg", "conf", "toml", "sql",
        "css", "js", "cs", "py", "java", "c", "cpp", "h", "sh", "ps1", "bat", "lrc", "sbv", "ass", "ttml", "tex", "properties", "env",
    };

    public const long MaxBytes = 16L * 1024 * 1024;

    private static readonly IReadOnlyList<ToolOption> Options =
    [
        new("ignoreWhitespace", ToolOptionKind.Bool, false),
        new("ignoreCase", ToolOptionKind.Bool, false),
        new("language", ToolOptionKind.Choice, "auto", ReportLanguage.Choices),
    ];

    public IReadOnlyCollection<string> Operations { get; } = [OperationId];

    public bool Supports(string operation, string inputExtension) =>
        operation == OperationId && Extensions.Contains(ToolCatalog.Normalize(inputExtension));

    public EngineId EngineFor(string operation) => EngineId.None;

    public IReadOnlyList<ToolOption> OptionsFor(string operation) => Options;

    public async Task<ConversionResult> RunAsync(ConversionJob job, IProgress<JobProgress> progress, CancellationToken cancellationToken)
    {
        if (job.Inputs.Count != 2) return ConversionResult.Fail("Select exactly two text files to compare.");
        var sw = Stopwatch.StartNew();
        var written = new List<string>();
        try
        {
            var texts = new string[2];
            for (var i = 0; i < 2; i++)
            {
                var path = job.Inputs[i];
                if (!File.Exists(path)) return ConversionResult.Fail($"File not found: {path}");
                if (new FileInfo(path).Length > MaxBytes) return ConversionResult.Fail($"'{Path.GetFileName(path)}' is larger than {MaxBytes / 1024 / 1024} MB.");
                var decoded = TextFile.Decode(await File.ReadAllBytesAsync(path, cancellationToken).ConfigureAwait(false));
                if (decoded is null) return ConversionResult.Fail($"'{Path.GetFileName(path)}' is not a text file.");
                texts[i] = decoded.Text;
            }
            progress.Report(new JobProgress(0.2));

            var options = new CompareOptions(job.GetBool("ignoreWhitespace"), job.GetBool("ignoreCase"));
            var language = ReportLanguage.Resolve(job.GetString("language"));
            var (nameA, nameB) = (Path.GetFileName(job.Inputs[0]), Path.GetFileName(job.Inputs[1]));
            var comparison = await Task.Run(() => TextComparison.Compare(texts[0], texts[1], options), cancellationToken).ConfigureAwait(false);
            cancellationToken.ThrowIfCancellationRequested();
            progress.Report(new JobProgress(0.8));

            var utf8 = new UTF8Encoding(false);
            written.Add(NewFile.Write(job.Inputs[0], "html", "comparison", job.OutputDirectory, utf8.GetBytes(TextComparison.Html(comparison, nameA, nameB, language, options))));
            if (!comparison.Identical)
                written.Add(NewFile.Write(job.Inputs[0], "patch", "comparison", job.OutputDirectory, utf8.GetBytes(TextComparison.Patch(comparison, nameA, nameB))));
            progress.Report(new JobProgress(1));

            var note = comparison.Identical
                ? NoteText.Key("note.compare.identical")
                : NoteText.Key("note.compare.summary", comparison.Changed, comparison.Added, comparison.Removed);
            return ConversionResult.Ok(written, sw.Elapsed, note);
        }
        catch (OperationCanceledException)
        {
            foreach (var path in written) NewFile.TryDelete(path);
            throw;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            foreach (var path in written) NewFile.TryDelete(path);
            return ConversionResult.Fail($"Could not compare the files: {ex.Message}");
        }
    }
}
