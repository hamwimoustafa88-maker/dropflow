using System.Text;
using System.Text.Json;
using DropFlow.Engines.Archive.General.Duplicates;
using DropFlow.Engines.Archive.General.Inspect;
using DropFlow.Engines.Archive.General.Text;
using DropFlow.TestSupport;

namespace DropFlow.Engines.Archive.Tests;

/// <summary>Shared fixtures with the website (web/src/engine/__tests__/fixtures/file-tools): both sides must give the same answers.</summary>
internal static class SharedFixtures
{
    public static string Root()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "DropFlow.sln"))) dir = dir.Parent;
        return Path.Combine(dir!.FullName, "web", "src", "engine", "__tests__", "fixtures", "file-tools");
    }

    public static JsonElement Json(string name) => JsonDocument.Parse(File.ReadAllText(Path.Combine(Root(), name))).RootElement;

    public static string Text(string name) => File.ReadAllText(Path.Combine(Root(), name), new UTF8Encoding(false));
}

public sealed class InspectTests
{
    public static IEnumerable<object[]> Cases() =>
        SharedFixtures.Json("inspect-signatures.json").EnumerateArray().Select(c => new object[] { c.GetProperty("name").GetString()! });

    [Theory]
    [MemberData(nameof(Cases))]
    public void Detects_the_shared_fixture(string name)
    {
        var c = SharedFixtures.Json("inspect-signatures.json").EnumerateArray().First(x => x.GetProperty("name").GetString() == name);
        var bytes = Convert.FromHexString(c.GetProperty("hex").GetString()!);
        var expect = c.GetProperty("expect");
        var head = bytes.AsSpan(0, Math.Min(bytes.Length, FileSignatures.WindowBytes)).ToArray();
        var tail = bytes.AsSpan(Math.Max(0, bytes.Length - FileSignatures.WindowBytes - 22)).ToArray();
        var type = FileSignatures.Detect(head, tail, bytes.Length);

        Assert.Equal(expect.GetProperty("format").GetString(), type.Format);
        Assert.Equal(expect.GetProperty("kind").GetString(), type.Kind);
        Assert.Equal(expect.GetProperty("ext").GetString(), type.Ext);
        var suggested = expect.GetProperty("suggested");
        Assert.Equal(suggested.ValueKind == JsonValueKind.Null ? null : suggested.GetString(), ExtensionVerdict.Suggest(type, Inspection.ExtensionOf(name)));
        if (expect.TryGetProperty("encoding", out var enc) && enc.ValueKind == JsonValueKind.String) Assert.Equal(enc.GetString(), type.Encoding?.Name);
    }

    [Fact]
    public async Task A_png_named_jpg_is_reported_and_a_fixed_copy_is_written_on_request_without_touching_the_original()
    {
        using var temp = new TempDir();
        var png = Samples.Png(temp.Combine("صورة.jpg"));
        var before = File.ReadAllBytes(png);

        var result = await Kit.Run(new InspectConverter(), "gen.inspect", png, new() { ["fixExtension"] = true, ["language"] = "en" });

        Assert.True(result.Success, result.Error);
        Assert.Equal(2, result.Outputs.Count);
        Assert.Equal("صورة (inspection).txt", Path.GetFileName(result.Outputs[0]));
        Assert.Equal("صورة (fixed).png", Path.GetFileName(result.Outputs[1]));
        Assert.Equal(before, File.ReadAllBytes(result.Outputs[1]));
        Assert.Equal(before, File.ReadAllBytes(png));
        Assert.True(File.Exists(png));
        Assert.Equal("note.inspect.wrongExtension|jpg|PNG|png", result.Note);

        var report = File.ReadAllText(result.Outputs[0]);
        Assert.Contains("Real type: PNG (image)", report);
        Assert.Contains("does NOT match the content: this .jpg file is really PNG (image). The right extension is .png", report);
        Assert.Contains("A copy with the right extension was saved: صورة (fixed).png", report);
        Assert.Contains("SHA-256: " + Convert.ToHexStringLower(System.Security.Cryptography.SHA256.HashData(before)), report);
        Assert.Contains("00000000  89 50 4e 47 0d 0a 1a 0a  00 00 00 0d 49 48 44 52  |.PNG........IHDR|", report);
        Assert.Contains("Created: ", report);
        Assert.Contains("Modified: ", report);
    }

