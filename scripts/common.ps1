# Shared helpers for setup.ps1 / start.ps1 / stop.ps1 / last-mail.ps1 (dot-sourced, not run directly).

$script:ProjectRoot = Split-Path -Parent $PSScriptRoot
$script:BackendDir = Join-Path $script:ProjectRoot 'backend'
$script:FrontendDir = Join-Path $script:ProjectRoot 'frontend'
# One PID file per checkout, so two clones of the repo never share it.
$script:RootId = [BitConverter]::ToString(
    [Security.Cryptography.SHA1]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($script:ProjectRoot.ToLowerInvariant()))
).Replace('-', '').Substring(0, 10)
$script:PidFile = Join-Path $env:TEMP "ielts-dev-pids-$($script:RootId).json"
$script:LegacyPidFile = Join-Path $env:TEMP 'ielts-dev-pids.json'   # used by older versions of these scripts

function Update-SessionPath {
    # Pick up PATH changes made by installers (php, composer, node) without reopening the terminal.
    $machine = [System.Environment]::GetEnvironmentVariable('Path', 'Machine')
    $user = [System.Environment]::GetEnvironmentVariable('Path', 'User')
    $env:Path = "$machine;$user"
}

function Write-Step($text) { Write-Host "`n==> $text" -ForegroundColor Cyan }
function Write-Ok($text) { Write-Host "    OK  $text" -ForegroundColor Green }
function Write-Warn($text) { Write-Host "    !!  $text" -ForegroundColor Yellow }
function Write-Fail($text) { Write-Host "    XX  $text" -ForegroundColor Red }

function Test-Tool($name) {
    return [bool](Get-Command $name -ErrorAction SilentlyContinue)
}

function Test-PortFree([int]$port) {
    $c = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue
    return -not $c
}

function Get-PortOwner([int]$port) {
    $c = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $c) { return $null }
    $p = Get-CimInstance Win32_Process -Filter "ProcessId=$($c.OwningProcess)" -ErrorAction SilentlyContinue
    if ($p) { return "pid $($c.OwningProcess) ($($p.Name))" }
    return "pid $($c.OwningProcess)"
}

function Invoke-Native([string]$what, [scriptblock]$block) {
    # Run a native command and stop with a clear message if it fails.
    & $block
    if ($LASTEXITCODE -ne 0) { throw "$what failed (exit code $LASTEXITCODE)." }
}

function Set-EnvFileValue([string]$file, [string]$key, [string]$value) {
    # Replace or append KEY=value in a .env file. Writes UTF-8 WITHOUT a BOM (a BOM breaks dotenv).
    $text = ''
    if (Test-Path $file) { $text = [System.IO.File]::ReadAllText($file) }
    $line = "$key=$value"
    $pattern = "(?m)^$([regex]::Escape($key))=.*$"
    if ($text -match $pattern) {
        $text = [regex]::Replace($text, $pattern, { param($m) $line })
    } else {
        if ($text.Length -gt 0 -and -not $text.EndsWith("`n")) { $text += "`r`n" }
        $text += "$line`r`n"
    }
    [System.IO.File]::WriteAllText($file, $text, (New-Object System.Text.UTF8Encoding($false)))
}

function Get-EnvFileValue([string]$file, [string]$key) {
    if (-not (Test-Path $file)) { return $null }
    $m = [regex]::Match([System.IO.File]::ReadAllText($file), "(?m)^$([regex]::Escape($key))=(.*)$")
    if ($m.Success) { return $m.Groups[1].Value.Trim() }
    return $null
}

function Get-EnvPlain([string]$key, [string]$default = '') {
    # backend/.env value without surrounding quotes, or the default.
    $v = Get-EnvFileValue (Join-Path $script:BackendDir '.env') $key
    if ($v) { $v = $v.Trim("'").Trim('"') }
    if ($v) { return $v }
    return $default
}

