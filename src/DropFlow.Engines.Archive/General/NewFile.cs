// SPDX-License-Identifier: GPL-3.0-or-later
using DropFlow.Core.Output;

namespace DropFlow.Engines.Archive.General;

/// <summary>
/// Writes a result as a NEW file beside its source (<c>name (suffix).ext</c>, numbered when taken) and never over an existing one: the file is
/// created with <see cref="FileMode.CreateNew"/>, so a name taken between choosing it and writing just moves on to the next.
/// </summary>
internal static class NewFile
{
    public static string Write(string input, string? extension, string suffix, string? outputDirectory, ReadOnlySpan<byte> content)
    {
        var resolver = new OutputPathResolver();
        for (var attempt = 0; ; attempt++)
        {
            var path = resolver.ForFile(input, extension, suffix, outputDirectory);
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            FileStream stream;
            try
            {
                stream = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None);
            }
            catch (IOException) when (attempt < 8 && File.Exists(path))
            {
                continue; // taken in the meantime: next name
            }
            try
            {
                using (stream) stream.Write(content);
                return path;
            }
            catch
            {
                TryDelete(path);
                throw;
            }
        }
    }

    public static void TryDelete(string path)
    {
        try { File.Delete(path); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { /* best effort */ }
    }
}
