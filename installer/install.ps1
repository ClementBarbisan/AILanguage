# Installs IATalk for the current user. No administrator rights are needed for IATalk itself.
param(
  [string]$Target = (Join-Path $env:LOCALAPPDATA 'Programs\IATalk'),
  [switch]$FilesOnly   # copy the app, but skip Node, Ollama, Gemma, shortcuts and registration
)
$ErrorActionPreference = 'Stop'
$source = Split-Path $PSScriptRoot -Parent
$needNode = [version]'24.0.0'

function Confirm-Step($question) { return (Read-Host "$question [Y/n]") -notmatch '^\s*n' }
function Update-SessionPath { $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User') }
function Get-NodeVersion {
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { return $null }
  try { return [version]((& node --version) -replace '^v', '' -replace '-.*$', '') } catch { return $null }
}
function Install-Tool($name, $id, $site) {
  if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { Write-Host "Please install $name yourself from $site, then run this installer again."; return }
  if (Confirm-Step "Install $name now, from the Windows package manager?") {
    & winget install --id $id --exact --source winget | Out-Host
    Update-SessionPath
  }
}
# Closes the installed copy if it is open: until then, the old version would go on. Everything is already saved.
function Stop-Installed {
  $script = Join-Path $Target 'start.ps1'
  $windows = @(Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { "$($_.CommandLine)".IndexOf($script, [StringComparison]::OrdinalIgnoreCase) -ge 0 })
  foreach ($window in $windows) {
    # Without its server, the window closes by itself.
    Get-CimInstance Win32_Process -Filter "ParentProcessId=$($window.ProcessId) AND Name='node.exe'" | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Wait-Process -Id $window.ProcessId -Timeout 10 -ErrorAction SilentlyContinue
    if (Get-Process -Id $window.ProcessId -ErrorAction SilentlyContinue) { throw 'IATalk is still open. Close its window, then run this installer again.' }
  }
  if ($windows) { Write-Host 'IATalk was open. It is closed now, to update it.' }
}

try {
  if (-not (Test-Path (Join-Path $source 'server.js'))) { throw "The app files are missing next to the installer." }
  Write-Host "`nInstalling IATalk in $Target`n"

  if (-not $FilesOnly) {
    $node = Get-NodeVersion
    if (-not $node -or $node -lt $needNode) {
      Write-Host "IATalk needs Node.js $needNode or newer. Found: $(if ($node) { $node } else { 'none' })."
      Install-Tool 'Node.js' 'OpenJS.NodeJS.LTS' 'https://nodejs.org'
      $node = Get-NodeVersion
      if (-not $node -or $node -lt $needNode) { throw 'Node.js is still missing or too old. If you just installed it, open the installer again.' }
    }
    Write-Host "Node.js $node is ready."
  }

  # The app. Conversations, notes and the language in the target folder are never touched.
  New-Item -ItemType Directory -Force $Target | Out-Null
  Stop-Installed
  $files = @(Get-ChildItem $source -File | Where-Object { ($_.Extension -in '.js', '.html' -and $_.Name -notlike '*.test.js') -or $_.Name -in 'package.json', 'README.md' })
  $files += Get-ChildItem $PSScriptRoot -File | Where-Object { $_.Name -in 'IATalk.cmd', 'start.ps1', 'autostart.ps1', 'models.ps1', 'uninstall.ps1' }
  if ((Resolve-Path $Target).Path.TrimEnd('\') -ne (Resolve-Path $source).Path.TrimEnd('\')) { $files | Copy-Item -Destination $Target -Force }
  # Files of an older version that the app no longer has.
  $list = Join-Path $Target 'installed-files.txt'
  if (Test-Path $list) { Get-Content $list | Where-Object { $_ -and $_ -notmatch '[\\/]' -and $_ -notin $files.Name -and $_ -ne 'gpu.json' } | ForEach-Object { Remove-Item (Join-Path $Target $_) -Force -ErrorAction SilentlyContinue } }
  $files.Name + 'gpu.json' | Set-Content (Join-Path $Target 'installed-files.txt') -Encoding ASCII
  Write-Host 'The app is copied.'
  if ($FilesOnly) { exit 0 }

  # Shortcuts, and an entry in Settings > Apps.
  $shell = New-Object -ComObject WScript.Shell
  foreach ($folder in 'Programs', 'Desktop') {
    $link = $shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath($folder)) 'IATalk.lnk'))
    $link.TargetPath = Join-Path $Target 'IATalk.cmd'
    $link.WorkingDirectory = $Target
    $link.WindowStyle = 7
    $link.IconLocation = "$env:SystemRoot\System32\shell32.dll,13"
    $link.Description = 'Two AIs that debate in their own language'
    $link.Save()
  }
  $key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\IATalk'
  New-Item $key -Force | Out-Null
  $values = @{ DisplayName = 'IATalk'; DisplayVersion = '1.0.0'; InstallLocation = $Target; UninstallString = "powershell -NoProfile -ExecutionPolicy Bypass -File `"$(Join-Path $Target 'uninstall.ps1')`"" }
  foreach ($name in $values.Keys) { New-ItemProperty $key -Name $name -Value $values[$name] -Force | Out-Null }
  New-ItemProperty $key -Name NoModify -Value 1 -PropertyType DWord -Force | Out-Null
  Write-Host 'Shortcuts are on the desktop and in the Start menu.'

  if ((Read-Host 'Start IATalk by itself when you log in to Windows? They then keep talking in the background. [y/N]') -match '^\s*y') { & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Target 'autostart.ps1') }

  # Gemma does the thinking. The app also opens without it, but then nobody says anything.
  $ollamaFolder = Join-Path $env:LOCALAPPDATA 'Programs\Ollama'
  if (-not (Get-Command ollama -ErrorAction SilentlyContinue) -and (Test-Path (Join-Path $ollamaFolder 'ollama.exe'))) { $env:Path += ";$ollamaFolder" }
  if (-not (Get-Command ollama -ErrorAction SilentlyContinue)) {
    Write-Host "`nNova and Rook think with Gemma, which runs in Ollama."
    $stored = if ($env:OLLAMA_MODELS) { $env:OLLAMA_MODELS } else { Join-Path $HOME '.ollama\models' }
    if (Test-Path (Join-Path $stored 'manifests\registry.ollama.ai\library\gemma3\4b')) { Write-Host 'Gemma is still on this computer from before, so only Ollama itself is needed.' }
    Install-Tool 'Ollama' 'Ollama.Ollama' 'https://ollama.com'
  }
  if (Get-Command ollama -ErrorAction SilentlyContinue) {
    . (Join-Path $PSScriptRoot 'start.ps1') -OllamaOnly
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Target 'models.ps1')
  } else { Write-Host "Ollama is not installed yet. Without it, Nova and Rook can not think." }

  Write-Host "`nDone. Open IATalk from the desktop."
  if (Confirm-Step 'Open it now?') { Start-Process (Join-Path $Target 'IATalk.cmd') -WorkingDirectory $Target -WindowStyle Minimized }
  exit 0
} catch {
  Write-Host "`n$($_.Exception.Message)" -ForegroundColor Red
  exit 1
}
