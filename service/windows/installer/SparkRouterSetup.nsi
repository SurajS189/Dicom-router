; SPARK Router one-click installer (NSIS). Build on macOS or Windows: see BUILD.md.
; Installs the router and health checker as Windows services that start at boot and
; restart after a crash. The site user picks config.json once; it is checked as JSON and
; copied to the folder the LocalSystem service reads.

Unicode true
RequestExecutionLevel admin
SetCompressor /SOLID lzma

!define APP_NAME "SPARK Router"
!ifndef APP_VERSION
!define APP_VERSION "1.0.0"
!endif
!ifndef APP_NUMERIC_VERSION
!define APP_NUMERIC_VERSION "1.0.0.0"
!endif
!define BUILD_DIR "..\..\..\build\windows-site"
; 32-bit installer: Sysnative is the 64-bit System32 folder, so the LocalSystem service config lands where the 64-bit service reads it.
!define SERVICE_DIR_CONFIG "$WINDIR\Sysnative\config\systemprofile\.spark-dicom-router"

!include "MUI2.nsh"
!include "nsDialogs.nsh"
!include "LogicLib.nsh"

!makensis '"RouterTrayLauncher.nsi"' = 0

Name "${APP_NAME}"
OutFile "..\..\..\build\installer\SparkRouterSetup.exe"
; The tray launches the maintenance helper with elevation, so install it under Program Files.
InstallDir "$PROGRAMFILES64\Spark Router"
ShowInstDetails show
VIProductVersion "${APP_NUMERIC_VERSION}"
VIAddVersionKey "ProductName" "${APP_NAME}"
VIAddVersionKey "ProductVersion" "${APP_VERSION}"
VIAddVersionKey "FileVersion" "${APP_NUMERIC_VERSION}"
VIAddVersionKey "LegalCopyright" "InnovXcare"
VIAddVersionKey "FileDescription" "SPARK Router installer"

Var ConfigPath
Var ConfigDialog
Var ConfigText

!define MUI_ABORTWARNING
!insertmacro MUI_PAGE_WELCOME
Page custom ConfigPageCreate ConfigPageLeave
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
    ; Resolve the existing install path for silent updates and rollbacks.
    SetRegView 64
    ReadRegStr $0 HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\SparkRouter" "InstallLocation"
    ${If} $0 != ""
        StrCpy $INSTDIR $0
    ${EndIf}
    InitPluginsDir
    File /oname=$PLUGINSDIR\pick-config.ps1 "scripts\pick-config.ps1"
    File /oname=$PLUGINSDIR\start-tray.ps1 "scripts\start-tray.ps1"
    File /oname=$PLUGINSDIR\prepare-upgrade.ps1 "scripts\prepare-upgrade.ps1"
    File /oname=$PLUGINSDIR\install-services.ps1 "..\install-services.ps1"
    File /oname=$PLUGINSDIR\check-config.ps1 "scripts\check-config.ps1"
    File /oname=$PLUGINSDIR\vc_redist.x64.exe "redist\vc_redist.x64.exe"
FunctionEnd

Function ConfigPageCreate
    ; An upgrade keeps the active site configuration.
    IfFileExists "${SERVICE_DIR_CONFIG}\config.json" 0 +2
    Abort
    nsDialogs::Create 1018
    Pop $ConfigDialog
    ${If} $ConfigDialog == error
        Abort
    ${EndIf}

    ${NSD_CreateLabel} 0 0 100% 24u "Choose the config.json file that was given to this site, then click Next."
    ${NSD_CreateText} 0 30u 80% 12u ""
    Pop $ConfigText

    ${NSD_CreateButton} 82% 29u 18% 14u "Browse..."
    Pop $0
    ${NSD_OnClick} $0 BrowseConfig

    nsDialogs::Show
FunctionEnd

Function BrowseConfig
    nsExec::ExecToStack 'powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -File "$PLUGINSDIR\pick-config.ps1"'
    Pop $0 ; exit code
    Pop $1 ; chosen path, empty when cancelled
    ${If} $1 != ""
        ${NSD_SetText} $ConfigText $1
    ${EndIf}
FunctionEnd

