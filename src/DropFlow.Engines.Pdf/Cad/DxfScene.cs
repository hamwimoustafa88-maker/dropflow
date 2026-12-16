// SPDX-License-Identifier: GPL-3.0-or-later
namespace DropFlow.Engines.Pdf.Cad;

/// <summary>Everything a drawing shows in model space, flattened to world coordinates and real colours.</summary>
internal sealed class CadScene
{
    public List<CadPrim> Prims { get; } = [];
    public Bounds Bounds { get; } = new();
    public int InsUnits { get; init; }

    /// <summary>Entity types that were left out (images, 3D solids...), with how many of each.</summary>
    public SortedDictionary<string, int> Skipped { get; } = new(StringComparer.Ordinal);

    /// <summary>Millimetres per drawing unit for <c>$INSUNITS</c>, or null when the drawing has no unit.</summary>
    public double? MmPerUnit => InsUnits switch
    {
        1 => 25.4, 2 => 304.8, 3 => 1_609_344, 4 => 1, 5 => 10, 6 => 1000, 7 => 1_000_000, 8 => 0.0000254, 9 => 0.0254, 10 => 914.4,
        11 => 1e-7, 12 => 1e-6, 13 => 1e-3, 14 => 100, 15 => 10_000, 16 => 100_000, 21 => 304.800609601,
        _ => null,
    };

    /// <summary>Counts in one string ("IMAGE ×2, 3DSOLID") for the note the user sees.</summary>
    public string SkippedSummary => string.Join(", ", Skipped.Select(p => p.Value > 1 ? $"{p.Key} ×{p.Value}" : p.Key));
}

/// <summary>
/// Turns a <see cref="DxfDocument"/> into a <see cref="CadScene"/>: block references expanded (scale, rotation, arrays, nested), layer
/// visibility (off and frozen layers hidden), colours resolved (ByLayer, ByBlock, ACI, true colour), curves cut into short segments
/// (arcs, bulges, ellipses, splines) and text cleaned of formatting codes. Paper-space entities are not drawn.
/// The web app has the same logic in TypeScript (<c>web/src/engine/lib/dxf.ts</c>); keep them in step.
/// </summary>
internal sealed class DxfScene
{
    public const int MaxPrims = 2_000_000;
    private const int MaxDepth = 16;
    private const int MaxArrayCells = 10_000;
    private const double TwoPi = Math.PI * 2;

    private readonly DxfDocument _doc;
    private readonly CadScene _scene;
    private readonly CancellationToken _ct;
    private readonly HashSet<string> _active = new(StringComparer.OrdinalIgnoreCase);
    private long _points;

    private readonly record struct Ctx(Affine M, string? InsertLayer, Rgb BlockColor, double BlockLw, int Depth);

    private DxfScene(DxfDocument doc, CancellationToken ct)
    {
        _doc = doc;
        _ct = ct;
        _scene = new CadScene { InsUnits = doc.InsUnits };
    }

    public static CadScene Build(DxfDocument doc, CancellationToken ct = default)
    {
        var builder = new DxfScene(doc, ct);
        var top = new Ctx(Affine.Identity, null, Rgb.Black, 0, 0);
        foreach (var e in doc.Entities)
        {
            if (e.Int(67) == 1) continue;   // paper space
            builder.Draw(e, top);
        }
        return builder._scene;
    }

    // ------------------------------------------------------------------------------------------------------------------ dispatch

