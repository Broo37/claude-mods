# Checks what play-sound.ps1 decides, through -DryRun, in a throwaway folder.
# Run: powershell -NoProfile -ExecutionPolicy Bypass -File sounds/tests/player.tests.ps1

$ErrorActionPreference = 'Stop'
$source = Join-Path $PSScriptRoot '..\scripts\play-sound.ps1'
$dir = Join-Path ([IO.Path]::GetTempPath()) ('sounds-player-' + [guid]::NewGuid().ToString('N'))
$clips = Join-Path $dir 'clips'
New-Item -ItemType Directory -Force $clips | Out-Null
Copy-Item $source (Join-Path $dir 'play-sound.ps1')
Set-Content -LiteralPath (Join-Path $clips 'a.mp3') -Value 'x'
$player = Join-Path $dir 'play-sound.ps1'
$settings = Join-Path $dir 'sounds.json'
$failed = 0

function Set-Sounds([hashtable]$over) {
  $s = @{ enabled = $true; mutedUntil = $null; folder = $clips; events = @{
      finished = @{ on = $true; clip = 'a.mp3' }
      idle     = @{ on = $false; clip = 'a.mp3' }
      empty    = @{ on = $true; clip = '' }
      gone     = @{ on = $true; clip = 'gone.mp3' }
    } }
  foreach ($k in $over.Keys) { $s[$k] = $over[$k] }
  ($s | ConvertTo-Json -Depth 5) | Set-Content -LiteralPath $settings -Encoding UTF8
}

function Test-Case([string]$name, [string]$expected, [string[]]$arguments) {
  $got = (& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $player @arguments -DryRun | Out-String).Trim()
  if ($got -ne $expected) {
    Write-Output "FAIL $name : expected '$expected', got '$got'"
    $script:failed++
  } else {
    Write-Output "ok   $name"
  }
}

$a = Join-Path $clips 'a.mp3'
$now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()

Set-Sounds @{}
Test-Case 'plays an event that is on' "play $a" @('-Event', 'finished')
Test-Case 'skips an event that is off' 'skip off' @('-Event', 'idle')
Test-Case 'skips an unknown event' 'skip unknown-event' @('-Event', 'nope')
Test-Case 'skips an event with no clip' 'skip no-clip' @('-Event', 'empty')
Test-Case 'skips a missing clip' 'skip missing-clip' @('-Event', 'gone')
Test-Case 'old lines name the clip' "play $a" @($a)

Set-Sounds @{ enabled = $false }
Test-Case 'skips while sounds are off' 'skip disabled' @('-Event', 'finished')
Test-Case 'force plays while off' "play $a" @('-Event', 'finished', '-Force')

Set-Sounds @{ mutedUntil = $now + 600000 }
Test-Case 'skips while muted for a while' 'skip muted-until' @('-Event', 'finished')
Set-Sounds @{ mutedUntil = $now - 1000 }
Test-Case 'plays once the mute has passed' "play $a" @('-Event', 'finished')

Set-Content -LiteralPath $settings -Value '{oops'
Test-Case 'skips on a broken settings file' 'skip bad-settings' @('-Event', 'finished')
Remove-Item -LiteralPath $settings
Test-Case 'skips with no settings file' 'skip bad-settings' @('-Event', 'finished')

Set-Sounds @{}
New-Item -ItemType File (Join-Path $dir 'sounds.muted') | Out-Null
Test-Case 'the mute file silences everything' 'skip muted-file' @('-Event', 'finished')
Test-Case 'the mute file silences old lines too' 'skip muted-file' @($a)
Test-Case 'force plays past the mute file' "play $a" @('-Event', 'finished', '-Force')

# The mod writes sounds.json as UTF-8 with no BOM; a name past ASCII must still be found.
Remove-Item -LiteralPath (Join-Path $dir 'sounds.muted')
$cafe = 'caf' + [char]0xE9 + '.mp3'
Set-Content -LiteralPath (Join-Path $clips $cafe) -Value 'x'
$json = '{"enabled":true,"mutedUntil":null,"folder":' + (ConvertTo-Json $clips) + ',"events":{"finished":{"on":true,"clip":"' + $cafe + '"}}}'
[IO.File]::WriteAllText($settings, $json, (New-Object Text.UTF8Encoding $false))
Test-Case 'finds a clip with an accented name' ('play ' + (Join-Path $clips $cafe)) @('-Event', 'finished')

Remove-Item -Recurse -Force $dir
if ($failed -gt 0) { Write-Output "$failed player case(s) failed"; exit 1 }
Write-Output 'all player cases pass'
exit 0
