<#
.SYNOPSIS
  First-time setup: installs dependencies, creates backend/.env, the SQLite database and demo data.

.PARAMETER AdminEmail
  Optional. Email of the admin account to create (written to backend/.env as ADMIN_EMAIL).

.PARAMETER AdminPassword
  Optional. Password of the admin account (min 10 characters). If you pass -AdminEmail without it,
  the script asks for it. It is written to backend/.env as ADMIN_PASSWORD.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
  powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -AdminEmail admin@example.test
#>
param(
    [string]$AdminEmail = '',
    [string]$AdminPassword = '',
    [switch]$SkipFrontend
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')
Update-SessionPath

try {
    Write-Step 'Checking required tools'
    $missing = @()
    foreach ($t in 'php', 'composer', 'node', 'npm') {
        if (Test-Tool $t) { Write-Ok $t } else { Write-Fail "$t not found"; $missing += $t }
    }
    if ($missing.Count -gt 0) {
        throw "Install the missing tools first: $($missing -join ', '). PHP 8.3+, Composer 2 and Node.js LTS are required (see README.md)."
    }

    $phpv = (& php -r 'echo PHP_VERSION;')
    if ([version]($phpv -replace '[^0-9.].*$', '') -lt [version]'8.3.0') {
        throw "PHP $phpv is too old. PHP 8.3 or newer is required."
    }
    Write-Ok "PHP $phpv"

    $modules = (& php -m) | ForEach-Object { $_.ToLower() }
    $needed = 'mbstring', 'openssl', 'fileinfo', 'curl', 'zip', 'pdo_sqlite', 'sqlite3', 'tokenizer', 'xml', 'ctype'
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

        $dbFile = Join-Path $BackendDir 'database\database.sqlite'
        if (-not (Test-Path $dbFile)) {
            New-Item $dbFile -ItemType File | Out-Null
            Write-Ok 'Created database/database.sqlite'
        }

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