    private void Draw(DxfEntity e, Ctx ctx)
    {
        _ct.ThrowIfCancellationRequested();
        if (e.Int(60) == 1) return;   // invisible
        var layer = EffectiveLayer(e, ctx);
        if (!Visible(layer)) return;
        var color = ColorOf(e, layer, ctx);
        var lw = LineWeightOf(e, layer, ctx);

        switch (e.Type)
        {
            case "LINE":
                AddPath([ctx.M.Apply(e.Num(10), e.Num(20)), ctx.M.Apply(e.Num(11), e.Num(21))], false, color, lw);
                break;
            case "XLINE" or "RAY":
                Skip(e.Type);
                break;
            case "POINT":
                AddDot(ctx.M.Then(OcsOf(e, 0)).Apply(e.Num(10), e.Num(20)), color);
                break;
            case "CIRCLE":
                Circle(ctx.M.Then(OcsOf(e, e.Num(30))), e.Num(10), e.Num(20), e.Num(40), color, lw);
                break;
            case "ARC":
            {
                var m = ctx.M.Then(OcsOf(e, e.Num(30)));
                var pts = ArcPoints(e.Num(10), e.Num(20), e.Num(40), Rad(e.Num(50)), SweepCcw(e.Num(50), e.Num(51)));
                AddPath(Map(m, pts), false, color, lw);
                break;
            }
            case "ELLIPSE":
                Ellipse(e, ctx.M, color, lw);
                break;
            case "LWPOLYLINE":
                LwPolyline(e, ctx.M, color, lw);
                break;
            case "POLYLINE":
                Polyline(e, ctx.M, color, lw);
                break;
            case "SPLINE":
                Spline(e, ctx.M, color, lw);
                break;
            case "SOLID" or "TRACE":
            {
                var m = ctx.M.Then(OcsOf(e, e.Num(30)));
                Pt p1 = m.Apply(e.Num(10), e.Num(20)), p2 = m.Apply(e.Num(11), e.Num(21)), p3 = m.Apply(e.Num(12), e.Num(22));
                var p4 = e.Has(13) ? m.Apply(e.Num(13), e.Num(23)) : p3;
                AddFill([[p1, p2, p4, p3]], 1, color);
                break;
            }
            case "3DFACE":
            {
                Pt p1 = ctx.M.Apply(e.Num(10), e.Num(20)), p2 = ctx.M.Apply(e.Num(11), e.Num(21)), p3 = ctx.M.Apply(e.Num(12), e.Num(22));
                var p4 = e.Has(13) ? ctx.M.Apply(e.Num(13), e.Num(23)) : p3;
                AddPath(p4 == p3 ? [p1, p2, p3] : [p1, p2, p3, p4], true, color, lw);
                break;
            }
            case "TEXT" or "ATTRIB":
                Text(e, ctx.M, color);
                break;
            case "ATTDEF":
                break;   // a definition: its value is drawn by the ATTRIB of each reference
            case "MTEXT":
                MText(e, ctx.M, color);
                break;
            case "HATCH":
                Hatch(e, ctx.M, color);
                break;
            case "LEADER":
            {
                var xs = e.All(10).ToList();
                var ys = e.All(20).ToList();
                var pts = Enumerable.Range(0, Math.Min(xs.Count, ys.Count)).Select(i => ctx.M.Apply(xs[i], ys[i])).ToArray();
                if (pts.Length >= 2) AddPath(pts, false, color, lw);
                break;
            }
            case "INSERT":
                Insert(e, layer, color, lw, ctx);
                break;
            case "DIMENSION":
                Dimension(e, layer, color, lw, ctx);
                break;
            default:
                Skip(e.Type);
                break;
        }
    }

    private void Skip(string type) => _scene.Skipped[type] = _scene.Skipped.GetValueOrDefault(type) + 1;

    // ------------------------------------------------------------------------------------------------------------------ layers and colours

    private static string EffectiveLayer(DxfEntity e, Ctx ctx)
    {
        var layer = e.Str(8, "0");
        return layer == "0" && ctx.InsertLayer is not null ? ctx.InsertLayer : layer;
    }

    private bool Visible(string layer) => !_doc.Layers.TryGetValue(layer, out var l) || (!l.Off && !l.Frozen);

    private Rgb ColorOf(DxfEntity e, string layer, Ctx ctx)
    {
        if (e.Has(420)) return Rgb.FromInt(e.Int(420));
        var aci = e.Int(62, 256);
        if (aci == 0) return ctx.BlockColor;
        if (aci is >= 1 and <= 255) return Aci.Color(aci);
        return LayerColor(layer);
    }

    private Rgb LayerColor(string layer)
    {
        if (!_doc.Layers.TryGetValue(layer, out var l)) return Aci.Color(7);
        return l.TrueColor is { } tc ? Rgb.FromInt(tc) : Aci.Color(l.Color);
    }

    private double LineWeightOf(DxfEntity e, string layer, Ctx ctx)
    {
        var lw = e.Int(370, -1);
        if (lw == -2) return ctx.BlockLw;
        if (lw == -1) lw = _doc.Layers.TryGetValue(layer, out var l) ? l.LineWeight : -3;
        return lw > 0 ? lw / 100.0 : 0;
    }

    private static Affine OcsOf(DxfEntity e, double elevation) =>
        e.Has(210) || e.Has(230) ? Affine.Ocs(e.Num(210), e.Num(220), e.Num(230, 1), elevation) : Affine.Identity;

    // ------------------------------------------------------------------------------------------------------------------ output

    private void Count(long points)
    {
        _points += points;
        if (_scene.Prims.Count >= MaxPrims || _points > 50_000_000)
            throw new DxfException("dxfTooComplex", "This drawing is too large to draw (more than two million items).");
    }

