// SPDX-License-Identifier: GPL-3.0-or-later
using System.Text.Json;
using System.Text.Json.Serialization;

namespace DropFlow.Core.Search;

/// <summary>One browser tool (a utility page of the website, shipped offline in the app's Tools window).</summary>
public sealed record UtilityEntry(
    string Slug,
    string Category,
    string En,
    string Ar,
    string EnDescription = "",
    string ArDescription = "",
    IReadOnlyList<string>? Keywords = null);

/// <summary>A category of utilities with its names.</summary>
public sealed record UtilityCategoryName(string En, string Ar);

/// <summary>
/// tools-index.json, written by web/scripts/desktop-tools.mjs next to the offline Tools bundle: the names (English and Arabic), the
/// search words and the category of every utility, read from the website's own data and messages, so the Home window's search finds
/// them with the same words as the site.
/// </summary>
public sealed class UtilityIndex
{
    public const string FileName = "tools-index.json";

    public static UtilityIndex Empty { get; } = new([], new Dictionary<string, UtilityCategoryName>());

    public UtilityIndex(IReadOnlyList<UtilityEntry> tools, IReadOnlyDictionary<string, UtilityCategoryName> categories)
    {
        Tools = tools;
        Categories = categories;
    }

    public IReadOnlyList<UtilityEntry> Tools { get; }

    public IReadOnlyDictionary<string, UtilityCategoryName> Categories { get; }

    public UtilityEntry? Find(string slug) => Tools.FirstOrDefault(t => t.Slug == slug);

    private sealed record FileModel(
        [property: JsonPropertyName("version")] int Version,
        [property: JsonPropertyName("categories")] Dictionary<string, UtilityCategoryName>? Categories,
        [property: JsonPropertyName("tools")] List<UtilityEntry>? Tools);

    private static readonly JsonSerializerOptions Json = new() { PropertyNameCaseInsensitive = true };

    /// <summary>Parses the index. Entries without a slug or a name, or with a slug that is not a plain page name, are dropped.</summary>
    public static UtilityIndex Parse(string json)
    {
        var model = JsonSerializer.Deserialize<FileModel>(json, Json) ?? throw new JsonException("empty index");
        if (model.Version != 1) throw new JsonException($"unknown index version {model.Version}");
        var tools = (model.Tools ?? [])
            .Where(t => IsSlug(t.Slug) && !string.IsNullOrWhiteSpace(t.En) && !string.IsNullOrWhiteSpace(t.Ar))
            .Select(t => t with { Keywords = t.Keywords ?? [], EnDescription = t.EnDescription ?? "", ArDescription = t.ArDescription ?? "" })
            .GroupBy(t => t.Slug)
            .Select(g => g.First())
            .ToList();
        return new UtilityIndex(tools, model.Categories ?? new Dictionary<string, UtilityCategoryName>());
    }

    /// <summary>Reads the index from a bundle folder; <see cref="Empty"/> when it is missing or unreadable (a build without the tools).</summary>
    public static UtilityIndex Load(string? folder)
    {
        if (folder is null) return Empty;
        var file = Path.Combine(folder, FileName);
        try
        {
            return File.Exists(file) ? Parse(File.ReadAllText(file)) : Empty;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            return Empty;
        }
    }

    /// <summary>A page name: lower-case letters, digits and single dashes ("uuid-generator"). Nothing that could make a path.</summary>
    public static bool IsSlug(string? slug) =>
        !string.IsNullOrEmpty(slug) && slug.Length <= 80 && slug[0] != '-' && slug[^1] != '-' && !slug.Contains("--", StringComparison.Ordinal)
        && slug.All(c => c is >= 'a' and <= 'z' or >= '0' and <= '9' or '-');
}
