// SPDX-License-Identifier: GPL-3.0-or-later
using System.IO;
using DropFlow.Engines.Web.Tools;
using DropFlow.TestSupport;

namespace DropFlow.Engines.Web.Tests;

public class ToolsBundleTests : IDisposable
{
    private readonly TempDir _dir = new();
    private readonly ToolsBundle _bundle;

    public ToolsBundleTests()
    {
        Write("en/tools.html", "<p>hub</p>");
        Write("ar/tools/uuid-generator.html", "<p>tool</p>");
        Write("_next/static/chunks/a b.js", "1");
        Write("_next/static/media/font.woff2", "1");
        Write("tools-index.json", """{"version":1,"categories":{},"tools":[{"slug":"uuid-generator","category":"developer","en":"UUID","ar":"UUID"}]}""");
        File.WriteAllText(_dir.Combine("secret.txt"), "outside");   // next to the bundle, must never be served
        _bundle = new ToolsBundle(Root);
    }

    private string Root => _dir.Combine("bundle");

    private void Write(string relative, string text)
    {
        var path = Path.Combine(Root, relative);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, text);
    }

    public void Dispose() => _dir.Dispose();

    private static Uri U(string s) => new(s);

    [Theory]
    [InlineData("https://tools.dropflow.example/en/tools", "en/tools.html", "text/html; charset=utf-8")]
    [InlineData("https://tools.dropflow.example/ar/tools/uuid-generator?x=1#y", "ar/tools/uuid-generator.html", "text/html; charset=utf-8")]
    [InlineData("https://TOOLS.dropflow.example/_next/static/chunks/a%20b.js", "_next/static/chunks/a b.js", "text/javascript; charset=utf-8")]
    [InlineData("https://tools.dropflow.example/_next/static/media/font.woff2", "_next/static/media/font.woff2", "font/woff2")]
    public void Addresses_of_the_bundle_map_to_its_files(string url, string file, string type)
    {
        var found = _bundle.Resolve(U(url));
        Assert.NotNull(found);
        Assert.Equal(Path.GetFullPath(Path.Combine(Root, file)), found.Path);
        Assert.Equal(type, found.ContentType);
    }

    [Theory]
    [InlineData("https://tools.dropflow.example/en/tools/missing")]
    [InlineData("https://tools.dropflow.example/")]
    [InlineData("https://tools.dropflow.example/../secret.txt")]
    [InlineData("https://tools.dropflow.example/en/%2e%2e/%2e%2e/secret.txt")]
    [InlineData("https://tools.dropflow.example/en/..%2f..%2fsecret.txt")]
    [InlineData("https://tools.dropflow.example/en%5c..%5c..%5csecret.txt")]
    [InlineData("https://tools.dropflow.example/C:/Windows/win.ini")]
    [InlineData("https://tools.dropflow.example//_next/static/chunks/a%20b.js")]
    [InlineData("http://tools.dropflow.example/en/tools")]
    [InlineData("https://tools.dropflow.example:8443/en/tools")]
    [InlineData("https://dropflow.scouthub.dev/en/tools")]
    public void Nothing_outside_the_bundle_or_another_address_resolves(string url) => Assert.Null(_bundle.Resolve(U(url)));

    [Fact]
    public void Page_addresses_follow_the_language_and_refuse_odd_names()
    {
        Assert.Equal("https://tools.dropflow.example/ar/tools", ToolsBundle.PageUrl("ar"));
        Assert.Equal("https://tools.dropflow.example/en/tools/uuid-generator", ToolsBundle.PageUrl("en", "uuid-generator"));
        Assert.Equal("https://tools.dropflow.example/en/tools", ToolsBundle.PageUrl("fr"));
        Assert.Equal("https://tools.dropflow.example/ar/tools", ToolsBundle.PageUrl("ar", "../x"));
        Assert.Equal("uuid-generator", ToolsBundle.SlugOf(U("https://tools.dropflow.example/ar/tools/uuid-generator")));
        Assert.Null(ToolsBundle.SlugOf(U("https://tools.dropflow.example/ar/tools")));
        Assert.Null(ToolsBundle.SlugOf(U("https://evil.example/ar/tools/uuid-generator")));
        Assert.Single(_bundle.Index.Tools);
    }

    [Theory]
    [InlineData("https://tools.dropflow.example/ar/tools", ToolsNavigation.Page)]
    [InlineData("https://tools.dropflow.example/en/tools/json-formatter", ToolsNavigation.Page)]
    [InlineData("about:blank", ToolsNavigation.Page)]
    [InlineData("https://tools.dropflow.example/ar/app", ToolsNavigation.WebsitePage)]
    [InlineData("https://tools.dropflow.example/en/tools/a/b", ToolsNavigation.WebsitePage)]
    [InlineData("https://github.com/x", ToolsNavigation.External)]
    [InlineData("http://example.com/", ToolsNavigation.External)]
    [InlineData("file:///C:/Windows/win.ini", ToolsNavigation.Refused)]
    [InlineData("javascript:alert(1)", ToolsNavigation.Refused)]
    [InlineData("data:text/html,hi", ToolsNavigation.Refused)]
    public void Navigations_are_classified(string url, ToolsNavigation expected) => Assert.Equal(expected, ToolsBundle.Classify(U(url)));

    [Fact]
    public void Website_pages_open_on_the_public_site()
    {
        Assert.Equal("https://dropflow.scouthub.dev/ar/app?x=1", ToolsBundle.WebsiteAddress(U("https://tools.dropflow.example/ar/app?x=1")).AbsoluteUri);
    }

    [Fact]
    public void Downloads_never_replace_a_file_and_keep_a_safe_name()
    {
        var folder = _dir.Combine("dl");
        Directory.CreateDirectory(folder);
        Assert.Equal(Path.Combine(folder, "qr.png"), ToolsBundle.UniqueDownloadPath(folder, "qr.png"));
        File.WriteAllText(Path.Combine(folder, "qr.png"), "x");
        File.WriteAllText(Path.Combine(folder, "qr (2).png"), "x");
        Assert.Equal(Path.Combine(folder, "qr (3).png"), ToolsBundle.UniqueDownloadPath(folder, "qr.png"));
        Assert.Equal(Path.Combine(folder, "evil.txt"), ToolsBundle.UniqueDownloadPath(folder, @"..\..\evil.txt"));
        Assert.Equal(Path.Combine(folder, "download"), ToolsBundle.UniqueDownloadPath(folder, ""));
        Assert.Equal(Path.Combine(folder, "a_b.txt"), ToolsBundle.UniqueDownloadPath(folder, "a\"b.txt"));
    }

    [Fact]
    public void Locate_finds_the_shipped_folder_or_a_developer_build_and_nothing_else()
    {
        var app = _dir.Combine("app");
        Directory.CreateDirectory(app);
        Assert.Null(ToolsBundle.Locate(app));

        var dev = Path.Combine(_dir.Path, "repo", "web", ".desktop-tools");
        Directory.CreateDirectory(dev);
        File.WriteAllText(Path.Combine(dev, "tools-index.json"), "{}");
        var deep = Path.Combine(_dir.Path, "repo", "src", "DropFlow.App", "bin", "Debug");
        Directory.CreateDirectory(deep);
        Assert.Equal(dev, ToolsBundle.Locate(deep));

        var shipped = Path.Combine(app, ToolsBundle.FolderName);
        Directory.CreateDirectory(shipped);
        File.WriteAllText(Path.Combine(shipped, "tools-index.json"), "{}");
        Assert.Equal(shipped, ToolsBundle.Locate(app));
    }

    [Theory]
    [InlineData(ToolsDevice.Microphone, "audio-recorder", true, true)]
    [InlineData(ToolsDevice.Microphone, "screen-recorder", true, true)]
    [InlineData(ToolsDevice.Microphone, "audio-recorder", false, false)]   // no click: never
    [InlineData(ToolsDevice.Microphone, "uuid-generator", true, false)]
    [InlineData(ToolsDevice.Camera, "webcam-snapshot", true, true)]
    [InlineData(ToolsDevice.Camera, "audio-recorder", true, false)]
    [InlineData(ToolsDevice.Screen, "screen-recorder", true, true)]
    [InlineData(ToolsDevice.Screen, "webcam-snapshot", true, false)]
    [InlineData(ToolsDevice.Location, "prayer-times", true, false)]
    [InlineData(ToolsDevice.ClipboardRead, "json-formatter", true, false)]
    [InlineData(ToolsDevice.Other, "audio-recorder", true, false)]
    public void Devices_only_for_their_tool_and_after_a_click(ToolsDevice device, string slug, bool click, bool allowed)
    {
        Assert.Equal(allowed, ToolsPolicy.Allows(device, U($"https://tools.dropflow.example/en/tools/{slug}"), click));
        Assert.False(ToolsPolicy.Allows(device, U($"https://evil.example/en/tools/{slug}"), click));
    }
}
