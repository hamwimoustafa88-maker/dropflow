// SPDX-License-Identifier: GPL-3.0-or-later
using System.Text;

namespace DropFlow.Engines.Archive.General.Inspect;

/// <summary>
/// What a file really is, read from its bytes. <paramref name="Format"/> is a technical name ("PNG", "PE32+ EXE", "DOCX"); <paramref name="Kind"/>
/// a family key the report translates (image, audio, video, document, spreadsheet, presentation, ebook, archive, font, executable, library,
/// script, text, data, database, empty, unknown); <paramref name="Ext"/> the usual extension ("" when such files normally have none);
/// <paramref name="Accepts"/> every extension that is right for it. <paramref name="Confident"/> is false for weak signatures, which are never
/// called a wrong extension. <paramref name="TextBased"/> marks text formats (a text file with any text-like extension is fine).
/// </summary>
public sealed record DetectedType(
    string Format,
    string Kind,
    string Ext,
    string Mime,
    IReadOnlyList<string> Accepts,
    bool Confident = true,
    string? Detail = null,
    bool TextBased = false,
    TextEncodingInfo? Encoding = null);

/// <summary>
/// DropFlow's own signature table: images (camera RAW included), PDF, Office and OpenDocument (ZIP entries and OLE2 streams), archives, audio and
/// video containers, fonts, executables (PE, ELF, Mach-O, WebAssembly, Java, DEX), scripts (#!), databases and text formats with their encoding.
/// Works on the first and last 64 KiB of a file only. The website runs a line-by-line port (web/src/engine/lib/inspect/signatures.ts); both are
/// checked against the same fixtures (web/src/engine/__tests__/fixtures/inspect-signatures.json).
/// </summary>
public static class FileSignatures
{
    /// <summary>How many bytes from the start (and from the end) <see cref="Detect"/> looks at.</summary>
    public const int WindowBytes = 65536;

    private static DetectedType T(string format, string kind, string ext, string mime, string[] accepts, string? detail = null) =>
        new(format, kind, ext, mime, accepts, true, detail);

    private static DetectedType Weak(string format, string kind, string ext, string mime, string[] accepts, string? detail = null) =>
        new(format, kind, ext, mime, accepts, false, detail);

    private static readonly string[] TiffFamily = ["tif", "tiff", "dng", "nef", "nrw", "arw", "srw", "sr2", "srf", "pef", "3fr", "erf", "kdc", "dcr", "mos", "iiq", "raw", "rwl", "mef", "gpr"];
    private static readonly string[] Mp4Family = ["mp4", "m4v", "m4a", "m4b", "m4p", "m4r", "mov", "3gp", "3g2", "f4v", "f4a", "mp4v", "dash", "ismv"];
    private static readonly string[] ZipFamily = ["zip", "cbz", "htmlz", "txtz", "jar", "apk", "aab", "xpi", "nupkg", "whl", "vsix", "kmz", "ipa", "appx", "msix", "xapk", "zipx", "sketch", "3mf", "ora", "crx", "mcpack", "mrpack", "pkpass", "aar", "war", "ear"];

    /// <summary>
    /// Every extension some binary signature claims. A text file wearing one of these ("notes.jpg" that is really text) has the wrong extension.
    /// </summary>
    public static readonly IReadOnlySet<string> BinaryExtensions = new HashSet<string>(StringComparer.Ordinal)
    {
        "png", "apng", "jpg", "jpeg", "jpe", "jfif", "gif", "bmp", "dib", "webp", "ico", "cur", "icns", "psd", "psb", "jxl", "jp2", "jpx", "j2k", "j2c", "qoi",
        "dds", "exr", "dcm", "heic", "heif", "avif", "cr2", "cr3", "raf", "orf", "rw2", "tif", "tiff", "dng", "nef", "arw",
        "pdf", "doc", "xls", "ppt", "msi", "docx", "xlsx", "pptx", "odt", "ods", "odp", "odg", "epub", "zip", "rar", "7z", "gz", "tgz", "bz2", "xz",
        "zst", "lz4", "tar", "cab", "iso", "deb", "rpm", "dmg", "mp3", "flac", "ogg", "opus", "oga", "wav", "aiff", "aif", "mid", "midi", "amr", "ape",
        "wv", "tta", "dsf", "dff", "caf", "wma", "wmv", "asf", "flv", "mp4", "m4a", "m4v", "mov", "3gp", "mkv", "mka", "webm", "avi", "mpg", "mpeg",
        "vob", "m2ts", "mts", "ttf", "otf", "woff", "woff2", "ttc", "eot", "exe", "dll", "sys", "so", "dylib", "wasm", "class", "dex", "lnk",
        "sqlite", "db", "swf", "rm", "ogv", "aac", "ac3", "dts", "mobi", "azw3",
    };

