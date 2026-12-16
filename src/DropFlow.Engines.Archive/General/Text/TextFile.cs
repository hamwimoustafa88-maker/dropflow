// SPDX-License-Identifier: GPL-3.0-or-later
using System.Text;
using DropFlow.Engines.Archive.General.Inspect;

namespace DropFlow.Engines.Archive.General.Text;

/// <summary>A decoded text file: its characters and how its bytes were encoded.</summary>
public sealed record DecodedText(string Text, TextEncodingInfo Encoding);

/// <summary>
/// Reads text files the way the inspection names them (<see cref="TextSniffer"/>): byte-order marks, UTF-16 without a mark, UTF-8, and for older
/// single-byte files Windows-1256 (Arabic) or Windows-1252. Returns null for bytes that are not text.
/// </summary>
public static class TextFile
{
    static TextFile() => System.Text.Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);

    public static DecodedText? Decode(byte[] bytes)
    {
        if (bytes.Length == 0) return new DecodedText("", new TextEncodingInfo("UTF-8", false, false));
        var info = TextSniffer.Detect(bytes, truncated: false);
        if (info is null) return null;
        var body = bytes.AsSpan(info.BomLength);
        var encoding = info.Name switch
        {
            "UTF-16 LE" => (System.Text.Encoding)new UnicodeEncoding(false, false),
            "UTF-16 BE" => new UnicodeEncoding(true, false),
            "UTF-32 LE" => new UTF32Encoding(false, false),
            "UTF-32 BE" => new UTF32Encoding(true, false),
            "Windows-1256" => System.Text.Encoding.GetEncoding(1256),
            "Windows-1252" => System.Text.Encoding.GetEncoding(1252),
            _ => new UTF8Encoding(false),
        };
        return new DecodedText(encoding.GetString(body), info);
    }

    /// <summary>
    /// The lines of a text (split at CRLF, LF or CR) and whether the last line ends with a line break. An empty text has no lines.
    /// </summary>
    public static (List<string> Lines, bool FinalNewline) Lines(string text)
    {
        var lines = new List<string>();
        var start = 0;
        for (var i = 0; i < text.Length; i++)
        {
            var c = text[i];
            if (c is not ('\n' or '\r')) continue;
            lines.Add(text[start..i]);
            if (c == '\r' && i + 1 < text.Length && text[i + 1] == '\n') i++;
            start = i + 1;
        }
        var finalNewline = start == text.Length;
        if (!finalNewline) lines.Add(text[start..]);
        return (lines, finalNewline || text.Length == 0);
    }
}
