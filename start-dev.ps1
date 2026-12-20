# Outscout dev launcher - Windows PowerShell 5.1+
# Place this file and start-dev.bat in the repository root.
# Normal startup waits only for PostgreSQL; all app servers start asynchronously.

[CmdletBinding()]
param(
    [switch]$Install,
    [switch]$Check,
    [switch]$NoPlaces,
    [switch]$NoMobile,
    [switch]$Tunnel,
    [switch]$NoTunnel,
    [string]$PostgresBin = "C:/Program Files/PostgreSQL/18/bin",
    [ValidateRange(1, 600)]
    [int]$DatabaseTimeout = 60
)

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
Set-Location -LiteralPath $root

function Get-ConfiguredTunnel {
    # Resolve the effective Expo URL using the same dotenv precedence as before.
    $js = @'
const { existsSync, readFileSync } = require('node:fs');
const { parseEnv } = require('node:util');
const files = ['.env', '.env.development', '.env.local', '.env.development.local'];
const settings = Object.assign({}, ...files.map(f => 'mobile/' + f)
    .filter(existsSync).map(f => parseEnv(readFileSync(f, 'utf8'))));
try {
    const url = new URL(process.env.EXPO_PUBLIC_API_URL ?? settings.EXPO_PUBLIC_API_URL ?? '');
    if (url.protocol === 'https:' && !url.port && !url.username && !url.password
        && url.pathname === '/' && !url.search && !url.hash
        && /^[a-z0-9-]+\.ngrok(?:-free)?\.(?:app|dev|io)$/.test(url.hostname)) {
        console.log(url.origin);
    }
} catch {}
'@
    $origin = $js | node -
    if ($LASTEXITCODE -ne 0) {
        Write-Warning "Could not read the Expo tunnel URL. Check mobile/.env."
        return
    }
    return $origin
}

function Ensure-Database {
    $helper = Join-Path $root "backend/scripts/dev-database.cjs"
    $setup = Join-Path $root "scripts/setup-local-postgres.ps1"

    if (!(Test-Path -LiteralPath $helper -PathType Leaf)) {
        throw "Missing backend/scripts/dev-database.cjs"
    }

    Write-Host "[DB] Resolving PostgreSQL configuration..." -ForegroundColor Cyan
    $inspection = & node $helper inspect
    if ($LASTEXITCODE -ne 0) {
        throw "Could not resolve DATABASE_URL. Check backend/.env.local and backend/.env."
    }
    $database = ($inspection -join "`n") | ConvertFrom-Json

    if ($database.managedLocal) {
        if (!(Test-Path -LiteralPath $setup -PathType Leaf)) {
            throw "Missing scripts/setup-local-postgres.ps1"
        }

        if ($Check) {
            Write-Host "[DB] Would start the managed local PostgreSQL cluster on port 55432."
        } else {
            Write-Host "[DB] Starting PostgreSQL if needed..." -ForegroundColor Cyan
            $global:LASTEXITCODE = 0
            & $setup -StartOnly -PostgresBin $PostgresBin
            if ($LASTEXITCODE -ne 0) {
                throw "Local PostgreSQL startup failed. Check the database setup script."
            }
        }
    } else {
        Write-Host "[DB] Using the PostgreSQL instance configured in DATABASE_URL."
    }

    if ($Check) {
        Write-Host "[DB] Would verify a real SQL connection before launching servers."
        return
    }

    # This is the only readiness wait in normal startup.
    $deadline = (Get-Date).AddSeconds($DatabaseTimeout)
    do {
        & node $helper
        if ($LASTEXITCODE -eq 0) {
            Write-Host "[DB] PostgreSQL is ready." -ForegroundColor Green
            return
        }

        if ((Get-Date) -lt $deadline) {
            Start-Sleep -Seconds 1
        }
    } while ((Get-Date) -lt $deadline)

    throw "PostgreSQL did not become ready. Check DATABASE_URL and PostgreSQL logs. No data was reset or migrated."
}

