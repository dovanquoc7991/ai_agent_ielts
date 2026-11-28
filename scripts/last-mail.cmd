@echo off
rem Show the latest verification / password-reset link written to the log by the log mailer.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0last-mail.ps1" %*
echo.
pause
