# Windows' own power mode on mains („Najlepsza wydajność” in Settings → Power) – on laptops this is what the maker tuned, and it goes back by itself.
# to: the id to set (none: only read). Windows 11 has a documented way, Windows 10 an older one.
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class HbMode {
  [DllImport("powrprof.dll")] static extern uint PowerGetUserConfiguredACPowerMode(out Guid g);
  [DllImport("powrprof.dll")] static extern uint PowerSetUserConfiguredACPowerMode(ref Guid g);
  [DllImport("powrprof.dll")] static extern uint PowerGetEffectiveOverlayScheme(out Guid g);
  [DllImport("powrprof.dll")] static extern uint PowerSetActiveOverlayScheme(Guid g);
  public static string Get() { Guid g; try { if (PowerGetUserConfiguredACPowerMode(out g) == 0) return g.ToString(); } catch (EntryPointNotFoundException) { } return PowerGetEffectiveOverlayScheme(out g) == 0 ? g.ToString() : null; }
  public static bool Set(string id) { var g = new Guid(id); try { return PowerSetUserConfiguredACPowerMode(ref g) == 0; } catch (EntryPointNotFoundException) { } return PowerSetActiveOverlayScheme(g) == 0; }
}
'@
$before = [HbMode]::Get(); $ok = $true
if ($in.to) { $ok = [HbMode]::Set("$($in.to)") }
[Console]::Out.Write((ConvertTo-Json @{ ok = $ok; before = $before; now = [HbMode]::Get() } -Compress))
