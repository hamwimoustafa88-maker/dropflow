// SPDX-License-Identifier: GPL-3.0-or-later
using System.IO;
using Microsoft.Web.WebView2.Core;

namespace DropFlow.Engines.Web.Tools;

/// <summary>How the Tools window's browser behaves.</summary>
public sealed record ToolsBrowserOptions
{
    /// <summary>Where downloads made by the tools go (the user's Downloads folder). Asked when a download starts.</summary>
    public required Func<string> DownloadsFolder { get; init; }

    /// <summary>Follow the app's light or dark theme (the pages' "system" theme reads it).</summary>
    public bool Dark { get; init; }

    /// <summary>Developer tools (F12): off in releases.</summary>
    public bool DevTools { get; init; }
}

/// <summary>
/// Wires a WebView2 to the offline Tools bundle so that nothing a tool does can leave the PC, with three walls:
/// <list type="number">
/// <item>every request (pages, scripts, workers, fetch, pictures, fonts…) raises WebResourceRequested and is answered here: from the
/// bundle for <see cref="ToolsBundle.Origin"/>, with 403 for any other address (counted in <see cref="Blocked"/>);</item>
/// <item>every page carries <see cref="ToolsBundle.ContentSecurityPolicy"/> (connections, pictures, frames only from the bundle);</item>
/// <item>the browser process starts with its network pointed at a closed local port (<see cref="BrowserArguments"/>), which also catches
/// what WebResourceRequested never sees (WebSockets, the browser's own background services); WebRTC may not use UDP outside it.</item>
/// </list>
/// Links to other sites never load in the window: <see cref="LinkOut"/> tells the host, which must ask the user before opening anything in
/// the browser (WebView2 reports even a page script's redirect as "user initiated", so a click cannot be told apart here). Downloads go to the Downloads folder under a new name (never replacing a file). Devices follow <see cref="ToolsPolicy"/>.
/// All members run on the UI thread that owns the WebView2.
/// </summary>
public sealed class ToolsBrowser
{
    /// <summary>
    /// Started with the Tools browser only (its own profile folder: WebView2 requires one set of arguments per profile). The proxy is
    /// a closed port on this PC, loopback included, so a request that got past the filter would fail instead of reaching a server.
    /// </summary>
    public const string BrowserArguments =
        "--proxy-server=\"http://127.0.0.1:9\" --proxy-bypass-list=\"<-loopback>\" --force-webrtc-ip-handling-policy=disable_non_proxied_udp " +
        "--disable-background-networking --disable-component-update --disable-domain-reliability --no-pings";

    private readonly CoreWebView2 _core;
    private readonly ToolsBundle _bundle;
    private readonly ToolsBrowserOptions _options;
    private readonly Dictionary<string, byte[]> _cache = new(StringComparer.OrdinalIgnoreCase);
    private readonly List<Uri> _blocked = [];
    private readonly List<Uri> _missing = [];
    private int _served;

    private ToolsBrowser(CoreWebView2 core, ToolsBundle bundle, ToolsBrowserOptions options)
    {
        _core = core;
        _bundle = bundle;
        _options = options;
    }

    /// <summary>Requests to other addresses that were refused.</summary>
    public IReadOnlyList<Uri> Blocked => _blocked;

    /// <summary>Requests to the bundle for a file it does not have (answered 404).</summary>
    public IReadOnlyList<Uri> Missing => _missing;

    /// <summary>Files answered from the bundle.</summary>
    public int Served => _served;

    /// <summary>A refused request (for the window's notice and the log).</summary>
    public event Action<Uri>? RequestBlocked;

    /// <summary>
    /// A page wanted to go to another site, or to a website page that is not a tool (with its public address). Nothing was loaded; the
    /// host may OFFER to open it in the user's browser, and must never open it without the user's own click in the app.
    /// </summary>
    public event Action<Uri>? LinkOut;

    /// <summary>A download finished: the file's full path.</summary>
    public event Action<string>? DownloadSaved;

