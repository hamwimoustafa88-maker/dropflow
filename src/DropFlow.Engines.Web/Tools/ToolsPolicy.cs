// SPDX-License-Identifier: GPL-3.0-or-later
namespace DropFlow.Engines.Web.Tools;

/// <summary>A device or private data a page can ask the browser for.</summary>
public enum ToolsDevice
{
    Microphone,
    Camera,
    Screen,
    Location,
    ClipboardRead,
    Other,
}

/// <summary>
/// Which tool page may use which device, as on the website (next.config.ts DEVICE_PAGES): the audio recorder the microphone, the screen
/// recorder the screen and the microphone, the webcam snapshot the camera, and only when the user pressed the tool's button (the request
/// came from a click). Location is never given: the prayer-times tool works from its list of cities, and Windows' location service could
/// ask a server where the PC is. Copying works without any permission; reading the clipboard is never needed.
/// </summary>
public static class ToolsPolicy
{
    private static readonly IReadOnlyDictionary<ToolsDevice, string[]> Pages = new Dictionary<ToolsDevice, string[]>
    {
        [ToolsDevice.Microphone] = ["audio-recorder", "screen-recorder"],
        [ToolsDevice.Camera] = ["webcam-snapshot"],
        [ToolsDevice.Screen] = ["screen-recorder"],
    };

    /// <summary>The tools that use a device at all.</summary>
    public static IReadOnlySet<string> DevicePages { get; } = Pages.Values.SelectMany(p => p).ToHashSet();

    public static bool Allows(ToolsDevice device, Uri page, bool userInitiated) =>
        userInitiated && ToolsBundle.SlugOf(page) is { } slug && Pages.TryGetValue(device, out var pages) && pages.Contains(slug);
}
