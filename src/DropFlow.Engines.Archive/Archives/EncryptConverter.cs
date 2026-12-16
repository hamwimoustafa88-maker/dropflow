// SPDX-License-Identifier: GPL-3.0-or-later
using DropFlow.Core.Localization;
using DropFlow.Core.Operations;
using DropFlow.Core.Output;
using DropFlow.Engines.Common;

namespace DropFlow.Engines.Archive.Archives;

/// <summary>
/// <c>arc.encrypt</c>: packs the selected files and folders into one 7z archive encrypted with AES-256, file names included
/// (<c>-mhe=on</c>: without the password not even the list of files can be read). The password goes to 7-Zip on its standard input,
/// never on the command line (other programs of the same user can read command lines), and DropFlow never stores it.
/// Output: "name (encrypted).7z" beside the first item; originals are untouched.
/// </summary>
public sealed class EncryptConverter(IEngineProvider engines) : IConverter
{
    public const string OperationId = "arc.encrypt";
    public const string PasswordKey = "password";
    public const string ConfirmKey = "passwordConfirm";

    private static readonly IReadOnlyList<ToolOption> Options =
    [
        new(PasswordKey, ToolOptionKind.Password, Required: true),
        new(ConfirmKey, ToolOptionKind.Password, Required: true),
    ];

    public IReadOnlyCollection<string> Operations { get; } = [OperationId];

    public bool Supports(string operation, string inputExtension) => operation == OperationId;   // any file or folder

    public EngineId EngineFor(string operation) => EngineId.SevenZip;

    public IReadOnlyList<ToolOption> OptionsFor(string operation) => operation == OperationId ? Options : [];

    /// <summary>The 7-Zip arguments: no password among them (<c>-p</c> alone makes 7-Zip read it from standard input).</summary>
    public static IReadOnlyList<string> Arguments(string archivePath, IEnumerable<string> items) =>
        ["a", "-t7z", "-mx=5", "-mhe=on", "-sccUTF-8", "-p", "-ssw", "-y", "-bsp1", "--", archivePath, .. items];

    public async Task<ConversionResult> RunAsync(ConversionJob job, IProgress<JobProgress> progress, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (job.Inputs.Count == 0) return ConversionResult.Fail("No input file.");
        foreach (var input in job.Inputs)
            if (!File.Exists(input) && !Directory.Exists(input)) return ConversionResult.Fail($"Not found: {input}");

        var password = job.GetString(PasswordKey) ?? "";
        if (password.Length == 0) return ConversionResult.Fail(NoteText.Key("note.arc.passwordMissing"));
        if (password.Contains('\n') || password.Contains('\r')) return ConversionResult.Fail(NoteText.Key("note.arc.passwordLineBreak"));
        if (job.GetString(ConfirmKey) is { } confirm && confirm != password) return ConversionResult.Fail(NoteText.Key("note.arc.passwordMismatch"));

        var exe = engines.Locate(EngineId.SevenZip);
        if (exe is null) return ConversionResult.Fail("7-Zip was not found. It ships with DropFlow (engines\\SevenZip\\7za.exe): reinstall DropFlow, or install 7-Zip, to create encrypted .7z archives.");

        using var created = new CreatedOutputs();
        var final = new OutputPathResolver().ForFile(OutputNaming.BaseOfAny(job.Inputs[0]), "7z", "encrypted", job.OutputDirectory);
        Directory.CreateDirectory(Path.GetDirectoryName(final)!);
        var temporary = final + ".part-" + Guid.NewGuid().ToString("N")[..8];
        created.AddFile(temporary);

        var items = job.Inputs.Select(p => Path.GetFullPath(p).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar)).ToList();
        var result = await ProcessRunner.RunAsync(exe, Arguments(temporary, items), new ProcessOptions
        {
            WorkingDirectory = Path.GetDirectoryName(items[0]),
            StandardInputText = password + "\n",
            OnOutputLine = line =>
            {
                if (SevenZipCommand.ParsePercent(line) is { } percent) progress.Report(new JobProgress(Math.Min(0.99, percent / 100.0), "7z"));
            },
        }, cancellationToken).ConfigureAwait(false);

        if (result.Cancelled) throw new OperationCanceledException(cancellationToken);
        if (!result.Success || !File.Exists(temporary))
            return ConversionResult.Fail($"7-Zip failed (exit code {result.ExitCode}): {result.LastMessage}");

        for (var attempt = 0; ; attempt++)
        {
            try
            {
                File.Move(temporary, final, overwrite: false);
                break;
            }
            catch (IOException) when (File.Exists(final) && attempt < 8)
            {
                final = new OutputPathResolver().ForFile(OutputNaming.BaseOfAny(job.Inputs[0]), "7z", "encrypted", job.OutputDirectory);
            }
        }
        created.Commit();
        progress.Report(new JobProgress(1, Path.GetFileName(final)));
        return ConversionResult.Ok([final]);
    }
}
