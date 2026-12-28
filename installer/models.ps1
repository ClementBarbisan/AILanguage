# Checks which Gemma models are on this computer, offers the download only if one is missing, and makes sure
# that the model runs on the graphics card. The result is kept in gpu.json, next to the app. Can be run again.
param([string]$Url = 'http://127.0.0.1:11434')
$ErrorActionPreference = 'Stop'
$models = @('gemma3:4b')   # the same list as in thinker.js: the app uses the first one it finds
$app = if (Test-Path (Join-Path $PSScriptRoot 'server.js')) { $PSScriptRoot } else { Split-Path $PSScriptRoot -Parent }
$settings = Join-Path $app 'gpu.json'

function Get-Models { return @((Invoke-RestMethod "$Url/api/tags" -TimeoutSec 10).models) }
function Get-Size($bytes) { return "$([math]::Round($bytes / 1e9, 1)) GB" }
# The card with the most memory of its own. Windows' usual answer (AdapterRAM) stops at 4 GB, the registry does not.
function Get-Card {
  Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}\0*' -ErrorAction SilentlyContinue |
    Where-Object { $_.'HardwareInformation.qwMemorySize' } |
    ForEach-Object { [pscustomobject]@{ Name = $_.DriverDesc; Memory = [double]$_.'HardwareInformation.qwMemorySize' } } |
    Sort-Object Memory -Descending | Select-Object -First 1
}
# Loads the model as the app does and writes a little. Gives the speed, and the part that is on the card.
function Measure-Model($name, $layers) {
  $options = @{ num_ctx = 8192; num_predict = 50; temperature = 0 }
  if ($layers) { $options.num_gpu = $layers }
  $body = @{ model = $name; prompt = 'Write a long story about a river.'; stream = $false; keep_alive = '1m'; options = $options } | ConvertTo-Json
  try {
    $r = Invoke-RestMethod "$Url/api/generate" -Method Post -Body $body -ContentType 'application/json' -TimeoutSec 180
    # A model made from this one (such as another project's) shares its weights: Ollama may list them under that name.
    $names = @($name) + @(Get-Models | Where-Object { $_.details.parent_model -eq $name } | ForEach-Object { $_.name })
    $loaded = @((Invoke-RestMethod "$Url/api/ps" -TimeoutSec 10).models) | Where-Object { $_.name -in $names } | Sort-Object { $_.name -ne $name } | Select-Object -First 1
    if (-not $loaded -or -not $r.eval_duration) { return $null }
    return [pscustomobject]@{ Speed = [math]::Round($r.eval_count / ($r.eval_duration / 1e9), 1); OnCard = [math]::Round(100 * $loaded.size_vram / $loaded.size) }
  } catch { return $null }
}

try {
  # 1. Is a model here already?
  try { $here = Get-Models } catch { Write-Host 'Ollama does not answer, so the models can not be checked. Start Ollama, then try again.'; exit 1 }
  Write-Host "`nLooking for Gemma on this computer:"
  foreach ($name in $models) {
    $found = $here | Where-Object { $_.name -eq $name }
    Write-Host "  $name  $(if ($found) { "already here ($(Get-Size $found.size))" } else { 'not here' })"
  }
  $card = Get-Card
  Write-Host "Graphics card: $(if ($card) { "$($card.Name), $([math]::Round($card.Memory / 1GB)) GB" } else { 'none found' })"

  if ($models[0] -in $here.name) { Write-Host 'Nothing to download.' }
  else {
    $question = "Download $($models[0]) now? It is about 3.3 GB, and works best with a graphics card of 6 GB or more."
    if ((Read-Host "$question [Y/n]") -notmatch '^\s*n') {
      & ollama pull $models[0] | Out-Host
      if ($LASTEXITCODE -ne 0) { Write-Host "The download failed. Try again later with: ollama pull $($models[0])" }
      $here = Get-Models
    }
  }

  # 2. Does it run on the graphics card?
  $use = $models | Where-Object { $_ -in $here.name } | Select-Object -First 1
  if (-not $use) { Write-Host 'Without a model, Nova and Rook can not think.'; exit 0 }
  Write-Host "Testing where $use runs. This can take a minute..."
  $usual = Measure-Model $use
  if (-not $usual) { Write-Host 'The test did not work. AILanguage leaves the choice to Ollama.'; Remove-Item $settings -Force -ErrorAction SilentlyContinue; exit 0 }
  Write-Host "  Ollama's own choice: $($usual.OnCard)% on the graphics card, $($usual.Speed) tokens per second."
  $layers = $null
  $size = ($here | Where-Object { $_.name -eq $use }).size
  if ($usual.OnCard -lt 100 -and $card -and $size -lt $card.Memory) {
    # Ollama keeps a wide margin. If the whole model fits anyway, that is much faster. Measured, not assumed.
    $all = Measure-Model $use 99
    if ($all) { Write-Host "  All of it on the card: $($all.OnCard)% on the graphics card, $($all.Speed) tokens per second." } else { Write-Host '  All of it on the card: does not work here.' }
    if ($all -and $all.OnCard -gt $usual.OnCard -and $all.Speed -gt 1.1 * $usual.Speed) { $layers = 99 }
  }
  if ($layers) {
    @{ model = $use; num_gpu = $layers } | ConvertTo-Json | Set-Content $settings -Encoding ASCII
    Write-Host "AILanguage will put all of $use on the graphics card."
  } else {
    Remove-Item $settings -Force -ErrorAction SilentlyContinue
    if ($usual.OnCard -eq 100) { Write-Host "$use already runs on the graphics card. Nothing to change." }
    elseif ($usual.OnCard -gt 0) { Write-Host "$use does not fit better on this graphics card. Ollama keeps dividing it between the card and the processor." }
    elseif ($card) { Write-Host "$use runs on the processor, which is slow. Ollama can not use this graphics card: it may be too small or not supported, or its driver may be too old." }
    else { Write-Host "$use runs on the processor, which is slow." }
  }
  exit 0
} catch {
  Write-Host "The model check stopped: $($_.Exception.Message)"
  exit 1
}
