// SPDX-License-Identifier: GPL-3.0-or-later
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using DropFlow.App.Services;
using DropFlow.Engines.Web.Tools;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace DropFlow.App.Views;

/// <summary>What the Tools window needs from the host.</summary>
/// <param name="BundleFolder">The offline bundle (<see cref="ToolsBundle.Locate"/>), or null when this build has none.</param>
/// <param name="UserDataFolder">The Tools browser's own profile folder.</param>
internal sealed record ToolsContext(string? BundleFolder, string UserDataFolder);

/// <summary>
/// The website's browser tools (the utilities: generators, calculators, colour and text tools…), offline inside the app: the static
/// bundle web/scripts/desktop-tools.mjs builds, shown in WebView2 under rules that keep everything on this PC (<see cref="ToolsBrowser"/>).
/// Opens on the hub or on one tool, in the app's language and light/dark theme. A bar at the top reports saved downloads ("Show in
/// folder") and links to other sites, which open in the user's browser only when the user presses "Open in browser" here.
/// Without the bundle (a developer build) or without the WebView2 runtime, the window says so instead.
/// </summary>
internal sealed class ToolsWindow : Window
{
    private readonly UiKit _ui;
    private readonly ToolsContext _ctx;
    private readonly WebView2 _view = new();
    private readonly Grid _root = new();
    private readonly Border _bar;
    private readonly TextBlock _barText;
    private readonly Button _barAction;
    private Action? _barRun;
    private ToolsBrowser? _browser;
    private Task<bool>? _init;
    private string? _pending;

