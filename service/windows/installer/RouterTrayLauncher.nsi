; A small GUI entry point for the tray. CreateProcess avoids allocating a console.
Unicode true
Name "SPARK Router"
OutFile "..\..\..\build\installer\SparkRouterTray.exe"
Icon "..\..\macos\resources\SparkOrange.ico"
RequestExecutionLevel user
SilentInstall silent

!include "LogicLib.nsh"
!include "x64.nsh"

Section
    StrCpy $0 "$SYSDIR\WindowsPowerShell\v1.0\powershell.exe"
    ${If} ${RunningX64}
        ; The x86 launcher uses Sysnative to start the native PowerShell host.
        StrCpy $0 "$WINDIR\Sysnative\WindowsPowerShell\v1.0\powershell.exe"
    ${EndIf}
    StrCpy $1 '"$0" -NoProfile -NonInteractive -STA -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "$EXEDIR\RouterTray.ps1"'

    ; This launcher uses NSIS's x86 Unicode target. STARTUPINFOW is 68 bytes, and
    ; PROCESS_INFORMATION is four 32-bit fields. CREATE_NO_WINDOW is 0x08000000.
    System::Call '*(i 68, p 0, p 0, p 0, i 0, i 0, i 0, i 0, i 0, i 0, i 0, i 0, &i2 0, &i2 0, p 0, p 0, p 0, p 0) p.r2'
    System::Call '*(p 0, p 0, i 0, i 0) p.r3'
    System::Call 'kernel32::CreateProcessW(w r0, w r1, p 0, p 0, i 0, i 0x08000000, p 0, w "$EXEDIR", p r2, p r3) i.r4'
    ${If} $4 != 0
        System::Call '*$3(p.r5, p.r6)'
        System::Call 'kernel32::CloseHandle(p r5)'
        System::Call 'kernel32::CloseHandle(p r6)'
    ${Else}
        SetErrorLevel 1
        MessageBox MB_ICONSTOP "SPARK Router could not start the tray." /SD IDOK
    ${EndIf}
    System::Free $2
    System::Free $3
SectionEnd
