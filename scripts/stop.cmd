@echo off
rem Stop the servers started by start.cmd. Pass extra arguments through, e.g.: stop.cmd -ApiPort 8010 -WebPort 5180
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0stop.ps1" %*
echo.
pause
