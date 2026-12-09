# Build PyInstaller one-folder bundle and Inno Setup Windows installer for Requin Agent
# Assumes the Python virtual environment is already active with PyInstaller installed.

$ErrorActionPreference = "Stop"
Push-Location $PSScriptRoot

try {
    Write-Host "Building RequinAgent one-folder bundle with PyInstaller..." -ForegroundColor Cyan
    pyinstaller --noconfirm --clean --onedir --windowed --name RequinAgent --icon assets\workforceiq.ico --add-data "assets;assets" --collect-all customtkinter --collect-data tzdata run_agent.py
    if ($LASTEXITCODE -ne 0) {
        Write-Error "PyInstaller build failed with exit code $LASTEXITCODE."
        exit $LASTEXITCODE
    }

    # Read agent_version from src/config/settings.py if available
    $appVersion = "1.0.0"
    $settingsPath = Join-Path $PSScriptRoot "src\config\settings.py"
    if (Test-Path $settingsPath) {
        $settingsContent = Get-Content $settingsPath -Raw
        if ($settingsContent -match 'agent_version:\s*str\s*=\s*Field\(\s*default="([^"]+)"') {
            $appVersion = $Matches[1]
        }
    }

    # Locate Inno Setup Compiler (ISCC.exe)
    $isccPath = $null
    $cmd = Get-Command "ISCC.exe" -ErrorAction SilentlyContinue
    if ($cmd) {
        $isccPath = $cmd.Source
    }
    if (-not $isccPath) {
        $candidates = @(
            "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe",
            "${env:ProgramFiles}\Inno Setup 6\ISCC.exe",
            "${env:LOCALAPPDATA}\Programs\Inno Setup 6\ISCC.exe"
        )
        foreach ($candidate in $candidates) {
            if ($candidate -and (Test-Path $candidate)) {
                $isccPath = $candidate
                break
            }
        }
    }

    if (-not $isccPath) {
        Write-Host ""
        Write-Host "ERROR: Inno Setup 6 (ISCC.exe) was not found." -ForegroundColor Red
        Write-Host "Install Inno Setup 6 from https://jrsoftware.org/isdl.php or add ISCC.exe to PATH, then re-run this script." -ForegroundColor Yellow
        exit 1
    }

    Write-Host "Compiling installer with Inno Setup ($isccPath)..." -ForegroundColor Cyan
    & $isccPath "/DMyAppVersion=$appVersion" "installer\Requin.iss"
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Inno Setup compilation failed with exit code $LASTEXITCODE."
        exit $LASTEXITCODE
    }

    $outputExe = Join-Path $PSScriptRoot "installer\Output\RequinAgentSetup.exe"
    Write-Host ""
    Write-Host "Installer built successfully:" -ForegroundColor Green
    Write-Host "agent\installer\Output\RequinAgentSetup.exe ($outputExe)" -ForegroundColor Green
}
finally {
    Pop-Location
}
