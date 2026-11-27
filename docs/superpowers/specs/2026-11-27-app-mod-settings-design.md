# Sounds app: a Mod settings tab with staging and Apply

## Intent

The sounds app (`sounds-app/`) made sounds easy to set. The user wants the
same window to set the options of their own mods, the ones in this repo,
instead of `/config`. Those options live in Claude Code's `settings.json`,
which also holds permissions, safety hooks and the model, so a change must
never reach it unchecked: it goes to a staging file first, and only an Apply
the user presses, after every check passes, writes Claude's file.

## Goals

- A second tab, **Mod settings**, beside **Sounds** (the window title becomes
  "Claude Mods").
- Lists the mods of this repo's `.claude-plugin/marketplace.json` that declare
  `userConfig` in their `plugin.json`, except `sounds` (its one option is the
  Sounds tab's master switch, kept in step by the mod itself). Today: clawd-mods,
  deck, status-band, spinner, rainbow-prompt.
- An account switch: **Personal** (`C:\Users\admin\.claude-personal\settings.json`,
  plugin key `<name>@inline`) and **Team** (`C:\Users\admin\.claude\settings.json`,
  plugin key `<name>@claude-mods`). A mod not loaded in that account shows
  greyed with "not on in this account" (Personal: its folder name is not in
  `env.CLAUDE_CODE_PLUGIN_DIRS`; Team: `enabledPlugins["<name>@claude-mods"]`
  is not true).
- Per mod, each option as a control from its `userConfig` entry: `boolean` → a
  switch; `string` with `options` → a choice; plain `string` → a text field;
  `number` → a number field (with `min`/`max` when given). Its `title`,
  `description` and default are shown; the current value is
  `pluginConfigs["<key>"].options[<option>]`, else the default.
- Editing changes nothing in Claude's files: it stages. A bar at the bottom
  reads "N changes waiting · Review & Apply · Discard". Staged values survive
  closing the app.
- **Review & Apply** lists every staged change (account · mod · option · old →
  new), runs the checks, and on Apply writes each account's `settings.json`.
  After it: "Applied. New sessions use it; a session already open may need
  /reload-plugins or a restart."

## Non-goals

- Mods outside this repo (prismantis, flightdeck, filetree...), and the
  `.claude-ds` account.
- Options marked `sensitive` (never shown or written).
- Editing anything in `settings.json` other than
  `pluginConfigs["<key>"].options.<option>`.

## Anti-goals

- A write that changes anything outside those option paths: permissions,
  hooks, env, model, other plugins' configs. The check must prove this.
- A broken or half-written `settings.json`.
- Applying without the user pressing Apply.

## Approaches

1. **Stage, check, Apply** (chosen by the user): staging file + explicit Apply.
2. Apply each change as soon as it passes: fewer clicks, but no review and one
   write per click to the file that matters most.

## Decided

- **Staging file:** `%USERPROFILE%\.claude\mods-app\staging.json`, shape
  `{ "personal": { "<key>": { "<option>": value } }, "team": { ... } }`.
  Written atomically (temp + rename, as the sounds store does). A staged value
  equal to the current one is dropped.
- **Checks before writing an account's file** (all must pass, else nothing is
  written for that account and the review shows why):
  1. the current `settings.json` parses as JSON (else: "can't read, fix it
     first");
  2. each staged value fits its `userConfig` entry (type; one of `options`;
     number within `min`/`max`);
  3. after applying, the new object equals the old one except at the staged
     option paths (deep compare with those paths removed);
  4. the new text parses back to the new object.
- **Write:** re-read the file right before writing (apply onto the fresh copy),
  keep a timestamped backup `settings.json.mods-backup-<yyyyMMdd-HHmmss>`
  (keep the newest 5), write temp + rename with the same EPERM/EBUSY retry the
  sounds store uses, keep the file's line endings, 2-space JSON plus a final
  newline. On success remove that account's entries from staging.
- **Code layout:** pure logic (catalog of mods from the repo, staging, checks,
  apply) in plain TS under `sounds-app/src/mods/`, tested with `bun test` on
  temp folders; IPC added beside the sounds API; the renderer gains the tab.
  Mod catalog read from the repo root (`<app dir>\..`), so a new mod with
  `userConfig` appears without app changes.

## Left to the builder

Layout and styling of the tab within the existing look; IPC names; how the
review is shown (dialog or panel).
