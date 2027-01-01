# One setting of the power plan in use, on mains. What powercfg prints is in the computer's language, so the numbers are taken by their place: mains, then battery.
if ($in.do -eq 'set') {
  & "$env:SystemRoot\System32\powercfg.exe" /setacvalueindex SCHEME_CURRENT $in.group $in.what ([int]$in.value) | Out-Null
  & "$env:SystemRoot\System32\powercfg.exe" /setactive SCHEME_CURRENT | Out-Null
}
$n = @([regex]::Matches((& "$env:SystemRoot\System32\powercfg.exe" /q SCHEME_CURRENT $in.group $in.what | Out-String), '0x([0-9a-fA-F]{8})') | ForEach-Object { [Convert]::ToInt32($_.Groups[1].Value, 16) })
[Console]::Out.Write((ConvertTo-Json @{ ac = $(if ($n.Count -ge 2) { $n[$n.Count - 2] } else { $null }) } -Compress))
