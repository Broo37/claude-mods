param(
  [Parameter(Position = 0)][string]$Path,
  [string]$Event,
  [switch]$Force,
  [switch]$DryRun
)

# The player every sound hook calls; the sounds mod copies it into
# ~/.claude/hooks and keeps it up to date. Do not edit that copy.
#
#   -Event <key>  look the clip up in sounds.json next to this script
#   <path.mp3>    play that clip (hook lines from before the mod)
#   -Force        play even while muted or off (/sound test)
#   -DryRun       print "play <path>" or "skip <reason>" instead of playing
#
# Fire-and-forget: playback goes to a detached hidden process, so the hook
# never waits for the clip. Anything wrong means silence, never an error.

function Stop-Silent([string]$reason) {
  if ($DryRun) { Write-Output "skip $reason" }
  exit 0
}

# Mute switch: while this file exists, every sound stays silent.
if (-not $Force -and (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'sounds.muted'))) { Stop-Silent 'muted-file' }

if (-not [string]::IsNullOrWhiteSpace($Event)) {
  try {
    $sounds = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'sounds.json') -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
  } catch {
    Stop-Silent 'bad-settings'
  }
  if ($null -eq $sounds) { Stop-Silent 'bad-settings' }

  if (-not $Force) {
    if ($sounds.enabled -eq $false) { Stop-Silent 'disabled' }
    $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    if ($sounds.mutedUntil -is [ValueType] -and $now -lt [double]$sounds.mutedUntil) { Stop-Silent 'muted-until' }
  }

  $one = $null
  if ($null -ne $sounds.events) { $one = $sounds.events.PSObject.Properties[$Event] }
  if ($null -eq $one) { Stop-Silent 'unknown-event' }
  if (-not $Force -and $one.Value.on -ne $true) { Stop-Silent 'off' }
  $clip = [string]$one.Value.clip
  if ([string]::IsNullOrWhiteSpace($clip)) { Stop-Silent 'no-clip' }
  $Path = if ([IO.Path]::IsPathRooted($clip)) { $clip } else { Join-Path ([string]$sounds.folder) $clip }
}

if ([string]::IsNullOrWhiteSpace($Path) -or -not (Test-Path -LiteralPath $Path)) { Stop-Silent 'missing-clip' }

if ($DryRun) { Write-Output "play $Path"; exit 0 }

$escapedPath = $Path.Replace("'", "''")
$playerScript = @"
`$Path = '$escapedPath'
Add-Type -Namespace WinMM -Name Native -MemberDefinition '[System.Runtime.InteropServices.DllImport("winmm.dll", CharSet=System.Runtime.InteropServices.CharSet.Auto)] public static extern int mciSendString(string command, System.Text.StringBuilder returnValue, int returnLength, System.IntPtr callback);'
`$alias = "snd" + [guid]::NewGuid().ToString("N")
`$openCmd = 'open "' + `$Path + '" type mpegvideo alias ' + `$alias
`$playCmd = 'play ' + `$alias + ' wait'
`$closeCmd = 'close ' + `$alias
try {
    [WinMM.Native]::mciSendString(`$openCmd, `$null, 0, [System.IntPtr]::Zero) | Out-Null
    [WinMM.Native]::mciSendString(`$playCmd, `$null, 0, [System.IntPtr]::Zero) | Out-Null
} finally {
    [WinMM.Native]::mciSendString(`$closeCmd, `$null, 0, [System.IntPtr]::Zero) | Out-Null
}
"@

$encodedCommand = [Convert]::ToBase64String([System.Text.Encoding]::Unicode.GetBytes($playerScript))
Start-Process -FilePath "powershell.exe" -ArgumentList @('-NoProfile', '-NonInteractive', '-EncodedCommand', $encodedCommand) -WindowStyle Hidden | Out-Null
