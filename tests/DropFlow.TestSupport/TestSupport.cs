using System.IO.Compression;
using System.Text;
using DropFlow.Core.Operations;
using DropFlow.Engines.Common;
using Xunit;

namespace DropFlow.TestSupport;

/// <summary>
/// A fact that is skipped (not failed, not silently passed) when the external engine it needs is not installed.
/// Use for integration tests that really run ffmpeg/qpdf/LibreOffice/…; pure-library tests should use a normal [Fact].
/// </summary>
public sealed class EngineFactAttribute : FactAttribute
{
    public EngineFactAttribute(EngineId engine)
    {
        if (Engines.Locator.Locate(engine) is null)
            Skip = $"{engine} is not installed (install it from the DropFlow engine installer or winget to run this test).";
    }
}

/// <summary>The <see cref="EngineFactAttribute"/> of a theory: every case is skipped, visibly, when the engine is not installed.</summary>
public sealed class EngineTheoryAttribute : TheoryAttribute
{
    public EngineTheoryAttribute(EngineId engine)
    {
        if (Engines.Locator.Locate(engine) is null)
            Skip = $"{engine} is not installed (install it from the DropFlow engine installer or winget to run this test).";
    }
}

/// <summary>What a given FFmpeg build can do: builds differ (a macOS or minimal build may lack libass or an audio encoder).</summary>
public static class FfmpegCapabilities
{
    private static readonly Dictionary<string, HashSet<string>> Cache = [];

    /// <summary>True when the located FFmpeg lists <paramref name="name"/> under <c>-filters</c>. False when FFmpeg is missing.</summary>
    public static bool HasFilter(string name) => Names("-filters").Contains(name);

    /// <summary>True when the located FFmpeg lists <paramref name="name"/> under <c>-encoders</c>. False when FFmpeg is missing.</summary>
    public static bool HasEncoder(string name) => Names("-encoders").Contains(name);

    private static HashSet<string> Names(string listing)
    {
        lock (Cache)
        {
            if (Cache.TryGetValue(listing, out var cached)) return cached;
            var names = new HashSet<string>(StringComparer.Ordinal);
            if (Engines.Locator.Locate(EngineId.Ffmpeg) is { } ffmpeg)
            {
                try
                {
                    var info = new System.Diagnostics.ProcessStartInfo(ffmpeg, ["-hide_banner", listing])
                    {
                        RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = true, UseShellExecute = false, CreateNoWindow = true,
                    };
                    using var process = System.Diagnostics.Process.Start(info)!;
                    process.StandardInput.Close();
                    var error = process.StandardError.ReadToEndAsync();
                    var text = process.StandardOutput.ReadToEnd();
                    process.WaitForExit(30_000);
                    _ = error.Result;
                    // "-filters":  " T.. subtitles        V->V       Render text subtitles ..."   "-encoders": " A....D libvorbis   libvorbis (codec vorbis)"
                    foreach (var line in text.Split('\n'))
                    {
                        var parts = line.Split(' ', StringSplitOptions.RemoveEmptyEntries);
                        if (parts.Length >= 2 && parts[0].Length is >= 2 and <= 6 && !parts[0].StartsWith('=')) names.Add(parts[1]);
                    }
                }
                catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or IOException or InvalidOperationException)
                {
                    // unusable FFmpeg: no capabilities, the dependent tests skip
                }
            }

            return Cache[listing] = names;
        }
    }
}

/// <summary>
/// An FFmpeg integration test that needs one specific feature of the build: skipped, visibly, when FFmpeg is missing or its build lacks
/// the filter (<c>"subtitles"</c>) or has none of the encoders (<c>"libvorbis", "libopus"</c>) the test needs.
/// </summary>
public sealed class FfmpegFactAttribute : FactAttribute
{
    public FfmpegFactAttribute(FfmpegFeature kind, params string[] anyOf)
    {
        if (Engines.Locator.Locate(EngineId.Ffmpeg) is null)
        {
            Skip = "Ffmpeg is not installed (install it from the DropFlow engine installer or winget to run this test).";
            return;
        }

        var has = kind == FfmpegFeature.Filter ? (Func<string, bool>)FfmpegCapabilities.HasFilter : FfmpegCapabilities.HasEncoder;
        if (!anyOf.Any(has))
            Skip = $"This FFmpeg build has no {(kind == FfmpegFeature.Filter ? "filter" : "encoder")} {string.Join(" or ", anyOf.Select(n => $"'{n}'"))} (builds differ; a full build such as the one the installer ships has it).";
    }
}

