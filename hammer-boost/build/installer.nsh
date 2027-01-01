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

; (jumps by number go wrong silently – this one once closed the uninstaller for everybody without a journal)
!macro customUnInit
  ${ifNot} ${isUpdated}
  ${andIfNot} ${Silent}
  ${andIf} ${FileExists} "$APPDATA\Hammer Boost\boost\journal.json"
    MessageBox MB_OKCANCEL|MB_ICONINFORMATION "Jeśli chcesz, żeby Windows wrócił do ustawień sprzed Boosta, kliknij Anuluj, otwórz Hammer Boost i wybierz Cofnij → Cofnij wszystko.$\r$\n$\r$\nOK odinstaluje aplikację, a włączone tweaki zostaną." IDOK hbUninstall
      Abort
    hbUninstall:
  ${endIf}
!macroend
