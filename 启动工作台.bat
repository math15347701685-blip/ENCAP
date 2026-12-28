@echo off
chcp 65001 >nul
cd /d "%~dp0"
if exist "release\win-unpacked\ENCAP-Test-Runner.exe" (
    start "" "release\win-unpacked\ENCAP-Test-Runner.exe"
) else (
    start "" "node_modules\electron\dist\electron.exe" .
)
