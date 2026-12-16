// SPDX-License-Identifier: GPL-3.0-or-later
using System.Text;
using System.Xml.Linq;
using DropFlow.Core.Operations;
using DropFlow.Engines.Pdf.Cad;
using DropFlow.TestSupport;
using ImageMagick;

namespace DropFlow.Engines.Pdf.Tests;

/// <summary>
/// DXF drawings: the reader and the flattened scene checked number by number on the shared fixtures (tests/samples/dxf, also read by the
/// web tests), then SVG, PDF and PNG checked with other readers (XML, PdfPig, Magick.NET).
/// </summary>
public sealed class DxfTests : IDisposable
{
    private readonly TempDir _dir = new();

    public void Dispose() => _dir.Dispose();

    private static string Sample(string name) => Path.Combine(AppContext.BaseDirectory, "samples", "dxf", name);

    private static CadScene Scene(string name) => DxfScene.Build(DxfReader.Read(File.ReadAllBytes(Sample(name))));

    private static void Near(double expected, double actual, double tolerance = 1e-6) =>
        Assert.True(Math.Abs(expected - actual) <= tolerance, $"expected {expected}, got {actual}");

    private static void Near(Pt expected, Pt actual, double tolerance = 1e-6)
    {
        Near(expected.X, actual.X, tolerance);
        Near(expected.Y, actual.Y, tolerance);
    }

    private static readonly Rgb Red = new(255, 0, 0), Yellow = new(255, 255, 0), Green = new(0, 255, 0), Magenta = new(255, 0, 255), Blue = new(0, 0, 255);

    // ---- reading ----------------------------------------------------------------------------------------------------------------

    [Fact]
    public void Binary_dxf_is_refused_with_its_own_code()
    {
        var bytes = Encoding.ASCII.GetBytes("AutoCAD Binary DXF\r\n\u001a\0").Concat(new byte[64]).ToArray();
        var ex = Assert.Throws<DxfException>(() => DxfReader.Read(bytes));
        Assert.Equal("dxfBinary", ex.Code);
    }

    [Theory]
    [InlineData("hello world\nthis is text\n")]
    [InlineData("0\nLINE\n8\n0\n")]   // groups, but no SECTION
    [InlineData("")]
    public void Text_that_is_not_a_dxf_is_refused(string text)
    {
        var ex = Assert.Throws<DxfException>(() => DxfReader.Read(Encoding.UTF8.GetBytes(text)));
        Assert.Equal("dxfInvalid", ex.Code);
    }

    [Fact]
    public void R12_header_layers_and_blocks_are_read_from_a_crlf_file()
    {
        var doc = DxfReader.Read(File.ReadAllBytes(Sample("basic-r12.dxf")));
        Assert.Equal("AC1009", doc.Version);
        Assert.Equal(0, doc.InsUnits);
        Assert.Equal((100.0, 80.0), doc.ExtMax);
        Assert.Equal(["0", "FROZEN", "HIDDEN", "NOTES", "WALLS"], doc.Layers.Keys.Order(StringComparer.Ordinal));
        Assert.True(doc.Layers["HIDDEN"].Off);
        Assert.Equal(3, doc.Layers["HIDDEN"].Color);
        Assert.True(doc.Layers["FROZEN"].Frozen);
        var bolt = doc.Blocks["BOLT"];
        Assert.Equal((5.0, 5.0), (bolt.BaseX, bolt.BaseY));
        Assert.Equal(["CIRCLE", "LINE", "LINE"], bolt.Entities.Select(e => e.Type));
        var polyline = Assert.Single(doc.Entities, e => e.Type == "POLYLINE");
        Assert.Equal(5, polyline.Children.Count);
        Assert.DoesNotContain(doc.Entities, e => e.Type is "VERTEX" or "SEQEND");
    }

    [Fact]
    public void A_2018_file_is_utf8_whatever_its_code_page_says_and_a_cp1256_file_is_windows_1256()
    {
        var modern = DxfReader.Read(File.ReadAllBytes(Sample("modern-2018.dxf")));
        Assert.Equal("AC1032", modern.Version);
        Assert.Equal(4, modern.InsUnits);
        Assert.Contains(modern.Entities, e => e.Type == "TEXT" && e.Str(1) == "مخطط الطابق الأول");

        var legacy = DxfReader.Read(File.ReadAllBytes(Sample("arabic-cp1256.dxf")));
        Assert.Equal("ANSI_1256", legacy.CodePage);
        Assert.Contains(legacy.Entities, e => e.Type == "TEXT" && e.Str(1) == "غرفة النوم");
    }

