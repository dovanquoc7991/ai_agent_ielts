<#
.SYNOPSIS
  Prints the most recent verification / password-reset link that the app "sent" in development.

  With MAIL_MAILER=log the app does not deliver email: it writes the message into
  backend\storage\logs\laravel.log (raw, quoted-printable encoded). This script reads only the end
  of that file, decodes the message and shows the links, so you do not have to open a huge log.

.PARAMETER Count    How many recent links to show. Default 3.
.PARAMETER LogFile  Log file to read. Default backend\storage\logs\laravel.log
.PARAMETER TailMB   How much of the end of the log to scan. Default 4 (MB).
.PARAMETER Open     Open the newest link in the default browser.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\last-mail.ps1
  powershell -ExecutionPolicy Bypass -File scripts\last-mail.ps1 -Open
#>
param(
    [int]$Count = 3,
    [string]$LogFile = '',
    [int]$TailMB = 4,
    [switch]$Open
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')

if (-not $LogFile) { $LogFile = Join-Path $BackendDir 'storage\logs\laravel.log' }

function ConvertFrom-QuotedPrintable([string]$text) {
    $text = $text -replace "=\r?\n", ''                       # soft line breaks
    # Only "=3D" is decoded (case-sensitive): newer Laravel versions log the body already decoded, and a
    # full decode would corrupt plain links (hash=c0d0... would become a stray byte).
    return $text.Replace('=3D', '=')
}

try {
    if (-not (Test-Path $LogFile)) { throw "Log file not found: $LogFile. Nothing has been logged yet (register an account first, on the SAME server this project's start script runs)." }

    $fs = [System.IO.File]::Open($LogFile, 'Open', 'Read', 'ReadWrite')
    try {
        $take = [Math]::Min($fs.Length, [int64]$TailMB * 1MB)
        $fs.Seek(-$take, 'End') | Out-Null
        $buf = New-Object byte[] $take
        $read = $fs.Read($buf, 0, $take)
        $raw = [System.Text.Encoding]::UTF8.GetString($buf, 0, $read)
    } finally { $fs.Dispose() }

    $decoded = ConvertFrom-QuotedPrintable $raw
    $found = @()
    $patterns = @(
        @{ Kind = 'Email verification'; Rx = 'https?://[^\s"''<>\]\)]+/verify-email\?[^\s"''<>\]\)]+' },
        @{ Kind = 'Password reset';     Rx = 'https?://[^\s"''<>\]\)]+/reset-password[^\s"''<>\]\)]*' }
    )
    foreach ($p in $patterns) {
        foreach ($m in [regex]::Matches($decoded, $p.Rx)) {
            $found += [pscustomobject]@{ Pos = $m.Index; Kind = $p.Kind; Url = ($m.Value -replace '&amp;', '&') }
        }
    }

    if (-not $found) {
        Write-Host 'No verification or reset link found in the last part of the log.' -ForegroundColor Yellow
        Write-Host '  - Is MAIL_MAILER=log? (php artisan config:show mail.default in backend\)' -ForegroundColor Gray
        Write-Host '  - Did you register on the server started by scripts\start.cmd? Other servers (tests, other projects) write elsewhere.' -ForegroundColor Gray
        Write-Host '  - With QUEUE_CONNECTION=database the mail waits for a worker: start with scripts\start.cmd (sync) or -Queue.' -ForegroundColor Gray
        exit 2
    }

    $latest = $found | Sort-Object Pos -Descending | Select-Object -First $Count
    Write-Host "`nMost recent links (newest first):" -ForegroundColor Cyan
    foreach ($l in $latest) {
        Write-Host "`n[$($l.Kind)]" -ForegroundColor Green
        Write-Host $l.Url
    }
    Write-Host ''
    Write-Host 'Open the link in the SAME browser/host you use for the site (127.0.0.1 vs localhost). Verification links expire.' -ForegroundColor Yellow
    if ($Open) { Start-Process ($latest | Select-Object -First 1).Url }
}
catch {
    Write-Host "`n$($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
