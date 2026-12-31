# The refresh rate of one screen, everything else as it is.
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class HbHz {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct DM { [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Dev; public short Spec, Drv, Size, Extra; public int Fields, X, Y, Orient, Fixed; public short Color, Duplex, YRes, TT, Collate; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Form; public short LogPixels; public int Bits, W, H, Flags2, Hz, I1, I2, I3, I4, R1, R2, P1, P2; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplaySettings(string d, int i, ref DM o);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int ChangeDisplaySettingsEx(string d, ref DM m, IntPtr h, int f, IntPtr p);
  public static int[] Set(string id, int hz) {
    var m = new DM(); m.Size = (short)Marshal.SizeOf(m); if (!EnumDisplaySettings(id, -1, ref m)) return new int[] { -9, 0 };
    m.Hz = hz; m.Fields = 0x400000 | 0x80000 | 0x100000 | 0x40000; int r = ChangeDisplaySettingsEx(id, ref m, IntPtr.Zero, 2, IntPtr.Zero); if (r == 0) r = ChangeDisplaySettingsEx(id, ref m, IntPtr.Zero, 1, IntPtr.Zero);
    var n = new DM(); n.Size = (short)Marshal.SizeOf(n); EnumDisplaySettings(id, -1, ref n); return new int[] { r, n.Hz };
  }
}
'@
$r = [HbHz]::Set($in.id, [int]$in.hz)
[Console]::Out.Write((ConvertTo-Json @{ code = $r[0]; hz = $r[1] } -Compress))
