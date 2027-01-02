# Removes AILanguage. Node.js, Ollama and Gemma stay, because other programs may use them.
param([switch]$FilesOnly, [ValidateSet('ask', 'keep', 'delete')][string]$Data = 'ask')
$here = $PSScriptRoot
$list = Join-Path $here 'installed-files.txt'
if (-not (Test-Path $list)) { Write-Host 'This is not an installed copy of AILanguage.'; exit 1 }
$running = Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like "*$(Join-Path $here 'start.ps1')*" }
if ($running) { Write-Host "Please close the AILanguage window first, then uninstall again. No window? Then run: powershell -ExecutionPolicy Bypass -File `"$(Join-Path $here 'autostart.ps1')`" -Off"; if ($Data -eq 'ask') { Read-Host 'Press Enter' }; exit 1 }

$own = @(Get-ChildItem $here | Where-Object { $_.Name -like 'language-data.json*' -or $_.Name -like 'memory.json*' -or $_.Name -eq 'runs' })
if ($own -and $Data -eq 'ask') { $Data = if ((Read-Host 'Also delete your conversations, notes and their language? This can not be undone. [y/N]') -match '^\s*y') { 'delete' } else { 'keep' } }

# Only files that the installer put here are removed.
Get-Content $list | Where-Object { $_ -and $_ -notmatch '[\\/]' } | ForEach-Object { Remove-Item (Join-Path $here $_) -Force -ErrorAction SilentlyContinue }
Remove-Item $list -Force
if ($own -and $Data -eq 'delete') { $own | Remove-Item -Recurse -Force }
if (-not $FilesOnly) {
  foreach ($folder in 'Programs', 'Desktop') { Remove-Item (Join-Path ([Environment]::GetFolderPath($folder)) 'AILanguage.lnk') -Force -ErrorAction SilentlyContinue }
  $auto = Join-Path ([Environment]::GetFolderPath('Startup')) 'AILanguage.lnk'
  if ((Test-Path $auto) -and (New-Object -ComObject WScript.Shell).CreateShortcut($auto).WorkingDirectory -eq $here) { Remove-Item $auto -Force }
  Remove-Item 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\AILanguage' -Recurse -Force -ErrorAction SilentlyContinue
}
Set-Location $env:TEMP
if (-not (Get-ChildItem $here -Force)) { Remove-Item $here -Force -ErrorAction SilentlyContinue }
Write-Host 'AILanguage is removed.'
if (Test-Path $here) { Write-Host "Your own data is still in $here" }
if ($Data -eq 'ask' -or -not $FilesOnly) { Read-Host 'Press Enter to close' }
exit 0
