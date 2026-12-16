using DropFlow.Engines.Archive.Images;
using DropFlow.TestSupport;

namespace DropFlow.Engines.Archive.Tests;

public sealed class BarcodeTests
{
    [Theory]
    [InlineData("code128", "DropFlow-2026", "DropFlow-2026", "CODE_128")]
    [InlineData("ean13", "590123412345", "5901234123457", "EAN_13")]
    [InlineData("upca", "03600029145", "036000291452", "UPC_A")]
    [InlineData("code39", "abc-123", "ABC-123", "CODE_39")]
    [InlineData("itf", "12345678", "12345678", "ITF")]
    public async Task Every_barcode_is_written_as_png_and_svg_and_scans_back(string symbology, string text, string expected, string format)
    {
        using var temp = new TempDir();
        var source = temp.WriteText("code.txt", "");
        var result = await Kit.Run(new QrConverter(), "img.qr", source,
            new() { ["mode"] = "create", ["text"] = text, ["symbology"] = symbology, ["format"] = "both", ["size"] = 600 });
        Assert.True(result.Success, result.Error);
        Assert.Equal(["code (qr).png", "code (qr).svg"], result.Outputs.Select(Path.GetFileName));

        var read = QrCodeService.Read(result.Outputs[0]);
        var found = Assert.Single(read);
        Assert.Equal(expected, found.Text);
        Assert.Equal(format, found.Format);

        var svg = File.ReadAllText(result.Outputs[1]);
        Assert.StartsWith("<svg xmlns=\"http://www.w3.org/2000/svg\"", svg);
        Assert.Contains($">{expected}</text>", svg);
    }

    [Theory]
    [InlineData("ean13", "5901234123458")]   // wrong check digit
    [InlineData("ean13", "12345")]
    [InlineData("itf", "123")]
    [InlineData("code39", "lower_case_*")]
    [InlineData("code128", "مرحبا")]
    public void Invalid_contents_are_refused_with_a_reason(string symbology, string text) =>
        Assert.Throws<ArgumentException>(() => Barcodes.Normalize(symbology, text));

    [Fact]
    public void Check_digits_follow_gs1() => Assert.Equal('7', Barcodes.CheckDigit("590123412345"));
}

/// <summary>The website's own encoders (web/src/engine/lib/barcode.ts) wrote fixtures/file-tools/barcode-cases.json: ZXing must read them back.</summary>
public sealed class WebBarcodeFixtureTests
{
    [Fact]
    public void Every_web_barcode_scans_with_zxing_and_ean13_matches_zxing_bit_for_bit()
    {
        foreach (var c in SharedFixtures.Json("barcode-cases.json").EnumerateArray())
        {
            var symbology = c.GetProperty("symbology").GetString()!;
            var content = c.GetProperty("content").GetString()!;
            var modules = c.GetProperty("modules").GetString()!;
            if (symbology == "ean13")
                Assert.Equal(string.Concat(Barcodes.Modules("ean13", content).Select(m => m ? '1' : '0')), modules);

            // draw the modules 3 px each with quiet zones and read them back
            const int scale = 3, quiet = 12, height = 80;
            var width = (modules.Length + 2 * quiet) * scale;
            using var image = new ImageMagick.MagickImage(ImageMagick.MagickColors.White, (uint)width, height);
            var draw = new ImageMagick.Drawing.Drawables().FillColor(ImageMagick.MagickColors.Black);
            for (var i = 0; i < modules.Length; i++)
                if (modules[i] == '1') draw.Rectangle((quiet + i) * scale, 0, (quiet + i + 1) * scale - 1, height - 1);
            draw.Draw(image);
            image.Format = ImageMagick.MagickFormat.Png;
            var read = Assert.Single(QrCodeService.Read(image.ToByteArray()));
            Assert.Equal(content, read.Text);
            Assert.Equal(symbology == "ean13" ? "EAN_13" : "CODE_128", read.Format);
        }
    }
}

/// <summary>The website writes the same report words as the app: its copy (web/src/engine/lib/report-strings.json) must match strings.*.json.</summary>
public sealed class ReportStringsParityTests
{
    [Fact]
    public void Web_report_strings_equal_the_desktop_ones()
    {
        var root = Path.GetFullPath(Path.Combine(SharedFixtures.Root(), "..", "..", "..", "lib", "report-strings.json"));
        var web = System.Text.Json.JsonDocument.Parse(File.ReadAllText(root)).RootElement;
        foreach (var lang in new[] { "en", "ar" })
        {
            var desktop = DropFlow.Core.Localization.JsonLocalizer.ReadEmbedded(lang);
            var expected = desktop.Where(p => p.Key.StartsWith("report.", StringComparison.Ordinal)).ToDictionary(p => p.Key["report.".Length..], p => p.Value);
            expected["note.pii.summary"] = desktop["note.pii.summary"];
            expected["note.pii.none"] = desktop["note.pii.none"];
            var actual = web.GetProperty(lang).EnumerateObject().ToDictionary(p => p.Name, p => p.Value.GetString()!);
            Assert.Equal(expected.OrderBy(p => p.Key, StringComparer.Ordinal), actual.OrderBy(p => p.Key, StringComparer.Ordinal));
        }
    }
}
