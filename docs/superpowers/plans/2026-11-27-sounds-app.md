# Sounds App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An Electron window that shows and edits `~/.claude/hooks/sounds.json` for the sounds mod, with plain explanations of each moment and playable clips.

**Architecture:** `sounds-app/` beside `sounds/` in this repo. Pure logic (store, explanations) in plain TS tested with `bun test`; Electron main + preload + renderer bundled by `bun build` into `sounds-app/dist/`. The mod gains `/sound app`.

**Tech Stack:** Electron (exact pinned version), TypeScript, Bun (build, tests), no UI framework. Windows only.

**Spec:** `docs/superpowers/specs/2026-11-27-sounds-app-design.md`

## Global Constraints

- Never write `settings.json`. Write only `sounds.json` (and `sounds.json.bad` on Reset), and delete only `sounds.muted` on the user's click.
- The written text is always exactly `showSounds(sounds)` from `sounds/hooks/settings-file.ts`; import `EVENTS`, `parseSounds`, `showSounds`, `withEvent`, `parseDuration`, `isMutedNow`, `defaults` from `../sounds/hooks/*`, never copy them.
- Paths: sounds file `%USERPROFILE%\.claude\hooks\sounds.json`, mute file `%USERPROFILE%\.claude\hooks\sounds.muted`. Clips: `.mp3` in `sounds.folder`.
- No sound plays except on a Play click.
- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` where the preload allows.
- Search with `rg` or the Grep tool, never `grep`/`egrep`/`fgrep`/`git grep`.
- Existing mod suite stays green: `claude plugin test sounds` (58 tests) and `claude plugin validate sounds`.
- Commit after each task; messages end with the attribution lines given in the session.

## Review Focus

1. A `/sound` change made while the window is open must survive the window's next save (re-read before every write).
2. A broken `sounds.json`: the window must not overwrite it silently; banner + Reset keeps `.bad`.
3. The clip protocol must not serve anything outside the clips folder (`..`, absolute paths, non-mp3).
4. A clips folder that doesn't exist or is empty: the window says so instead of a blank grid.
5. A moment whose clip is missing from the folder: marked missing, Play disabled, no crash.

---

### Task 1: Scaffold and the explanations table

**Files:** Create `sounds-app/package.json`, `sounds-app/tsconfig.json`, `sounds-app/.gitignore` (`node_modules`, `dist`), `sounds-app/src/explain.ts`, `sounds-app/tests/explain.test.ts`.

**Produces:** `export const EXPLAIN: Record<string, { when: string; picture: string[] }>`; `picture` is 3–6 terminal lines, one of which ends with `◄ plays here`.

- [ ] Write `tests/explain.test.ts`: every `EVENTS` key has an entry; no extra keys; `when` non-empty and under 220 chars; `picture` has 3–6 lines and exactly one contains `◄ plays here`.
- [ ] `bun test` in `sounds-app` → FAIL (no module).
- [ ] Write `explain.ts` with all 31 entries, true to each hook (see the matchers in `sounds/hooks/events.ts`: e.g. `permission` skips AskUserQuestion; `command-failed` is Bash/PowerShell only; `session-end` is logout/exit/resume/clear; busy ones fire on every call).
- [ ] `bun test` → PASS. Scripts in package.json: `test`, `build`, `start`, `smoke`, `shortcut`.
- [ ] Commit `feat(sounds-app): scaffold and the moment explanations`.

### Task 2: The store

**Files:** Create `sounds-app/src/store.ts`, `sounds-app/tests/store.test.ts`.

**Produces:**
- `type Change = { kind: 'event'; key: string; on?: boolean; clip?: string } | { kind: 'enabled'; value: boolean } | { kind: 'mute'; duration: string | null } | { kind: 'unmute' } | { kind: 'folder'; path: string }` (`mute` with `null` = until unmuted, i.e. `enabled: false`; `unmute` = `enabled: true, mutedUntil: null`).
- `type View = { sounds: Sounds; isBad: boolean; clips: string[]; isFolderMissing: boolean; isMuteFile: boolean }`
- `readView(dir: HooksPaths): Promise<View>`; `applyChange(paths, change, now): Promise<View>` (re-reads, applies, writes atomically: write `sounds.json.tmp-<pid>` then rename); `resetBad(paths): Promise<View>` (writes `.bad` copy then defaults); `removeMuteFile(paths)`.
- `type HooksPaths = { sounds: string; muted: string }`; `pathsFor(home: string): HooksPaths`.

- [ ] Tests (temp dir per test): change keeps an outside edit made between two reads; written text equals `showSounds`; bad file → `applyChange` refuses (throws or returns unchanged view, file text unchanged); `resetBad` leaves `.bad` with the old text; clips sorted, `.mp3` only, case-insensitive extension; missing folder → `isFolderMissing`; `mute '30m'` sets `mutedUntil = now + 1_800_000`; no temp file left behind.
- [ ] Run → FAIL; implement; run → PASS. Commit `feat(sounds-app): the store`.

### Task 3: Electron main, preload, clip protocol

**Files:** Create `sounds-app/src/main.ts`, `sounds-app/src/preload.ts`, `sounds-app/src/clip-url.ts`, `sounds-app/tests/clip-url.test.ts`, `sounds-app/build.ts`.

**Produces:** preload exposes `window.sounds = { view(): Promise<View>; change(c: Change): Promise<View>; reset(): Promise<View>; removeMuteFile(): Promise<View>; pickFolder(): Promise<View>; onOutsideChange(cb: (v: View) => void): void; clipUrl(name: string): string }`. Protocol `clip://` serves `<folder>\<name>` only when `resolveClip(folder, name)` returns a path.

