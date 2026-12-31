; Hammer Boost – additions to the NSIS installer made by electron-builder.

; Always for the current user only, without the page „Dla kogo zainstalować?” (an update then never needs administrator rights).
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

; Uninstalling: „Startuj razem z Windowsem” goes too. What Boost has changed in Windows stays changed – the player is told where to take it back.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "pl.hammershop.boost"
  ${endIf}
!macroend

!macro customUnInit
  ${ifNot} ${isUpdated}
    IfSilent +3
    IfFileExists "$APPDATA\Hammer Boost\boost\journal.json" 0 +2
      MessageBox MB_OKCANCEL|MB_ICONINFORMATION "Jeśli chcesz, żeby Windows wrócił do ustawień sprzed Boosta, kliknij Anuluj, otwórz Hammer Boost i wybierz Cofnij → Cofnij wszystko.$\r$\n$\r$\nOK odinstaluje aplikację, a włączone tweaki zostaną." IDOK +2
      Abort
  ${endIf}
!macroend
