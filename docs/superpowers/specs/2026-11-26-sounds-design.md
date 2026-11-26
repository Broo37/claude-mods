# sounds: a sound-only manager mod (design)

## Why

Ten sound hooks play clips from `D:\Media\Music\notification`. Switching one off
or changing its clip means editing settings JSON by hand, in two accounts that
have already drifted (main has 10, personal has 3). During meetings the only way
to silence Claude was to close it. A stopgap mute file was added on 2026-11-26.

## Goals

- Mute everything in seconds, including "mute for a while" for a meeting.
- Turn each of the 10 sound events on or off.
- Pick the clip for each event from the clips in the folder.
- Changes take effect at once, in sessions already open, on both accounts.
- Offer a sound on every hook moment Claude Code has where a sound makes
  sense, not only the 10 in use today (added 2026-11-26).

## Non-goals

- Managing hooks other than sounds. The safety hooks (password guard,
  preflight gate, rg check) are never touched.
- A graphical app. A browser page or Electron tray app may come later on the
  same base.

## Anti-goals

- A change to the sound settings that breaks or edits any other part of the
  settings files.
- Sound stopping because a setting is wrong: a bad setting falls back to
  silence for that one event, and never to an error shown in Claude.

## Approaches considered

1. **Claude mod with `/config` rows and `/sound` commands (picked).** No extra
   app, it lives with the other mods, and the mute is two seconds away in Claude.
   The look is plain rows.
2. Local browser page: the nicest picker, but it must be started and it runs
   outside Claude.
3. Electron tray app: the fastest mute, but about 100 MB, always running, and
   the most to maintain.

All three share the same base, so 2 or 3 can be added later.

## Design

**Base: a shared sound settings file the player reads on every play.**
`C:\Users\admin\.claude\hooks\sounds.json`:

```json
{
  "enabled": true,
  "mutedUntil": null,
  "folder": "D:\\Media\\Music\\notification",
  "events": {
    "question":      { "on": true, "clip": "ehe-te-nandayo.mp3" },
    "finished":      { "on": true, "clip": "hutao-yahoo.mp3" },
    "permission":    { "on": true, "clip": "bruh.mp3" },
    "turn-failed":   { "on": true, "clip": "sad-fail-horn.mp3" },
    "command-failed":{ "on": true, "clip": "failed.mp3" },
    "session-start": { "on": true, "clip": "instructionLoaded-1911-reload.mp3" },
    "idle":          { "on": true, "clip": "ok-metal-slug-sound.mp3" },
    "session-end":   { "on": true, "clip": "tuwiw.mp3" },
    "subagent-start":{ "on": true, "clip": "saboteurcomics-oh-yeah-407752.mp3" },
    "subagent-done": { "on": true, "clip": "metal-slug-thank-you-tenkiu.mp3" }
  }
}
```

**Player.** `play-sound.ps1` takes an event name (`-Event finished`) instead of
a clip path. It stays silent when `enabled` is false, `mutedUntil` is in the
future, the event is off or unknown, the clip is missing, or `sounds.muted`
exists (the stopgap keeps working). Otherwise it plays as today, in the
background. A path argument still works, so old hook lines keep playing.

**Hooks.** In both accounts' settings, each sound hook line changes only its
argument, from the clip path to the event name. The personal account gets the
7 events it is missing, so both accounts match. Matchers stay as they are. No
other hook line is touched.

**All possible moments.** The installed Claude Code (read from the binary on
2026-11-26) has 34 hook events. They fall in three groups:

- *Calm* (fire now and then): installed in both accounts up front, off and
  with no clip until picked, so switching one on works at once.
  UserPromptSubmit, UserPromptExpansion, SessionStart, SessionEnd, Stop,
  StopFailure, Notification, PermissionRequest, PermissionDenied,
  SubagentStart, SubagentStop, PreCompact, PostCompact, PreModelSwitch,
  PostModelSwitch, TeammateIdle, TaskCreated, TaskCompleted, Elicitation,
  ElicitationResult, InstructionsLoaded, CwdChanged, DirectoryAdded, plus the
  existing narrowed rows (question = PreToolUse on AskUserQuestion,
  command-failed = PostToolUseFailure on Bash|PowerShell).
- *Busy* (fire on every tool call or file change): PreToolUse, PostToolUse,
  PostToolUseFailure (any tool), PostToolBatch, FileChanged, MessageDisplay.
  Each starts a PowerShell process per firing, which this machine can't spare,
  so their hook line is added only when switched on, and removed when switched
  off. The row says the change applies from the next session.
- *Never offered*: WorktreeCreate and WorktreeRemove (a hook there takes over
  the worktree step), ConfigChange (fires on the mod's own writes and can
  block a change), Setup and PreSkillShellCommand (maintenance or gate hooks).

Each calm event also gets its matchers left open; narrowed variants beyond the
two above are out of scope for now. The builder confirms each event's
behavior against the Claude Code hooks docs before installing it.

**Mod `sounds`** in this repo, enabled in both accounts:

- `/config` row: a master "Sounds" on/off. (Per-event rows were dropped while
  planning: the mod API can't list the folder in a `/config` dropdown, and 62
  rows would bury the other mods' settings. Per-event on/off and the clip
  picker live in `/sound`, which pages through the clips.)
- `/sound mute [30m|1h|...]`, `/sound unmute`, `/sound test <event>`,
  `/sound` (shows what is on, what is muted, and until when).
- The file is the single source of truth. On load the mod reads the file and
  sets its rows to match it. On a row change or a command it writes the file.
  So the two accounts can't disagree for long.

## Left to the builder

- How the clip row lists the folder (a `config.describe` hook filling the
  options, or a fixed list refreshed when the mod loads).
- Writing the file without a race between two sessions (write a temp file,
  then rename it).
- Tests for the file read/write and the mute-until logic.