Function ConfigPageLeave
    ${NSD_GetText} $ConfigText $ConfigPath
    ${If} $ConfigPath == ""
        MessageBox MB_ICONEXCLAMATION "Choose the config.json file that was given to this site."
        Abort
    ${EndIf}

    nsExec::ExecToStack 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\check-config.ps1" -Path "$ConfigPath"'
    Pop $0
    Pop $1
    ${If} $0 != 0
        MessageBox MB_ICONSTOP "This file is not valid JSON, so the router cannot use it. Check the file, or ask for a new one."
        Abort
    ${EndIf}
FunctionEnd

Section "Install"
    ; Older tray windows hold the logo file open. Release them before stopping services.
    ExecWait 'powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\prepare-upgrade.ps1" -InstallDir "$INSTDIR"' $0
    ${If} $0 != 0
        SetErrorLevel 1
        MessageBox MB_ICONSTOP "SPARK Router could not release its existing tray files (code $0). Close the SPARK Router windows and retry." /SD IDOK
        Abort
    ${EndIf}
    ; Release installed binaries before overwriting them during an upgrade.
    ExecWait 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\install-services.ps1" -StopOnly' $0
    ${If} $0 != 0
        SetErrorLevel 1
        MessageBox MB_ICONSTOP "SPARK Router could not stop its existing services (code $0)." /SD IDOK
        Abort
    ${EndIf}
    SetOutPath "$INSTDIR"
    CreateDirectory "$INSTDIR\update-status"
    File "${BUILD_DIR}\ixc-router-win-x64.exe"
    File "${BUILD_DIR}\ixc-router-health-checker-win-x64.exe"
    File "${BUILD_DIR}\WinSW-x64.exe"
    File "${BUILD_DIR}\ixc-router-control-win-x64.exe"
    File "..\..\..\build\installer\SparkRouterTray.exe"
    File "..\RouterTray.ps1"
    File "..\..\macos\resources\SparkOrange.png"
    File "..\..\macos\resources\SparkOrange.ico"
    File "..\RouterManagement.ps1"
    File "..\RouterTheme.ps1"
    File "..\install-update-task.ps1"
    FileOpen $0 "$INSTDIR\version.txt" w
    FileWrite $0 "${APP_VERSION}"
    FileClose $0
    File "..\IXCRouter.xml"
    File "..\IXCRouterHealth.xml"
    File "..\install-services.ps1"
    File "..\uninstall-services.ps1"

    ; Visual C++ runtime, only when it is not already installed. Read the 64-bit registry view.
    SetRegView 64
    ReadRegDWORD $0 HKLM "SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64" "Installed"
    ${If} $0 != 1
        ExecWait '"$PLUGINSDIR\vc_redist.x64.exe" /install /quiet /norestart' $0
        ; 0 = installed, 3010 = installed and a restart is needed later. Anything else failed.
        ${If} $0 != 0
        ${AndIf} $0 != 3010
            MessageBox MB_ICONSTOP "The Visual C++ runtime could not be installed (code $0). Install it from https://aka.ms/vs/17/release/vc_redist.x64.exe, then run this setup again." /SD IDOK
            SetErrorLevel 1
            Abort
        ${EndIf}
    ${EndIf}

    ; The service runs as LocalSystem, which reads this folder, not the logged-in user's profile.
    CreateDirectory "${SERVICE_DIR_CONFIG}"
    ${IfNot} ${FileExists} "${SERVICE_DIR_CONFIG}\config.json"
        ${If} $ConfigPath == ""
            SetErrorLevel 1
            Abort
        ${EndIf}
        CopyFiles /SILENT "$ConfigPath" "${SERVICE_DIR_CONFIG}\config.json"
    ${EndIf}

    nsExec::Exec '"$INSTDIR\ixc-router-control-win-x64.exe" initialize-update-settings'
    Pop $0
    ${If} $0 != 0
        SetErrorLevel 1
        MessageBox MB_ICONSTOP "The Windows update settings could not be initialized. Check the router configuration and try again." /SD IDOK
        Abort
    ${EndIf}

    ExecWait 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\install-services.ps1" -WinSwPath "$INSTDIR\WinSW-x64.exe" -InstallDir "$INSTDIR"' $0
    ${If} $0 != 0
        SetErrorLevel 1
        MessageBox MB_ICONSTOP "The SPARK Router services did not start (code $0). Send this message to support." /SD IDOK
        Abort
    ${EndIf}

    ; Register the daily update task using the administrator-controlled policy.
