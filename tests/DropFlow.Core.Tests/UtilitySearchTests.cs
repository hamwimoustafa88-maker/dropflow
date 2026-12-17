// SPDX-License-Identifier: GPL-3.0-or-later
using System.Text.Json;
using DropFlow.Core.Catalog;
using DropFlow.Core.Search;

namespace DropFlow.Core.Tests;

public class UtilitySearchTests
{
    private const string IndexJson = """
        {"version":1,
         "categories":{"developer":{"en":"Developer","ar":"للمطورين"},"security":{"en":"Security","ar":"الأمان"}},
         "tools":[
           {"slug":"uuid-generator","category":"developer","en":"UUID generator","ar":"مولّد UUID","enDescription":"Random UUIDs","arDescription":"معرّفات","keywords":["guid","معرف"]},
           {"slug":"password-generator","category":"security","en":"Password generator","ar":"مولّد كلمات المرور","keywords":["passphrase"]},
           {"slug":"../../evil","category":"developer","en":"Bad","ar":"سيئ"},
           {"slug":"no-arabic","category":"developer","en":"Half","ar":""},
           {"slug":"uuid-generator","category":"developer","en":"Duplicate","ar":"مكرر"}
         ]}
        """;

    private static readonly UtilityIndex Index = UtilityIndex.Parse(IndexJson);

    [Fact]
    public void The_index_keeps_only_safe_complete_entries_once()
    {
        Assert.Equal(["uuid-generator", "password-generator"], Index.Tools.Select(t => t.Slug));
        Assert.Equal("UUID generator", Index.Find("uuid-generator")!.En);
        Assert.Equal("الأمان", Index.Categories["security"].Ar);
        Assert.Empty(Index.Find("password-generator")!.EnDescription);
        Assert.Throws<JsonException>(() => UtilityIndex.Parse("""{"version":2,"tools":[]}"""));
    }

    [Theory]
    [InlineData("uuid-generator", true)]
    [InlineData("a1-b2", true)]
    [InlineData("", false)]
    [InlineData("-a", false)]
    [InlineData("a-", false)]
    [InlineData("a--b", false)]
    [InlineData("A", false)]
    [InlineData("a/b", false)]
    [InlineData("..", false)]
    [InlineData("a.b", false)]
    public void Slugs_are_plain_page_names(string slug, bool ok) => Assert.Equal(ok, UtilityIndex.IsSlug(slug));

    [Fact]
    public void Utilities_are_found_by_english_arabic_keyword_and_category()
    {
        var items = ToolSearch.Utilities(Index);
        Assert.All(items, i => { Assert.True(i.IsUtility); Assert.False(i.IsConversion); Assert.Empty(i.Formats); });
        Assert.Equal("util:uuid-generator", ToolSearch.Find(items, "uuid", [])[0].Operation);
        Assert.Equal("uuid-generator", ToolSearch.Find(items, "مولد uuid", [])[0].UtilitySlug);       // shadda typed without it
        Assert.Equal("uuid-generator", ToolSearch.Find(items, "guid", [])[0].UtilitySlug);
        Assert.Equal("password-generator", ToolSearch.Find(items, "كلمات المرور", [])[0].UtilitySlug);
        Assert.Equal("password-generator", ToolSearch.Find(items, "passphrase", [])[0].UtilitySlug);
        Assert.Equal(["password-generator"], ToolSearch.Find(items, "الامان", []).Select(i => i.UtilitySlug));   // category, any alef
        Assert.Equal(2, ToolSearch.Find(items, "generator", []).Count);
    }

    [Fact]
    public void File_tools_and_utilities_are_searched_together()
    {
        var all = ToolSearch.Items(ToolCatalog.LoadEmbedded(), (_, _) => true).Concat(ToolSearch.Utilities(Index)).ToList();
        var found = ToolSearch.Find(all, "password", []);
        Assert.Contains(found, i => i.UtilitySlug == "password-generator");
        Assert.Contains(found, i => !i.IsUtility);
        Assert.Null(found.First(i => !i.IsUtility).UtilitySlug);
    }

    [Fact]
    public void A_missing_or_broken_index_is_empty()
    {
        Assert.Same(UtilityIndex.Empty, UtilityIndex.Load(null));
        var dir = Path.Combine(Path.GetTempPath(), "dropflow-utility-index-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        try
        {
            Assert.Same(UtilityIndex.Empty, UtilityIndex.Load(dir));
            File.WriteAllText(Path.Combine(dir, UtilityIndex.FileName), "{not json");
            Assert.Same(UtilityIndex.Empty, UtilityIndex.Load(dir));
            File.WriteAllText(Path.Combine(dir, UtilityIndex.FileName), IndexJson);
            Assert.Equal(2, UtilityIndex.Load(dir).Tools.Count);
        }
        finally { Directory.Delete(dir, true); }
    }
}
