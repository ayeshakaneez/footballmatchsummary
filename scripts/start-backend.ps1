. (Join-Path $PSScriptRoot 'common.ps1')
Assert-BackendSource
Set-FootyEnvironment
$python = Join-Path $ProjectRoot '.venv\Scripts\python.exe'
if (!(Test-Path -LiteralPath $python)) { throw 'Run Setup.cmd first to install the backend environment.' }
Push-Location -LiteralPath (Join-Path $ProjectRoot 'backend')
try {
    Invoke-Checked -Program $python -Arguments @('-X', 'utf8', '-m', 'uvicorn', 'backend.app:app', '--host', '0.0.0.0', '--port', [string]$Config.backendPort)
} finally {
    Pop-Location
}
