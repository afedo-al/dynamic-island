; Ganchos del instalador de Mareola.
;
; Mareola oculta la barra de tareas de Windows mientras funciona. Si el
; instalador (al actualizar o desinstalar) la cerrara a la fuerza, la barra
; se quedaría oculta. Por eso, antes de que el instalador cierre la app, se
; le pide que se cierre ordenadamente: su ventana de avisos
; (clase "MareolaSessionWatcher", ver src-tauri/src/session.rs) recibe
; WM_CLOSE, devuelve la barra y sale. Si no responde en 6 s, se cierra a la
; fuerza y se usa su modo de rescate para restaurar la barra.

!macro MAREOLA_CLOSE_GRACEFULLY
  FindWindow $0 "MareolaSessionWatcher"
  ${If} $0 <> 0
    SendMessage $0 0x0010 0 0 /TIMEOUT=3000 ; WM_CLOSE
    StrCpy $1 0
    ${Do}
      Sleep 250
      IntOp $1 $1 + 1
      FindWindow $0 "MareolaSessionWatcher"
      ${If} $0 = 0
      ${OrIf} $1 >= 24
        ${ExitDo}
      ${EndIf}
    ${Loop}
    ${If} $0 <> 0
      nsExec::Exec 'taskkill /F /IM "${MAINBINARYNAME}.exe"'
      Pop $2
      Sleep 500
      ${If} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
        nsExec::Exec '"$INSTDIR\${MAINBINARYNAME}.exe" --restaurar-barra'
        Pop $2
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro MAREOLA_CLOSE_GRACEFULLY
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro MAREOLA_CLOSE_GRACEFULLY
!macroend
