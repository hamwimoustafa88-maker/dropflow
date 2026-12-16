// SPDX-License-Identifier: GPL-3.0-or-later
using System.Globalization;

namespace DropFlow.Engines.Pdf.Cad;

/// <summary>
/// Where a drawing goes on paper. A drawing with a unit that fits on an A0 sheet is printed at true size (1:1); anything else (no unit,
/// a whole building in millimetres) is scaled so its long side is 400 mm, about an A3 sheet. A 10 mm margin surrounds it.
/// The SVG uses the same size for its width and height, so all three outputs agree.
/// </summary>
/// <param name="Scale">Paper millimetres per drawing unit.</param>
internal sealed record CadLayout(double MinX, double MinY, double MaxX, double MaxY, double Scale, bool TrueScale)
{
    public const double MarginMm = 10;
    public const double HairlineMm = 0.18;
    public const double FitLongSideMm = 400;
    public const double A0LongSideMm = 1189;

    public double PaperWidthMm => (MaxX - MinX) * Scale + 2 * MarginMm;
    public double PaperHeightMm => (MaxY - MinY) * Scale + 2 * MarginMm;

    public static CadLayout For(CadScene scene)
    {
        var b = scene.Bounds;
        if (b.IsEmpty) throw new DxfException("dxfEmpty", "The drawing has nothing to show in model space.");
        double minX = b.MinX, minY = b.MinY, maxX = b.MaxX, maxY = b.MaxY;
        var size = Math.Max(maxX - minX, maxY - minY);
        if (size <= 0) size = 1;
        // a single line still gets some paper across it
        if (maxX - minX < size / 100) { minX -= size / 200; maxX += size / 200; }
        if (maxY - minY < size / 100) { minY -= size / 200; maxY += size / 200; }

        if (scene.MmPerUnit is { } mm && size * mm is >= 20 and <= A0LongSideMm - 2 * MarginMm)
            return new CadLayout(minX, minY, maxX, maxY, mm, true);
        return new CadLayout(minX, minY, maxX, maxY, FitLongSideMm / size, false);
    }

    /// <summary>The stroke a primitive gets on paper, in millimetres (never thinner than a hairline).</summary>
    public double StrokeMm(CadPrim prim) => Math.Max(HairlineMm, Math.Max(prim.LineWeightMm, prim is CadPath p ? p.WidthUnits * Scale : 0));

    /// <summary>Paper position (mm, y down) of a drawing point.</summary>
    public (double X, double Y) Paper(Pt p) => ((p.X - MinX) * Scale + MarginMm, (MaxY - p.Y) * Scale + MarginMm);

    /// <summary>Decimals that keep a hundredth of a millimetre on paper.</summary>
    public int Decimals => Math.Clamp((int)Math.Ceiling(-Math.Log10(0.01 / Scale)), 0, 8);

    public static string Num(double value, int decimals)
    {
        var s = Math.Round(value, decimals).ToString("0." + new string('#', Math.Max(1, decimals)), CultureInfo.InvariantCulture);
        return s == "-0" ? "0" : s;
    }

    /// <summary>Font size (em) for a capital height: Arial's capitals are 0.716 of the em.</summary>
    public const double EmPerCapHeight = 1 / 0.716;

    /// <summary>
    /// Baseline offset (y down, in capital heights) for a vertical alignment: the baseline sits below the anchor for middle and top, and
    /// above it (by the descent) for bottom.
    /// </summary>
    public static double BaselineShift(VAlign v) => v switch { VAlign.Middle => 0.5, VAlign.Top => 1, VAlign.Bottom => -0.3, _ => 0 };
}
