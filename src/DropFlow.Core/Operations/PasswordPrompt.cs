// SPDX-License-Identifier: GPL-3.0-or-later
namespace DropFlow.Core.Operations;

/// <summary>
/// Archives that turn out to be encrypted: the converter fails with one of these notes, the app (or the CLI) asks for the password and runs
/// the same job again with the option <see cref="Key"/>. The password lives only in that job: history and presets never keep it
/// (<see cref="IsSecretKey"/>).
/// </summary>
public static class PasswordPrompt
{
    public const string Key = "password";
    public const string NeededKey = "note.arc.needsPassword";
    public const string WrongKey = "note.arc.wrongPassword";

    /// <summary>The single field the app shows when it asks.</summary>
    public static readonly ToolOption Option = new(Key, ToolOptionKind.Password, Required: true);

    /// <summary>True when <paramref name="error"/> says the job needs a (different) password.</summary>
    public static bool Wants(string? error) =>
        error is not null && (error.StartsWith(NeededKey, StringComparison.Ordinal) || error.StartsWith(WrongKey, StringComparison.Ordinal));

    /// <summary>True for a wrong password (as opposed to none given).</summary>
    public static bool WasWrong(string? error) => error?.StartsWith(WrongKey, StringComparison.Ordinal) == true;

    /// <summary>Option names that hold a secret whatever a tool declares ("password", "passwordConfirm", "pdfPassword"...).</summary>
    public static bool IsSecretKey(string key) => key.Contains("password", StringComparison.OrdinalIgnoreCase);
}

/// <summary>A rough password strength for the hint under a password box: 0 very weak … 4 strong. Not a guarantee, only guidance.</summary>
public static class PasswordStrength
{
    private static readonly HashSet<string> Common = new(StringComparer.OrdinalIgnoreCase)
    {
        "password", "123456", "12345678", "123456789", "1234567890", "qwerty", "azerty", "111111", "000000", "abc123", "iloveyou",
        "admin", "welcome", "letmein", "monkey", "dragon", "football", "password1", "qwerty123", "1q2w3e4r", "passw0rd",
    };

    public static int Rate(string? password)
    {
        if (string.IsNullOrEmpty(password)) return 0;
        if (Common.Contains(password) || password.Distinct().Count() <= 2) return 0;
        var classes = 0;
        if (password.Any(char.IsLower)) classes++;
        if (password.Any(char.IsUpper)) classes++;
        if (password.Any(char.IsDigit)) classes++;
        if (password.Any(c => !char.IsLetterOrDigit(c))) classes++;
        // letters without case (Arabic) count as their own class
        if (password.Any(c => char.IsLetter(c) && !char.IsLower(c) && !char.IsUpper(c))) classes++;
        var length = password.Length;
        if (length < 6) return 0;
        if (length < 8) return 1;
        if (length < 12) return classes >= 3 ? 3 : classes >= 2 ? 2 : 1;
        if (length < 16) return classes >= 2 ? 4 : 3;
        return 4;
    }
}
