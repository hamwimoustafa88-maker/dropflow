// SPDX-License-Identifier: GPL-3.0-or-later
// DropFlow's own signature table: what a file really is, from its first and last 64 KiB. Line-by-line port of the Windows
// FileSignatures (src/DropFlow.Engines.Archive/General/Inspect/FileSignatures.cs); both run the shared fixtures in
// __tests__/fixtures/file-tools/inspect-signatures.json and must agree on every case.

import { detectEncoding, preview, type TextEncodingInfo } from "./text-sniff";

export interface DetectedType {
  format: string;
  kind: string;
  ext: string;
  mime: string;
  accepts: readonly string[];
  confident: boolean;
  detail?: string;
  textBased: boolean;
  encoding?: TextEncodingInfo;
}

export const WINDOW_BYTES = 65536;

const T = (format: string, kind: string, ext: string, mime: string, accepts: readonly string[], detail?: string | null): DetectedType => ({
  format, kind, ext, mime, accepts, confident: true, textBased: false, ...(detail ? { detail } : {}),
});
const Weak = (format: string, kind: string, ext: string, mime: string, accepts: readonly string[]): DetectedType => ({
  format, kind, ext, mime, accepts, confident: false, textBased: false,
});

const TIFF_FAMILY = ["tif", "tiff", "dng", "nef", "nrw", "arw", "srw", "sr2", "srf", "pef", "3fr", "erf", "kdc", "dcr", "mos", "iiq", "raw", "rwl", "mef", "gpr"];
const MP4_FAMILY = ["mp4", "m4v", "m4a", "m4b", "m4p", "m4r", "mov", "3gp", "3g2", "f4v", "f4a", "mp4v", "dash", "ismv"];
const ZIP_FAMILY = ["zip", "cbz", "htmlz", "txtz", "jar", "apk", "aab", "xpi", "nupkg", "whl", "vsix", "kmz", "ipa", "appx", "msix", "xapk", "zipx", "sketch", "3mf", "ora", "crx", "mcpack", "mrpack", "pkpass", "aar", "war", "ear"];

/** Every extension some binary signature claims (a text file wearing one has the wrong extension). */
export const BINARY_EXTENSIONS: ReadonlySet<string> = new Set([
  "png", "apng", "jpg", "jpeg", "jpe", "jfif", "gif", "bmp", "dib", "webp", "ico", "cur", "icns", "psd", "psb", "jxl", "jp2", "jpx", "j2k", "j2c", "qoi",
  "dds", "exr", "dcm", "heic", "heif", "avif", "cr2", "cr3", "raf", "orf", "rw2", "tif", "tiff", "dng", "nef", "arw",
  "pdf", "doc", "xls", "ppt", "msi", "docx", "xlsx", "pptx", "odt", "ods", "odp", "odg", "epub", "zip", "rar", "7z", "gz", "tgz", "bz2", "xz",
  "zst", "lz4", "tar", "cab", "iso", "deb", "rpm", "dmg", "mp3", "flac", "ogg", "opus", "oga", "wav", "aiff", "aif", "mid", "midi", "amr", "ape",
  "wv", "tta", "dsf", "dff", "caf", "wma", "wmv", "asf", "flv", "mp4", "m4a", "m4v", "mov", "3gp", "mkv", "mka", "webm", "avi", "mpg", "mpeg",
  "vob", "m2ts", "mts", "ttf", "otf", "woff", "woff2", "ttc", "eot", "exe", "dll", "sys", "so", "dylib", "wasm", "class", "dex", "lnk",
  "sqlite", "db", "swf", "rm", "ogv", "aac", "ac3", "dts", "mobi", "azw3",
]);

// ---- small readers ----------------------------------------------------------------------------------------------------------

function sig(b: Uint8Array, s: readonly number[]): boolean {
  if (b.length < s.length) return false;
  for (let i = 0; i < s.length; i++) if (b[i] !== s[i]) return false;
  return true;
}
export function ascii(b: Uint8Array, start: number, length: number): string {
  if (start < 0 || start >= b.length) return "";
  const end = Math.min(b.length, start + length);
  let s = "";
  for (let i = start; i < end; i++) s += String.fromCharCode(b[i]);
  return s;
}
const latin1 = (b: Uint8Array) => ascii(b, 0, b.length);
const u16le = (b: Uint8Array, o: number) => (o + 2 <= b.length ? b[o] | (b[o + 1] << 8) : 0);
const u16be = (b: Uint8Array, o: number) => (o + 2 <= b.length ? (b[o] << 8) | b[o + 1] : 0);
const u32le = (b: Uint8Array, o: number) => (o + 4 <= b.length ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0 : 0);
const u32be = (b: Uint8Array, o: number) => (o + 4 <= b.length ? ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0 : 0);
const int32 = (v: number) => v | 0;
const isDigit = (c: string) => c >= "0" && c <= "9";

function indexOf(b: Uint8Array, needle: string, limit = b.length): number {
  const n = needle.length;
  outer: for (let i = 0; i + n <= Math.min(limit, b.length); i++) {
    for (let k = 0; k < n; k++) if (b[i + k] !== needle.charCodeAt(k)) continue outer;
    return i;
  }
  return -1;
}

// ---- detect ------------------------------------------------------------------------------------------------------------------

