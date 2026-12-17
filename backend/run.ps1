# Stop a running backend before rebuilding on Windows. Reuse one target to save disk space.
Push-Location $PSScriptRoot
try {
    $env:BIND_ADDRESS = '127.0.0.1:8081'
    $env:OFFLINE_ONLY = '1'
    cargo rustc --offline --bin psychoanalysis-trainer-backend -- -o target/debug/trainer-live.exe
    if ($LASTEXITCODE -ne 0) { throw 'Backend build failed' }
    & .\target\debug\trainer-live.exe
} finally {
    Pop-Location
}
