# Tells the running Windows what the registry says already (mouse, keys, animations), so nobody has to sign in again.
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class HbLive {
  [StructLayout(LayoutKind.Sequential)] public struct Two { public int cb, v; }
  [StructLayout(LayoutKind.Sequential)] public struct Filter { public int cb, flags, wait, delay, repeat, bounce; }
  [DllImport("user32.dll", EntryPoint = "SystemParametersInfoW")] static extern bool Mouse(int a, int b, int[] c, int d);
  [DllImport("user32.dll", EntryPoint = "SystemParametersInfoW")] static extern bool Pair(int a, int b, ref Two c, int d);
  [DllImport("user32.dll", EntryPoint = "SystemParametersInfoW")] static extern bool Keys(int a, int b, ref Filter c, int d);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, int m, IntPtr w, string l, int f, int t, out IntPtr r);
  public static bool SetMouse(int a, int b, int c) { return Mouse(4, 0, new int[] { a, b, c }, 2); }
  public static int[] GetMouse() { var v = new int[3]; Mouse(3, 0, v, 0); return v; }
  public static bool SetTwo(int what, int v) { var t = new Two(); t.cb = 8; t.v = v; return Pair(what, 8, ref t, 2); }
  public static bool SetFilter(int flags) { var f = new Filter(); f.cb = 24; Keys(50, 24, ref f, 0); f.flags = flags; return Keys(51, 24, ref f, 2); }
  public static void Say(string what) { IntPtr r; SendMessageTimeout((IntPtr)0xffff, 0x1A, IntPtr.Zero, what, 2, 400, out r); }
}
'@
function Reg($key, $name, $other) { $v = (Get-ItemProperty "HKCU:\$key" -Name $name -ErrorAction SilentlyContinue).$name; if ($null -eq $v -or "$v" -notmatch '^\d+$') { $other } else { [int]$v } }
$ok = $true; $now = $null
switch ($in.what) {
  'mouse' { $k = 'Control Panel\Mouse'; $ok = [HbLive]::SetMouse((Reg $k 'MouseThreshold1' 6), (Reg $k 'MouseThreshold2' 10), (Reg $k 'MouseSpeed' 1)); $now = [HbLive]::GetMouse() }
  'keys' { $k = 'Control Panel\Accessibility'; $ok = [HbLive]::SetTwo(59, (Reg "$k\StickyKeys" 'Flags' 510)) -and [HbLive]::SetTwo(53, (Reg "$k\ToggleKeys" 'Flags' 62)) -and [HbLive]::SetFilter((Reg "$k\Keyboard Response" 'Flags' 126)) }
  'anim' { $ok = [HbLive]::SetTwo(73, (Reg 'Control Panel\Desktop\WindowMetrics' 'MinAnimate' 1)); [HbLive]::Say('ImmersiveColorSet') }
}
[Console]::Out.Write((ConvertTo-Json @{ ok = $ok; now = $now } -Compress))
