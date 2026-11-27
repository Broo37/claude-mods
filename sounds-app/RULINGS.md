# Rulings

Decisions taken while building the sounds app where the plan, the spec or the
tools left a gap.

- Ruling: package.json has a `postinstall` that runs `bun node_modules/electron/install.js` — Electron 45 no longer downloads its binary on install (it has no postinstall; it fetches on first run of its CLI), so `bun install` alone would leave no `electron.exe` and `/sound app` would keep saying "not installed" — cost if wrong: one extra download step at install, harmless if Electron already has its binary.
- Ruling: a change on a bad `sounds.json` returns the unchanged view (no throw), and the window shows the banner from `isBad` — the plan allows "throws or returns unchanged view"; returning keeps IPC simple and the file is still never written — cost if wrong: none for the file; a caller that expected an error must check `isBad`.
- Ruling: the window never writes `sounds.json` just by reading it (a missing file shows the defaults and is created on the first change), and it does not seed from settings.json as `/sound` does — the spec says the window reads and edits the file, and seeding belongs to the mod's start — cost if wrong: on a machine where the mod never started, the window shows every moment off until the mod's first start seeds the clips.
- Ruling: Unmute in the window sets `enabled: true, mutedUntil: null` and leaves `sounds.muted` alone; the mute file has its own Remove button — the spec lists them separately and the plan says the mute file is deleted only on the user's click on that — cost if wrong: one extra click when both are set (the notice stays visible).
- Ruling: `--smoke` and `--shot` runs skip the single-instance lock — a check run must neither be swallowed by, nor steal focus from, a window the user already has open — cost if wrong: two windows can exist while a check runs, for at most 15 s.
- Ruling: the smoke check passes only when the renderer reports one drawn row per moment in `EVENTS` (31), not merely a loaded page — the spec leaves the proof to the builder; counting rows proves the preload, IPC, store read and renderer all worked — cost if wrong: none beyond a stricter check.
- Ruling: the clip URL helpers live in `src/clip-link.ts` (no Node imports) and `src/clip-url.ts` re-exports them beside `resolveClip` — the preload runs sandboxed and cannot load `node:path` — cost if wrong: one extra small file.
- Ruling: main finds its files with `app.getAppPath()/dist`, not `__dirname` — `bun build` bakes `__dirname` in as the source folder — cost if wrong: none while the app runs from its folder, as the spec says it does.
