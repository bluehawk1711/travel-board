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
#   -Tunnel     additionally expose the API through ngrok (physical devices)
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
    [switch]$Tunnel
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

function Wait-ForHttp([string]$url, [int]$seconds = 90) {
    $deadline = (Get-Date).AddSeconds($seconds)
    while ((Get-Date) -lt $deadline) {
        try {
            $response = Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 3 -ErrorAction Stop
            if ($response.StatusCode -ge 200 -and $response.StatusCode -lt 400) { return $true }
        } catch {
            # Server not up yet.
        }
        Start-Sleep -Seconds 2
    }
    return $false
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

# --- Launch ----------------------------------------------------
Write-Step "Starting servers"
foreach ($service in $services) {
    if ($service.Skip) {
        Write-Host ("   skipped: " + $service.Name)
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
$placesReady = $true
if (-not $NoPlaces) {
    $placesReady = Wait-ForHttp "http://localhost:4001/health" 120
}
$webReady = Wait-ForHttp "http://localhost:3000" 180

if ($Tunnel) {
    Start-Server "Outcasts ngrok" "exec ngrok http 4000"
}

Write-Step "Ready"
$apiState = "not answering yet - check its window"
if ($apiReady) { $apiState = "up" }
Write-Host ("   API      http://localhost:4000  " + $apiState)
if (-not $NoPlaces) {
    $placesState = "not answering yet - check its window"
    if ($placesReady) { $placesState = "up" }
    Write-Host ("   Places   http://localhost:4001  " + $placesState)
}
$webState = "compiling - check its window"
if ($webReady) { $webState = "up" }
Write-Host ("   Web      http://localhost:3000  " + $webState)
if (-not $NoMobile) {
    Write-Host "   Expo     http://localhost:8081  (press 'a' in its window for Android)"
}
Write-Host ""
Write-Host "Close a window to stop that server." -ForegroundColor DarkGray
