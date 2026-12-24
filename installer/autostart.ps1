# Lets IATalk start by itself, minimized and without opening the page, when you log in to Windows.
param([switch]$Off, [string]$Folder = [Environment]::GetFolderPath('Startup'))
$ErrorActionPreference = 'Stop'
$path = Join-Path $Folder 'IATalk.lnk'
if ($Off) {
  if (Test-Path $path) { Remove-Item $path -Force; Write-Host 'IATalk no longer starts with Windows.' } else { Write-Host 'IATalk was not set to start with Windows.' }
  exit 0
}
$link = (New-Object -ComObject WScript.Shell).CreateShortcut($path)
$link.TargetPath = Join-Path $PSScriptRoot 'IATalk.cmd'
$link.Arguments = '-NoBrowser'
$link.WorkingDirectory = $PSScriptRoot
$link.WindowStyle = 7
$link.Description = 'Starts IATalk in the background'
$link.Save()
Write-Host 'IATalk now starts when you log in to Windows. Open http://localhost:4173/language to see it.'
exit 0
