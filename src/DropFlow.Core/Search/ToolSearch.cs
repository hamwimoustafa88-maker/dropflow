// SPDX-License-Identifier: GPL-3.0-or-later
using System.Globalization;
using System.Text;
using DropFlow.Core.Catalog;
using DropFlow.Core.Operations;

namespace DropFlow.Core.Search;

/// <summary>
/// One thing the Home window's search can find: a tool ("Compress PDF") or a conversion of a category to a format ("Drawings → PNG").
/// <paramref name="Formats"/> are the input extensions it accepts (empty = any file or folder); <paramref name="Category"/> is the input
/// category id ("general" for tools that take anything).
/// </summary>
public sealed record SearchItem(string Operation, bool IsConversion, string En, string Ar, string Category, IReadOnlyList<string> Formats, bool Multi)
{
    public string Name(string language) => language == "ar" ? Ar : En;

    /// <summary>A browser tool of the Tools window (no file): its operation is "util:&lt;slug&gt;".</summary>
    public bool IsUtility => Operation.StartsWith(ToolSearch.UtilityPrefix, StringComparison.Ordinal);

    /// <summary>The page name of a browser tool ("uuid-generator"), or null for a file tool or conversion.</summary>
    public string? UtilitySlug => IsUtility ? Operation[ToolSearch.UtilityPrefix.Length..] : null;

    internal string Haystack { get; init; } = "";
}

/// <summary>
/// Finds tools and conversions by name in English or Arabic and by format, the way the website's search does (web/src/lib/search.ts):
/// case, tashkeel, tatweel and the alef/taa-marbuta/alef-maqsura spellings do not matter; every word typed must appear. Recently used
/// operations come first. Pure, so it is unit-tested.
/// </summary>
public static class ToolSearch
{
    public const string GeneralCategory = "general";

    /// <summary>Operation prefix of the browser tools (<see cref="Utilities"/>).</summary>
    public const string UtilityPrefix = "util:";

    /// <summary>Arabic-friendly search text: lower case, no tashkeel or tatweel, alef forms joined, taa marbuta = haa, alef maqsura = yaa.</summary>
    public static string Normalize(string text)
    {
        var decomposed = text.ToLowerInvariant().Normalize(NormalizationForm.FormKD);
        var sb = new StringBuilder(decomposed.Length);
        foreach (var c in decomposed)
        {
            if (c is >= 'ً' and <= 'ٰ' or 'ـ' or 'ٟ') continue;            // tashkeel, superscript alef, tatweel
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;  // Latin accents
            sb.Append(c switch
            {
                'أ' or 'إ' or 'آ' or 'ٱ' => 'ا',
                'ة' => 'ه',
                'ى' => 'ي',
                _ => c,
            });
        }
        return sb.ToString();
    }

    /// <summary>
    /// Every tool and conversion the registry really implements (<paramref name="supports"/> answers "operation, input extension"),
    /// in catalog order: conversions of each category first, then tools.
    /// </summary>
    public static IReadOnlyList<SearchItem> Items(ToolCatalog catalog, Func<string, string, bool> supports)
    {
        var items = new List<SearchItem>();
        foreach (var category in catalog.Categories)
        {
            foreach (var target in category.Outputs.Concat(catalog.RoutedTargets(category.Id)).Distinct())
            {
                var op = Operation.Convert(target);
                var formats = category.Inputs.Where(i => i != target && supports(op, i)).ToList();
                if (formats.Count == 0) continue;
                var upper = target.ToUpperInvariant();
                items.Add(new SearchItem(op, true, $"{category.En} → {upper}", $"{category.Ar} ← {upper}", category.Id, formats, false)
                {
                    Haystack = Normalize($"{category.En} {category.Ar} {upper} convert to تحويل الى {target} {string.Join(' ', formats)}"),
                });
            }
        }
        foreach (var tool in catalog.Tools)
        {
            var categories = new[] { tool.Cat ?? GeneralCategory }.Concat(tool.AlsoIn ?? []).ToList();
            List<string> formats;
            if (categories[0] == GeneralCategory)
            {
                if (!supports(tool.Id, "") && !supports(tool.Id, "txt")) continue;
                formats = [];
            }
            else
            {
                formats = categories.Select(catalog.Category).Where(c => c is not null).SelectMany(c => c!.Inputs).Distinct().Where(i => supports(tool.Id, i)).ToList();
                if (formats.Count == 0) continue;
            }
            var cat = catalog.Category(categories[0]);
            items.Add(new SearchItem(tool.Id, false, tool.En, tool.Ar, categories[0], formats, tool.Multi)
            {
                Haystack = Normalize($"{tool.En} {tool.Ar} {cat?.En} {cat?.Ar} {tool.Id.Replace('.', ' ').Replace('-', ' ')} {string.Join(' ', formats)}"),
            });
        }
        return items;
    }

    /// <summary>
    /// The browser tools of the offline Tools window (web/scripts/desktop-tools.mjs writes their index), found by their English and Arabic
    /// names, their search words and their category: operation "util:&lt;slug&gt;", no input formats. Listed after the file tools.
    /// </summary>
    public static IReadOnlyList<SearchItem> Utilities(UtilityIndex index) =>
        index.Tools.Select(t =>
        {
            var cat = index.Categories.GetValueOrDefault(t.Category);
            return new SearchItem(UtilityPrefix + t.Slug, false, t.En, t.Ar, t.Category, [], false)
            {
                Haystack = Normalize($"{t.En} {t.Ar} {cat?.En} {cat?.Ar} {t.Slug.Replace('-', ' ')} {string.Join(' ', t.Keywords ?? [])}"),
            };
        }).ToList();

    /// <summary>
    /// The items matching <paramref name="query"/> (every word must appear), best first: recently used operations in the order given,
    /// then names that start with the first word, then the rest in catalog order. An empty query lists the recent operations only.
    /// </summary>
    public static IReadOnlyList<SearchItem> Find(IReadOnlyList<SearchItem> items, string query, IReadOnlyList<string> recent, int max = 40)
    {
        var words = Normalize(query).Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        var recentRank = recent.Select((op, i) => (op, i)).GroupBy(p => p.op).ToDictionary(g => g.Key, g => g.Min(p => p.i));
        if (words.Length == 0)
            return items.Where(i => recentRank.ContainsKey(i.Operation)).OrderBy(i => recentRank[i.Operation]).Take(max).ToList();

        return items
            .Select((item, index) => (item, index))
            .Where(p => words.All(w => p.item.Haystack.Contains(w, StringComparison.Ordinal)))
            .OrderBy(p => recentRank.TryGetValue(p.item.Operation, out var r) ? r : int.MaxValue)
            .ThenBy(p => StartsWith(p.item, words[0]) ? 0 : 1)
            .ThenBy(p => p.index)
            .Select(p => p.item)
            .Take(max)
            .ToList();
    }

    private static bool StartsWith(SearchItem item, string word) =>
        Normalize(item.En).StartsWith(word, StringComparison.Ordinal) || Normalize(item.Ar).StartsWith(word, StringComparison.Ordinal);

    /// <summary>The distinct operations of past runs, most recent first (from the history, newest entry first).</summary>
    public static IReadOnlyList<string> Recent(IEnumerable<string> operationsNewestFirst) => operationsNewestFirst.Distinct().Take(20).ToList();
}
