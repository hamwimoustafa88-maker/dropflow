// SPDX-License-Identifier: GPL-3.0-or-later
using System.IO;
using DropFlow.Core.Search;

namespace DropFlow.Engines.Web.Tools;

/// <summary>What a navigation in the Tools window may do.</summary>
public enum ToolsNavigation
{
    /// <summary>A utility page of the bundle (the hub or one tool): shown in the window.</summary>
    Page,
    /// <summary>Another page of the website (not in the bundle): offered in the user's browser instead.</summary>
    WebsitePage,
    /// <summary>A link to another site: offered in the user's browser, never loaded in the window.</summary>
    External,
    /// <summary>Anything else (file:, javascript:, data:…): refused.</summary>
    Refused,
}

/// <summary>A file of the bundle answering a request, with its content type.</summary>
public sealed record BundleFile(string Path, string ContentType);

/// <summary>
/// The offline Tools bundle: the website's utility pages exported as static files by web/scripts/desktop-tools.mjs (folder
/// "tools-web" next to DropFlow.exe in a release; web/.desktop-tools in a developer checkout). The Tools window shows it under the
/// made-up address <see cref="Origin"/> (".example" is reserved and never resolves); every request to that address is answered from
/// this folder and every other request is refused, so nothing a tool does can leave the PC. Pure path logic, unit-tested.
/// </summary>
public sealed class ToolsBundle
{
    public const string Host = "tools.dropflow.example";
    public const string Origin = "https://" + Host;
    public const string FolderName = "tools-web";

    /// <summary>The public website, for the few links to pages that are not utilities (opened in the user's browser).</summary>
    public const string Website = "https://dropflow.scouthub.dev";

    public static readonly IReadOnlyList<string> Languages = ["ar", "en"];