    // ---- text codes -------------------------------------------------------------------------------------------------------------

    [Theory]
    [InlineData("Ø %%c20 %%d %%p0.1 100%%%", "Ø Ø20 ° ±0.1 100%")]
    [InlineData("%%uUnderlined%%u", "Underlined")]
    [InlineData("\\U+0645\\U+0631\\U+062D\\U+0628\\U+0627", "مرحبا")]
    [InlineData("%%065BC", "ABC")]
    public void Text_codes_become_characters(string raw, string expected) => Assert.Equal(expected, DxfText.Plain(raw));

    [Fact]
    public void Mtext_formatting_is_removed_and_paragraphs_become_lines()
    {
        var lines = DxfText.MText("{\\fArial|b1|i0;Room \\L101\\l}\\P\\C1;Arabic: \\U+0645\\U+0637\\U+0628\\U+062E\\P\\S1/2; inch\\~x\\\\y\\{z\\}");
        Assert.Equal(["Room 101", "Arabic: مطبخ", "1/2 inch x\\y{z}"], lines);
        Assert.Equal(["a", "b"], DxfText.MText("{\\H2.5x;a}\\Pb"));
        Assert.Equal(["+0.1/-0.2"], DxfText.MText("\\S+0.1^-0.2;"));
    }

    // ---- colours ----------------------------------------------------------------------------------------------------------------

    [Fact]
    public void Aci_colours_match_the_autocad_table()
    {
        Assert.Equal(Red, Aci.Color(1));
        Assert.Equal(Yellow, Aci.Color(2));
        Assert.Equal(Green, Aci.Color(3));
        Assert.Equal(new Rgb(0, 255, 255), Aci.Color(4));
        Assert.Equal(Blue, Aci.Color(5));
        Assert.Equal(Magenta, Aci.Color(6));
        Assert.Equal(Rgb.Black, Aci.Color(7));   // white on a black screen, black on paper
        Assert.Equal(new Rgb(0x41, 0x41, 0x41), Aci.Color(8));
        Assert.Equal(new Rgb(0x80, 0x80, 0x80), Aci.Color(9));
        Assert.Equal(new Rgb(255, 0, 0), Aci.Color(10));
        Assert.Equal(new Rgb(255, 170, 170), Aci.Color(11));
        Assert.Equal(new Rgb(189, 0, 0), Aci.Color(12));
        Assert.Equal(new Rgb(255, 63, 0), Aci.Color(20));
        Assert.Equal(new Rgb(0, 255, 0), Aci.Color(90));
        Assert.Equal(new Rgb(0, 0, 255), Aci.Color(170));
        Assert.Equal(new Rgb(0x33, 0x33, 0x33), Aci.Color(250));
        Assert.Equal(new Rgb(255, 255, 255), Aci.Color(255));
    }

    // ---- geometry helpers -------------------------------------------------------------------------------------------------------

    [Fact]
    public void A_bulge_of_one_is_a_counter_clockwise_half_circle()
    {
        var pts = DxfScene.Bulge(new Pt(40, 60), new Pt(60, 60), 1).ToList();
        Assert.NotEmpty(pts);
        foreach (var p in pts) Near(10, Math.Sqrt((p.X - 50) * (p.X - 50) + (p.Y - 60) * (p.Y - 60)), 1e-9);
        Assert.All(pts, p => Assert.True(p.Y <= 60 + 1e-9));   // going east, counter-clockwise passes south
        Assert.Contains(pts, p => Math.Abs(p.X - 50) < 1e-9 && Math.Abs(p.Y - 50) < 1e-9);
    }

    [Fact]
    public void A_clamped_cubic_spline_is_the_bezier_curve()
    {
        Pt[] control = [new(10, 80), new(30, 100), new(70, 60), new(90, 80)];
        var pts = DxfScene.Nurbs(control, null, [0, 0, 0, 0, 1, 1, 1, 1], 3);
        Near(new Pt(10, 80), pts[0]);
        Near(new Pt(90, 80), pts[^1]);
        Near(new Pt(50, 80), pts[pts.Length / 2], 1e-9);
        // a wrong knot vector is replaced by a clamped uniform one: same curve here
        var fixedUp = DxfScene.Nurbs(control, null, [0, 1], 3);
        Near(pts[pts.Length / 2], fixedUp[fixedUp.Length / 2], 1e-9);
    }

