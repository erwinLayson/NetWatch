param(
  [string]$TaskName = "NetWatch-Agent"
)

if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
  Write-Host "Removed Windows scheduled task '$TaskName'."
} else {
  Write-Host "Scheduled task '$TaskName' was not found."
}
