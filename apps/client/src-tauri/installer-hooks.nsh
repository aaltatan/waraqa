; Keeps "Start with Windows" across an update. The setup program first uninstalls the old version
; (its default choice), and the uninstaller deletes the startup entry. So the uninstaller sets the
; entry aside, and the next install puts it back.

!define RUN_KEY "Software\Microsoft\Windows\CurrentVersion\Run"

; Goes away with "Delete the application data" (the uninstaller then deletes this whole key).
!define KEPT_KEY "Software\${MANUFACTURER}\${PRODUCTNAME}"

!macro NSIS_HOOK_PREUNINSTALL
  Push $0

  ReadRegStr $0 HKCU "${RUN_KEY}" "${PRODUCTNAME}"

  DeleteRegValue HKCU "${KEPT_KEY}" "Autostart"

  ${If} $0 != ""
    WriteRegStr HKCU "${KEPT_KEY}" "Autostart" $0
  ${EndIf}

  Pop $0
!macroend

!macro NSIS_HOOK_POSTINSTALL
  Push $0

  ReadRegStr $0 HKCU "${KEPT_KEY}" "Autostart"

  ${If} $0 != ""
    WriteRegStr HKCU "${RUN_KEY}" "${PRODUCTNAME}" $0

    DeleteRegValue HKCU "${KEPT_KEY}" "Autostart"
  ${EndIf}

  Pop $0
!macroend
