# NewCaps One-Command Launcher
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$backendDir = Join-Path $root "backend"
$frontendDir = Join-Path $root "frontend"
$venvPython = Join-Path $backendDir "venv\Scripts\python.exe"

if (-not (Test-Path $venvPython)) {
    Write-Host "ERROR: Could not find $venvPython" -ForegroundColor Red
    Write-Host "Make sure your virtual environment is located at backend\venv" -ForegroundColor Yellow
    exit 1
}

Write-Host "Starting NewCaps Backend (FastAPI)..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList @(
    "-NoExit",
    "-Command",
    "Set-Location '$backendDir'; & '$venvPython' -m uvicorn app.main:app --reload --port 8000"
)

Write-Host "Starting NewCaps Frontend (Angular)..." -ForegroundColor Green
Start-Process powershell -ArgumentList @(
    "-NoExit",
    "-Command",
    "Set-Location '$frontendDir'; npm start"
)

Write-Host ""
Write-Host "NewCaps is launching in two windows:" -ForegroundColor White
Write-Host "  Frontend: http://localhost:4200" -ForegroundColor Green
Write-Host "  API Docs: http://127.0.0.1:8000/docs" -ForegroundColor Cyan