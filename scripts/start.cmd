@echo off
rem Start the API and the web app. Pass extra arguments through, e.g.: start.cmd -ApiPort 8010 -WebPort 5180
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1" %*
echo.
pause
