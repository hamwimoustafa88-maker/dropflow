// SPDX-License-Identifier: GPL-3.0-or-later
using System.Globalization;
using System.Text;

namespace DropFlow.Engines.Pdf.Cad;

/// <summary>A drawing DropFlow cannot read: binary DXF, not a DXF at all, or damaged. The message is for the log; the code is stable.</summary>
internal sealed class DxfException(string code, string message) : Exception(message)
{
    public string Code { get; } = code;
}

/// <summary>One "group": a group code and its value line, exactly as the file has them.</summary>
internal readonly record struct DxfGroup(int Code, string Value)
{
    public double Number => double.TryParse(Value, NumberStyles.Float, CultureInfo.InvariantCulture, out var v) && double.IsFinite(v) ? v : 0;

    public int Integer => int.TryParse(Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var v) ? v
        : (int)Math.Clamp(Number, int.MinValue, int.MaxValue);
}

/// <summary>
/// An entity as a list of groups in file order (interpreted by <see cref="DxfScene"/>). A POLYLINE owns its VERTEX entities and an INSERT
/// its ATTRIB entities (both closed by SEQEND in the file).
/// </summary>
internal sealed class DxfEntity(string type, List<DxfGroup> groups)
{
    public string Type { get; } = type;
    public List<DxfGroup> Groups { get; } = groups;
    public List<DxfEntity> Children { get; } = [];

    public bool Has(int code) => Groups.Exists(g => g.Code == code);

    public string Str(int code, string fallback = "")
    {
        foreach (var g in Groups) if (g.Code == code) return g.Value;
        return fallback;
    }

    public double Num(int code, double fallback = 0)
    {
        foreach (var g in Groups) if (g.Code == code) return g.Number;
        return fallback;
    }

    public int Int(int code, int fallback = 0)
    {
        foreach (var g in Groups) if (g.Code == code) return g.Integer;
        return fallback;
    }

    public IEnumerable<double> All(int code) => Groups.Where(g => g.Code == code).Select(g => g.Number);
}

internal sealed record DxfLayer(string Name, int Color, int? TrueColor, bool Off, bool Frozen, int LineWeight);

internal sealed record DxfBlock(string Name, double BaseX, double BaseY, IReadOnlyList<DxfEntity> Entities, bool External);

/// <summary>What a DXF file holds that DropFlow draws: header values, layers, block definitions and the model-space entities.</summary>
internal sealed class DxfDocument
{
    public string Version { get; set; } = "";
    public string CodePage { get; set; } = "";
    public int InsUnits { get; set; }
    public (double X, double Y)? ExtMin { get; set; }
    public (double X, double Y)? ExtMax { get; set; }
    public Dictionary<string, DxfLayer> Layers { get; } = new(StringComparer.OrdinalIgnoreCase);
    public Dictionary<string, DxfBlock> Blocks { get; } = new(StringComparer.OrdinalIgnoreCase);
    public List<DxfEntity> Entities { get; } = [];
}