    private void AddPath(Pt[] points, bool closed, Rgb color, double lw, double width = 0)
    {
        if (points.Length < 2) return;
        Count(points.Length);
        _scene.Prims.Add(new CadPath(points, closed, color, lw, width));
        foreach (var p in points) _scene.Bounds.Add(p);
    }

    private void AddFill(Pt[][] loops, double opacity, Rgb color)
    {
        loops = loops.Where(l => l.Length >= 3).ToArray();
        if (loops.Length == 0) return;
        Count(loops.Sum(l => (long)l.Length));
        _scene.Prims.Add(new CadFill(loops, opacity, color));
        foreach (var l in loops) foreach (var p in l) _scene.Bounds.Add(p);
    }

    private void AddDot(Pt at, Rgb color)
    {
        Count(1);
        _scene.Prims.Add(new CadDot(at, color));
        _scene.Bounds.Add(at);
    }

    private void AddText(CadText t)
    {
        if (t.Value.Trim().Length == 0 || t.Height <= 0 || !double.IsFinite(t.Height)) return;
        Count(1);
        _scene.Prims.Add(t);
        // approximate box: average Arial advance is about 0.6 of the capital height ÷ 0.716 ... ≈ 0.85 × height per character
        var w = t.Value.Length * t.Height * 0.85 * t.WidthFactor;
        var h = t.Height;
        var x0 = t.H switch { HAlign.Center => -w / 2, HAlign.Right => -w, _ => 0 };
        var y0 = t.V switch { VAlign.Middle => -h / 2, VAlign.Top => -h, VAlign.Bottom => h * 0.3, _ => 0 };
        var r = t.Rotation * Math.PI / 180;
        double c = Math.Cos(r), s = Math.Sin(r);
        foreach (var (dx, dy) in new[] { (x0, y0 - h * 0.3), (x0 + w, y0 - h * 0.3), (x0, y0 + h), (x0 + w, y0 + h) })
            _scene.Bounds.Add(t.At.X + dx * c - dy * s, t.At.Y + dx * s + dy * c);
    }

    private static Pt[] Map(Affine m, IEnumerable<Pt> points) => points.Select(m.Apply).ToArray();

    // ------------------------------------------------------------------------------------------------------------------ curves

    private static double Rad(double degrees) => degrees * Math.PI / 180;

    /// <summary>Counter-clockwise sweep from start to end angle (degrees in, radians out), in (0, 2π].</summary>
    private static double SweepCcw(double startDeg, double endDeg)
    {
        var sweep = Rad(endDeg - startDeg) % TwoPi;
        if (sweep <= 1e-12) sweep += TwoPi;
        return sweep;
    }

    /// <summary>Points on a circular arc; a negative sweep goes clockwise. About 128 segments per full turn.</summary>
    internal static Pt[] ArcPoints(double cx, double cy, double r, double start, double sweep)
    {
        var n = Math.Max(2, (int)Math.Ceiling(Math.Abs(sweep) / (TwoPi / 128)));
        var pts = new Pt[n + 1];
        for (var i = 0; i <= n; i++)
        {
            var a = start + sweep * i / n;
            pts[i] = new Pt(cx + r * Math.Cos(a), cy + r * Math.Sin(a));
        }
        return pts;
    }

    private void Circle(Affine m, double cx, double cy, double r, Rgb color, double lw)
    {
        if (r <= 0 || !double.IsFinite(r)) return;
        if (m.IsSimilarity)
        {
            var c = m.Apply(cx, cy);
            var rr = r * m.ScaleFactor;
            Count(1);
            _scene.Prims.Add(new CadCircle(c, rr, color, lw));
            _scene.Bounds.Add(c.X - rr, c.Y - rr);
            _scene.Bounds.Add(c.X + rr, c.Y + rr);
            return;
        }
        var pts = ArcPoints(cx, cy, r, 0, TwoPi);
        AddPath(Map(m, pts[..^1]), true, color, lw);
    }

    /// <summary>The arc a polyline bulge describes between two vertices (bulge = tan(angle / 4), positive = counter-clockwise).</summary>
    internal static IEnumerable<Pt> Bulge(Pt p1, Pt p2, double bulge)
    {
        var dx = p2.X - p1.X;
        var dy = p2.Y - p1.Y;
        var chord = Math.Sqrt(dx * dx + dy * dy);
        if (Math.Abs(bulge) < 1e-9 || chord < 1e-12) yield break;
        var theta = 4 * Math.Atan(bulge);
        var offset = chord / 2 / Math.Tan(theta / 2);   // from the chord's middle to the centre, along the left normal
        var cx = (p1.X + p2.X) / 2 - dy / chord * offset;
        var cy = (p1.Y + p2.Y) / 2 + dx / chord * offset;
        var r = Math.Sqrt((p1.X - cx) * (p1.X - cx) + (p1.Y - cy) * (p1.Y - cy));
        var start = Math.Atan2(p1.Y - cy, p1.X - cx);
        var pts = ArcPoints(cx, cy, r, start, theta);
        for (var i = 1; i < pts.Length - 1; i++) yield return pts[i];
    }

