# Mod Settings Tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Mod settings tab in the sounds app that stages option changes for this repo's mods and writes them to each account's `settings.json` only on Apply, after checks.

**Architecture:** Pure modules in `sounds-app/src/mods/` (catalog, staging, checks/apply), tested with `bun test` in temp folders; main process IPC; renderer tab.

**Tech Stack:** as the sounds app: Electron 45.5.0, TypeScript, Bun.

**Spec:** `docs/superpowers/specs/2026-11-27-app-mod-settings-design.md`

## Global Constraints

- Tests never touch the real `C:\Users\admin\.claude\settings.json` or `C:\Users\admin\.claude-personal\settings.json`: every path is injected; tests use temp folders.
- Only `pluginConfigs["<key>"].options.<option>` may differ between the file before and after an Apply.
- Search with `rg` or the Grep tool, never `grep`/`egrep`/`fgrep`/`git grep`.
- Existing suites stay green: `claude plugin test sounds`, `claude plugin validate sounds`, and in `sounds-app`: `bun test`, `tsc -p .`, `bun run build`, `bun run smoke`.
- Commit after each task; messages end with the session's attribution lines.

## Review Focus

1. Settings with CRLF line endings, a BOM, or keys in an unusual order: Apply must keep everything else byte-for-byte equivalent as JSON and keep the line ending style.
2. A settings.json changed by Claude Code between staging and Apply (e.g. a permission added): the Apply keeps that change.
3. A staged value that no longer fits (the mod's `options` changed, or the mod was removed): refused with a reason, nothing written for that account.
4. A broken settings.json: nothing written, review says so.
5. The backup rotation never deletes a file that isn't one of its own `mods-backup-` files.

---

### Task 1: The catalog

**Files:** Create `sounds-app/src/mods/catalog.ts`, `sounds-app/tests/mods-catalog.test.ts`.

**Produces:** `type OptionSpec = { type: 'boolean' | 'string' | 'number'; title: string; description: string; default: unknown; options?: string[]; min?: number; max?: number }`; `type ModSpec = { name: string; folder: string; options: Record<string, OptionSpec> }`; `readCatalog(repoRoot: string): Promise<ModSpec[]>` — mods from `.claude-plugin/marketplace.json` whose `plugin.json` has a non-empty `userConfig`, excluding `sounds` and every option with `sensitive: true`, sorted by name.

- [ ] Tests on a temp repo: a mod without userConfig is left out; `sounds` left out; a sensitive option dropped; options/min/max carried; a missing plugin.json is skipped, not a crash. Plus one test against the real repo root (read only): names equal `['clawd-mods','deck','rainbow-prompt','spinner','status-band']`.
- [ ] FAIL → implement → PASS → commit.

### Task 2: Accounts and staging

**Files:** Create `sounds-app/src/mods/accounts.ts`, `sounds-app/src/mods/staging.ts`, tests for both.

**Produces:**
- `type AccountId = 'personal' | 'team'`; `type Account = { id: AccountId; label: string; settingsPath: string; keyOf(name: string): string; isLoaded(settings: unknown, mod: ModSpec): boolean }`; `accountsFor(home: string): Account[]` (personal: `<home>\.claude-personal\settings.json`, `@inline`, loaded when a path in `env.CLAUDE_CODE_PLUGIN_DIRS` split on `;` ends with `/<folder>` or `\<folder>`; team: `<home>\.claude\settings.json`, `@claude-mods`, loaded when `enabledPlugins["<name>@claude-mods"] === true`).
- `type Staged = Record<AccountId, Record<string, Record<string, unknown>>>`; `readStaging(path)`, `stage(path, account, key, option, value, current)` (drops the entry when `value` deep-equals `current`), `discard(path, account?)`, `stagedCount(staged)`. Atomic writes.

- [ ] Tests: loaded detection both accounts (with `/` and `\` paths); stage → read back; staging an equal value removes it; discard one account / all; a broken staging file reads as empty and is kept aside as `staging.json.bad`.
- [ ] FAIL → implement → PASS → commit.

### Task 3: Checks and Apply

**Files:** Create `sounds-app/src/mods/apply.ts`, `sounds-app/tests/mods-apply.test.ts`.

**Produces:** `type ChangeRow = { account: AccountId; mod: string; option: string; from: unknown; to: unknown }`; `review(accounts, catalog, staged): Promise<{ rows: ChangeRow[]; problems: { account: AccountId; reason: string }[] }>`; `applyAll(accounts, catalog, stagingPath, now: Date): Promise<{ applied: AccountId[]; problems: { account: AccountId; reason: string }[] }>` implementing the spec's four checks, re-read before write, timestamped backup (keep newest 5 `settings.json.mods-backup-*`), temp + rename with EPERM/EBUSY/EACCES retry, EOL kept, staging entries removed only for accounts written.

- [ ] Tests (temp folders): applies a boolean and a choice; refuses a value not in `options`; refuses a wrong type; broken settings → problem, file unchanged; a change made to the file after staging (a new permission) survives; CRLF file stays CRLF; nothing outside option paths differs (deep compare of a rich fixture with permissions, hooks, env, enabledPlugins, other pluginConfigs); 7 applies leave 5 backups and an unrelated `settings.json.sounds-backup` untouched; a failure in one account doesn't block the other.
- [ ] FAIL → implement → PASS → commit.

### Task 4: The tab

**Files:** Modify `sounds-app/src/main.ts`, `preload.ts`, `api.ts`, `renderer.ts`, `index.html`, `style.css`.

- [ ] IPC: `mods.view()` → `{ accounts, catalog, values per account/mod/option (current), staged, loaded flags }`, `mods.stage(...)`, `mods.discard(account?)`, `mods.review()`, `mods.apply()`. Repo root = `<app dir>\..`; home from `USERPROFILE`; staging at `<home>\.claude\mods-app\staging.json`. A `--home <dir>` flag (used only by smoke/shot runs and tests) points everything at a temp home.
- [ ] Renderer: tabs "Sounds" / "Mod settings"; window title "Claude Mods"; account switch; mod list (greyed "not on in this account" when not loaded); option controls with title, description, default, "changed" mark on staged ones; bottom bar with count, Review & Apply, Discard; review panel with rows and problems; Apply result message per spec.
- [ ] Extend `--smoke` to also open the Mod settings tab and count one section per catalog mod; `--shot` takes a screenshot of the tab with `--tab mods`.
- [ ] Build, smoke (`smoke ok`), shot against a temp home seeded with copies of both real settings files (read only copies), look at it. Commit.

### Task 5: Docs

- [ ] README sounds card: the Mod settings tab, staging and Apply, the backups. Bump `sounds/.claude-plugin/plugin.json` to 0.4.0 only if the mod changed (it should not need to). Final full run of every check in Global Constraints. Commit.
