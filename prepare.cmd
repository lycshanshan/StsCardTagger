@echo off
setlocal
cd /d "%~dp0"
if not defined STS2_DIR set "STS2_DIR=D:\Program Files (x86)\Steam\steamapps\common\Slay the Spire 2"
if not defined GODOT_EXE set "GODOT_EXE=D:\Program Files\Godot_v4.5.1\Godot_v4.5.1-stable_mono_win64_console.exe"
dotnet build exporter\Library.csproj "-p:Sts2Dir=%STS2_DIR%" --nologo || goto failed
"%GODOT_EXE%" --headless --path "%CD%\exporter" -- "%STS2_DIR%" "%CD%\public\library" || goto failed
exit /b 0
:failed
pause
exit /b 1
