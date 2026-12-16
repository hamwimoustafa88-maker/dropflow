// SPDX-License-Identifier: GPL-3.0-or-later
using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using DropFlow.Core.Localization;
using DropFlow.Core.Operations;
using DropFlow.Core.Output;

namespace DropFlow.Engines.Archive.General.Duplicates;

/// <summary>
/// <c>gen.duplicates</c> (multi, also one folder): finds files with identical content among the selected files and everything inside the selected
/// folders. Files are grouped by size first and only same-size files are hashed (SHA-256), so most files are never read. Writes
/// <c>duplicates (report).txt</c> (in the app's language) and <c>duplicates (report).csv</c> beside the first selected item. It NEVER deletes,
/// moves or changes a file; the report says so. Options: <c>recursive</c> (look inside sub-folders, default true), <c>includeEmpty</c> (empty files
/// are all identical, so they are left out by default), <c>language</c> (auto, en, ar).
/// </summary>
public sealed class DuplicatesConverter : IConverter
{
    public const string OperationId = "gen.duplicates";

    /// <summary>A safety limit: a folder with more files than this is refused rather than scanned for minutes.</summary>
    public const int MaxFiles = 200_000;

    private static readonly IReadOnlyList<ToolOption> Options =
    [
        new("recursive", ToolOptionKind.Bool, true),
        new("includeEmpty", ToolOptionKind.Bool, false),
        new("language", ToolOptionKind.Choice, "auto", ReportLanguage.Choices),
    ];

    public IReadOnlyCollection<string> Operations { get; } = [OperationId];

    public bool Supports(string operation, string inputExtension) => operation == OperationId;

    public EngineId EngineFor(string operation) => EngineId.None;

    public IReadOnlyList<ToolOption> OptionsFor(string operation) => Options;

    public async Task<ConversionResult> RunAsync(ConversionJob job, IProgress<JobProgress> progress, CancellationToken cancellationToken)
    {
        if (job.Inputs.Count == 0) return ConversionResult.Fail("No input file.");
        var sw = Stopwatch.StartNew();
        var written = new List<string>();
        try
        {
            var scan = await Task.Run(() => ScanAsync(job.Inputs, job.GetBool("recursive", true), job.GetBool("includeEmpty"), progress, cancellationToken), cancellationToken).ConfigureAwait(false);
            if (scan is null) return ConversionResult.Fail($"More than {MaxFiles:N0} files were selected. Choose a smaller folder.");

            var language = ReportLanguage.Resolve(job.GetString("language"));
            var anchor = ReportAnchor(job.Inputs[0]);
            written.Add(Write(anchor, "txt", job.OutputDirectory, new UTF8Encoding(false).GetBytes(DuplicatesReport.Text(scan, language))));
            // a byte-order mark so spreadsheet programs read Arabic and other non-Latin paths correctly
            written.Add(Write(anchor, "csv", job.OutputDirectory, [.. Encoding.UTF8.GetPreamble(), .. Encoding.UTF8.GetBytes(DuplicatesReport.Csv(scan))]));
            progress.Report(new JobProgress(1));

            var note = scan.Groups.Count == 0
                ? NoteText.Key("note.dup.none", scan.Files)
                : NoteText.Key("note.dup.found", scan.Groups.Count, scan.Groups.Sum(g => g.Paths.Count));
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
            return ConversionResult.Fail($"Could not write the report: {ex.Message}");
        }
    }

    /// <summary>"…\duplicates": the report goes beside the first selected item (a folder's report goes into the folder that holds it).</summary>
    internal static string ReportAnchor(string firstInput)
    {
        var full = Path.GetFullPath(firstInput.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar));
        var dir = Path.GetDirectoryName(full) ?? full;
        return Path.Combine(dir, "duplicates");
    }

    private static string Write(string anchor, string extension, string? outputDirectory, byte[] content) =>
        NewFile.Write(anchor, extension, "report", outputDirectory, content);

    /// <summary>Lists the files, groups them by size, hashes the candidates and returns the groups. Null when there are too many files.</summary>
    public static async Task<DuplicateScan?> ScanAsync(IReadOnlyList<string> inputs, bool recursive, bool includeEmpty, IProgress<JobProgress>? progress, CancellationToken ct)
    {
        var unreadable = new List<string>();
        var files = new Dictionary<string, long>(StringComparer.OrdinalIgnoreCase);
        int folders = 0, chosenFiles = 0;
        var options = new EnumerationOptions { RecurseSubdirectories = recursive, IgnoreInaccessible = true, AttributesToSkip = FileAttributes.ReparsePoint };
        foreach (var input in inputs)
        {
            ct.ThrowIfCancellationRequested();
            if (Directory.Exists(input))
            {
                folders++;
                foreach (var path in Directory.EnumerateFiles(input, "*", options))
                {
                    ct.ThrowIfCancellationRequested();
                    if (!Add(path)) return null;
                }
            }
            else if (File.Exists(input))
            {
                chosenFiles++;
                if (!Add(input)) return null;
            }
        }

        bool Add(string path)
        {
            var full = Path.GetFullPath(path);
            if (files.ContainsKey(full)) return true;
            try { files[full] = new FileInfo(full).Length; }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { unreadable.Add(full); }
            return files.Count <= MaxFiles;
        }

        var emptySkipped = includeEmpty ? 0 : files.Count(f => f.Value == 0);
        var candidates = files
            .Where(f => includeEmpty || f.Value > 0)
            .GroupBy(f => f.Value)
            .Where(g => g.Count() > 1)
            .ToList();
        var toHash = candidates.Sum(g => g.Sum(f => f.Value));
        long hashed = 0;

        var groups = new List<DuplicateGroup>();
        foreach (var sameSize in candidates)
        {
            var byHash = new Dictionary<string, List<string>>(StringComparer.Ordinal);
            foreach (var (path, size) in sameSize)
            {
                ct.ThrowIfCancellationRequested();
                try
                {
                    var hash = await HashAsync(path, ct).ConfigureAwait(false);
                    if (!byHash.TryGetValue(hash, out var list)) byHash[hash] = list = [];
                    list.Add(path);
                }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
                {
                    unreadable.Add(path);
                }
                hashed += size;
                progress?.Report(new JobProgress(toHash == 0 ? 0.9 : Math.Min(0.95, 0.95 * hashed / toHash)));
            }
            groups.AddRange(byHash.Where(h => h.Value.Count > 1).Select(h => new DuplicateGroup(sameSize.Key, h.Key, h.Value)));
        }

        unreadable.Sort(StringComparer.Ordinal);
        return new DuplicateScan(files.Count, files.Values.Sum(), folders, chosenFiles, DuplicatesReport.Order(groups), unreadable, emptySkipped);
    }

    private static async Task<string> HashAsync(string path, CancellationToken ct)
    {
        await using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1 << 16, useAsync: true);
        return Convert.ToHexStringLower(await SHA256.HashDataAsync(stream, ct).ConfigureAwait(false));
    }
}
