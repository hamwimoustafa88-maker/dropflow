// SPDX-License-Identifier: GPL-3.0-or-later
using DropFlow.Engines.Pdf.Infrastructure;
using PdfSharp.Drawing;
using PdfSharp.Pdf;

namespace DropFlow.Engines.Pdf.Cad;

/// <summary>
/// The scene as a one-page vector PDF (PDFsharp): lines, circles and fills stay vectors and text stays text, on a page of the size
/// <see cref="CadLayout"/> chose (true size when the drawing has a unit and fits on A0). Arabic text is shaped with <see cref="ArabicShaper"/>.
/// </summary>
internal static class CadPdfWriter
{
    private const double PtPerMm = 72 / 25.4;
    private static readonly string[] FontFamilies = ["Arial", "Tahoma", "Segoe UI", "Verdana", "DejaVu Sans", "Liberation Sans"];
    private static string? _family;

    public static void Write(CadScene scene, CadLayout layout, string path, string title, CancellationToken ct)
    {
        PdfSharpSupport.EnsureFonts();
        using var document = new PdfDocument();
        PdfSharpSupport.ApplyDefaultOptions(document);
        document.Info.Title = title;
        document.Info.Creator = "DropFlow";
        var page = document.AddPage();
        page.Width = XUnitPt.FromPoint(layout.PaperWidthMm * PtPerMm);
        page.Height = XUnitPt.FromPoint(layout.PaperHeightMm * PtPerMm);

        using (var gfx = XGraphics.FromPdfPage(page))
        {
            var fonts = new Dictionary<double, XFont>();
            XPoint P(Pt p)
            {
                var (x, y) = layout.Paper(p);
                return new XPoint(x * PtPerMm, y * PtPerMm);
            }
            XPen Pen(CadPrim prim) => new(Color(prim.Color), layout.StrokeMm(prim) * PtPerMm) { LineCap = XLineCap.Round, LineJoin = XLineJoin.Round };

            var count = 0;
            foreach (var prim in scene.Prims)
            {
                if (++count % 4096 == 0) ct.ThrowIfCancellationRequested();
                switch (prim)
                {
                    case CadPath p:
                    {
                        var pts = p.Points.Select(P).ToArray();
                        if (p.Closed && pts.Length >= 3) gfx.DrawPolygon(Pen(p), pts);
                        else gfx.DrawLines(Pen(p), pts);
                        break;
                    }
                    case CadCircle c:
                    {
                        var centre = P(c.Center);
                        var r = c.Radius * layout.Scale * PtPerMm;
                        gfx.DrawEllipse(Pen(c), centre.X - r, centre.Y - r, 2 * r, 2 * r);
                        break;
                    }
                    case CadFill f:
                    {
                        var shape = new XGraphicsPath { FillMode = XFillMode.Alternate };
                        foreach (var loop in f.Loops) shape.AddPolygon(loop.Select(P).ToArray());
                        var alpha = (int)Math.Round(Math.Clamp(f.Opacity, 0, 1) * 255);
                        gfx.DrawPath(new XSolidBrush(XColor.FromArgb(alpha, f.Color.R, f.Color.G, f.Color.B)), shape);
                        break;
                    }
                    case CadDot d:
                    {
                        var at = P(d.At);
                        var r = CadLayout.HairlineMm * 2 * PtPerMm;
                        gfx.DrawEllipse(new XSolidBrush(Color(d.Color)), at.X - r, at.Y - r, 2 * r, 2 * r);
                        break;
                    }
                    case CadText t:
                        DrawText(gfx, t, P(t.At), t.Height * layout.Scale * PtPerMm, fonts);
                        break;
                }
            }
        }
        document.Save(path);
    }

    private static void DrawText(XGraphics gfx, CadText t, XPoint at, double capHeight, Dictionary<double, XFont> fonts)
    {
        if (capHeight < 0.05) return;   // smaller than anything a printer can show
        var size = Math.Round(capHeight * CadLayout.EmPerCapHeight, 3);
        if (!fonts.TryGetValue(size, out var font)) fonts[size] = font = CreateFont(size);
        var visual = ArabicShaper.ToVisual(t.Value);
        var width = gfx.MeasureString(visual, font).Width;
        var x = t.H switch { HAlign.Center => -width / 2, HAlign.Right => -width, _ => 0 };
        var y = CadLayout.BaselineShift(t.V) * capHeight;

        var state = gfx.Save();
        gfx.TranslateTransform(at.X, at.Y);
        if (Math.Abs(t.Rotation) > 1e-9) gfx.RotateTransform(-t.Rotation);
        if (Math.Abs(t.WidthFactor - 1) > 1e-6) gfx.ScaleTransform(t.WidthFactor, 1);
        gfx.DrawString(visual, font, new XSolidBrush(Color(t.Color)), x, y, XStringFormats.BaseLineLeft);
        gfx.Restore(state);
    }

    private static XColor Color(Rgb c) => XColor.FromArgb(c.R, c.G, c.B);

    private static XFont CreateFont(double size)
    {
        if (_family is not null) return new XFont(_family, size, XFontStyleEx.Regular);
        Exception? last = null;
        foreach (var family in FontFamilies)
        {
            try
            {
                var font = new XFont(family, size, XFontStyleEx.Regular);
                _family = family;
                return font;
            }
            catch (Exception ex) when (ex is not OutOfMemoryException)
            {
                last = ex;
            }
        }
        throw new ConversionFailure($"No usable font was found on this computer ({last?.Message}).");
    }
}
