# Starts the app once more with administrator rights (Windows asks) and waits until it is done.
try {
  $p = Start-Process -FilePath $in.exe -ArgumentList $in.args -Verb RunAs -WindowStyle Hidden -PassThru -Wait
  [Console]::Out.Write((ConvertTo-Json @{ code = $p.ExitCode } -Compress))
} catch {
  $e = $_.Exception; while ($e -and -not ($e -is [ComponentModel.Win32Exception])) { $e = $e.InnerException }
  if (($e -and $e.NativeErrorCode -eq 1223) -or $_.Exception.HResult -eq -2147023673 -or "$($_.Exception.Message)" -match 'cancel|anulowa') { [Console]::Out.Write('{"cancelled":true}') } else { throw }
}
