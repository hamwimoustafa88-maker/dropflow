// SPDX-License-Identifier: GPL-3.0-or-later
namespace DropFlow.Engines.Archive.General.Text;

public enum DiffKind { Equal, Delete, Insert }

/// <summary>A run of the diff: <c>A[AStart..AEnd)</c> and <c>B[BStart..BEnd)</c>. Equal runs cover both; Delete only A; Insert only B.</summary>
public readonly record struct DiffRun(DiffKind Kind, int AStart, int AEnd, int BStart, int BEnd);

/// <summary>
/// Myers' O(ND) difference algorithm with linear space (the "middle snake" bisection), on sequences of integer ids (lines or words mapped to
/// ids). Deterministic, and ported line by line to the website (web/src/engine/lib/text-diff.ts) so both produce the same runs. A work budget
/// keeps huge, very different inputs bounded: when it runs out, the remaining part is reported as deleted and inserted as a whole.
/// The result is normalised: runs of one kind are merged, and between two equal runs the deletion comes before the insertion.
/// </summary>
public sealed class SequenceDiff
{
    public const long DefaultBudget = 30_000_000;

    private readonly int[] _a;
    private readonly int[] _b;
    private long _budget;
    private readonly List<DiffRun> _raw = [];

    private SequenceDiff(int[] a, int[] b, long budget)
    {
        _a = a;
        _b = b;
        _budget = budget;
    }

    public static IReadOnlyList<DiffRun> Diff(int[] a, int[] b, long budget = DefaultBudget)
    {
        var d = new SequenceDiff(a, b, budget);
        d.Run(0, a.Length, 0, b.Length);
        return Normalize(d._raw);
    }

    private void Run(int a0, int a1, int b0, int b1)
    {
        // common prefix and suffix
        var prefix = 0;
        while (a0 + prefix < a1 && b0 + prefix < b1 && _a[a0 + prefix] == _b[b0 + prefix]) prefix++;
        if (prefix > 0) Emit(DiffKind.Equal, a0, a0 + prefix, b0, b0 + prefix);
        a0 += prefix;
        b0 += prefix;
        var suffix = 0;
        while (a0 < a1 - suffix && b0 < b1 - suffix && _a[a1 - 1 - suffix] == _b[b1 - 1 - suffix]) suffix++;

        Middle(a0, a1 - suffix, b0, b1 - suffix);
        if (suffix > 0) Emit(DiffKind.Equal, a1 - suffix, a1, b1 - suffix, b1);
    }

    private void Middle(int a0, int a1, int b0, int b1)
    {
        if (a0 == a1 && b0 == b1) return;
        if (a0 == a1) { Emit(DiffKind.Insert, a0, a0, b0, b1); return; }
        if (b0 == b1) { Emit(DiffKind.Delete, a0, a1, b0, b0); return; }
        Bisect(a0, a1, b0, b1);
    }

