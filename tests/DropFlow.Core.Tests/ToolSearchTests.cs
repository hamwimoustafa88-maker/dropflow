// SPDX-License-Identifier: GPL-3.0-or-later
using DropFlow.Core.Catalog;
using DropFlow.Core.Search;

namespace DropFlow.Core.Tests;

public class ToolSearchTests
{
    private static readonly ToolCatalog Catalog = ToolCatalog.LoadEmbedded();

    // pretend every catalog operation is implemented for every input
    private static readonly IReadOnlyList<SearchItem> All = ToolSearch.Items(Catalog, (_, _) => true);

    [Theory]
    [InlineData("أَهْلاً", "اهلا")]
    [InlineData("إضافة", "اضافه")]
    [InlineData("آلة", "اله")]
    [InlineData("مُوسيقى", "موسيقي")]
    [InlineData("الـــصور", "الصور")]
    [InlineData("Café PDF", "cafe pdf")]
    public void Normalize_ignores_case_tashkeel_tatweel_and_letter_variants(string text, string expected) =>
        Assert.Equal(expected, ToolSearch.Normalize(text));

    [Fact]
    public void A_format_pair_finds_the_conversion_first()
    {
        var found = ToolSearch.Find(All, "dxf svg", []);
        var first = found[0];
        Assert.Equal("convert:svg", first.Operation);
        Assert.Equal("cad", first.Category);
        Assert.True(first.IsConversion);
        Assert.Equal(["dxf"], first.Formats);
        Assert.Equal("Drawings → SVG", first.En);

        Assert.Contains(ToolSearch.Find(All, "dxf to png", []), i => i.Operation == "convert:png" && i.Category == "cad");
    }

    [Fact]
    public void Arabic_and_english_names_both_work_with_any_alef_spelling()
    {
        Assert.Contains(ToolSearch.Find(All, "ضغط الصور", []), i => i.Operation == "img.compress");
        Assert.Contains(ToolSearch.Find(All, "compress images", []), i => i.Operation == "img.compress");
        Assert.Contains(ToolSearch.Find(All, "الرسومات الهندسيه", []), i => i.Category == "cad");
        Assert.Contains(ToolSearch.Find(All, "تشفير", []), i => i.Operation == "arc.encrypt");
        Assert.Contains(ToolSearch.Find(All, "انشاء pdf", []), i => i.Operation == "img.to-pdf");   // "إنشاء" typed without hamza
        Assert.Empty(ToolSearch.Find(All, "zzzz qqqq", []));
    }

    [Fact]
    public void Recent_operations_come_first_and_an_empty_query_lists_only_them()
    {
        var plain = ToolSearch.Find(All, "pdf", []);
        var recent = ToolSearch.Find(All, "pdf", ["pdf.merge", "pdf.compress"]);
        Assert.Equal(["pdf.merge", "pdf.compress"], recent.Take(2).Select(i => i.Operation));
        Assert.NotEqual(plain[0].Operation, "pdf.merge");

        Assert.Equal(["arc.encrypt", "img.compress"], ToolSearch.Find(All, "  ", ["arc.encrypt", "img.compress", "no.such.tool"]).Select(i => i.Operation));
        Assert.Equal(["a", "b"], ToolSearch.Recent(["a", "b", "a", "b"]));
    }

    [Fact]
    public void Only_what_the_registry_implements_is_listed_with_the_formats_it_accepts()
    {
        var items = ToolSearch.Items(Catalog, (op, ext) => op == "convert:png" ? ext == "dxf" : op == "gen.hash");
        Assert.Equal(["convert:png", "gen.hash"], items.Select(i => i.Operation).Order());
        Assert.Equal(["dxf"], items.Single(i => i.Operation == "convert:png").Formats);
        Assert.Empty(items.Single(i => i.Operation == "gen.hash").Formats);   // any file
    }
}