    [Fact]
    public void The_ocs_of_a_downward_extrusion_mirrors_x()
    {
        var m = Affine.Ocs(0, 0, -1);
        Near(new Pt(-20, 35), m.Apply(20, 35));
        Assert.True(m.IsSimilarity);
        Near(1, m.ScaleFactor);
    }

    // ---- the R12 fixture --------------------------------------------------------------------------------------------------------

    [Fact]
    public void R12_scene_has_exactly_the_visible_model_space_items()
    {
        var scene = Scene("basic-r12.dxf");
        // 1 circle + 1 bolt + 6 arrayed bolts; 2 lines + arc + polyline + 2 + 12 bolt lines
        Assert.Equal(8, scene.Prims.OfType<CadCircle>().Count());
        Assert.Equal(18, scene.Prims.OfType<CadPath>().Count());
        Assert.Equal(2, scene.Prims.OfType<CadText>().Count());
        Assert.Single(scene.Prims.OfType<CadDot>());
        Assert.Single(scene.Prims.OfType<CadFill>());
        Assert.Equal("IMAGE", scene.SkippedSummary);

        // off layer, frozen layer, frozen insert and paper space are not drawn: the extents are the visible drawing
        Near(0, scene.Bounds.MinX);
        Near(0, scene.Bounds.MinY);
        Near(100, scene.Bounds.MaxX);
        Near(80, scene.Bounds.MaxY);   // top of the centred 2-unit text at y = 78
        Assert.Null(scene.MmPerUnit);
    }

    [Fact]
    public void R12_block_references_are_scaled_rotated_arrayed_and_coloured_by_layer_and_block()
    {
        var scene = Scene("basic-r12.dxf");
        var circles = scene.Prims.OfType<CadCircle>().ToList();

        // scaled 2x at (10,10) on layer WALLS: ByBlock circle takes the insert's ByLayer colour (red), radius 2 -> 4
        var big = Assert.Single(circles, c => c.Radius is > 3.5 and < 5);
        Near(new Pt(10, 10), big.Center);
        Near(4, big.Radius);
        Assert.Equal(Red, big.Color);
        var paths = scene.Prims.OfType<CadPath>().ToList();
        Assert.Contains(paths, p => p.Color == Red && p.Points.Length == 2 && Close(p.Points[0], new Pt(6, 10)) && Close(p.Points[1], new Pt(14, 10)));
        Assert.Contains(paths, p => p.Color == Green && p.Points.Length == 2 && Close(p.Points[0], new Pt(10, 6)) && Close(p.Points[1], new Pt(10, 14)));

        // 3 columns x 2 rows, spacing 10 / 5, rotated 90 degrees: offsets turn with the block
        var arrayed = circles.Where(c => c.Color == Magenta).Select(c => (Math.Round(c.Center.X, 6), Math.Round(c.Center.Y, 6))).Order().ToList();
        Assert.Equal([(25.0, 10.0), (25.0, 20.0), (25.0, 30.0), (30.0, 10.0), (30.0, 20.0), (30.0, 30.0)], arrayed);
        Assert.All(circles.Where(c => c.Color == Magenta), c => Near(2, c.Radius));

        var plain = Assert.Single(circles, c => c.Color == Blue);
        Near(new Pt(50, 30), plain.Center);
        Near(10, plain.Radius);
    }

    [Fact]
    public void R12_polyline_bulge_text_codes_solid_and_point()
    {
        var scene = Scene("basic-r12.dxf");
        var polyline = Assert.Single(scene.Prims.OfType<CadPath>(), p => p.Closed);
        Assert.Equal(Red, polyline.Color);
        Near(50, polyline.Points.Min(p => p.Y), 1e-9);     // the half circle between (40,60) and (60,60) dips to y = 50
        Assert.Contains(polyline.Points, p => Close(p, new Pt(0, 70)));

        var texts = scene.Prims.OfType<CadText>().ToList();
        var plan = Assert.Single(texts, t => t.Value == "Plan 1:100 Ø20");
        Assert.Equal((HAlign.Left, VAlign.Baseline), (plan.H, plan.V));
        Near(2.5, plan.Height);
        Assert.Equal(Green, plan.Color);
        var centred = Assert.Single(texts, t => t.Value == "Centred");
        Assert.Equal(HAlign.Center, centred.H);
        Near(new Pt(50, 78), centred.At);

        var solid = Assert.Single(scene.Prims.OfType<CadFill>());
        Assert.Equal(Yellow, solid.Color);
        Assert.Equal([new Pt(70, 5), new Pt(80, 5), new Pt(80, 15), new Pt(70, 15)], solid.Loops[0]);

        Near(new Pt(90, 10), Assert.Single(scene.Prims.OfType<CadDot>()).At);
    }

