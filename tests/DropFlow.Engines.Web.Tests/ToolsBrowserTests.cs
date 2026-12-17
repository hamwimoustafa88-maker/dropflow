// SPDX-License-Identifier: GPL-3.0-or-later
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text.Json;
using System.Windows;
using DropFlow.Engines.Web.Tools;
using DropFlow.TestSupport;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace DropFlow.Engines.Web.Tests;

/// <summary>Runs when web/.desktop-tools exists (node web/scripts/desktop-tools.mjs); skipped visibly otherwise.</summary>
public sealed class ToolsBundleFactAttribute : FactAttribute
{
    public static string? Folder { get; } = ToolsBundle.Locate(AppContext.BaseDirectory);

    public ToolsBundleFactAttribute()
    {
        if (new WebViewFactAttribute().Skip is { } skip) Skip = skip;
        else if (Folder is null) Skip = "The offline Tools bundle is not built (cd web && npm run desktop-tools).";
    }
}

/// <summary>One UI thread and one Tools browser profile for the class; a hidden keeper view holds the browser process between tests.</summary>
public sealed class ToolsHostFixture : IDisposable
{
    public UiThread Ui { get; } = new();

    public string Profile { get; } = Path.Combine(Path.GetTempPath(), "dropflow-tools-webview-tests");

    private CoreWebView2Environment? _env;
    private Window? _keeper;

    public async Task<CoreWebView2Environment> EnvironmentAsync()
    {
        if (_env is not null) return _env;
        _env = await ToolsBrowser.CreateEnvironmentAsync(Profile);
        var view = new WebView2();
        _keeper = OffScreen(view);
        _keeper.Show();
        await view.EnsureCoreWebView2Async(_env);
        return _env;
    }

    public static Window OffScreen(object content) => new()
    {
        Width = 1100, Height = 800, Left = -32000, Top = -32000, ShowInTaskbar = false, ShowActivated = false,
        WindowStyle = WindowStyle.None, ResizeMode = ResizeMode.NoResize, Content = content,
    };

    public void Dispose()
    {
        try { Ui.Dispatcher.Invoke(() => _keeper?.Close()); } catch (TaskCanceledException) { }
        Ui.Dispose();
    }
}

