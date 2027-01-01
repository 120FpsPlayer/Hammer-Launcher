# How Defender's own scans behave: a low place beside other programs, at most so much of the processor, and that limit also when the computer seems idle.
# Real-time protection, its exclusions and everything else stay as they are.
if ($in.do -eq 'set') { Set-MpPreference -EnableLowCpuPriority ([bool]$in.low) -ScanAvgCPULoadFactor ([int]$in.load) -DisableCpuThrottleOnIdleScans ([bool]$in.full) }
$d = Get-MpPreference
[Console]::Out.Write((ConvertTo-Json ([ordered]@{ low = [bool]$d.EnableLowCpuPriority; load = [int]$d.ScanAvgCPULoadFactor; full = [bool]$d.DisableCpuThrottleOnIdleScans }) -Compress))
