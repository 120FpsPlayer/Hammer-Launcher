# Windows' own QoS policies, one per game, all with our name in front: „these packets first” (DSCP 46).
$front = 'HammerBoost_'
$have = @(Get-NetQosPolicy -ErrorAction SilentlyContinue | Where-Object { $_.Name -like "$front*" })
if ($in.do -eq 'set') {
  $want = @($in.exes | Where-Object { $_ })
  foreach ($p in $have) { if ($want -notcontains $p.Name.Substring($front.Length)) { Remove-NetQosPolicy -Name $p.Name -Confirm:$false } }
  foreach ($e in $want) { if (@($have | ForEach-Object { $_.Name }) -notcontains "$front$e") { New-NetQosPolicy -Name "$front$e" -AppPathNameMatchCondition $e -DSCPAction 46 -NetworkProfile All | Out-Null } }
  $have = @(Get-NetQosPolicy -ErrorAction SilentlyContinue | Where-Object { $_.Name -like "$front*" })
}
[Console]::Out.Write((ConvertTo-Json @{ exes = @($have | ForEach-Object { $_.Name.Substring($front.Length) }) } -Compress))
