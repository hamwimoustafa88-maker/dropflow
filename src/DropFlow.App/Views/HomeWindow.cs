using System.Diagnostics;
using System.IO;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using DropFlow.Core.History;
using DropFlow.Core.Operations;
using DropFlow.Core.Search;

namespace DropFlow.App.Views;

/// <summary>What the Home window needs from the host.</summary>
internal sealed record HomeContext(
    HistoryStore History,
    IFileDisposer Disposer,
    Action<IReadOnlyList<string>> OpenWheel,
    Action<HistoryEntry> Retry,
    Func<string, string> OperationName,
    IReadOnlyList<SearchItem>? Tools = null,
    Action<SearchItem, IReadOnlyList<string>>? RunTool = null,
    Action<string?>? OpenUtility = null,
    int UtilityCount = 0);

/// <summary>
/// DropFlow's main window (tray → Open DropFlow, or a second launch): a drop zone that opens the wheel for the dropped files, an optional
/// list that collects files first (reorder with Alt+Up / Alt+Down, Delete removes, "Choose action" opens the wheel in that order), and the
/// recent conversions with a thumbnail and Open / Open with / Show in folder / Retry / Undo. Retry reuses the options of that run (never a
/// password: tools that need one ask again). A search box at the top (Ctrl+K or Ctrl+F) finds any tool or conversion by name in English or
/// Arabic, or by format ("dxf svg"), recently used ones first; picking one asks for the files and runs it like a wheel slice. The search
/// also finds the browser tools (no file: UUIDs, passwords, colours…), which open in the Tools window; a card opens its hub.
/// </summary>
internal sealed class HomeWindow : Window
{
    private static readonly HashSet<string> Thumbnailable = new(StringComparer.OrdinalIgnoreCase) { ".png", ".jpg", ".jpeg", ".bmp", ".gif", ".tif", ".tiff", ".ico", ".webp", ".heic", ".jxr" };

    private readonly UiKit _ui;
    private readonly HomeContext _ctx;
    private readonly StackPanel _recent = new();
    private readonly TextBox _search = new() { MinHeight = 32, Padding = new Thickness(8, 5, 8, 5) };
    private readonly CheckBox _collect;
    private readonly ListBox _collected = new() { MaxHeight = 180, Visibility = Visibility.Collapsed };
    private readonly Button _choose;
    private readonly TextBox _find = new() { MinHeight = 36, Padding = new Thickness(10, 7, 10, 7), FontSize = 15 };
    private readonly TextBlock _findHint;
    private readonly ListBox _results = new() { MaxHeight = 300, Visibility = Visibility.Collapsed, Margin = new Thickness(0, 4, 0, 0) };
    private readonly TextBlock _noResults;

