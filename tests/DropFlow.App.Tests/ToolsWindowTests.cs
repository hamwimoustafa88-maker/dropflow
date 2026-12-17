// SPDX-License-Identifier: GPL-3.0-or-later
using System.IO;
using DropFlow.App.Views;
using DropFlow.Core.History;
using DropFlow.Core.Localization;
using DropFlow.Core.Search;
using DropFlow.Overlay;

namespace DropFlow.App.Tests;

public class ToolsWindowTests
{
    [Theory]
    [InlineData("en", "The tools are not part of this build.")]
    [InlineData("ar", "الأدوات ليست ضمن هذه النسخة.")]
    public void Without_the_bundle_the_window_explains_how_to_build_it(string language, string message)
    {
        var (shown, opened) = Sta.Run(() =>
        {
            var window = new ToolsWindow(new UiKit(WheelTheme.Light, JsonLocalizer.Load(language)), new ToolsContext(null, Path.GetTempPath()));
            var task = window.OpenAsync("uuid-generator");
            return (window.Message, task.IsCompleted && !task.Result);
        });
        Assert.Equal(message, shown);
        Assert.True(opened);
    }

    [Fact]
    public void Picking_a_browser_tool_in_the_home_search_opens_the_tools_window_on_it()
    {
        var index = UtilityIndex.Parse("""{"version":1,"categories":{},"tools":[{"slug":"password-generator","category":"security","en":"Password generator","ar":"مولّد كلمات المرور"}]}""");
        var opened = Sta.Run(() =>
        {
            string? got = "none";
            var store = new HistoryStore(Path.Combine(Path.GetTempPath(), "dropflow-home-tools-" + Guid.NewGuid().ToString("N") + ".json"));
            var home = new HomeWindow(new UiKit(WheelTheme.Light, JsonLocalizer.Load("en")),
                new HomeContext(store, new DropFlow.App.Services.RecycleBinDisposer(), _ => { }, _ => { }, op => op, ToolSearch.Utilities(index), (_, _) => { }, slug => got = slug, 1));
            home.Search("password");
            var item = Assert.Single(home.Results);
            home.PickForTest(item);
            return got;
        });
        Assert.Equal("password-generator", opened);
    }
}
