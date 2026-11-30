$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot

# At sign-in, wait briefly for the Windows user profile and local database to settle.
Start-Sleep -Seconds 20

function Test-LocalPortListening([int] $Port) {
  $client = [System.Net.Sockets.TcpClient]::new()
  try {
    $connection = $client.BeginConnect('127.0.0.1', $Port, $null, $null)
    if (-not $connection.AsyncWaitHandle.WaitOne(500)) {
      return $false
    }
    $client.EndConnect($connection)
    return $true
  } catch {
    return $false
  } finally {
    $client.Dispose()
  }
}

function Wait-ForLocalPort([int] $Port, [int] $TimeoutSeconds) {
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    if (Test-LocalPortListening $Port) {
      return $true
    }
    Start-Sleep -Seconds 2
  }
  return $false
}

function Start-AgroControlService([string] $ScriptName) {
  $scriptPath = Join-Path $projectRoot "scripts\\$ScriptName"
  Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -ArgumentList @(
    '-NoProfile',
    '-ExecutionPolicy', 'Bypass',
    '-File', "`"$scriptPath`""
  )
}

# PostgreSQL is local to this computer. Wait for it after Windows sign-in before
# starting the API, avoiding a failed API process during system startup.
if (-not (Test-LocalPortListening 5432)) {
  Wait-ForLocalPort 5432 90 | Out-Null
}

if (-not (Test-LocalPortListening 3000)) {
  Start-AgroControlService 'start-api.ps1'
  if (-not (Wait-ForLocalPort 3000 60)) {
    throw 'La API de AgroControl no inició en el tiempo esperado.'
  }
}

if (-not (Test-LocalPortListening 4200)) {
  Start-AgroControlService 'start-web.ps1'
  if (-not (Wait-ForLocalPort 4200 60)) {
    throw 'La interfaz de AgroControl no inició en el tiempo esperado.'
  }
}