- [ ] `tests/clip-url.test.ts` for `resolveClip(folder, name): string | null`: plain `a.mp3` → joined path; `..\x.mp3`, `C:\x.mp3`, `a.wav`, `sub\a.mp3`, empty → null.
- [ ] FAIL → implement → PASS.
- [ ] `main.ts`: single-instance lock (second launch focuses), window ~1100×720, follows system theme, polls the file every 1000 ms and sends `outside-change` when its text changed, `--smoke` flag: load the window, wait for the renderer's `ready` IPC, print `smoke ok` and quit 0 (quit 1 after 15 s).
- [ ] `build.ts` bundles main/preload (target node, `electron` external) and renderer (target browser) into `dist/`, copies `index.html` and `style.css`.
- [ ] `bun run build` then `bun run smoke` → prints `smoke ok`, exit 0. Commit.

### Task 4: The window

**Files:** Create `sounds-app/src/index.html`, `sounds-app/src/style.css`, `sounds-app/src/renderer.ts`.

Layout per the spec: top bar (master switch, mute 30m/1h/2h/until I unmute, Unmute, muted-until text, mute-file notice + Remove), left moment rows (switch, label, clip name or "no clip", missing mark; busy group below a heading), right detail (label, key in small text, switch, `when`, terminal picture in a dark monospace block, current clip + Play, clip grid with Play and Use per clip, folder path + Change…). Bad-file banner disables every control except Reset. Empty/missing folder message in the grid. Selecting a row never plays. Only one clip plays at a time; Play on a playing clip stops it.

- [ ] Build, `bun run smoke` → `smoke ok`.
- [ ] Launch with `bun run start`, take a screenshot of the window (Electron `webContents.capturePage` behind a `--shot <path>` flag is fine) and check it against the spec layout.
- [ ] Commit `feat(sounds-app): the window`.

### Task 5: Open it from Claude Code, shortcut, docs

**Files:** Modify `sounds/hooks/command.ts` (the `app` verb via a new optional `Io.openApp?(): Promise<string>`), `sounds/hooks/register.tsx`, `sounds/tests/command.test.ts`; create `sounds-app/scripts/shortcut.ps1`; modify `README.md` (sounds card: the app), `sounds/.claude-plugin/plugin.json` version 0.3.0.

- [ ] Test in `command.test.ts`: `/sound app` with `openApp` returning text → that text; without `openApp` → `'The sounds app opens from Claude Code only.'`. FAIL → implement → PASS.
- [ ] `register.tsx` `openApp`: app dir = `<plugin.root>\..\sounds-app`; if `node_modules\electron\dist\electron.exe` or `dist\main.js` is missing, return the install text: `The app isn't installed yet. Run once:` + `cd "<dir>"; bun install; bun run build`. Else `cmd.exe /c start "" "<electron.exe>" "<dir>"` and return `Opening the sounds app.`
- [ ] `shortcut.ps1` makes `Sounds.lnk` on the desktop pointing at electron.exe with the app dir as argument.
- [ ] `claude plugin test sounds`, `claude plugin validate sounds`, `bun test` in sounds-app, `bun run smoke` all green. Commit `feat(sounds): 0.3.0, /sound app opens the window`.
