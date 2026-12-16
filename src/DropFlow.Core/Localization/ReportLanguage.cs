// SPDX-License-Identifier: GPL-3.0-or-later
using System.Collections.Concurrent;

namespace DropFlow.Core.Localization;

/// <summary>
/// The language of reports a tool writes into a file ("name (inspection).txt", the HTML of a comparison). A tool's <c>language</c> option
/// may say "en" or "ar"; "auto" (the default) follows the app: <see cref="Current"/> is set by the app from the UI language, and stays English
/// for the command line unless the option says otherwise.
/// </summary>
public static class ReportLanguage
{
    private static volatile string _current = "en";
    private static readonly ConcurrentDictionary<string, JsonLocalizer> Cache = new();

    /// <summary>The choices of a tool's <c>language</c> option.</summary>
    public static readonly IReadOnlyList<string> Choices = ["auto", "en", "ar"];

    /// <summary>The app's language ("en" or "ar").</summary>
    public static string Current
    {
        get => _current;
        set => _current = value == "ar" ? "ar" : "en";
    }

    /// <summary>"en" or "ar" for an option value ("auto", empty or unknown values follow <see cref="Current"/>).</summary>
    public static string Resolve(string? option) => option?.Trim().ToLowerInvariant() switch
    {
        "ar" => "ar",
        "en" => "en",
        _ => Current,
    };

    /// <summary>The strings for a report in that language (cached).</summary>
    public static JsonLocalizer Strings(string? option) => Cache.GetOrAdd(Resolve(option), JsonLocalizer.Load);
}