    /// <summary>Vertices with bulges to points: every bulged segment becomes an arc.</summary>
    private static Pt[] WithBulges(IReadOnlyList<(Pt P, double Bulge)> vertices, bool closed)
    {
        var pts = new List<Pt>(vertices.Count * 2);
        for (var i = 0; i < vertices.Count; i++)
        {
            pts.Add(vertices[i].P);
            var last = i == vertices.Count - 1;
            if (last && !closed) break;
            var next = vertices[last ? 0 : i + 1].P;
            pts.AddRange(Bulge(vertices[i].P, next, vertices[i].Bulge));
        }
        return pts.ToArray();
    }

    private void LwPolyline(DxfEntity e, Affine world, Rgb color, double lw)
    {
        var vertices = new List<(Pt P, double Bulge)>();
        double x = 0, maxWidth = e.Num(43);
        var pending = false;
        foreach (var g in e.Groups)
        {
            switch (g.Code)
            {
                case 10:
                    x = g.Number;
                    pending = true;
                    break;
                case 20 when pending:
                    vertices.Add((new Pt(x, g.Number), 0));
                    pending = false;
                    break;
                case 42 when vertices.Count > 0:
                    vertices[^1] = (vertices[^1].P, g.Number);
                    break;
                case 40 or 41 when vertices.Count > 0:
                    maxWidth = Math.Max(maxWidth, g.Number);
                    break;
            }
        }
        if (vertices.Count == 0) return;
        var closed = (e.Int(70) & 1) != 0;
        var m = world.Then(OcsOf(e, e.Num(38)));
        var pts = Map(m, WithBulges(vertices, closed));
        if (pts.Length == 1) { AddDot(pts[0], color); return; }
        AddPath(pts, closed, color, lw, maxWidth * m.ScaleFactor);
    }

    private void Polyline(DxfEntity e, Affine world, Rgb color, double lw)
    {
        var flags = e.Int(70);
        var vertices = e.Children;
        if ((flags & 64) != 0)
        {
            // polyface mesh: position vertices (flags 64 + 128), then face records (128) that index them from 1; negative = hidden edge
            var positions = vertices.Where(v => (v.Int(70) & 192) == 192).Select(v => world.Apply(v.Num(10), v.Num(20))).ToList();
            foreach (var face in vertices.Where(v => (v.Int(70) & 192) == 128))
            {
                var idx = new[] { face.Int(71), face.Int(72), face.Int(73), face.Int(74) }.Where(i => i != 0).ToArray();
                for (var k = 0; k < idx.Length; k++)
                {
                    if (idx[k] < 0) continue;
                    var a = Math.Abs(idx[k]) - 1;
                    var b = Math.Abs(idx[(k + 1) % idx.Length]) - 1;
                    if (a < positions.Count && b < positions.Count && a >= 0 && b >= 0) AddPath([positions[a], positions[b]], false, color, lw);
                }
            }
            return;
        }
        if ((flags & 16) != 0)
        {
            // polygon mesh: M rows of N vertices
            int mCount = e.Int(71), nCount = e.Int(72);
            var pts = vertices.Select(v => world.Apply(v.Num(10), v.Num(20))).ToList();
            if (mCount < 1 || nCount < 1 || mCount * nCount > pts.Count) return;
            bool closedM = (flags & 1) != 0, closedN = (flags & 32) != 0;
            for (var r = 0; r < mCount; r++) AddPath(pts.GetRange(r * nCount, nCount).ToArray(), closedN, color, lw);
            for (var c = 0; c < nCount; c++) AddPath(Enumerable.Range(0, mCount).Select(r => pts[r * nCount + c]).ToArray(), closedM, color, lw);
            return;
        }

        var is3d = (flags & 8) != 0;
        var list = vertices.Where(v => (v.Int(70) & 16) == 0)   // spline frame control points are not on the curve
            .Select(v => (new Pt(v.Num(10), v.Num(20)), is3d ? 0 : v.Num(42))).ToList();
        if (list.Count == 0) return;
        var closed = (flags & 1) != 0;
        var m = is3d ? world : world.Then(OcsOf(e, e.Num(30)));
        var width = Math.Max(e.Num(40), e.Num(41));
        foreach (var v in vertices) width = Math.Max(width, Math.Max(v.Num(40), v.Num(41)));
        var mapped = Map(m, WithBulges(list, closed));
        if (mapped.Length == 1) { AddDot(mapped[0], color); return; }
        AddPath(mapped, closed, color, lw, width * m.ScaleFactor);
    }

