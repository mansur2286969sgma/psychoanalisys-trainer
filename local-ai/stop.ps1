$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
try {
    docker compose -f compose.local-ai.yml stop
    if ($LASTEXITCODE -ne 0) { throw 'Could not stop Docker services.' }
    'Stopped. Downloaded models and case data are preserved.'
} finally { Pop-Location }
