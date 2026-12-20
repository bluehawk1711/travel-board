# Repository-local PostgreSQL cluster. This does not manage Windows services.
[CmdletBinding()]
param(
    [string]$PostgresBin = "C:/Program Files/PostgreSQL/18/bin",
    [ValidateRange(1, 65535)]
    [int]$Port = 55432,
    [switch]$StartOnly,
    [ValidateRange(1, 600)]
    [int]$StartupTimeout = 30
)

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$data = Join-Path $root 'tmp/outscout-local-postgres'
$passwordFile = Join-Path $root 'tmp/outscout-local-postgres-password'
$logFile = Join-Path $root 'tmp/outscout-local-postgres.log'
$role = 'outscout_dev'
$bindAddress = '127.0.0.1'

$tools = @('pg_ctl.exe', 'pg_isready.exe')
if (!$StartOnly) { $tools += @('initdb.exe', 'psql.exe') }
foreach ($tool in $tools) {
    if (!(Test-Path -LiteralPath (Join-Path $PostgresBin $tool) -PathType Leaf)) {
        throw "PostgreSQL tool missing: $tool. Set -PostgresBin to its bin directory."
    }
}

$pgCtl = Join-Path $PostgresBin 'pg_ctl.exe'
$pgReady = Join-Path $PostgresBin 'pg_isready.exe'

if (!(Test-Path -LiteralPath (Join-Path $data 'PG_VERSION'))) {
    if ($StartOnly) { throw 'Local database is not initialized. Run scripts/setup-local-postgres.ps1 once to set it up.' }
    if (Test-Path -LiteralPath $data) { throw "Development database directory already exists but has no PG_VERSION." }
    New-Item -ItemType Directory -Force (Split-Path $data -Parent) | Out-Null
    $bytes = New-Object byte[] 24
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $rng.GetBytes($bytes)
    } finally {
        $rng.Dispose()
    }
    [IO.File]::WriteAllText($passwordFile, [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant())
    & "$PostgresBin/initdb.exe" -D $data -U $role --auth=scram-sha-256 --pwfile=$passwordFile --encoding=UTF8 --locale=C
    if ($LASTEXITCODE -ne 0) { throw 'Could not initialize the local PostgreSQL cluster.' }
}

function Show-StartupLog {
    if (Test-Path -LiteralPath $logFile -PathType Leaf) {
        Write-Host "Recent PostgreSQL log entries ($logFile):" -ForegroundColor Yellow
        Get-Content -LiteralPath $logFile -Tail 25 | ForEach-Object { Write-Host $_ }
    }
}

# Check THIS data directory, not every pg_ctl.exe process on the PC.
& $pgCtl status -D $data | Out-Null
$clusterStatus = $LASTEXITCODE
if ($clusterStatus -ne 0 -and $clusterStatus -ne 3) {
    throw "Could not inspect the project PostgreSQL cluster (pg_ctl exit $clusterStatus). Data directory: $data"
}

& $pgReady -h $bindAddress -p $Port -t 1 -q
$readyStatus = $LASTEXITCODE
if ($readyStatus -ne 0 -and $readyStatus -ne 1 -and $readyStatus -ne 2) {
    throw "pg_isready failed on ${bindAddress}:$Port (exit $readyStatus)."
}