function Start-Window([string]$name, [string]$command) {
    # No -Wait: each cmd window runs independently and keeps its own logs.
    Start-Process -FilePath "cmd.exe" -WorkingDirectory $root `
        -ArgumentList @("/d", "/k", "title Outscout $name && $command")
    Write-Host "[STARTED] $name" -ForegroundColor Green
}

try {
    foreach ($command in @("node", "pnpm")) {
        if (!(Get-Command $command -ErrorAction SilentlyContinue)) {
            throw "$command is not on PATH."
        }
    }
    if ($Tunnel -and $NoTunnel) {
        throw "Use either -Tunnel or -NoTunnel, not both."
    }

    $services = @(
        @{ Name = "API";    Dir = "backend";    Port = 4000; Command = "pnpm --dir backend start:dev" }
        @{ Name = "Places"; Dir = "places-api"; Port = 4001; Command = "pnpm --dir places-api dev" }
        @{ Name = "Web";    Dir = "web";        Port = 3000; Command = "pnpm --dir web dev" }
        @{ Name = "Expo";   Dir = "mobile";     Port = 8081; Command = "pnpm --dir mobile start" }
    ) | Where-Object {
        !($NoPlaces -and $_.Name -eq "Places") -and
        !($NoMobile -and $_.Name -eq "Expo")
    }

    foreach ($service in $services) {
        if (!(Test-Path -LiteralPath (Join-Path $root $service.Dir) -PathType Container)) {
            throw "Missing project directory: $($service.Dir). Run from the repository root."
        }
    }

    $envFiles = @("backend/.env", "web/.env.local")
    if (!$NoPlaces) { $envFiles += "places-api/.env" }
    if (!$NoMobile) { $envFiles += "mobile/.env" }
    foreach ($file in $envFiles) {
        if (!(Test-Path -LiteralPath (Join-Path $root $file) -PathType Leaf)) {
            Write-Warning "Missing $file. Make sure the app has its environment variables configured."
        }
    }

    $tunnelOrigin = $null
    if (!$NoTunnel -and (!$NoMobile -or $Tunnel)) {
        $tunnelOrigin = Get-ConfiguredTunnel
    }
    $startTunnel = !$NoTunnel -and ($Tunnel -or [bool]$tunnelOrigin)
    $ngrok = $null
    if ($startTunnel) {
        $ngrok = Get-Command ngrok.exe -ErrorAction SilentlyContinue
        if (!$ngrok) {
            Write-Warning "ngrok.exe not found. Local servers will still start."
        }
    }

    # Installs are never run automatically; -Install is an explicit opt-in.
    if ($Install) {
        foreach ($service in $services) {
            Write-Host "[INSTALL] $($service.Dir)"
            if (!$Check) {
                & pnpm --dir $service.Dir install --frozen-lockfile
                if ($LASTEXITCODE -ne 0) {
                    throw "Dependency installation failed in $($service.Dir)."
                }
            }
        }
    }

    Ensure-Database

    # Snapshot listening ports once; no per-app HTTP checks or retries.
    try {
        $listening = @(
            [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() |
                ForEach-Object { $_.Port }
        )
    } catch {
        $listening = @()
        Write-Warning "Could not inspect local ports. Check the server windows for conflicts."
    }

    if ($Check) {
        foreach ($service in $services) {
            $state = if ($listening -contains $service.Port) { "port busy" } else { "would start" }
            Write-Host "[CHECK] $($service.Name): $state - $($service.Command)"
        }
        if ($startTunnel) {
            Write-Host "[CHECK] Would launch ngrok if available."
        }
        Write-Host "Check complete. Nothing was launched."
        exit 0
    }

    # Launch everything back-to-back. Do not wait for compilation or HTTP.
    $launchFailed = $false
    foreach ($service in $services) {
        if ($listening -contains $service.Port) {
            Write-Warning "$($service.Name): port $($service.Port) is already in use; skipping duplicate launch."
            continue
        }

        try {
            Start-Window $service.Name $service.Command
        } catch {
            Write-Warning "Could not launch $($service.Name): $($_.Exception.Message)"
            $launchFailed = $true
        }
    }

    # A known ngrok hostname already exists in Expo's environment configuration.
    # Do not block Expo while ngrok connects. An assigned URL is shown in ngrok.
    if ($startTunnel -and $ngrok) {
        if (Get-Process -Name "ngrok" -ErrorAction SilentlyContinue) {
            Write-Warning "ngrok is already running. Check that it forwards to port 4000."
        } else {
            $ngrokCommand = "ngrok.exe http http://127.0.0.1:4000"
            if ($tunnelOrigin) {
                $ngrokCommand += " --url=$tunnelOrigin"
            }
            try {
                Start-Window "Tunnel" $ngrokCommand
            } catch {
                Write-Warning "Could not launch ngrok: $($_.Exception.Message)"
                $launchFailed = $true
            }
        }
        if (!$tunnelOrigin -and !$NoMobile) {
            Write-Warning "For a newly assigned ngrok URL, set EXPO_PUBLIC_API_URL in mobile/.env.local and restart Metro."
        }
    }

    Write-Host ""
    Write-Host "Launch complete. Servers may still be compiling." -ForegroundColor Cyan
    foreach ($service in $services) {
        Write-Host ("  {0,-8} http://localhost:{1}" -f $service.Name, $service.Port)
    }
    Write-Host "Close a server window to stop that server."
    if ($launchFailed) { exit 1 }
    exit 0
} catch {
    Write-Host "[ERROR] $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