    // ---- the 2018 fixture -------------------------------------------------------------------------------------------------------

    [Fact]
    public void Modern_scene_resolves_true_colours_line_weights_and_skips_what_it_cannot_draw()
    {
        var scene = Scene("modern-2018.dxf");
        Near(1, scene.MmPerUnit!.Value);
        Assert.Equal("3DSOLID", scene.SkippedSummary);

        var outline = Assert.Single(scene.Prims.OfType<CadPath>(), p => p.Closed && p.Color == new Rgb(0x00, 0x80, 0xFF));
        Near(0.5, outline.LineWeightMm);
        Near(0, outline.Points.Min(p => p.X), 1e-9);
        Near(100, outline.Points.Max(p => p.X), 1e-9);
        Near(70, outline.Points.Max(p => p.Y), 1e-9);
        // the rounded corner at (90,0)-(100,10) runs around (90,10)
        Assert.Contains(outline.Points, p => Math.Abs(p.X - (90 + 10 * Math.Cos(-Math.PI / 4))) < 0.3 && Math.Abs(p.Y - (10 + 10 * Math.Sin(-Math.PI / 4))) < 0.3);
        Assert.All(outline.Points.Where(p => p.X > 90 && p.Y < 10), p => Near(10, Math.Sqrt((p.X - 90) * (p.X - 90) + (p.Y - 10) * (p.Y - 10)), 1e-9));

        var orange = Assert.Single(scene.Prims.OfType<CadPath>(), p => p.Color == new Rgb(0xFF, 0x80, 0x00));
        Near(0.35, orange.LineWeightMm);
    }

    [Fact]
    public void Modern_scene_mirrored_circle_and_arc_ellipse_and_spline()
    {
        var scene = Scene("modern-2018.dxf");
        var circle = Assert.Single(scene.Prims.OfType<CadCircle>());
        Near(new Pt(20, 35), circle.Center);
        Near(5, circle.Radius);

        var greens = scene.Prims.OfType<CadPath>().Where(p => p.Color == Green).ToList();
        var arc = Assert.Single(greens);
        Near(new Pt(75, 35), arc.Points[0], 1e-9);
        Near(new Pt(80, 40), arc.Points[^1], 1e-9);
        Assert.All(arc.Points, p => Assert.True(p.X <= 80 + 1e-9 && p.Y >= 35 - 1e-9));

        var ellipse = Assert.Single(scene.Prims.OfType<CadPath>(), p => p.Color == new Rgb(0, 255, 255));
        Assert.False(ellipse.Closed);
        Near(new Pt(70, 35), ellipse.Points[0], 1e-9);
        Near(new Pt(30, 35), ellipse.Points[^1], 1e-9);
        Near(45, ellipse.Points.Max(p => p.Y), 1e-9);

        var spline = Assert.Single(scene.Prims.OfType<CadPath>(), p => p.Color == Magenta);
        Near(new Pt(10, 80), spline.Points[0], 1e-9);
        Near(new Pt(90, 80), spline.Points[^1], 1e-9);
        Near(new Pt(50, 80), spline.Points[spline.Points.Length / 2], 1e-9);
    }

