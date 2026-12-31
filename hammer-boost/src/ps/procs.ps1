# What runs now: every program with a file of its own, its memory and how busy it was during one second.
$mine = (Get-Process -Id $PID).SessionId
$a = @{}; Get-Process | Where-Object SessionId -eq $mine | ForEach-Object { try { $a[$_.Id] = $_.TotalProcessorTime.TotalMilliseconds } catch { } }
Start-Sleep -Milliseconds 1000
$list = Get-Process | Where-Object SessionId -eq $mine | ForEach-Object {
  $ms = 0; try { if ($a.ContainsKey($_.Id)) { $ms = $_.TotalProcessorTime.TotalMilliseconds - $a[$_.Id] } } catch { }
  [ordered]@{ pid = $_.Id; name = "$($_.ProcessName).exe"; path = "$($_.Path)"; text = "$($_.Description)"; mb = [math]::Round($_.PrivateMemorySize64 / 1MB); ms = [math]::Round($ms); window = [bool]$_.MainWindowHandle.ToInt64() }
}
[Console]::Out.Write((ConvertTo-Json @{ cores = [Environment]::ProcessorCount; list = @($list) } -Depth 3 -Compress))
