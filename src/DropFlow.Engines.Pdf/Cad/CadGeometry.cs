// SPDX-License-Identifier: GPL-3.0-or-later
namespace DropFlow.Engines.Pdf.Cad;

internal readonly record struct Pt(double X, double Y);

/// <summary>A 2D affine map: x' = A x + C y + E, y' = B x + D y + F.</summary>
internal readonly record struct Affine(double A, double B, double C, double D, double E, double F)
{
    public static readonly Affine Identity = new(1, 0, 0, 1, 0, 0);

    public static Affine Translate(double x, double y) => new(1, 0, 0, 1, x, y);

    public static Affine Scale(double x, double y) => new(x, 0, 0, y, 0, 0);

    public static Affine Rotate(double degrees)
    {
        var r = degrees * Math.PI / 180;
        double c = Math.Cos(r), s = Math.Sin(r);
        return new(c, s, -s, c, 0, 0);
    }

    /// <summary>This map applied after <paramref name="inner"/>: (this ∘ inner)(p) = this(inner(p)).</summary>
    public Affine Then(Affine inner) => new(
        A * inner.A + C * inner.B, B * inner.A + D * inner.B,
        A * inner.C + C * inner.D, B * inner.C + D * inner.D,
        A * inner.E + C * inner.F + E, B * inner.E + D * inner.F + F);

    public Pt Apply(Pt p) => new(A * p.X + C * p.Y + E, B * p.X + D * p.Y + F);

    public Pt Apply(double x, double y) => new(A * x + C * y + E, B * x + D * y + F);

    public Pt Vector(double x, double y) => new(A * x + C * y, B * x + D * y);

    public double Det => A * D - B * C;

    /// <summary>Uniform scale with rotation and maybe a mirror: circles stay circles.</summary>
    public bool IsSimilarity
    {
        get
        {
            var tol = 1e-9 * Math.Max(1, Math.Abs(A) + Math.Abs(B) + Math.Abs(C) + Math.Abs(D));
            return (Math.Abs(A - D) < tol && Math.Abs(B + C) < tol) || (Math.Abs(A + D) < tol && Math.Abs(B - C) < tol);
        }
    }

    public double ScaleFactor => Math.Sqrt(Math.Abs(Det));

    /// <summary>
    /// The object coordinate system of a 2D entity with extrusion direction (nx, ny, nz), seen from above: the "arbitrary axis" rule of the
    /// DXF reference, projected onto the XY plane. (0, 0, -1) mirrors x, which is how CAD programs store mirrored circles and arcs.
    /// </summary>
    public static Affine Ocs(double nx, double ny, double nz, double elevation = 0)
    {
        var len = Math.Sqrt(nx * nx + ny * ny + nz * nz);
        if (len < 1e-12 || (Math.Abs(nx) < 1e-12 && Math.Abs(ny) < 1e-12 && nz > 0)) return Translate(0, 0);
        nx /= len; ny /= len; nz /= len;
        double ax, ay, az;
        if (Math.Abs(nx) < 1.0 / 64 && Math.Abs(ny) < 1.0 / 64) (ax, ay, az) = (nz, 0, -nx);       // Wy × N
        else (ax, ay, az) = (-ny, nx, 0);                                                          // Wz × N
        var al = Math.Sqrt(ax * ax + ay * ay + az * az);
        ax /= al; ay /= al; az /= al;
        // Ay = N × Ax
        double bx = ny * az - nz * ay, by = nz * ax - nx * az;
        return new(ax, ay, bx, by, elevation * nx, elevation * ny);
    }
}

internal enum HAlign { Left, Center, Right }

internal enum VAlign { Baseline, Bottom, Middle, Top }

/// <summary>Something to draw, in drawing units (y up). Line weight is in millimetres on paper (0 = thinnest line).</summary>
internal abstract record CadPrim(Rgb Color, double LineWeightMm);

/// <summary>A polyline. <paramref name="WidthUnits"/> is a polyline width in drawing units (0 = none).</summary>
internal sealed record CadPath(Pt[] Points, bool Closed, Rgb Color, double LineWeightMm, double WidthUnits = 0) : CadPrim(Color, LineWeightMm);

internal sealed record CadCircle(Pt Center, double Radius, Rgb Color, double LineWeightMm) : CadPrim(Color, LineWeightMm);

/// <summary>A filled area (even-odd rule over all loops). Pattern hatches are drawn as a pale fill.</summary>
internal sealed record CadFill(Pt[][] Loops, double Opacity, Rgb Color) : CadPrim(Color, 0);

/// <summary>One line of text. <paramref name="Height"/> is the capital height; the rotation is counter-clockwise in degrees.</summary>
internal sealed record CadText(Pt At, double Height, double Rotation, double WidthFactor, HAlign H, VAlign V, string Value, Rgb Color) : CadPrim(Color, 0);

internal sealed record CadDot(Pt At, Rgb Color) : CadPrim(Color, 0);

/// <summary>Bounding box that grows as points are added.</summary>
internal sealed class Bounds
{
    public double MinX { get; private set; } = double.PositiveInfinity;
    public double MinY { get; private set; } = double.PositiveInfinity;
    public double MaxX { get; private set; } = double.NegativeInfinity;
    public double MaxY { get; private set; } = double.NegativeInfinity;

    public bool IsEmpty => MinX > MaxX;
    public double Width => IsEmpty ? 0 : MaxX - MinX;
    public double Height => IsEmpty ? 0 : MaxY - MinY;

    public void Add(Pt p) => Add(p.X, p.Y);

    public void Add(double x, double y)
    {
        if (!double.IsFinite(x) || !double.IsFinite(y)) return;
        if (x < MinX) MinX = x;
        if (y < MinY) MinY = y;
        if (x > MaxX) MaxX = x;
        if (y > MaxY) MaxY = y;
    }
}
