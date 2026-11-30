param(
  [string]$Name = "Cutline"
)

$ErrorActionPreference = "Stop"

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$Target = Join-Path $ProjectRoot "start.cmd"

if (-not (Test-Path $Target)) {
  throw "start.cmd was not found at $Target"
}

$Desktop = [Environment]::GetFolderPath("Desktop")
$LinkPath = Join-Path $Desktop "$Name.lnk"

$Shell = New-Object -ComObject WScript.Shell
$Shortcut = $Shell.CreateShortcut($LinkPath)
$Shortcut.TargetPath = $Target
$Shortcut.WorkingDirectory = $ProjectRoot
$Shortcut.Description = "Cutline - local video editor"
$Shortcut.WindowStyle = 1

$Icon = Join-Path $ProjectRoot "public\icons\cutline.ico"
if (Test-Path $Icon) {
  $Shortcut.IconLocation = "$Icon,0"
}
$Shortcut.Save()

Write-Host "Shortcut created: $LinkPath"
Write-Host "Double-click it to start Cutline."
