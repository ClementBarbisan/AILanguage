# Starts Ollama if needed, then AILanguage, and opens the page. Closing the window stops AILanguage.
param([switch]$OllamaOnly, [switch]$NoBrowser)
function Test-Page($url) { try { return (Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 4).Content } catch { return $null } }

if ((Get-Command ollama -ErrorAction SilentlyContinue) -and -not (Test-Page 'http://127.0.0.1:11434/api/version')) {
  Start-Process ollama -ArgumentList 'serve' -WindowStyle Hidden
  for ($i = 0; $i -lt 15 -and -not (Test-Page 'http://127.0.0.1:11434/api/version'); $i++) { Start-Sleep 1 }
}
if ($OllamaOnly) { return }

# Installed, the app lies next to this file. In the project folder it is one level up.
$app = if (Test-Path (Join-Path $PSScriptRoot 'server.js')) { $PSScriptRoot } else { Split-Path $PSScriptRoot -Parent }
$port = if ($env:PORT) { $env:PORT } else { 4173 }
$page = "http://localhost:$port/language"
$check = "http://127.0.0.1:$port/language"   # quicker than the name "localhost"
if ((Test-Page $check) -match 'AILanguage') {
  Write-Host 'AILanguage is already running.'
  if (-not $NoBrowser) { Start-Process $page }
  exit 0
}
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Write-Host 'Node.js is missing. Run the installer again.'; exit 1 }
$server = Start-Process node -ArgumentList 'server.js' -WorkingDirectory $app -NoNewWindow -PassThru
$null = $server.Handle   # keeps the exit code available
for ($i = 0; $i -lt 20 -and -not $server.HasExited -and -not (Test-Page $check); $i++) { Start-Sleep -Milliseconds 500 }
if ($server.HasExited) { Write-Host "AILanguage could not start. Port $port may be in use by another program."; exit 1 }
if (-not $NoBrowser) { Start-Process $page }
Write-Host 'Close this window to stop AILanguage.'
$server.WaitForExit()
exit $server.ExitCode
