Unicode true
RequestExecutionLevel user
Name "题序"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\TiXu"
SetCompressor /SOLID lzma

!include "MUI2.nsh"
!define MUI_FINISHPAGE_RUN "$INSTDIR\TiXu.exe"
!define MUI_FINISHPAGE_RUN_TEXT "打开题序"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

VIProductVersion "1.0.1.0"
VIAddVersionKey /LANG=2052 "ProductName" "题序"
VIAddVersionKey /LANG=2052 "FileDescription" "题序安装程序"
VIAddVersionKey /LANG=2052 "FileVersion" "1.0.1"

Section "题序"
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  Delete "$INSTDIR\web\data\demo.json"
  RMDir "$INSTDIR\web\data"
  File /r "${PAYLOAD}\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\题序.lnk" "$INSTDIR\TiXu.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\TiXu" "DisplayName" "题序"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\TiXu" "DisplayVersion" "1.0.1"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\TiXu" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\TiXu" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\TiXu" "DisplayIcon" "$INSTDIR\TiXu.exe"
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\TiXu" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\TiXu" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  Delete "$SMPROGRAMS\题序.lnk"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\TiXu"
  Delete "$INSTDIR\TiXu.exe"
  Delete "$INSTDIR\Microsoft.Web.WebView2.Core.dll"
  Delete "$INSTDIR\Microsoft.Web.WebView2.WinForms.dll"
  Delete "$INSTDIR\WebView2Loader.dll"
  Delete "$INSTDIR\WebView2-LICENSE.txt"
  Delete "$INSTDIR\WebView2-NOTICE.txt"
  RMDir /r "$INSTDIR\web"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
