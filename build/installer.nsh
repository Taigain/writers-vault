; NSIS hook: close the running app (and its child node server) before install.
; electron-builder inserts this macro into both the installer and the uninstaller
; (Function un.checkAppRunning), so only commands available in both passes are used:
; nsExec + basic instructions. Nested macros, nsProcess and LogicLib are unavailable here.
; The product name contains an apostrophe ("Writer's Vault.exe"), so the process name is
; never placed inside single-quoted NSIS strings — commands are built via StrCpy instead.
; After the check $R0 = "0" when the process is running, otherwise "1".

!macro customCheckAppRunning
  StrCpy $R2 "Writer's Vault is running. Close it and continue?"
  StrCmp $LANGUAGE 1049 0 +2
    StrCpy $R2 "Writer's Vault запущен. Закрыть его и продолжить установку?"

  StrCpy $R3 "$\"${APP_EXECUTABLE_FILENAME}$\""

  nsExec::ExecToStack "cmd /c tasklist /FI $\"IMAGENAME eq $R3$\" /NH"
  Pop $R0
  Pop $R1
  StrCpy $R0 1
  StrCmp $R1 "" wvArAfterFirst
  StrCmp $R1 "${APP_EXECUTABLE_FILENAME}" 0 wvArAfterFirst
  StrCpy $R0 0

  wvArAfterFirst:
  StrCmp $R0 "0" 0 wvArDone

  MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "$R2" IDOK wvArClose IDCANCEL wvArAbort

  wvArClose:
    ExecWait "taskkill /F /IM $\"${APP_EXECUTABLE_FILENAME}$\" /T" $R1
    Sleep 800
    nsExec::ExecToStack "cmd /c tasklist /FI $\"IMAGENAME eq $R3$\" /NH"
    Pop $R0
    Pop $R1
    StrCpy $R0 1
    StrCmp $R1 "" wvArAfterSecond
    StrCmp $R1 "${APP_EXECUTABLE_FILENAME}" 0 wvArAfterSecond
    StrCpy $R0 0

  wvArAfterSecond:
  StrCmp $R0 "0" wvArRetry wvArDone

  wvArRetry:
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$R2" IDRETRY wvArClose IDCANCEL wvArAbort
    Goto wvArAbort

  wvArAbort:
    Abort

  wvArDone:
!macroend
