# Verify MJ Windows startup entry and running state after sign-in / restart.
$ErrorActionPreference = 'SilentlyContinue'
$runKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$approvedKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run'

$runProps = Get-ItemProperty -Path $runKey
$mjRun = $runProps.MJ
if (-not $mjRun) {
  Write-Output 'FAIL: No MJ entry found in HKCU\Software\Microsoft\Windows\CurrentVersion\Run'
  exit 1
}
Write-Output "PASS: Run entry found -> $mjRun"

$approvedProps = Get-ItemProperty -Path $approvedKey
$mjApproved = $approvedProps.MJ
if ($mjApproved -and $mjApproved.Length -gt 0 -and $mjApproved[0] -eq 3) {
  Write-Output 'FAIL: MJ is disabled in Windows Startup Apps (StartupApproved byte[0] = 3)'
  exit 2
}
Write-Output 'PASS: StartupApproved is enabled (or unset default enabled)'

$procs = @(Get-Process -Name MJ)
if ($procs.Count -eq 0) {
  Write-Output 'FAIL: MJ.exe is not currently running'
  exit 3
}
Write-Output "PASS: MJ.exe running ($($procs.Count) process(es))"
exit 0
