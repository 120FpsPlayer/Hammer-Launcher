# The internet's phone book for one network card (by its id). read: what stands there by hand ([] = as the router says) and what is used now ·
# set: these addresses · back: exactly what stood there before.
$a = Get-NetAdapter -IncludeHidden | Where-Object { "$($_.InterfaceGuid)" -eq $in.guid } | Select-Object -First 1
if (-not $a) { [Console]::Out.Write('{"gone":true}'); return }
$i = [int]$a.ifIndex
if ($in.do -eq 'set') { Set-DnsClientServerAddress -InterfaceIndex $i -ServerAddresses @($in.v4) }
if ($in.do -eq 'back') {
  Set-DnsClientServerAddress -InterfaceIndex $i -ResetServerAddresses
  # (each kind on its own: one call for both has lost addresses)
  foreach ($old in @(, @($in.v4 | Where-Object { $_ })) + @(, @($in.v6 | Where-Object { $_ }))) { if ($old.Count) { Set-DnsClientServerAddress -InterfaceIndex $i -ServerAddresses $old } }
}
if ($in.do -ne 'read') { Clear-DnsClientCache -ErrorAction SilentlyContinue }
# (Windows writes zeros behind the IPv6 ones)
function Fixed($family) { ,@("$((Get-ItemProperty "HKLM:\SYSTEM\CurrentControlSet\Services\$family\Parameters\Interfaces\$($in.guid)" -ErrorAction SilentlyContinue).NameServer)".Replace([string][char]0, '') -split '[ ,]+' | Where-Object { $_ }) }
[Console]::Out.Write((ConvertTo-Json ([ordered]@{ v4 = (Fixed 'Tcpip'); v6 = (Fixed 'Tcpip6'); now = @((Get-DnsClientServerAddress -InterfaceIndex $i -AddressFamily IPv4 -ErrorAction SilentlyContinue).ServerAddresses) }) -Compress))