    public HomeWindow(UiKit ui, HomeContext ctx)
    {
        _ui = ui;
        _ctx = ctx;
        ui.Style(this, 640, ui.Loc["home.title"]);
        SizeToContent = SizeToContent.Manual;
        Height = 720;
        ResizeMode = ResizeMode.CanResize;

        var zoneText = ui.Text(ui.Loc["home.drop"], 18, weight: FontWeights.SemiBold);
        zoneText.HorizontalAlignment = HorizontalAlignment.Center;
        var zoneHint = ui.Text(ui.Loc["home.drop.hint"], 12, muted: true);
        zoneHint.HorizontalAlignment = HorizontalAlignment.Center;
        var zone = new Border
        {
            MinHeight = 140,
            CornerRadius = new CornerRadius(20),
            BorderThickness = new Thickness(2),
            BorderBrush = ui.Theme.PanelBorder,
            Background = ui.Theme.Panel,
            AllowDrop = true,
            Child = new StackPanel { VerticalAlignment = VerticalAlignment.Center, Children = { zoneText, zoneHint } },
            Cursor = Cursors.Hand,
        };
        System.Windows.Automation.AutomationProperties.SetName(zone, ui.Loc["home.drop"]);
        zone.DragEnter += (_, e) => { e.Effects = e.Data.GetDataPresent(DataFormats.FileDrop) ? DragDropEffects.Copy : DragDropEffects.None; zone.BorderBrush = ui.Theme.Accent; e.Handled = true; };
        zone.DragOver += (_, e) => { e.Effects = e.Data.GetDataPresent(DataFormats.FileDrop) ? DragDropEffects.Copy : DragDropEffects.None; e.Handled = true; };
        zone.DragLeave += (_, _) => zone.BorderBrush = ui.Theme.PanelBorder;
        zone.Drop += (_, e) =>
        {
            zone.BorderBrush = ui.Theme.PanelBorder;
            if (e.Data.GetData(DataFormats.FileDrop) is not string[] files || files.Length == 0) return;
            if (_collect!.IsChecked == true) { foreach (var f in files) AddCollected(f); }
            else ctx.OpenWheel(files);
        };
        zone.MouseLeftButtonUp += (_, _) => PickFiles();

        _collect = new CheckBox { Content = ui.Loc["home.collect"], Foreground = ui.Theme.Text, Margin = new Thickness(0, 10, 0, 4) };
        _collect.Checked += (_, _) => _collected.Visibility = _choose!.Visibility = Visibility.Visible;
        _collect.Unchecked += (_, _) => _collected.Visibility = _choose!.Visibility = Visibility.Collapsed;
        _collected.PreviewKeyDown += OnCollectedKey;
        System.Windows.Automation.AutomationProperties.SetName(_collected, ui.Loc["home.collect"]);
        _choose = ui.Primary(ui.Loc["home.choose"]);
        _choose.Visibility = Visibility.Collapsed;
        _choose.HorizontalAlignment = HorizontalAlignment.Left;
        _choose.Margin = new Thickness(0, 6, 0, 0);
        _choose.Click += (_, _) =>
        {
            var files = _collected.Items.OfType<ListBoxItem>().Select(i => (string)i.Tag).ToList();
            if (files.Count == 0) return;
            ctx.OpenWheel(files);
            _collected.Items.Clear();
        };

        System.Windows.Automation.AutomationProperties.SetName(_search, ui.Loc["home.search"]);
        _search.TextChanged += (_, _) => Rebuild();

        // ---- search (Ctrl+K / Ctrl+F)
        _findHint = ui.Text(ui.Loc["home.find.hint"], 15, muted: true, wrap: false);
        _findHint.IsHitTestVisible = false;
        _findHint.Margin = new Thickness(12, 0, 12, 0);
        _findHint.VerticalAlignment = VerticalAlignment.Center;
        System.Windows.Automation.AutomationProperties.SetName(_find, ui.Loc["home.find"]);
        System.Windows.Automation.AutomationProperties.SetHelpText(_find, ui.Loc["home.find.hint"]);
        System.Windows.Automation.AutomationProperties.SetName(_results, ui.Loc["home.find.results"]);
        _noResults = ui.Text(ui.Loc["home.find.none"], 13, muted: true);
        _noResults.Visibility = Visibility.Collapsed;
        _noResults.Margin = new Thickness(4, 6, 4, 0);
        _find.TextChanged += (_, _) => RefreshResults();
        _find.GotKeyboardFocus += (_, _) => RefreshResults();
        _find.PreviewKeyDown += OnFindKey;
        _results.PreviewKeyDown += OnResultsKey;
        _results.MouseLeftButtonUp += (_, e) => { if (ItemAt(e.OriginalSource) is { } item) Pick(item); };
        var findBox = new Grid { Children = { _find, _findHint } };
        // Theme colours for the list (the stock ListBox is white with a pale selection, unreadable in dark mode).
        _results.Background = ui.Theme.Panel;
        _results.BorderBrush = ui.Theme.PanelBorder;
        _results.Foreground = ui.Theme.Text;
        _results.Padding = new Thickness(4);
        _results.SelectionChanged += (_, _) =>
        {
            foreach (var li in _results.Items.OfType<ListBoxItem>()) li.Background = li.IsSelected ? ui.Theme.WedgeHover : Brushes.Transparent;
        };

        var root = new StackPanel { Margin = new Thickness(22, 16, 22, 18) };
        if (ctx.Tools is { Count: > 0 })
        {
            root.Children.Add(findBox);
            root.Children.Add(_results);
            root.Children.Add(_noResults);
            root.Children.Add(new Border { Height = 12 });
        }
        root.Children.Add(zone);
        root.Children.Add(_collect);
        root.Children.Add(_collected);
        root.Children.Add(_choose);
        if (ctx.OpenUtility is { } openUtility) root.Children.Add(ToolsCard(openUtility));
        root.Children.Add(ui.SectionTitle(ui.Loc["home.recent"]));
        root.Children.Add(new DockPanel { Margin = new Thickness(0, 0, 0, 8), Children = { _search } });
        root.Children.Add(_recent);
        Content = new ScrollViewer { VerticalScrollBarVisibility = ScrollBarVisibility.Auto, Content = root };
        Activated += (_, _) => Rebuild();
        PreviewKeyDown += (_, e) =>
        {
            if (Keyboard.Modifiers == ModifierKeys.Control && e.Key is Key.K or Key.F && ctx.Tools is { Count: > 0 })
            {
                _find.Focus();
                _find.SelectAll();
                e.Handled = true;
            }
        };
        Rebuild();
    }

