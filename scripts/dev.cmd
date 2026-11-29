@echo off
rem Daily development on Windows: prepares the project (MySQL, dependencies, migrations), then starts
rem the API and the web app in two windows. Close them or run stop.cmd to stop. Extra arguments pass through.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1" %*
echo.
pause
