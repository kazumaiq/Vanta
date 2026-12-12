using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

namespace Vanta.Agent.RemoteDesktop;

/// <summary>
/// Captures the interactive desktop of the logged-in user session via GDI BitBlt.
/// Must only run inside an interactive user session (never Session 0).
/// </summary>
public sealed class DesktopCapturer
{
    public (int Width, int Height, byte[] Bgr24) CapturePrimaryScreen(int maxWidth, int maxHeight)
    {
        int srcW = GetSystemMetrics(0 /* SM_CXSCREEN */);
        int srcH = GetSystemMetrics(1 /* SM_CYSCREEN */);
        if (srcW <= 0 || srcH <= 0) return (0, 0, Array.Empty<byte>());

        double scale = Math.Min(1.0, Math.Min((double)maxWidth / srcW, (double)maxHeight / srcH));
        // Align to 16-pixel macroblock boundaries for clean VP8/I420 encoding.
        int dstW = Math.Max(16, ((int)(srcW * scale)) & ~15);
        int dstH = Math.Max(16, ((int)(srcH * scale)) & ~15);

        using var srcBmp = new Bitmap(srcW, srcH, PixelFormat.Format24bppRgb);
        using (var g = Graphics.FromImage(srcBmp))
        {
            g.CopyFromScreen(0, 0, 0, 0, new Size(srcW, srcH), CopyPixelOperation.SourceCopy);
        }

        Bitmap target = srcBmp;
        Bitmap? resized = null;
        if (dstW != srcW || dstH != srcH)
        {
            resized = new Bitmap(dstW, dstH, PixelFormat.Format24bppRgb);
            using var g2 = Graphics.FromImage(resized);
            g2.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.Bilinear;
            g2.DrawImage(srcBmp, 0, 0, dstW, dstH);
            target = resized;
        }

        try
        {
            var rect = new Rectangle(0, 0, dstW, dstH);
            var data = target.LockBits(rect, ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
            try
            {
                int rowBytes = dstW * 3;
                var bgr = new byte[rowBytes * dstH];
                for (int y = 0; y < dstH; y++)
                {
                    Marshal.Copy(IntPtr.Add(data.Scan0, y * data.Stride), bgr, y * rowBytes, rowBytes);
                }
                return (dstW, dstH, bgr);
            }
            finally
            {
                target.UnlockBits(data);
            }
        }
        finally
        {
            resized?.Dispose();
        }
    }

    [DllImport("user32.dll")]
    private static extern int GetSystemMetrics(int nIndex);
}