    [Fact]
    public async Task The_report_is_in_arabic_when_asked_and_no_copy_is_made_by_default()
    {
        using var temp = new TempDir();
        var file = temp.WriteText("notes.txt", "مرحبا\n");
        var result = await Kit.Run(new InspectConverter(), "gen.inspect", file, new() { ["language"] = "ar" });
        Assert.True(result.Success, result.Error);
        var report = File.ReadAllText(Assert.Single(result.Outputs));
        Assert.Contains("النوع الحقيقي: نص", report);
        Assert.Contains("ترميز النص: UTF-8", report);
        Assert.Null(result.Note);
    }

    [Fact]
    public void Hex_dump_matches_hexdump_minus_C()
    {
        var text = HexDump.Format(Encoding.ASCII.GetBytes("Hello, DropFlow!\n"));
        Assert.Equal("00000000  48 65 6c 6c 6f 2c 20 44  72 6f 70 46 6c 6f 77 21  |Hello, DropFlow!|\n00000010  0a                                                |.|\n", text);
    }

    [Fact]
    public void Sizes_are_grouped_and_human()
    {
        Assert.Equal("1,234,567", InspectionReport.Grouped(1234567));
        Assert.Equal("12.1 KB", InspectionReport.Human(12345));
        Assert.Equal("512 bytes", InspectionReport.SizeText(512, "{0} bytes"));
    }
}

public sealed class TextCompareTests
{
    public static IEnumerable<object[]> Cases() =>
        SharedFixtures.Json("compare-cases.json").EnumerateArray().Select(c => new object[] { c.GetProperty("id").GetString()! });

    /// <summary>The same bytes as the website for every shared case: runs, patch and the HTML page in English and Arabic.</summary>
    [Theory]
    [MemberData(nameof(Cases))]
    public void Matches_the_shared_golden_output(string id)
    {
        var c = SharedFixtures.Json("compare-cases.json").EnumerateArray().First(x => x.GetProperty("id").GetString() == id);
        var options = new CompareOptions(c.GetProperty("ignoreWhitespace").GetBoolean(), c.GetProperty("ignoreCase").GetBoolean());
        var comparison = TextComparison.Compare(c.GetProperty("a").GetString()!, c.GetProperty("b").GetString()!, options);
        Assert.Equal(SharedFixtures.Text($"compare-{id}.patch"), TextComparison.Patch(comparison, "a.txt", "b.txt"));
        Assert.Equal(SharedFixtures.Text($"compare-{id}.en.html"), TextComparison.Html(comparison, "a.txt", "b.txt", "en", options));
        Assert.Equal(SharedFixtures.Text($"compare-{id}.ar.html"), TextComparison.Html(comparison, "a.txt", "b.txt", "ar", options));
    }

    [Fact]
    public void Changed_words_are_marked_inside_the_line()
    {
        var c = TextComparison.Compare("the quick brown fox\n", "the quick red fox\n");
        var row = Assert.Single(c.Rows);
        Assert.Equal(RowKind.Changed, row.Kind);
        Assert.Equal([new Piece("the quick ", false), new Piece("brown", true), new Piece(" fox", false)], row.Left);
        Assert.Equal([new Piece("the quick ", false), new Piece("red", true), new Piece(" fox", false)], row.Right);
    }

    [Fact]
    public void Diff_is_minimal_on_a_classic_example()
    {
        var runs = SequenceDiff.Diff([1, 2, 3, 1, 2, 2, 1], [3, 2, 1, 2, 1, 3]);
        var edits = runs.Where(r => r.Kind != DiffKind.Equal).Sum(r => r.AEnd - r.AStart + r.BEnd - r.BStart);
        Assert.Equal(5, edits); // ABCABBA -> CBABAC: D = 5
    }

    [Fact]
    public void A_tiny_budget_falls_back_to_replacing_the_middle()
    {
        var runs = SequenceDiff.Diff([1, 2, 3, 4, 5, 6], [1, 9, 8, 7, 6], budget: 1);
        Assert.Equal([DiffKind.Equal, DiffKind.Delete, DiffKind.Insert, DiffKind.Equal], runs.Select(r => r.Kind));
    }

