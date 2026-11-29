<#
.SYNOPSIS
  Starts the API (Laravel) and the web app (Vite) in two new windows and opens the browser.

.PARAMETER ApiPort   Port of the API.      Default 8000
.PARAMETER WebPort   Port of the web app.  Default 5173
.PARAMETER BindHost  Host to bind.         Default 127.0.0.1 (open the site on THIS host, not localhost)
.PARAMETER Queue     Also start a queue worker instead of sending mail synchronously.
.PARAMETER NoBrowser Do not open the browser.
.PARAMETER NoSync    Skip the composer/npm install checks and migrations.

  Before starting it checks MySQL, installs dependencies when composer.lock / package-lock.json changed,
  clears stale Laravel caches and runs new migrations. Close the two windows or run scripts\stop.cmd to stop.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\start.ps1
  powershell -ExecutionPolicy Bypass -File scripts\start.ps1 -ApiPort 8010 -WebPort 5180
#>
param(
    [int]$ApiPort = 8000,
    [int]$WebPort = 5173,
    [string]$BindHost = '127.0.0.1',
    [switch]$Queue,
    [switch]$NoBrowser,
    [switch]$NoSync
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')
Update-SessionPath

function Start-DevWindow([string]$title, [string]$workDir, [string]$commands) {
    # EncodedCommand avoids every quoting problem with spaces and special characters in paths.
    $script = "`$host.UI.RawUI.WindowTitle = '$title'; Set-Location -LiteralPath '$workDir'; $commands"
    $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($script))
    $p = Start-Process powershell -ArgumentList '-NoExit', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', $encoded -PassThru
    return $p.Id
}

try {
    Write-Step 'Preparing the project'
    foreach ($t in 'php', 'composer', 'node', 'npm') {
        if (-not (Test-Tool $t)) { throw "$t not found. Install it, or run scripts\setup.ps1 for guidance." }
    }
    if ($ApiPort -eq $WebPort) { throw '-ApiPort and -WebPort must differ.' }
    if (Test-Path $PidFile) {
        $alive = @(Get-Content $PidFile -Raw | ConvertFrom-Json) | Where-Object { Get-Process -Id ([int]$_) -ErrorAction SilentlyContinue }
        if ($alive) { throw 'The dev servers are already running. Stop them first with scripts\stop.cmd.' }
    }
    Initialize-MySql
    if ($NoSync) { Write-Warn 'Skipped dependency and migration checks (-NoSync)' } else { Sync-Dependencies; Update-Backend }

    foreach ($port in $ApiPort, $WebPort) {
        if (-not (Test-PortFree $port)) {
            $owner = Get-PortOwner $port
            throw "Port $port is already in use by $owner. Stop it (scripts\stop.ps1 if it is this project), or choose other ports with -ApiPort / -WebPort."
        }
    }
    Write-Ok "Ports $ApiPort and $WebPort are free"

    $apiUrl = "http://${BindHost}:${ApiPort}"
    $webUrl = "http://${BindHost}:${WebPort}"
    $origins = "$webUrl,http://localhost:${WebPort}"
    $stateful = "${BindHost}:${WebPort},localhost:${WebPort}"

    # Process-level overrides only: backend/.env and frontend/.env are never modified.
    # --no-reload is required, otherwise `php artisan serve` drops these variables.
    $apiCmd = "`$env:FRONTEND_URL='$webUrl'; `$env:APP_URL='$apiUrl'; " +
              "`$env:CORS_ALLOWED_ORIGINS='$origins'; `$env:SANCTUM_STATEFUL_DOMAINS='$stateful'; "
    if (-not $Queue) { $apiCmd += "`$env:QUEUE_CONNECTION='sync'; " }
    $apiCmd += "php artisan serve --host=$BindHost --port=$ApiPort --no-reload"

    $webCmd = "`$env:VITE_API_URL='$apiUrl'; `$env:VITE_SITE_URL='$webUrl'; " +
              "npm run dev -- --host $BindHost --port $WebPort --strictPort --bypass-lock"

    Write-Step 'Starting servers'
    $pids = @()
    $pids += Start-DevWindow 'IELTS API' $BackendDir $apiCmd
    $pids += Start-DevWindow 'IELTS Web' $FrontendDir $webCmd
    if ($Queue) {
        $queueCmd = "`$env:FRONTEND_URL='$webUrl'; php artisan queue:work"
        $pids += Start-DevWindow 'IELTS Queue' $BackendDir $queueCmd
    }
    ($pids | ConvertTo-Json -Compress) | Set-Content -Path $PidFile -Encoding ASCII

    Write-Step 'Waiting for the servers (up to 90 seconds)'
    $apiReady = $false
    $webReady = $false
    $deadline = (Get-Date).AddSeconds(90)
    while ((Get-Date) -lt $deadline -and -not ($apiReady -and $webReady)) {
        Start-Sleep -Seconds 2
        if (-not $apiReady) {
            try { $r = Invoke-WebRequest -Uri "$apiUrl/api/health" -UseBasicParsing -TimeoutSec 3; if ($r.StatusCode -eq 200) { $apiReady = $true; Write-Ok "API is up: $apiUrl" } } catch { }
        }
        if (-not $webReady) {
            try { $r = Invoke-WebRequest -Uri $webUrl -UseBasicParsing -TimeoutSec 3; if ($r.StatusCode -eq 200) { $webReady = $true; Write-Ok "Web app is up: $webUrl" } } catch { }
        }
    }
    if (-not $apiReady) { Write-Warn "The API did not answer at $apiUrl/api/health. Look at the 'IELTS API' window for the error." }
    if (-not $webReady) { Write-Warn "The web app did not answer at $webUrl. Look at the 'IELTS Web' window for the error." }

    Write-Host ''
    Write-Host "  Website : $webUrl" -ForegroundColor Green
    Write-Host "  API     : $apiUrl" -ForegroundColor Green
    Write-Host "  Open the site on $BindHost (not 'localhost'), otherwise login cookies will not work." -ForegroundColor Yellow
    Write-Host '  Emails are written to backend\storage\logs\laravel.log (log mailer).' -ForegroundColor Gray
    Write-Host '  Stop everything with scripts\stop.cmd' -ForegroundColor Gray

    if ($webReady -and -not $NoBrowser) { Start-Process $webUrl }
    if (-not ($apiReady -and $webReady)) { exit 1 }
}
catch {
    Write-Host "`nStart stopped: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