export function detect(head: Uint8Array, tail: Uint8Array, size: number): DetectedType {
  const b = head;
  if (size === 0 || b.length === 0) return { format: "", kind: "empty", ext: "", mime: "application/octet-stream", accepts: [], confident: false, textBased: false };

  // pictures
  if (sig(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return T("PNG", "image", "png", "image/png", ["png", "apng"], b.length >= 24 ? `${u32be(b, 16)} × ${u32be(b, 20)}` : null);
  if (sig(b, [0xff, 0xd8, 0xff])) return T("JPEG", "image", "jpg", "image/jpeg", ["jpg", "jpeg", "jpe", "jfif"], jpegSize(b));
  const g6 = ascii(b, 0, 6);
  if (g6 === "GIF87a" || g6 === "GIF89a") return T("GIF", "image", "gif", "image/gif", ["gif"], b.length >= 10 ? `${u16le(b, 6)} × ${u16le(b, 8)}` : null);
  if (b.length >= 26 && b[0] === 0x42 && b[1] === 0x4d && u32le(b, 6) === 0 && [12, 40, 52, 56, 64, 108, 124].includes(u32le(b, 14)))
    return T("BMP", "image", "bmp", "image/bmp", ["bmp", "dib"], u32le(b, 14) === 12 ? null : `${int32(u32le(b, 18))} × ${Math.abs(int32(u32le(b, 22)))}`);
  if (ascii(b, 0, 4) === "8BPS")
    return T(b.length >= 6 && u16be(b, 4) === 2 ? "PSB" : "PSD", "image", "psd", "image/vnd.adobe.photoshop", ["psd", "psb"], b.length >= 22 ? `${u32be(b, 18)} × ${u32be(b, 14)}` : null);
  if (sig(b, [0x00, 0x00, 0x00, 0x0c, 0x4a, 0x58, 0x4c, 0x20, 0x0d, 0x0a, 0x87, 0x0a]) || sig(b, [0xff, 0x0a])) return T("JPEG XL", "image", "jxl", "image/jxl", ["jxl"]);
  if (sig(b, [0x00, 0x00, 0x00, 0x0c, 0x6a, 0x50, 0x20, 0x20, 0x0d, 0x0a, 0x87, 0x0a])) return T("JPEG 2000", "image", "jp2", "image/jp2", ["jp2", "jpx", "jpf", "jpm", "j2k"]);
  if (sig(b, [0xff, 0x4f, 0xff, 0x51])) return T("JPEG 2000", "image", "j2k", "image/jp2", ["j2k", "j2c", "jpc", "jp2"]);
  if (ascii(b, 0, 4) === "qoif") return T("QOI", "image", "qoi", "image/qoi", ["qoi"], b.length >= 12 ? `${u32be(b, 4)} × ${u32be(b, 8)}` : null);
  if (ascii(b, 0, 4) === "DDS ") return T("DDS", "image", "dds", "image/vnd-ms.dds", ["dds"]);
  if (sig(b, [0x76, 0x2f, 0x31, 0x01])) return T("OpenEXR", "image", "exr", "image/x-exr", ["exr"]);
  if (ascii(b, 0, 10) === "#?RADIANCE" || ascii(b, 0, 6) === "#?RGBE") return T("Radiance HDR", "image", "hdr", "image/vnd.radiance", ["hdr", "pic", "rgbe"]);
  if (ascii(b, 0, 9) === "SIMPLE  =") return T("FITS", "image", "fits", "image/fits", ["fits", "fit", "fts"]);
  if (ascii(b, 128, 4) === "DICM") return T("DICOM", "image", "dcm", "application/dicom", ["dcm", "dicom", "dic"]);
  if (ascii(b, 0, 4) === "icns") return T("ICNS", "image", "icns", "image/icns", ["icns"]);
  if (ascii(b, 0, 15) === "FUJIFILMCCD-RAW") return T("Fujifilm RAF", "image", "raf", "image/x-fuji-raf", ["raf"]);
  const a4 = ascii(b, 0, 4);
  if (a4 === "IIRO" || a4 === "IIRS" || a4 === "MMOR") return T("Olympus ORF", "image", "orf", "image/x-olympus-orf", ["orf"]);
  if (sig(b, [0x49, 0x49, 0x55, 0x00])) return T("Panasonic RW2", "image", "rw2", "image/x-panasonic-rw2", ["rw2", "raw", "rwl"]);
  if (sig(b, [0x49, 0x49, 0x2a, 0x00]) && ascii(b, 8, 2) === "CR") return T("Canon CR2", "image", "cr2", "image/x-canon-cr2", ["cr2"]);
  if (sig(b, [0x49, 0x49, 0x2a, 0x00]) || sig(b, [0x4d, 0x4d, 0x00, 0x2a])) return T("TIFF", "image", "tiff", "image/tiff", TIFF_FAMILY);
  if (sig(b, [0x49, 0x49, 0x2b, 0x00]) || sig(b, [0x4d, 0x4d, 0x00, 0x2b])) return T("BigTIFF", "image", "tiff", "image/tiff", TIFF_FAMILY);
  if (b.length >= 6 && sig(b, [0x00, 0x00, 0x01, 0x00]) && u16le(b, 4) > 0 && u16le(b, 4) <= 256) return T("ICO", "image", "ico", "image/x-icon", ["ico"]);
  if (b.length >= 6 && sig(b, [0x00, 0x00, 0x02, 0x00]) && u16le(b, 4) > 0 && u16le(b, 4) <= 256) return T("CUR", "image", "cur", "image/x-win-bitmap", ["cur"]);

  // documents
  const pdf = indexOf(b, "%PDF-", 1024);
  if (pdf >= 0) {
    const v = ascii(b, pdf + 5, 3);
    return T(v.length === 3 && isDigit(v[0]) && v[1] === "." && isDigit(v[2]) ? `PDF ${v}` : "PDF", "document", "pdf", "application/pdf", ["pdf", "ai", "fdf"]);
  }
  if (sig(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return ole(b);
  if (ascii(b, 0, 5) === "{\\rtf") return { ...T("RTF", "document", "rtf", "application/rtf", ["rtf", "doc", "wri"]), textBased: true };
  if (ascii(b, 0, 4) === "%!PS") return { ...T("PostScript", "document", "ps", "application/postscript", ["ps", "eps", "epsf", "ai"]), textBased: true };
  if (sig(b, [0xc5, 0xd0, 0xd3, 0xc6])) return T("EPS", "document", "eps", "application/postscript", ["eps", "epsf"]);
  const m60 = ascii(b, 60, 8);
  if (m60 === "BOOKMOBI" || m60 === "TEXtREAd") return T("MOBI", "ebook", "mobi", "application/x-mobipocket-ebook", ["mobi", "azw", "azw3", "prc", "pdb"]);

  // archives
  if (sig(b, [0x50, 0x4b, 0x03, 0x04]) || sig(b, [0x50, 0x4b, 0x05, 0x06]) || sig(b, [0x50, 0x4b, 0x07, 0x08])) return zip(b, tail);
  if (sig(b, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])) return T("7-Zip", "archive", "7z", "application/x-7z-compressed", ["7z"]);
  if (ascii(b, 0, 7) === "Rar!\x1a\x07\x00") return T("RAR 4", "archive", "rar", "application/vnd.rar", ["rar", "cbr", "r00"]);
  if (ascii(b, 0, 8) === "Rar!\x1a\x07\x01\x00") return T("RAR 5", "archive", "rar", "application/vnd.rar", ["rar", "cbr"]);
  if (sig(b, [0x1f, 0x8b, 0x08])) return T("gzip", "archive", "gz", "application/gzip", ["gz", "gzip", "tgz", "svgz", "emz", "wmz", "z"], gzipName(b));
  if (ascii(b, 0, 3) === "BZh" && b.length >= 4 && b[3] >= 0x31 && b[3] <= 0x39) return T("bzip2", "archive", "bz2", "application/x-bzip2", ["bz2", "bzip2", "tbz", "tbz2", "tb2"]);
  if (sig(b, [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00])) return T("XZ", "archive", "xz", "application/x-xz", ["xz", "txz", "lzma"]);
  if (sig(b, [0x28, 0xb5, 0x2f, 0xfd])) return T("Zstandard", "archive", "zst", "application/zstd", ["zst", "zstd", "tzst"]);
  if (sig(b, [0x04, 0x22, 0x4d, 0x18])) return T("LZ4", "archive", "lz4", "application/x-lz4", ["lz4"]);
  if (ascii(b, 0, 4) === "MSCF") return T("Cabinet", "archive", "cab", "application/vnd.ms-cab-compressed", ["cab"]);
  if (ascii(b, 0, 8) === "!<arch>\n")
    return ascii(b, 8, 13) === "debian-binary"
      ? T("Debian package", "archive", "deb", "application/vnd.debian.binary-package", ["deb", "udeb", "ddeb"])
      : T("ar", "archive", "a", "application/x-archive", ["a", "ar", "lib"]);
  if (sig(b, [0xed, 0xab, 0xee, 0xdb])) return T("RPM", "archive", "rpm", "application/x-rpm", ["rpm"]);
  if (ascii(b, 0, 4) === "xar!") return T("XAR", "archive", "xar", "application/x-xar", ["xar", "pkg", "xip"]);
  if (ascii(b, 257, 5) === "ustar") return T("TAR", "archive", "tar", "application/x-tar", ["tar", "ova", "gem"]);
  if (ascii(b, 0x8001, 5) === "CD001" || ascii(b, 0x8801, 5) === "CD001" || ascii(b, 0x9001, 5) === "CD001") return T("ISO 9660", "archive", "iso", "application/x-iso9660-image", ["iso", "img", "cdr"]);
  if (tail.length >= 512 && ascii(tail, tail.length - 512, 4) === "koly") return T("Apple disk image", "archive", "dmg", "application/x-apple-diskimage", ["dmg", "smi", "img"]);

  // containers
  if (ascii(b, 4, 4) === "ftyp") return iso(b);
  if (a4 === "RIFF") {
    switch (ascii(b, 8, 4)) {
      case "WEBP": return T("WebP", "image", "webp", "image/webp", ["webp"], webpSize(b));
      case "WAVE": return T("WAV", "audio", "wav", "audio/wav", ["wav", "wave", "bwf"]);
      case "AVI ": return T("AVI", "video", "avi", "video/x-msvideo", ["avi", "divx"]);
      case "CDXA": return T("Video CD (MPEG)", "video", "dat", "video/mpeg", ["dat", "mpg", "mpeg"]);
      case "RMID": return T("MIDI", "audio", "mid", "audio/midi", ["mid", "midi", "rmi"]);
      case "ACON": return T("Animated cursor", "image", "ani", "application/x-navi-animation", ["ani"]);
    }
  }
  if (a4 === "RF64") return T("WAV (RF64)", "audio", "wav", "audio/wav", ["wav", "rf64"]);
  if (a4 === "FORM" && (ascii(b, 8, 4) === "AIFF" || ascii(b, 8, 4) === "AIFC")) return T("AIFF", "audio", "aiff", "audio/aiff", ["aiff", "aif", "aifc"]);
  if (a4 === "FRM8") return T("DSDIFF", "audio", "dff", "audio/x-dff", ["dff"]);
  if (sig(b, [0x1a, 0x45, 0xdf, 0xa3])) {
    return indexOf(b, "webm", 4096) >= 0
      ? T("WebM", "video", "webm", "video/webm", ["webm", "mkv", "mka", "weba"])
      : T("Matroska", "video", "mkv", "video/x-matroska", ["mkv", "mka", "mks", "mk3d", "webm"]);
  }
  if (a4 === "OggS") {
    const p = ascii(b, 28, 8);
    if (p === "OpusHead") return T("Opus", "audio", "opus", "audio/ogg", ["opus", "ogg", "oga"]);
    if (p.startsWith("\x01vorbis")) return T("Ogg Vorbis", "audio", "ogg", "audio/ogg", ["ogg", "oga"]);
    if (p.startsWith("\x80theora")) return T("Ogg Theora", "video", "ogv", "video/ogg", ["ogv", "ogg"]);
    if (p.startsWith("\x7fFLAC")) return T("Ogg FLAC", "audio", "oga", "audio/ogg", ["oga", "ogg"]);
    if (p === "Speex   ") return T("Speex", "audio", "spx", "audio/ogg", ["spx", "ogg"]);
    return T("Ogg", "audio", "ogg", "audio/ogg", ["ogg", "oga", "ogv", "ogx", "opus", "spx"]);
  }

  // audio and video
  if (a4 === "fLaC") return T("FLAC", "audio", "flac", "audio/flac", ["flac"]);
  if (ascii(b, 0, 3) === "ID3") return T("MP3", "audio", "mp3", "audio/mpeg", ["mp3", "mp2", "mpga"]);
  if (a4 === "MThd") return T("MIDI", "audio", "mid", "audio/midi", ["mid", "midi", "kar", "smf"]);
  if (ascii(b, 0, 5) === "#!AMR") return T("AMR", "audio", "amr", "audio/amr", ["amr", "awb"]);
  if (a4 === "MAC ") return T("Monkey's Audio", "audio", "ape", "audio/x-ape", ["ape"]);
  if (a4 === "wvpk") return T("WavPack", "audio", "wv", "audio/x-wavpack", ["wv"]);
  if (a4 === "TTA1") return T("TTA", "audio", "tta", "audio/x-tta", ["tta"]);
  if (a4 === "DSD ") return T("DSF", "audio", "dsf", "audio/x-dsf", ["dsf"]);
  if (a4 === "caff") return T("CAF", "audio", "caf", "audio/x-caf", ["caf"]);
  if (a4 === ".snd") return T("AU", "audio", "au", "audio/basic", ["au", "snd"]);
  if (sig(b, [0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66, 0xcf, 0x11])) return T("ASF (WMV/WMA)", "video", "wmv", "video/x-ms-asf", ["wmv", "wma", "asf"]);
  if (ascii(b, 0, 3) === "FLV" && b.length > 3 && b[3] === 1) return T("FLV", "video", "flv", "video/x-flv", ["flv", "f4v"]);
  if (a4 === ".RMF") return T("RealMedia", "video", "rm", "application/vnd.rn-realmedia", ["rm", "rmvb", "ra"]);
  const a3 = ascii(b, 0, 3);
  if (a3 === "FWS" || a3 === "CWS" || a3 === "ZWS") return Weak("Flash (SWF)", "video", "swf", "application/x-shockwave-flash", ["swf"]);
  if (sig(b, [0x00, 0x00, 0x01, 0xba])) return T("MPEG program stream", "video", "mpg", "video/mpeg", ["mpg", "mpeg", "vob", "dat", "m2p", "mpe", "mod", "vro"]);
  if (sig(b, [0x00, 0x00, 0x01, 0xb3])) return T("MPEG video", "video", "mpg", "video/mpeg", ["mpg", "mpeg", "m1v", "m2v", "mpv"]);
  if (b.length >= 188 * 3 && b[0] === 0x47 && b[188] === 0x47 && b[376] === 0x47) return T("MPEG transport stream", "video", "ts", "video/mp2t", ["ts", "m2ts", "mts", "tsv", "trp", "mpg"]);
  if (b.length >= 192 * 3 && b[4] === 0x47 && b[196] === 0x47 && b[388] === 0x47) return T("MPEG transport stream (M2TS)", "video", "m2ts", "video/mp2t", ["m2ts", "mts", "ts"]);
  if (mp3Frames(b)) return T("MP3", "audio", "mp3", "audio/mpeg", ["mp3", "mp2", "mpga"]);
  if (b.length >= 7 && b[0] === 0xff && (b[1] & 0xf6) === 0xf0) return Weak("AAC (ADTS)", "audio", "aac", "audio/aac", ["aac", "adts"]);
  if (sig(b, [0x7f, 0xfe, 0x80, 0x01])) return T("DTS", "audio", "dts", "audio/vnd.dts", ["dts", "cpt"]);

  // fonts
  if (a4 === "wOFF") return T("WOFF", "font", "woff", "font/woff", ["woff"]);
  if (a4 === "wOF2") return T("WOFF2", "font", "woff2", "font/woff2", ["woff2"]);
  if (a4 === "OTTO") return T("OpenType (CFF)", "font", "otf", "font/otf", ["otf", "ttf"]);
  if (a4 === "ttcf") return T("TrueType collection", "font", "ttc", "font/collection", ["ttc", "otc"]);
  if ((sig(b, [0x00, 0x01, 0x00, 0x00]) || a4 === "true") && b.length >= 12 && u16be(b, 4) > 0 && u16be(b, 4) < 100) return T("TrueType", "font", "ttf", "font/ttf", ["ttf", "otf", "tte", "dfont"]);
  if (b.length >= 36 && b[34] === 0x4c && b[35] === 0x50 && [0x00010000, 0x00020001, 0x00020002].includes(u32le(b, 8))) return T("Embedded OpenType", "font", "eot", "application/vnd.ms-fontobject", ["eot"]);

  // programs
  if (ascii(b, 0, 2) === "MZ") return pe(b);
  if (sig(b, [0x7f, 0x45, 0x4c, 0x46])) return elf(b);
  const machO = ["", "dylib", "bundle", "so", "o", "kext", "app"];
  if (b.length >= 8 && (sig(b, [0xfe, 0xed, 0xfa, 0xce]) || sig(b, [0xce, 0xfa, 0xed, 0xfe]))) return T("Mach-O 32-bit", "executable", "", "application/x-mach-binary", machO);
  if (b.length >= 8 && (sig(b, [0xfe, 0xed, 0xfa, 0xcf]) || sig(b, [0xcf, 0xfa, 0xed, 0xfe]))) return T("Mach-O 64-bit", "executable", "", "application/x-mach-binary", machO);
  if (b.length >= 8 && sig(b, [0xca, 0xfe, 0xba, 0xbe])) {
    const count = u32be(b, 4);
    if (count >= 1 && count <= 30) return T("Mach-O universal", "executable", "", "application/x-mach-binary", ["", "dylib", "bundle", "so", "app"]);
    return T("Java class", "executable", "class", "application/java-vm", ["class"]);
  }
  if (sig(b, [0x00, 0x61, 0x73, 0x6d])) return T("WebAssembly", "executable", "wasm", "application/wasm", ["wasm"]);
  if (a4 === "dex\n") return T("Android DEX", "executable", "dex", "application/vnd.android.dex", ["dex", "odex"]);
  if (sig(b, [0x4c, 0x00, 0x00, 0x00, 0x01, 0x14, 0x02, 0x00])) return T("Windows shortcut", "data", "lnk", "application/x-ms-shortcut", ["lnk"]);
  if (ascii(b, 0, 16) === "SQLite format 3\0") return T("SQLite", "database", "sqlite", "application/vnd.sqlite3", ["sqlite", "sqlite3", "db", "db3", "s3db", "sl3", "gpkg", "mbtiles", "sqlitedb"]);

  // text
  const encoding = detectEncoding(b, size > b.length);
  if (encoding) return text(preview(b, encoding), tail, encoding);

  if (sig(b, [0x0b, 0x77])) return Weak("AC-3", "audio", "ac3", "audio/ac3", ["ac3", "eac3"]);
  return { format: "", kind: "unknown", ext: "", mime: "application/octet-stream", accepts: [], confident: false, textBased: false };
}

// ---- ZIP ---------------------------------------------------------------------------------------------------------------------

function zip(head: Uint8Array, tail: Uint8Array): DetectedType {
  const names = zipNames(head, tail);
  const mimetype = zipMimetype(head);
  if (mimetype !== null) {
    switch (mimetype) {
      case "application/epub+zip": return T("EPUB", "ebook", "epub", mimetype, ["epub", "kepub"]);
      case "application/vnd.oasis.opendocument.text": return T("OpenDocument text", "document", "odt", mimetype, ["odt", "ott", "fodt"]);
      case "application/vnd.oasis.opendocument.spreadsheet": return T("OpenDocument spreadsheet", "spreadsheet", "ods", mimetype, ["ods", "ots"]);
      case "application/vnd.oasis.opendocument.presentation": return T("OpenDocument presentation", "presentation", "odp", mimetype, ["odp", "otp"]);
      case "application/vnd.oasis.opendocument.graphics": return T("OpenDocument drawing", "image", "odg", mimetype, ["odg", "otg"]);
    }
  }
  const has = (prefix: string) => names.some((n) => n.startsWith(prefix));
  if (has("[Content_Types].xml") || has("_rels/")) {
    if (has("word/")) return T("DOCX (Word)", "document", "docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ["docx", "docm", "dotx", "dotm"]);
    if (has("xl/")) return T("XLSX (Excel)", "spreadsheet", "xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ["xlsx", "xlsm", "xltx", "xltm", "xlam"]);
    if (has("ppt/")) return T("PPTX (PowerPoint)", "presentation", "pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation", ["pptx", "pptm", "potx", "potm", "ppsx", "ppsm"]);
    if (has("visio/")) return T("VSDX (Visio)", "document", "vsdx", "application/vnd.ms-visio.drawing", ["vsdx", "vsdm", "vstx"]);
  }
  if (has("AndroidManifest.xml") && has("classes")) return T("Android app (APK)", "executable", "apk", "application/vnd.android.package-archive", ["apk", "xapk", "aab", "apks"]);
  if (has("META-INF/MANIFEST.MF")) return T("Java archive (JAR)", "executable", "jar", "application/java-archive", ["jar", "war", "ear", "aar", "apk"]);
  if (has("Payload/") && names.some((n) => n.endsWith(".app/") || n.includes(".app/"))) return T("iOS app (IPA)", "executable", "ipa", "application/octet-stream", ["ipa"]);
  return T("ZIP", "archive", "zip", "application/zip", ZIP_FAMILY);
}

export function zipNames(head: Uint8Array, tail: Uint8Array): string[] {
  const names: string[] = [];
  for (let i = tail.length - 22; i >= 0 && i >= tail.length - 22 - 65535; i--) {
    if (tail[i] !== 0x50 || tail[i + 1] !== 0x4b || tail[i + 2] !== 0x05 || tail[i + 3] !== 0x06) continue;
    const cdSize = u32le(tail, i + 12);
    const start = i - cdSize;
    if (start < 0) break;
    let p = start;
    while (p + 46 <= i && names.length < 4000 && tail[p] === 0x50 && tail[p + 1] === 0x4b && tail[p + 2] === 0x01 && tail[p + 3] === 0x02) {
      const n = u16le(tail, p + 28);
      const e = u16le(tail, p + 30);
      const c = u16le(tail, p + 32);
      if (p + 46 + n > tail.length) break;
      names.push(latin1(tail.subarray(p + 46, p + 46 + n)));
      p += 46 + n + e + c;
    }
    break;
  }
  let q = 0;
  while (q + 30 <= head.length && names.length < 4000 && head[q] === 0x50 && head[q + 1] === 0x4b && head[q + 2] === 0x03 && head[q + 3] === 0x04) {
    const flags = u16le(head, q + 6);
    const n = u16le(head, q + 26);
    const e = u16le(head, q + 28);
    const compressed = u32le(head, q + 18);
    if (q + 30 + n > head.length) break;
    const name = latin1(head.subarray(q + 30, q + 30 + n));
    if (!names.includes(name)) names.push(name);
    if ((flags & 0x08) !== 0 || compressed === 0xffffffff) break;
    const next = q + 30 + n + e + compressed;
    if (next > 0x7fffffff) break;
    q = next;
  }
  return names;
}

function zipMimetype(b: Uint8Array): string | null {
  if (b.length < 38 || u16le(b, 26) !== 8 || ascii(b, 30, 8) !== "mimetype" || u16le(b, 8) !== 0) return null;
  const start = 30 + 8 + u16le(b, 28);
  const length = Math.min(u32le(b, 18), 100);
  if (start + length > b.length) return null;
  return ascii(b, start, length).trim();
}

// ---- OLE2 --------------------------------------------------------------------------------------------------------------------

function ole(b: Uint8Array): DetectedType {
  const names = oleNames(b);
  if (names.includes("WordDocument")) return T("DOC (Word 97-2003)", "document", "doc", "application/msword", ["doc", "dot", "wps"]);
  if (names.includes("Workbook") || names.includes("Book")) return T("XLS (Excel 97-2003)", "spreadsheet", "xls", "application/vnd.ms-excel", ["xls", "xlt", "xla"]);
  if (names.includes("PowerPoint Document")) return T("PPT (PowerPoint 97-2003)", "presentation", "ppt", "application/vnd.ms-powerpoint", ["ppt", "pps", "pot"]);
  if (names.some((n) => n.startsWith("__substg1.0_")) || names.includes("__properties_version1.0")) return T("Outlook message", "document", "msg", "application/vnd.ms-outlook", ["msg", "oft"]);
  if (names.includes("VisioDocument")) return T("VSD (Visio)", "document", "vsd", "application/vnd.visio", ["vsd", "vss", "vst"]);
  return Weak("OLE2 compound file", "document", "", "application/x-ole-storage",
    ["doc", "dot", "xls", "xlt", "ppt", "pps", "pot", "msi", "msp", "msm", "mst", "msg", "vsd", "pub", "mpp", "db", "ole", "wps", "xla", "suo", "max", "sldprt"]);
}

export function oleNames(b: Uint8Array): string[] {
  const names: string[] = [];
  if (b.length < 512) return names;
  const shift = u16le(b, 30);
  if (shift !== 9 && shift !== 12) return names;
  const sector = 1 << shift;
  const first = u32le(b, 48);
  if (first >= 0xfffffffa) return names;
  for (let s = 0; s < 8; s++) {
    const offset = (first + 1 + s) * sector;
    if (offset + sector > b.length) break;
    for (let e = 0; e < sector / 128; e++) {
      const entry = offset + e * 128;
      const length = u16le(b, entry + 64);
      const type = b[entry + 66];
      if (type < 1 || type > 5 || length < 2 || length > 64 || length % 2 !== 0) continue;
      let name = "";
      for (let k = 0; k + 1 < length - 2; k += 2) name += String.fromCharCode(u16le(b, entry + k));
      names.push(name);
    }
  }
  return names;
}

// ---- ISO media ---------------------------------------------------------------------------------------------------------------

function iso(b: Uint8Array): DetectedType {
  const major = ascii(b, 8, 4);
  const boxSize = Math.min(u32be(b, 0), Math.min(b.length, 256));
  const brands = [major];
  for (let p = 16; p + 4 <= boxSize; p += 4) brands.push(ascii(b, p, 4));
  const any = (...wanted: string[]) => brands.some((x) => wanted.includes(x));
  if (major === "avif" || major === "avis") return T("AVIF", "image", "avif", "image/avif", ["avif", "avifs", "heif"]);
  if (["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs"].includes(major)) return T("HEIC", "image", "heic", "image/heic", ["heic", "heif", "hif"]);
  if (major === "mif1" || major === "msf1")
    return any("avif", "avis") ? T("AVIF", "image", "avif", "image/avif", ["avif", "heif"]) : T("HEIF", "image", "heic", "image/heif", ["heic", "heif", "hif", "avif"]);
  if (major === "crx ") return T("Canon CR3", "image", "cr3", "image/x-canon-cr3", ["cr3"]);
  if (major === "jp2 ") return T("JPEG 2000", "image", "jp2", "image/jp2", ["jp2", "jpx", "jpf"]);
  if (major === "qt  ") return T("QuickTime", "video", "mov", "video/quicktime", ["mov", "qt", "mp4", "m4v"]);
  if (major === "M4A " || major === "M4B " || major === "M4P ") return T("MPEG-4 audio", "audio", "m4a", "audio/mp4", ["m4a", "m4b", "m4p", "m4r", "mp4", "aac"]);
  if (major === "M4V ") return T("MPEG-4 video", "video", "m4v", "video/x-m4v", ["m4v", "mp4", "mov"]);
  if (major.startsWith("3g")) return T("3GPP", "video", "3gp", "video/3gpp", ["3gp", "3g2", "3gpp", "mp4", "m4a"]);
  if (major === "f4v " || major === "f4p ") return T("F4V", "video", "f4v", "video/mp4", ["f4v", "mp4"]);
  return T("MPEG-4", "video", "mp4", "video/mp4", MP4_FAMILY);
}

// ---- programs ----------------------------------------------------------------------------------------------------------------

function pe(b: Uint8Array): DetectedType {
  if (b.length >= 64) {
    const off = u32le(b, 0x3c);
    if (off < b.length - 26 && ascii(b, off, 4) === "PE\0\0") {
      const p = off;
      const machines: Record<number, string> = { 0x14c: "x86", 0x8664: "x86-64", 0xaa64: "ARM64", 0x1c4: "ARM", 0x200: "IA-64", 0xebc: "EFI byte code" };
      const machine = machines[u16le(b, p + 4)] ?? null;
      const dll = (u16le(b, p + 22) & 0x2000) !== 0;
      const plus = b.length > p + 26 && u16le(b, p + 24) === 0x20b;
      const subsystem = b.length > p + 24 + 70 ? u16le(b, p + 24 + 68) : 0;
      const efi = subsystem === 10 || subsystem === 11 || subsystem === 12;
      const format = `${plus ? "PE32+" : "PE32"} ${dll ? "DLL" : subsystem === 1 ? "driver" : efi ? "EFI" : "EXE"}`;
      const mime = "application/vnd.microsoft.portable-executable";
      if (dll) return T(format, "library", "dll", mime, ["dll", "ocx", "cpl", "ax", "drv", "mui", "winmd", "node", "pyd", "acm", "tlb", "ime", "scr", "sys", "efi"], machine);
      if (subsystem === 1) return T(format, "executable", "sys", mime, ["sys", "exe", "dll", "drv"], machine);
      if (efi) return T(format, "executable", "efi", "application/efi", ["efi", "exe"], machine);
      return T(format, "executable", "exe", mime, ["exe", "com", "scr", "cpl", "msstyles", "mui", "efi", "sfx", "bin"], machine);
    }
  }
  return T("MS-DOS program", "executable", "exe", "application/x-dosexec", ["exe", "com", "dll", "sys", "ovl", "drv"]);
}

function elf(b: Uint8Array): DetectedType {
  if (b.length < 20) return T("ELF", "executable", "", "application/x-elf", ["", "elf", "so", "o", "bin", "out", "ko", "axf", "prx", "run", "appimage"]);
  const bits = b[4] === 2 ? "64-bit" : "32-bit";
  const little = b[5] !== 2;
  const type = little ? u16le(b, 16) : u16be(b, 16);
  const machines: Record<number, string> = { 0x03: "x86", 0x3e: "x86-64", 0xb7: "ARM64", 0x28: "ARM", 0xf3: "RISC-V", 0x08: "MIPS", 0x14: "PowerPC", 0x15: "PowerPC 64" };
  const machine = machines[little ? u16le(b, 18) : u16be(b, 18)] ?? null;
  const what = type === 1 ? "object" : type === 2 ? "executable" : type === 3 ? "shared object" : type === 4 ? "core dump" : "file";
  const accepts = ["", "elf", "so", "o", "bin", "out", "ko", "axf", "prx", "run", "appimage", "mod", "puff"];
  return type === 3 ? T(`ELF ${bits} ${what}`, "library", "so", "application/x-sharedlib", accepts, machine) : T(`ELF ${bits} ${what}`, "executable", "", "application/x-executable", accepts, machine);
}

// ---- text --------------------------------------------------------------------------------------------------------------------

function trimStartChars(s: string, chars: string): string {
  let i = 0;
  while (i < s.length && chars.includes(s[i])) i++;
  return s.slice(i);
}
function trimEndChars(s: string, chars: string): string {
  let i = s.length;
  while (i > 0 && chars.includes(s[i - 1])) i--;
  return s.slice(0, i);
}

function text(previewText: string, tail: Uint8Array, encoding: TextEncodingInfo): DetectedType {
  const fmt = (format: string, kind: string, ext: string, mime: string, accepts: readonly string[], confident = true): DetectedType => ({
    format, kind, ext, mime, accepts, confident, textBased: true, encoding,
  });
  const t = trimStartChars(previewText, "﻿ \t\r\n");
  if (t.startsWith("#!")) return script(t, encoding);

  const lower = (t.length > 512 ? t.slice(0, 512) : t).toLowerCase();
  if (lower.startsWith("<?xml") || lower.startsWith("<svg") || lower.startsWith("<!doctype svg")) {
    switch (xmlRoot(t)) {
      case "svg": return fmt("SVG", "image", "svg", "image/svg+xml", ["svg", "xml"]);
      case "html": return fmt("XHTML", "text", "html", "application/xhtml+xml", ["html", "htm", "xhtml", "xht", "xml"]);
      case "rss": return fmt("RSS feed", "data", "rss", "application/rss+xml", ["rss", "xml"]);
      case "feed": return fmt("Atom feed", "data", "atom", "application/atom+xml", ["atom", "xml"]);
      case "tt": return fmt("TTML subtitles", "text", "ttml", "application/ttml+xml", ["ttml", "dfxp", "xml"]);
      case "fictionbook": return fmt("FictionBook", "ebook", "fb2", "application/x-fictionbook+xml", ["fb2", "xml"]);
      case "plist": return fmt("Property list", "data", "plist", "application/x-plist", ["plist", "xml"]);
      case "gpx": return fmt("GPX", "data", "gpx", "application/gpx+xml", ["gpx", "xml"]);
      case "kml": return fmt("KML", "data", "kml", "application/vnd.google-earth.kml+xml", ["kml", "xml"]);
      case "sami": return fmt("SAMI subtitles", "text", "smi", "application/smil", ["smi", "sami"]);
      default: return fmt("XML", "data", "xml", "application/xml", ["xml", "xsd", "xsl", "xslt", "config", "csproj", "props", "targets", "resx", "xaml", "plist", "svg", "rss", "atom", "kml", "gpx", "ttml", "dfxp", "fb2", "xhtml", "nfo", "opf", "ncx", "manifest", "wsdl", "xlf", "xliff", "drawio", "musicxml", "tcx", "storyboard", "xib", "vcxproj", "nuspec", "sln", "pom", "aspx", "glade", "ui", "qrc", "ts"]);
    }
  }
  if (lower.startsWith("<!doctype html") || lower.startsWith("<html") || lower.startsWith("<head"))
    return fmt("HTML", "text", "html", "text/html", ["html", "htm", "xhtml", "shtml", "mhtml", "php", "asp", "aspx", "jsp", "hta", "vue", "svelte", "erb", "cshtml", "razor", "htmlz"]);
  if (lower.startsWith("<sami")) return fmt("SAMI subtitles", "text", "smi", "application/smil", ["smi", "sami"]);
  if (t.toUpperCase().startsWith("BEGIN:VCARD")) return fmt("vCard", "data", "vcf", "text/vcard", ["vcf", "vcard"]);
  if (t.toUpperCase().startsWith("BEGIN:VCALENDAR")) return fmt("iCalendar", "data", "ics", "text/calendar", ["ics", "ical", "ifb", "vcs"]);
  if (t.startsWith("WEBVTT")) return fmt("WebVTT subtitles", "text", "vtt", "text/vtt", ["vtt"]);
  if (looksLikeSrt(t)) return fmt("SRT subtitles", "text", "srt", "application/x-subrip", ["srt"]);
  if (t.startsWith("[Script Info]")) return fmt("ASS subtitles", "text", "ass", "text/x-ssa", ["ass", "ssa"]);
  if (t.length > 0 && (t[0] === "{" || t[0] === "[")) {
    const end = trimEndChars(tailText(tail, encoding), " \t\r\n\0");
    const last = end.length > 0 ? end[end.length - 1] : "\0";
    if ((t[0] === "{" && last === "}") || (t[0] === "[" && last === "]")) {
      const pieces = t.split("\n");
      if (!t.endsWith("\n")) pieces.pop();
      const lines = pieces.map((l) => l.trim()).filter((l) => l.length > 0);
      const jsonl = t[0] === "{" && lines.length >= 2 && lines.every((l) => l.startsWith("{") && l.endsWith("}"));
      return jsonl
        ? fmt("JSON Lines", "data", "jsonl", "application/jsonl", ["jsonl", "ndjson", "json", "log"])
        : fmt("JSON", "data", "json", "application/json", ["json", "geojson", "topojson", "jsonld", "map", "webmanifest", "ipynb", "har", "jsonc", "json5", "babelrc", "eslintrc", "prettierrc", "lock", "jsonl", "ndjson", "avsc", "gltf", "lottie", "bmfc", "code-workspace", "sarif"]);
    }
  }
  return fmt("", "text", "txt", "text/plain", [], false);
}

function script(t: string, encoding: TextEncodingInfo): DetectedType {
  const first = t.split("\n")[0].trim();
  const parts = first.slice(2).trim().split(/[ \t]/).filter((p) => p.length > 0);
  let program = parts.length === 0 ? "" : parts[0].split("/").pop()!;
  if (program === "env" && parts.length > 1) program = parts[1] === "-S" && parts.length > 2 ? parts[2] : parts[1];
  program = program.toLowerCase();
  const detail = program.length > 0 ? { detail: program } : {};
  const S = (format: string, ext: string, mime: string, accepts: readonly string[]): DetectedType => ({ format, kind: "script", ext, mime, accepts, confident: true, textBased: true, encoding, ...detail });
  if (program.startsWith("python")) return S("Python script", "py", "text/x-python", ["py", "pyw", "pyz", ""]);
  if (["sh", "bash", "zsh", "dash", "ksh", "ash", "fish", "busybox"].includes(program)) return S("Shell script", "sh", "application/x-sh", ["sh", "bash", "zsh", "ksh", "command", "fish", "run", "bats", ""]);
  if (["node", "nodejs", "deno", "bun", "tsx", "ts-node"].includes(program)) return S("JavaScript", "js", "text/javascript", ["js", "mjs", "cjs", "ts", "mts", "cts", ""]);
  if (program.startsWith("perl")) return S("Perl script", "pl", "text/x-perl", ["pl", "pm", "cgi", "t", ""]);
  if (program.startsWith("ruby")) return S("Ruby script", "rb", "text/x-ruby", ["rb", "rake", "gemspec", ""]);
  if (program.startsWith("php")) return S("PHP script", "php", "application/x-httpd-php", ["php", "phtml", ""]);
  if (program === "pwsh" || program === "powershell") return S("PowerShell script", "ps1", "text/plain", ["ps1", "psm1", ""]);
  if (program.startsWith("lua")) return S("Lua script", "lua", "text/x-lua", ["lua", ""]);
  if (program === "rscript") return S("R script", "r", "text/plain", ["r", ""]);
  return { format: "Script", kind: "script", ext: "", mime: "text/plain", accepts: [], confident: false, textBased: true, encoding, ...detail };
}

const isNameChar = (c: string) => /[A-Za-z0-9]/.test(c);
const localName = (name: string) => (name.includes(":") ? name.slice(name.lastIndexOf(":") + 1) : name);

function xmlRoot(t: string): string {
  let i = 0;
  while (i < t.length) {
    const lt = t.indexOf("<", i);
    if (lt < 0 || lt + 1 >= t.length) return "";
    const c = t[lt + 1];
    if (c === "?" || c === "!") {
      if (t.startsWith("<!--", lt)) {
        const end = t.indexOf("-->", lt);
        if (end < 0) return "";
        i = end + 3;
        continue;
      }
      const close = t.indexOf(">", lt);
      if (close < 0) return "";
      if (t.slice(lt, lt + 9).toUpperCase() === "<!DOCTYPE") {
        let k = lt + 9;
        while (k < close && " \t\r\n".includes(t[k])) k++;
        const from = k;
        while (k < close && (isNameChar(t[k]) || t[k] === ":" || t[k] === "-" || t[k] === "_")) k++;
        if (k > from) return localName(t.slice(from, k)).toLowerCase();
      }
      i = close + 1;
      continue;
    }
    let j = lt + 1;
    while (j < t.length && (isNameChar(t[j]) || t[j] === ":" || t[j] === "-" || t[j] === "_" || t[j] === ".")) j++;
    return localName(t.slice(lt + 1, j)).toLowerCase();
  }
  return "";
}

function looksLikeSrt(t: string): boolean {
  const all = t.split("\n").map((l) => trimEndChars(l, "\r"));
  let s = 0;
  while (s < all.length && all[s].trim().length === 0) s++;
  const lines = all.slice(s, s + 3);
  return lines.length >= 2 && /^[0-9]+$/.test(lines[0].trim()) && lines[1].includes("-->") && lines[1].trim().length >= 16 && isDigit(lines[1].trim()[0]);
}

function tailText(tail: Uint8Array, encoding: TextEncodingInfo): string {
  const start = Math.max(0, tail.length - 64);
  const slice = tail.subarray(start);
  if (encoding.name.startsWith("UTF-16")) {
    const le = encoding.name.endsWith("LE");
    const odd = (tail.length - start) % 2;
    let s = "";
    for (let i = odd; i + 1 < slice.length; i += 2) s += String.fromCharCode(le ? slice[i] | (slice[i + 1] << 8) : (slice[i] << 8) | slice[i + 1]);
    return s;
  }
  return latin1(slice);
}

function jpegSize(b: Uint8Array): string | null {
  let p = 2;
  while (p + 9 < b.length) {
    if (b[p] !== 0xff) {
      p++;
      continue;
    }
    const marker = b[p + 1];
    if (marker === 0xff) {
      p++;
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      p += 2;
      continue;
    }
    const length = u16be(b, p + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return `${u16be(b, p + 7)} × ${u16be(b, p + 5)}`;
    if (marker === 0xda || length < 2) return null;
    p += 2 + length;
  }
  return null;
}

function webpSize(b: Uint8Array): string | null {
  if (b.length < 30) return null;
  switch (ascii(b, 12, 4)) {
    case "VP8X": return `${1 + (b[24] | (b[25] << 8) | (b[26] << 16))} × ${1 + (b[27] | (b[28] << 8) | (b[29] << 16))}`;
    case "VP8 ": return `${u16le(b, 26) & 0x3fff} × ${u16le(b, 28) & 0x3fff}`;
    case "VP8L": {
      const bits = u32le(b, 21);
      return `${(bits & 0x3fff) + 1} × ${((bits >>> 14) & 0x3fff) + 1}`;
    }
  }
  return null;
}

function gzipName(b: Uint8Array): string | null {
  if (b.length < 10 || (b[3] & 0x08) === 0) return null;
  let p = 10;
  if ((b[3] & 0x04) !== 0) {
    if (p + 2 > b.length) return null;
    p += 2 + u16le(b, p);
  }
  let end = p;
  while (end < b.length && b[end] !== 0 && end - p < 255) end++;
  return end > p && end < b.length ? latin1(b.subarray(p, end)) : null;
}

const MP3_RATES1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const MP3_RATES2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];

function mp3Frames(b: Uint8Array): boolean {
  const first = mp3FrameLength(b, 0);
  if (first <= 0) return false;
  return first + 4 <= b.length && mp3FrameLength(b, first) > 0;
}

function mp3FrameLength(b: Uint8Array, p: number): number {
  if (p + 4 > b.length || b[p] !== 0xff || (b[p + 1] & 0xe0) !== 0xe0) return 0;
  const version = (b[p + 1] >> 3) & 3;
  const layer = (b[p + 1] >> 1) & 3;
  if (version === 1 || layer !== 1) return 0;
  const bitrateIndex = b[p + 2] >> 4;
  const rateIndex = (b[p + 2] >> 2) & 3;
  if (bitrateIndex === 0 || bitrateIndex === 15 || rateIndex === 3) return 0;
  const padding = (b[p + 2] >> 1) & 1;
  const rates = version === 3 ? [44100, 48000, 32000] : version === 2 ? [22050, 24000, 16000] : [11025, 12000, 8000];
  const bitrate = (version === 3 ? MP3_RATES1 : MP3_RATES2)[bitrateIndex] * 1000;
  return Math.trunc(((version === 3 ? 144 : 72) * bitrate) / rates[rateIndex]) + padding;
}

/** The right extension when the current one is wrong, else null (same rule as the Windows ExtensionVerdict). */
export function suggestExtension(type: DetectedType, extension: string): string | null {
  if (type.textBased) {
    if (extension.length === 0 || !BINARY_EXTENSIONS.has(extension) || type.accepts.includes(extension)) return null;
    return type.ext.length > 0 ? type.ext : "txt";
  }
  if (!type.confident || (type.ext.length === 0 && extension.length === 0)) return null;
  if (type.accepts.includes(extension)) return null;
  return type.ext.length > 0 ? type.ext : null;
}

export function extensionOfName(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLowerCase() : "";
}