    [Fact]
    public async Task Writes_html_and_patch_beside_the_first_file_and_needs_two_files()
    {
        using var temp = new TempDir();
        var a = temp.WriteText("قديم.txt", "one\ntwo\nthree\n");
        var b = temp.WriteText("new.txt", "one\n2\nthree\nfour\n");
        var result = await Kit.Run(new TextCompareConverter(), Kit.Job("txt.compare", [a, b], new() { ["language"] = "ar" }));
        Assert.True(result.Success, result.Error);
        Assert.Equal(["قديم (comparison).html", "قديم (comparison).patch"], result.Outputs.Select(Path.GetFileName));
        Assert.Contains("dir=\"rtl\"", File.ReadAllText(result.Outputs[0]));
        Assert.DoesNotContain("<script", File.ReadAllText(result.Outputs[0]));
        Assert.Equal("--- a/قديم.txt\n+++ b/new.txt\n@@ -1,3 +1,4 @@\n one\n-two\n+2\n three\n+four\n", File.ReadAllText(result.Outputs[1]));
        Assert.Equal("note.compare.summary|1|1|0", result.Note);

        var single = await Kit.Run(new TextCompareConverter(), Kit.Job("txt.compare", [a]));
        Assert.False(single.Success);
        Assert.True(new TextCompareConverter().Supports("txt.compare", "md"));
        Assert.False(new TextCompareConverter().Supports("txt.compare", "png"));
    }

    [Fact]
    public async Task Identical_files_write_only_the_page()
    {
        using var temp = new TempDir();
        var a = temp.WriteText("a.md", "# Title\n");
        var b = temp.WriteText("b.md", "# Title\n");
        var result = await Kit.Run(new TextCompareConverter(), Kit.Job("txt.compare", [a, b]));
        Assert.True(result.Success, result.Error);
        Assert.Single(result.Outputs);
        Assert.Equal("note.compare.identical", result.Note);
    }

    [Fact]
    public void Windows_1256_files_are_read_as_arabic()
    {
        System.Text.Encoding.RegisterProvider(System.Text.CodePagesEncodingProvider.Instance);
        var bytes = Encoding.GetEncoding(1256).GetBytes("هذا نص عربي قديم مكتوب بترميز ويندوز");
        var decoded = TextFile.Decode(bytes)!;
        Assert.Equal("هذا نص عربي قديم مكتوب بترميز ويندوز", decoded.Text);
    }
}

public sealed class PiiTests
{
    private static readonly HashSet<PiiKind> All = [.. PiiScanner.AllKinds];

    public static IEnumerable<object[]> Cases() =>
        SharedFixtures.Json("pii-cases.json").EnumerateArray().Select(c => new object[] { c.GetProperty("id").GetString()! });

    [Theory]
    [MemberData(nameof(Cases))]
    public void Matches_the_shared_fixture(string id)
    {
        var c = SharedFixtures.Json("pii-cases.json").EnumerateArray().First(x => x.GetProperty("id").GetString() == id);
        var text = c.GetProperty("text").GetString()!;
        var spans = PiiScanner.Find(text, All);
        foreach (var mask in new[] { "label", "stars", "partial" })
            Assert.Equal(c.GetProperty(mask).GetString(), PiiScanner.Apply(text, spans, mask));
    }

    [Theory]
    [InlineData("LB62099900000001001901229114", true)]
    [InlineData("GB82WEST12345698765432", true)]
    [InlineData("GB82WEST12345698765433", false)]
    public void Iban_check_digits(string iban, bool valid) => Assert.Equal(valid, PiiScanner.IbanValid(iban));

    [Theory]
    [InlineData("4111111111111111", true)]
    [InlineData("4111111111111112", false)]
    public void Luhn(string digits, bool valid) => Assert.Equal(valid, PiiScanner.Luhn(digits));

    [Fact]
    public void Only_the_chosen_kinds_are_hidden()
    {
        var text = "mail me at sami@example.com or call +961 3 123 456";
        var spans = PiiScanner.Find(text, new HashSet<PiiKind> { PiiKind.Phone });
        Assert.Equal("mail me at sami@example.com or call [PHONE]", PiiScanner.Apply(text, spans, "label"));
    }

