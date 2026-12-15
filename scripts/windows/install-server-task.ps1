# Registers NetWatch Express Backend Server as a Windows Scheduled Task running at startup.
# Run as Administrator in PowerShell after running 'pnpm build' and 'pnpm db:migrate'.

param(
  [string]$TaskName = "NetWatch-Server",
  [string]$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
)

$NodePath = (Get-Command node).Source
$ServerEntry = Join-Path $RepoRoot "apps\server\dist\index.js"

if (-not (Test-Path $ServerEntry)) {
  Write-Error "Server build output not found at $ServerEntry. Run 'pnpm build' first."
  exit 1
}

$Action = New-ScheduledTaskAction -Execute $NodePath -Argument "`"$ServerEntry`"" -WorkingDirectory $RepoRoot
$Trigger = New-ScheduledTaskTrigger -AtStartup
$Settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -StartWhenAvailable `
  -RestartCount 5 `
  -RestartInterval (New-TimeSpan -Minutes 1) `
  -ExecutionTimeLimit (New-TimeSpan -Days 365)

Register-ScheduledTask `
  -TaskName $TaskName `
  -Action $Action `
  -Trigger $Trigger `
  -Settings $Settings `
  -RunLevel Highest `
  -User "SYSTEM" `
  -Force | Out-Null

Write-Host "Registered Windows startup task '$TaskName' pointing to $ServerEntry"
