param(
    [string]$MockServerUrl = "",
    [string]$ExpectedUserId = "",
    [string]$NodeDir = "D:\Porject\node-v24.14.1-win-x64",
    [switch]$RebuildHelper,
    [switch]$SkipRenderer
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$RepoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$DesktopDir = Join-Path $RepoRoot "apps\desktop"
$AppDir = Join-Path $DesktopDir "app"
$HelperDir = Join-Path $DesktopDir "native-modules\ymvein-auth-helper"
$HelperExe = Join-Path $HelperDir "ymvein-auth-helper.exe"
$HelperBuildCmd = Join-Path $HelperDir "build.cmd"
$YarnCjs = Join-Path $RepoRoot ".yarn\releases\yarn-4.18.1.cjs"
$EnvFile = Join-Path $RepoRoot ".env"

function Write-Info([string]$msg) { Write-Host "[YMVEIN Release] $msg" -ForegroundColor Cyan }
function Write-Ok([string]$msg) { Write-Host "[YMVEIN Release] $msg" -ForegroundColor Green }

function Load-DotEnv([string]$path) {
    $map = @{}
    if (-not (Test-Path $path)) { return $map }
    foreach ($line in Get-Content $path -Encoding UTF8) {
        $trimmed = $line.Trim()
        if (-not $trimmed -or $trimmed.StartsWith("#")) { continue }
        $idx = $trimmed.IndexOf("=")
        if ($idx -le 0) { continue }
        $k = $trimmed.Substring(0, $idx).Trim()
        $v = $trimmed.Substring($idx + 1).Trim().Trim('"').Trim("'")
        $map[$k] = $v
    }
    return $map
}

$dotEnv = Load-DotEnv $EnvFile
if (-not $MockServerUrl) {
    if ($dotEnv.ContainsKey("ONEKEY_MOCK_SERVER_URL") -and $dotEnv["ONEKEY_MOCK_SERVER_URL"]) {
        $MockServerUrl = $dotEnv["ONEKEY_MOCK_SERVER_URL"]
    } else {
        $MockServerUrl = "http://192.168.1.188:18088"
    }
}
if (-not $ExpectedUserId -and $dotEnv.ContainsKey("ONEKEY_YMVEIN_EXPECTED_USER_ID")) {
    $ExpectedUserId = $dotEnv["ONEKEY_YMVEIN_EXPECTED_USER_ID"]
}

if (Test-Path (Join-Path $NodeDir "node.exe")) {
    $env:PATH = "$NodeDir;" + $env:PATH
}

# Create a temporary yarn.cmd shim so child scripts invoking `yarn` work without global Yarn.
$ShimDir = Join-Path $env:TEMP "onekey-yarn-shim"
New-Item -ItemType Directory -Force -Path $ShimDir | Out-Null
$NodeExe = (Get-Command node).Source
Set-Content -Path (Join-Path $ShimDir "yarn.cmd") -Encoding ASCII -Value "@echo off`r`n`"$NodeExe`" `"$YarnCjs`" %*"
$env:PATH = "$ShimDir;" + $env:PATH

Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
$env:NODE_ENV = "production"
$env:NODE_OPTIONS = "--max-old-space-size=6144"
$env:SENTRY_DISABLE_AUTO_UPLOAD = "true"
$env:ONEKEY_DEMO_STANDALONE = "true"
$env:ONEKEY_DEMO_MOCK = "true"
$env:ONEKEY_MOCK_HARDWARE = "true"
$env:ONEKEY_MOCK_SERVER_URL = $MockServerUrl
$env:ONEKEY_YMVEIN_AUTH = "true"
$env:YARN_NPM_REGISTRY_SERVER = "https://registry.npmmirror.com"
if ($ExpectedUserId) {
    $env:ONEKEY_YMVEIN_EXPECTED_USER_ID = $ExpectedUserId
} else {
    Remove-Item Env:ONEKEY_YMVEIN_EXPECTED_USER_ID -ErrorAction SilentlyContinue
}

Write-Info "Mock Server: $MockServerUrl | Standalone Release Mode"

# 1. Ensure ymvein-auth-helper.exe exists
if ($RebuildHelper -or -not (Test-Path $HelperExe)) {
    Write-Info "Step 1/4: Building ymvein-auth-helper.exe..."
    & cmd /c "`"$HelperBuildCmd`""
    if ($LASTEXITCODE -ne 0) { throw "Failed to build ymvein-auth-helper.exe" }
} else {
    Write-Ok "Step 1/4: Reusing existing ymvein-auth-helper.exe"
}

Push-Location $DesktopDir
try {
    # 2. Build production renderer into apps/desktop/app/build
    if (-not $SkipRenderer) {
        Write-Info "Step 2/4: Building production renderer bundle (Rspack)..."
        & node $YarnCjs run -T rspack build --config-loader jiti
        if ($LASTEXITCODE -ne 0) { throw "Rspack production build failed" }
        & node scripts/finalize-production-assets.js
        if ($LASTEXITCODE -ne 0) { throw "finalize-production-assets failed" }
        & node scripts/finalize-renderer-assets.js
        if ($LASTEXITCODE -ne 0) { throw "finalize-renderer-assets failed" }
    } else {
        Write-Ok "Step 2/4: Skipping renderer build (-SkipRenderer)"
    }

    # 3. Build production Electron main process into apps/desktop/app/dist
    Write-Info "Step 3/4: Building production Electron main process..."
    if (Test-Path (Join-Path $AppDir "dist")) {
        Remove-Item -Recurse -Force (Join-Path $AppDir "dist")
    }
    & node scripts/build.js
    if ($LASTEXITCODE -ne 0) { throw "Electron main build failed" }

    $ElectronBuilderCli = Join-Path $RepoRoot "node_modules\electron-builder\cli.js"

    # 4. Install runtime app deps (without node-gyp rebuild of macOS-only addons) & package portable Windows directory
    if (-not (Test-Path (Join-Path $AppDir "node_modules"))) {
        Write-Info "Installing Electron runtime app dependencies..."
        Push-Location $AppDir
        try {
            & node $YarnCjs install
            if ($LASTEXITCODE -ne 0) { throw "app yarn install failed" }
        } finally {
            Pop-Location
        }
        & node scripts/apply-runtime-patches.js
        if ($LASTEXITCODE -ne 0) { throw "apply-runtime-patches failed" }
    }

    Write-Info "Step 4/4: Packaging portable Windows Release (win-unpacked)..."
    & node $ElectronBuilderCli build --win --x64 --dir --config electron-builder-win-demo.config.js --publish never
    if ($LASTEXITCODE -ne 0) { throw "electron-builder packaging failed" }
} finally {
    Pop-Location
}

$OutExe = Join-Path $DesktopDir "build-electron\win-unpacked\OneKey.exe"
if (-not (Test-Path $OutExe)) {
    throw "Packaging completed but $OutExe was not found"
}

Write-Host ""
Write-Ok "Windows Release Demo Package Ready!"
Write-Ok "Executable: $OutExe"
Write-Info "Double-click OneKey.exe directly to run (no compilation / no Node.js needed)."
