# Starts every Outcasts dev server in its own window, in one command:
#
#   Web      http://localhost:3000   (Next.js)
#   API      http://localhost:4000   (NestJS + Socket.IO, watch mode)
#   Places   http://localhost:4001   (Fastify catalog, optional)
#   Expo     http://localhost:8081   (Metro bundler; press "a" for Android)
#
# Usage (preferred): start-dev.bat
# Usage (PowerShell): powershell -NoProfile -ExecutionPolicy Bypass -File .\start-dev.ps1
#
# Common flags:
#   -Install    run `pnpm install` in every app first
#   -Check      only validate the setup and print the plan (starts nothing)
#   -NoPlaces   skip the Places catalog service
#   -NoMobile   skip the Expo/Metro window
#   -Tunnel     expose the API through ngrok even without an Expo ngrok URL
#   -NoTunnel   keep the API local even when Expo has an ngrok URL configured
#   -PostgresBin override the installed PostgreSQL bin directory
#
# Keep this file plain ASCII: Windows PowerShell reads .ps1 as ANSI unless it
# has a BOM, so typographic characters would break parsing.
#
# Each server runs in its own window so its logs stay readable; close a window
# to stop that server.
param(
    [switch]$Install,
    [switch]$Check,
    [switch]$NoPlaces,
    [switch]$NoMobile,
    [switch]$Tunnel,
    [switch]$NoTunnel,
    [string]$PostgresBin = "C:/Program Files/PostgreSQL/18/bin"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

function Write-Step([string]$message) {
    Write-Host ""
    Write-Host "== $message" -ForegroundColor Cyan
}

function Test-Command([string]$name) {
    return [bool](Get-Command $name -ErrorAction SilentlyContinue)
}

function Test-PortInUse([int]$port) {
    try {
        $connections = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction Stop
        return [bool]$connections
    } catch {
        return $false
    }
}

function Wait-ForHttp([string]$url, [int]$seconds = 90, [string]$expectedBody = "") {
    $deadline = (Get-Date).AddSeconds($seconds)
    while ((Get-Date) -lt $deadline) {
        try {
            $response = Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 3 -ErrorAction Stop -Headers @{
                "ngrok-skip-browser-warning" = "1"
            }
            if ($response.StatusCode -eq 200 -and (!$expectedBody -or $response.Content.Trim() -eq $expectedBody)) {
                return $true
            }
        } catch {
            # Server not up yet.
        }
        Start-Sleep -Seconds 2
    }
    return $false
}

function Get-ExpoTunnelOrigin {
    $script = @'
const { existsSync, readFileSync } = require('node:fs');
const { parseEnv } = require('node:util');
const name = 'EXPO_PUBLIC_API_URL';
const files = ['.env', '.env.development', '.env.local', '.env.development.local'];
const settings = Object.assign({}, ...files.map(file => 'mobile/' + file)
  .filter(existsSync).map(file => parseEnv(readFileSync(file, 'utf8'))));
const url = URL.parse(process.env[name] ?? settings[name] ?? '');
if (url?.protocol === 'https:' && !url.port && !url.username && !url.password
    && url.pathname === '/' && !url.search && !url.hash
    && /^[a-z0-9-]+\.ngrok(?:-free)?\.(?:app|dev|io)$/.test(url.hostname)) {
  console.log(url.origin);
}
'@
    $script | node -
}

function Start-ApiTunnel([string]$origin) {
    if ($origin -and (Wait-ForHttp "$origin/health" 3 "Hello World!")) { return $origin }

    $tunnelArgs = @("http", "http://127.0.0.1:4000", "--log=stdout")
    if ($origin) { $tunnelArgs += "--url=$origin" }
    $logs = Join-Path $root "tmp"
    New-Item -ItemType Directory -Path $logs -Force | Out-Null
    $agent = Start-Process -FilePath (Get-Command ngrok.exe).Source -ArgumentList $tunnelArgs `
        -WorkingDirectory $root -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput (Join-Path $logs "ngrok.out.log") `
        -RedirectStandardError (Join-Path $logs "ngrok.err.log")

    if (!$origin) {
        $deadline = (Get-Date).AddSeconds(15)
        while (!$origin -and !$agent.HasExited -and (Get-Date) -lt $deadline) {
            try {
                $tunnels = Invoke-RestMethod -Uri "http://127.0.0.1:4040/api/tunnels" -TimeoutSec 2
                $origin = $tunnels.tunnels | Where-Object {
                    $_.public_url -like "https://*" -and $_.config.addr -eq "http://127.0.0.1:4000"
                } | Select-Object -First 1 -ExpandProperty public_url
            } catch {
                # The local ngrok inspector starts with the agent.
            }
            if (!$origin) { Start-Sleep -Seconds 1 }
        }
    }

    if ($origin -and !$agent.HasExited -and (Wait-ForHttp "$origin/health" 30 "Hello World!")) {
        return $origin
    }
    Write-Warning "ngrok did not reach the Outscout API. Check tmp/ngrok.out.log and tmp/ngrok.err.log."
}

function Start-Server([string]$title, [string]$pnpmArgs) {
    if ($Check) {
        Write-Host ("   would start: pnpm {0}" -f $pnpmArgs)
        return
    }
    $command = "title $title && pnpm $pnpmArgs"
    Start-Process -FilePath "cmd.exe" -ArgumentList "/k", $command -WorkingDirectory $root -WindowStyle Normal
    Write-Host ("   started: pnpm {0}" -f $pnpmArgs)
}

function Ensure-DevelopmentDatabase {
    Write-Step "Checking the API database"
    $inspection = & node (Join-Path $root "backend/scripts/dev-database.cjs") inspect
    if ($LASTEXITCODE -ne 0) { throw "Could not resolve the API database. Check backend/.env.local and backend/.env." }
    $database = $inspection | ConvertFrom-Json
    if ($Check) {
        if ($database.managedLocal) {
            Write-Host "   would start the existing local PostgreSQL cluster on port 55432 before the API"
        }
        Write-Host "   would verify a SQL connection before starting servers"
        return
    }
    if ($database.managedLocal) {
        & (Join-Path $root "scripts/setup-local-postgres.ps1") -StartOnly -PostgresBin $PostgresBin
    }
    & node (Join-Path $root "backend/scripts/dev-database.cjs")
    if ($LASTEXITCODE -ne 0) {
        throw "API database is unavailable. Fix its connection before starting servers. No database was reset or migrated."
    }
}

# --- Preflight -------------------------------------------------
Write-Step "Checking the toolchain"
if (-not (Test-Command "pnpm")) {
    Write-Host "pnpm is not on PATH. Install it with: npm install -g pnpm" -ForegroundColor Red
    exit 1
}
Write-Host ("   pnpm " + (pnpm --version))
if (-not (Test-Command "node")) {
    Write-Host "node is not on PATH. Install Node 24+ (the Capacitor CLI needs it)." -ForegroundColor Red
    exit 1
}
Write-Host ("   node " + (node --version))

$tunnelOrigin = $null
if (!$NoTunnel -and (!$NoMobile -or $Tunnel)) {
    $tunnelOrigin = Get-ExpoTunnelOrigin
}
$startTunnel = !$NoTunnel -and ($Tunnel -or [bool]$tunnelOrigin)
$ngrokAvailable = $startTunnel -and (Test-Command "ngrok.exe")
if ($startTunnel) {
    $requestedOrigin = if ($tunnelOrigin) { $tunnelOrigin } else { "account default" }
    Write-Host "   ngrok API tunnel: $requestedOrigin"
    if (!$ngrokAvailable) { Write-Warning "ngrok.exe is missing. The local services can still start." }
}

Write-Step "Checking environment files"
$envFiles = @(
    @{ Path = "backend\.env"; Required = $true; Hint = "copy backend\.env.example and fill DATABASE_URL, UPSTASH_*, JWT_*" },
    @{ Path = "web\.env.local"; Required = $true; Hint = "set NEXT_PUBLIC_API_URL=http://localhost:4000" }
)
if (-not $NoPlaces) {
    $envFiles += @{ Path = "places-api\.env"; Required = $false; Hint = "copy places-api\.env.example; without it /places/catalog returns 503" }
}
if (-not $NoMobile) {
    $envFiles += @{ Path = "mobile\.env"; Required = $false; Hint = "copy mobile\.env.example and set EXPO_PUBLIC_API_URL" }
}

$missingRequired = $false
foreach ($file in $envFiles) {
    if (Test-Path (Join-Path $root $file.Path)) {
        Write-Host ("   ok       " + $file.Path) -ForegroundColor Green
    } elseif ($file.Required) {
        Write-Host ("   MISSING  " + $file.Path + " - " + $file.Hint) -ForegroundColor Red
        $missingRequired = $true
    } else {
        Write-Host ("   optional " + $file.Path + " - " + $file.Hint) -ForegroundColor Yellow
    }
}
if ($missingRequired -and -not $Check) {
    Write-Host "Create the missing files above, then run this again." -ForegroundColor Red
    exit 1
}

Write-Step "Checking ports"
$services = @(
    @{ Name = "API"; Port = 4000; Args = "--dir backend start:dev"; Skip = $false },
    @{ Name = "Places"; Port = 4001; Args = "--dir places-api dev"; Skip = $NoPlaces },
    @{ Name = "Web"; Port = 3000; Args = "--dir web dev"; Skip = $false },
    @{ Name = "Expo"; Port = 8081; Args = "--dir mobile start"; Skip = $NoMobile }
)

foreach ($service in $services) {
    if ($service.Skip) { continue }
    if (Test-PortInUse $service.Port) {
        Write-Host ("   port {0} busy - {1} may already be running" -f $service.Port, $service.Name) -ForegroundColor Yellow
    } else {
        Write-Host ("   port {0} free - {1}" -f $service.Port, $service.Name) -ForegroundColor Green
    }
}

if ($Install) {
    Write-Step "Installing dependencies"
    foreach ($dir in @("backend", "web", "mobile", "places-api")) {
        if (-not (Test-Path (Join-Path $root $dir))) { continue }
        Write-Host ("   pnpm install --dir " + $dir)
        if (-not $Check) {
            & pnpm --dir $dir install --frozen-lockfile
            if ($LASTEXITCODE -ne 0) {
                Write-Host ("Dependency install failed in " + $dir) -ForegroundColor Red
                exit 1
            }
        }
    }
}

# --- Database must be available before API liveness is considered useful. ---
Ensure-DevelopmentDatabase

# --- Launch ----------------------------------------------------
Write-Step "Starting servers"
foreach ($service in $services) {
    if ($service.Name -eq "Expo") {
        if ($Check -and !$service.Skip) { Start-Server "Outcasts Expo (after tunnel)" $service.Args }
        continue
    }
    if ($service.Skip) {
        Write-Host ("   skipped: " + $service.Name)
        continue
    }
    if (!$Check -and (Test-PortInUse $service.Port)) {
        Write-Host ("   using existing listener: " + $service.Name + " on port " + $service.Port)
        continue
    }
    Start-Server ("Outcasts " + $service.Name) $service.Args
}

if ($Check) {
    Write-Step "Check complete"
    Write-Host "   The plan above is startable; nothing was launched."
    exit 0
}

Write-Step "Waiting for the API and web app"
$apiReady = Wait-ForHttp "http://localhost:4000/health" 120
$activeTunnel = $null
if ($startTunnel -and $ngrokAvailable) {
    if ($apiReady -and (Wait-ForHttp "http://127.0.0.1:4000/health" 3 "Hello World!")) {
        $activeTunnel = Start-ApiTunnel $tunnelOrigin
    } else {
        Write-Warning "ngrok was skipped because the local Outscout API on port 4000 did not answer."
    }
}
$placesReady = $true
if (-not $NoPlaces) {
    $placesReady = Wait-ForHttp "http://localhost:4001/health" 120
}
$placesCatalogReady = $true
if (-not $NoPlaces -and $placesReady) {
    $placesCatalogReady = Wait-ForHttp "http://localhost:4000/places/catalog?limit=1" 30
}
$bannersSeeded = $false
if (-not $NoPlaces -and $placesCatalogReady) {
    Write-Step "Checking the image-backed discovery carousel"
    & pnpm --dir backend db:seed-banners
    $bannersSeeded = $LASTEXITCODE -eq 0
    if (-not $bannersSeeded) {
        Write-Warning "Discovery banner seeding was skipped. Search can still use image-backed catalog places as its fallback."
    }
}
$mobileStarted = $false
if (-not $NoMobile) {
    Write-Step "Starting Expo after backend and places services are ready"
    if ($activeTunnel) { $env:EXPO_PUBLIC_API_URL = $activeTunnel }
    if (-not $NoPlaces -and (-not $placesReady -or -not $placesCatalogReady)) {
        Write-Warning "The Places API is not ready. Catalog requests will be unavailable until it starts; check the Places window and its database configuration."
    }
    if (-not $apiReady) {
        Write-Warning "Expo was not started because the local Outcasts API did not become healthy. Fix its database or startup error and rerun this script."
    } elseif ($startTunnel -and -not $activeTunnel) {
        Write-Warning "Expo was not started because the configured ngrok tunnel is unavailable. Check tmp/ngrok.err.log and rerun after the tunnel reaches the API."
    } elseif (-not $NoPlaces -and (-not $placesReady -or -not $placesCatalogReady)) {
        Write-Warning "Expo was not started because the Places catalog is unavailable. Fix the Places API/database and rerun so discovery and place screens do not start in a 503 state."
    } else {
        if (Test-PortInUse 8081) {
            Write-Host "   using existing Expo listener on port 8081; restart Metro if the API address changed"
        } else {
            Start-Server "Outcasts Expo" "--dir mobile start"
        }
        $mobileStarted = $true
    }
}
$webReady = Wait-ForHttp "http://localhost:3000" 180

Write-Step "Ready"
$apiState = "not answering yet - check its window"
if ($apiReady) { $apiState = "up" }
Write-Host ("   API      http://localhost:4000  " + $apiState)
if ($activeTunnel) {
    Write-Host ("   Tunnel   " + $activeTunnel + "  up")
}
if (-not $NoPlaces) {
    $placesState = "not answering yet - check its window"
    if ($placesReady) { $placesState = "up" }
    Write-Host ("   Places   http://localhost:4001  " + $placesState)
}
$webState = "compiling - check its window"
if ($webReady) { $webState = "up" }
Write-Host ("   Web      http://localhost:3000  " + $webState)
if (-not $NoMobile -and $mobileStarted) {
    Write-Host "   Expo     http://localhost:8081  (press 'a' in its window for Android)"
}
Write-Host ""
Write-Host "Close a window to stop that server." -ForegroundColor DarkGray