public enum FfmpegFeature { Filter, Encoder }

/// <summary>
/// A test whose behaviour on macOS is a known open question (it passes on Windows and Linux, fails on the CI Mac for a reason that could not be
/// reproduced without a Mac). Skipped, visibly, on macOS; set <c>DROPFLOW_RUN_MAC_UNVERIFIED=1</c> to run it there anyway while investigating.
/// </summary>
public sealed class MacOsUnverifiedFactAttribute : FactAttribute
{
    public MacOsUnverifiedFactAttribute(string reason)
    {
        if (OperatingSystem.IsMacOS() && Environment.GetEnvironmentVariable("DROPFLOW_RUN_MAC_UNVERIFIED") != "1")
            Skip = $"Unverified on macOS: {reason} (set DROPFLOW_RUN_MAC_UNVERIFIED=1 to run it there).";
    }
}

/// <summary>
/// The engines the tests run. Set <c>DROPFLOW_ENGINES</c> to a folder made by <c>tools/fetch-engines.ps1 -OutDir</c> to test the exact
/// programs the installer ships (they are then searched first, as in the installed app); otherwise the installed ones are used.
/// </summary>
public static class Engines
{
    public static readonly EngineLocator Locator = new(
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DropFlow"),
        bundledDirectory: Environment.GetEnvironmentVariable("DROPFLOW_ENGINES") is { Length: > 0 } shipped ? shipped : null);
}

/// <summary>A throw-away folder for one test.</summary>
public sealed class TempDir : IDisposable
{
    public string Path { get; } = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "dropflow-test-" + Guid.NewGuid().ToString("N"));

    public TempDir() => Directory.CreateDirectory(Path);

    public string Combine(string name) => System.IO.Path.Combine(Path, name);

    public string WriteText(string name, string content)
    {
        var p = Combine(name);
        File.WriteAllText(p, content, new UTF8Encoding(false));
        return p;
    }

    public void Dispose()
    {
        try { Directory.Delete(Path, recursive: true); } catch (IOException) { /* best effort */ }
    }
}