    [Fact]
    public async Task Writes_a_redacted_copy_with_a_count_and_keeps_the_original()
    {
        using var temp = new TempDir();
        var file = temp.WriteText("عملاء.csv", "name,email,phone\nسامي,sami@example.com,٠٣ ١٢٣ ٤٥٦\n");
        var result = await Kit.Run(new PiiRedactConverter(), "txt.redact-pii", file);
        Assert.True(result.Success, result.Error);
        var output = Assert.Single(result.Outputs);
        Assert.Equal("عملاء (redacted).csv", Path.GetFileName(output));
        Assert.Equal("name,email,phone\nسامي,[EMAIL],[PHONE]\n", File.ReadAllText(output));
        Assert.Equal("note.pii.summary|1|1|0|0|0|0", result.Note);
        Assert.Contains("sami@example.com", File.ReadAllText(file));
    }

    [Fact]
    public async Task Nothing_found_writes_nothing()
    {
        using var temp = new TempDir();
        var file = temp.WriteText("clean.txt", "nothing personal here\n");
        var result = await Kit.Run(new PiiRedactConverter(), "txt.redact-pii", file);
        Assert.True(result.Success);
        Assert.Empty(result.Outputs);
        Assert.Equal("note.pii.none", result.Note);
    }
}

public sealed class DuplicatesTests
{
    [Fact]
    public async Task Groups_identical_files_in_a_folder_and_never_deletes_anything()
    {
        using var temp = new TempDir();
        var folder = Directory.CreateDirectory(temp.Combine("صور")).FullName;
        File.WriteAllText(Path.Combine(folder, "a.txt"), "same content");
        File.WriteAllText(Path.Combine(folder, "b.txt"), "same content");
        Directory.CreateDirectory(Path.Combine(folder, "sub"));
        File.WriteAllText(Path.Combine(folder, "sub", "c.txt"), "same content");
        File.WriteAllText(Path.Combine(folder, "d.txt"), "different!!!");   // same size, other bytes
        File.WriteAllText(Path.Combine(folder, "e.txt"), "");
        File.WriteAllText(Path.Combine(folder, "f.txt"), "");

        var result = await Kit.Run(new DuplicatesConverter(), Kit.Job("gen.duplicates", [folder], new() { ["language"] = "en" }));

        Assert.True(result.Success, result.Error);
        Assert.Equal(["duplicates (report).txt", "duplicates (report).csv"], result.Outputs.Select(Path.GetFileName));
        Assert.Equal(temp.Path, Path.GetDirectoryName(result.Outputs[0]));
        Assert.Equal("note.dup.found|1|3", result.Note);
        Assert.Equal(6, Directory.GetFiles(folder, "*", SearchOption.AllDirectories).Length);

        var report = File.ReadAllText(result.Outputs[0]);
        Assert.Contains("Groups of identical files: 1 (3 files in them). Keeping one copy of each would free 24 bytes.", report);
        Assert.Contains("Empty files left out: 2", report);
        Assert.Contains("DropFlow did not delete, move or change any file.", report);
        var csv = File.ReadAllText(result.Outputs[1]);
        Assert.StartsWith("group,sha256,size_bytes,copies,path", csv.TrimStart('﻿'));
        Assert.Equal(4, csv.Split("\r\n", StringSplitOptions.RemoveEmptyEntries).Length);
    }

    [Fact]
    public void Shared_report_fixture_is_identical()
    {
        var f = SharedFixtures.Json("duplicates-case.json");
        var groups = f.GetProperty("groups").EnumerateArray().Select(g => new DuplicateGroup(
            g.GetProperty("size").GetInt64(), g.GetProperty("sha256").GetString()!, g.GetProperty("paths").EnumerateArray().Select(p => p.GetString()!).ToList()));
        var scan = new DuplicateScan(f.GetProperty("files").GetInt32(), f.GetProperty("bytes").GetInt64(), f.GetProperty("folders").GetInt32(),
            f.GetProperty("chosenFiles").GetInt32(), DuplicatesReport.Order(groups), f.GetProperty("unreadable").EnumerateArray().Select(p => p.GetString()!).ToList(),
            f.GetProperty("emptySkipped").GetInt32());
        Assert.Equal(SharedFixtures.Text("duplicates.en.txt"), DuplicatesReport.Text(scan, "en"));
        Assert.Equal(SharedFixtures.Text("duplicates.ar.txt"), DuplicatesReport.Text(scan, "ar"));
        Assert.Equal(SharedFixtures.Text("duplicates.csv"), DuplicatesReport.Csv(scan));
    }

