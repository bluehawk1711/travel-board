param(
    [string]$PostgresBin = "C:/Program Files/PostgreSQL/18/bin",
    [int]$Port = 55432,
    [switch]$StartOnly
)

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$data = Join-Path $root 'tmp/outscout-local-postgres'
$passwordFile = Join-Path $root 'tmp/outscout-local-postgres-password'
$logFile = Join-Path $root 'tmp/outscout-local-postgres.log'
$role = 'outscout_dev'
$bindAddress = '127.0.0.1'

$tools = if ($StartOnly) { @('pg_ctl.exe') } else { @('pg_ctl.exe', 'initdb.exe', 'psql.exe') }
foreach ($tool in $tools) {
    if (-not (Test-Path -LiteralPath (Join-Path $PostgresBin $tool))) {
        throw "PostgreSQL tool missing. Set -PostgresBin to its bin directory."
    }
}

if (-not (Test-Path -LiteralPath (Join-Path $data 'PG_VERSION'))) {
    if ($StartOnly) { throw 'Local database is not initialized. Run scripts/setup-local-postgres.ps1 once to set it up.' }
    if (Test-Path -LiteralPath $data) { throw "Development database directory already exists but has no PG_VERSION." }
    New-Item -ItemType Directory -Force (Split-Path $data -Parent) | Out-Null
    $bytes = New-Object byte[] 24
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes)
    $rng.Dispose()
    [IO.File]::WriteAllText($passwordFile, [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant())
    & "$PostgresBin/initdb.exe" -D $data -U $role --auth=scram-sha-256 --pwfile=$passwordFile --encoding=UTF8 --locale=C
    if ($LASTEXITCODE -ne 0) { throw 'Could not initialize the local PostgreSQL cluster.' }
}

& "$PostgresBin/pg_ctl.exe" status -D $data | Out-Null
if ($LASTEXITCODE -ne 0) {
    & "$PostgresBin/pg_ctl.exe" start -D $data -l $logFile -o "-p $Port -h $bindAddress"
    if ($LASTEXITCODE -ne 0) { throw 'Could not start the local PostgreSQL cluster.' }
}

if ($StartOnly) {
    Write-Host "Local PostgreSQL is running on port $Port. Existing databases and configuration are preserved."
    return
}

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
