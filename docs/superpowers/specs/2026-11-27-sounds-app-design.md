# Sounds app: a window for the sounds mod

## Intent

`/sound` works, but in a terminal its lists stack into a wall of text, clips
can't be browsed or heard before picking, and nothing says what a moment is.
The user wants a desktop window to set the sounds instead: every moment as a
clear row, a plain explanation of what each moment is and when it fires with a
picture of the terminal at that moment, and every clip playable before it is
chosen.

## Goals

- One window (Electron) that shows and edits `~/.claude/hooks/sounds.json`, the
  file the sounds mod and its player already read on every play. A change in
  the window counts at once, in every open session of both accounts.
- Left: the 31 moments as rows with an on/off switch, calm ones first, the six
  busy ones grouped under "Busy: fires on every tool call".
- Right, for the selected moment: its name and switch; what it is and when it
  fires in one or two plain sentences; a picture of the terminal at that
  moment (a few monospace lines with a `◄ plays here` marker); its clip with a
  Play button; a grid of every clip in the folder, each playable, with "Use"
  to make it the moment's clip.
- Top bar: the master switch (`enabled`), mute for 30m / 1h / 2h / until I
  unmute, Unmute, and "Muted until HH:MM" while muted. If `sounds.muted` (the
  mute file) exists, say so and offer to remove it.
- The clips folder shown, with "Change…" (a folder picker).
- `/sound app` in Claude Code opens the window; a desktop shortcut opens it
  without Claude Code.

## Non-goals

- No installer or packaged `.exe`: it runs from the repo with Electron.
- No editing of `settings.json`, ever. No triggering real moments in a real
  session: the terminal picture is a picture.
- No clip editing, recording or downloading. `.mp3` only, as the mod.

## Anti-goals (a failure even if it works)

- Breaking the player: the file must stay exactly the format
  `sounds/hooks/settings-file.ts` defines (`showSounds` output).
- Losing a change made with `/sound` while the window is open.
- Playing a sound on its own (on start, on selecting a row). Sound only on a
  Play click.

## Approaches

1. **Electron app inside claude-mods, sharing the mod's code** (chosen). The
   moment table (`sounds/hooks/events.ts`) and the file rules
   (`sounds/hooks/settings-file.ts`) are imported, never copied, so a moment
   added to the mod appears in the window.
2. Electron app in its own folder (`claude-settings`): its own copy of the
   table, which drifts.
3. A browser page served by Bun: same screen, no 150 MB Electron, but a tab
   rather than an app window; the user asked for a window.

The user picked 1.

## Decided

- **Where:** `claude-mods/sounds-app/`, beside `sounds/`, not inside it: the
  plugin folder stays free of `node_modules`. Imports `../sounds/hooks/*.ts`.
- **Stack:** Electron (exact version pinned), TypeScript, no UI framework.
  `bun build` bundles main, preload and renderer into `sounds-app/dist/`.
  Context isolation on, node integration off, a preload exposing a small typed
  API.
- **Reading and writing:** every change re-reads the file, applies one change
  with the shared `withEvent` / field updates, and writes `showSounds(...)`
  through a temp file and rename, so a `/sound` change in between is kept and
  the player never reads half a file. The window polls the file (about once a
  second) and redraws when it changes outside.
- **A bad file** (`parseSounds` says `isBad`): a banner says it can't be read
  and editing is off; "Reset" keeps the text as `sounds.json.bad` first, as the
  mod does, then writes the defaults.
- **Playing a clip:** in the window itself, through an `<audio>` element fed
  by a custom protocol that serves only `.mp3` files from the clips folder.
- **Explanations and pictures:** one table in the app, keyed by moment key,
  with a test that every moment in `EVENTS` has one. Wording must be true to
  Claude Code's behaviour for that hook.
- **Opening:** `/sound app` starts the app detached (`cmd /c start`); if it
  isn't installed or built yet, it replies with the commands to do that. A
  script makes a desktop shortcut. One window only (a second open focuses it).
- **Look:** follows the Windows light/dark setting; large, readable rows.

## Left to the builder

File layout inside `sounds-app/`, IPC names, CSS, the exact wording of the
explanations (true to the hook), and how the smoke check proves the window
loaded.
