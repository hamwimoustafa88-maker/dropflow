// SPDX-License-Identifier: GPL-3.0-or-later
using DropFlow.Core.Localization;
using DropFlow.Core.Operations;
using DropFlow.Engines.Pdf.Infrastructure;

namespace DropFlow.Engines.Pdf.Cad;

/// <summary>
/// DXF drawings to SVG, PDF and PNG, in-process with DropFlow's own DXF reader (DWG is not read: no open library DropFlow may use reads it).
/// SVG and PDF stay vectors; PNG is the PDF drawn by PDFium (white background, about 2400 pixels on the long side).
/// </summary>
internal static class CadTools
{
    public static readonly string[] Targets = ["svg", "pdf", "png"];
    public const long MaxBytes = 512L * 1024 * 1024;
    private const double PngLongSidePixels = 2400;

    public static IEnumerable<OperationSpec> Specs() =>
        Targets.Select(t => new OperationSpec($"convert:{t}", ["dxf"], ctx => Task.FromResult(Convert(ctx, t))));

    /// <summary>Reads and flattens a DXF file; expected problems become translatable failures.</summary>
    internal static CadScene Load(string path, CancellationToken ct)
    {
        if (new FileInfo(path).Length > MaxBytes) throw new ConversionFailure(NoteText.Key("note.cad.tooComplex"));
        try
        {
            return DxfScene.Build(DxfReader.Read(File.ReadAllBytes(path)), ct);
        }
        catch (DxfException ex)
        {
            throw new ConversionFailure(NoteText.Key(ex.Code switch
            {
                "dxfBinary" => "note.cad.binary",
                "dxfTooComplex" => "note.cad.tooComplex",
                _ => "note.cad.invalid",
            }));
        }
    }

    private static ConversionResult Convert(JobContext ctx, string target)
    {
        ctx.Report(0.05, "Reading the drawing");
        var scene = Load(ctx.Input, ctx.Ct);
        CadLayout layout;
        try
        {
            layout = CadLayout.For(scene);
        }
        catch (DxfException)
        {
            throw new ConversionFailure(NoteText.Key("note.cad.empty"));
        }
        ctx.Ct.ThrowIfCancellationRequested();
        ctx.Report(0.4, "Drawing");

        var title = Path.GetFileNameWithoutExtension(ctx.Input);
        var path = ctx.ReserveFile(ctx.Input, target, "converted");
        switch (target)
        {
            case "svg":
                File.WriteAllText(path, CadSvgWriter.Write(scene, layout, title), new System.Text.UTF8Encoding(false));
                break;
            case "pdf":
                CadPdfWriter.Write(scene, layout, path, title, ctx.Ct);
                break;
            case "png":
            {
                var pdf = ctx.TempFile("drawing.pdf");
                CadPdfWriter.Write(scene, layout, pdf, title, ctx.Ct);
                ctx.Report(0.7, "Rendering");
                var dpi = PngDpi(layout);
                using var document = PdfiumDocument.Open(pdf);
                var page = document.Render(0, dpi);
                File.WriteAllBytes(path, RasterEncoder.ToPng(page, page.Dpi));
                break;
            }
            default:
                throw new ConversionFailure($"Cannot write .{target} drawings.");
        }
        ctx.Report(1);
        return scene.Skipped.Count > 0 ? ctx.OkWithNote(NoteText.Key("note.cad.skipped", scene.SkippedSummary), path) : ctx.Ok(path);
    }

    /// <summary>The resolution that gives the PNG about 2400 pixels on its long side.</summary>
    internal static double PngDpi(CadLayout layout) =>
        Math.Clamp(PngLongSidePixels / (Math.Max(layout.PaperWidthMm, layout.PaperHeightMm) / 25.4), 36, 2400);
}
