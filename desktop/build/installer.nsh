; Compass Music Player: custom NSIS steps for electron-builder (package.json › build.nsis.include).
;
; On an update, electron-builder's uninstaller normally MOVES the whole program folder to a temp folder and then deletes it.
; Windows follows a moved .exe with its shortcut tracking, so a pinned taskbar icon was redirected into that temp folder and
; then broke when it was deleted (owner: "why do update remove compass from task bar"). On an update we now leave the files
; where they are: the new version is copied over them, the .exe never moves, and the pin keeps working.
; A normal uninstall still removes everything.
!macro customRemoveFiles
  ${if} ${isUpdated}
    ; update: keep the folder in place; the installer overwrites the files
  ${else}
    RMDir /r $INSTDIR
  ${endif}
!macroend
