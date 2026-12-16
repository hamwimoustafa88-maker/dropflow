// SPDX-License-Identifier: GPL-3.0-or-later
using DropFlow.Core.Operations;
using DropFlow.Engines.Media.Encoding;
using DropFlow.Engines.Media.Ffmpeg;
using DropFlow.Engines.Media.Preview;
using DropFlow.Engines.Media.Runtime;

namespace DropFlow.Engines.Media.Operations;

/// <summary>
/// <b>aud.waveform</b> — a PNG picture of the sound of an audio or video file: FFmpeg decodes it to mono peaks (the same extraction the media
/// editors use) and <see cref="WaveformPicture"/> draws them. Options: <c>width</c> / <c>height</c> (pixels), <c>style</c> (mirrored, bars),
/// <c>color</c>, <c>background</c> ("transparent" allowed; DropFlow's violet on paper by default), <c>axis</c> (a time axis under the bars).
/// Output: <c>name (waveform).png</c>.
/// </summary>
internal sealed class AudioWaveformOperation : AudioToolBase
{
    public static readonly IReadOnlyList<string> StyleChoices = ["mirrored", "bars"];

    protected override string Id => "aud.waveform";

    public override bool Supports(string operation, string inputExtension) =>
        operation == Id && (AudioFormats.IsAudioExtension(inputExtension) || VideoToolBase.Inputs.Contains(inputExtension));

    public override IReadOnlyList<ToolOption> OptionsFor(string operation) =>
    [
        new("width", ToolOptionKind.Number, 1600d, Min: 200, Max: 8000),
        new("height", ToolOptionKind.Number, 400d, Min: 60, Max: 4000),
        new("style", ToolOptionKind.Choice, "mirrored", Choices: StyleChoices),
        new("color", ToolOptionKind.Text, WaveformPicture.DefaultColor),
        new("background", ToolOptionKind.Text, WaveformPicture.DefaultBackground),
        new("axis", ToolOptionKind.Bool, false),
    ];

    public override async Task<IReadOnlyList<string>> ExecuteAsync(MediaContext ctx)
    {
        var style = new WaveformStyle(
            ctx.Int("width", 1600, 200, 8000),
            ctx.Int("height", 400, 60, 4000),
            ctx.Choice("style", "mirrored", StyleChoices) == "mirrored",
            ctx.Text("color", WaveformPicture.DefaultColor) is { Length: > 0 } c ? c : WaveformPicture.DefaultColor,
            ctx.Text("background", WaveformPicture.DefaultBackground) is { Length: > 0 } b ? b : WaveformPicture.DefaultBackground,
            ctx.Flag("axis"));
        if (WaveformPicture.ParseColor(style.Color, false) is null) throw new MediaFailure($"'{style.Color}' is not a colour. Use a code such as #6D4AFF.");
        if (WaveformPicture.ParseColor(style.Background, true) is null) throw new MediaFailure($"'{style.Background}' is not a colour. Use a code such as #FFFFFF or transparent.");

        var info = await ctx.TryProbeAsync(ctx.Input).ConfigureAwait(false);
        if (info is not null && !info.HasAudio) throw new MediaFailure("The file has no audio stream.");
        ctx.Progress.Report(new JobProgress(0.1, "Reading the sound"));

        float[] peaks;
        try
        {
            peaks = await new MediaPreviewService(ctx.Services.Runner).WaveformAsync(ctx.Input, WaveformPicture.BarsFor(style.Width), ctx.Ct).ConfigureAwait(false);
        }
        catch (MediaPreviewException ex)
        {
            throw new MediaFailure(ex.Message);
        }
        ctx.Progress.Report(new JobProgress(0.9, "Drawing"));

        var pixels = WaveformPicture.Render(peaks.Select(p => (double)p).ToList(), style, info?.DurationSeconds ?? 0);
        var output = ctx.NewFile("png", "waveform");
        await File.WriteAllBytesAsync(output, WaveformPicture.EncodePng(pixels, style.Width, style.Height), ctx.Ct).ConfigureAwait(false);
        return [output];
    }
}
