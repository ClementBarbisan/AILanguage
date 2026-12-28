# Lets AILanguage start by itself, minimized and without opening the page, when you log in to Windows.
param([switch]$Off, [string]$Folder = [Environment]::GetFolderPath('Startup'))
$ErrorActionPreference = 'Stop'
$path = Join-Path $Folder 'AILanguage.lnk'
if ($Off) {
  if (Test-Path $path) { Remove-Item $path -Force; Write-Host 'AILanguage no longer starts with Windows.' } else { Write-Host 'AILanguage was not set to start with Windows.' }
  exit 0
}
$link = (New-Object -ComObject WScript.Shell).CreateShortcut($path)
$link.TargetPath = Join-Path $PSScriptRoot 'AILanguage.cmd'
$link.Arguments = '-NoBrowser'
$link.WorkingDirectory = $PSScriptRoot
$link.WindowStyle = 7
$link.Description = 'Starts AILanguage in the background'
$link.Save()
Write-Host 'AILanguage now starts when you log in to Windows. Open http://localhost:4173/language to see it.'
exit 0
