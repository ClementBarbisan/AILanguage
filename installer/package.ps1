# Builds dist\AILanguage-Setup.zip, which can be given to others. It never contains conversations, notes or a language.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$dist = Join-Path $root 'dist'; $stage = Join-Path $dist 'AILanguage-Setup'; $zip = "$stage.zip"
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Force (Join-Path $stage 'installer') | Out-Null
Get-ChildItem $root -File | Where-Object { ($_.Extension -in '.js', '.html' -and $_.Name -notlike '*.test.js') -or $_.Name -in 'package.json', 'README.md', 'Install AILanguage.cmd' } | Copy-Item -Destination $stage
Get-ChildItem $PSScriptRoot -File | Where-Object { $_.Name -ne 'package.ps1' } | Copy-Item -Destination (Join-Path $stage 'installer')
Compress-Archive -Path $stage -DestinationPath $zip -Force
Remove-Item $stage -Recurse -Force
Write-Host "Built $zip ($([math]::Round((Get-Item $zip).Length / 1KB)) KB)"
