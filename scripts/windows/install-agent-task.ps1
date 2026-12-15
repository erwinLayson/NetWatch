# Registers NetWatch Monitoring Agent as a Windows Scheduled Task running at startup.
# Run as Administrator in PowerShell after building the project (`pnpm build`).

param(
  [string]$TaskName = "NetWatch-Agent",
  [string]$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
)

$NodePath = (Get-Command node).Source
$AgentEntry = Join-Path $RepoRoot "apps\agent\dist\index.js"

if (-not (Test-Path $AgentEntry)) {
  Write-Error "Agent build output not found at $AgentEntry. Run 'pnpm build' first."
  exit 1
}

$Action = New-ScheduledTaskAction -Execute $NodePath -Argument "`"$AgentEntry`"" -WorkingDirectory $RepoRoot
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

Write-Host "Registered Windows startup task '$TaskName' pointing to $AgentEntry"
