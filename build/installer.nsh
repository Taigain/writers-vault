; NSIS hook: close the running app (and its child node server) before install/uninstall.
; electron-builder inserts customCheckAppRunning instead of the stock check
; (installer installSection + uninstaller un.checkAppRunning), so only commands
; available in both passes are used: nsExec + basic instructions.
; Nested macros, nsProcess and LogicLib are unavailable here.
;
; The internal Next server runs as the SAME executable ("Writer's Vault.exe" spawned
; with ELECTRON_RUN_AS_NODE). After a crash or a forced kill of the main process the
; server child survives as an invisible orphan and locks files in $INSTDIR.
;
; Two verified pitfalls this macro must avoid:
; 1. tasklist /FI with an image name containing an apostrophe ("Writer's Vault.exe")
;    fails with "ERROR: Invalid query" and prints nothing — a filtered tasklist NEVER
;    detects the process (this is what broke both the stock check and earlier drafts).
;    Detection lists ALL tasks in CSV and greps with an anchored regex:
;    findstr /R /I /C:"^.Writer's Vault.exe" — the CSV line starts with a quote, so "^."
;    consumes it; this does NOT match "Uninstall Writer's Vault.exe" (verified rc=1),
;    so neither the uninstaller nor this macro ever kills itself.
; 2. NSIS strings are double-quoted (backticks here); single quotes are literal chars.
; taskkill /IM accepts the apostrophe fine (exact image match, verified rc=0).

!macro customCheckAppRunning
  StrCpy $R2 "Writer's Vault is running. Close it and continue?"
  StrCmp $LANGUAGE 1049 wvArRu wvArNext
  wvArRu:
    StrCpy $R2 "Writer's Vault запущен. Закрыть его и продолжить установку?"
  wvArNext:

  ; $R6 = kill attempts counter
  StrCpy $R6 0

  wvArCheck:
    nsExec::Exec `cmd /c tasklist /FO CSV /NH | $SYSDIR\findstr.exe /R /I /C:"^.${APP_EXECUTABLE_FILENAME}" > nul`
    Pop $R0
    StrCmp $R0 "0" 0 wvArDone
    IntCmp $R6 4 wvArKill wvArWarn wvArWarn

  wvArKill:
    IntOp $R6 $R6 + 1
    ; ask only on the first attempt; silent installs default to OK (kill)
    StrCmp $R6 1 0 wvArSkipAsk
    MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "$R2" /SD IDOK IDOK wvArSkipAsk IDCANCEL wvArAbort
    wvArSkipAsk:
    ExecWait `taskkill /F /IM "${APP_EXECUTABLE_FILENAME}" /T` $R1
    ; give Windows/AV time to release file handles after the force kill
    Sleep 1500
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
