# The computer, in one go. Every part on its own: what one Windows does not know is simply missing from the answer.
$o = [ordered]@{}
function Part($name, [scriptblock]$do) { try { $v = & $do; if ($null -ne $v) { $script:o[$name] = $v } } catch { } }
function Cim($class) { Get-CimInstance -ClassName $class -OperationTimeoutSec 10 -ErrorAction Stop }

Part 'os' { $x = Cim Win32_OperatingSystem; [ordered]@{ name = $x.Caption; build = [int]$x.BuildNumber; patch = [int](Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion' -ErrorAction SilentlyContinue).UBR; upHours = [math]::Round(((Get-Date) - $x.LastBootUpTime).TotalHours, 1); totalMb = [math]::Round($x.TotalVisibleMemorySize / 1024); freeMb = [math]::Round($x.FreePhysicalMemory / 1024) } }
Part 'cpu' { $x = @(Cim Win32_Processor)[0]; [ordered]@{ name = ($x.Name -replace '\s+', ' ').Trim(); cores = $x.NumberOfCores; threads = $x.NumberOfLogicalProcessors; mhz = $x.MaxClockSpeed; load = $x.LoadPercentage } }
Part 'board' { $x = @(Cim Win32_BaseBoard)[0]; $c = @(Cim Win32_ComputerSystem)[0]; [ordered]@{ maker = $x.Manufacturer; model = $x.Product; pc = $c.Model; domain = [bool]$c.PartOfDomain } }
Part 'laptop' { $t = @((Cim Win32_SystemEnclosure).ChassisTypes); [bool]($t | Where-Object { $_ -in 8, 9, 10, 11, 12, 14, 18, 21, 30, 31, 32 }) }
Part 'desktop' { $t = @((Cim Win32_SystemEnclosure).ChassisTypes); [bool]($t | Where-Object { $_ -in 3, 4, 5, 6, 7, 13, 15, 16, 23, 24, 35, 36 }) }
Part 'recording' { (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\GameDVR' -ErrorAction Stop).HistoricalCaptureEnabled -eq 1 }
# Programs that run now (names only): some overlays take frames even when nobody uses them.
Part 'running' { $me = (Get-Process -Id $PID).SessionId; ,@(Get-Process | Where-Object SessionId -eq $me | ForEach-Object { "$($_.ProcessName).exe".ToLower() } | Sort-Object -Unique) }
# How much the Wi-Fi card saves on mains (0 = not at all; missing: this computer has no such setting).
Part 'wifiPower' { $n = @([regex]::Matches((& "$env:SystemRoot\System32\powercfg.exe" /q SCHEME_CURRENT 19cbb8fa-5279-450e-9fac-8a3d5fedd0c1 12bbebe6-58d6-4636-95bb-3217ef867c1a | Out-String), '0x([0-9a-fA-F]{8})')); if ($n.Count -ge 2) { [Convert]::ToInt32($n[$n.Count - 2].Groups[1].Value, 16) } }
# How Defender scans on its own (never whether it protects).
Part 'defender' { $d = Get-MpPreference -ErrorAction Stop; [ordered]@{ low = [bool]$d.EnableLowCpuPriority; load = [int]$d.ScanAvgCPULoadFactor; full = [bool]$d.DisableCpuThrottleOnIdleScans } }
Part 'battery' { $b = @(Cim Win32_Battery); if ($b.Count) { [ordered]@{ percent = $b[0].EstimatedChargeRemaining; discharging = ($b[0].BatteryStatus -in 1, 4, 5) } } }
Part 'ram' { ,@(Cim Win32_PhysicalMemory | ForEach-Object { [ordered]@{ gb = [math]::Round($_.Capacity / 1GB, 1); speed = $_.Speed; now = $_.ConfiguredClockSpeed; type = $_.SMBIOSMemoryType; part = "$($_.PartNumber)".Trim(); maker = "$($_.Manufacturer)".Trim(); slot = $_.DeviceLocator; bank = $_.BankLabel } }) }
Part 'gpus' {
  $mem = @{}
  Get-ChildItem 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}' -ErrorAction SilentlyContinue | ForEach-Object { try { $p = Get-ItemProperty $_.PSPath -ErrorAction Stop; if ($p.DriverDesc -and $p.'HardwareInformation.qwMemorySize') { $mem[$p.DriverDesc] = [math]::Round([double]$p.'HardwareInformation.qwMemorySize' / 1MB) } } catch { } }
  ,@(Cim Win32_VideoController | ForEach-Object { [ordered]@{ name = $_.Name; driver = $_.DriverVersion; date = $(if ($_.DriverDate) { $_.DriverDate.ToString('yyyy-MM-dd') } else { $null }); vramMb = $mem[$_.Name]; pnp = "$($_.PNPDeviceID)".Split('\')[0] } })
}
# How much of the card's memory the processor reaches at once (Resizable BAR) – NVIDIA's own tool says it.
Part 'bar1' { $n = "$env:SystemRoot\System32\nvidia-smi.exe"; if (Test-Path $n) { $t = (& $n -q -d MEMORY) -join "`n"; if ($t -match 'BAR1[^\n]*\n\s*Total\s*:\s*(\d+)\s*MiB') { [int]$Matches[1] } } }
# Does each card schedule its own work (HAGS)? Windows is asked itself: can it, is it on, is it the driver's choice.
Part 'hags' {
  Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class HbGpu {
  [StructLayout(LayoutKind.Sequential)] struct One { public uint h; public uint low; public int high; public uint sources; public int precise; }
  [StructLayout(LayoutKind.Sequential)] struct Many { public uint n; public IntPtr list; }
  [StructLayout(LayoutKind.Sequential)] struct Ask { public uint h; public int type; public IntPtr data; public uint size; }
  [DllImport("gdi32.dll")] static extern int D3DKMTEnumAdapters2(ref Many e);
  [DllImport("gdi32.dll")] static extern int D3DKMTQueryAdapterInfo(ref Ask q);
  [DllImport("gdi32.dll")] static extern int D3DKMTCloseAdapter(ref uint h);
  public static List<object[]> All() {
    var l = new List<object[]>(); var m = new Many(); int size = Marshal.SizeOf(typeof(One));
    if (D3DKMTEnumAdapters2(ref m) < 0 || m.n == 0 || m.n > 64) return l;
    m.list = Marshal.AllocHGlobal(size * (int)m.n); IntPtr b = Marshal.AllocHGlobal(4096);
    try {
      if (D3DKMTEnumAdapters2(ref m) < 0) return l;
      for (int i = 0; i < m.n; i++) {
        var a = (One)Marshal.PtrToStructure(new IntPtr(m.list.ToInt64() + i * size), typeof(One)); uint h = a.h;
        for (int k = 0; k < 4096; k++) Marshal.WriteByte(b, k, 0);
        var q = new Ask(); q.h = h; q.type = 8; q.data = b; q.size = 2080; string name = D3DKMTQueryAdapterInfo(ref q) >= 0 ? Marshal.PtrToStringUni(b) : "";
        Marshal.WriteInt32(b, 0); q.type = 70; q.size = 4; int bits = D3DKMTQueryAdapterInfo(ref q) >= 0 ? Marshal.ReadInt32(b) : -1;
        D3DKMTCloseAdapter(ref h); l.Add(new object[] { name, bits });
      }
    } finally { Marshal.FreeHGlobal(m.list); Marshal.FreeHGlobal(b); }
    return l;
  }
}
'@
  ,@([HbGpu]::All() | Where-Object { $_[1] -ge 0 } | ForEach-Object { [ordered]@{ name = $_[0]; can = [bool]($_[1] -band 1); on = [bool]($_[1] -band 2) } })
}
Part 'disks' {
  $kinds = @{}
  try { Get-Partition -ErrorAction Stop | Where-Object DriveLetter | ForEach-Object { $l = "$($_.DriveLetter)"; $n = $_.DiskNumber; $d = Get-PhysicalDisk -ErrorAction SilentlyContinue | Where-Object { "$($_.DeviceId)" -eq "$n" }; if ($d) { $kinds[$l] = [ordered]@{ media = "$($d.MediaType)"; bus = "$($d.BusType)" } } } } catch { }
  ,@([IO.DriveInfo]::GetDrives() | Where-Object { $_.DriveType -eq 'Fixed' -and $_.IsReady } | ForEach-Object { $l = $_.Name.Substring(0, 1); [ordered]@{ letter = $l; gb = [math]::Round($_.TotalSize / 1GB); freeGb = [math]::Round($_.AvailableFreeSpace / 1GB, 1); media = $kinds[$l].media; bus = $kinds[$l].bus } })
}
Part 'nic' {
  $r = Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction Stop | Where-Object NextHop -ne '0.0.0.0' | Sort-Object { $_.RouteMetric + (Get-NetIPInterface -InterfaceIndex $_.InterfaceIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue).InterfaceMetric } | Select-Object -First 1
  $a = Get-NetAdapter -InterfaceIndex $r.InterfaceIndex -IncludeHidden -ErrorAction Stop
  $dns = @((Get-DnsClientServerAddress -InterfaceIndex $r.InterfaceIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue).ServerAddresses)
  $fixed = (Get-ItemProperty "HKLM:\SYSTEM\CurrentControlSet\Services\Tcpip\Parameters\Interfaces\$($a.InterfaceGuid)" -ErrorAction SilentlyContinue).NameServer
  [ordered]@{ guid = "$($a.InterfaceGuid)"; index = [int]$r.InterfaceIndex; card = $a.InterfaceDescription; kind = $(if ("$($a.PhysicalMediaType) $($a.InterfaceDescription)" -match '802\.11|Wi-?Fi|Wireless') { 'wifi' } elseif ("$($a.PhysicalMediaType)" -match '802\.3|Ethernet') { 'cable' } else { 'other' }); mbps = [math]::Round($a.ReceiveLinkSpeed / 1000000); driverDate = "$($a.DriverDate)"; gateway = $r.NextHop; dns = $dns; dnsFixed = [bool]$fixed }
}
Part 'autotuning' { "$((Get-NetTCPSetting -SettingName Internet -ErrorAction Stop).AutoTuningLevelLocal)" }
Part 'vbs' { $d = Get-CimInstance -Namespace root\Microsoft\Windows\DeviceGuard -ClassName Win32_DeviceGuard -OperationTimeoutSec 10 -ErrorAction Stop; [ordered]@{ running = ($d.VirtualizationBasedSecurityStatus -eq 2); hvci = [bool](@($d.SecurityServicesRunning) -contains 2) } }
Part 'secureBoot' { [bool]((Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\SecureBoot\State' -ErrorAction Stop).UEFISecureBootEnabled) }
Part 'pagefile' { [bool](Cim Win32_ComputerSystem).AutomaticManagedPagefile -or @(Cim Win32_PageFileUsage).Count -gt 0 }
Part 'screens' {
  Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class HbScreens {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct DD { public int cb; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Name; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string Text; public int Flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string Id; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string Key; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct DM { [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Dev; public short Spec, Drv, Size, Extra; public int Fields, X, Y, Orient, Fixed; public short Color, Duplex, YRes, TT, Collate; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Form; public short LogPixels; public int Bits, W, H, Flags2, Hz, I1, I2, I3, I4, R1, R2, P1, P2; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplayDevices(string d, int i, ref DD o, int f);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplaySettings(string d, int i, ref DM o);
  public static List<object[]> All() {
    var l = new List<object[]>();
    for (int i = 0; ; i++) {
      var d = new DD(); d.cb = Marshal.SizeOf(d); if (!EnumDisplayDevices(null, i, ref d, 0)) break;
      if ((d.Flags & 1) == 0) continue;
      var m = new DM(); m.Size = (short)Marshal.SizeOf(m); if (!EnumDisplaySettings(d.Name, -1, ref m)) continue;
      int top = m.Hz; var hz = new SortedSet<int>(); var t = new DM(); t.Size = (short)Marshal.SizeOf(t);
      for (int k = 0; EnumDisplaySettings(d.Name, k, ref t); k++) if (t.W == m.W && t.H == m.H && t.Bits == m.Bits) { hz.Add(t.Hz); if (t.Hz > top) top = t.Hz; }
      var mon = new DD(); mon.cb = Marshal.SizeOf(mon); EnumDisplayDevices(d.Name, 0, ref mon, 0);
      var arr = new int[hz.Count]; hz.CopyTo(arr);
      l.Add(new object[] { d.Name, d.Text, mon.Text, m.W, m.H, m.Hz, top, (d.Flags & 4) != 0, arr });
    }
    return l;
  }
}
'@
  ,@([HbScreens]::All() | ForEach-Object { [ordered]@{ id = $_[0]; card = $_[1]; monitor = $_[2]; w = $_[3]; h = $_[4]; hz = $_[5]; maxHz = $_[6]; main = $_[7]; all = @($_[8]) } })
}
[Console]::Out.Write((ConvertTo-Json $o -Depth 6 -Compress))