    /// <summary>A profile for the Tools window, separate from the hidden PDF renderer's.</summary>
    public static Task<CoreWebView2Environment> CreateEnvironmentAsync(string userDataFolder) =>
        CoreWebView2Environment.CreateAsync(null, userDataFolder, new CoreWebView2EnvironmentOptions(BrowserArguments));

    /// <summary>Applies the rules to a WebView2 whose CoreWebView2 is ready. Navigate it with <see cref="ToolsBundle.PageUrl"/>.</summary>
    public static ToolsBrowser Attach(CoreWebView2 core, ToolsBundle bundle, ToolsBrowserOptions options)
    {
        var browser = new ToolsBrowser(core, bundle, options);
        var s = core.Settings;
        s.AreDevToolsEnabled = options.DevTools;
        s.IsStatusBarEnabled = false;
        s.IsPasswordAutosaveEnabled = false;
        s.IsGeneralAutofillEnabled = false;
        s.AreHostObjectsAllowed = false;
        s.IsWebMessageEnabled = false;
        s.IsReputationCheckingRequired = false;   // SmartScreen would send the addresses to a server
        core.Profile.PreferredColorScheme = options.Dark ? CoreWebView2PreferredColorScheme.Dark : CoreWebView2PreferredColorScheme.Light;

        core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All, CoreWebView2WebResourceRequestSourceKinds.All);
        core.WebResourceRequested += browser.OnRequest;
        core.NavigationStarting += browser.OnNavigation;
        core.FrameNavigationStarting += OnFrameNavigation;
        core.NewWindowRequested += browser.OnNewWindow;
        core.PermissionRequested += browser.OnPermission;
        core.ScreenCaptureStarting += browser.OnScreenCapture;
        core.DownloadStarting += browser.OnDownload;
        return browser;
    }

    /// <summary>Switches light/dark (the pages follow at once).</summary>
    public void SetDark(bool dark) =>
        _core.Profile.PreferredColorScheme = dark ? CoreWebView2PreferredColorScheme.Dark : CoreWebView2PreferredColorScheme.Light;

    private void OnRequest(object? sender, CoreWebView2WebResourceRequestedEventArgs e)
    {
        var env = _core.Environment;
        if (!Uri.TryCreate(e.Request.Uri, UriKind.Absolute, out var uri) || !ToolsBundle.IsOurs(uri))
        {
            if (uri is not null) _blocked.Add(uri);
            e.Response = env.CreateWebResourceResponse(null, 403, "Blocked", "Content-Type: text/plain");
            if (uri is not null) RequestBlocked?.Invoke(uri);
            return;
        }
        var file = string.Equals(e.Request.Method, "GET", StringComparison.OrdinalIgnoreCase) ? _bundle.Resolve(uri) : null;
        if (file is null || Read(file.Path) is not { } bytes)
        {
            _missing.Add(uri);
            e.Response = env.CreateWebResourceResponse(null, 404, "Not Found", "Content-Type: text/plain");
            return;
        }
        _served++;
        e.Response = env.CreateWebResourceResponse(new MemoryStream(bytes, writable: false), 200, "OK",
            $"Content-Type: {file.ContentType}\r\nContent-Security-Policy: {ToolsBundle.ContentSecurityPolicy}\r\n" +
            "X-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nCache-Control: no-cache");
    }

    private byte[]? Read(string path)
    {
        if (_cache.TryGetValue(path, out var cached)) return cached;
        try
        {
            var bytes = File.ReadAllBytes(path);
            if (bytes.Length <= 4 * 1024 * 1024) _cache[path] = bytes;
            return bytes;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    private void OnNavigation(object? sender, CoreWebView2NavigationStartingEventArgs e)
    {
        if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out var uri)) { e.Cancel = true; return; }
        switch (ToolsBundle.Classify(uri))
        {
            case ToolsNavigation.Page:
                return;
            case ToolsNavigation.WebsitePage:
                e.Cancel = true;
                LinkOut?.Invoke(ToolsBundle.WebsiteAddress(uri));
                return;
            case ToolsNavigation.External:
                e.Cancel = true;
                LinkOut?.Invoke(uri);
                return;
            default:
                e.Cancel = true;
                return;
        }
    }

    private static void OnFrameNavigation(object? sender, CoreWebView2NavigationStartingEventArgs e)
    {
        // Frames (a tool's preview) may show the bundle's own pages, srcdoc and blank pages; never another site.
        if (e.Uri is "about:blank" or "about:srcdoc") return;
        if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out var uri) || !ToolsBundle.IsOurs(uri)) e.Cancel = true;
    }

    private void OnNewWindow(object? sender, CoreWebView2NewWindowRequestedEventArgs e)
    {
        e.Handled = true;   // never a second browser window
        if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out var uri)) return;
        switch (ToolsBundle.Classify(uri))
        {
            case ToolsNavigation.Page when ToolsBundle.IsOurs(uri):
                _core.Navigate(uri.AbsoluteUri);
                break;
            case ToolsNavigation.WebsitePage:
                LinkOut?.Invoke(ToolsBundle.WebsiteAddress(uri));
                break;
            case ToolsNavigation.External:
                LinkOut?.Invoke(uri);
                break;
        }
    }

    /// <summary>The page the request belongs to: the window's current page (tools never use devices inside frames).</summary>
    private Uri? CurrentPage => Uri.TryCreate(_core.Source, UriKind.Absolute, out var page) && ToolsBundle.IsOurs(page) ? page : null;

    private void OnPermission(object? sender, CoreWebView2PermissionRequestedEventArgs e)
    {
        var device = e.PermissionKind switch
        {
            CoreWebView2PermissionKind.Microphone => ToolsDevice.Microphone,
            CoreWebView2PermissionKind.Camera => ToolsDevice.Camera,
            CoreWebView2PermissionKind.Geolocation => ToolsDevice.Location,
            CoreWebView2PermissionKind.ClipboardRead => ToolsDevice.ClipboardRead,
            _ => ToolsDevice.Other,
        };
        var fromUs = Uri.TryCreate(e.Uri, UriKind.Absolute, out var origin) && ToolsBundle.IsOurs(origin);
        e.State = fromUs && CurrentPage is { } page && ToolsPolicy.Allows(device, page, e.IsUserInitiated)
            ? CoreWebView2PermissionState.Allow
            : CoreWebView2PermissionState.Deny;
        e.SavesInProfile = false;   // asked again next time, never remembered
    }

    private void OnScreenCapture(object? sender, CoreWebView2ScreenCaptureStartingEventArgs e)
    {
        // getDisplayMedia needs a click in the page itself; the screen recorder is the only tool allowed to start it.
        if (CurrentPage is not { } page || !ToolsPolicy.Allows(ToolsDevice.Screen, page, userInitiated: true)) e.Cancel = true;
    }

    private void OnDownload(object? sender, CoreWebView2DownloadStartingEventArgs e)
    {
        var op = e.DownloadOperation;
        // Tools make their files in the page (blob:/data:); a download from anywhere else is refused.
        if (!Uri.TryCreate(op.Uri, UriKind.Absolute, out var source) || !(source.Scheme is "blob" or "data" || ToolsBundle.IsOurs(source)))
        {
            e.Cancel = true;
            return;
        }
        string folder;
        try
        {
            folder = _options.DownloadsFolder();
            Directory.CreateDirectory(folder);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException)
        {
            e.Cancel = true;
            return;
        }
        e.ResultFilePath = ToolsBundle.UniqueDownloadPath(folder, Path.GetFileName(e.ResultFilePath));
        e.Handled = true;   // the window shows its own notice (with "Show in folder") instead of the browser's flyout
        op.StateChanged += (_, _) =>
        {
            if (op.State == CoreWebView2DownloadState.Completed) DownloadSaved?.Invoke(op.ResultFilePath);
        };
    }
}