/// <summary>
/// Reads ASCII DXF (R12 through 2018): pairs of lines, a group code then its value. Text before R2007 is in the code page named by
/// <c>$DWGCODEPAGE</c> (windows-1256 for Arabic drawings) unless the bytes are valid UTF-8; R2007 and later are UTF-8. Binary DXF is refused.
/// The web app has the same reader in TypeScript (<c>web/src/engine/lib/dxf.ts</c>); keep them in step.
/// </summary>
internal static class DxfReader
{
    static DxfReader() => Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);

    private static readonly byte[] BinarySentinel = "AutoCAD Binary DXF"u8.ToArray();

    public static DxfDocument Read(byte[] bytes) => Parse(Groups(Decode(bytes)));

    /// <summary>Decodes the bytes with the encoding the file declares (see the class summary).</summary>
    public static string Decode(byte[] bytes)
    {
        if (bytes.AsSpan().StartsWith(BinarySentinel))
            throw new DxfException("dxfBinary", "This is a binary DXF file. Save it again as ASCII DXF (any version from R12 to 2018).");
        if (bytes is [0xEF, 0xBB, 0xBF, ..]) return new UTF8Encoding(false).GetString(bytes, 3, bytes.Length - 3);

        var latin = Encoding.Latin1.GetString(bytes, 0, Math.Min(bytes.Length, 64 * 1024));
        var version = HeaderValue(latin, "$ACADVER");
        if (string.CompareOrdinal(version.ToUpperInvariant(), "AC1021") >= 0) return new UTF8Encoding(false).GetString(bytes);

        try
        {
            return new UTF8Encoding(false, throwOnInvalidBytes: true).GetString(bytes);
        }
        catch (DecoderFallbackException)
        {
            // a legacy code page, named by the header
        }
        return CodePageEncoding(HeaderValue(latin, "$DWGCODEPAGE")).GetString(bytes);
    }

    /// <summary>"ANSI_1256" to windows-1256; unknown names give windows-1252 (AutoCAD's default).</summary>
    public static Encoding CodePageEncoding(string name)
    {
        var digits = new string(name.Where(char.IsAsciiDigit).ToArray());
        if (name.StartsWith("ANSI_", StringComparison.OrdinalIgnoreCase) && int.TryParse(digits, out var page))
        {
            try { return Encoding.GetEncoding(page); }
            catch (Exception e) when (e is ArgumentException or NotSupportedException) { /* fall through */ }
        }
        if (name.Equals("UTF8", StringComparison.OrdinalIgnoreCase) || name.Equals("UTF-8", StringComparison.OrdinalIgnoreCase)) return new UTF8Encoding(false);
        return Encoding.GetEncoding(1252);
    }

    /// <summary>The value line after "9 / $NAME / code" in the first part of the file, or "".</summary>
    private static string HeaderValue(string text, string name)
    {
        var at = text.IndexOf(name, StringComparison.Ordinal);
        if (at < 0) return "";
        var lines = text[(at + name.Length)..].Split('\n', 4);
        return lines.Length >= 3 ? lines[2].Trim() : "";
    }

    /// <summary>Splits the text into groups. A code line that is not a number means the file is not ASCII DXF.</summary>
    public static List<DxfGroup> Groups(string text)
    {
        var lines = text.Split('\n');
        var groups = new List<DxfGroup>(lines.Length / 2);
        var i = 0;
        // Skip blank lines before the first group (some writers start with an empty line).
        while (i < lines.Length && lines[i].Trim().Length == 0) i++;
        for (; i + 1 < lines.Length; i += 2)
        {
            var codeText = lines[i].Trim();
            if (codeText.Length == 0 && i + 2 >= lines.Length) break;
            if (!int.TryParse(codeText, NumberStyles.Integer, CultureInfo.InvariantCulture, out var code))
                throw new DxfException("dxfInvalid", $"Not an ASCII DXF file (line {i + 1} should be a group code).");
            var value = lines[i + 1].TrimEnd('\r');
            groups.Add(new DxfGroup(code, code is 1 or 3 ? value : value.Trim()));
            if (code == 0 && value.Trim() == "EOF") break;
        }
        if (groups.Count == 0 || !groups.Exists(g => g.Code == 0 && g.Value == "SECTION"))
            throw new DxfException("dxfInvalid", "Not an ASCII DXF file (no SECTION found).");
        return groups;
    }

    public static DxfDocument Parse(List<DxfGroup> groups)
    {
        var doc = new DxfDocument();
        var i = 0;
        while (i < groups.Count)
        {
            if (groups[i] is not { Code: 0, Value: "SECTION" }) { i++; continue; }
            var name = i + 1 < groups.Count && groups[i + 1].Code == 2 ? groups[i + 1].Value.ToUpperInvariant() : "";
            var end = i + 2;
            while (end < groups.Count && groups[end] is not { Code: 0, Value: "ENDSEC" }) end++;
            var body = groups.GetRange(Math.Min(i + 2, groups.Count), Math.Max(0, end - i - 2));
            switch (name)
            {
                case "HEADER": ReadHeader(doc, body); break;
                case "TABLES": ReadTables(doc, body); break;
                case "BLOCKS": ReadBlocks(doc, body); break;
                case "ENTITIES": doc.Entities.AddRange(Nest(Split(body))); break;
            }
            i = end + 1;
        }
        return doc;
    }

    private static void ReadHeader(DxfDocument doc, List<DxfGroup> body)
    {
        for (var i = 0; i < body.Count; i++)
        {
            if (body[i].Code != 9) continue;
            var name = body[i].Value;
            var values = new List<DxfGroup>();
            for (var j = i + 1; j < body.Count && body[j].Code != 9; j++) values.Add(body[j]);
            double Coord(int code) => values.FirstOrDefault(v => v.Code == code).Number;
            switch (name)
            {
                case "$ACADVER": doc.Version = values.FirstOrDefault().Value ?? ""; break;
                case "$DWGCODEPAGE": doc.CodePage = values.FirstOrDefault().Value ?? ""; break;
                case "$INSUNITS": doc.InsUnits = values.FirstOrDefault().Integer; break;
                case "$EXTMIN": doc.ExtMin = (Coord(10), Coord(20)); break;
                case "$EXTMAX": doc.ExtMax = (Coord(10), Coord(20)); break;
            }
        }
    }

    private static void ReadTables(DxfDocument doc, List<DxfGroup> body)
    {
        foreach (var record in Split(body))
        {
            if (record.Type != "LAYER") continue;
            var name = record.Str(2, "0");
            var color = record.Int(62, 7);
            var flags = record.Int(70);
            int? trueColor = record.Has(420) ? record.Int(420) & 0xFFFFFF : null;
            doc.Layers[name] = new DxfLayer(name, Math.Abs(color) is 0 or > 255 ? 7 : Math.Abs(color), trueColor, color < 0, (flags & 1) != 0, record.Int(370, -3));
        }
    }

    private static void ReadBlocks(DxfDocument doc, List<DxfGroup> body)
    {
        var records = Split(body);
        for (var i = 0; i < records.Count; i++)
        {
            if (records[i].Type != "BLOCK") continue;
            var header = records[i];
            var entities = new List<DxfEntity>();
            var j = i + 1;
            for (; j < records.Count && records[j].Type != "ENDBLK"; j++) entities.Add(records[j]);
            var name = header.Str(2, header.Str(3));
            var external = (header.Int(70) & (4 | 32)) != 0;
            if (name.Length > 0) doc.Blocks[name] = new DxfBlock(name, header.Num(10), header.Num(20), Nest(entities), external);
            i = j;
        }
    }

    /// <summary>Cuts a run of groups into records, each starting at a group with code 0.</summary>
    private static List<DxfEntity> Split(List<DxfGroup> body)
    {
        var records = new List<DxfEntity>();
        for (var i = 0; i < body.Count; i++)
        {
            if (body[i].Code != 0) continue;
            var groups = new List<DxfGroup>();
            var j = i + 1;
            for (; j < body.Count && body[j].Code != 0; j++) groups.Add(body[j]);
            records.Add(new DxfEntity(body[i].Value.ToUpperInvariant(), groups));
            i = j - 1;
        }
        return records;
    }

    /// <summary>Moves VERTEX entities under their POLYLINE and ATTRIB entities under their INSERT; drops SEQEND.</summary>
    private static List<DxfEntity> Nest(List<DxfEntity> flat)
    {
        var result = new List<DxfEntity>(flat.Count);
        for (var i = 0; i < flat.Count; i++)
        {
            var e = flat[i];
            if (e.Type is "SEQEND" or "VERTEX" or "ATTRIB") continue;   // stray pieces without an owner
            result.Add(e);
            var child = e.Type switch { "POLYLINE" => "VERTEX", "INSERT" => "ATTRIB", _ => null };
            if (child is null) continue;
            while (i + 1 < flat.Count && flat[i + 1].Type == child) e.Children.Add(flat[++i]);
            if (i + 1 < flat.Count && flat[i + 1].Type == "SEQEND") i++;
        }
        return result;
    }
}
