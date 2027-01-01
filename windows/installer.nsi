Unicode true
Name "frock"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\frock"
RequestExecutionLevel user
SetCompressor zlib
Icon "${STAGE}/resources/app/frock.ico"
VIProductVersion "1.0.0.0"
VIAddVersionKey "ProductName" "frock"
VIAddVersionKey "ProductVersion" "1.0.0"
VIAddVersionKey "FileDescription" "frock Windows Installer"
VIAddVersionKey "FileVersion" "1.0.0"
VIAddVersionKey "LegalCopyright" "frock"

!include "MUI2.nsh"
!include "x64.nsh"
!define MUI_ICON "${STAGE}/resources/app/frock.ico"
!define MUI_UNICON "${STAGE}/resources/app/frock.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\app\frock.exe"
!define MUI_FINISHPAGE_RUN_TEXT "启动 frock"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "此安装包需要 64 位 Windows。"
    Abort
  ${EndIf}
FunctionEnd

Section "frock"
  SetShellVarContext current
  SetOutPath "$INSTDIR\app"
  File /r "${STAGE}/*"
  SetOutPath "$INSTDIR"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortCut "$DESKTOP\frock.lnk" "$INSTDIR\app\frock.exe" "" "$INSTDIR\app\resources\app\frock.ico"
  CreateShortCut "$SMPROGRAMS\frock.lnk" "$INSTDIR\app\frock.exe" "" "$INSTDIR\app\resources\app\frock.ico"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\frock" "DisplayName" "frock"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\frock" "DisplayVersion" "1.0.0"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\frock" "DisplayIcon" "$INSTDIR\app\frock.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\frock" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\frock" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\frock" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  Delete "$DESKTOP\frock.lnk"
  Delete "$SMPROGRAMS\frock.lnk"
  RMDir /r "$INSTDIR\app"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\frock"
SectionEnd
