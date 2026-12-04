. (Join-Path $PSScriptRoot 'common.ps1')
Assert-BackendSource
$statusPath = Join-Path $ProjectRoot 'verification\setup-status.json'
if (!(Test-Path -LiteralPath $statusPath) -or !(Get-Content -LiteralPath $statusPath -Raw | ConvertFrom-Json).complete) {
    throw 'Setup has not passed all checks. Run Setup.cmd first.'
}
Assert-PortFree -Port $Config.backendPort
Assert-PortFree -Port $Config.frontendPort
Set-FootyEnvironment
# The optional CPU installation runs locally and can be reused across app restarts.
$localOllama = Join-Path $env:LOCALAPPDATA 'Programs\FootyOllamaCPU\ollama.exe'
if (Test-Path -LiteralPath $localOllama) {
    try {
        $null = Invoke-RestMethod 'http://127.0.0.1:11434/api/version' -TimeoutSec 2 -ErrorAction Stop
    } catch {
        Start-Process -FilePath $localOllama -ArgumentList 'serve' -WindowStyle Hidden
    }
}
$python = Join-Path $ProjectRoot '.venv\Scripts\python.exe'
$logs = Join-Path $ProjectRoot 'logs'
New-Item -ItemType Directory -Path $logs -Force | Out-Null
$server = $null
Push-Location -LiteralPath $ProjectRoot
try {
    $server = Start-Process -FilePath $python -ArgumentList @('-X', 'utf8', '-m', 'uvicorn', 'backend.app:app', '--host', '0.0.0.0', '--port', [string]$Config.backendPort) -WorkingDirectory (Join-Path $ProjectRoot 'backend') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logs 'backend.stdout.log') -RedirectStandardError (Join-Path $logs 'backend.stderr.log')
    $ready = $false
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        if ($server.HasExited) { throw 'Backend stopped. See logs\backend.stderr.log.' }
        try {
            $response = Invoke-WebRequest -Uri "http://127.0.0.1:$($Config.backendPort)/health" -UseBasicParsing -TimeoutSec 1
            if ($response.StatusCode -eq 200) { $ready = $true; break }
        } catch { Start-Sleep -Milliseconds 500 }
    }
    if (!$ready) { throw 'Backend startup timed out. See logs\backend.stderr.log.' }
    $env:VITE_API_BASE_URL = "http://127.0.0.1:$($Config.backendPort)"
    Write-Host "Final Footy AI: http://127.0.0.1:$($Config.frontendPort)"
    Write-Host "All backend API features: http://127.0.0.1:$($Config.backendPort)/docs"
    Write-Host 'Press Ctrl+C here to stop the frontend and this backend.'
    Invoke-Checked -Program 'npm.cmd' -Arguments @('run', 'dev', '--', '--host', '127.0.0.1', '--port', [string]$Config.frontendPort, '--strictPort', '--open')
} finally {
    if ($server -and !$server.HasExited) { Stop-Process -Id $server.Id -ErrorAction SilentlyContinue }
    Pop-Location
}
