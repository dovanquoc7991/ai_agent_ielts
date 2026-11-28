<#
.SYNOPSIS
  First-time setup: installs dependencies, creates backend/.env, the MySQL databases and demo data.
  Needs a running MySQL 8.4 server (for example: winget install Oracle.MySQL, then start the MySQL service).

.PARAMETER AdminEmail
  Optional. Email of the admin account to create (written to backend/.env as ADMIN_EMAIL).

.PARAMETER AdminPassword
  Optional. Password of the admin account (min 10 characters). If you pass -AdminEmail without it,
  the script asks for it. It is written to backend/.env as ADMIN_PASSWORD.

.PARAMETER DbUser
  Optional. MySQL user (default: the value in backend/.env, else root). Also -DbHost, -DbPort, -DbName, -DbPassword.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
  powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -DbUser ielts_user -DbPassword secret
  powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -AdminEmail admin@example.test
#>
param(
    [string]$AdminEmail = '',
    [string]$AdminPassword = '',
    [switch]$SkipFrontend,
    [string]$DbHost = '',
    [string]$DbPort = '',
    [string]$DbName = '',
    [string]$DbUser = '',
    [string]$DbPassword = $null
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')
Update-SessionPath

try {
    Write-Step 'Checking required tools'
    $missing = @()
    foreach ($t in 'php', 'composer', 'node', 'npm', 'mysql') {
        if (Test-Tool $t) { Write-Ok $t } else { Write-Fail "$t not found"; $missing += $t }
    }
    if ($missing.Count -gt 0) {
        throw "Install the missing tools first: $($missing -join ', '). PHP 8.3+, Composer 2, Node.js LTS and MySQL 8.4 (client and server) are required (see README.md)."
    }

    $phpv = (& php -r 'echo PHP_VERSION;')
    if ([version]($phpv -replace '[^0-9.].*$', '') -lt [version]'8.3.0') {
        throw "PHP $phpv is too old. PHP 8.3 or newer is required."
    }
    Write-Ok "PHP $phpv"

    $modules = (& php -m) | ForEach-Object { $_.ToLower() }
    $needed = 'mbstring', 'openssl', 'fileinfo', 'curl', 'zip', 'pdo_mysql', 'tokenizer', 'xml', 'ctype'
    $absent = $needed | Where-Object { $modules -notcontains $_ }
    if ($absent) {
        Write-Fail "Missing PHP extensions: $($absent -join ', ')"
        $ini = (& php --ini) -join "`n"
        Write-Host "    Enable them in php.ini (remove the leading ';' from the 'extension=...' lines)." -ForegroundColor Yellow
        Write-Host "    If PHP reports 'Loaded Configuration File: (none)', copy php.ini-development to php.ini first." -ForegroundColor Yellow
        Write-Host "    php --ini says:`n$ini" -ForegroundColor DarkGray
        throw 'Fix the PHP extensions above and run this script again.'
    }
    Write-Ok 'PHP extensions'

    # ---------------- Backend ----------------
    Write-Step 'Backend: composer install'
    Push-Location $BackendDir
    try {
        Invoke-Native 'composer install' { & composer install --no-interaction --prefer-dist }

        $envFile = Join-Path $BackendDir '.env'
        if (-not (Test-Path $envFile)) {
            Copy-Item (Join-Path $BackendDir '.env.example') $envFile
            Write-Ok 'Created backend/.env from .env.example'
        } else {
            Write-Ok 'backend/.env already exists (kept)'
        }

        $key = Get-EnvFileValue $envFile 'APP_KEY'
        if (-not $key) {
            Write-Step 'Backend: generating APP_KEY'
            Invoke-Native 'key:generate' { & php artisan key:generate --no-interaction }
        } else {
            Write-Ok 'APP_KEY already set'
        }

        if ($AdminEmail) {
            if (-not $AdminPassword) {
                $sec = Read-Host -Prompt "Password for $AdminEmail (min 10 characters)" -AsSecureString
                $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
                try { $AdminPassword = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr) }
                finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
            }
            if ($AdminPassword.Length -lt 10) { throw 'Admin password must be at least 10 characters.' }
            # Single quotes keep characters such as $ literal in .env (double quotes would expand them).
            if ($AdminPassword.Contains("'")) { throw "Admin password must not contain a single quote (')." }
            Set-EnvFileValue $envFile 'ADMIN_EMAIL' $AdminEmail
            Set-EnvFileValue $envFile 'ADMIN_PASSWORD' ("'" + $AdminPassword + "'")
            Write-Ok "Admin credentials written to backend/.env ($AdminEmail)"
        }

        Write-Step 'Backend: MySQL database'
        # Existing installs that still point at SQLite are switched to MySQL; parameters override the stored values.
        $isMysql = (Get-EnvFileValue $envFile 'DB_CONNECTION') -eq 'mysql'
        $passGiven = $PSBoundParameters.ContainsKey('DbPassword')
        function Get-Cur([string]$k, [string]$def) { $v = Get-EnvFileValue $envFile $k; if ($isMysql -and $v) { $v } else { $def } }
        if (-not $isMysql -or $DbHost -or $DbPort -or $DbName -or $DbUser -or $passGiven) {
            $h = if ($DbHost) { $DbHost } else { Get-Cur 'DB_HOST' '127.0.0.1' }
            $p = if ($DbPort) { $DbPort } else { Get-Cur 'DB_PORT' '3306' }
            $n = if ($DbName) { $DbName } else { Get-Cur 'DB_DATABASE' 'ielts' }
            $u = if ($DbUser) { $DbUser } else { Get-Cur 'DB_USERNAME' 'root' }
            $pw = if ($passGiven) { [string]$DbPassword } else { ([string](Get-EnvFileValue $envFile 'DB_PASSWORD')).Trim("'") }
            if ($pw.Contains("'")) { throw "Database password must not contain a single quote (')." }
            Set-EnvFileValue $envFile 'DB_CONNECTION' 'mysql'
            Set-EnvFileValue $envFile 'DB_HOST' $h
            Set-EnvFileValue $envFile 'DB_PORT' $p
            Set-EnvFileValue $envFile 'DB_DATABASE' $n
            Set-EnvFileValue $envFile 'DB_USERNAME' $u
            Set-EnvFileValue $envFile 'DB_PASSWORD' ("'" + $pw + "'")
            Write-Ok "backend/.env now uses MySQL ($u@${h}:$p/$n)"
        }
        $h = Get-EnvFileValue $envFile 'DB_HOST'; if (-not $h) { $h = '127.0.0.1' }
        $p = Get-EnvFileValue $envFile 'DB_PORT'; if (-not $p) { $p = '3306' }
        $n = Get-EnvFileValue $envFile 'DB_DATABASE'; if (-not $n) { $n = 'ielts' }
        $u = Get-EnvFileValue $envFile 'DB_USERNAME'; if (-not $u) { $u = 'root' }
        $pw = ([string](Get-EnvFileValue $envFile 'DB_PASSWORD')).Trim("'")
        # MYSQL_PWD keeps the password out of the process list.
        $env:MYSQL_PWD = $pw
        try {
            & mysqladmin --host=$h --port=$p --user=$u ping *> $null
            if ($LASTEXITCODE -ne 0) { throw "Cannot reach MySQL at ${h}:$p as $u. Start the MySQL service or pass -DbUser/-DbPassword." }
            foreach ($d in @($n, 'ielts_testing')) {
                if ($d -notmatch '^[A-Za-z0-9_]+$') { throw "Invalid database name: $d" }
                & mysql --host=$h --port=$p --user=$u -e "CREATE DATABASE IF NOT EXISTS ``$d`` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
                if ($LASTEXITCODE -ne 0) { throw "Could not create database $d (does $u have CREATE privileges?)" }
                Write-Ok "Database $d ready"
            }
        } finally { Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue }

        Write-Step 'Backend: migrate and seed (forward only, existing data is kept)'
        Invoke-Native 'migrate' { & php artisan migrate --no-interaction }
        Invoke-Native 'db:seed' { & php artisan db:seed --no-interaction }

        Write-Step 'Backend: storage link'
        $link = Join-Path $BackendDir 'public\storage'
        if (Test-Path $link) {
            Write-Ok 'public/storage already linked'
        } else {
            & php artisan storage:link --no-interaction
            if ($LASTEXITCODE -ne 0) {
                Write-Warn 'storage:link failed (Windows may need Developer Mode or an Administrator terminal). Uploaded logos will not display until it is created.'
            }
        }
    } finally {
        Pop-Location
    }

    # ---------------- Frontend ----------------
    if (-not $SkipFrontend) {
        Write-Step 'Frontend: npm install'
        Push-Location $FrontendDir
        try { Invoke-Native 'npm install' { & npm install --no-audit --no-fund } }
        finally { Pop-Location }
    }

    Write-Host "`nSetup finished." -ForegroundColor Green
    Write-Host 'Next: run scripts\start.cmd (or: powershell -ExecutionPolicy Bypass -File scripts\start.ps1)' -ForegroundColor Green
    if (-not (Get-EnvFileValue (Join-Path $BackendDir '.env') 'ADMIN_EMAIL')) {
        Write-Host 'No admin account yet. Re-run with -AdminEmail you@example.com to create one (needed for /admin).' -ForegroundColor Yellow
    }
}
catch {
    Write-Host "`nSetup stopped: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
