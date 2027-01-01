# The network card's own energy saving. read: what it has · off: all of it to 0 (only where the driver knows a 0) · set: back to a list.
$names = '*EEE', 'EEE', 'EEELinkAdvertisement', 'AdvancedEEE', 'EnableGreenEthernet', 'GreenEthernet', 'PowerSavingMode', 'AutoPowerSaveModeEnabled', 'ULPMode', '*SelectiveSuspend', 'EnableSavePowerNow', 'SavePowerNowEnabled', 'PowerSaveMode'
$a = Get-NetAdapter -IncludeHidden | Where-Object { "$($_.InterfaceGuid)" -eq $in.guid } | Select-Object -First 1
if (-not $a) { if ($in.do -eq 'set') { [Console]::Out.Write('{"gone":true}'); return }; throw 'Nie widzę tej karty sieciowej.' } # (given back to a card that is gone: nothing to give)
$have = @(Get-NetAdapterAdvancedProperty -InterfaceDescription $a.InterfaceDescription -AllProperties -ErrorAction SilentlyContinue | Where-Object { $names -contains $_.RegistryKeyword -and @($_.ValidRegistryValues) -contains '0' })
function Now { ,@($have | ForEach-Object { [ordered]@{ key = $_.RegistryKeyword; value = "$(@($_.RegistryValue)[0])"; name = $_.DisplayName } }) }
$changed = 0
if ($in.do -ne 'read') {
  foreach ($p in $have) {
    $want = if ($in.do -eq 'off') { '0' } else { (@($in.list) | Where-Object { $_.key -eq $p.RegistryKeyword } | Select-Object -First 1).value }
    if ($null -eq $want -or "$(@($p.RegistryValue)[0])" -eq "$want") { continue }
    Set-NetAdapterAdvancedProperty -InterfaceDescription $a.InterfaceDescription -RegistryKeyword $p.RegistryKeyword -RegistryValue "$want" -NoRestart; $changed++
  }
  if ($changed) { Restart-NetAdapter -InterfaceDescription $a.InterfaceDescription -Confirm:$false }
}
[Console]::Out.Write((ConvertTo-Json ([ordered]@{ list = (Now); changed = $changed }) -Depth 4 -Compress))
