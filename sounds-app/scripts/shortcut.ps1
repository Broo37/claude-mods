# Makes Sounds.lnk on the desktop: it opens the sounds window without Claude
# Code. Run once after `bun install; bun run build` (bun run shortcut).
#   -Desktop <folder>  put the shortcut there instead (for a check)
param([string]$Desktop = [Environment]::GetFolderPath('Desktop'))

$ErrorActionPreference = 'Stop'
$app = Split-Path -Parent $PSScriptRoot
$electron = Join-Path $app 'node_modules\electron\dist\electron.exe'
if (-not (Test-Path -LiteralPath $electron) -or -not (Test-Path -LiteralPath (Join-Path $app 'dist\main.js'))) {
    Write-Output "The app isn't installed yet. Run once:"
    Write-Output "cd `"$app`"; bun install; bun run build"
    exit 1
}

$link = Join-Path $Desktop 'Sounds.lnk'
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($link)
$shortcut.TargetPath = $electron
$shortcut.Arguments = "`"$app`""
$shortcut.WorkingDirectory = $app
$shortcut.IconLocation = "$electron,0"
$shortcut.Description = 'Sounds: set the notification sounds of Claude Code'
$shortcut.Save()
Write-Output "Made $link"
