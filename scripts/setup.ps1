param(
    [string]$Destination = (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Final_Footy_Ai'),
    [string]$Python = 'python'
)
. (Join-Path $PSScriptRoot 'common.ps1')

# Setup operates in the folder that contains this script.
$Destination = $ProjectRoot
$verification = Join-Path $ProjectRoot 'verification'
New-Item -ItemType Directory -Path $verification -Force | Out-Null
$statusPath = Join-Path $verification 'setup-status.json'
@{ complete = $false; stage = 'checking bundled backend' } | ConvertTo-Json | Set-Content -LiteralPath $statusPath -Encoding UTF8

foreach ($command in @('node', 'npm.cmd', $Python)) {
    if (!(Get-Command $command -ErrorAction SilentlyContinue)) { throw "Required command is not installed or on PATH: $command" }
}

Push-Location -LiteralPath $ProjectRoot
try {
    $checkout = Join-Path $ProjectRoot 'backend'
    if (!(Test-Path -LiteralPath $checkout)) { throw 'The bundled backend folder is missing.' }
    Assert-BackendSource
    $commit = (Get-Content (Join-Path $verification 'backend-source.json') -Raw | ConvertFrom-Json).commit
    $nodeMajor = [int]((& node -p 'process.versions.node.split(".")[0]') | Select-Object -Last 1)
    if ($LASTEXITCODE -ne 0 -or $nodeMajor -lt 22) { throw 'Use Node.js 22.12+ or Node.js 24+ for this Vite frontend.' }
    Invoke-Checked -Program $Python -Arguments @((Join-Path $PSScriptRoot 'prepare_assets.py'))
    $venvPython = Join-Path $ProjectRoot '.venv\Scripts\python.exe'
    if (!(Test-Path -LiteralPath $venvPython)) { Invoke-Checked -Program $Python -Arguments @('-m', 'venv', '--system-site-packages', (Join-Path $ProjectRoot '.venv')) }
    @{ complete = $false; stage = 'installing original dependencies'; commit = $commit } | ConvertTo-Json | Set-Content -LiteralPath $statusPath -Encoding UTF8
    Invoke-Checked -Program $venvPython -Arguments @('-m', 'pip', 'install', '-r', (Join-Path $ProjectRoot 'requirements.runtime.txt'))
    Invoke-Checked -Program 'npm.cmd' -Arguments @('ci')
    Set-FootyEnvironment
    @{ complete = $false; stage = 'creating and checking database'; commit = $commit } | ConvertTo-Json | Set-Content -LiteralPath $statusPath -Encoding UTF8
    Invoke-Checked -Program $venvPython -Arguments @((Join-Path $PSScriptRoot 'init_database.py'))
    Push-Location $checkout
    try { Invoke-Checked -Program $venvPython -Arguments @('-m', 'scripts.seed_roster') } finally { Pop-Location }
    Invoke-Checked -Program $venvPython -Arguments @((Join-Path $PSScriptRoot 'export_roster.py'))
    Invoke-Checked -Program $venvPython -Arguments @((Join-Path $PSScriptRoot 'verify_frontend.py'))
    Invoke-Checked -Program 'node' -Arguments @('--experimental-vm-modules', '--test', 'tests/api.test.mjs')
    Invoke-Checked -Program 'npm.cmd' -Arguments @('run', 'build')
    Invoke-Checked -Program 'npm.cmd' -Arguments @('run', 'lint')
    Invoke-Checked -Program $venvPython -Arguments @((Join-Path $PSScriptRoot 'verify_backend.py'))
    Assert-BackendSource
    @{ complete = $true; stage = 'complete'; database = $Config.database; commit = $commit; verifiedUtc = [DateTime]::UtcNow.ToString('o') } |
        ConvertTo-Json | Set-Content -LiteralPath $statusPath -Encoding UTF8
    Write-Host "Ready: $ProjectRoot"
    Write-Host 'Database: Final_footy_DB. Start with Start.cmd or the VS Code task.'
} catch {
    $failedStage = (Get-Content -LiteralPath $statusPath -Raw | ConvertFrom-Json).stage
    @{ complete = $false; stage = $failedStage; error = $_.Exception.Message; failedUtc = [DateTime]::UtcNow.ToString('o') } |
        ConvertTo-Json | Set-Content -LiteralPath $statusPath -Encoding UTF8
    throw
} finally {
    Pop-Location
}