    [Fact]
    public void Modern_scene_text_mtext_attribute_and_dimension()
    {
        var scene = Scene("modern-2018.dxf");
        var texts = scene.Prims.OfType<CadText>().ToList();
        Assert.Equal(new[] { "1/2 inch", "100", "Arabic: مطبخ", "D-01", "Room 101", "مخطط الطابق الأول" }.Order(StringComparer.Ordinal),
            texts.Select(t => t.Value).Order(StringComparer.Ordinal));

        // MTEXT attached top-left: baselines one line (5/3 of the height) apart, the first one capital height below the insertion point
        var room = Assert.Single(texts, t => t.Value == "Room 101");
        Near(new Pt(60, -22.5), room.At, 1e-9);
        var kitchen = Assert.Single(texts, t => t.Value == "Arabic: مطبخ");
        Near(new Pt(60, -22.5 - 2.5 * 5 / 3), kitchen.At, 1e-9);

        // the dimension is drawn from its block, in the dimension layer's colour (ByBlock -> ByLayer -> yellow)
        var dimensionText = Assert.Single(texts, t => t.Value == "100");
        Assert.Equal(Yellow, dimensionText.Color);
        Assert.Equal((HAlign.Center, VAlign.Baseline), (dimensionText.H, dimensionText.V));
        Assert.Contains(scene.Prims.OfType<CadPath>(), p => p.Color == Yellow && Close(p.Points[0], new Pt(0, -10)) && Close(p.Points[^1], new Pt(100, -10)));
        Assert.Equal(2, scene.Prims.OfType<CadFill>().Count(f => f.Color == Yellow));   // the two arrow heads

        // the door: rotated 90 degrees, ByBlock line in the insert's red; its attribute is drawn, the definition is not
        Assert.Contains(scene.Prims.OfType<CadPath>(), p => p.Color == Red && p.Points.Length == 2 && Close(p.Points[0], new Pt(100, 30)) && Close(p.Points[1], new Pt(100, 40)));
        var swing = Assert.Single(scene.Prims.OfType<CadPath>(), p => p.Points.Length > 2 && Close(p.Points[0], new Pt(100, 40)));
        Near(new Pt(90, 30), swing.Points[^1], 1e-9);
        Assert.Equal(new Rgb(0x00, 0x80, 0xFF), swing.Color);   // ByLayer on layer 0 inside a block: the colour of the insert's layer (Outline)
        Assert.DoesNotContain(texts, t => t.Value == "D-00");
    }

    [Fact]
    public void Modern_scene_hatches_solid_with_a_hole_and_pattern_as_a_pale_fill()
    {
        var scene = Scene("modern-2018.dxf");
        var fills = scene.Prims.OfType<CadFill>().Where(f => f.Color != Yellow).ToList();
        var solid = Assert.Single(fills, f => f.Opacity == 1);
        Assert.Equal(new Rgb(0x41, 0x41, 0x41), solid.Color);
        Assert.Equal(2, solid.Loops.Length);
        Assert.Equal([new Pt(110, 0), new Pt(130, 0), new Pt(130, 20), new Pt(110, 20)], solid.Loops[0]);
        Assert.Equal(4, solid.Loops[1].Length);

        var pattern = Assert.Single(fills, f => f.Opacity < 1);
        Assert.Equal(Red, pattern.Color);
        Near(10, pattern.Loops[0].Max(p => p.Y), 1e-9);
        Near(140, pattern.Loops[0].Min(p => p.X), 1e-9);
        Near(160, pattern.Loops[0].Max(p => p.X), 1e-9);
    }

    [Fact]
    public void Layout_prints_unitless_drawings_on_a3_and_millimetre_drawings_at_true_size()
    {
        var r12 = CadLayout.For(Scene("basic-r12.dxf"));
        Assert.False(r12.TrueScale);
        Near(4, r12.Scale);
        Near(420, r12.PaperWidthMm);
        Near(340, r12.PaperHeightMm);

        var modern = CadLayout.For(Scene("modern-2018.dxf"));
        Assert.True(modern.TrueScale);
        Near(1, modern.Scale);

        var metres = CadLayout.For(Scene("arabic-cp1256.dxf"));
        Assert.False(metres.TrueScale);   // 10 m does not fit on A0 at 1:1
        Near(400, (metres.MaxX - metres.MinX) * metres.Scale, 1e-9);
    }

    // ---- converters -------------------------------------------------------------------------------------------------------------

    [Fact]
    public void Dxf_converts_to_svg_pdf_and_png_in_process_and_nothing_else()
    {
        foreach (var target in CadTools.Targets)
        {
            var owner = Assert.Single(Kit.Converters, c => c.Supports($"convert:{target}", "dxf"));
            Assert.Equal(EngineId.None, owner.EngineFor($"convert:{target}"));
            Assert.Empty(owner.OptionsFor($"convert:{target}"));
        }
        Assert.DoesNotContain(Kit.Converters, c => c.Supports("convert:dxf", "dxf") || c.Supports("convert:dwg", "dxf") || c.Supports("convert:svg", "dwg"));
    }

