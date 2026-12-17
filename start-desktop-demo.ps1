param(
    [string]$MockServerUrl = "",
    [string]$ExpectedUserId = "",
    [string]$NodeDir = "D:\Porject\node-v24.14.1-win-x64",
    [int]$RendererPort = 3001,
    [switch]$RebuildMain,
    [switch]$RebuildHelper,
    [switch]$Dev,
    [switch]$SkipChecks
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$RepoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$DesktopDir = Join-Path $RepoRoot "apps\desktop"
$HelperDir = Join-Path $DesktopDir "native-modules\ymvein-auth-helper"
$HelperExe = Join-Path $HelperDir "ymvein-auth-helper.exe"
$HelperBuildCmd = Join-Path $HelperDir "build.cmd"
$ElectronExe = Join-Path $RepoRoot "node_modules\electron\dist\electron.exe"
$MainEntry = Join-Path $DesktopDir "app\dist\app.js"
# Prefer the newest packaged build (build-electron-ymvein is used when the
# default output folder is locked by another process).
$ReleaseExe = Join-Path $DesktopDir "build-electron\win-unpacked\OneKey.exe"
$AltReleaseExe = Join-Path $DesktopDir "build-electron-ymvein\win-unpacked\OneKey.exe"
if ((Test-Path $AltReleaseExe) -and (-not (Test-Path $ReleaseExe) -or (Get-Item $AltReleaseExe).LastWriteTime -gt (Get-Item $ReleaseExe).LastWriteTime)) {
    $ReleaseExe = $AltReleaseExe
}
$YarnCjs = Join-Path $RepoRoot ".yarn\releases\yarn-4.18.1.cjs"
$EnvFile = Join-Path $RepoRoot ".env"

function Write-Info([string]$msg) {
    Write-Host "[YMVEIN Demo] $msg" -ForegroundColor Cyan
}

function Write-Ok([string]$msg) {
    Write-Host "[YMVEIN Demo] $msg" -ForegroundColor Green
}

function Write-Warn([string]$msg) {
    Write-Host "[YMVEIN Demo] $msg" -ForegroundColor Yellow
}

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

function Test-PortReady([int]$port) {
    try {
        $resp = Invoke-WebRequest -Uri "http://127.0.0.1:$port/" -TimeoutSec 2 -UseBasicParsing
        return ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 500)
    } catch {
        return $false
    }
}

function Stop-ProcessTree([int]$targetPid) {
    if ($targetPid -le 0) { return }
    try {
        & taskkill /PID $targetPid /T /F 2>$null | Out-Null
    } catch {
        # Ignore already exited processes.
    }
}

# 1. Resolve environment variables (.env + CLI args)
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

$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
    throw "Node.js not found. Please check -NodeDir ($NodeDir)."
}

# Prevent Electron from running in Node-only mode when launched from an IDE.
Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue

$env:NODE_OPTIONS = "--max-old-space-size=6144"
$env:TRANSFORM_REGENERATOR_DISABLED = "true"
$env:BROWSER = "none"
$env:WEB_PORT = "$RendererPort"
$env:ONEKEY_DEMO_MOCK = "true"
$env:ONEKEY_MOCK_HARDWARE = "true"
$env:ONEKEY_MOCK_SERVER_URL = $MockServerUrl
$env:ONEKEY_YMVEIN_AUTH = "true"
$env:ONEKEY_YMVEIN_HELPER_PATH = $HelperExe
if ($ExpectedUserId) {
    $env:ONEKEY_YMVEIN_EXPECTED_USER_ID = $ExpectedUserId
} else {
    Remove-Item Env:ONEKEY_YMVEIN_EXPECTED_USER_ID -ErrorAction SilentlyContinue
}

# Fast path: if Release package exists and -Dev is not requested, launch it directly (0s compile).
if (-not $Dev -and -not $RebuildMain -and -not $RebuildHelper -and (Test-Path $ReleaseExe)) {
    Write-Ok "Launching prebuilt Release package (0s compile): $ReleaseExe"
    Start-Process -FilePath $ReleaseExe -WorkingDirectory (Split-Path -Parent $ReleaseExe)
    exit 0
}

Write-Info "Node: $(& node -v) | Mock Server: $MockServerUrl"

