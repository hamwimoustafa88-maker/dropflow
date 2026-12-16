// SPDX-License-Identifier: GPL-3.0-or-later
using System.Security;
using System.Text;

namespace DropFlow.Engines.Pdf.Cad;

/// <summary>
/// The scene as SVG. Coordinates are the drawing's own (x as is, y negated so up stays up): the viewBox is the drawing's extents plus a
/// margin, and width/height give the paper size of <see cref="CadLayout"/> in millimetres. Line weights become stroke widths on that paper.
/// </summary>
internal static class CadSvgWriter
{
    public static string Write(CadScene scene, CadLayout layout, string title)
    {
        var d = Math.Max(layout.Decimals, 0);
        string N(double v) => CadLayout.Num(v, d);
        var m = CadLayout.MarginMm / layout.Scale;
        var sb = new StringBuilder(1024 + scene.Prims.Count * 64);
        sb.Append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
        sb.Append("<svg xmlns=\"http://www.w3.org/2000/svg\" version=\"1.1\"")
          .Append(" width=\"").Append(CadLayout.Num(layout.PaperWidthMm, 2)).Append("mm\"")
          .Append(" height=\"").Append(CadLayout.Num(layout.PaperHeightMm, 2)).Append("mm\"")
          .Append(" viewBox=\"").Append(N(layout.MinX - m)).Append(' ').Append(N(-layout.MaxY - m)).Append(' ')
          .Append(N(layout.MaxX - layout.MinX + 2 * m)).Append(' ').Append(N(layout.MaxY - layout.MinY + 2 * m)).Append('"')
          .Append(" font-family=\"Arial, Tahoma, 'Segoe UI', sans-serif\" xml:space=\"preserve\">\n");
        sb.Append("<title>").Append(SecurityElement.Escape(title)).Append("</title>\n");
        sb.Append("<rect x=\"").Append(N(layout.MinX - m)).Append("\" y=\"").Append(N(-layout.MaxY - m))
          .Append("\" width=\"").Append(N(layout.MaxX - layout.MinX + 2 * m)).Append("\" height=\"").Append(N(layout.MaxY - layout.MinY + 2 * m))
          .Append("\" fill=\"#ffffff\"/>\n");
        sb.Append("<g fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n");

        foreach (var prim in scene.Prims)
        {
            var stroke = N(layout.StrokeMm(prim) / layout.Scale);
            switch (prim)
            {
                case CadPath p:
                    sb.Append(p.Closed ? "<polygon points=\"" : "<polyline points=\"");
                    for (var i = 0; i < p.Points.Length; i++)
                    {
                        if (i > 0) sb.Append(' ');
                        sb.Append(N(p.Points[i].X)).Append(',').Append(N(-p.Points[i].Y));
                    }
                    sb.Append("\" stroke=\"").Append(p.Color.Hex).Append("\" stroke-width=\"").Append(stroke).Append("\"/>\n");
                    break;
                case CadCircle c:
                    sb.Append("<circle cx=\"").Append(N(c.Center.X)).Append("\" cy=\"").Append(N(-c.Center.Y)).Append("\" r=\"").Append(N(c.Radius))
                      .Append("\" stroke=\"").Append(c.Color.Hex).Append("\" stroke-width=\"").Append(stroke).Append("\"/>\n");
                    break;
                case CadFill f:
                    sb.Append("<path d=\"");
                    foreach (var loop in f.Loops)
                    {
                        for (var i = 0; i < loop.Length; i++)
                            sb.Append(i == 0 ? "M" : " L").Append(N(loop[i].X)).Append(' ').Append(N(-loop[i].Y));
                        sb.Append(" Z ");
                    }
                    sb.Length--;
                    sb.Append("\" fill=\"").Append(f.Color.Hex).Append("\" fill-rule=\"evenodd\" stroke=\"none\"");
                    if (f.Opacity < 1) sb.Append(" fill-opacity=\"").Append(CadLayout.Num(f.Opacity, 2)).Append('"');
                    sb.Append("/>\n");
                    break;
                case CadDot dot:
                    sb.Append("<circle cx=\"").Append(N(dot.At.X)).Append("\" cy=\"").Append(N(-dot.At.Y)).Append("\" r=\"")
                      .Append(N(CadLayout.HairlineMm * 2 / layout.Scale)).Append("\" fill=\"").Append(dot.Color.Hex).Append("\" stroke=\"none\"/>\n");
                    break;
                case CadText t:
                    sb.Append("<text transform=\"translate(").Append(N(t.At.X)).Append(' ').Append(N(-t.At.Y)).Append(')');
                    if (Math.Abs(t.Rotation) > 1e-9) sb.Append(" rotate(").Append(CadLayout.Num(-t.Rotation, 4)).Append(')');
                    if (Math.Abs(t.WidthFactor - 1) > 1e-6) sb.Append(" scale(").Append(CadLayout.Num(t.WidthFactor, 4)).Append(" 1)");
                    sb.Append('"');
                    var shift = CadLayout.BaselineShift(t.V) * t.Height;
                    if (shift != 0) sb.Append(" y=\"").Append(N(shift)).Append('"');
                    sb.Append(" font-size=\"").Append(N(t.Height * CadLayout.EmPerCapHeight)).Append('"');
                    if (t.H != HAlign.Left) sb.Append(" text-anchor=\"").Append(t.H == HAlign.Center ? "middle" : "end").Append('"');
                    sb.Append(" fill=\"").Append(t.Color.Hex).Append("\" stroke=\"none\">").Append(Escape(t.Value)).Append("</text>\n");
                    break;
            }
        }
        sb.Append("</g>\n</svg>\n");
        return sb.ToString();
    }

    /// <summary>XML text: markup characters escaped, control characters (not allowed in XML) dropped.</summary>
    private static string Escape(string text) =>
        SecurityElement.Escape(new string(text.Where(c => c >= ' ' || c == '\t').ToArray())) ?? "";
}
