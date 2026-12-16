using System.Security.Cryptography;
using System.Text.Json;
using DropFlow.Engines.Media.Preview;
using DropFlow.TestSupport;
using static DropFlow.Engines.Media.Tests.Integration.FfmpegSamples;

namespace DropFlow.Engines.Media.Tests.Preview;

public class WaveformPictureTests
{
    private static string FixturePath()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "DropFlow.sln"))) dir = dir.Parent;
        return Path.Combine(dir!.FullName, "web", "src", "engine", "__tests__", "fixtures", "file-tools", "waveform-render.json");
    }

    private static (List<double> Peaks, WaveformStyle Style, double Duration) Case(JsonElement c)
    {
        var s = c.GetProperty("style");
        return (c.GetProperty("peaks").EnumerateArray().Select(p => p.GetDouble()).ToList(),
            new WaveformStyle(s.GetProperty("width").GetInt32(), s.GetProperty("height").GetInt32(), s.GetProperty("mirrored").GetBoolean(),
                s.GetProperty("color").GetString()!, s.GetProperty("background").GetString()!, s.GetProperty("axis").GetBoolean()),
            c.GetProperty("duration").GetDouble());
    }

    /// <summary>The same pixels as the website: SHA-256 of the RGBA buffer for every shared case.</summary>
    [Fact]
    public void Renders_the_shared_fixture_pixel_for_pixel()
    {
        var path = FixturePath();
        var cases = JsonDocument.Parse(File.ReadAllText(path)).RootElement;
        var write = Environment.GetEnvironmentVariable("DROPFLOW_WRITE_GOLDEN") == "1";
        var updated = new List<Dictionary<string, object>>();
        foreach (var c in cases.EnumerateArray())
        {
            var (peaks, style, duration) = Case(c);
            var hash = Convert.ToHexStringLower(SHA256.HashData(WaveformPicture.Render(peaks, style, duration)));
            if (write)
                updated.Add(new() { ["id"] = c.GetProperty("id").GetString()!, ["peaks"] = peaks, ["duration"] = duration, ["style"] = JsonSerializer.Deserialize<object>(c.GetProperty("style").GetRawText())!, ["sha256"] = hash });
            else Assert.Equal(c.GetProperty("sha256").GetString(), hash);
        }
        if (write) File.WriteAllText(path, JsonSerializer.Serialize(updated, new JsonSerializerOptions { WriteIndented = true }).Replace("\r\n", "\n") + "\n");
    }

    [Fact]
    public void Bars_and_axis_land_where_expected()
    {
        var style = new WaveformStyle(40, 100, Mirrored: false, "#ff0000", "transparent", Axis: false);
        var px = WaveformPicture.Render([1, 0, 0.5, 0, 0, 0, 0, 0, 0, 0], style, 0);
        byte[] At(int x, int y) => px.AsSpan((y * 40 + x) * 4, 4).ToArray();
        Assert.Equal([0, 0, 0, 0], At(1, 0));          // a full bar is height - 1 tall
        Assert.Equal([255, 0, 0, 255], At(1, 1));
        Assert.Equal([0, 0, 0, 0], At(3, 50));         // the gap stays transparent
        Assert.Equal([255, 0, 0, 255], At(5, 99));     // a silent bar still shows one pixel
        Assert.Equal([0, 0, 0, 0], At(9, 49));         // the half bar starts at y = 50
        Assert.Equal([255, 0, 0, 255], At(9, 50));
    }

    [Theory]
    [InlineData("#abc", new byte[] { 0xAA, 0xBB, 0xCC, 255 })]
    [InlineData("6D4AFF", new byte[] { 0x6D, 0x4A, 0xFF, 255 })]
    public void Colours_parse(string text, byte[] rgba) => Assert.Equal(rgba, WaveformPicture.ParseColor(text, false));

    [Fact]
    public void Bad_colours_and_time_labels()
    {
        Assert.Null(WaveformPicture.ParseColor("orange", false));
        Assert.Null(WaveformPicture.ParseColor("transparent", false));
        Assert.Equal("1:05", WaveformPicture.TimeLabel(65, false));
        Assert.Equal("1:01:05", WaveformPicture.TimeLabel(3665, true));
    }

    [Fact]
    public void Png_is_valid_and_has_the_size()
    {
        var png = WaveformPicture.EncodePng(new byte[8 * 4 * 4], 8, 4);
        Assert.Equal(new byte[] { 0x89, 0x50, 0x4E, 0x47 }, png[..4]);
        Assert.Equal(8, System.Buffers.Binary.BinaryPrimitives.ReadInt32BigEndian(png.AsSpan(16)));
        Assert.Equal(4, System.Buffers.Binary.BinaryPrimitives.ReadInt32BigEndian(png.AsSpan(20)));
    }

    [EngineFact(EngineId.Ffmpeg)]
    public async Task Draws_the_sound_of_an_audio_file_and_of_a_video()
    {
        using var dir = new TempDir();
        var wav = await Wav(Path.Combine(dir.Path, "صوت.wav"), seconds: 3);
        var result = await Run("aud.waveform", wav, Opts(("width", 800d), ("height", 200d), ("axis", true)));
        Assert.True(result.Success, result.Error);
        var png = Assert.Single(result.Outputs);
        Assert.Equal("صوت (waveform).png", Path.GetFileName(png));
        Assert.Equal((800, 200), PngSize(png));
        // FFmpeg itself reads the picture back
        Assert.True((await RunFfmpeg("-v", "error", "-i", png, "-f", "null", "-")).Success);

        var video = await Video(Path.Combine(dir.Path, "clip.mp4"), seconds: 2);
        var fromVideo = await Run("aud.waveform", video, Opts(("style", "bars"), ("background", "transparent")));
        Assert.True(fromVideo.Success, fromVideo.Error);
        Assert.Equal((1600, 400), PngSize(fromVideo.Outputs.Single()));
    }

    [EngineFact(EngineId.Ffmpeg)]
    public async Task A_bad_colour_fails_clearly()
    {
        using var dir = new TempDir();
        var wav = await Wav(Path.Combine(dir.Path, "a.wav"), seconds: 1);
        var result = await Run("aud.waveform", wav, Opts(("color", "not-a-colour")));
        Assert.False(result.Success);
        Assert.Contains("not a colour", result.Error);
    }
}
