$ErrorActionPreference = 'Stop'
$ProjectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$Config = Get-Content -LiteralPath (Join-Path $ProjectRoot 'project.config.json') -Raw | ConvertFrom-Json
if ($Config.project -cne 'Final_Footy_Ai' -or $Config.database -cne 'Final_footy_DB') {
    throw 'Invalid project configuration. This setup only targets Final_footy_DB.'
}

function Invoke-Checked {
    param([string]$Program, [string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed with exit code $LASTEXITCODE." }
}

function Set-FootyEnvironment {
    $env:FOOTY_SQL_DATABASE = 'Final_footy_DB'
    $env:FOOTY_SQL_SERVER = $Config.sqlServer
    $env:FOOTY_ODBC_DRIVER = $Config.odbcDriver
    $env:PYTHONUTF8 = '1'
    $env:PYTHONDONTWRITEBYTECODE = '1'
    # Use the installed video utilities when the user has not selected others.
    foreach ($item in @(@('FFMPEG_BINARY', 'ffmpeg.exe'), @('FFPROBE_BINARY', 'ffprobe.exe'))) {
        $existing = [Environment]::GetEnvironmentVariable($item[0], 'Process')
        $candidate = Join-Path 'C:\Users\DELL\Downloads\ffmpeg\bin' $item[1]
        if (!$existing -and (Test-Path -LiteralPath $candidate)) {
            [Environment]::SetEnvironmentVariable($item[0], $candidate, 'Process')
        }
    }
}

function Assert-BackendSource {
    $checkout = Join-Path $ProjectRoot 'backend'
    $recordPath = Join-Path $ProjectRoot 'verification\backend-source.json'
    if (!(Test-Path -LiteralPath $recordPath)) { throw 'Run Setup.cmd first: the GitHub backend has not been verified.' }
    $record = Get-Content -LiteralPath $recordPath -Raw | ConvertFrom-Json
    if ($record.repository -cne $Config.repository -or $record.branch -cne $Config.branch) {
        throw 'Backend source record does not match the requested GitHub branch.'
    }
    & python (Join-Path $PSScriptRoot 'verify_source.py')
    if ($LASTEXITCODE -ne 0) { throw 'Backend source verification failed.' }

}

function Assert-PortFree {
    param([int]$Port)
    $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Any, $Port)
    try { $listener.Start() }
    catch { throw "Port $Port is occupied. Stop the application using it before starting Final Footy AI." }
    finally { $listener.Stop() }
}
