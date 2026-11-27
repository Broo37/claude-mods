# Rulings

Decisions taken while building the sounds app where the plan, the spec or the
tools left a gap.

- Ruling: package.json has a `postinstall` that runs `bun node_modules/electron/install.js` — Electron 45 no longer downloads its binary on install (it has no postinstall; it fetches on first run of its CLI), so `bun install` alone would leave no `electron.exe` and `/sound app` would keep saying "not installed" — cost if wrong: one extra download step at install, harmless if Electron already has its binary.
