// SPDX-License-Identifier: GPL-3.0-or-later
using System.Diagnostics;
using System.Text;
using DropFlow.Core.Catalog;
using DropFlow.Core.Localization;
using DropFlow.Core.Operations;

namespace DropFlow.Engines.Archive.General.Text;

/// <summary>
/// <c>txt.redact-pii</c>: hides personal data in a text file (<see cref="PiiScanner"/>) and writes <c>name (redacted).ext</c>; the original is not
/// touched. Options: one switch per kind (<c>email</c>, <c>phone</c>, <c>iban</c>, <c>card</c>, <c>ip</c>, <c>url</c>; all on) and <c>mask</c>
/// (label = "[EMAIL]", stars, partial). The note counts what was hidden; when nothing is found no copy is written.
/// </summary>
public sealed class PiiRedactConverter : IConverter
{
    public const string OperationId = "txt.redact-pii";

    public static readonly IReadOnlySet<string> Extensions = new HashSet<string>(StringComparer.Ordinal)
    {
        "txt", "md", "csv", "tsv", "json", "jsonl", "xml", "html", "xhtml", "yaml", "log", "srt", "vtt", "ini", "conf", "cfg", "eml", "vcf", "ics",
        "sql", "lrc", "sbv", "toml", "properties", "env",
    };

    public const long MaxBytes = 32L * 1024 * 1024;

    public static readonly string[] MaskChoices = ["label", "stars", "partial"];

    private static readonly IReadOnlyList<ToolOption> Options =
    [
        new("email", ToolOptionKind.Bool, true),
        new("phone", ToolOptionKind.Bool, true),
        new("iban", ToolOptionKind.Bool, true),
        new("card", ToolOptionKind.Bool, true),
        new("ip", ToolOptionKind.Bool, true),
        new("url", ToolOptionKind.Bool, true),
        new("mask", ToolOptionKind.Choice, "label", MaskChoices),
    ];

    public IReadOnlyCollection<string> Operations { get; } = [OperationId];

    public bool Supports(string operation, string inputExtension) =>
        operation == OperationId && Extensions.Contains(ToolCatalog.Normalize(inputExtension));

    public EngineId EngineFor(string operation) => EngineId.None;

    public IReadOnlyList<ToolOption> OptionsFor(string operation) => Options;

    /// <summary>The kinds switched on in the job's options.</summary>
    public static HashSet<PiiKind> KindsOf(ConversionJob job)
    {
        var kinds = new HashSet<PiiKind>();
        if (job.GetBool("email", true)) kinds.Add(PiiKind.Email);
        if (job.GetBool("phone", true)) kinds.Add(PiiKind.Phone);
        if (job.GetBool("iban", true)) kinds.Add(PiiKind.Iban);
        if (job.GetBool("card", true)) kinds.Add(PiiKind.Card);
        if (job.GetBool("ip", true)) kinds.Add(PiiKind.Ip);
        if (job.GetBool("url", true)) kinds.Add(PiiKind.Url);
        return kinds;
    }

    public async Task<ConversionResult> RunAsync(ConversionJob job, IProgress<JobProgress> progress, CancellationToken cancellationToken)
    {
        if (job.Inputs.Count == 0) return ConversionResult.Fail("No input file.");
        var input = job.Inputs[0];
        if (!File.Exists(input)) return ConversionResult.Fail($"File not found: {input}");
        if (new FileInfo(input).Length > MaxBytes) return ConversionResult.Fail($"The file is larger than {MaxBytes / 1024 / 1024} MB.");
        var mask = (job.GetString("mask") ?? "label").Trim().ToLowerInvariant();
        if (!MaskChoices.Contains(mask)) return ConversionResult.Fail($"Unknown mask '{mask}'. Use label, stars or partial.");
        var kinds = KindsOf(job);
        if (kinds.Count == 0) return ConversionResult.Fail("Choose at least one kind of personal data to hide.");

        var sw = Stopwatch.StartNew();
        string? output = null;
        try
        {
            var decoded = TextFile.Decode(await File.ReadAllBytesAsync(input, cancellationToken).ConfigureAwait(false));
            if (decoded is null) return ConversionResult.Fail($"'{Path.GetFileName(input)}' is not a text file.");
            progress.Report(new JobProgress(0.2));

            var spans = await Task.Run(() => PiiScanner.Find(decoded.Text, kinds), cancellationToken).ConfigureAwait(false);
            cancellationToken.ThrowIfCancellationRequested();
            if (spans.Count == 0) return ConversionResult.Ok([], sw.Elapsed, NoteText.Key("note.pii.none"));

            var redacted = PiiScanner.Apply(decoded.Text, spans, mask);
            byte[] bytes = decoded.Encoding.Bom
                ? [.. Encoding.UTF8.GetPreamble(), .. new UTF8Encoding(false).GetBytes(redacted)]
                : new UTF8Encoding(false).GetBytes(redacted);
            output = NewFile.Write(input, null, "redacted", job.OutputDirectory, bytes);
            progress.Report(new JobProgress(1));
            return ConversionResult.Ok([output], sw.Elapsed, SummaryNote(spans));
        }
        catch (OperationCanceledException)
        {
            if (output is not null) NewFile.TryDelete(output);
            throw;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            if (output is not null) NewFile.TryDelete(output);
            return ConversionResult.Fail($"Could not redact '{Path.GetFileName(input)}': {ex.Message}");
        }
    }

    /// <summary>"note.pii.summary|e-mails|phones|IBANs|cards|IPs|link secrets".</summary>
    public static string SummaryNote(IReadOnlyList<PiiSpan> spans) =>
        NoteText.Key("note.pii.summary", PiiScanner.AllKinds.Select(k => (object)spans.Count(s => s.Kind == k)).ToArray());
}
