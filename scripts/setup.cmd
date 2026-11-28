@echo off
rem First-time setup. Pass extra arguments through, e.g.: setup.cmd -AdminEmail admin@example.test
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup.ps1" %*
echo.
pause
