// SPDX-License-Identifier: GPL-3.0-or-later
using DropFlow.Core.Automation;
using DropFlow.Core.History;
using DropFlow.Core.Operations;

namespace DropFlow.Core.Tests;

public class PasswordTests
{
    [Theory]
    [InlineData("", 0)]
    [InlineData("password", 0)]
    [InlineData("aaaaaaaaaaaaaaaa", 0)]
    [InlineData("abc12", 0)]
    [InlineData("abcdef1", 1)]
    [InlineData("abcdefgh", 1)]
    [InlineData("abcdefg1", 2)]
    [InlineData("Abcdefg1!", 3)]
    [InlineData("correct horse battery", 4)]
    [InlineData("كلمة سر قوية 2026!", 4)]
    public void Strength_is_a_rough_guide(string password, int expected) => Assert.Equal(expected, PasswordStrength.Rate(password));

    [Fact]
    public void Needs_and_wrong_password_notes_are_recognised()
    {
        Assert.True(PasswordPrompt.Wants("note.arc.needsPassword|a.7z"));
        Assert.True(PasswordPrompt.Wants("note.arc.wrongPassword|a.7z"));
        Assert.True(PasswordPrompt.WasWrong("note.arc.wrongPassword|a.7z"));
        Assert.False(PasswordPrompt.WasWrong("note.arc.needsPassword|a.7z"));
        Assert.False(PasswordPrompt.Wants("The archive could not be processed: password"));
        Assert.False(PasswordPrompt.Wants(null));
    }

    [Fact]
    public void History_and_presets_never_keep_a_password_even_one_the_tool_did_not_declare()
    {
        var values = new Dictionary<string, object?> { ["password"] = "s3cret", ["passwordConfirm"] = "s3cret", ["level"] = 5, ["pdfPassword"] = "x" };
        var kept = HistoryEntry.SafeOptions([], values)!;
        Assert.Equal(["level"], kept.Keys);

        var preset = PresetBook.FromOptions("arc.zip", [], values, "Mine", DropFlow.Core.Catalog.ToolCatalog.LoadEmbedded(), []);
        Assert.Equal(["level"], preset.Steps[0].Options!.Keys);
    }
}
