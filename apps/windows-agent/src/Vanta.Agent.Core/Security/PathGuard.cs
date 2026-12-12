using Vanta.Agent.Core.Storage;

namespace Vanta.Agent.Core.Security;

/// <summary>
/// Strict path validator enforcing that every remote file operation stays strictly
/// inside an owner-approved Windows directory, preventing path traversal, alternate
/// data streams, reserved device names, and symlink/junction escapes.
/// </summary>
public sealed class PathGuard
{
    private static readonly HashSet<string> ReservedNames = new(StringComparer.OrdinalIgnoreCase)
    {
        "CON", "PRN", "AUX", "NUL",
        "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
        "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
    };

    private readonly Dictionary<string, (ApprovedFolder Folder, string CanonicalRoot)> _roots;

    public PathGuard(IEnumerable<ApprovedFolder> folders)
    {
        _roots = new Dictionary<string, (ApprovedFolder, string)>(StringComparer.Ordinal);
        foreach (var f in folders)
        {
            if (string.IsNullOrWhiteSpace(f.Id) || string.IsNullOrWhiteSpace(f.Path)) continue;
            var full = Path.GetFullPath(f.Path).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            _roots[f.Id] = (f, full);
        }
    }

    public IReadOnlyList<ApprovedFolder> Roots => _roots.Values.Select(v => v.Folder).ToList();

    public bool TryResolve(string virtualPath, out string fullPath, out string? error)
    {
        fullPath = string.Empty;
        error = null;

        if (string.IsNullOrWhiteSpace(virtualPath))
        {
            error = "Path cannot be empty";
            return false;
        }

        if (virtualPath.Contains('\0') || virtualPath.Contains(':') || virtualPath.StartsWith("\\\\") || virtualPath.StartsWith("//"))
        {
            error = "Invalid path characters";
            return false;
        }

        var normalized = virtualPath.Replace('\\', '/').Trim('/');
        var segments = normalized.Split('/', StringSplitOptions.RemoveEmptyEntries);
        if (segments.Length == 0)
        {
            error = "Missing root identifier";
            return false;
        }

        var rootId = segments[0];
        if (!_roots.TryGetValue(rootId, out var rootEntry))
        {
            error = "Folder is not approved";
            return false;
        }

        for (int i = 1; i < segments.Length; i++)
        {
            if (!IsValidSegment(segments[i]))
            {
                error = $"Invalid path segment '{segments[i]}'";
                return false;
            }
        }

        var combined = segments.Length == 1
            ? rootEntry.CanonicalRoot
            : Path.Combine(new[] { rootEntry.CanonicalRoot }.Concat(segments.Skip(1)).ToArray());

        string candidate;
        try
        {
            candidate = Path.GetFullPath(combined);
        }
        catch
        {
            error = "Path canonicalization failed";
            return false;
        }

        if (!IsWithinRoot(candidate, rootEntry.CanonicalRoot))
        {
            error = "Path escapes approved root";
            return false;
        }

        // Verify no existing directory/file component along the path is a reparse point (symlink/junction)
        // escaping the approved root.
        if (!VerifyNoReparseEscape(rootEntry.CanonicalRoot, segments.Skip(1)))
        {
            error = "Symbolic links or junctions outside approved folder are not allowed";
            return false;
        }

        fullPath = candidate;
        return true;
    }

    public static bool IsValidSegment(string segment)
    {
        if (string.IsNullOrEmpty(segment) || segment is "." or "..") return false;
        if (segment.EndsWith('.') || segment.EndsWith(' ')) return false;
        if (segment.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0) return false;
        if (segment.Contains(':')) return false;

        var baseName = segment.Split('.')[0];
        if (ReservedNames.Contains(baseName)) return false;

        return true;
    }

    private static bool IsWithinRoot(string candidate, string canonicalRoot)
    {
        if (string.Equals(candidate, canonicalRoot, StringComparison.OrdinalIgnoreCase))
            return true;
        var prefix = canonicalRoot + Path.DirectorySeparatorChar;
        return candidate.StartsWith(prefix, StringComparison.OrdinalIgnoreCase);
    }

    private static bool VerifyNoReparseEscape(string canonicalRoot, IEnumerable<string> relativeSegments)
    {
        var current = canonicalRoot;
        foreach (var seg in relativeSegments)
        {
            current = Path.Combine(current, seg);
            if (!File.Exists(current) && !Directory.Exists(current))
            {
                break; // Remaining segments do not exist yet (e.g. mkdir / upload target).
            }

            try
            {
                var attrs = File.GetAttributes(current);
                if ((attrs & FileAttributes.ReparsePoint) != 0)
                {
                    FileSystemInfo fsi = Directory.Exists(current)
                        ? new DirectoryInfo(current)
                        : new FileInfo(current);
                    var target = fsi.ResolveLinkTarget(returnFinalTarget: true);
                    if (target is null) return false;
                    var resolved = Path.GetFullPath(target.FullName);
                    if (!IsWithinRoot(resolved, canonicalRoot))
                        return false;
                }
            }
            catch
            {
                return false;
            }
        }
        return true;
    }
}