/// <summary>Generates small, valid sample files in code so tests need no binary fixtures.</summary>
public static class Samples
{
    /// <summary>RGB gradient PNG (decodable by any PNG reader).</summary>
    public static string Png(string path, int width = 64, int height = 48)
    {
        using var raw = new MemoryStream();
        for (var y = 0; y < height; y++)
        {
            raw.WriteByte(0); // filter: none
            for (var x = 0; x < width; x++)
            {
                raw.WriteByte((byte)(x * 255 / Math.Max(1, width - 1)));
                raw.WriteByte((byte)(y * 255 / Math.Max(1, height - 1)));
                raw.WriteByte(128);
            }
        }

        using var idat = new MemoryStream();
        using (var z = new ZLibStream(idat, CompressionLevel.Optimal, leaveOpen: true)) z.Write(raw.ToArray());

        using var png = new MemoryStream();
        png.Write([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
        var ihdr = new byte[13];
        WriteBigEndian(ihdr, 0, (uint)width);
        WriteBigEndian(ihdr, 4, (uint)height);
        ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
        Chunk(png, "IHDR", ihdr);
        Chunk(png, "IDAT", idat.ToArray());
        Chunk(png, "IEND", []);
        File.WriteAllBytes(path, png.ToArray());
        return path;
    }

    /// <summary>16-bit mono PCM WAV containing a sine tone.</summary>
    public static string Wav(string path, double seconds = 1, int sampleRate = 8000, double frequency = 440)
    {
        var samples = (int)(seconds * sampleRate);
        using var ms = new MemoryStream();
        using var w = new BinaryWriter(ms);
        w.Write("RIFF"u8); w.Write(36 + samples * 2); w.Write("WAVE"u8);
        w.Write("fmt "u8); w.Write(16); w.Write((short)1); w.Write((short)1);
        w.Write(sampleRate); w.Write(sampleRate * 2); w.Write((short)2); w.Write((short)16);
        w.Write("data"u8); w.Write(samples * 2);
        for (var i = 0; i < samples; i++)
            w.Write((short)(Math.Sin(2 * Math.PI * frequency * i / sampleRate) * short.MaxValue * 0.5));
        w.Flush();
        File.WriteAllBytes(path, ms.ToArray());
        return path;
    }

    /// <summary>A valid multi-page PDF whose page <c>n</c> shows the text "Page n" (extractable text, Helvetica).</summary>
    public static string Pdf(string path, int pages = 1, Func<int, string>? text = null)
    {
        text ??= n => $"Page {n}";
        var objects = new List<string> { "<< /Type /Catalog /Pages 2 0 R >>" };
        var kids = string.Join(" ", Enumerable.Range(0, pages).Select(i => $"{3 + i * 2} 0 R"));
        objects.Add($"<< /Type /Pages /Kids [{kids}] /Count {pages} >>");
        var fontId = 3 + pages * 2;
        for (var i = 0; i < pages; i++)
        {
            objects.Add($"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents {4 + i * 2} 0 R /Resources << /Font << /F1 {fontId} 0 R >> >> >>");
            var content = $"BT /F1 24 Tf 72 700 Td ({Escape(text(i + 1))}) Tj ET";
            objects.Add($"<< /Length {content.Length} >>\nstream\n{content}\nendstream");
        }
        objects.Add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");

        var sb = new StringBuilder("%PDF-1.4\n");
        var offsets = new List<int>();
        for (var i = 0; i < objects.Count; i++)
        {
            offsets.Add(sb.Length);
            sb.Append($"{i + 1} 0 obj\n{objects[i]}\nendobj\n");
        }
        var xref = sb.Length;
        sb.Append($"xref\n0 {objects.Count + 1}\n0000000000 65535 f \n");
        foreach (var o in offsets) sb.Append($"{o:D10} 00000 n \n");
        sb.Append($"trailer\n<< /Size {objects.Count + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n");
        File.WriteAllText(path, sb.ToString(), Encoding.ASCII);
        return path;
    }

    public static string Srt(string path) =>
        Write(path, "1\n00:00:01,000 --> 00:00:02,500\nHello world\n\n2\n00:00:03,000 --> 00:00:04,000\nSecond line\n");

    private static string Write(string path, string content)
    {
        File.WriteAllText(path, content, new UTF8Encoding(false));
        return path;
    }

    private static string Escape(string s) => s.Replace("\\", "\\\\").Replace("(", "\\(").Replace(")", "\\)");

    private static void WriteBigEndian(byte[] buf, int offset, uint value)
    {
        buf[offset] = (byte)(value >> 24); buf[offset + 1] = (byte)(value >> 16);
        buf[offset + 2] = (byte)(value >> 8); buf[offset + 3] = (byte)value;
    }

    private static void Chunk(Stream s, string type, byte[] data)
    {
        var len = new byte[4];
        WriteBigEndian(len, 0, (uint)data.Length);
        s.Write(len);
        var typeBytes = Encoding.ASCII.GetBytes(type);
        s.Write(typeBytes);
        s.Write(data);
        var crc = new byte[4];
        WriteBigEndian(crc, 0, Crc32(typeBytes, data));
        s.Write(crc);
    }

    private static readonly uint[] CrcTable = Enumerable.Range(0, 256).Select(n =>
    {
        var c = (uint)n;
        for (var k = 0; k < 8; k++) c = (c & 1) != 0 ? 0xEDB88320u ^ (c >> 1) : c >> 1;
        return c;
    }).ToArray();

    private static uint Crc32(byte[] type, byte[] data)
    {
        var c = 0xFFFFFFFFu;
        foreach (var b in type) c = CrcTable[(c ^ b) & 0xFF] ^ (c >> 8);
        foreach (var b in data) c = CrcTable[(c ^ b) & 0xFF] ^ (c >> 8);
        return c ^ 0xFFFFFFFFu;
    }
}

/// <summary>Test data is often written with Windows paths; <see cref="P"/> turns them into paths of the OS the tests run on.</summary>
public static class TestPaths
{
    /// <summary>Unchanged on Windows; elsewhere <c>C:\a\b</c> becomes <c>/C/a/b</c> (the drive letter is a top-level folder).</summary>
    public static string P(string windowsPath)
    {
        if (OperatingSystem.IsWindows()) return windowsPath;
        var unix = windowsPath.Replace('\\', '/');
        return unix.Length >= 2 && unix[1] == ':' ? "/" + unix[0] + unix[2..] : unix;
    }
}