    private void Ellipse(DxfEntity e, Affine world, Rgb color, double lw)
    {
        double cx = e.Num(10), cy = e.Num(20), mx = e.Num(11), my = e.Num(21), mz = e.Num(31), ratio = e.Num(40, 1);
        double nx = e.Num(210), ny = e.Num(220), nz = e.Num(230, 1);
        // minor axis = (N × major) scaled by the ratio, projected on the XY plane
        double ix = ny * mz - nz * my, iy = nz * mx - nx * mz, iz = nx * my - ny * mx;
        var il = Math.Sqrt(ix * ix + iy * iy + iz * iz);
        var ml = Math.Sqrt(mx * mx + my * my + mz * mz);
        if (il < 1e-12 || ml < 1e-12) return;
        ix = ix / il * ml * ratio;
        iy = iy / il * ml * ratio;
        double t0 = e.Num(41), t1 = e.Num(42, TwoPi);
        var sweep = (t1 - t0) % TwoPi;
        if (sweep <= 1e-9) sweep += TwoPi;
        var full = Math.Abs(sweep - TwoPi) < 1e-6;
        var n = Math.Max(4, (int)Math.Ceiling(sweep / (TwoPi / 128)));
        var pts = new List<Pt>(n + 1);
        for (var i = 0; i <= (full ? n - 1 : n); i++)
        {
            var t = t0 + sweep * i / n;
            pts.Add(world.Apply(cx + mx * Math.Cos(t) + ix * Math.Sin(t), cy + my * Math.Cos(t) + iy * Math.Sin(t)));
        }
        AddPath(pts.ToArray(), full, color, lw);
    }

    private void Spline(DxfEntity e, Affine world, Rgb color, double lw)
    {
        var degree = Math.Max(1, e.Int(71, 3));
        var knots = e.All(40).ToArray();
        var weights = e.All(41).ToArray();
        var cx = e.All(10).ToArray();
        var cy = e.All(20).ToArray();
        var control = Enumerable.Range(0, Math.Min(cx.Length, cy.Length)).Select(i => new Pt(cx[i], cy[i])).ToArray();
        var closed = (e.Int(70) & 1) != 0;
        Pt[] pts;
        if (control.Length >= 2)
        {
            pts = Nurbs(control, weights.Length == control.Length ? weights : null, knots, Math.Min(degree, control.Length - 1));
        }
        else
        {
            // only fit points: the curve passes through them; a polyline through them is a fair approximation
            var fx = e.All(11).ToArray();
            var fy = e.All(21).ToArray();
            pts = Enumerable.Range(0, Math.Min(fx.Length, fy.Length)).Select(i => new Pt(fx[i], fy[i])).ToArray();
        }
        AddPath(Map(world, pts), closed && pts.Length > 2 && pts[0] != pts[^1], color, lw);
    }

    /// <summary>Samples a (rational) B-spline with de Boor's algorithm. A knot vector of the wrong length is replaced by a clamped uniform one.</summary>
    internal static Pt[] Nurbs(Pt[] control, double[]? weights, double[] knots, int p)
    {
        var n = control.Length;
        if (knots.Length != n + p + 1)
        {
            knots = new double[n + p + 1];
            for (var i = 0; i < knots.Length; i++) knots[i] = Math.Clamp(i - p, 0, n - p);
        }
        double lo = knots[p], hi = knots[n];
        if (!(hi > lo)) return control;
        var samples = Math.Clamp(n * 12, 24, 4000);
        var result = new Pt[samples + 1];
        var hx = new double[p + 1];
        var hy = new double[p + 1];
        var hw = new double[p + 1];
        for (var s = 0; s <= samples; s++)
        {
            var t = lo + (hi - lo) * s / samples;
            var k = p;
            while (k < n - 1 && knots[k + 1] <= t) k++;
            for (var j = 0; j <= p; j++)
            {
                var w = weights?[k - p + j] ?? 1;
                hx[j] = control[k - p + j].X * w;
                hy[j] = control[k - p + j].Y * w;
                hw[j] = w;
            }
            for (var r = 1; r <= p; r++)
            {
                for (var j = p; j >= r; j--)
                {
                    var i = k - p + j;
                    var denom = knots[i + p - r + 1] - knots[i];
                    var a = denom == 0 ? 0 : (t - knots[i]) / denom;
                    hx[j] = (1 - a) * hx[j - 1] + a * hx[j];
                    hy[j] = (1 - a) * hy[j - 1] + a * hy[j];
                    hw[j] = (1 - a) * hw[j - 1] + a * hw[j];
                }
            }
            var ww = hw[p] == 0 ? 1 : hw[p];
            result[s] = new Pt(hx[p] / ww, hy[p] / ww);
        }
        return result;
    }