    private void Bisect(int a0, int a1, int b0, int b1)
    {
        int n = a1 - a0, m = b1 - b0;
        var maxD = (n + m + 1) / 2;
        var offset = maxD;
        var length = 2 * maxD + 2;
        var v1 = new int[length];
        var v2 = new int[length];
        Array.Fill(v1, -1);
        Array.Fill(v2, -1);
        v1[offset + 1] = 0;
        v2[offset + 1] = 0;
        var delta = n - m;
        var front = delta % 2 != 0;
        int k1Start = 0, k1End = 0, k2Start = 0, k2End = 0;

        for (var d = 0; d < maxD; d++)
        {
            for (var k1 = -d + k1Start; k1 <= d - k1End; k1 += 2)
            {
                if (--_budget < 0) { GiveUp(a0, a1, b0, b1); return; }
                var k1Offset = offset + k1;
                int x1 = k1 == -d || (k1 != d && v1[k1Offset - 1] < v1[k1Offset + 1]) ? v1[k1Offset + 1] : v1[k1Offset - 1] + 1;
                var y1 = x1 - k1;
                while (x1 < n && y1 < m && _a[a0 + x1] == _b[b0 + y1]) { x1++; y1++; }
                v1[k1Offset] = x1;
                if (x1 > n) k1End += 2;
                else if (y1 > m) k1Start += 2;
                else if (front)
                {
                    var k2Offset = offset + delta - k1;
                    if (k2Offset >= 0 && k2Offset < length && v2[k2Offset] != -1 && x1 >= n - v2[k2Offset])
                    {
                        Split(a0, a1, b0, b1, x1, y1);
                        return;
                    }
                }
            }

            for (var k2 = -d + k2Start; k2 <= d - k2End; k2 += 2)
            {
                if (--_budget < 0) { GiveUp(a0, a1, b0, b1); return; }
                var k2Offset = offset + k2;
                int x2 = k2 == -d || (k2 != d && v2[k2Offset - 1] < v2[k2Offset + 1]) ? v2[k2Offset + 1] : v2[k2Offset - 1] + 1;
                var y2 = x2 - k2;
                while (x2 < n && y2 < m && _a[a1 - 1 - x2] == _b[b1 - 1 - y2]) { x2++; y2++; }
                v2[k2Offset] = x2;
                if (x2 > n) k2End += 2;
                else if (y2 > m) k2Start += 2;
                else if (!front)
                {
                    var k1Offset = offset + delta - k2;
                    if (k1Offset >= 0 && k1Offset < length && v1[k1Offset] != -1)
                    {
                        var x1 = v1[k1Offset];
                        var y1 = offset + x1 - k1Offset;
                        if (x1 >= n - x2)
                        {
                            Split(a0, a1, b0, b1, x1, y1);
                            return;
                        }
                    }
                }
            }
        }
        GiveUp(a0, a1, b0, b1);
    }

    private void Split(int a0, int a1, int b0, int b1, int x, int y)
    {
        Run(a0, a0 + x, b0, b0 + y);
        Run(a0 + x, a1, b0 + y, b1);
    }

    private void GiveUp(int a0, int a1, int b0, int b1)
    {
        Emit(DiffKind.Delete, a0, a1, b0, b0);
        Emit(DiffKind.Insert, a1, a1, b0, b1);
    }

    private void Emit(DiffKind kind, int a0, int a1, int b0, int b1)
    {
        if (a0 == a1 && b0 == b1) return;
        _raw.Add(new DiffRun(kind, a0, a1, b0, b1));
    }

    /// <summary>Merges runs: equal runs that touch become one; every change between two equal runs becomes one deletion then one insertion.</summary>
    private static List<DiffRun> Normalize(List<DiffRun> raw)
    {
        var result = new List<DiffRun>();
        var i = 0;
        while (i < raw.Count)
        {
            if (raw[i].Kind == DiffKind.Equal)
            {
                var r = raw[i];
                var end = i + 1;
                while (end < raw.Count && raw[end].Kind == DiffKind.Equal) { r = r with { AEnd = raw[end].AEnd, BEnd = raw[end].BEnd }; end++; }
                result.Add(r);
                i = end;
                continue;
            }
            int aStart = raw[i].AStart, aEnd = raw[i].AStart, bStart = raw[i].BStart, bEnd = raw[i].BStart;
            var j = i;
            while (j < raw.Count && raw[j].Kind != DiffKind.Equal)
            {
                aEnd = Math.Max(aEnd, raw[j].AEnd);
                bEnd = Math.Max(bEnd, raw[j].BEnd);
                aStart = Math.Min(aStart, raw[j].AStart);
                bStart = Math.Min(bStart, raw[j].BStart);
                j++;
            }
            if (aEnd > aStart) result.Add(new DiffRun(DiffKind.Delete, aStart, aEnd, bStart, bStart));
            if (bEnd > bStart) result.Add(new DiffRun(DiffKind.Insert, aEnd, aEnd, bStart, bEnd));
            i = j;
        }
        return result;
    }
}
