<#
.SYNOPSIS
  Builds a local DropFlow installer (Velopack) without publishing anything.
.EXAMPLE
  pwsh installer/build.ps1 -Version 0.1.0
  Output: Releases\DropFlow-win-Setup.exe and the update feed files.
#>
param(
  [Parameter(Mandatory)] [string] $Version,
  [string] $Configuration = "Release",
  # Reuse web/.desktop-tools as it is instead of rebuilding the offline Tools bundle (needs Node.js 24 otherwise).
  [switch] $ReuseTools
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

if (-not (Get-Command vpk -ErrorAction SilentlyContinue)) {
  Write-Host "Installing Velopack's packer (dotnet tool)..."
  dotnet tool install -g vpk
}

Remove-Item publish -Recurse -Force -ErrorAction SilentlyContinue
dotnet publish src/DropFlow.App -c $Configuration -r win-x64 --self-contained "-p:Version=$Version" -o publish/app
dotnet publish src/DropFlow.Cli -c $Configuration -r win-x64 --self-contained "-p:Version=$Version" -o publish/cli

# Helper programs ship inside the installer so users never download anything (FFmpeg, qpdf, Tesseract + Arabic data, 7-Zip's 7za.exe).
# A tools/engines folder fetched before 7-Zip was bundled lacks SevenZip: fetch again so every engine is present.
if (-not (Test-Path tools/engines/Ffmpeg/ffmpeg.exe) -or -not (Test-Path tools/engines/SevenZip/7za.exe)) { & "$root/tools/fetch-engines.ps1" }
Copy-Item tools/engines publish/app/engines -Recurse -Force
if (-not (Test-Path publish/app/engines/SevenZip/7za.exe)) { throw "7-Zip (engines\SevenZip\7za.exe) is missing from the app folder." }
Copy-Item LICENSE, THIRD-PARTY-NOTICES.md publish/app -Force

# The website's browser tools, offline, for the Tools window (web/scripts/desktop-tools.mjs; copied as tools-web\).
if (-not ($ReuseTools -and (Test-Path web/.desktop-tools/tools-index.json))) {
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw "Node.js is needed to build the Tools bundle (or pass -ReuseTools with web/.desktop-tools present)." }
  Push-Location web
  try {
    npm install --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw "npm install failed" }
    node scripts/desktop-tools.mjs
    if ($LASTEXITCODE -ne 0) { throw "the Tools bundle build failed" }
  } finally { Pop-Location }
}
Copy-Item web/.desktop-tools publish/app/tools-web -Recurse -Force

vpk pack --packId DropFlow --packTitle DropFlow --packVersion $Version `
  --packDir publish/app --mainExe DropFlow.exe --icon src/DropFlow.App/Assets/dropflow.ico

# The portable zip keeps its data beside the program: add the marker next to Update.exe (DataFolder.Resolve, outside "current").
$portable = Get-ChildItem Releases -Filter "*Portable.zip" -ErrorAction SilentlyContinue | Select-Object -First 1
if ($portable) {
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip = [System.IO.Compression.ZipFile]::Open($portable.FullName, 'Update')
  try { if (-not $zip.GetEntry('dropflow.portable')) { [void]$zip.CreateEntry('dropflow.portable') } } finally { $zip.Dispose() }
  Write-Host "Portable zip marked: $($portable.Name)"
}

Write-Host "`nDone. Installer: Releases\DropFlow-win-Setup.exe"
Write-Host "Unsigned builds trigger a Windows SmartScreen warning; see docs/release.md for signing."