if ($clusterStatus -eq 0) {
    # PostgreSQL's lock file records its current PID, data path, start time and port.
    # Read it only; never remove or alter it, even if it looks stale.
    $pidPath = Join-Path $data 'postmaster.pid'
    if (Test-Path -LiteralPath $pidPath -PathType Leaf) {
        $pidLines = @(Get-Content -LiteralPath $pidPath -TotalCount 4)
        if ($pidLines.Count -ge 4 -and $pidLines[3] -match '^\d+$') {
            $actualPort = [int]$pidLines[3]
            if ($actualPort -ne $Port) {
                throw "The project cluster is already running on port $actualPort, not $Port. Check whether a Windows service started this data directory with different options."
            }
        }
        $postmasterId = 0
        if ($pidLines.Count -gt 0 -and [int]::TryParse($pidLines[0], [ref]$postmasterId) -and $postmasterId -gt 0) {
            $owner = Get-Process -Id $postmasterId -ErrorAction SilentlyContinue
            if ($owner -and $owner.ProcessName -ne 'postgres') {
                throw "The project's postmaster.pid points to $($owner.ProcessName) (PID $postmasterId), not PostgreSQL. Inspect the stale lock and server logs manually."
            }
        }
    }

    if ($readyStatus -eq 0) {
        Write-Host "[DB] Project PostgreSQL is already running on port $Port. Skipping startup." -ForegroundColor Green
    } else {
        Write-Host "[DB] Project PostgreSQL has a running process; waiting for port $Port." -ForegroundColor Cyan
    }
} else {
    # A Windows PostgreSQL service on 5432 is independent. Only a listener on
    # our chosen port is a potential conflict. Never kill or stop it here.
    $listeners = [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
    $portOccupied = @($listeners | Where-Object { $_.Port -eq $Port }).Count -gt 0
    if ($readyStatus -ne 2 -or $portOccupied) {
        throw "Port $Port is already in use, but the project cluster is not running. Identify the port owner before starting another PostgreSQL instance."
    }

    Write-Host "[DB] Starting project PostgreSQL on port $Port..." -ForegroundColor Cyan

    # PostgreSQL performs its own lock/PID validation. Never remove PID files.
    # -W avoids pg_ctl's built-in wait; the bounded readiness loop below handles it.
    & $pgCtl start -D $data -l $logFile -o "-p $Port -h $bindAddress" -W
    if ($LASTEXITCODE -ne 0) {
        Show-StartupLog
        throw "Could not launch the project PostgreSQL cluster. See $logFile."
    }
}

$deadline = (Get-Date).AddSeconds($StartupTimeout)
while ($readyStatus -ne 0 -and (Get-Date) -lt $deadline) {
    Start-Sleep -Milliseconds 500
    & $pgReady -h $bindAddress -p $Port -t 1 -q
    $readyStatus = $LASTEXITCODE
    if ($readyStatus -ne 0 -and $readyStatus -ne 1 -and $readyStatus -ne 2) {
        throw "pg_isready failed on ${bindAddress}:$Port (exit $readyStatus)."
    }
}

if ($readyStatus -ne 0) {
    Show-StartupLog
    throw "Project PostgreSQL did not accept connections on port $Port within the startup timeout. Check its log and port owner. No data or PID files were removed."
}

# Confirm that the intended cluster, not just an unrelated server on the port,
# is running. The launcher also verifies the application's SQL credentials.
& $pgCtl status -D $data | Out-Null
if ($LASTEXITCODE -ne 0) {
    throw "PostgreSQL responded on port $Port, but the project data directory is not running."
}

if ($StartOnly) {
    Write-Host "[DB] Local PostgreSQL is ready on port $Port. Existing databases and configuration are preserved." -ForegroundColor Green
    return
}

# Full initialization is opt-in. Preserve the original database and env setup.
$password = [IO.File]::ReadAllText($passwordFile).Trim()
$priorPassword = $env:PGPASSWORD
$env:PGPASSWORD = $password
try {
    foreach ($database in @('outscout_app', 'outscout_places')) {
        $exists = & "$PostgresBin/psql.exe" -h $bindAddress -p $Port -U $role -w -d postgres -Atc "SELECT 1 FROM pg_database WHERE datname = '$database'"
        if ($LASTEXITCODE -ne 0) { throw 'Could not connect to the local PostgreSQL cluster.' }
        if ($exists -ne '1') {
            & "$PostgresBin/psql.exe" -h $bindAddress -p $Port -U $role -w -d postgres -c "CREATE DATABASE $database"
            if ($LASTEXITCODE -ne 0) { throw "Could not create development database $database." }
        }
        & "$PostgresBin/psql.exe" -h $bindAddress -p $Port -U $role -w -d $database -c 'CREATE EXTENSION IF NOT EXISTS pg_trgm' | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "Could not enable pg_trgm in $database." }
    }
} finally {
    $env:PGPASSWORD = $priorPassword
}

$base = "postgresql://${role}:${password}@${bindAddress}:${Port}"
$settings = @{
    'backend/.env.local' = "DATABASE_URL=$base/outscout_app`nPLACES_API_URL=http://127.0.0.1:4001`nPLACES_API_INTERNAL_KEY=$password`nRESEND_API_KEY=`nWEATHER_API_URL=https://api.open-meteo.com/v1/forecast`n"
    'places-api/.env' = "PORT=4001`nPLACES_DATABASE_URL=$base/outscout_places`nPLACES_API_INTERNAL_KEY=$password`n"
}
foreach ($relative in $settings.Keys) {
    $file = Join-Path $root $relative
    if (Test-Path -LiteralPath $file) {
        Write-Host "Using existing $relative."
    } else {
        [IO.File]::WriteAllText($file, $settings[$relative])
        Write-Host "Set up $relative."
    }
}
