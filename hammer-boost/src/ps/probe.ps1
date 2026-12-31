# The computer, in one go. Every part on its own: what one Windows does not know is simply missing from the answer.
$o = [ordered]@{}
function Part($name, [scriptblock]$do) { try { $v = & $do; if ($null -ne $v) { $script:o[$name] = $v } } catch { } }
function Cim($class) { Get-CimInstance -ClassName $class -OperationTimeoutSec 10 -ErrorAction Stop }

Part 'os' { $x = Cim Win32_OperatingSystem; [ordered]@{ name = $x.Caption; build = [int]$x.BuildNumber; upHours = [math]::Round(((Get-Date) - $x.LastBootUpTime).TotalHours, 1); totalMb = [math]::Round($x.TotalVisibleMemorySize / 1024); freeMb = [math]::Round($x.FreePhysicalMemory / 1024) } }
Part 'cpu' { $x = @(Cim Win32_Processor)[0]; [ordered]@{ name = ($x.Name -replace '\s+', ' ').Trim(); cores = $x.NumberOfCores; threads = $x.NumberOfLogicalProcessors; mhz = $x.MaxClockSpeed; load = $x.LoadPercentage } }
Part 'board' { $x = @(Cim Win32_BaseBoard)[0]; $c = @(Cim Win32_ComputerSystem)[0]; [ordered]@{ maker = $x.Manufacturer; model = $x.Product; pc = $c.Model; domain = [bool]$c.PartOfDomain } }
Part 'laptop' { $t = @((Cim Win32_SystemEnclosure).ChassisTypes); [bool]($t | Where-Object { $_ -in 8, 9, 10, 11, 12, 14, 18, 21, 30, 31, 32 }) }
Part 'battery' { $b = @(Cim Win32_Battery); if ($b.Count) { [ordered]@{ percent = $b[0].EstimatedChargeRemaining; discharging = ($b[0].BatteryStatus -in 1, 4, 5) } } }
Part 'ram' { ,@(Cim Win32_PhysicalMemory | ForEach-Object { [ordered]@{ gb = [math]::Round($_.Capacity / 1GB, 1); speed = $_.Speed; now = $_.ConfiguredClockSpeed; type = $_.SMBIOSMemoryType; part = "$($_.PartNumber)".Trim(); maker = "$($_.Manufacturer)".Trim(); slot = $_.DeviceLocator; bank = $_.BankLabel } }) }
Part 'gpus' {
  $mem = @{}
  Get-ChildItem 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}' -ErrorAction SilentlyContinue | ForEach-Object { try { $p = Get-ItemProperty $_.PSPath -ErrorAction Stop; if ($p.DriverDesc -and $p.'HardwareInformation.qwMemorySize') { $mem[$p.DriverDesc] = [math]::Round([double]$p.'HardwareInformation.qwMemorySize' / 1MB) } } catch { } }
  ,@(Cim Win32_VideoController | ForEach-Object { [ordered]@{ name = $_.Name; driver = $_.DriverVersion; date = $(if ($_.DriverDate) { $_.DriverDate.ToString('yyyy-MM-dd') } else { $null }); vramMb = $mem[$_.Name]; pnp = "$($_.PNPDeviceID)".Split('\')[0] } })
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