    // ------------------------------------------------------------------------------------------------------------------ text

    private void Text(DxfEntity e, Affine world, Rgb color)
    {
        if (e.Type == "ATTRIB" && (e.Int(70) & 1) != 0) return;   // invisible attribute
        var value = DxfText.Plain(e.Str(1));
        var h = e.Num(40, 1);
        var rotation = e.Num(50);
        var wf = e.Num(41, 1);
        if (wf <= 0) wf = 1;
        int hj = e.Int(72), vj = e.Int(e.Type == "ATTRIB" ? 74 : 73);
        var aligned = (hj != 0 || vj != 0) && e.Has(11);
        double x = aligned ? e.Num(11) : e.Num(10), y = aligned ? e.Num(21) : e.Num(20);
        var (ha, va) = hj switch
        {
            1 => (HAlign.Center, VAlign.Baseline),
            2 => (HAlign.Right, VAlign.Baseline),
            3 or 5 => (HAlign.Center, VAlign.Baseline),   // aligned / fit: centred between the two points
            4 => (HAlign.Center, VAlign.Middle),
            _ => (HAlign.Left, VAlign.Baseline),
        };
        if (hj is 3 or 5 && e.Has(11))
        {
            double x1 = e.Num(10), y1 = e.Num(20), x2 = e.Num(11), y2 = e.Num(21);
            (x, y) = ((x1 + x2) / 2, (y1 + y2) / 2);
            rotation = Math.Atan2(y2 - y1, x2 - x1) * 180 / Math.PI;
        }
        if (hj != 4) va = vj switch { 1 => VAlign.Bottom, 2 => VAlign.Middle, 3 => VAlign.Top, _ => va };
        var m = world.Then(OcsOf(e, e.Num(30)));
        AddText(Place(m, new Pt(x, y), h, rotation, wf, ha, va, value, color));
    }

    /// <summary>Maps a text placed in its own coordinates through <paramref name="m"/> (position, direction, height, width factor).</summary>
    private static CadText Place(Affine m, Pt at, double h, double rotationDeg, double wf, HAlign ha, VAlign va, string value, Rgb color)
    {
        var r = rotationDeg * Math.PI / 180;
        var dir = m.Vector(Math.Cos(r), Math.Sin(r));
        var up = m.Vector(-Math.Sin(r), Math.Cos(r));
        var upLen = Math.Sqrt(up.X * up.X + up.Y * up.Y);
        var dirLen = Math.Sqrt(dir.X * dir.X + dir.Y * dir.Y);
        var angle = Math.Atan2(dir.Y, dir.X) * 180 / Math.PI;
        return new CadText(m.Apply(at), h * upLen, angle, upLen > 0 ? wf * dirLen / upLen : wf, ha, va, value, color);
    }

    private void MText(DxfEntity e, Affine world, Rgb color)
    {
        var raw = string.Concat(e.Groups.Where(g => g.Code == 3).Select(g => g.Value)) + e.Str(1);
        var lines = DxfText.MText(raw);
        var h = e.Num(40, 1);
        var rotation = e.Has(11) ? Math.Atan2(e.Num(21), e.Num(11)) * 180 / Math.PI : e.Num(50);
        var attach = Math.Clamp(e.Int(71, 1), 1, 9);
        var ha = ((attach - 1) % 3) switch { 1 => HAlign.Center, 2 => HAlign.Right, _ => HAlign.Left };
        var row = (attach - 1) / 3;   // 0 top, 1 middle, 2 bottom
        var spacing = h * 5.0 / 3.0 * (e.Num(44, 1) is var f && f > 0 ? f : 1);
        var total = h + (lines.Length - 1) * spacing;
        // the first line's baseline, measured down from the insertion point
        var first = row switch { 0 => h, 1 => h - total / 2, _ => h - total };
        var r = rotation * Math.PI / 180;
        double ux = Math.Sin(r), uy = -Math.Cos(r);   // "down" in the text's frame
        double ix = e.Num(10), iy = e.Num(20);
        for (var i = 0; i < lines.Length; i++)
        {
            var down = first + i * spacing;
            AddText(Place(world, new Pt(ix + ux * down, iy + uy * down), h, rotation, 1, ha, VAlign.Baseline, lines[i], color));
        }
    }

