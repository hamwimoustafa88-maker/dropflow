// SPDX-License-Identifier: GPL-3.0-or-later
using DropFlow.Core.Operations;
using DropFlow.Engines.Archive.Archives;
using DropFlow.Engines.Common;
using DropFlow.TestSupport;

namespace DropFlow.Engines.Archive.Tests;

/// <summary>
/// "Encrypt with a password": 7z, AES-256, file names encrypted, the password given to 7-Zip on standard input. Checked with 7-Zip itself
/// (refuses to list without the password) and opened again with DropFlow's own extractor (SharpCompress) using the password.
/// </summary>
public class EncryptTests
{
    private static EncryptConverter Encrypt => new(Kit.RealEngines);
    private static ArchiveConverter Extract => new(Kit.RealEngines);

    private static Dictionary<string, object?> Pw(string password, string? confirm = null) =>
        new() { [EncryptConverter.PasswordKey] = password, [EncryptConverter.ConfirmKey] = confirm ?? password };

    [Fact]
    public void The_password_is_never_on_the_command_line()
    {
        var args = EncryptConverter.Arguments(@"C:\out\a.7z", [@"C:\in\file.txt"]);
        Assert.Contains("-p", args);
        Assert.Contains("-mhe=on", args);
        Assert.Contains("-t7z", args);
        Assert.DoesNotContain(args, a => a.StartsWith("-p", StringComparison.Ordinal) && a.Length > 2);
        Assert.Equal(["--", @"C:\out\a.7z", @"C:\in\file.txt"], args.TakeLast(3));
    }

    [Fact]
    public void It_asks_for_the_password_twice_and_needs_7zip()
    {
        var converter = new EncryptConverter(new NoEngines());
        Assert.True(converter.Supports(EncryptConverter.OperationId, "pdf"));
        Assert.True(converter.Supports(EncryptConverter.OperationId, ""));   // folders
        Assert.False(converter.Supports("convert:7z", "zip"));
        Assert.Equal(EngineId.SevenZip, converter.EngineFor(EncryptConverter.OperationId));
        Assert.Equal([ToolOptionKind.Password, ToolOptionKind.Password], converter.OptionsFor(EncryptConverter.OperationId).Select(o => o.Kind));
        Assert.All(converter.OptionsFor(EncryptConverter.OperationId), o => Assert.True(o.Required));
    }

    [Fact]
    public async Task Missing_or_different_passwords_and_a_missing_7zip_fail_before_anything_is_written()
    {
        using var temp = new TempDir();
        var file = temp.Combine("a.txt");
        File.WriteAllText(file, "x");
        var converter = new EncryptConverter(new NoEngines());
        Assert.Equal("note.arc.passwordMissing", (await Kit.Run(converter, EncryptConverter.OperationId, file)).Error);
        Assert.Equal("note.arc.passwordMismatch", (await Kit.Run(converter, EncryptConverter.OperationId, file, Pw("one", "two"))).Error);
        Assert.Equal("note.arc.passwordLineBreak", (await Kit.Run(converter, EncryptConverter.OperationId, file, Pw("a\nb"))).Error);
        Assert.Contains("7-Zip", (await Kit.Run(converter, EncryptConverter.OperationId, file, Pw("good one"))).Error);
        Assert.Equal(["a.txt"], Directory.GetFileSystemEntries(temp.Path).Select(Path.GetFileName));
    }

    [EngineFact(EngineId.SevenZip)]
    public async Task Files_and_a_folder_become_one_encrypted_7z_that_hides_its_names_and_opens_with_the_password()
    {
        using var temp = new TempDir();
        var tree = Kit.NewDir(temp, Kit.ArabicFolder);
        var files = Kit.BuildSampleTree(tree);
        var loose = temp.Combine($"{Kit.ArabicFile}.txt");
        File.WriteAllText(loose, Kit.ArabicText);
        const string password = "كلمة سر قوية 2026!";

        var job = Kit.Job(EncryptConverter.OperationId, [loose, tree], Pw(password));
        var result = await Kit.Run(Encrypt, job);
        Assert.True(result.Success, result.Error);
        var archive = Assert.Single(result.Outputs);
        Assert.Equal(temp.Combine($"{Kit.ArabicFile} (encrypted).7z"), archive);
        Assert.Empty(Directory.GetFiles(temp.Path, "*.part-*"));

        // 7-Zip itself: without the password even the list of names is closed; with it every entry is AES-encrypted
        var refused = await Kit.SevenZip("l", "-slt", "-pnot-the-password", "--", archive);
        Assert.False(refused.Success);
        Assert.DoesNotContain("readme.txt", refused.StdOut);
        var listed = await Kit.SevenZip("l", "-slt", "-sccUTF-8", $"-p{password}", "--", archive);
        Assert.True(listed.Success, listed.StdOut + listed.StdErr);
        Assert.Contains("7zAES", listed.StdOut);
        Assert.Contains($"Path = {Kit.ArabicFile}.txt", listed.StdOut);
        Assert.Contains($"Path = {Kit.ArabicFolder}{Path.DirectorySeparatorChar}readme.txt", listed.StdOut);

        // DropFlow's extractor: asks (needs-password note), refuses a wrong one, opens with the right one
        var without = await Kit.Run(Extract, "arc.extract", archive);
        Assert.False(without.Success);
        Assert.Equal($"{PasswordPrompt.NeededKey}|{Path.GetFileName(archive)}", without.Error);
        Assert.True(PasswordPrompt.Wants(without.Error));

        var wrong = await Kit.Run(Extract, "arc.extract", archive, new() { ["password"] = "wrong" });
        Assert.False(wrong.Success);
        Assert.True(PasswordPrompt.WasWrong(wrong.Error), wrong.Error);

        var opened = await Kit.Run(Extract, "arc.extract", archive, new() { ["password"] = password });
        Assert.True(opened.Success, opened.Error);
        var folder = Assert.Single(opened.Outputs);
        Assert.Equal(Kit.ArabicText, File.ReadAllText(Path.Combine(folder, $"{Kit.ArabicFile}.txt")));
        Assert.Equal(Kit.ExpectedHashes(files), Kit.TreeHashes(Path.Combine(folder, Kit.ArabicFolder)));

        // the originals are untouched and a second run never overwrites the first archive
        Assert.Equal(Kit.ArabicText, File.ReadAllText(loose));
        var second = await Kit.Run(Encrypt, Kit.Job(EncryptConverter.OperationId, [loose], Pw(password)));
        Assert.True(second.Success, second.Error);
        Assert.NotEqual(archive, second.Outputs[0]);
    }

    [EngineFact(EngineId.SevenZip)]
    public async Task Cancelling_leaves_no_archive()
    {
        using var temp = new TempDir();
        var big = temp.Combine("big.bin");
        File.WriteAllBytes(big, Kit.Noise(256 * 1024 * 1024));
        using var cts = new CancellationTokenSource(TimeSpan.FromMilliseconds(400));
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => Kit.Run(Encrypt, Kit.Job(EncryptConverter.OperationId, [big], Pw("pass word 1")), cts.Token));
        await Task.Delay(300);
        Assert.Equal(["big.bin"], Directory.GetFileSystemEntries(temp.Path).Select(Path.GetFileName));
    }
}
