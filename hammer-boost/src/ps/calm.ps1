# Programs in the background make room for the game: Windows' own „efficiency mode” (EcoQoS – slower clock, the small cores of a newer Intel) and a place
# behind the game. Nothing is closed, nothing of the game is touched, and it is gone by itself when such a program is started again.
# on: game (its pid), leave (names never touched), soft (names that only step back, without the slower clock – what plays music or films), skip (pids done already)
# off: list (what „on” gave back) – each one exactly as it was, and only if it is still the same program.
if (-not $in.slow) { try { (Get-Process -Id $PID).PriorityClass = 'High' } catch { } } # (one short second while the game loads: where the background takes the whole processor, this would otherwise wait behind it)
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class HbCalm {
  [StructLayout(LayoutKind.Sequential)] public struct P { public uint v, control, state; }
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint a, bool i, int pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll")] static extern uint GetPriorityClass(IntPtr h);
  [DllImport("kernel32.dll")] static extern bool SetPriorityClass(IntPtr h, uint c);
  [DllImport("kernel32.dll")] static extern bool SetProcessInformation(IntPtr h, int c, ref P p, uint s);
  [DllImport("kernel32.dll")] static extern bool GetProcessInformation(IntPtr h, int c, ref P p, uint s);
  const uint NORMAL = 0x20, BELOW = 0x4000;
  // → { the class it had, the throttling it had (control, state) } or null when Windows does not let us
  public static uint[] On(int pid, bool eco) {
    var h = OpenProcess(0x1200, false, pid); if (h == IntPtr.Zero) return null;
    try {
      uint had = GetPriorityClass(h); if (had != NORMAL) return null; // (somebody decided about this one already)
      var was = new P(); was.v = 1; try { if (!GetProcessInformation(h, 4, ref was, 12)) { was.control = 0; was.state = 0; } } catch (EntryPointNotFoundException) { }
      if (!SetPriorityClass(h, BELOW)) return null;
      uint done = 0;
      if (eco) { var p = new P(); p.v = 1; p.control = was.control | 1; p.state = was.state | 1; try { if (SetProcessInformation(h, 4, ref p, 12)) done = 1; } catch (EntryPointNotFoundException) { } }
      return new uint[] { had, was.control, was.state, done };
    } finally { CloseHandle(h); }
  }
  public static bool Off(int pid, uint control, uint state, bool eco) {
    var h = OpenProcess(0x1200, false, pid); if (h == IntPtr.Zero) return false;
    try {
      if (GetPriorityClass(h) == BELOW) SetPriorityClass(h, NORMAL);
      if (eco) { var p = new P(); p.v = 1; p.control = control; p.state = state; try { SetProcessInformation(h, 4, ref p, 12); } catch (EntryPointNotFoundException) { } }
      return true;
    } finally { CloseHandle(h); }
  }
}
'@
$me = Get-Process -Id $PID
$out = New-Object System.Collections.ArrayList
if ($in.do -eq 'on') {
  $leave = @{}; @($in.leave) | ForEach-Object { $leave["$_".ToLower()] = 1 }
  $soft = @{}; @($in.soft) | ForEach-Object { $soft["$_".ToLower()] = 1 }
  $skip = @{}; @($in.skip) | ForEach-Object { $skip["$_"] = 1 }
  foreach ($p in Get-Process) {
    if ($p.SessionId -ne $me.SessionId -or $p.Id -eq $PID -or $p.Id -eq $in.game -or $skip["$($p.Id)"]) { continue }
    $name = "$($p.ProcessName).exe".ToLower()
    if ($leave[$name]) { continue }
    try { $start = $p.StartTime.ToFileTimeUtc() } catch { continue }
    $r = [HbCalm]::On($p.Id, -not $soft[$name])
    if ($r) { [void]$out.Add([ordered]@{ pid = $p.Id; name = $name; start = "$start"; control = $r[1]; state = $r[2]; eco = [bool]$r[3] }) }
  }
} else {
  foreach ($x in @($in.list)) {
    try { $p = Get-Process -Id $x.pid -ErrorAction Stop; if ("$($p.StartTime.ToFileTimeUtc())" -ne "$($x.start)") { continue } } catch { continue }
    if ([HbCalm]::Off([int]$x.pid, [uint32]$x.control, [uint32]$x.state, [bool]$x.eco)) { [void]$out.Add([ordered]@{ pid = $x.pid; name = $x.name }) }
  }
}
[Console]::Out.Write((ConvertTo-Json @{ list = @($out) } -Depth 3 -Compress))
