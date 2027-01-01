# What the computer does while a game is being measured: a look every few seconds – the card (NVIDIA's own tool, else Windows' counters), the processor,
# memory and who else is busy. Windows' counters are asked by their class names: those are the same in every language.
$end = (Get-Date).AddSeconds([math]::Max(6, [math]::Min(120, [int]$in.seconds)))
try { (Get-Process -Id $PID).PriorityClass = 'AboveNormal' } catch { } # (it sleeps most of the time, but has to get its turn)
$smi = "$env:SystemRoot\System32\nvidia-smi.exe"; $nv = Test-Path $smi
$game = "$($in.exe)".ToLower() -replace '\.exe$', ''
$cores = [Environment]::ProcessorCount
function One($class, $filter) { try { if ($filter) { Get-CimInstance -ClassName "Win32_PerfFormattedData_$class" -Filter $filter -OperationTimeoutSec 6 -ErrorAction Stop } else { Get-CimInstance -ClassName "Win32_PerfFormattedData_$class" -OperationTimeoutSec 6 -ErrorAction Stop } } catch { } }
$out = New-Object System.Collections.ArrayList
$n = 0
while ((Get-Date) -lt $end) {
  $s = [ordered]@{}
  if ($nv) {
    $l = @(& $smi '--query-gpu=temperature.gpu,utilization.gpu,clocks.current.graphics,clocks.max.graphics,power.draw,enforced.power.limit,clocks_throttle_reasons.active,pcie.link.gen.current,pcie.link.gen.max,pcie.link.width.current,pcie.link.width.max,memory.total,memory.used,memory.free' '--format=csv,noheader,nounits' 2>$null)
    if ($LASTEXITCODE -eq 0 -and $l.Count) { $s.nv = "$($l[0])" }
  }
  $c = One 'Counters_ProcessorInformation' "Name='_Total'"
  if ($c) { $s.cpu = [ordered]@{ busy = [int]$c.PercentProcessorTime; speed = [int]$c.PercentProcessorPerformance; cap = [int]$c.PercentPerformanceLimit } }
  $m = One 'PerfOS_Memory'
  if ($m) { $s.freeMb = [int]$m.AvailableMBytes; $s.pages = [int]$m.PagesInputPersec }
  if (-not $s.nv) { $g = @(One 'GPUPerformanceCounters_GPUAdapterMemory' | Sort-Object DedicatedUsage -Descending)[0]; if ($g) { $s.card = [ordered]@{ own = [math]::Round($g.DedicatedUsage / 1MB); lent = [math]::Round($g.SharedUsage / 1MB) } } }
  $t = @(One 'Counters_ThermalZoneInformation' | Where-Object { $_.Name -ne '_Total' })
  if ($t.Count) { $s.heat = [ordered]@{ cap = [int](($t | Measure-Object PercentPassiveLimit -Minimum).Minimum); why = [int](($t | Measure-Object ThrottleReasons -Maximum).Maximum) } }
  $who = @{}
  One 'PerfProc_Process' | ForEach-Object { $name = "$($_.Name)" -replace '#\d+$', ''; if ($name -notin '_Total', 'Idle' -and $name.ToLower() -ne $game -and $_.IDProcess -ne $PID) { $who[$name] = [double]$who[$name] + $_.PercentProcessorTime } }
  $s.others = @($who.GetEnumerator() | Where-Object { $_.Value -gt 0 } | Sort-Object Value -Descending | Select-Object -First 6 | ForEach-Object { [ordered]@{ name = $_.Key; cpu = [math]::Round($_.Value / $cores, 1) } })
  $s.othersAll = [math]::Round((($who.Values | Measure-Object -Sum).Sum) / $cores, 1)
  $n++
  if ($n -gt 1) { [void]$out.Add($s) } # (the first answer of a counter says nothing yet)
  Start-Sleep -Milliseconds 2500
}
[Console]::Out.Write((ConvertTo-Json @{ list = @($out) } -Depth 5 -Compress))
