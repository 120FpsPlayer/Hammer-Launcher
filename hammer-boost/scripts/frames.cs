// A little „game” for the check on Windows: a window that shows a picture about 100 times a second through DirectX 11 (drawn by the processor – there
// is no graphics card on GitHub's computers), so „Test FPS” has real frames to count. Compiled by scripts/check-windows.js with Windows' own csc.exe.
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

static class Frames {
  [StructLayout(LayoutKind.Sequential)]
  struct Desc { public uint W, H, HzN, HzD, Format, Lines, Scaling, Count, Quality, Usage, Buffers; public IntPtr Window; public int Windowed; public uint Swap, Flags; }
  [DllImport("d3d11.dll")]
  static extern int D3D11CreateDeviceAndSwapChain(IntPtr adapter, int driver, IntPtr sw, uint flags, IntPtr levels, uint n, uint sdk, ref Desc d, out IntPtr swap, out IntPtr device, out int level, out IntPtr context);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)]
  delegate int PresentFn(IntPtr self, uint sync, uint flags);

  [STAThread]
  static int Main(string[] a) {
    var f = new Form { Width = 640, Height = 400, Text = "klatki" };
    f.Show();
    var d = new Desc { W = 640, H = 400, HzN = 60, HzD = 1, Format = 28, Count = 1, Usage = 0x20, Buffers = 2, Window = f.Handle, Windowed = 1, Swap = 4 };
    IntPtr swap, device, context; int level;
    int r = D3D11CreateDeviceAndSwapChain(IntPtr.Zero, 5, IntPtr.Zero, 0, IntPtr.Zero, 0, 7, ref d, out swap, out device, out level, out context);
    if (r != 0) { Console.WriteLine("D3D11 0x" + r.ToString("x")); return 1; }
    var present = (PresentFn)Marshal.GetDelegateForFunctionPointer(Marshal.ReadIntPtr(Marshal.ReadIntPtr(swap), 8 * IntPtr.Size), typeof(PresentFn));
    var t = Stopwatch.StartNew(); int n = 0; int seconds = int.Parse(a[0]);
    while (t.Elapsed.TotalSeconds < seconds) {
      present(swap, 0, 0); n++; Application.DoEvents();
      while (t.Elapsed.TotalMilliseconds < n * 10) Thread.Sleep(1);
      if (n % 100 == 0) Thread.Sleep(50); // a stutter once a second
    }
    Console.WriteLine(n + " klatek w " + seconds + " s");
    return 0;
  }
}
