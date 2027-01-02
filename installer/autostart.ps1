# Lets AILanguage start by itself, without a window and without opening the page, when you log in to Windows.
# -Off turns that off, and stops the copy that runs without a window.
param([switch]$Off, [string]$Folder = [Environment]::GetFolderPath('Startup'))
$ErrorActionPreference = 'Stop'
$path = Join-Path $Folder 'AILanguage.lnk'
$start = Join-Path $PSScriptRoot 'start.ps1'
if ($Off) {
  if (Test-Path $path) { Remove-Item $path -Force; Write-Host 'AILanguage no longer starts with Windows.' } else { Write-Host 'AILanguage was not set to start with Windows.' }
  # Without its server, start.ps1 ends by itself. A copy in a window is left alone.
  Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { "$($_.CommandLine)".IndexOf($start, [StringComparison]::OrdinalIgnoreCase) -ge 0 } | ForEach-Object {
    $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$($_.ParentProcessId)"
    if ($parent.Name -eq 'conhost.exe' -and $parent.CommandLine -match '--headless') {
      Get-CimInstance Win32_Process -Filter "ParentProcessId=$($_.ProcessId) AND Name='node.exe'" | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
      Write-Host 'The copy in the background was stopped.'
    }
  }
  exit 0
}
$link = (New-Object -ComObject WScript.Shell).CreateShortcut($path)
# conhost --headless: a console without any window.
$link.TargetPath = Join-Path $env:SystemRoot 'System32\conhost.exe'
$link.Arguments = "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$start`" -NoBrowser"
$link.WorkingDirectory = $PSScriptRoot
$link.WindowStyle = 7
$link.Description = 'Starts AILanguage in the background'
$link.Save()
Write-Host 'AILanguage now starts silently when you log in to Windows. Open http://localhost:4173/language to see it.'
exit 0