    [Fact]
    public async Task Svg_has_the_drawing_extents_as_viewbox_with_y_flipped_and_every_item()
    {
        var input = Copy("basic-r12.dxf", "مخطط.dxf");
        var result = await Kit.Ok(Kit.RunAsync("convert:svg", [input]));
        Assert.Equal(_dir.Combine("مخطط (converted).svg"), result.Outputs[0]);
        Assert.Equal("note.cad.skipped|IMAGE", result.Note);

        var svg = XDocument.Load(result.Outputs[0]).Root!;
        XNamespace ns = "http://www.w3.org/2000/svg";
        // 10 mm margin on paper = 2.5 drawing units at 4 mm per unit
        Assert.Equal("-2.5 -82.5 105 85", svg.Attribute("viewBox")!.Value);
        Assert.Equal("420mm", svg.Attribute("width")!.Value);
        Assert.Equal("340mm", svg.Attribute("height")!.Value);
        Assert.Equal(8 + 1, svg.Descendants(ns + "circle").Count());   // circles + the point
        Assert.Equal(17, svg.Descendants(ns + "polyline").Count());
        Assert.Single(svg.Descendants(ns + "polygon"));
        Assert.Single(svg.Descendants(ns + "path"));
        Assert.Contains(svg.Descendants(ns + "polyline"), p => p.Attribute("points")!.Value == "0,0 100,0" && p.Attribute("stroke")!.Value == "#ff0000");
        var centred = Assert.Single(svg.Descendants(ns + "text"), t => t.Value == "Centred");
        Assert.Equal("translate(50 -78)", centred.Attribute("transform")!.Value);
        Assert.Equal("middle", centred.Attribute("text-anchor")!.Value);
    }

    [Fact]
    public async Task Arabic_text_reaches_the_svg_in_logical_order_and_the_pdf_page_has_the_paper_size()
    {
        var input = Copy("modern-2018.dxf", "floor plan.dxf");
        var svgResult = await Kit.Ok(Kit.RunAsync("convert:svg", [input]));
        var svg = XDocument.Load(svgResult.Outputs[0]).Root!;
        var texts = svg.Descendants().Where(e => e.Name.LocalName == "text").Select(t => t.Value).ToList();
        Assert.Contains("مخطط الطابق الأول", texts);
        Assert.Contains("Arabic: مطبخ", texts);
        Assert.StartsWith("1", svg.Attribute("width")!.Value);   // true size: about 18 cm wide

        var pdfResult = await Kit.Ok(Kit.RunAsync("convert:pdf", [input]));
        var layout = CadLayout.For(Scene("modern-2018.dxf"));
        using var pdf = UglyToad.PdfPig.PdfDocument.Open(pdfResult.Outputs[0]);
        var page = pdf.GetPage(1);
        Near(layout.PaperWidthMm * 72 / 25.4, page.Width, 0.01);
        Near(layout.PaperHeightMm * 72 / 25.4, page.Height, 0.01);
        Assert.Contains("Room 101", page.Text);
        Assert.Contains("D-01", page.Text);
        Assert.Empty(page.GetImages());   // vectors, not a picture
    }

    [Fact]
    public async Task Pdf_of_the_r12_drawing_is_a3_sized_with_its_text()
    {
        var input = Copy("basic-r12.dxf", "plan.dxf");
        var result = await Kit.Ok(Kit.RunAsync("convert:pdf", [input]));
        using var pdf = UglyToad.PdfPig.PdfDocument.Open(result.Outputs[0]);
        var page = pdf.GetPage(1);
        Near(420 * 72 / 25.4, page.Width, 0.01);
        Near(340 * 72 / 25.4, page.Height, 0.01);
        Assert.Contains("Plan 1:100 Ø20", page.Text);
        Assert.Contains("Centred", page.Text);
    }