    // ------------------------------------------------------------------------------------------------------------------ hatch

    private void Hatch(DxfEntity e, Affine world, Rgb color)
    {
        var g = e.Groups;
        var i = g.FindIndex(x => x.Code == 91);
        if (i < 0) return;
        var loopCount = g[i].Integer;
        i++;
        var loops = new List<Pt[]>();
        double Next(int code, double fallback = 0)
        {
            while (i < g.Count && g[i].Code != code && !IsLoopBoundary(g[i].Code)) i++;
            if (i < g.Count && g[i].Code == code) return g[i++].Number;
            return fallback;
        }
        bool At(int code) => i < g.Count && g[i].Code == code;

        for (var loop = 0; loop < loopCount && i < g.Count; loop++)
        {
            while (i < g.Count && g[i].Code != 92) i++;
            if (i >= g.Count) break;
            var type = g[i++].Integer;
            var pts = new List<Pt>();
            if ((type & 2) != 0)
            {
                var hasBulge = (int)Next(72) != 0;
                var closed = (int)Next(73) != 0;
                var count = (int)Next(93);
                var vertices = new List<(Pt, double)>(count);
                for (var v = 0; v < count && i < g.Count; v++)
                {
                    var x = Next(10);
                    var y = Next(20);
                    var bulge = hasBulge && At(42) ? g[i++].Number : 0;
                    vertices.Add((new Pt(x, y), bulge));
                }
                pts.AddRange(WithBulges(vertices, true));
                _ = closed;
            }
            else
            {
                var edges = (int)Next(93);
                for (var k = 0; k < edges && i < g.Count; k++)
                {
                    while (i < g.Count && g[i].Code != 72) i++;
                    if (i >= g.Count) break;
                    var edgeType = g[i++].Integer;
                    switch (edgeType)
                    {
                        case 1:
                            AppendPoint(pts, new Pt(Next(10), Next(20)));
                            AppendPoint(pts, new Pt(Next(11), Next(21)));
                            break;
                        case 2:
                        {
                            double cx = Next(10), cy = Next(20), r = Next(40), a0 = Next(50), a1 = Next(51);
                            var ccw = (int)Next(73, 1) != 0;
                            var arc = ccw ? ArcPoints(cx, cy, r, Rad(a0), SweepCcw(a0, a1))
                                : ArcPoints(cx, cy, r, Rad(360 - a0), -SweepCcw(360 - a1, 360 - a0));
                            foreach (var p in arc) AppendPoint(pts, p);
                            break;
                        }
                        case 3:
                        {
                            double cx = Next(10), cy = Next(20), mx = Next(11), my = Next(21), ratio = Next(40, 1), a0 = Next(50), a1 = Next(51);
                            var ccw = (int)Next(73, 1) != 0;
                            double start = ccw ? Rad(a0) : Rad(360 - a0), sweep = ccw ? SweepCcw(a0, a1) : -SweepCcw(360 - a1, 360 - a0);
                            var n = Math.Max(4, (int)Math.Ceiling(Math.Abs(sweep) / (TwoPi / 128)));
                            for (var s = 0; s <= n; s++)
                            {
                                var t = start + sweep * s / n;
                                AppendPoint(pts, new Pt(cx + mx * Math.Cos(t) - my * ratio * Math.Sin(t), cy + my * Math.Cos(t) + mx * ratio * Math.Sin(t)));
                            }
                            break;
                        }
                        case 4:
                        {
                            var degree = (int)Next(94, 3);
                            var rational = (int)Next(73) != 0;
                            Next(74);
                            var knotCount = (int)Next(95);
                            var ctrlCount = (int)Next(96);
                            var knots = new double[Math.Max(0, knotCount)];
                            for (var q = 0; q < knots.Length; q++) knots[q] = Next(40);
                            var ctrl = new Pt[Math.Max(0, ctrlCount)];
                            var w = rational ? new double[ctrl.Length] : null;
                            for (var q = 0; q < ctrl.Length; q++)
                            {
                                ctrl[q] = new Pt(Next(10), Next(20));
                                if (w is not null) w[q] = At(42) ? g[i++].Number : 1;
                            }
                            if (ctrl.Length >= 2) foreach (var p in Nurbs(ctrl, w, knots, Math.Clamp(degree, 1, ctrl.Length - 1))) AppendPoint(pts, p);
                            break;
                        }
                    }
                }
            }
            if (pts.Count > 1 && Math.Abs(pts[0].X - pts[^1].X) < 1e-12 && Math.Abs(pts[0].Y - pts[^1].Y) < 1e-12) pts.RemoveAt(pts.Count - 1);
            if (pts.Count >= 3) loops.Add(Map(world.Then(OcsOf(e, e.Num(30))), pts));
        }
        var solid = e.Int(70) == 1;
        AddFill(loops.ToArray(), solid ? 1 : 0.25, color);
    }

