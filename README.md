# claude-mods

Mods for [Claude Code](https://claude.com/claude-code): plugins of function hooks that change how a session looks and behaves. There are fourteen. Install the ones you want, then find each one's card in the [cheat sheet](#cheat-sheet). Each installs on its own except two: `confetti` needs `clean-view`, and `deck` needs `clean-view`, `status-band` and `tool-waterfall`.

| Mod | In one line |
| --- | --- |
| [`confetti`](#-confetti) | A burst of pixel confetti when a job ends as All done |
| [`deck`](#️-deck) | The plan, your limits, the turn and your sessions in one tab, drawn as a train line |
| [`clawd-mods`](#-clawd-mods) | Clawd the crab above the prompt under your real sky, living by your limits |
| [`clean-view`](#-clean-view) | Hides Claude's tool calls and shows its plan as a checklist |
| [`fold-view`](#-fold-view) | Folds every tool call to one line a click opens |
| [`status-band`](#-status-band) | Model, git, cost and your usage limits as bars |
| [`transcript-makeover`](#-transcript-makeover) | A check or a cross and a time on every tool row, a receipt after every turn |
| [`tool-waterfall`](#-tool-waterfall) | A chart of the turn's tool calls over time |
| [`risky-hold`](#-risky-hold) | Asks you before a destructive shell command runs |
| [`message-times`](#-message-times) | When you sent each prompt |
| [`peer-box`](#-peer-box) | A light blue box around messages from your other Claude sessions, a quiet one around tool calls |
| [`spinner`](#-spinner) | The working line as an animation, with your own wording |
| [`rainbow-prompt`](#-rainbow-prompt) | Colors the prompt as you type, and secrets in red |
| [`sounds`](#-sounds) | Mute, switch and pick every notification sound with /sound or its window |

## Install

At the prompt of a terminal session, with the name of a mod from the table:

```
/plugin install clean-view --marketplace Broo37/claude-mods
```

Answer `y` to add the marketplace, then pick a scope.

To run one from a copy of this folder instead, without installing:

```
claude --plugin-dir path/to/claude-mods/clean-view
```

### Several at once

To load several from folders, list them in `CLAUDE_CODE_PLUGIN_DIRS` (under `env` in `settings.json`, `;` between them on Windows) in the order of the table above. The first folder is the outermost hook, and the order matters:

- `confetti` comes first, even before `clean-view`: its burst goes on top of the checklist Clean View draws above the prompt. Listed after it, Clean View would take the burst for another mod's band and make a tab of it.
- `deck` comes right after `confetti`, before `clean-view`. A mod is always loaded above the mods it needs, so listed after `clean-view` it would pull `clean-view` down below `fold-view`, and folded rows would show while Clean View is on.
- `clawd-mods` comes after `deck`, before `clean-view`: Clawd stands on top of the band. Listed after it, Clean View would take his band for another mod's and put him in its Status tab.
- `clean-view` comes next: it wraps the band `status-band` draws and the pane `tool-waterfall` draws, and its hidden rows have to win over the badges of `transcript-makeover`.
- `fold-view` comes right after it: it folds the rows Clean View lets through while off, and its folded lines have to win over the badges of `transcript-makeover` too.
- `status-band`, `transcript-makeover` and `tool-waterfall` come before `risky-hold`: a command it refuses never reaches a mod listed after it, so the mods that count and time calls would miss it.

## Cheat sheet

Each card covers one mod: what it does, what to type and what you can set. Settings are rows in `/config`. To turn a mod off for good, disable or uninstall it in `/plugin`.

### 🎉 `confetti`

- **What:** a second and a half of colored pixel confetti right above the checklist, each time a Clean View job ends as **All done**. When a job is stopped, stuck or waiting for you, nothing plays.
- **Type:** `/confetti` plays it whenever you like.
- **Works with:** it needs `clean-view`, since it plays on Clean View's All done, so with Clean View off only `/confetti` plays it.

### 🗂️ `deck`

- **What:** one tab of the side pane, `Deck`, in place of the `Steps`, `Status`, `Waterfall` and `Sessions` tabs, drawn as a train line. A header says where the job is and names the model (`DECK ▶ stop 2 of 4 · 1m 12s`, `Opus 5.5 xhigh` at the right). Under it, each section sits under a track, a heavy rule with its name:
  - **plan:** the job is the line and its steps are stations down it: `✓` passed, `◉` the one at work with its meter, `○` ahead. A held job shows at the station: `?` waiting on you (the same mark as in the header and the sessions), `!` failing, `■` stopped.
  - **limits:** 5H, 7D, Codex and context as thin bars in zones: a heavy line for what you used, a light line up to where its window's pace stands, dots beyond. Use a window faster than it passes and the part of the line past the pace turns to your theme's warning color. Then your folder and git state.
  - **timeline:** this turn's tool calls as thin bars along dotted lanes, over time, from the moment the turn starts (`no tool calls yet`), or the last turn's.
  - **sessions:** your other Claude Code sessions, a row each: `?` needs you, `○` waiting, `◌` shell, `●` working.

  While Claude works, a train runs down the tracks one after another, and down the line beside the station at work. At rest the tracks are still. The trains are drawn on their own clock, so they never redraw the rest of the pane. Every color is a key of your theme, so the Deck reads in light and dark themes alike. A section with nothing to show takes no room: no timeline before the first turn, and no sessions while no other session is open.
- **Outside fullscreen**, where there is no side pane, the Deck stands above the prompt as a summary of four rows at most: the header, the step at work, `5H 66% · 7D 8% · ctx 6%`, and the turn or your sessions.
- **Type:**
  - `/deck` closes it, or brings it to the front.
  - `/deck plan`, `/deck limits`, `/deck timeline` or `/deck sessions` puts that panel on top.
  - The old commands now lead into the Deck: `/band` shows limits, `/waterfall` the timeline and `/sessions` the sessions.
- **Set:**
  - `openOnStart` (on): open the Deck when a session starts.
  - `panels` (`plan,limits,timeline,sessions`): which panels show, and in what order.
  - `motion` (on): run the trains while Claude works. Off, the tracks stay still rules.
- **Works with:**
  - It needs `clean-view`, `status-band` and `tool-waterfall`, which lend it their panels.
  - Closed, status-band's band comes back above the prompt, so nothing goes missing.

### 🦀 `clawd-mods`

- **What:** Clawd, the crab from the welcome screen, lives in a band above the prompt under your real sky: the sun by the hour, the moon in its phase and stars at night, drifting clouds, rain, snow and storms from the weather where you are. He runs while Claude works, hops with a `?` while a session needs you, sweats near your 5-hour limit and lies belly-up at 100%. A bell rings over his head for a reminder, and a `!` stands there during a Claude incident.
- **Type:**
  - `/clawd` opens a pane: PC tips, Claude status, reminders, weather, your limits with a 7-day chart, your sessions and this week's top projects.
  - `/clawd play <name>` plays one of his animations, `/clawd demo` all of them, `/clawd auto` lets him live again. `/clawd band off` hides him, `/clawd band on` brings him back.
  - `/remind <when> <what>`: `20m`, `18:30`, `tomorrow 10`, `mon 9:00`; start with `daily`, `weekly`, `monthly` or `yearly` to repeat. Or just ask Claude to remind you.
- **Click:** Clawd, for one of Claude Code's own animations and a heart. In the pane, a tip's **Fix it** hands it to Claude, who asks before each command.
- **Set:** `band` (on), `sky` (on), `city` (empty: found from your internet address).
- **Good to know:** the PC tips and the top projects are Windows only. Reminders ring only while a session with the mod is open. Your limits come from `claude -p /usage`, which spends no tokens. Ported from a Windows widget, see [Credits](#credits); [its README](clawd-mods/README.md) has the rest.

### 🧹 `clean-view`

- **What:** hides Claude's tool calls, diffs and command output, and shows the plan as a checklist above the prompt.
- **Type:** `/simple off` to see everything again, `/simple on` to hide it again, or `/simple` alone to flip it. The `[ ● Clean View: ON ]` button above the prompt does the same.
- **Click:** a step with a `▸` opens to what Claude did in it.
- **Good to know:** your choice is remembered for the next session. [More about Clean View](#clean-view).

### 📂 `fold-view`

- **What:** each tool call becomes one line in plain words, like `▸ ✓ Ran: List the files in the folder · 4s`.
- **Click:** a line opens to its full output or diff. A second click folds it again.
- **Works with:** it shows while Clean View is off. Without Clean View installed, it is always on. [More about Fold View](#fold-view).

### 📊 `status-band`

- **What:** a `Status` tab in the side pane, with your 5H, 7D, Codex and context bars standing side by side, plus model, git, cost and reset times. Where the tab can't show, it becomes a band by the prompt. With `deck` loaded, the limits are the Deck's limits panel and the `Status` tab stays closed.
- **Type:** `/band` brings the Status tab to the front. `/sessions` shows your other Claude Code sessions in a pane. With `deck` loaded, the sessions are the Deck's sessions panel, and the Sessions pane stays closed.
- **Set:** `tab` (on), `size` (`xsmall` to `xlarge`), `animate` (on), `position` (`above` or `below` the prompt).

### 🧾 `transcript-makeover`

- **What:** every tool row ends with how long it took, `✓ 2.2s`, or a red `✗` if it failed. Every turn ends with a receipt: `1m 4s · 6 tools · 1 failed · $ 0.42 · 5H +2.5% · done 14:09`, the turn a background helper's report wakes included. A helper's own calls and spending stay out of it.
- **Type:** nothing, it works by itself.

### 🌊 `tool-waterfall`

- **What:** a chart of the turn's tool calls as bars over time, like the network tab in a browser.
- **Type:** `/waterfall` opens it, and `/waterfall` again closes it. If you leave it open, it opens again in your next session. With `deck` loaded, the chart is the Deck's timeline panel, and `/waterfall` puts it on top.

### 🛑 `risky-hold`

- **What:** before Claude runs a destructive shell command (a recursive delete, `git reset --hard`, a force push, a disk or database wipe), it asks you: **Run it** or **Block it**.
- **Type:** nothing, just answer when it asks. Where nobody can answer (`claude -p`), such a command is refused.
- **Good to know:** deletes inside a temp folder or a build folder (`node_modules`, `dist`, `build` and the like) go through without a question. It reads shell commands only, so a script Claude writes and then runs is not checked.

### 🕒 `message-times`

- **What:** the time you sent each prompt, at the right of its row: `14:05`, or `6 Oct 23:59` for a prompt from another day.
- **Type:** nothing, it works by itself.

### 📨 `peer-box`

- **What:** a light blue (`#8BE9FD`, Dracula's cyan) square box on a dark blue fill (`#1E3A47`) around each message another Claude session sends into this one, so a "please don't publish" from a peer stands out from your own prompts. Each tool call row, and each folded group line (`Read 3 files`), gets a square box too: quiet grey-blue (`#6272A4`) once done, yellow (`#F1FA8C`) while it runs, red (`#FF5555`) when it failed or you stopped it.
- **Type:** nothing, it works by itself. Your own prompts, notifications and Claude's replies are left as they are drawn.
- **Good to know:** a tool call's output draws below its box, not inside it: Claude Code draws the row and its result as two pieces. An unfolded group frames each of its rows, never the group as well. Calls Claude Code shows as nothing (`ToolSearch`, `TodoWrite`, the task tools) get no box, so no empty frame is left in the chat. A row that opens with a blank line has it moved above the box, so the text sits right under the top border.
- **Fills to the line:** a terminal colors whole cells, and a box's border line runs through the middle of its own cells, which a fill leaves dark. So every filled box with a border, its own peer box and the reply and prompt bubbles `prismantis` draws, gets a layer of the same fill around it: the color runs right through the line, with no dark strip inside it.
- **Works with:** other mods that draw the row, such as `prismantis`: it frames whatever they draw. Filling a bubble's line needs `peer-box` to run after the mod that draws the bubble.

### 🌀 `spinner`

- **What:** the line that moves while Claude works becomes an animation, with your own wording.
- **Set:** `style`: `equalizer` (the default), `rainbow`, `comet`, `pong` or `smiley`. `format`: the wording, where `{}` stands for what Claude is doing. By default it is `{}...`, just the word (`Pondering...`). Set `Claude is {}...` and it says `Claude is Pondering...`.

### 🌈 `rainbow-prompt`

- **What:** colors the prompt box as you type: ticket ids, paths, links and your rainbow words. Anything that looks like a secret, such as a key or a token, turns red before you send it.
- **Set:** `words`: the words painted in rainbow, with commas between them (`ultrathink` by default).

### 🔔 `sounds`

- **What:** every notification sound from one place, for both your accounts. The mod plays each sound itself, asking one shared file, `~/.claude/hooks/sounds.json`, whether to play and which clip, so no sound lines are needed in `settings.json`. A change counts at once, even in sessions already open. 31 moments can have a sound: the turn finishing, a question, a permission prompt, a message sent, compacting, a model switch and more. Six busy ones, such as any tool starting, fire on every call.
- **Type:**
  - `/sound`: what's on and whether you're muted. `/sound list`: all 31 moments.
  - `/sound mute` until you unmute, or `/sound mute 30m`, `1h`, `2h30m` for a meeting. `/sound unmute`.
  - `/sound on <moment>`, `/sound off <moment>`.
  - `/sound pick <moment>` asks which clip, three at a time. `/sound set <moment> <clip>`, `/sound test <moment>`.
  - `/sound app`: opens the sounds window.
- **The window:** every moment as a row with its switch, calm ones first and the busy ones grouped below. Pick one to read what it is and when it fires, with a picture of the terminal at that moment, then play any clip in the folder and "Use" the one you like. The top bar has the master switch, mute for 30m, 1h, 2h or until you unmute, and Unmute. It edits the same `sounds.json`, so a change counts at once, and a `/sound` change made while it is open is kept. It runs from this repo with Electron; set it up once:

  ```
  cd sounds-app
  bun install
  bun run build
  bun run shortcut
  ```

  `bun run build` also writes this folder's path to `~/.claude/hooks/sounds-app.path`, so `/sound app` finds the window when the mod is installed from a marketplace and runs from the plugin cache. `bun run shortcut` puts a `Sounds` shortcut on the desktop, to open the window without Claude Code.
- **Mod settings tab:** the window (titled Claude Mods) has a second tab that sets the options of this repo's mods instead of `/config`: every mod in `.claude-plugin/marketplace.json` whose `plugin.json` has `userConfig` (today clawd-mods, deck, rainbow-prompt, spinner and status-band; `sounds` keeps its switch in the Sounds tab, and options marked `sensitive` never show). Switch between **Personal** (`~/.claude-personal/settings.json`) and **Team** (`~/.claude/settings.json`); a mod that account doesn't load shows greyed, "not on in this account". Each option is a switch, a choice, a text or a number field, with its description and default.
  - **Staging:** an edit changes nothing in Claude's files. It waits in `~/.claude/mods-app/staging.json`, which survives closing the window, and the bar at the bottom counts the changes waiting, with Review & Apply and Discard.
  - **Apply:** Review lists every change (account, mod, option, now → new) and runs the checks: the file reads as JSON, each value fits its option, and nothing but `pluginConfigs["<mod>@inline"|"<mod>@claude-mods"].options.<option>` would differ. Only the Apply button writes, and only an account whose checks all pass; it re-reads the file first, so a change Claude made meanwhile is kept, and keeps its line endings. New sessions use the change; a session already open may need `/reload-plugins` or a restart.
  - **Backups:** before each write the old file is kept as `settings.json.mods-backup-<yyyyMMdd-HHmmss>` next to it; the newest 5 stay, and no other file is ever removed.
- **Set:** `Sounds` (on): the master switch, the same as `/sound mute` and `/sound unmute`.
- **Old hook lines:** sound lines from before the mod would play each sound twice. Claude Code doesn't let a mod write `settings.json`, so they come out with a script you run once. `/sound` tells you when any are left:

  ```
  bun sounds/scripts/sync-hooks.ts
  ```

  It takes out only lines that call the player, in both accounts, and backs each file up first as `settings.json.sounds-backup`. A file named `sounds.muted` next to the player still mutes everything.

## Clean View

Makes a session calm to read. While Claude works, its tool calls, diffs and command output are hidden, and a checklist above the prompt shows the plan, the step it is on and how far along it is. Claude's written replies stay.

```
Build my landing page · 1m 12s                         [ ● Clean View: ON ]
▸ ✓ 📖 Read your brand notes            ██████████  Done
▾ ▶ 🔨 Build the pricing section        ██████░░░░  60%
       Prices come from the menu file.
       ✓ Read pricing.md
       ✗ Ran: Run the tests · failed: missing script: test
  ○ 🔨 Add the contact form             ░░░░░░░░░░  Next
  ○ 🎨 Polish the footer                ░░░░░░░░░░  Up next
```

The header follows the job: working, **Needs you** (Claude waits for your reply), **Stuck** (you said no to a step, a step keeps failing, or an API error ended the turn), **Stopped** (you pressed Esc) and **All done**. A finished job keeps its steps on screen until your next prompt.

A step with a `▸` opens at a click to what Claude did in it: its one-line note on the step, then its five latest actions in plain words, each with `✓` or `✗`, how long a slow one took and why a failed one failed. A second click closes it. Every new prompt starts with the steps closed.

### Use

- It starts on. `/simple off` turns it off, `/simple on` turns it on, `/simple` alone flips it. So does a click on the `[ ● Clean View: ON ]` button. The choice is remembered.
- Off, every hidden row comes back, the tab closes and only the button stays above the prompt. `/simple on` opens the tab again, in front.
- In a fullscreen terminal the checklist is also a tab of the side pane, `Steps`, beside `Waterfall`, `Sessions` and `Status` where those mods are loaded: a plain list, no step opens there. The pane is narrow, so each step has a line of its own and the step at work its meter under it. The tab's title carries the job's state (`Steps ▶`, `Steps ✓`), so it reads from behind another tab. Its name is short so that all four tabs fit a side pane 47 columns wide: the terminal drops the tabs left of the one in front that do not fit.
- Over the `tool-waterfall` chart it draws two lines of status: the step at work with its count (`▶ 2/4 🔨 Build the pricing section`), then its meter and the time.
- Where another mod draws above the prompt too, the two share the space as tabs, `[ Checklist ]  Status`.
- With `deck` loaded, the `Steps` tab stays closed: the steps are the Deck's plan panel. The checklist above the prompt stays as it is.

### How it works

- Claude gets two tools, `plan_steps` and `report_progress`, and a section of the system prompt that has it lay out 2 to 8 plain-English steps first and report as it goes, with a one-line `note` on each step it finishes. Until a plan exists every other tool is refused; a to-do list (TodoWrite, TaskCreate) counts as a plan.
- Every other tool call of the main conversation is filed under the step at work as it starts, in plain words (`Ran: <the description Claude gave>`, `Read index.html`, `Started a helper: …`), and marked when it ends. A helper's own calls are not.
- Every step name passes through one cleaner: no code, paths or file names, 40 characters at most.
- Each step starts with an emoji that says what happens in it. Claude picks it from a set of 22 (🔍 look into, 🔨 build, 🧪 test, 🚀 ship, …). A step that comes without one, such as a to-do item, gets one guessed from its verb. The set holds only emoji every terminal draws two columns wide, so the rows stay lined up.
- Each prompt starts a job, named in 2 to 6 words by a small model in the background.
- In a session that draws nowhere (`claude -p`, a headless worker) it stands aside: nobody is watching a checklist there.

### State other mods can read

Declared in `clean-view/types/index.d.ts` under the plugin's name: `cleanViewEnabled`, `checklist` (title, phase, tasks with Claude's `icon`, `note` and `actions`, reasons, times), `tick`, `tab` and `opened` (the steps opened above the prompt).

`cleanview.txt` is the prompt the mod was built from.

## Fold View

For when you want to see what Claude does without reading all of it. Every tool call in the transcript is one line in plain words, folded:

```
● I'll check the folder first.
▸ ✓ Ran: List the files in the folder
▾ ✗ Ran: Run the tests · failed · 4s

● Bash(npm test)
  ⎿  Error: missing script: test

▸ ✓ Read package.json
● The tests need a script: there is none in package.json.
```

- A click on a line opens it to the row Claude Code draws, the command, its output or the diff, exactly as it would without the mod. A second click folds it again. Each line opens on its own and stays open for the session.
- `✓` done, `✗` failed (in red, with `· failed`), `◌ … · running` while it runs, `■ … · stopped` when you pressed Esc. A call that took 3 seconds or more says how long.
- The transcript's count lines (`Read 3 files, ran 2 shell commands`) are unfolded, so every call is a line of its own.
- Claude's written replies are left as they are.
- Listed after `clean-view`, it shows while Clean View is off (`/simple off`): Clean View on draws no tool rows at all. Alone, it is always on.

## Develop

With the folder of a mod in place of `clean-view`:

```
claude plugin test clean-view
claude plugin validate clean-view
npx -y -p typescript@5 tsc -p clean-view
```

The type check needs the declarations Claude Code lays into `<mod>/.claude-plugin/types/` the first time it loads the mod from this folder. Built and tested on Claude Code 2.1.294 on Windows; the mod API is early access and may move between releases.

The scripts under `status-band/tools` and `rainbow-prompt/tools` start a real session in a Windows Terminal window, type into it and photograph it. They are PowerShell and Windows only, and their defaults (the terminal profile, the starting folder) are those of the machine they were written on.

## Credits

- The palette, gradients and wording of `status-band` are ported from [Awesome Statusline](https://github.com/awesomezun/claude-statusline) by awesomezun (MIT, see `status-band/LICENSE-awesome-statusline.txt`).
- Clawd's glyphs, eye shapes, animations and clouds, the `/usage` parsing and where the PC checks look in `clawd-mods` are ported from [clawd-usage-winwidget](https://github.com/Enhed/clawd-usage-winwidget) by Venger Sergey (MIT, see `clawd-mods/LICENSE`).
- The frames of the `smiley` animation of `spinner` are carried over from a spinner set up in [tweakcc](https://github.com/Piebald-AI/tweakcc).