    [Fact]
    public void Csv_fields_are_quoted_and_formulas_defused()
    {
        Assert.Equal("\"a,b\"", DuplicatesReport.CsvField("a,b"));
        Assert.Equal("'=cmd", DuplicatesReport.CsvField("=cmd"));
    }
}

/// <summary>Writes the golden files of the shared fixtures (run once with DROPFLOW_WRITE_GOLDEN=1, then review them by eye).</summary>
public sealed class GoldenWriter
{
    [Fact]
    public void Write_golden_files_when_asked()
    {
        if (Environment.GetEnvironmentVariable("DROPFLOW_WRITE_GOLDEN") != "1") return;
        var root = SharedFixtures.Root();
        var utf8 = new UTF8Encoding(false);
        foreach (var c in SharedFixtures.Json("compare-cases.json").EnumerateArray())
        {
            var id = c.GetProperty("id").GetString()!;
            var options = new CompareOptions(c.GetProperty("ignoreWhitespace").GetBoolean(), c.GetProperty("ignoreCase").GetBoolean());
            var comparison = TextComparison.Compare(c.GetProperty("a").GetString()!, c.GetProperty("b").GetString()!, options);
            File.WriteAllText(Path.Combine(root, $"compare-{id}.patch"), TextComparison.Patch(comparison, "a.txt", "b.txt"), utf8);
            File.WriteAllText(Path.Combine(root, $"compare-{id}.en.html"), TextComparison.Html(comparison, "a.txt", "b.txt", "en", options), utf8);
            File.WriteAllText(Path.Combine(root, $"compare-{id}.ar.html"), TextComparison.Html(comparison, "a.txt", "b.txt", "ar", options), utf8);
        }
        var pii = new List<Dictionary<string, string>>();
        foreach (var c in SharedFixtures.Json("pii-cases.json").EnumerateArray())
        {
            var text = c.GetProperty("text").GetString()!;
            var spans = PiiScanner.Find(text, new HashSet<PiiKind>(PiiScanner.AllKinds));
            pii.Add(new() { ["id"] = c.GetProperty("id").GetString()!, ["text"] = text, ["label"] = PiiScanner.Apply(text, spans, "label"), ["stars"] = PiiScanner.Apply(text, spans, "stars"), ["partial"] = PiiScanner.Apply(text, spans, "partial") });
        }
        File.WriteAllText(Path.Combine(root, "pii-cases.json"), JsonSerializer.Serialize(pii, new JsonSerializerOptions { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping }).Replace("\r\n", "\n") + "\n", utf8);

        var f = SharedFixtures.Json("duplicates-case.json");
        var groups = f.GetProperty("groups").EnumerateArray().Select(g => new DuplicateGroup(
            g.GetProperty("size").GetInt64(), g.GetProperty("sha256").GetString()!, g.GetProperty("paths").EnumerateArray().Select(p => p.GetString()!).ToList()));
        var scan = new DuplicateScan(f.GetProperty("files").GetInt32(), f.GetProperty("bytes").GetInt64(), f.GetProperty("folders").GetInt32(),
            f.GetProperty("chosenFiles").GetInt32(), DuplicatesReport.Order(groups), f.GetProperty("unreadable").EnumerateArray().Select(p => p.GetString()!).ToList(),
            f.GetProperty("emptySkipped").GetInt32());
        File.WriteAllText(Path.Combine(root, "duplicates.en.txt"), DuplicatesReport.Text(scan, "en"), utf8);
        File.WriteAllText(Path.Combine(root, "duplicates.ar.txt"), DuplicatesReport.Text(scan, "ar"), utf8);
        File.WriteAllText(Path.Combine(root, "duplicates.csv"), DuplicatesReport.Csv(scan), utf8);
    }
}
