# The internet's phone book for one card: a list of addresses, or [] = as the router says.
if (@($in.servers).Count -gt 0) { Set-DnsClientServerAddress -InterfaceIndex $in.index -ServerAddresses @($in.servers) } else { Set-DnsClientServerAddress -InterfaceIndex $in.index -ResetServerAddresses }
Clear-DnsClientCache -ErrorAction SilentlyContinue
[Console]::Out.Write((ConvertTo-Json @{ dns = @((Get-DnsClientServerAddress -InterfaceIndex $in.index -AddressFamily IPv4).ServerAddresses) } -Compress))