!ifdef WINDOWS_AUTO_UPDATE_SIGNER_SHA256
    ExecWait 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\install-update-task.ps1" -InstallDir "$INSTDIR" -InstallerPath "$EXEPATH" -SigningCertificateSha256 "${WINDOWS_AUTO_UPDATE_SIGNER_SHA256}"' $0
!else
    ExecWait 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\install-update-task.ps1" -InstallDir "$INSTDIR" -InstallerPath "$EXEPATH"' $0
!endif
    ${If} $0 != 0
        StrCpy $2 "The automatic update task could not be registered (code $0)."
        ${If} ${FileExists} "$INSTDIR\update-task-error.txt"
            FileOpen $1 "$INSTDIR\update-task-error.txt" r
            FileRead $1 $2
            FileClose $1
        ${EndIf}
        DetailPrint "$2"
        MessageBox MB_ICONEXCLAMATION|MB_OK "$2$\r$\nSPARK Router is installed and running, but automatic updates are not configured. Contact your administrator." /SD IDOK
    ${EndIf}
    ${Unless} ${FileExists} "$INSTDIR\update-policy.json"
        DetailPrint "Automatic updates require a signed SPARK Router installer. This test installer has no trusted signing certificate."
        MessageBox MB_ICONEXCLAMATION|MB_OK "SPARK Router is installed, but automatic updates are unavailable because this installer has no trusted signing certificate. Use a signed release build to enable updates." /SD IDOK
    ${EndUnless}

    ; Earlier versions installed to C:\IXCRouter. The services now run from $INSTDIR, so remove the
    ; old program files. Logs and any other files are left, and RMDir only removes an empty folder.
    ${If} $INSTDIR != "C:\IXCRouter"
    ${AndIf} ${FileExists} "C:\IXCRouter\IXCRouter.exe"
        Delete "C:\IXCRouter\*.exe"
        Delete "C:\IXCRouter\*.xml"
        Delete "C:\IXCRouter\*.ps1"
        RMDir "C:\IXCRouter"
    ${EndIf}

    SetShellVarContext all
    ; Refresh the casing of shortcuts left by older installers.
    Delete "$SMSTARTUP\Spark Router.lnk"
    Delete "$SMPROGRAMS\Spark Router.lnk"
    CreateShortCut "$SMSTARTUP\SPARK Router.lnk" "$INSTDIR\SparkRouterTray.exe" '' "$INSTDIR\SparkOrange.ico"
    CreateShortCut "$SMPROGRAMS\SPARK Router.lnk" "$INSTDIR\SparkRouterTray.exe" '' "$INSTDIR\SparkOrange.ico"

    WriteUninstaller "$INSTDIR\uninstall.exe"
    WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\SparkRouter" "DisplayName" "${APP_NAME}"
    WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\SparkRouter" "DisplayVersion" "${APP_VERSION}"
    WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\SparkRouter" "Publisher" "InnovXcare"
    WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\SparkRouter" "InstallLocation" "$INSTDIR"
    WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\SparkRouter" "UninstallString" "$\"$INSTDIR\uninstall.exe$\""

    ${Unless} ${Silent}
        nsExec::Exec 'powershell.exe -NoProfile -STA -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\start-tray.ps1" -InstallDir "$INSTDIR"'
        Pop $0
        ${If} $0 != 0
            DetailPrint "The SPARK Router tray will start at the next Windows sign-in."
        ${EndIf}
    ${EndUnless}

    MessageBox MB_ICONINFORMATION "SPARK Router is installed and running. It starts automatically when this PC starts." /SD IDOK
SectionEnd

Section "Uninstall"
    nsExec::Exec 'schtasks.exe /Delete /TN "Spark Router Update" /F'
    Pop $0
    SetShellVarContext all
    Delete "$SMSTARTUP\SPARK Router.lnk"
    Delete "$SMPROGRAMS\SPARK Router.lnk"
    ; Stops and removes both services. The config folder is kept on purpose.
    ExecWait 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\uninstall-services.ps1" -InstallDir "$INSTDIR"'
    Delete "$INSTDIR\uninstall.exe"
    RMDir /r "$INSTDIR"
    DeleteRegKey HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\SparkRouter"
SectionEnd
