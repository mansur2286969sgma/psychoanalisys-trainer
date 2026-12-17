param([switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
Push-Location -LiteralPath $project
try {
    $compose = @('compose','-f','compose.local-ai.yml')
    & docker info --format '{{.ServerVersion}}'
    if ($LASTEXITCODE -ne 0) { throw 'Start Docker Desktop first.' }
    $auth = Join-Path $project 'backend/.env.auth'
    if (-not (Test-Path -LiteralPath $auth)) { throw 'Missing backend/.env.auth; configure BACKEND_SERVICE_TOKEN as described in README.' }
    $tokenLine = Get-Content -LiteralPath $auth | Where-Object { $_ -match '^\s*BACKEND_SERVICE_TOKEN\s*=' } | Select-Object -Last 1
    if (-not $tokenLine) { throw 'BACKEND_SERVICE_TOKEN is missing from backend/.env.auth.' }
    $serviceSecret = ($tokenLine -split '=',2)[1].Trim().Trim('"').Trim("'")
    if ($serviceSecret.Length -lt 32) { throw 'BACKEND_SERVICE_TOKEN must have at least 32 characters.' }
    New-Item -ItemType Directory -Force -Path 'local-ai/data' | Out-Null
    # SQLite's backup API takes a consistent snapshot; never overwrite the Docker database.
    if (-not (Test-Path -LiteralPath 'local-ai/data/backend.sqlite') -and (Test-Path -LiteralPath 'backend/backend.sqlite')) {
        & docker run --rm --network none --mount "type=bind,source=$project\backend,target=/source,readonly" --mount "type=bind,source=$project\local-ai\data,target=/destination" python:3.11-slim python -c "import sqlite3; source=sqlite3.connect('file:/source/backend.sqlite?mode=ro',uri=True); target=sqlite3.connect('/destination/backend.sqlite'); source.backup(target); target.close(); source.close(); print('Existing case database copied safely.')"
        if ($LASTEXITCODE -ne 0) { throw 'Could not create database snapshot.' }
    }
    & docker @compose up -d ollama
    if ($LASTEXITCODE -ne 0) { throw 'Could not start the GPU model service.' }
    & docker @compose exec -T ollama ollama show qwen3:8b-q4_K_M *> $null
    if ($LASTEXITCODE -ne 0) {
        & docker @compose exec -T ollama ollama pull qwen3:8b-q4_K_M
        if ($LASTEXITCODE -ne 0) { throw 'Model download failed.' }
    }
    if (-not $SkipBuild) {
        & docker @compose build backend
        if ($LASTEXITCODE -ne 0) { throw 'Backend image build failed.' }
    }
    & docker @compose up -d backend
    if ($LASTEXITCODE -ne 0) { throw 'Backend container failed to start.' }
    # Preserve all existing authentication settings; only select the Docker API and shared token.
    $frontendEnv = Join-Path $project 'frontend/.env.local'
    if (-not (Test-Path -LiteralPath $frontendEnv)) { throw 'Configure frontend/.env.local first, including AUTH_SECRET.' }
    $backup = Join-Path $project 'frontend/.env.local.before-local-ai'
    if (-not (Test-Path -LiteralPath $backup)) { Copy-Item -LiteralPath $frontendEnv -Destination $backup }
    $lines = @(Get-Content -LiteralPath $frontendEnv | Where-Object { $_ -notmatch '^\s*(BACKEND_API_URL|BACKEND_SERVICE_TOKEN)\s*=' })
    $lines += 'BACKEND_API_URL=http://127.0.0.1:8082/api'
    $lines += "BACKEND_SERVICE_TOKEN=$serviceSecret"
    Set-Content -LiteralPath $frontendEnv -Value $lines -Encoding utf8
    'Local model and Docker API started. Open http://localhost:3000/cases/random after signing in.'
    'If the frontend is not running: cd frontend; npm run dev'
} finally { Pop-Location }
