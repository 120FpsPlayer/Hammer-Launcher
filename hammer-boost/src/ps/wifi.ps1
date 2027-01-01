# While a game runs on Wi-Fi: the card stops looking for other networks (that look is what makes the ping jump every minute or so) and says it is streaming.
# Windows keeps this only as long as the one who asked is there – so this script stays, asleep, and is gone with the game. Nothing is left behind, also after a crash.
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class HbWifi {
  [DllImport("wlanapi.dll")] static extern uint WlanOpenHandle(uint v, IntPtr r, out uint n, out IntPtr h);
  [DllImport("wlanapi.dll")] static extern uint WlanSetInterface(IntPtr h, ref Guid g, int op, uint size, ref int data, IntPtr r);
  static IntPtr h = IntPtr.Zero;
  public static uint Open() { uint n; return WlanOpenHandle(2, IntPtr.Zero, out n, out h); }
  public static uint Set(string id, int op, bool on) { var g = new Guid(id); int v = on ? 1 : 0; return WlanSetInterface(h, ref g, op, 4, ref v, IntPtr.Zero); }
}
'@
$open = [HbWifi]::Open()
$scan = 1; $stream = 1
if ($open -eq 0) { $scan = [HbWifi]::Set("$($in.guid)", 2, $false); $stream = [HbWifi]::Set("$($in.guid)", 3, $true) }
[Console]::Out.WriteLine((ConvertTo-Json @{ open = $open; scan = $scan; stream = $stream } -Compress)); [Console]::Out.Flush()
if ($open -ne 0 -or ($scan -ne 0 -and $stream -ne 0)) { return }
try { (Get-Process -Id $PID).PriorityClass = 'BelowNormal' } catch { }
while (Get-Process -Id $in.parent -ErrorAction SilentlyContinue) {
  Start-Sleep -Seconds 10
  [void][HbWifi]::Set("$($in.guid)", 2, $false); [void][HbWifi]::Set("$($in.guid)", 3, $true) # (a lost connection forgets it)
}
