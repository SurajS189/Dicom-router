@echo off
setlocal

rem --- If not already hidden, relaunch this script hidden and exit the visible shell ---
if /i not "%~1"=="_hidden" (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -ArgumentList '_hidden' -WindowStyle Hidden"
  exit /b
)

rem --- From here on, we’re running in a hidden window ---

rem Change to the folder this script lives in (handles spaces & drive changes)
pushd "%~dp0" || (exit /b 1)

set "ORTHANC=Orthanc.exe"
set "CONFIG=orthanc.json"

if not exist "%ORTHANC%" (popd & exit /b 2)
if not exist "%CONFIG%" (popd & exit /b 3)

rem Launch Orthanc with the local config (still hidden)
"%ORTHANC%" "%CONFIG%"
set "EC=%ERRORLEVEL%"

popd
exit /b %EC%
