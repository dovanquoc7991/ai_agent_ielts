# Shared helpers for setup.ps1 / start.ps1 / stop.ps1 (dot-sourced, not run directly).

$script:ProjectRoot = Split-Path -Parent $PSScriptRoot
$script:BackendDir = Join-Path $script:ProjectRoot 'backend'
$script:FrontendDir = Join-Path $script:ProjectRoot 'frontend'
$script:PidFile = Join-Path $env:TEMP 'ielts-dev-pids.json'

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
