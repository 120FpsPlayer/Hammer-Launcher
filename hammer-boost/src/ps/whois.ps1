$p = Get-Process -Id $in.pid
[Console]::Out.Write((ConvertTo-Json @{ path = "$($p.Path)"; title = "$($p.MainWindowTitle)" } -Compress))