    /// <summary>"Tools that need no file": opens the Tools window on its hub.</summary>
    private Border ToolsCard(Action<string?> open)
    {
        var ui = _ui;
        var button = ui.Primary(_ctx.UtilityCount > 0 ? $"{ui.Loc["home.tools.open"]} ({_ctx.UtilityCount})" : ui.Loc["home.tools.open"]);
        button.HorizontalAlignment = HorizontalAlignment.Left;
        button.Margin = new Thickness(0, 6, 0, 0);
        button.Click += (_, _) => open(null);
        System.Windows.Automation.AutomationProperties.SetName(button, ui.Loc["home.tools.open"]);
        var card = ui.Card(new StackPanel
        {
            Children = { ui.Text(ui.Loc["home.tools.title"], 15, weight: FontWeights.SemiBold), ui.Text(ui.Loc["home.tools.lead"], 12, muted: true), button },
        }, 14);
        card.Margin = new Thickness(0, 14, 0, 4);
        return card;
    }

    // ------------------------------------------------------------------------------------------------------------------ search

    /// <summary>Types into the search box (snapshots and tests).</summary>
    internal void Search(string query)
    {
        _find.Text = query;
        RefreshResults();
    }

    internal IReadOnlyList<SearchItem> Results => _results.Items.OfType<ListBoxItem>().Select(i => (SearchItem)i.Tag).ToList();

    private IReadOnlyList<string> RecentOperations() =>
        ToolSearch.Recent(_ctx.History.Entries.OrderByDescending(e => e.Time).Where(e => e.Success).Select(e => e.Operation));

    private void RefreshResults()
    {
        _findHint.Visibility = _find.Text.Length == 0 ? Visibility.Visible : Visibility.Collapsed;
        _results.Items.Clear();
        if (_ctx.Tools is not { Count: > 0 } tools) return;
        var query = _find.Text.Trim();
        var recent = RecentOperations();
        var found = ToolSearch.Find(tools, query, recent, 40);
        foreach (var item in found) _results.Items.Add(ResultRow(item, recent.Contains(item.Operation)));
        if (_results.Items.Count > 0) _results.SelectedIndex = 0;
        _results.Visibility = _results.Items.Count > 0 ? Visibility.Visible : Visibility.Collapsed;
        _noResults.Visibility = query.Length > 0 && _results.Items.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
    }

    private ListBoxItem ResultRow(SearchItem item, bool recent)
    {
        var ui = _ui;
        var formats = item.IsUtility ? ui.Loc["home.find.utility"]
            : item.Formats.Count == 0 ? ui.Loc["home.find.anyFile"]
            : string.Join(", ", item.Formats.Take(8).Select(f => f.ToUpperInvariant())) + (item.Formats.Count > 8 ? " …" : "");
        var name = ui.Text(item.Name(ui.Loc.Language), 14, weight: FontWeights.SemiBold, wrap: false);
        var detail = ui.Text(recent ? $"{ui.Loc["home.find.recent"]} · {formats}" : formats, 12, muted: true, wrap: false);
        var badge = new Border
        {
            Width = 34, Height = 34, CornerRadius = new CornerRadius(9), Margin = new Thickness(0, 0, 10, 0),
            Background = item.IsConversion ? ui.Theme.Accent : ui.Theme.Wedge,
            Child = new TextBlock
            {
                Text = item.IsConversion ? "⇄" : item.IsUtility ? "◆" : "⚙", FontSize = 15, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center,
                Foreground = item.IsConversion ? ui.Theme.TextOnAccent : ui.Theme.Text,
            },
        };
        var row = new DockPanel();
        DockPanel.SetDock(badge, Dock.Left);
        row.Children.Add(badge);
        row.Children.Add(new StackPanel { VerticalAlignment = VerticalAlignment.Center, Children = { name, detail } });
        var li = new ListBoxItem { Tag = item, Content = row, Padding = new Thickness(8, 6, 8, 6), Template = RowTemplate, Background = Brushes.Transparent };
        System.Windows.Automation.AutomationProperties.SetName(li, $"{item.Name(ui.Loc.Language)}, {formats}");
        return li;
    }

    /// <summary>A plain rounded row: the selection colour comes from the theme (set on SelectionChanged), not from Windows.</summary>
    private static readonly ControlTemplate RowTemplate = (ControlTemplate)System.Windows.Markup.XamlReader.Parse(
        "<ControlTemplate xmlns=\"http://schemas.microsoft.com/winfx/2006/xaml/presentation\" TargetType=\"ListBoxItem\">" +
        "<Border Background=\"{TemplateBinding Background}\" CornerRadius=\"10\" Padding=\"{TemplateBinding Padding}\"><ContentPresenter/></Border>" +
        "</ControlTemplate>");

