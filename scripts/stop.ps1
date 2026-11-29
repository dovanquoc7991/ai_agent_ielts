<#
.SYNOPSIS
  Stops the servers started by start.ps1. Only touches processes started by that script, or processes
  listening on the given ports whose command line belongs to THIS project folder. Other projects are left alone.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\stop.ps1
  powershell -ExecutionPolicy Bypass -File scripts\stop.ps1 -ApiPort 8010 -WebPort 5180
#>
param(
    [int]$ApiPort = 8000,
    [int]$WebPort = 5173
)

$ErrorActionPreference = 'Continue'
. (Join-Path $PSScriptRoot 'common.ps1')
Update-SessionPath

function Stop-Tree([int]$processId) {
    if (Get-Process -Id $processId -ErrorAction SilentlyContinue) {
        & taskkill /PID $processId /T /F 2>&1 | Out-Null
        return $true
    }
    return $false
}

Write-Step 'Stopping the dev servers of this project'
$stopped = 0

# 1) Windows opened by start.ps1 (taskkill /T also closes the child servers).
foreach ($file in $PidFile, $LegacyPidFile) {
    if (-not (Test-Path $file)) { continue }
    try {
        $ids = @(Get-Content $file -Raw | ConvertFrom-Json)
        foreach ($id in $ids) {
            if (Stop-Tree ([int]$id)) { $stopped++; Write-Ok "Stopped window (pid $id)" }
        }
    } catch { }
    Remove-Item $file -Force -ErrorAction SilentlyContinue
}

# 2) Leftover listeners on the ports, but ONLY if the command line points into this project.
foreach ($port in $ApiPort, $WebPort) {
    $conns = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue
    foreach ($c in $conns) {
        $p = Get-CimInstance Win32_Process -Filter "ProcessId=$($c.OwningProcess)" -ErrorAction SilentlyContinue
        if ($p -and $p.CommandLine -and $p.CommandLine.IndexOf($ProjectRoot, [StringComparison]::OrdinalIgnoreCase) -ge 0) {
            if (Stop-Tree ([int]$c.OwningProcess)) { $stopped++; Write-Ok "Stopped $($p.Name) on port $port" }
        } elseif ($p) {
            Write-Warn "Port $port is used by another program ($($p.Name), pid $($c.OwningProcess)); left running."
        }
    }
}

Start-Sleep -Seconds 1
foreach ($port in $ApiPort, $WebPort) {
    if (Test-PortFree $port) { Write-Ok "Port $port is free" } else { Write-Warn "Port $port is still in use ($(Get-PortOwner $port))" }
}
if ($stopped -eq 0) { Write-Host 'Nothing of this project was running.' -ForegroundColor Gray }
