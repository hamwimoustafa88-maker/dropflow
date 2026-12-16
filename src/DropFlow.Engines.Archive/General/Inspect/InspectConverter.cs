// SPDX-License-Identifier: GPL-3.0-or-later
using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using DropFlow.Core.Localization;
using DropFlow.Core.Operations;

namespace DropFlow.Engines.Archive.General.Inspect;

/// <summary>
/// <c>gen.inspect</c>: reads what a file really is from its bytes (<see cref="FileSignatures"/>) and writes <c>name (inspection).txt</c> with the
/// real type, MIME type, size, SHA-256, creation and change dates, the text encoding of text files and the first 512 bytes as hex and ASCII, in
/// the app's language (option <c>language</c>: auto, en, ar). A wrong extension ("this .jpg is really a PNG") is named in the report and in the
/// note; option <c>fixExtension</c> also saves a copy with the right extension (<c>name (fixed).png</c>). The original is never renamed or changed.
/// </summary>
public sealed class InspectConverter : IConverter
{
    public const string OperationId = "gen.inspect";

    private static readonly IReadOnlyList<ToolOption> Options =
    [
        new("fixExtension", ToolOptionKind.Bool, false),
        new("language", ToolOptionKind.Choice, "auto", ReportLanguage.Choices),
    ];

    public IReadOnlyCollection<string> Operations { get; } = [OperationId];

    public bool Supports(string operation, string inputExtension) => operation == OperationId;

    public EngineId EngineFor(string operation) => EngineId.None;

    public IReadOnlyList<ToolOption> OptionsFor(string operation) => Options;

    public async Task<ConversionResult> RunAsync(ConversionJob job, IProgress<JobProgress> progress, CancellationToken cancellationToken)
    {
        if (job.Inputs.Count == 0) return ConversionResult.Fail("No input file.");
        var input = job.Inputs[0];
        if (Directory.Exists(input)) return ConversionResult.Fail("A folder cannot be inspected. Select files.");
        if (!File.Exists(input)) return ConversionResult.Fail($"File not found: {input}");

        var sw = Stopwatch.StartNew();
        var written = new List<string>();
        try
        {
            var inspection = await InspectAsync(input, progress, cancellationToken).ConfigureAwait(false);
            var language = ReportLanguage.Resolve(job.GetString("language"));
            var suggested = inspection.SuggestedExtension;

            string? copyName = null;
            if (suggested is not null && job.GetBool("fixExtension"))
            {
                var copy = await CopyWithExtensionAsync(input, suggested, job.OutputDirectory, cancellationToken).ConfigureAwait(false);
                written.Add(copy);
                copyName = Path.GetFileName(copy);
            }

            var report = InspectionReport.Build(inspection, language, copyName);
            cancellationToken.ThrowIfCancellationRequested();
            written.Insert(0, NewFile.Write(input, "txt", "inspection", job.OutputDirectory, new UTF8Encoding(false).GetBytes(report)));
            progress.Report(new JobProgress(1));

            return ConversionResult.Ok(written, sw.Elapsed, Note(inspection));
        }
        catch (OperationCanceledException)
        {
            foreach (var path in written) NewFile.TryDelete(path);
            throw;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            foreach (var path in written) NewFile.TryDelete(path);
            return ConversionResult.Fail($"Could not inspect '{Path.GetFileName(input)}': {ex.Message}");
        }
    }

    /// <summary>"This .jpg file is really PNG: the right extension is .png." as a note key, or null when the extension is fine.</summary>
    public static string? Note(Inspection inspection)
    {
        if (inspection.SuggestedExtension is not { } suggested) return null;
        var format = inspection.Type.Format.Length > 0 ? inspection.Type.Format : suggested.ToUpperInvariant();
        return inspection.Extension.Length == 0
            ? NoteText.Key("note.inspect.noExtension", format, suggested)
            : NoteText.Key("note.inspect.wrongExtension", inspection.Extension, format, suggested);
    }

    /// <summary>Reads the first and last 64 KiB, hashes the whole file and collects its dates.</summary>
    public static async Task<Inspection> InspectAsync(string path, IProgress<JobProgress>? progress, CancellationToken cancellationToken)
    {
        await using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1 << 16, useAsync: true);
        var size = stream.Length;
        var head = new byte[(int)Math.Min(size, FileSignatures.WindowBytes)];
        await stream.ReadExactlyAsync(head, cancellationToken).ConfigureAwait(false);
        byte[] tail;
        if (size <= head.Length) tail = head;
        else
        {
            tail = new byte[(int)Math.Min(size, FileSignatures.WindowBytes + 22)];
            stream.Seek(size - tail.Length, SeekOrigin.Begin);
            await stream.ReadExactlyAsync(tail, cancellationToken).ConfigureAwait(false);
        }

        stream.Seek(0, SeekOrigin.Begin);
        using var sha = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        var buffer = new byte[1 << 20];
        long done = 0;
        int read;
        var lastReport = Environment.TickCount64;
        while ((read = await stream.ReadAsync(buffer, cancellationToken).ConfigureAwait(false)) > 0)
        {
            sha.AppendData(buffer, 0, read);
            done += read;
            if (progress is not null && size > 0 && Environment.TickCount64 - lastReport >= 100)
            {
                lastReport = Environment.TickCount64;
                progress.Report(new JobProgress(Math.Min(0.95, 0.95 * done / size)));
            }
        }

        var info = new FileInfo(path);
        return new Inspection(
            Path.GetFileName(path),
            size,
            FileSignatures.Detect(head, tail, size),
            Convert.ToHexStringLower(sha.GetHashAndReset()),
            head.AsSpan(0, Math.Min(head.Length, InspectionReport.DumpBytes)).ToArray(),
            new DateTimeOffset(info.CreationTime),
            new DateTimeOffset(info.LastWriteTime));
    }

    private static async Task<string> CopyWithExtensionAsync(string input, string extension, string? outputDirectory, CancellationToken cancellationToken)
    {
        var resolver = new Core.Output.OutputPathResolver();
        for (var attempt = 0; ; attempt++)
        {
            var path = resolver.ForFile(input, extension, "fixed", outputDirectory);
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            FileStream target;
            try { target = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None, 1 << 16, useAsync: true); }
            catch (IOException) when (attempt < 8 && File.Exists(path)) { continue; }
            try
            {
                await using (target)
                await using (var source = new FileStream(input, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1 << 16, useAsync: true))
                    await source.CopyToAsync(target, cancellationToken).ConfigureAwait(false);
                return path;
            }
            catch
            {
                NewFile.TryDelete(path);
                throw;
            }
        }
    }
}