    /// <summary>Identifies the file from its first bytes (<paramref name="head"/>) and last bytes (<paramref name="tail"/>).</summary>
    public static DetectedType Detect(ReadOnlySpan<byte> head, ReadOnlySpan<byte> tail, long size)
    {
        var b = head;
        if (size == 0 || b.Length == 0) return new("", "empty", "", "application/octet-stream", [], false);

        // ---- pictures --------------------------------------------------------------------------------------------------------------
        if (Sig(b, [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))
            return T("PNG", "image", "png", "image/png", ["png", "apng"], b.Length >= 24 ? $"{U32BE(b, 16)} × {U32BE(b, 20)}" : null);
        if (Sig(b, [0xFF, 0xD8, 0xFF])) return T("JPEG", "image", "jpg", "image/jpeg", ["jpg", "jpeg", "jpe", "jfif"], JpegSize(b));
        if (Ascii(b, 0, 6) is "GIF87a" or "GIF89a") return T("GIF", "image", "gif", "image/gif", ["gif"], b.Length >= 10 ? $"{U16LE(b, 6)} × {U16LE(b, 8)}" : null);
        if (b.Length >= 26 && b[0] == 0x42 && b[1] == 0x4D && U32LE(b, 6) == 0 && U32LE(b, 14) is 12 or 40 or 52 or 56 or 64 or 108 or 124)
            return T("BMP", "image", "bmp", "image/bmp", ["bmp", "dib"], U32LE(b, 14) == 12 ? null : $"{(int)U32LE(b, 18)} × {Math.Abs((int)U32LE(b, 22))}");
        if (Ascii(b, 0, 4) == "8BPS")
            return T(b.Length >= 6 && U16BE(b, 4) == 2 ? "PSB" : "PSD", "image", "psd", "image/vnd.adobe.photoshop", ["psd", "psb"], b.Length >= 22 ? $"{U32BE(b, 18)} × {U32BE(b, 14)}" : null);
        if (Sig(b, [0x00, 0x00, 0x00, 0x0C, 0x4A, 0x58, 0x4C, 0x20, 0x0D, 0x0A, 0x87, 0x0A]) || Sig(b, [0xFF, 0x0A]))
            return T("JPEG XL", "image", "jxl", "image/jxl", ["jxl"]);
        if (Sig(b, [0x00, 0x00, 0x00, 0x0C, 0x6A, 0x50, 0x20, 0x20, 0x0D, 0x0A, 0x87, 0x0A]))
            return T("JPEG 2000", "image", "jp2", "image/jp2", ["jp2", "jpx", "jpf", "jpm", "j2k"]);
        if (Sig(b, [0xFF, 0x4F, 0xFF, 0x51])) return T("JPEG 2000", "image", "j2k", "image/jp2", ["j2k", "j2c", "jpc", "jp2"]);
        if (Ascii(b, 0, 4) == "qoif") return T("QOI", "image", "qoi", "image/qoi", ["qoi"], b.Length >= 12 ? $"{U32BE(b, 4)} × {U32BE(b, 8)}" : null);
        if (Ascii(b, 0, 4) == "DDS ") return T("DDS", "image", "dds", "image/vnd-ms.dds", ["dds"]);
        if (Sig(b, [0x76, 0x2F, 0x31, 0x01])) return T("OpenEXR", "image", "exr", "image/x-exr", ["exr"]);
        if (Ascii(b, 0, 10) == "#?RADIANCE" || Ascii(b, 0, 6) == "#?RGBE") return T("Radiance HDR", "image", "hdr", "image/vnd.radiance", ["hdr", "pic", "rgbe"]);
        if (Ascii(b, 0, 9) == "SIMPLE  =") return T("FITS", "image", "fits", "image/fits", ["fits", "fit", "fts"]);
        if (Ascii(b, 128, 4) == "DICM") return T("DICOM", "image", "dcm", "application/dicom", ["dcm", "dicom", "dic"]);
        if (Ascii(b, 0, 4) == "icns") return T("ICNS", "image", "icns", "image/icns", ["icns"]);
        if (Ascii(b, 0, 15) == "FUJIFILMCCD-RAW") return T("Fujifilm RAF", "image", "raf", "image/x-fuji-raf", ["raf"]);
        if (Ascii(b, 0, 4) is "IIRO" or "IIRS" or "MMOR") return T("Olympus ORF", "image", "orf", "image/x-olympus-orf", ["orf"]);
        if (Sig(b, [0x49, 0x49, 0x55, 0x00])) return T("Panasonic RW2", "image", "rw2", "image/x-panasonic-rw2", ["rw2", "raw", "rwl"]);
        if (Sig(b, [0x49, 0x49, 0x2A, 0x00]) && Ascii(b, 8, 2) == "CR") return T("Canon CR2", "image", "cr2", "image/x-canon-cr2", ["cr2"]);
        if (Sig(b, [0x49, 0x49, 0x2A, 0x00]) || Sig(b, [0x4D, 0x4D, 0x00, 0x2A]))
            return T("TIFF", "image", "tiff", "image/tiff", TiffFamily);
        if (Sig(b, [0x49, 0x49, 0x2B, 0x00]) || Sig(b, [0x4D, 0x4D, 0x00, 0x2B])) return T("BigTIFF", "image", "tiff", "image/tiff", TiffFamily);
        if (b.Length >= 6 && Sig(b, [0x00, 0x00, 0x01, 0x00]) && U16LE(b, 4) is > 0 and <= 256) return T("ICO", "image", "ico", "image/x-icon", ["ico"]);
        if (b.Length >= 6 && Sig(b, [0x00, 0x00, 0x02, 0x00]) && U16LE(b, 4) is > 0 and <= 256) return T("CUR", "image", "cur", "image/x-win-bitmap", ["cur"]);

        // ---- documents ---------------------------------------------------------------------------------------------------------------
        var pdf = IndexOf(b[..Math.Min(b.Length, 1024)], "%PDF-"u8);
        if (pdf >= 0)
        {
            var version = Ascii(b, pdf + 5, 3);
            return T(version.Length == 3 && char.IsAsciiDigit(version[0]) && version[1] == '.' && char.IsAsciiDigit(version[2]) ? $"PDF {version}" : "PDF",
                "document", "pdf", "application/pdf", ["pdf", "ai", "fdf"]);
        }
        if (Sig(b, [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1])) return Ole(b);
        if (Ascii(b, 0, 5) == "{\\rtf") return T("RTF", "document", "rtf", "application/rtf", ["rtf", "doc", "wri"]) with { TextBased = true };
        if (Ascii(b, 0, 4) == "%!PS") return T("PostScript", "document", "ps", "application/postscript", ["ps", "eps", "epsf", "ai"]) with { TextBased = true };
        if (Sig(b, [0xC5, 0xD0, 0xD3, 0xC6])) return T("EPS", "document", "eps", "application/postscript", ["eps", "epsf"]);
        if (Ascii(b, 60, 8) is "BOOKMOBI" or "TEXtREAd") return T("MOBI", "ebook", "mobi", "application/x-mobipocket-ebook", ["mobi", "azw", "azw3", "prc", "pdb"]);

        // ---- archives (ZIP-based formats first) ------------------------------------------------------------------------------------------
        if (Sig(b, [0x50, 0x4B, 0x03, 0x04]) || Sig(b, [0x50, 0x4B, 0x05, 0x06]) || Sig(b, [0x50, 0x4B, 0x07, 0x08])) return Zip(b, tail);
        if (Sig(b, [0x37, 0x7A, 0xBC, 0xAF, 0x27, 0x1C])) return T("7-Zip", "archive", "7z", "application/x-7z-compressed", ["7z"]);
        if (Ascii(b, 0, 7) == "Rar!\u001a\u0007\u0000") return T("RAR 4", "archive", "rar", "application/vnd.rar", ["rar", "cbr", "r00"]);
        if (Ascii(b, 0, 8) == "Rar!\u001a\u0007\u0001\u0000") return T("RAR 5", "archive", "rar", "application/vnd.rar", ["rar", "cbr"]);
        if (Sig(b, [0x1F, 0x8B, 0x08])) return T("gzip", "archive", "gz", "application/gzip", ["gz", "gzip", "tgz", "svgz", "emz", "wmz", "z"], GzipName(b));
        if (Ascii(b, 0, 3) == "BZh" && b.Length >= 4 && b[3] >= (byte)'1' && b[3] <= (byte)'9') return T("bzip2", "archive", "bz2", "application/x-bzip2", ["bz2", "bzip2", "tbz", "tbz2", "tb2"]);
        if (Sig(b, [0xFD, 0x37, 0x7A, 0x58, 0x5A, 0x00])) return T("XZ", "archive", "xz", "application/x-xz", ["xz", "txz", "lzma"]);
        if (Sig(b, [0x28, 0xB5, 0x2F, 0xFD])) return T("Zstandard", "archive", "zst", "application/zstd", ["zst", "zstd", "tzst"]);
        if (Sig(b, [0x04, 0x22, 0x4D, 0x18])) return T("LZ4", "archive", "lz4", "application/x-lz4", ["lz4"]);
        if (Ascii(b, 0, 4) == "MSCF") return T("Cabinet", "archive", "cab", "application/vnd.ms-cab-compressed", ["cab"]);
        if (Ascii(b, 0, 8) == "!<arch>\n")
            return Ascii(b, 8, 13) == "debian-binary"
                ? T("Debian package", "archive", "deb", "application/vnd.debian.binary-package", ["deb", "udeb", "ddeb"])
                : T("ar", "archive", "a", "application/x-archive", ["a", "ar", "lib"]);
        if (Sig(b, [0xED, 0xAB, 0xEE, 0xDB])) return T("RPM", "archive", "rpm", "application/x-rpm", ["rpm"]);
        if (Ascii(b, 0, 4) == "xar!") return T("XAR", "archive", "xar", "application/x-xar", ["xar", "pkg", "xip"]);
        if (Ascii(b, 257, 5) == "ustar") return T("TAR", "archive", "tar", "application/x-tar", ["tar", "ova", "gem"]);
        if (Ascii(b, 0x8001, 5) == "CD001" || Ascii(b, 0x8801, 5) == "CD001" || Ascii(b, 0x9001, 5) == "CD001")
            return T("ISO 9660", "archive", "iso", "application/x-iso9660-image", ["iso", "img", "cdr"]);
        if (tail.Length >= 512 && Ascii(tail, tail.Length - 512, 4) == "koly") return T("Apple disk image", "archive", "dmg", "application/x-apple-diskimage", ["dmg", "smi", "img"]);

        // ---- containers: ISO media, RIFF, IFF, Matroska, Ogg ----------------------------------------------------------------------------
        if (Ascii(b, 4, 4) == "ftyp") return Iso(b);
        if (Ascii(b, 0, 4) == "RIFF")
        {
            switch (Ascii(b, 8, 4))
            {
                case "WEBP": return T("WebP", "image", "webp", "image/webp", ["webp"], WebpSize(b));
                case "WAVE": return T("WAV", "audio", "wav", "audio/wav", ["wav", "wave", "bwf"]);
                case "AVI ": return T("AVI", "video", "avi", "video/x-msvideo", ["avi", "divx"]);
                case "CDXA": return T("Video CD (MPEG)", "video", "dat", "video/mpeg", ["dat", "mpg", "mpeg"]);
                case "RMID": return T("MIDI", "audio", "mid", "audio/midi", ["mid", "midi", "rmi"]);
                case "ACON": return T("Animated cursor", "image", "ani", "application/x-navi-animation", ["ani"]);
            }
        }
        if (Ascii(b, 0, 4) == "RF64") return T("WAV (RF64)", "audio", "wav", "audio/wav", ["wav", "rf64"]);
        if (Ascii(b, 0, 4) == "FORM" && Ascii(b, 8, 4) is "AIFF" or "AIFC") return T("AIFF", "audio", "aiff", "audio/aiff", ["aiff", "aif", "aifc"]);
        if (Ascii(b, 0, 4) == "FRM8") return T("DSDIFF", "audio", "dff", "audio/x-dff", ["dff"]);
        if (Sig(b, [0x1A, 0x45, 0xDF, 0xA3]))
        {
            var webm = IndexOf(b[..Math.Min(b.Length, 4096)], "webm"u8) >= 0;
            return webm
                ? T("WebM", "video", "webm", "video/webm", ["webm", "mkv", "mka", "weba"])
                : T("Matroska", "video", "mkv", "video/x-matroska", ["mkv", "mka", "mks", "mk3d", "webm"]);
        }
        if (Ascii(b, 0, 4) == "OggS")
        {
            var payload = Ascii(b, 28, 8);
            if (payload == "OpusHead") return T("Opus", "audio", "opus", "audio/ogg", ["opus", "ogg", "oga"]);
            if (payload.StartsWith("\u0001vorbis", StringComparison.Ordinal)) return T("Ogg Vorbis", "audio", "ogg", "audio/ogg", ["ogg", "oga"]);
            if (payload.StartsWith("\u0080theora", StringComparison.Ordinal)) return T("Ogg Theora", "video", "ogv", "video/ogg", ["ogv", "ogg"]);
            if (payload.StartsWith("\u007fFLAC", StringComparison.Ordinal)) return T("Ogg FLAC", "audio", "oga", "audio/ogg", ["oga", "ogg"]);
            if (payload == "Speex   ") return T("Speex", "audio", "spx", "audio/ogg", ["spx", "ogg"]);
            return T("Ogg", "audio", "ogg", "audio/ogg", ["ogg", "oga", "ogv", "ogx", "opus", "spx"]);
        }

        // ---- audio and video ---------------------------------------------------------------------------------------------------------
        if (Ascii(b, 0, 4) == "fLaC") return T("FLAC", "audio", "flac", "audio/flac", ["flac"]);
        if (Ascii(b, 0, 3) == "ID3") return T("MP3", "audio", "mp3", "audio/mpeg", ["mp3", "mp2", "mpga"]);
        if (Ascii(b, 0, 4) == "MThd") return T("MIDI", "audio", "mid", "audio/midi", ["mid", "midi", "kar", "smf"]);
        if (Ascii(b, 0, 5) == "#!AMR") return T("AMR", "audio", "amr", "audio/amr", ["amr", "awb"]);
        if (Ascii(b, 0, 4) == "MAC ") return T("Monkey's Audio", "audio", "ape", "audio/x-ape", ["ape"]);
        if (Ascii(b, 0, 4) == "wvpk") return T("WavPack", "audio", "wv", "audio/x-wavpack", ["wv"]);
        if (Ascii(b, 0, 4) == "TTA1") return T("TTA", "audio", "tta", "audio/x-tta", ["tta"]);
        if (Ascii(b, 0, 4) == "DSD ") return T("DSF", "audio", "dsf", "audio/x-dsf", ["dsf"]);
        if (Ascii(b, 0, 4) == "caff") return T("CAF", "audio", "caf", "audio/x-caf", ["caf"]);
        if (Ascii(b, 0, 4) == ".snd") return T("AU", "audio", "au", "audio/basic", ["au", "snd"]);
        if (Sig(b, [0x30, 0x26, 0xB2, 0x75, 0x8E, 0x66, 0xCF, 0x11]))
            return T("ASF (WMV/WMA)", "video", "wmv", "video/x-ms-asf", ["wmv", "wma", "asf"]);
        if (Ascii(b, 0, 3) == "FLV" && b.Length > 3 && b[3] == 1) return T("FLV", "video", "flv", "video/x-flv", ["flv", "f4v"]);
        if (Ascii(b, 0, 4) == ".RMF") return T("RealMedia", "video", "rm", "application/vnd.rn-realmedia", ["rm", "rmvb", "ra"]);
        if (Ascii(b, 0, 3) is "FWS" or "CWS" or "ZWS") return Weak("Flash (SWF)", "video", "swf", "application/x-shockwave-flash", ["swf"]);
        if (Sig(b, [0x00, 0x00, 0x01, 0xBA])) return T("MPEG program stream", "video", "mpg", "video/mpeg", ["mpg", "mpeg", "vob", "dat", "m2p", "mpe", "mod", "vro"]);
        if (Sig(b, [0x00, 0x00, 0x01, 0xB3])) return T("MPEG video", "video", "mpg", "video/mpeg", ["mpg", "mpeg", "m1v", "m2v", "mpv"]);
        if (b.Length >= 188 * 3 && b[0] == 0x47 && b[188] == 0x47 && b[376] == 0x47) return T("MPEG transport stream", "video", "ts", "video/mp2t", ["ts", "m2ts", "mts", "tsv", "trp", "mpg"]);
        if (b.Length >= 192 * 3 && b[4] == 0x47 && b[196] == 0x47 && b[388] == 0x47) return T("MPEG transport stream (M2TS)", "video", "m2ts", "video/mp2t", ["m2ts", "mts", "ts"]);
        if (Mp3Frames(b)) return T("MP3", "audio", "mp3", "audio/mpeg", ["mp3", "mp2", "mpga"]);
        if (b.Length >= 7 && b[0] == 0xFF && (b[1] & 0xF6) == 0xF0) return Weak("AAC (ADTS)", "audio", "aac", "audio/aac", ["aac", "adts"]);
        if (Sig(b, [0x7F, 0xFE, 0x80, 0x01])) return T("DTS", "audio", "dts", "audio/vnd.dts", ["dts", "cpt"]);

        // ---- fonts -------------------------------------------------------------------------------------------------------------------
        if (Ascii(b, 0, 4) == "wOFF") return T("WOFF", "font", "woff", "font/woff", ["woff"]);
        if (Ascii(b, 0, 4) == "wOF2") return T("WOFF2", "font", "woff2", "font/woff2", ["woff2"]);
        if (Ascii(b, 0, 4) == "OTTO") return T("OpenType (CFF)", "font", "otf", "font/otf", ["otf", "ttf"]);
        if (Ascii(b, 0, 4) == "ttcf") return T("TrueType collection", "font", "ttc", "font/collection", ["ttc", "otc"]);
        if ((Sig(b, [0x00, 0x01, 0x00, 0x00]) || Ascii(b, 0, 4) == "true") && b.Length >= 12 && U16BE(b, 4) is > 0 and < 100)
            return T("TrueType", "font", "ttf", "font/ttf", ["ttf", "otf", "tte", "dfont"]);
        if (b.Length >= 36 && b[34] == 0x4C && b[35] == 0x50 && U32LE(b, 8) is 0x00010000 or 0x00020001 or 0x00020002)
            return T("Embedded OpenType", "font", "eot", "application/vnd.ms-fontobject", ["eot"]);

        // ---- programs ----------------------------------------------------------------------------------------------------------------
        if (Ascii(b, 0, 2) == "MZ") return Pe(b);
        if (Sig(b, [0x7F, 0x45, 0x4C, 0x46])) return Elf(b);
        if (b.Length >= 8 && (Sig(b, [0xFE, 0xED, 0xFA, 0xCE]) || Sig(b, [0xCE, 0xFA, 0xED, 0xFE])))
            return T("Mach-O 32-bit", "executable", "", "application/x-mach-binary", ["", "dylib", "bundle", "so", "o", "kext", "app"]);
        if (b.Length >= 8 && (Sig(b, [0xFE, 0xED, 0xFA, 0xCF]) || Sig(b, [0xCF, 0xFA, 0xED, 0xFE])))
            return T("Mach-O 64-bit", "executable", "", "application/x-mach-binary", ["", "dylib", "bundle", "so", "o", "kext", "app"]);
        if (b.Length >= 8 && Sig(b, [0xCA, 0xFE, 0xBA, 0xBE]))
        {
            var count = U32BE(b, 4);
            if (count is >= 1 and <= 30) return T("Mach-O universal", "executable", "", "application/x-mach-binary", ["", "dylib", "bundle", "so", "app"]);
            return T("Java class", "executable", "class", "application/java-vm", ["class"]);
        }
        if (Sig(b, [0x00, 0x61, 0x73, 0x6D])) return T("WebAssembly", "executable", "wasm", "application/wasm", ["wasm"]);
        if (Ascii(b, 0, 4) == "dex\n") return T("Android DEX", "executable", "dex", "application/vnd.android.dex", ["dex", "odex"]);
        if (Sig(b, [0x4C, 0x00, 0x00, 0x00, 0x01, 0x14, 0x02, 0x00])) return T("Windows shortcut", "data", "lnk", "application/x-ms-shortcut", ["lnk"]);
        if (Ascii(b, 0, 16) == "SQLite format 3\0") return T("SQLite", "database", "sqlite", "application/vnd.sqlite3", ["sqlite", "sqlite3", "db", "db3", "s3db", "sl3", "gpkg", "mbtiles", "sqlitedb"]);

        // ---- text --------------------------------------------------------------------------------------------------------------------
        var encoding = TextSniffer.Detect(b, truncated: size > b.Length);
        if (encoding is not null) return Text(TextSniffer.Preview(b, encoding), tail, encoding, size > b.Length);

        if (Sig(b, [0x0B, 0x77])) return Weak("AC-3", "audio", "ac3", "audio/ac3", ["ac3", "eac3"]);
        return new("", "unknown", "", "application/octet-stream", [], false);
    }

    // ---- ZIP ---------------------------------------------------------------------------------------------------------------------------

    private static DetectedType Zip(ReadOnlySpan<byte> head, ReadOnlySpan<byte> tail)
    {
        var names = ZipNames(head, tail);
        var mimetype = ZipMimetype(head);
        if (mimetype is not null)
        {
            switch (mimetype)
            {
                case "application/epub+zip": return T("EPUB", "ebook", "epub", mimetype, ["epub", "kepub"]);
                case "application/vnd.oasis.opendocument.text": return T("OpenDocument text", "document", "odt", mimetype, ["odt", "ott", "fodt"]);
                case "application/vnd.oasis.opendocument.spreadsheet": return T("OpenDocument spreadsheet", "spreadsheet", "ods", mimetype, ["ods", "ots"]);
                case "application/vnd.oasis.opendocument.presentation": return T("OpenDocument presentation", "presentation", "odp", mimetype, ["odp", "otp"]);
                case "application/vnd.oasis.opendocument.graphics": return T("OpenDocument drawing", "image", "odg", mimetype, ["odg", "otg"]);
            }
        }
        bool Has(string prefix) => names.Any(n => n.StartsWith(prefix, StringComparison.Ordinal));
        if (Has("[Content_Types].xml") || Has("_rels/"))
        {
            if (Has("word/")) return T("DOCX (Word)", "document", "docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ["docx", "docm", "dotx", "dotm"]);
            if (Has("xl/")) return T("XLSX (Excel)", "spreadsheet", "xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ["xlsx", "xlsm", "xltx", "xltm", "xlam"]);
            if (Has("ppt/")) return T("PPTX (PowerPoint)", "presentation", "pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation", ["pptx", "pptm", "potx", "potm", "ppsx", "ppsm"]);
            if (Has("visio/")) return T("VSDX (Visio)", "document", "vsdx", "application/vnd.ms-visio.drawing", ["vsdx", "vsdm", "vstx"]);
        }
        if (Has("AndroidManifest.xml") && Has("classes")) return T("Android app (APK)", "executable", "apk", "application/vnd.android.package-archive", ["apk", "xapk", "aab", "apks"]);
        if (Has("META-INF/MANIFEST.MF")) return T("Java archive (JAR)", "executable", "jar", "application/java-archive", ["jar", "war", "ear", "aar", "apk"]);
        if (Has("Payload/") && names.Any(n => n.EndsWith(".app/", StringComparison.Ordinal) || n.Contains(".app/", StringComparison.Ordinal)))
            return T("iOS app (IPA)", "executable", "ipa", "application/octet-stream", ["ipa"]);
        return T("ZIP", "archive", "zip", "application/zip", ZipFamily);
    }

    /// <summary>Entry names from the central directory (in the tail) and from the local headers at the start.</summary>
    internal static List<string> ZipNames(ReadOnlySpan<byte> head, ReadOnlySpan<byte> tail)
    {
        var names = new List<string>();
        // central directory: find the end record, then walk the entries that lie inside the tail window
        for (var i = tail.Length - 22; i >= 0 && i >= tail.Length - 22 - 65535; i--)
        {
            if (tail[i] != 0x50 || tail[i + 1] != 0x4B || tail[i + 2] != 0x05 || tail[i + 3] != 0x06) continue;
            var cdSize = (long)U32LE(tail, i + 12);
            var start = i - cdSize; // the central directory ends where the end record begins (no ZIP64 here)
            if (start < 0) break;
            var p = (int)start;
            while (p + 46 <= i && names.Count < 4000 && tail[p] == 0x50 && tail[p + 1] == 0x4B && tail[p + 2] == 0x01 && tail[p + 3] == 0x02)
            {
                int n = U16LE(tail, p + 28), e = U16LE(tail, p + 30), c = U16LE(tail, p + 32);
                if (p + 46 + n > tail.Length) break;
                names.Add(Latin1(tail.Slice(p + 46, n)));
                p += 46 + n + e + c;
            }
            break;
        }
        // local headers from the start, as long as their sizes are known
        var q = 0;
        while (q + 30 <= head.Length && names.Count < 4000 && head[q] == 0x50 && head[q + 1] == 0x4B && head[q + 2] == 0x03 && head[q + 3] == 0x04)
        {
            int flags = U16LE(head, q + 6), n = U16LE(head, q + 26), e = U16LE(head, q + 28);
            var compressed = U32LE(head, q + 18);
            if (q + 30 + n > head.Length) break;
            var name = Latin1(head.Slice(q + 30, n));
            if (!names.Contains(name)) names.Add(name);
            if ((flags & 0x08) != 0 || compressed == 0xFFFFFFFF) break;
            var next = (long)q + 30 + n + e + compressed;
            if (next > int.MaxValue) break;
            q = (int)next;
        }
        return names;
    }

    private static string? ZipMimetype(ReadOnlySpan<byte> b)
    {
        if (b.Length < 38 || U16LE(b, 26) != 8 || Ascii(b, 30, 8) != "mimetype" || U16LE(b, 8) != 0) return null;
        var start = 30 + 8 + U16LE(b, 28);
        var length = (int)Math.Min(U32LE(b, 18), 100);
        if (start + length > b.Length) return null;
        return Ascii(b, start, length).Trim();
    }

    // ---- OLE2 (Office 97-2003, MSI, Outlook) -------------------------------------------------------------------------------------------

    private static DetectedType Ole(ReadOnlySpan<byte> b)
    {
        var names = OleNames(b);
        if (names.Contains("WordDocument")) return T("DOC (Word 97-2003)", "document", "doc", "application/msword", ["doc", "dot", "wps"]);
        if (names.Contains("Workbook") || names.Contains("Book")) return T("XLS (Excel 97-2003)", "spreadsheet", "xls", "application/vnd.ms-excel", ["xls", "xlt", "xla"]);
        if (names.Contains("PowerPoint Document")) return T("PPT (PowerPoint 97-2003)", "presentation", "ppt", "application/vnd.ms-powerpoint", ["ppt", "pps", "pot"]);
        if (names.Any(n => n.StartsWith("__substg1.0_", StringComparison.Ordinal)) || names.Contains("__properties_version1.0"))
            return T("Outlook message", "document", "msg", "application/vnd.ms-outlook", ["msg", "oft"]);
        if (names.Contains("VisioDocument")) return T("VSD (Visio)", "document", "vsd", "application/vnd.visio", ["vsd", "vss", "vst"]);
        return Weak("OLE2 compound file", "document", "", "application/x-ole-storage",
            ["doc", "dot", "xls", "xlt", "ppt", "pps", "pot", "msi", "msp", "msm", "mst", "msg", "vsd", "pub", "mpp", "db", "ole", "wps", "xla", "suo", "max", "sldprt"]);
    }

    /// <summary>Stream names from the first directory sectors that lie inside <paramref name="b"/>.</summary>
    internal static List<string> OleNames(ReadOnlySpan<byte> b)
    {
        var names = new List<string>();
        if (b.Length < 512) return names;
        var shift = U16LE(b, 30);
        if (shift is not (9 or 12)) return names;
        var sector = 1 << shift;
        var first = U32LE(b, 48);
        if (first >= 0xFFFFFFFA) return names;
        // the directory usually takes the sectors right after its first one; read up to 8 of them
        for (var s = 0; s < 8; s++)
        {
            var offset = ((long)first + 1 + s) * sector;
            if (offset + sector > b.Length) break;
            for (var e = 0; e < sector / 128; e++)
            {
                var entry = (int)offset + e * 128;
                int length = U16LE(b, entry + 64), type = b[entry + 66];
                if (type is < 1 or > 5 || length is < 2 or > 64 || length % 2 != 0) continue;
                var sb = new StringBuilder();
                for (var k = 0; k + 1 < length - 2; k += 2) sb.Append((char)U16LE(b, entry + k));
                names.Add(sb.ToString());
            }
        }
        return names;
    }

    // ---- ISO base media (MP4, MOV, HEIC, AVIF, 3GP, CR3) ----------------------------------------------------------------------------

    private static DetectedType Iso(ReadOnlySpan<byte> b)
    {
        var major = Ascii(b, 8, 4);
        var boxSize = (int)Math.Min(U32BE(b, 0), (uint)Math.Min(b.Length, 256));
        var brands = new List<string> { major };
        for (var p = 16; p + 4 <= boxSize; p += 4) brands.Add(Ascii(b, p, 4));
        bool Any(params string[] wanted) => brands.Any(wanted.Contains);

        if (major is "avif" or "avis") return T("AVIF", "image", "avif", "image/avif", ["avif", "avifs", "heif"]);
        if (major is "heic" or "heix" or "hevc" or "hevx" or "heim" or "heis" or "hevm" or "hevs") return T("HEIC", "image", "heic", "image/heic", ["heic", "heif", "hif"]);
        if (major is "mif1" or "msf1")
            return Any("avif", "avis") ? T("AVIF", "image", "avif", "image/avif", ["avif", "heif"]) : T("HEIF", "image", "heic", "image/heif", ["heic", "heif", "hif", "avif"]);
        if (major == "crx ") return T("Canon CR3", "image", "cr3", "image/x-canon-cr3", ["cr3"]);
        if (major == "jp2 ") return T("JPEG 2000", "image", "jp2", "image/jp2", ["jp2", "jpx", "jpf"]);
        if (major == "qt  ") return T("QuickTime", "video", "mov", "video/quicktime", ["mov", "qt", "mp4", "m4v"]);
        if (major is "M4A " or "M4B " or "M4P ") return T("MPEG-4 audio", "audio", "m4a", "audio/mp4", ["m4a", "m4b", "m4p", "m4r", "mp4", "aac"]);
        if (major == "M4V ") return T("MPEG-4 video", "video", "m4v", "video/x-m4v", ["m4v", "mp4", "mov"]);
        if (major.StartsWith("3g", StringComparison.Ordinal)) return T("3GPP", "video", "3gp", "video/3gpp", ["3gp", "3g2", "3gpp", "mp4", "m4a"]);
        if (major is "f4v " or "f4p ") return T("F4V", "video", "f4v", "video/mp4", ["f4v", "mp4"]);
        return T("MPEG-4", "video", "mp4", "video/mp4", Mp4Family);
    }

    // ---- programs ------------------------------------------------------------------------------------------------------------------

    private static DetectedType Pe(ReadOnlySpan<byte> b)
    {
        if (b.Length >= 64)
        {
            var pe = U32LE(b, 0x3C);
            if (pe < (uint)b.Length - 26 && Ascii(b, (int)pe, 4) == "PE\0\0")
            {
                var p = (int)pe;
                var machine = U16LE(b, p + 4) switch
                {
                    0x14C => "x86",
                    0x8664 => "x86-64",
                    0xAA64 => "ARM64",
                    0x1C4 => "ARM",
                    0x200 => "IA-64",
                    0xEBC => "EFI byte code",
                    _ => null,
                };
                var dll = (U16LE(b, p + 22) & 0x2000) != 0;
                var plus = b.Length > p + 26 && U16LE(b, p + 24) == 0x20B;
                var subsystem = b.Length > p + 24 + 70 ? U16LE(b, p + 24 + 68) : 0;
                var format = $"{(plus ? "PE32+" : "PE32")} {(dll ? "DLL" : subsystem == 1 ? "driver" : subsystem is 10 or 11 or 12 ? "EFI" : "EXE")}";
                if (dll) return T(format, "library", "dll", "application/vnd.microsoft.portable-executable", ["dll", "ocx", "cpl", "ax", "drv", "mui", "winmd", "node", "pyd", "acm", "tlb", "ime", "scr", "sys", "efi"], machine);
                if (subsystem == 1) return T(format, "executable", "sys", "application/vnd.microsoft.portable-executable", ["sys", "exe", "dll", "drv"], machine);
                if (subsystem is 10 or 11 or 12) return T(format, "executable", "efi", "application/efi", ["efi", "exe"], machine);
                return T(format, "executable", "exe", "application/vnd.microsoft.portable-executable", ["exe", "com", "scr", "cpl", "msstyles", "mui", "efi", "sfx", "bin"], machine);
            }
        }
        return T("MS-DOS program", "executable", "exe", "application/x-dosexec", ["exe", "com", "dll", "sys", "ovl", "drv"]);
    }

    private static DetectedType Elf(ReadOnlySpan<byte> b)
    {
        if (b.Length < 20) return T("ELF", "executable", "", "application/x-elf", ["", "elf", "so", "o", "bin", "out", "ko", "axf", "prx", "run", "appimage"]);
        var bits = b[4] == 2 ? "64-bit" : "32-bit";
        var little = b[5] != 2;
        var type = little ? U16LE(b, 16) : U16BE(b, 16);
        var machine = (little ? U16LE(b, 18) : U16BE(b, 18)) switch
        {
            0x03 => "x86",
            0x3E => "x86-64",
            0xB7 => "ARM64",
            0x28 => "ARM",
            0xF3 => "RISC-V",
            0x08 => "MIPS",
            0x14 => "PowerPC",
            0x15 => "PowerPC 64",
            _ => null,
        };
        var what = type switch { 1 => "object", 2 => "executable", 3 => "shared object", 4 => "core dump", _ => "file" };
        string[] accepts = ["", "elf", "so", "o", "bin", "out", "ko", "axf", "prx", "run", "appimage", "mod", "puff"];
        return type == 3
            ? T($"ELF {bits} {what}", "library", "so", "application/x-sharedlib", accepts, machine)
            : T($"ELF {bits} {what}", "executable", "", "application/x-executable", accepts, machine);
    }

    // ---- text formats --------------------------------------------------------------------------------------------------------------

    private static DetectedType Text(string text, ReadOnlySpan<byte> tail, TextEncodingInfo encoding, bool truncated)
    {
        DetectedType Fmt(string format, string kind, string ext, string mime, string[] accepts, bool confident = true) =>
            new(format, kind, ext, mime, accepts, confident, null, true, encoding);

        var t = text.TrimStart('﻿', ' ', '\t', '\r', '\n');
        if (t.StartsWith("#!", StringComparison.Ordinal)) return Script(t, encoding);

        var lower = t.Length > 512 ? t[..512].ToLowerInvariant() : t.ToLowerInvariant();
        if (lower.StartsWith("<?xml", StringComparison.Ordinal) || lower.StartsWith("<svg", StringComparison.Ordinal) || lower.StartsWith("<!doctype svg", StringComparison.Ordinal))
        {
            var root = XmlRoot(t);
            switch (root)
            {
                case "svg": return Fmt("SVG", "image", "svg", "image/svg+xml", ["svg", "xml"]);
                case "html": return Fmt("XHTML", "text", "html", "application/xhtml+xml", ["html", "htm", "xhtml", "xht", "xml"]);
                case "rss": return Fmt("RSS feed", "data", "rss", "application/rss+xml", ["rss", "xml"]);
                case "feed": return Fmt("Atom feed", "data", "atom", "application/atom+xml", ["atom", "xml"]);
                case "tt": return Fmt("TTML subtitles", "text", "ttml", "application/ttml+xml", ["ttml", "dfxp", "xml"]);
                case "fictionbook": return Fmt("FictionBook", "ebook", "fb2", "application/x-fictionbook+xml", ["fb2", "xml"]);
                case "plist": return Fmt("Property list", "data", "plist", "application/x-plist", ["plist", "xml"]);
                case "gpx": return Fmt("GPX", "data", "gpx", "application/gpx+xml", ["gpx", "xml"]);
                case "kml": return Fmt("KML", "data", "kml", "application/vnd.google-earth.kml+xml", ["kml", "xml"]);
                case "sami": return Fmt("SAMI subtitles", "text", "smi", "application/smil", ["smi", "sami"]);
                default: return Fmt("XML", "data", "xml", "application/xml", ["xml", "xsd", "xsl", "xslt", "config", "csproj", "props", "targets", "resx", "xaml", "plist", "svg", "rss", "atom", "kml", "gpx", "ttml", "dfxp", "fb2", "xhtml", "nfo", "opf", "ncx", "manifest", "wsdl", "xlf", "xliff", "drawio", "musicxml", "tcx", "storyboard", "xib", "vcxproj", "nuspec", "sln", "pom", "aspx", "glade", "ui", "qrc", "ts"]);
            }
        }
        if (lower.StartsWith("<!doctype html", StringComparison.Ordinal) || lower.StartsWith("<html", StringComparison.Ordinal) || lower.StartsWith("<head", StringComparison.Ordinal))
            return Fmt("HTML", "text", "html", "text/html", ["html", "htm", "xhtml", "shtml", "mhtml", "php", "asp", "aspx", "jsp", "hta", "vue", "svelte", "erb", "cshtml", "razor", "htmlz"]);
        if (lower.StartsWith("<sami", StringComparison.Ordinal)) return Fmt("SAMI subtitles", "text", "smi", "application/smil", ["smi", "sami"]);
        if (t.StartsWith("BEGIN:VCARD", StringComparison.OrdinalIgnoreCase)) return Fmt("vCard", "data", "vcf", "text/vcard", ["vcf", "vcard"]);
        if (t.StartsWith("BEGIN:VCALENDAR", StringComparison.OrdinalIgnoreCase)) return Fmt("iCalendar", "data", "ics", "text/calendar", ["ics", "ical", "ifb", "vcs"]);
        if (t.StartsWith("WEBVTT", StringComparison.Ordinal)) return Fmt("WebVTT subtitles", "text", "vtt", "text/vtt", ["vtt"]);
        if (LooksLikeSrt(t)) return Fmt("SRT subtitles", "text", "srt", "application/x-subrip", ["srt"]);
        if (t.StartsWith("[Script Info]", StringComparison.Ordinal)) return Fmt("ASS subtitles", "text", "ass", "text/x-ssa", ["ass", "ssa"]);
        if (t.Length > 0 && (t[0] == '{' || t[0] == '['))
        {
            var end = TailText(tail, encoding).TrimEnd(' ', '\t', '\r', '\n', '\0');
            var last = end.Length > 0 ? end[^1] : '\0';
            if ((t[0] == '{' && last == '}') || (t[0] == '[' && last == ']'))
            {
                // whole lines only: the last piece may be cut unless the preview ends with a line break
                var pieces = t.Split('\n').ToList();
                if (!t.EndsWith('\n')) pieces.RemoveAt(pieces.Count - 1);
                var lines = pieces.Select(l => l.Trim()).Where(l => l.Length > 0).ToList();
                var jsonl = t[0] == '{' && lines.Count >= 2 && lines.All(l => l.StartsWith('{') && l.EndsWith('}'));
                return jsonl
                    ? Fmt("JSON Lines", "data", "jsonl", "application/jsonl", ["jsonl", "ndjson", "json", "log"])
                    : Fmt("JSON", "data", "json", "application/json", ["json", "geojson", "topojson", "jsonld", "map", "webmanifest", "ipynb", "har", "jsonc", "json5", "babelrc", "eslintrc", "prettierrc", "lock", "jsonl", "ndjson", "avsc", "gltf", "lottie", "bmfc", "code-workspace", "sarif"]);
            }
        }
        return Fmt("", "text", "txt", "text/plain", [], false);
    }

    private static DetectedType Script(string text, TextEncodingInfo encoding)
    {
        var first = text.Split('\n')[0].Trim();
        var parts = first[2..].Trim().Split([' ', '\t'], StringSplitOptions.RemoveEmptyEntries);
        var program = parts.Length == 0 ? "" : parts[0].Split('/')[^1];
        if (program == "env" && parts.Length > 1) program = parts[1] == "-S" && parts.Length > 2 ? parts[2] : parts[1];
        program = program.ToLowerInvariant();
        DetectedType S(string format, string ext, string mime, string[] accepts) => new(format, "script", ext, mime, accepts, true, program.Length > 0 ? program : null, true, encoding);
        if (program.StartsWith("python", StringComparison.Ordinal)) return S("Python script", "py", "text/x-python", ["py", "pyw", "pyz", ""]);
        if (program is "sh" or "bash" or "zsh" or "dash" or "ksh" or "ash" or "fish" or "busybox") return S("Shell script", "sh", "application/x-sh", ["sh", "bash", "zsh", "ksh", "command", "fish", "run", "bats", ""]);
        if (program is "node" or "nodejs" or "deno" or "bun" or "tsx" or "ts-node")
            return S("JavaScript", "js", "text/javascript", ["js", "mjs", "cjs", "ts", "mts", "cts", ""]);
        if (program.StartsWith("perl", StringComparison.Ordinal)) return S("Perl script", "pl", "text/x-perl", ["pl", "pm", "cgi", "t", ""]);
        if (program.StartsWith("ruby", StringComparison.Ordinal)) return S("Ruby script", "rb", "text/x-ruby", ["rb", "rake", "gemspec", ""]);
        if (program.StartsWith("php", StringComparison.Ordinal)) return S("PHP script", "php", "application/x-httpd-php", ["php", "phtml", ""]);
        if (program is "pwsh" or "powershell") return S("PowerShell script", "ps1", "text/plain", ["ps1", "psm1", ""]);
        if (program.StartsWith("lua", StringComparison.Ordinal)) return S("Lua script", "lua", "text/x-lua", ["lua", ""]);
        if (program == "rscript") return S("R script", "r", "text/plain", ["r", ""]);
        return new("Script", "script", "", "text/plain", [], false, program.Length > 0 ? program : null, true, encoding);
    }

    private static string XmlRoot(string text)
    {
        var i = 0;
        while (i < text.Length)
        {
            var lt = text.IndexOf('<', i);
            if (lt < 0 || lt + 1 >= text.Length) return "";
            var c = text[lt + 1];
            if (c is '?' or '!')
            {
                // skip <?...?>, <!-- ... -->, <!DOCTYPE ...>
                if (text.AsSpan(lt).StartsWith("<!--")) { var end = text.IndexOf("-->", lt, StringComparison.Ordinal); if (end < 0) return ""; i = end + 3; continue; }
                var close = text.IndexOf('>', lt);
                if (close < 0) return "";
                if (text.AsSpan(lt).StartsWith("<!DOCTYPE", StringComparison.OrdinalIgnoreCase))
                {
                    var k = lt + 9;
                    while (k < close && text[k] is ' ' or '\t' or '\r' or '\n') k++;
                    var from = k;
                    while (k < close && (char.IsAsciiLetterOrDigit(text[k]) || text[k] is ':' or '-' or '_')) k++;
                    if (k > from) return LocalName(text[from..k]).ToLowerInvariant();
                }
                i = close + 1;
                continue;
            }
            var j = lt + 1;
            while (j < text.Length && (char.IsAsciiLetterOrDigit(text[j]) || text[j] is ':' or '-' or '_' or '.')) j++;
            return LocalName(text[(lt + 1)..j]).ToLowerInvariant();
        }
        return "";
    }

    private static string LocalName(string name) => name.Contains(':') ? name[(name.LastIndexOf(':') + 1)..] : name;

    private static bool LooksLikeSrt(string text)
    {
        var lines = text.Split('\n').Select(l => l.TrimEnd('\r')).SkipWhile(l => l.Trim().Length == 0).Take(3).ToArray();
        return lines.Length >= 2 && lines[0].Trim().All(char.IsAsciiDigit) && lines[0].Trim().Length > 0
            && lines[1].Contains("-->", StringComparison.Ordinal) && lines[1].Trim().Length >= 16 && char.IsAsciiDigit(lines[1].Trim()[0]);
    }

    private static string TailText(ReadOnlySpan<byte> tail, TextEncodingInfo encoding)
    {
        var start = Math.Max(0, tail.Length - 64);
        var slice = tail[start..];
        if (encoding.Name.StartsWith("UTF-16", StringComparison.Ordinal))
        {
            var sb = new StringBuilder();
            var le = encoding.Name.EndsWith("LE", StringComparison.Ordinal);
            var odd = (tail.Length - start) % 2;
            for (var i = odd; i + 1 < slice.Length; i += 2) sb.Append((char)(le ? slice[i] | (slice[i + 1] << 8) : (slice[i] << 8) | slice[i + 1]));
            return sb.ToString();
        }
        return Latin1(slice);
    }

    // ---- small readers -----------------------------------------------------------------------------------------------------------

    /// <summary>Picture size of a JPEG from its first start-of-frame marker.</summary>
    private static string? JpegSize(ReadOnlySpan<byte> b)
    {
        var p = 2;
        while (p + 9 < b.Length)
        {
            if (b[p] != 0xFF) { p++; continue; }
            var marker = b[p + 1];
            if (marker == 0xFF) { p++; continue; }
            if (marker is 0xD8 or 0x01 || (marker >= 0xD0 && marker <= 0xD7)) { p += 2; continue; }
            var length = U16BE(b, p + 2);
            if (marker >= 0xC0 && marker <= 0xCF && marker is not (0xC4 or 0xC8 or 0xCC))
                return $"{U16BE(b, p + 7)} × {U16BE(b, p + 5)}";
            if (marker == 0xDA || length < 2) return null;
            p += 2 + length;
        }
        return null;
    }

    private static string? WebpSize(ReadOnlySpan<byte> b)
    {
        if (b.Length < 30) return null;
        switch (Ascii(b, 12, 4))
        {
            case "VP8X": return $"{1 + (b[24] | (b[25] << 8) | (b[26] << 16))} × {1 + (b[27] | (b[28] << 8) | (b[29] << 16))}";
            case "VP8 ": return $"{U16LE(b, 26) & 0x3FFF} × {U16LE(b, 28) & 0x3FFF}";
            case "VP8L":
                var bits = U32LE(b, 21);
                return $"{(bits & 0x3FFF) + 1} × {((bits >> 14) & 0x3FFF) + 1}";
        }
        return null;
    }

    private static string? GzipName(ReadOnlySpan<byte> b)
    {
        if (b.Length < 10 || (b[3] & 0x08) == 0) return null;
        var p = 10;
        if ((b[3] & 0x04) != 0) { if (p + 2 > b.Length) return null; p += 2 + U16LE(b, p); }
        var end = p;
        while (end < b.Length && b[end] != 0 && end - p < 255) end++;
        return end > p && end < b.Length ? Latin1(b[p..end]) : null;
    }

    private static readonly int[] Mp3Bitrates1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
    private static readonly int[] Mp3Bitrates2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];

    /// <summary>Two MPEG audio layer III frames in a row at the start (an MP3 without an ID3 tag).</summary>
    private static bool Mp3Frames(ReadOnlySpan<byte> b)
    {
        var first = Mp3FrameLength(b, 0);
        if (first <= 0) return false;
        return first + 4 <= b.Length && Mp3FrameLength(b, first) > 0;
    }

    private static int Mp3FrameLength(ReadOnlySpan<byte> b, int p)
    {
        if (p + 4 > b.Length || b[p] != 0xFF || (b[p + 1] & 0xE0) != 0xE0) return 0;
        var version = (b[p + 1] >> 3) & 3;     // 3 = MPEG-1, 2 = MPEG-2, 0 = MPEG-2.5, 1 = reserved
        var layer = (b[p + 1] >> 1) & 3;       // 1 = layer III
        if (version == 1 || layer != 1) return 0;
        var bitrateIndex = b[p + 2] >> 4;
        var rateIndex = (b[p + 2] >> 2) & 3;
        if (bitrateIndex is 0 or 15 || rateIndex == 3) return 0;
        var padding = (b[p + 2] >> 1) & 1;
        int[] rates = version == 3 ? [44100, 48000, 32000] : version == 2 ? [22050, 24000, 16000] : [11025, 12000, 8000];
        var bitrate = (version == 3 ? Mp3Bitrates1 : Mp3Bitrates2)[bitrateIndex] * 1000;
        return (version == 3 ? 144 : 72) * bitrate / rates[rateIndex] + padding;
    }

    private static bool Sig(ReadOnlySpan<byte> b, ReadOnlySpan<byte> sig) => b.Length >= sig.Length && b[..sig.Length].SequenceEqual(sig);

    private static int IndexOf(ReadOnlySpan<byte> b, ReadOnlySpan<byte> needle) => b.IndexOf(needle);

    internal static string Ascii(ReadOnlySpan<byte> b, int start, int length)
    {
        if (start < 0 || start >= b.Length) return "";
        var end = Math.Min(b.Length, start + length);
        var chars = new char[end - start];
        for (var i = start; i < end; i++) chars[i - start] = (char)b[i];
        return new string(chars);
    }

    private static string Latin1(ReadOnlySpan<byte> b) => Ascii(b, 0, b.Length);

    private static ushort U16LE(ReadOnlySpan<byte> b, int o) => o + 2 <= b.Length ? (ushort)(b[o] | (b[o + 1] << 8)) : (ushort)0;
    private static ushort U16BE(ReadOnlySpan<byte> b, int o) => o + 2 <= b.Length ? (ushort)((b[o] << 8) | b[o + 1]) : (ushort)0;
    private static uint U32LE(ReadOnlySpan<byte> b, int o) => o + 4 <= b.Length ? (uint)(b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) : 0;
    private static uint U32BE(ReadOnlySpan<byte> b, int o) => o + 4 <= b.Length ? (uint)((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) : 0;
}