# 2. Ensure ymvein-auth-helper.exe exists
if ($RebuildHelper -or -not (Test-Path $HelperExe)) {
    Write-Info "Building ymvein-auth-helper.exe..."
    & cmd /c "`"$HelperBuildCmd`""
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to build ymvein-auth-helper.exe"
    }
}

# 3. Ensure Desktop main bundle exists
if ($RebuildMain -or -not (Test-Path $MainEntry)) {
    Write-Info "Building Electron main process..."
    Push-Location $RepoRoot
    try {
        & node $YarnCjs workspace @onekeyhq/desktop build:main:dev
        if ($LASTEXITCODE -ne 0) {
            throw "Failed to build Desktop main process"
        }
    } finally {
        Pop-Location
    }
}

if (-not (Test-Path $ElectronExe)) {
    throw "Electron binary not found at $ElectronExe. Please run yarn install first."
}

# 4. Pre-flight checks (non-blocking warnings)
if (-not $SkipChecks) {
    try {
        $checkRaw = & $HelperExe check 2>$null
        $checkJson = $checkRaw | ConvertFrom-Json
        if ($checkJson.available) {
            Write-Ok "GK1211 Ready: deviceId=$($checkJson.deviceId), userCount=$($checkJson.userCount)"
        } else {
            Write-Warn "GK1211 Not Ready: $($checkJson.error) (you can still plug it in after launch)"
        }
    } catch {
        Write-Warn "GK1211 probe skipped: $($_.Exception.Message)"
    }

    try {
        $mockResp = Invoke-RestMethod -Uri "$MockServerUrl/__mock/state" -TimeoutSec 2
        if ($mockResp.ok) {
            Write-Ok "Mock Backend Ready: $MockServerUrl (accounts=$($mockResp.state.accountCount))"
        } else {
            Write-Warn "Mock Backend responded unexpectedly at $MockServerUrl"
        }
    } catch {
        Write-Warn "Mock Backend unreachable at $MockServerUrl ($($_.Exception.Message))"
    }
}

# 5. Start Rspack renderer server (reuse if port is already serving)
$rspackProc = $null
try {
    if (Test-PortReady $RendererPort) {
        Write-Ok "Renderer server already running on http://localhost:$RendererPort (reusing)"
    } else {
        Write-Info "Starting Rspack renderer dev server on port $RendererPort..."
        $rspackArgs = @(
            "`"$YarnCjs`"",
            "run", "-T", "rspack", "serve", "--config-loader", "jiti"
        )
        $rspackProc = Start-Process -FilePath $nodeCmd.Source `
            -ArgumentList $rspackArgs `
            -WorkingDirectory $DesktopDir `
            -PassThru `
            -WindowStyle Minimized

        $deadline = (Get-Date).AddMinutes(5)
        $startedAt = Get-Date
        while (-not (Test-PortReady $RendererPort)) {
            if ($rspackProc.HasExited) {
                throw "Rspack renderer exited unexpectedly with code $($rspackProc.ExitCode)"
            }
            if ((Get-Date) -gt $deadline) {
                throw "Timed out waiting for renderer server on http://localhost:$RendererPort"
            }
            $elapsed = [int]((Get-Date) - $startedAt).TotalSeconds
            Write-Host -NoNewline "`r[YMVEIN Demo] Waiting for Rspack build (http://localhost:$RendererPort)... ${elapsed}s "
            Start-Sleep -Seconds 2
        }
        Write-Host ""
        Write-Ok "Renderer ready on http://localhost:$RendererPort"
    }

    # 6. Launch Electron Desktop app and wait until user closes it
    Write-Ok "Launching OneKey Desktop (YMVEIN Palm Pro Demo)..."
    $electronProc = Start-Process -FilePath $ElectronExe `
        -ArgumentList "`"$MainEntry`"" `
        -WorkingDirectory $DesktopDir `
        -PassThru `
        -Wait
    Write-Info "OneKey Desktop exited (code $($electronProc.ExitCode))."
} finally {
    if ($rspackProc -and -not $rspackProc.HasExited) {
        Write-Info "Stopping Rspack renderer server..."
        Stop-ProcessTree $rspackProc.Id
    }
}