    private static bool IsLoopBoundary(int code) => code is 92 or 72 or 97 or 75 or 98;

    private static void AppendPoint(List<Pt> pts, Pt p)
    {
        if (pts.Count > 0 && Math.Abs(pts[^1].X - p.X) < 1e-12 && Math.Abs(pts[^1].Y - p.Y) < 1e-12) return;
        pts.Add(p);
    }

    // ------------------------------------------------------------------------------------------------------------------ blocks

    private void Insert(DxfEntity e, string layer, Rgb color, double lw, Ctx ctx)
    {
        var name = e.Str(2);
        if (_doc.Blocks.TryGetValue(name, out var block) && !block.External && ctx.Depth < MaxDepth && _active.Add(block.Name))
        {
            try
            {
                double sx = e.Num(41, 1), sy = e.Num(42, 1);
                int cols = Math.Max(1, e.Int(70, 1)), rows = Math.Max(1, e.Int(71, 1));
                if ((long)cols * rows > MaxArrayCells) (cols, rows) = (Math.Min(cols, MaxArrayCells), Math.Max(1, MaxArrayCells / Math.Min(cols, MaxArrayCells)));
                double cs = e.Num(44), rs = e.Num(45);
                var placed = ctx.M.Then(OcsOf(e, e.Num(30))).Then(Affine.Translate(e.Num(10), e.Num(20))).Then(Affine.Rotate(e.Num(50)));
                var local = Affine.Scale(sx, sy).Then(Affine.Translate(-block.BaseX, -block.BaseY));
                for (var r = 0; r < rows; r++)
                {
                    for (var c = 0; c < cols; c++)
                    {
                        var m = placed.Then(Affine.Translate(c * cs, r * rs)).Then(local);
                        var child = new Ctx(m, layer, color, lw, ctx.Depth + 1);
                        foreach (var inner in block.Entities) Draw(inner, child);
                    }
                }
            }
            finally
            {
                _active.Remove(block.Name);
            }
        }
        else if (block is null || block.External) Skip(block?.External == true ? "XREF" : "INSERT");

        // attributes belong to the reference, in their own coordinates
        foreach (var attrib in e.Children) Draw(attrib, ctx);
    }

    private void Dimension(DxfEntity e, string layer, Rgb color, double lw, Ctx ctx)
    {
        var name = e.Str(2);
        if (name.Length > 0 && _doc.Blocks.TryGetValue(name, out var block) && ctx.Depth < MaxDepth && _active.Add(block.Name))
        {
            try
            {
                // the dimension's picture is an anonymous block drawn in world coordinates (insertion point 12/22, usually the origin)
                var m = ctx.M.Then(Affine.Translate(e.Num(12), e.Num(22)));
                var child = new Ctx(m, layer, color, lw, ctx.Depth + 1);
                foreach (var inner in block.Entities) Draw(inner, child);
            }
            finally
            {
                _active.Remove(block.Name);
            }
            return;
        }

        // No block (some exporters leave it out): the two measured points and the measurement at the text position.
        var p1 = new Pt(e.Num(13), e.Num(23));
        var p2 = new Pt(e.Num(14), e.Num(24));
        var type = e.Int(70) & 7;
        if (type is 0 or 1 && (e.Has(13) || e.Has(14)))
        {
            AddPath([ctx.M.Apply(p1), ctx.M.Apply(p2)], false, color, lw);
            var text = e.Str(1);
            var measured = Math.Sqrt((p2.X - p1.X) * (p2.X - p1.X) + (p2.Y - p1.Y) * (p2.Y - p1.Y));
            var value = text.Length == 0 || text == "<>" ? FormatMeasure(measured) : DxfText.MText(text.Replace("<>", FormatMeasure(measured)))[0];
            var h = Math.Max(measured / 20, 1e-6);
            AddText(Place(ctx.M, new Pt(e.Num(11), e.Num(21)), h, Math.Atan2(p2.Y - p1.Y, p2.X - p1.X) * 180 / Math.PI, 1, HAlign.Center, VAlign.Middle, value, color));
        }
        else Skip("DIMENSION");
    }

    private static string FormatMeasure(double value) =>
        Math.Round(value, 2).ToString("0.##", System.Globalization.CultureInfo.InvariantCulture);
}