    private static SearchItem? ItemAt(object source)
    {
        for (var d = source as DependencyObject; d is not null; d = VisualTreeHelper.GetParent(d))
            if (d is ListBoxItem { Tag: SearchItem item }) return item;
        return null;
    }

    private void OnFindKey(object sender, KeyEventArgs e)
    {
        switch (e.Key)
        {
            case Key.Down when _results.Items.Count > 0:
                _results.SelectedIndex = Math.Min(_results.Items.Count - 1, _results.SelectedIndex + 1);
                (_results.ItemContainerGenerator.ContainerFromIndex(_results.SelectedIndex) as ListBoxItem)?.Focus();
                e.Handled = true;
                break;
            case Key.Enter when (_results.SelectedItem ?? _results.Items.OfType<object>().FirstOrDefault()) is ListBoxItem { Tag: SearchItem item }:
                Pick(item);
                e.Handled = true;
                break;
            case Key.Escape when _find.Text.Length > 0:
                _find.Clear();
                e.Handled = true;
                break;
        }
    }

    private void OnResultsKey(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Enter && _results.SelectedItem is ListBoxItem { Tag: SearchItem item })
        {
            Pick(item);
            e.Handled = true;
        }
        else if (e.Key == Key.Up && _results.SelectedIndex <= 0)
        {
            _find.Focus();
            e.Handled = true;
        }
        else if (e.Key == Key.Escape)
        {
            _find.Focus();
            e.Handled = true;
        }
    }

    /// <summary>Picks a search result as a click would (tests).</summary>
    internal void PickForTest(SearchItem item) => Pick(item);

    /// <summary>Asks for the files the picked tool takes, then runs it through the normal runner.</summary>
    private void Pick(SearchItem item)
    {
        if (item.IsUtility)
        {
            _ctx.OpenUtility?.Invoke(item.UtilitySlug);
            return;
        }
        if (_ctx.RunTool is null) return;
        var name = item.Name(_ui.Loc.Language);
        var dialog = new Microsoft.Win32.OpenFileDialog { Multiselect = true, Title = name };
        dialog.Filter = item.Formats.Count == 0
            ? $"{_ui.Loc["home.find.anyFile"]}|*.*"
            : $"{name}|{string.Join(";", item.Formats.Select(f => "*." + f))}|{_ui.Loc["home.find.anyFile"]}|*.*";
        if (dialog.ShowDialog(this) != true || dialog.FileNames.Length == 0) return;
        _ctx.RunTool(item, dialog.FileNames);
    }


    private void PickFiles()
    {
        var dialog = new Microsoft.Win32.OpenFileDialog { Multiselect = true };
        if (dialog.ShowDialog(this) != true) return;
        if (_collect.IsChecked == true) foreach (var f in dialog.FileNames) AddCollected(f);
        else _ctx.OpenWheel(dialog.FileNames);
    }

    private void AddCollected(string file)
    {
        if (_collected.Items.OfType<ListBoxItem>().Any(i => string.Equals((string)i.Tag, file, StringComparison.OrdinalIgnoreCase))) return;
        _collected.Items.Add(new ListBoxItem { Tag = file, Content = Path.GetFileName(file), ToolTip = file, Padding = new Thickness(8, 4, 8, 4) });
    }

    private void OnCollectedKey(object sender, KeyEventArgs e)
    {
        if (_collected.SelectedItem is not ListBoxItem item) return;
        var key = e.Key == Key.System ? e.SystemKey : e.Key;
        var i = _collected.Items.IndexOf(item);
        if (key == Key.Delete)
        {
            _collected.Items.Remove(item);
            e.Handled = true;
        }
        else if (Keyboard.Modifiers.HasFlag(ModifierKeys.Alt) && key is Key.Up or Key.Down)
        {
            var to = Math.Clamp(i + (key == Key.Up ? -1 : 1), 0, _collected.Items.Count - 1);
            _collected.Items.RemoveAt(i);
            _collected.Items.Insert(to, item);
            _collected.SelectedItem = item;
            item.Focus();
            e.Handled = true;
        }
    }

    private void Rebuild()
    {
        _recent.Children.Clear();
        var query = _search.Text.Trim();
        var entries = _ctx.History.Entries
            .Where(e => query.Length == 0 || e.Inputs.Concat(e.Outputs).Any(p => Path.GetFileName(p).Contains(query, StringComparison.CurrentCultureIgnoreCase)))
            .Take(100)
            .ToList();
        if (entries.Count == 0)
        {
            _recent.Children.Add(_ui.Text(_ui.Loc["history.empty"], muted: true));
            return;
        }
        foreach (var e in entries) _recent.Children.Add(Card(e));
    }

    private Border Card(HistoryEntry e)
    {
        var ui = _ui;
        var output = e.Outputs.FirstOrDefault(p => File.Exists(p));
        var thumb = new Border { Width = 64, Height = 64, CornerRadius = new CornerRadius(12), Background = ui.Theme.Wedge, Margin = new Thickness(0, 0, 12, 0), ClipToBounds = true };
        var badge = ui.Text(Path.GetExtension(output ?? e.Inputs.FirstOrDefault() ?? "").TrimStart('.').ToUpperInvariant(), 12, weight: FontWeights.Bold, wrap: false);
        badge.HorizontalAlignment = HorizontalAlignment.Center;
        badge.VerticalAlignment = VerticalAlignment.Center;
        thumb.Child = badge;
        if (output is not null && Thumbnailable.Contains(Path.GetExtension(output))) _ = LoadThumbnailAsync(thumb, output);

        var name = e.Inputs.Count > 0 ? Path.GetFileName(e.Inputs[0]) + (e.Inputs.Count > 1 ? $" +{e.Inputs.Count - 1}" : "") : "";
        var status = e.Undone ? ui.Loc["history.undone"] : e.Success ? _ctx.OperationName(e.Operation) : $"{ui.Loc["history.failed"]}: {e.Error}";
        var text = new StackPanel { VerticalAlignment = VerticalAlignment.Center };
        text.Children.Add(ui.Text(name, 14, weight: FontWeights.SemiBold, wrap: false));
        text.Children.Add(ui.Text($"{status} · {e.Time.LocalDateTime:g}", 12, muted: true, wrap: false));

        var buttons = new WrapPanel { Margin = new Thickness(0, 6, 0, 0) };
        Button Add(string key, Action run, string? accessibleName = null)
        {
            var b = ui.Secondary(ui.Loc[key]);
            b.Margin = new Thickness(0, 0, 8, 4);
            b.Click += (_, _) => run();
            System.Windows.Automation.AutomationProperties.SetName(b, $"{ui.Loc[key]} {accessibleName ?? name}");
            buttons.Children.Add(b);
            return b;
        }
        if (output is not null && !e.Undone)
        {
            Add("home.open", () => Start(output));
            Add("home.openWith", () => Start("rundll32.exe", $"shell32.dll,OpenAs_RunDLL {output}"));
            Add("history.open", () => Explorer.Reveal(output));
        }
        if (e.Inputs.Count > 0 && e.Inputs.All(p => File.Exists(p) || Directory.Exists(p))) Add("home.retry", () => _ctx.Retry(e));
        if (e.Success && e.Outputs.Count > 0 && !e.Undone) Add("history.undo", () => { _ctx.History.Undo(e.Id, _ctx.Disposer); Rebuild(); });
        text.Children.Add(buttons);

        var row = new DockPanel();
        DockPanel.SetDock(thumb, Dock.Left);
        row.Children.Add(thumb);
        row.Children.Add(text);
        var card = ui.Card(row, 12);
        card.Margin = new Thickness(0, 0, 0, 8);
        return card;
    }

    private static void Start(string file, string? args = null)
    {
        try { Process.Start(new ProcessStartInfo(file, args ?? "") { UseShellExecute = args is null }); }
        catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or InvalidOperationException or FileNotFoundException) { /* nothing to open with */ }
    }

    /// <summary>Decodes a small preview off the UI thread (frozen, so it can cross threads); an unreadable file keeps its extension badge.</summary>
    private static async Task LoadThumbnailAsync(Border target, string path)
    {
        var image = await Task.Run(() =>
        {
            try
            {
                var b = new BitmapImage();
                b.BeginInit();
                b.UriSource = new Uri(path);
                b.DecodePixelWidth = 128;
                b.CacheOption = BitmapCacheOption.OnLoad;
                b.CreateOptions = BitmapCreateOptions.IgnoreColorProfile;
                b.EndInit();
                b.Freeze();
                return (ImageSource?)b;
            }
            catch (Exception ex) when (ex is NotSupportedException or IOException or UnauthorizedAccessException or ArgumentException or InvalidOperationException or System.Runtime.InteropServices.COMException)
            {
                return null;
            }
        });
        if (image is not null) target.Child = new Image { Source = image, Stretch = Stretch.UniformToFill };
    }
}