function Initialize-MySql {
    # Make sure MySQL answers (try to start a local Windows service) and the database exists.
    $envFile = Join-Path $script:BackendDir '.env'
    if (-not (Test-Path $envFile)) { throw 'backend\.env is missing. Run scripts\setup.cmd first.' }
    if ((Get-EnvPlain 'DB_CONNECTION') -ne 'mysql') { throw 'backend\.env does not use MySQL (DB_CONNECTION). Run scripts\setup.cmd.' }
    foreach ($t in 'mysql', 'mysqladmin') { if (-not (Test-Tool $t)) { throw "$t not found. Install MySQL 8.4 and add its bin folder to PATH." } }
    $h = Get-EnvPlain 'DB_HOST' '127.0.0.1'; $p = Get-EnvPlain 'DB_PORT' '3306'
    $u = Get-EnvPlain 'DB_USERNAME' 'root'; $n = Get-EnvPlain 'DB_DATABASE' 'ielts'
    $env:MYSQL_PWD = Get-EnvPlain 'DB_PASSWORD'
    try {
        & mysqladmin --host=$h --port=$p --user=$u --connect-timeout=2 ping *> $null
        if ($LASTEXITCODE -ne 0) {
            $svc = Get-Service -Name 'MySQL*' -ErrorAction SilentlyContinue | Select-Object -First 1
            if ($svc -and $svc.Status -ne 'Running') {
                Write-Warn "MySQL is not running; trying to start the '$($svc.Name)' service"
                try { Start-Service $svc.Name -ErrorAction Stop } catch { Write-Warn 'Could not start it (an Administrator terminal may be needed).' }
                for ($i = 0; $i -lt 30; $i++) {
                    & mysqladmin --host=$h --port=$p --user=$u --connect-timeout=2 ping *> $null
                    if ($LASTEXITCODE -eq 0) { break }
                    Start-Sleep -Seconds 1
                }
            }
            if ($LASTEXITCODE -ne 0) { throw "MySQL is not reachable at ${h}:$p as $u. Start the MySQL service and check the DB_* values in backend\.env." }
        }
        Write-Ok "MySQL is running ($u@${h}:$p)"
        if ($n -notmatch '^[A-Za-z0-9_]+$') { throw "Invalid DB_DATABASE in backend\.env: $n" }
        & mysql --host=$h --port=$p --user=$u -e "CREATE DATABASE IF NOT EXISTS ``$n`` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
        if ($LASTEXITCODE -ne 0) { throw "Could not open or create database $n (check the DB_* values in backend\.env)." }
        Write-Ok "Database $n ready"
    } finally { Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue }
}

function Sync-Dependencies {
    # Install PHP / npm dependencies only when they are missing or the lockfile changed (for example after git pull).
    $marker = Join-Path $script:BackendDir 'vendor\composer\installed.json'
    $lock = Join-Path $script:BackendDir 'composer.lock'
    if (-not (Test-Path (Join-Path $script:BackendDir 'vendor\autoload.php')) -or -not (Test-Path $marker) -or
        (Get-Item $lock).LastWriteTime -gt (Get-Item $marker).LastWriteTime) {
        Write-Step 'composer install (dependencies missing or composer.lock changed)'
        Push-Location $script:BackendDir
        try { Invoke-Native 'composer install' { & composer install --no-interaction --prefer-dist } } finally { Pop-Location }
        (Get-Item $marker).LastWriteTime = Get-Date
    }
    Write-Ok 'PHP dependencies up to date'

    $marker = Join-Path $script:FrontendDir 'node_modules\.package-lock.json'
    $lock = Join-Path $script:FrontendDir 'package-lock.json'
    if (-not (Test-Path $marker) -or (Get-Item $lock).LastWriteTime -gt (Get-Item $marker).LastWriteTime) {
        Write-Step 'npm install (dependencies missing or package-lock.json changed)'
        Push-Location $script:FrontendDir
        try { Invoke-Native 'npm install' { & npm install --no-audit --no-fund } } finally { Pop-Location }
        if (Test-Path $marker) { (Get-Item $marker).LastWriteTime = Get-Date }
    }
    Write-Ok 'Frontend dependencies up to date'
}

function Update-Backend {
    # Clear stale config/route caches (they silently hide .env and route edits) and apply new migrations.
    Push-Location $script:BackendDir
    try {
        Invoke-Native 'config:clear' { & php artisan config:clear -q }
        Invoke-Native 'route:clear' { & php artisan route:clear -q }
        $out = (& php artisan migrate --no-interaction 2>&1) -join "`n"
        if ($LASTEXITCODE -ne 0) { Write-Host $out; throw 'Database migration failed (see above).' }
        if ($out -match 'Nothing to migrate') { Write-Ok 'Database schema up to date' } else { Write-Ok 'New migrations applied' }
    } finally { Pop-Location }
}
