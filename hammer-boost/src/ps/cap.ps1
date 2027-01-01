# A place on the line for the game: everything this computer SENDS together gets at most so much (a little under what the line can do), so nothing piles up in the
# router – and games have a rule of their own, which comes before the general one. Windows' own QoS policies, all with our name in front.
$all = 'HammerBoostLimit'; $front = 'HammerBoostLimit_'
function Mine { @(Get-NetQosPolicy -ErrorAction SilentlyContinue | Where-Object { $_.Name -eq $all -or $_.Name -like "$front*" }) }
if ($in.do -ne 'read') { Mine | ForEach-Object { Remove-NetQosPolicy -Name $_.Name -Confirm:$false } }
if ($in.do -eq 'set') {
  foreach ($e in @($in.exes | Where-Object { $_ })) { New-NetQosPolicy -Name "$front$e" -AppPathNameMatchCondition $e -DSCPAction 46 -NetworkProfile All | Out-Null }
  New-NetQosPolicy -Name $all -Default -ThrottleRateActionBitsPerSecond ([uint64]$in.bps) -NetworkProfile All | Out-Null
}
$m = Mine; $p = $m | Where-Object { $_.Name -eq $all } | Select-Object -First 1
[Console]::Out.Write((ConvertTo-Json @{ there = [bool]$p; bps = $(if ($p) { [double]$p.ThrottleRateAction } else { 0 }); games = @($m | Where-Object { $_.Name -ne $all }).Count } -Compress))
