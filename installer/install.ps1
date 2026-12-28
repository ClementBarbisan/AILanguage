# Installs AILanguage for the current user. No administrator rights are needed for AILanguage itself.
param(
  [string]$Target = (Join-Path $env:LOCALAPPDATA 'Programs\AILanguage'),
  [string]$Before = (Join-Path $env:LOCALAPPDATA 'Programs\IATalk'),   # the app was called IATalk before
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
function Stop-Installed($folder) {
  $script = Join-Path $folder 'start.ps1'
  $windows = @(Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { "$($_.CommandLine)".IndexOf($script, [StringComparison]::OrdinalIgnoreCase) -ge 0 })
  foreach ($window in $windows) {
    # Without its server, the window closes by itself.
    Get-CimInstance Win32_Process -Filter "ParentProcessId=$($window.ProcessId) AND Name='node.exe'" | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Wait-Process -Id $window.ProcessId -Timeout 10 -ErrorAction SilentlyContinue
    if (Get-Process -Id $window.ProcessId -ErrorAction SilentlyContinue) { throw 'AILanguage is still open. Close its window, then run this installer again.' }
  }
  if ($windows) { Write-Host 'AILanguage was open. It is closed now, to update it.' }
}
# Replaces an installed IATalk. The language and notes move along, unless there already are newer ones.
function Move-Before {
  $list = Join-Path $Before 'installed-files.txt'
  if (-not (Test-Path $list)) { return }
  Stop-Installed $Before
  if (-not (Test-Path (Join-Path $Target 'language-data.json'))) {
    Get-ChildItem $Before | Where-Object { $_.Name -like 'language-data.json*' -or $_.Name -like 'memory.json*' -or $_.Name -in 'runs', 'gpu.json' } | Move-Item -Destination $Target
  }
  Get-Content $list | Where-Object { $_ -and $_ -notmatch '[\\/]' } | ForEach-Object { Remove-Item (Join-Path $Before $_) -Force -ErrorAction SilentlyContinue }
  Remove-Item $list -Force
  if (-not (Get-ChildItem $Before -Force)) { Remove-Item $Before -Force -ErrorAction SilentlyContinue }
  Write-Host 'IATalk is now called AILanguage. Your notes and their language are kept.'
}
# The shortcuts and the entry in Settings of IATalk. If it started with Windows, AILanguage does too.
function Remove-BeforeLinks($shell) {
  foreach ($folder in 'Programs', 'Desktop', 'Startup') {
    $path = Join-Path ([Environment]::GetFolderPath($folder)) 'IATalk.lnk'
    if (-not (Test-Path $path) -or $shell.CreateShortcut($path).WorkingDirectory -ne $Before) { continue }
    if ($folder -eq 'Startup') { & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Target 'autostart.ps1') }
    Remove-Item $path -Force
  }
  $key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\IATalk'
  if ((Get-ItemProperty $key -ErrorAction SilentlyContinue).InstallLocation -eq $Before) { Remove-Item $key -Recurse -Force }
}

try {
  if (-not (Test-Path (Join-Path $source 'server.js'))) { throw "The app files are missing next to the installer." }
  Write-Host "`nInstalling AILanguage in $Target`n"

  if (-not $FilesOnly) {
    $node = Get-NodeVersion
    if (-not $node -or $node -lt $needNode) {
      Write-Host "AILanguage needs Node.js $needNode or newer. Found: $(if ($node) { $node } else { 'none' })."
      Install-Tool 'Node.js' 'OpenJS.NodeJS.LTS' 'https://nodejs.org'
      $node = Get-NodeVersion
      if (-not $node -or $node -lt $needNode) { throw 'Node.js is still missing or too old. If you just installed it, open the installer again.' }
    }
    Write-Host "Node.js $node is ready."
  }

  # The app. Conversations, notes and the language in the target folder are never touched.
  New-Item -ItemType Directory -Force $Target | Out-Null
  Stop-Installed $Target
  if (-not $FilesOnly -or $PSBoundParameters.ContainsKey('Before')) { Move-Before }
  $files = @(Get-ChildItem $source -File | Where-Object { ($_.Extension -in '.js', '.html' -and $_.Name -notlike '*.test.js') -or $_.Name -in 'package.json', 'README.md' })
  $files += Get-ChildItem $PSScriptRoot -File | Where-Object { $_.Name -in 'AILanguage.cmd', 'start.ps1', 'autostart.ps1', 'models.ps1', 'uninstall.ps1' }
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
    $link = $shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath($folder)) 'AILanguage.lnk'))
    $link.TargetPath = Join-Path $Target 'AILanguage.cmd'
    $link.WorkingDirectory = $Target
    $link.WindowStyle = 7
    $link.IconLocation = "$env:SystemRoot\System32\shell32.dll,13"
    $link.Description = 'Two AIs that debate in their own language'
    $link.Save()
  }
  $key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\AILanguage'
  New-Item $key -Force | Out-Null
  $values = @{ DisplayName = 'AILanguage'; DisplayVersion = '1.0.0'; InstallLocation = $Target; UninstallString = "powershell -NoProfile -ExecutionPolicy Bypass -File `"$(Join-Path $Target 'uninstall.ps1')`"" }
  foreach ($name in $values.Keys) { New-ItemProperty $key -Name $name -Value $values[$name] -Force | Out-Null }
  New-ItemProperty $key -Name NoModify -Value 1 -PropertyType DWord -Force | Out-Null
  Remove-BeforeLinks $shell
  Write-Host 'Shortcuts are on the desktop and in the Start menu.'

  $starts = Test-Path (Join-Path ([Environment]::GetFolderPath('Startup')) 'AILanguage.lnk')
  if (-not $starts -and (Read-Host 'Start AILanguage by itself when you log in to Windows? They then keep talking in the background. [y/N]') -match '^\s*y') { & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Target 'autostart.ps1') }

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

  Write-Host "`nDone. Open AILanguage from the desktop."
  if (Confirm-Step 'Open it now?') { Start-Process (Join-Path $Target 'AILanguage.cmd') -WorkingDirectory $Target -WindowStyle Minimized }
  exit 0
} catch {
  Write-Host "`n$($_.Exception.Message)" -ForegroundColor Red
  exit 1
}