    [Fact]
    public async Task Png_is_about_2400_pixels_wide_with_the_drawing_colours_in_the_right_places()
    {
        var input = Copy("basic-r12.dxf", "plan.dxf");
        var result = await Kit.Ok(Kit.RunAsync("convert:png", [input]));
        using var image = new MagickImage(result.Outputs[0]);
        Assert.InRange((int)image.Width, 2380, 2420);
        Assert.InRange((int)image.Height, 1920, 1960);   // 340 / 420 of the width

        var layout = CadLayout.For(Scene("basic-r12.dxf"));
        var pxPerMm = image.Width / layout.PaperWidthMm;
        (int X, int Y) Px(double x, double y)
        {
            var (mx, my) = layout.Paper(new Pt(x, y));
            return ((int)Math.Round(mx * pxPerMm), (int)Math.Round(my * pxPerMm));
        }
        using var pixels = image.GetPixels();
        // thin lines are anti-aliased: look for the colour within two pixels of where the line runs
        bool Near2((int X, int Y) p, Func<IMagickColor<byte>, bool> wanted)
        {
            for (var dy = -2; dy <= 2; dy++)
                for (var dx = -2; dx <= 2; dx++)
                    if (wanted(pixels.GetPixel(p.X + dx, p.Y + dy).ToColor()!)) return true;
            return false;
        }

        Assert.True(Near2(Px(50, 0), c => c.R > 200 && c.G < c.R - 60 && c.B < c.R - 60), "the red wall along y = 0 (a hairline, so anti-aliased pink)");
        Assert.True(Near2(Px(75, 10), c => c.R > 200 && c.G > 200 && c.B < 80), "inside the yellow SOLID");
        Assert.True(Near2(Px(60, 30), c => c.B > 200 && c.R < 80 && c.G < 80), "on the blue circle (centre 50,30, radius 10)");
        var paper = pixels.GetPixel(Px(50, 30).X, Px(50, 30).Y).ToColor()!;
        Assert.True(paper.R > 240 && paper.G > 240 && paper.B > 240, $"the circle's empty middle is white paper: {paper}");
    }

    [Fact]
    public async Task Outputs_never_overwrite_and_an_existing_name_gets_a_number()
    {
        var input = Copy("arabic-cp1256.dxf", "غرفة.dxf");
        var first = await Kit.Ok(Kit.RunAsync("convert:svg", [input]));
        var second = await Kit.Ok(Kit.RunAsync("convert:svg", [input]));
        Assert.NotEqual(first.Outputs[0], second.Outputs[0]);
        Assert.Equal(File.ReadAllText(first.Outputs[0]), File.ReadAllText(second.Outputs[0]));
        Assert.Contains("غرفة النوم", File.ReadAllText(first.Outputs[0], Encoding.UTF8));
        Assert.Equal(File.ReadAllBytes(Sample("arabic-cp1256.dxf")), File.ReadAllBytes(input));
    }

    [Fact]
    public async Task Binary_damaged_and_empty_drawings_fail_with_translatable_reasons_and_leave_nothing()
    {
        var binary = _dir.Combine("binary.dxf");
        File.WriteAllBytes(binary, Encoding.ASCII.GetBytes("AutoCAD Binary DXF\r\n\u001a\0").Concat(new byte[100]).ToArray());
        Assert.Equal("note.cad.binary", (await Kit.RunAsync("convert:pdf", [binary])).Error);

        var damaged = _dir.Combine("damaged.dxf");
        File.WriteAllText(damaged, "0\nSECTION\n2\nENTITIES\nnot a code\nLINE\n");
        Assert.Equal("note.cad.invalid", (await Kit.RunAsync("convert:svg", [damaged])).Error);

        var empty = _dir.Combine("empty.dxf");
        File.WriteAllText(empty, "0\nSECTION\n2\nENTITIES\n0\nENDSEC\n0\nEOF\n");
        Assert.Equal("note.cad.empty", (await Kit.RunAsync("convert:png", [empty])).Error);

        Assert.Equal(["binary.dxf", "damaged.dxf", "empty.dxf"], Kit.FilesIn(_dir.Path));
    }

    [Fact]
    public async Task Cancellation_stops_the_job_and_leaves_no_output()
    {
        var input = Copy("modern-2018.dxf", "plan.dxf");
        using var cts = new CancellationTokenSource();
        cts.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => Kit.RunAsync("convert:pdf", [input], ct: cts.Token));
        Assert.Equal(["plan.dxf"], Kit.FilesIn(_dir.Path));
    }

    private string Copy(string sample, string name)
    {
        var path = _dir.Combine(name);
        File.Copy(Sample(sample), path);
        return path;
    }

    private static bool Close(Pt a, Pt b) => Math.Abs(a.X - b.X) < 1e-6 && Math.Abs(a.Y - b.Y) < 1e-6;
}