public class ToolsBrowserTests(ToolsHostFixture host) : IClassFixture<ToolsHostFixture>, IDisposable
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(60);
    private readonly TempDir _dir = new();

    public void Dispose() => _dir.Dispose();

    /// <summary>A browser on the Tools rules in an off-screen window, on the UI thread.</summary>
    private sealed class Session(Window window, WebView2 view, ToolsBrowser browser)
    {
        public Window Window { get; } = window;
        public CoreWebView2 Core => view.CoreWebView2;
        public ToolsBrowser Browser { get; } = browser;
        public List<Uri> Opened { get; } = [];
        public List<string> Saved { get; } = [];
    }

    private Task<T> OnUi<T>(Func<Task<T>> work) => host.Ui.Dispatcher.InvokeAsync(work).Task.Unwrap();

    private Task<Session> OpenAsync(string bundle, string downloads) => OnUi(async () =>
    {
        var env = await host.EnvironmentAsync();
        var view = new WebView2();
        var window = ToolsHostFixture.OffScreen(view);
        window.Show();
        await view.EnsureCoreWebView2Async(env);
        var browser = ToolsBrowser.Attach(view.CoreWebView2, new ToolsBundle(bundle), new ToolsBrowserOptions { DownloadsFolder = () => downloads });
        var s = new Session(window, view, browser);
        browser.LinkOut += s.Opened.Add;
        browser.DownloadSaved += s.Saved.Add;
        return s;
    });

    private Task CloseAsync(Session s) => OnUi(() => { s.Window.Close(); return Task.FromResult(0); });

    private Task<bool> NavigateAsync(Session s, string url) => OnUi(async () =>
    {
        var done = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        void Completed(object? _, CoreWebView2NavigationCompletedEventArgs e) => done.TrySetResult(e.IsSuccess);
        s.Core.NavigationCompleted += Completed;
        try
        {
            s.Core.Navigate(url);
            return await done.Task.WaitAsync(Timeout);
        }
        finally { s.Core.NavigationCompleted -= Completed; }
    });

    /// <summary>Runs a script in the page and returns its JSON result.</summary>
    private Task<JsonElement> EvalAsync(Session s, string script) => OnUi(async () =>
        JsonDocument.Parse(await s.Core.ExecuteScriptAsync(script)).RootElement.Clone());

    /// <summary>Polls a script until it returns true (the page hydrates and loads its tool's code after the navigation completes).</summary>
    private async Task WaitForAsync(Session s, string condition, string what)
    {
        var until = DateTime.UtcNow + Timeout;
        while (DateTime.UtcNow < until)
        {
            if ((await EvalAsync(s, $"(() => {{ try {{ return !!({condition}); }} catch {{ return false; }} }})()")).ValueKind == JsonValueKind.True) return;
            await Task.Delay(150);
        }
        Assert.Fail($"timed out waiting for {what}");
    }

    /// <summary>A local listener that counts every connection: the stand-in for "a server somewhere".</summary>
    private sealed class Spy : IDisposable
    {
        private readonly TcpListener _listener = new(IPAddress.Loopback, 0);
        private int _hits;

        public Spy()
        {
            _listener.Start();
            _ = AcceptAsync();
        }

        public int Port => ((IPEndPoint)_listener.LocalEndpoint).Port;
        public int Hits => Volatile.Read(ref _hits);

        private async Task AcceptAsync()
        {
            while (true)
            {
                TcpClient client;
                try { client = await _listener.AcceptTcpClientAsync(); }
                catch (Exception ex) when (ex is ObjectDisposedException or SocketException) { return; }
                Interlocked.Increment(ref _hits);
                try
                {
                    var stream = client.GetStream();
                    var reply = "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok"u8.ToArray();
                    await stream.WriteAsync(reply);
                }
                catch (IOException) { }
                client.Dispose();
            }
        }

        public void Dispose() => _listener.Stop();
    }

    /// <summary>A two-page bundle whose script tries every way out to <paramref name="port"/>.</summary>
    private string FakeBundle(int port)
    {
        var root = _dir.Combine("bundle");
        void Write(string rel, string text)
        {
            var path = Path.Combine(root, rel);
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllText(path, text);
        }
        var leak = $"http://127.0.0.1:{port}";
        Write("tools-index.json", """{"version":1,"categories":{},"tools":[{"slug":"demo","category":"developer","en":"Demo","ar":"تجربة"}]}""");
        Write("en/tools.html", $"""
            <!doctype html><html lang="en"><head><meta charset="utf-8"><link rel="stylesheet" href="/_next/static/site.css">
            <link rel="stylesheet" href="{leak}/style.css"><script src="/_next/static/app.js"></script></head>
            <body><a id="to-demo" href="/en/tools/demo">Demo</a><a id="out" href="https://github.com/">GitHub</a><a id="site" href="/en/app">App</a>
            <img src="{leak}/img.png"><iframe src="{leak}/frame"></iframe></body></html>
            """);
        Write("_next/static/site.css", $"body{{background:url({leak}/bg.png)}}");
        Write("_next/static/app.js", $$"""
            window.appLoaded = true;
            fetch("{{leak}}/fetch").catch(() => {});
            navigator.sendBeacon && navigator.sendBeacon("{{leak}}/beacon", "x");
            try { new WebSocket("ws://127.0.0.1:{{port}}/ws"); } catch {}
            try { new EventSource("{{leak}}/sse"); } catch {}
            if (!sessionStorage.redirected) { sessionStorage.redirected = 1; setTimeout(() => { location.href = "{{leak}}/auto"; }, 200); }
            """);
        Write("en/tools/demo.html", """
            <!doctype html><html><head><meta charset="utf-8"></head><body><h1 id="demo">Demo tool</h1>
            <script>
              window.save = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["made here"], { type: "text/plain" }));
                a.download = "result.txt"; document.body.appendChild(a); a.click(); };
              window.mic = async () => { try { await navigator.mediaDevices.getUserMedia({ audio: true }); return "allowed"; } catch (e) { return e.name; } };
              window.where = () => new Promise(r => navigator.geolocation.getCurrentPosition(() => r("allowed"), e => r("denied " + e.code)));
            </script></body></html>
            """);
        return root;
    }

    [WebViewFact]
    public async Task Serves_the_bundle_offline_and_nothing_a_page_tries_reaches_the_network()
    {
        using var spy = new Spy();
        var downloads = _dir.Combine("downloads");
        Directory.CreateDirectory(downloads);
        File.WriteAllText(Path.Combine(downloads, "result.txt"), "already here");
        var s = await OpenAsync(FakeBundle(spy.Port), downloads);
        try
        {
            Assert.True(await NavigateAsync(s, ToolsBundle.PageUrl("en")));
            await WaitForAsync(s, "window.appLoaded === true", "the bundle's script");
            Assert.Equal("rgb(0, 0, 0)", (await EvalAsync(s, "getComputedStyle(document.body).color")).GetString());
            await Task.Delay(1500);   // let the page's attempts run

            // A link to another site or to a website page never loads here.
            Assert.True((await EvalAsync(s, "location.pathname")).GetString() == "/en/tools");
            await OnUi(() => { s.Core.Navigate($"http://127.0.0.1:{spy.Port}/navigated"); return Task.FromResult(0); });
            await EvalAsync(s, "document.getElementById('out').click(), 1");
            await Task.Delay(400);
            await EvalAsync(s, "document.getElementById('site').click(), 1");
            await Task.Delay(400);
            Assert.Equal("/en/tools", (await EvalAsync(s, "location.pathname")).GetString());

            // From a page that is not ours (no security policy), the request filter and the closed proxy still stop everything.
            Assert.True(await NavigateAsync(s, "about:blank"));
            await EvalAsync(s, $"fetch('http://127.0.0.1:{spy.Port}/blank').catch(() => {{}}); try {{ new WebSocket('ws://127.0.0.1:{spy.Port}/blank-ws'); }} catch {{}} 1");
            await Task.Delay(1500);
            var blocked = await OnUi(() => Task.FromResult(s.Browser.Blocked.Select(u => u.AbsoluteUri).ToList()));
            Assert.Contains($"http://127.0.0.1:{spy.Port}/blank", blocked);

            // A same-origin link works, and a download made in the page lands in Downloads under a new name.
            Assert.True(await NavigateAsync(s, ToolsBundle.PageUrl("en")));
            await WaitForAsync(s, "window.appLoaded === true", "the hub again");
            await EvalAsync(s, "document.getElementById('to-demo').click(), 1");
            await WaitForAsync(s, "document.getElementById('demo')", "the demo tool page");
            await EvalAsync(s, "save(), 1");
            var until = DateTime.UtcNow + Timeout;
            while (DateTime.UtcNow < until && await OnUi(() => Task.FromResult(s.Saved.Count)) == 0) await Task.Delay(150);
            var saved = Assert.Single(await OnUi(() => Task.FromResult(s.Saved.ToList())));
            Assert.Equal(Path.Combine(downloads, "result (2).txt"), saved);
            Assert.Equal("made here", File.ReadAllText(saved));
            Assert.Equal("already here", File.ReadAllText(Path.Combine(downloads, "result.txt")));

            // Devices: a tool page that is not a recorder gets no microphone, and no page gets the location.
            await EvalAsync(s, "mic().then(r => window.micResult = r), where().then(r => window.whereResult = r), 1");
            await WaitForAsync(s, "window.micResult && window.whereResult", "the device answers");
            Assert.NotEqual("allowed", (await EvalAsync(s, "window.micResult")).GetString());
            Assert.NotEqual("allowed", (await EvalAsync(s, "window.whereResult")).GetString());

            Assert.Equal(0, spy.Hits);
            // Links and redirects to elsewhere (even a script's) are reported to the host, which only offers them; none loaded here.
            var opened = await OnUi(() => Task.FromResult(s.Opened.Select(u => u.AbsoluteUri).ToList()));
            Assert.Contains("https://github.com/", opened);
            Assert.Contains("https://dropflow.scouthub.dev/en/app", opened);
            Assert.Contains(opened, u => u.EndsWith("/auto"));
        }
        finally
        {
            await CloseAsync(s);
        }
    }

    [WebViewFact]
    public async Task The_spy_does_see_an_ordinary_browser_so_a_zero_above_means_something()
    {
        using var spy = new Spy();
        var hits = await OnUi(async () =>
        {
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Path.GetTempPath(), "dropflow-tools-webview-control"));
            var view = new WebView2();
            var window = ToolsHostFixture.OffScreen(view);
            window.Show();
            try
            {
                await view.EnsureCoreWebView2Async(env);
                var done = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
                view.CoreWebView2.NavigationCompleted += (_, _) => done.TrySetResult();
                view.CoreWebView2.Navigate($"http://127.0.0.1:{spy.Port}/control");
                await done.Task.WaitAsync(Timeout);
                return spy.Hits;
            }
            finally { window.Close(); }
        });
        Assert.True(hits > 0);
    }

    [ToolsBundleFact]
    public async Task The_real_bundle_shows_the_hub_and_a_working_tool_in_both_languages_offline()
    {
        var downloads = _dir.Combine("downloads");
        var s = await OpenAsync(ToolsBundleFactAttribute.Folder!, downloads);
        try
        {
            var tools = new ToolsBundle(ToolsBundleFactAttribute.Folder!).Index.Tools;
            Assert.True(tools.Count >= 90, $"only {tools.Count} tools in the index");

            Assert.True(await NavigateAsync(s, ToolsBundle.PageUrl("ar")));
            await WaitForAsync(s, $"document.querySelectorAll('[data-testid^=\"utility-card-\"]').length === {tools.Count}", "every tool card");
            Assert.Equal("rtl", (await EvalAsync(s, "document.documentElement.dir")).GetString());
            Assert.Equal(0, (await EvalAsync(s, "document.querySelectorAll('header, footer').length")).GetInt32());   // no website frame
            Assert.Equal(0, (await EvalAsync(s, "document.querySelectorAll('a[href$=\"/app\"]').length")).GetInt32()); // no web-app button
            Assert.Contains("IBM Plex", (await EvalAsync(s, "getComputedStyle(document.body).fontFamily")).GetString());
            await WaitForAsync(s, "document.fonts.status === 'loaded' && [...document.fonts].some(f => f.status === 'loaded')", "the self-hosted font");

            // Card click → the tool page (client navigation or a full load: either must work offline), then the tool works.
            await EvalAsync(s, "document.querySelector('[data-testid=\"utility-card-uuid-generator\"]').click(), 1");
            await WaitForAsync(s, "location.pathname === '/ar/tools/uuid-generator' && document.querySelector('[data-testid=\"uuid-generate\"]')", "the UUID tool");
            await EvalAsync(s, "document.querySelector('[data-testid=\"uuid-generate\"]').click(), 1");
            await WaitForAsync(s, "/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(document.querySelector('[data-testid=\"uuid-output\"]').value.split('\\n')[0])", "five UUIDs");
            Assert.Equal("0", (await EvalAsync(s, "document.querySelector('[data-testid=\"net-badge\"]').dataset.foreign")).GetString());

            // English, opened directly on a tool.
            Assert.True(await NavigateAsync(s, ToolsBundle.PageUrl("en", "json-formatter")));
            await WaitForAsync(s, "document.documentElement.dir === 'ltr' && document.querySelector('textarea')", "the JSON formatter");
            Assert.Equal("en", (await EvalAsync(s, "document.documentElement.lang")).GetString());

            var (blocked, missing, served) = await OnUi(() => Task.FromResult((s.Browser.Blocked.ToList(), s.Browser.Missing.ToList(), s.Browser.Served)));
            Assert.Empty(blocked);
            Assert.True(served > 10);
            // Only Next's optional prefetch data may be missing (it falls back to loading the page): never a script, style or font.
            Assert.DoesNotContain(missing, u => u.AbsolutePath.EndsWith(".js") || u.AbsolutePath.EndsWith(".css") || u.AbsolutePath.EndsWith(".woff2"));
        }
        finally
        {
            await CloseAsync(s);
        }
    }
}
