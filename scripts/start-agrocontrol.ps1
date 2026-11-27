$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot

function Test-LocalPortListening([int] $Port) {
  return $null -ne (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1)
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
  Wait-ForLocalPort 3000 60 | Out-Null
}

if (-not (Test-LocalPortListening 4200)) {
  Start-AgroControlService 'start-web.ps1'
}