    private static readonly Dictionary<string, string> ContentTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        [".html"] = "text/html; charset=utf-8",
        [".js"] = "text/javascript; charset=utf-8",
        [".mjs"] = "text/javascript; charset=utf-8",
        [".css"] = "text/css; charset=utf-8",
        [".json"] = "application/json; charset=utf-8",
        [".txt"] = "text/plain; charset=utf-8",
        [".svg"] = "image/svg+xml",
        [".png"] = "image/png",
        [".jpg"] = "image/jpeg",
        [".webp"] = "image/webp",
        [".ico"] = "image/x-icon",
        [".woff2"] = "font/woff2",
        [".woff"] = "font/woff",
        [".ttf"] = "font/ttf",
        [".wasm"] = "application/wasm",
        [".webmanifest"] = "application/manifest+json",
    };

    private readonly string _root;

    public ToolsBundle(string folder)
    {
        _root = System.IO.Path.GetFullPath(folder).TrimEnd(System.IO.Path.DirectorySeparatorChar) + System.IO.Path.DirectorySeparatorChar;
        Index = UtilityIndex.Load(folder);
    }

    public string Folder => _root;

    /// <summary>Names and search words of the tools (empty when the bundle has no index).</summary>
    public UtilityIndex Index { get; }

    /// <summary>
    /// The bundle shipped with the app (<c>&lt;app&gt;\tools-web</c>), or in a developer checkout the one web/scripts/desktop-tools.mjs
    /// wrote (<c>web\.desktop-tools</c> in a parent folder). Null when there is none: the Tools window then says how to build it.
    /// </summary>
    public static string? Locate(string appFolder)
    {
        var shipped = System.IO.Path.Combine(appFolder, FolderName);
        if (File.Exists(System.IO.Path.Combine(shipped, UtilityIndex.FileName))) return shipped;
        var dir = new DirectoryInfo(appFolder);
        for (var i = 0; dir is not null && i < 8; i++, dir = dir.Parent)
        {
            var dev = System.IO.Path.Combine(dir.FullName, "web", ".desktop-tools");
            if (File.Exists(System.IO.Path.Combine(dev, UtilityIndex.FileName))) return dev;
        }
        return null;
    }

    /// <summary>The address of the hub (<paramref name="slug"/> null) or of one tool, in the app's language.</summary>
    public static string PageUrl(string language, string? slug = null)
    {
        var lang = Languages.Contains(language) ? language : "en";
        return slug is null ? $"{Origin}/{lang}/tools" : UtilityIndex.IsSlug(slug) ? $"{Origin}/{lang}/tools/{slug}" : $"{Origin}/{lang}/tools";
    }

    /// <summary>The tool a page address shows ("uuid-generator"), or null for the hub or anything else.</summary>
    public static string? SlugOf(Uri uri)
    {
        if (!IsOurs(uri)) return null;
        var parts = uri.AbsolutePath.Trim('/').Split('/');
        return parts.Length == 3 && Languages.Contains(parts[0]) && parts[1] == "tools" && UtilityIndex.IsSlug(parts[2]) ? parts[2] : null;
    }

    /// <summary>True for an address of <see cref="Origin"/> (https, this host, the default port).</summary>
    public static bool IsOurs(Uri uri) =>
        uri.IsAbsoluteUri && uri.Scheme == Uri.UriSchemeHttps && string.Equals(uri.Host, Host, StringComparison.OrdinalIgnoreCase) && uri.IsDefaultPort;

    /// <summary>Decides what a top-level navigation to <paramref name="uri"/> may do.</summary>
    public static ToolsNavigation Classify(Uri uri)
    {
        if (!uri.IsAbsoluteUri) return ToolsNavigation.Refused;
        if (IsOurs(uri))
        {
            var parts = uri.AbsolutePath.Trim('/').Split('/');
            var isPage = parts.Length is 2 or 3 && Languages.Contains(parts[0]) && parts[1] == "tools" && (parts.Length == 2 || UtilityIndex.IsSlug(parts[2]));
            return isPage ? ToolsNavigation.Page : ToolsNavigation.WebsitePage;
        }
        if (uri.Scheme == "about" && uri.AbsoluteUri is "about:blank") return ToolsNavigation.Page;
        return uri.Scheme is "https" or "http" ? ToolsNavigation.External : ToolsNavigation.Refused;
    }

    /// <summary>The website address of a non-utility page of ours (opened in the user's browser).</summary>
    public static Uri WebsiteAddress(Uri uri) => new(Website + uri.PathAndQuery);

    /// <summary>
    /// The file that answers a request to <see cref="Origin"/>: the path as is, or "&lt;path&gt;.html" for a page address
    /// ("/ar/tools/uuid-generator"). Null when it is not in the bundle, or for anything that could reach outside the folder.
    /// </summary>
    public BundleFile? Resolve(Uri uri)
    {
        if (!IsOurs(uri)) return null;
        string path;
        try { path = Uri.UnescapeDataString(uri.AbsolutePath); }
        catch (UriFormatException) { return null; }
        if (path.Length < 2 || path.Length > 300 || path.Contains('\\') || path.Contains(':') || path.Any(char.IsControl)) return null;
        var segments = path[1..].Split('/');
        if (segments.Any(s => s.Length == 0 || s == "." || s == "..")) return null;

        var relative = System.IO.Path.Combine(segments);
        if (!System.IO.Path.HasExtension(relative)) relative += ".html";
        var full = System.IO.Path.GetFullPath(System.IO.Path.Combine(_root, relative));
        if (!full.StartsWith(_root, StringComparison.OrdinalIgnoreCase) || !File.Exists(full)) return null;
        return new BundleFile(full, ContentTypes.GetValueOrDefault(System.IO.Path.GetExtension(full), "application/octet-stream"));
    }

    /// <summary>
    /// The security policy sent with every page: scripts, styles, fonts, pictures and connections only from the bundle itself (blob: and
    /// data: for what a tool makes in the page; mediastream: for the recorders' live preview). A second wall behind the request filter.
    /// </summary>
    public const string ContentSecurityPolicy =
        "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; " +
        "img-src 'self' data: blob:; media-src 'self' blob: mediastream:; font-src 'self' data:; connect-src 'self' blob: data:; " +
        "worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'";

    /// <summary>A name for a downloaded file in <paramref name="folder"/> that does not replace anything: "name (2).ext", "name (3).ext"…</summary>
    public static string UniqueDownloadPath(string folder, string suggestedName)
    {
        var name = System.IO.Path.GetFileName(suggestedName ?? "");
        foreach (var bad in System.IO.Path.GetInvalidFileNameChars()) name = name.Replace(bad, '_');
        name = name.Trim().TrimEnd('.');
        if (name.Length == 0) name = "download";
        var stem = System.IO.Path.GetFileNameWithoutExtension(name);
        var ext = System.IO.Path.GetExtension(name);
        var path = System.IO.Path.Combine(folder, name);
        for (var n = 2; File.Exists(path) || Directory.Exists(path); n++) path = System.IO.Path.Combine(folder, $"{stem} ({n}){ext}");
        return path;
    }
}
