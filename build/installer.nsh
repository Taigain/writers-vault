; NSIS hook: close the running app (and its child node server) before install/uninstall.
; electron-builder inserts customCheckAppRunning instead of the built-in check
; (installer installSection + uninstaller un.checkAppRunning), so only commands
; available in both passes are used: nsExec + basic instructions.
; Nested macros, nsProcess and LogicLib are unavailable here.
;
; The internal Next server runs as the SAME executable ("Writer's Vault.exe" spawned
; with ELECTRON_RUN_AS_NODE). After a crash or a forced kill of the main process the
; server child survives as an invisible orphan and locks files in $INSTDIR — the old
; broken check (whole-line compare of tasklist output) never caught it, so the
; installer failed with "cannot be closed" on file copy.
; Detection greps tasklist output for the image name ANYWHERE in the line (findstr,
; rc 0 = found); taskkill /F /IM /T catches parentless orphans too.
; The image name contains an apostrophe ("Writer's Vault.exe") — NSIS double-quoted
; strings are used via backticks, apostrophes are literal and safe there.

!macro customCheckAppRunning
  StrCpy $R2 "Writer's Vault is running. Close it and continue?"
  StrCmp $LANGUAGE 1049 wvArRu wvArNext
  wvArRu:
    StrCpy $R2 "Writer's Vault запущен. Закрыть его и продолжить установку?"
  wvArNext:

  ; $R6 = kill attempts counter
  StrCpy $R6 0

  wvArCheck:
    nsExec::Exec `cmd /c tasklist /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}" /NH | $SYSDIR\findstr.exe /I /C:"${APP_EXECUTABLE_FILENAME}" > nul`
    Pop $R0
    StrCmp $R0 "0" 0 wvArDone
    IntCmp $R6 4 wvArWarn wvArKill wvArWarn

  wvArKill:
    IntOp $R6 $R6 + 1
    ; ask only on the first attempt; silent installs default to OK (kill)
    StrCmp $R6 1 0 wvArSkipAsk
    MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "$R2" /SD IDOK IDOK wvArSkipAsk IDCANCEL wvArAbort
    wvArSkipAsk:
    ExecWait `taskkill /F /IM "${APP_EXECUTABLE_FILENAME}" /T` $R1
    Sleep 700
    Goto wvArCheck

  wvArWarn:
    ; could not kill (likely an elevated process) — ask to close the app manually
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$R2" /SD IDCANCEL IDRETRY wvArReset IDCANCEL wvArAbort
    wvArReset:
    StrCpy $R6 0
    Goto wvArCheck

  wvArAbort:
    Abort

  wvArDone:
!macroend