    public ToolsWindow(UiKit ui, ToolsContext ctx)
    {
        _ui = ui;
        _ctx = ctx;
        ui.Style(this, 1180, ui.Loc["tools.title"]);
        SizeToContent = SizeToContent.Manual;
        Height = 860;
        MinWidth = 420;
        MinHeight = 360;
        ResizeMode = ResizeMode.CanResize;

        _barText = ui.Text("", 13, wrap: false);
        _barText.VerticalAlignment = VerticalAlignment.Center;
        _barText.TextTrimming = TextTrimming.CharacterEllipsis;
        _barText.Margin = new Thickness(0);
        _barAction = ui.Secondary("");
        _barAction.Margin = new Thickness(10, 0, 0, 0);
        _barAction.Click += (_, _) => { _barRun?.Invoke(); HideBar(); };
        var close = ui.Secondary("×");
        close.MinWidth = 34;
        close.Margin = new Thickness(6, 0, 0, 0);
        System.Windows.Automation.AutomationProperties.SetName(close, ui.Loc["dialog.close"]);
        close.Click += (_, _) => HideBar();
        var barRow = new DockPanel { LastChildFill = true };
        DockPanel.SetDock(close, Dock.Right);
        DockPanel.SetDock(_barAction, Dock.Right);
        barRow.Children.Add(close);
        barRow.Children.Add(_barAction);
        barRow.Children.Add(_barText);
        _bar = new Border
        {
            Background = ui.Theme.Panel, BorderBrush = ui.Theme.PanelBorder, BorderThickness = new Thickness(0, 0, 0, 1),
            Padding = new Thickness(14, 8, 10, 8), Child = barRow, Visibility = Visibility.Collapsed,
        };
        System.Windows.Automation.AutomationProperties.SetLiveSetting(_barText, System.Windows.Automation.AutomationLiveSetting.Polite);

        _root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        _root.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });
        Grid.SetRow(_bar, 0);
        _root.Children.Add(_bar);
        Content = _root;

        if (ctx.BundleFolder is null) ShowMessage(ui.Loc["tools.missing"], ui.Loc["tools.missing.dev"]);
        else
        {
            // The page background before the first paint, so opening the window never flashes white in dark mode.
            if (ui.Theme.Hub is SolidColorBrush hub)
                _view.DefaultBackgroundColor = System.Drawing.Color.FromArgb(hub.Color.A, hub.Color.R, hub.Color.G, hub.Color.B);
            // The web pages set their own direction (ar: RTL); the control itself is laid out left to right.
            _view.FlowDirection = FlowDirection.LeftToRight;
            Grid.SetRow(_view, 1);
            _root.Children.Add(_view);
        }
        Closed += (_, _) => _view.Dispose();
    }

    /// <summary>The Tools browser once it runs (tests and snapshots).</summary>
    internal ToolsBrowser? Browser => _browser;

    internal CoreWebView2? Core => _browser is null ? null : _view.CoreWebView2;

    /// <summary>Shows the hub (<paramref name="slug"/> null) or one tool. Safe to call before the window is shown.</summary>
    public async Task<bool> OpenAsync(string? slug)
    {
        if (_ctx.BundleFolder is null) return false;
        _pending = ToolsBundle.PageUrl(_ui.Loc.Language, slug);
        if (!await (_init ??= InitAsync())) return false;
        if (_pending is { } url)
        {
            _pending = null;
            _view.CoreWebView2.Navigate(url);
        }
        return true;
    }

    private async Task<bool> InitAsync()
    {
        try
        {
            var env = await ToolsBrowser.CreateEnvironmentAsync(_ctx.UserDataFolder);
            await _view.EnsureCoreWebView2Async(env);
            var browser = ToolsBrowser.Attach(_view.CoreWebView2, new ToolsBundle(_ctx.BundleFolder!), new ToolsBrowserOptions
            {
                DownloadsFolder = DownloadsFolder,
                Dark = _ui.Theme.IsDark,
                DevTools = Debugger.IsAttached,
            });
            browser.DownloadSaved += path => Dispatcher.BeginInvoke(() =>
                ShowBar(_ui.Loc.Format("tools.saved", Path.GetFileName(path)), _ui.Loc["tools.showInFolder"], () => Explorer.Reveal(path)));
            browser.LinkOut += uri => Dispatcher.BeginInvoke(() => OfferLink(uri));
            browser.RequestBlocked += uri => FileLog.Info($"tools: blocked a request to {uri.Scheme}://{uri.Host}");
            _browser = browser;
            return true;
        }
        catch (WebView2RuntimeNotFoundException)
        {
            ShowMessage(_ui.Loc["tools.noRuntime"], null);
        }
        catch (Exception ex) when (ex is COMException or InvalidOperationException or IOException or UnauthorizedAccessException or ArgumentException)
        {
            FileLog.Error("tools window", ex);
            ShowMessage(_ui.Loc.Format("tools.failed", ex.Message), null);
        }
        return false;
    }

    /// <summary>
    /// A page wanted another site (or a website page that is not a tool). Nothing was loaded; the address is offered with a button, and
    /// opens in the user's browser only when that button is pressed.
    /// </summary>
    private void OfferLink(Uri uri)
    {
        if (uri.Scheme is not ("https" or "http")) return;
        ShowBar(uri.Host + uri.AbsolutePath.TrimEnd('/'), _ui.Loc["tools.openInBrowser"], () =>
        {
            try { Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true }); }
            catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or InvalidOperationException) { FileLog.Error("tools: open link", ex); }
        });
    }

    private void ShowBar(string text, string action, Action run)
    {
        _barText.Text = text;
        _barText.ToolTip = text;
        _barAction.Content = action;
        System.Windows.Automation.AutomationProperties.SetName(_barAction, $"{action}: {text}");
        _barRun = run;
        _bar.Visibility = Visibility.Visible;
    }

    private void HideBar()
    {
        _bar.Visibility = Visibility.Collapsed;
        _barRun = null;
    }

    private void ShowMessage(string title, string? detail)
    {
        if (_root.Children.Contains(_view)) _root.Children.Remove(_view);
        var panel = new StackPanel { MaxWidth = 560, VerticalAlignment = VerticalAlignment.Center, HorizontalAlignment = HorizontalAlignment.Center, Margin = new Thickness(24) };
        panel.Children.Add(_ui.Text(title, 18, weight: FontWeights.SemiBold));
        if (detail is not null)
        {
            var box = new TextBox
            {
                Text = detail, IsReadOnly = true, TextWrapping = TextWrapping.Wrap, BorderThickness = new Thickness(0),
                Background = Brushes.Transparent, Foreground = _ui.Theme.TextMuted, FontSize = 13, Margin = new Thickness(0, 6, 0, 0),
            };
            panel.Children.Add(box);
        }
        panel.Tag = "tools-message";
        Grid.SetRow(panel, 1);
        _root.Children.Add(panel);
    }

    /// <summary>The text of the message shown instead of the tools, if any (tests).</summary>
    internal string? Message => _root.Children.OfType<StackPanel>().FirstOrDefault(p => Equals(p.Tag, "tools-message"))?.Children.OfType<TextBlock>().FirstOrDefault()?.Text;

    /// <summary>Saves what the browser shows as a PNG (snapshot mode: WPF cannot render a WebView2 into a bitmap itself).</summary>
    internal async Task<bool> CapturePngAsync(string path)
    {
        if (Core is not { } core) return false;
        await using var file = File.Create(path);
        await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, file);
        return true;
    }

    /// <summary>The user's Downloads folder (the shell's known folder, which the user may have moved), or %USERPROFILE%\Downloads.</summary>
    internal static string DownloadsFolder()
    {
        var downloads = new Guid("374DE290-123F-4565-9164-39C4925E467B");
        if (SHGetKnownFolderPath(downloads, 0, IntPtr.Zero, out var path) == 0 && !string.IsNullOrEmpty(path)) return path;
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    private static extern int SHGetKnownFolderPath([MarshalAs(UnmanagedType.LPStruct)] Guid rfid, uint flags, IntPtr token, out string path);
}
