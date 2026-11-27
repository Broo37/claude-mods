# Mod settings: a live preview for every mod

## Intent

The Mod settings tab shows a live preview only for spinner. For the other
mods the user still can't tell what a setting does until they Apply and look
at a terminal. They want "an example preview on each mod", and the user cares
that the app stays light (the spinner gallery moved into a pop-up for that).

## Goals

- A preview under the options of **clawd-mods, deck, rainbow-prompt and
  status-band**, beside spinner's existing one, each drawn by **the mod's own
  pure modules** fed **sample data**, never copied frames or hand-drawn art.
- Each preview shows the value as it would be after Apply (the control's
  current value, so typing or toggling shows before anything is staged), the
  same rule spinner's uses.
- Small inline (one terminal-like strip, at most two rows) plus a
  **"See it bigger…"** button opening the full picture in an in-app pop-up
  (same pattern as spinner's "See all animations…": built on open, dropped
  from the animation loop on close; Esc, Close, or a click outside closes).
- Animated parts (Clawd, the sky, deck trains with Motion on, status-band's
  glint with Animate on) run in the existing single `previewLoop`, which
  stops while the window is hidden or the tab isn't shown.

## Per mod

- **rainbow-prompt:** a sample prompt line such as
  `> ultrathink about the ticket ABC-123 in src/app.ts, see https://example.com`,
  painted by `rainbow-prompt/hooks/paint.ts` (`decorationsOf`, `wordsIn`,
  `DARK`) with the Rainbow words option. Every word in the option also appears
  in the sample text, so a newly typed word shows painted. Inline only; no
  pop-up needed.
- **status-band:** the band from `status-band/hooks/layout.ts` (`linesOf`,
  `sizeOf`, `positionOf`) and `format.ts` with a sample View (model, git
  branch, 42% context, 5H/7D limits, Codex 7D). Size picks the rows; Position
  puts it above or below a fake prompt line; Animate on shows the glint sweep.
  Inline: a two-row cut; pop-up: the full band at the chosen size. The Status
  tab option is described in words only (it changes where it shows, not how).
- **clawd-mods:** Clawd above a fake prompt (`clawd.tsx` cell functions) and,
  with Sky on, the sky row (`sky.ts` `skyRows`) for the local clock (day or
  night by the hour); City sets the place name in the sample (no network
  call: sample weather). Band off shows the prompt with no Clawd and a short
  note that /clawd still works.
- **deck:** a mini side pane from `deck/hooks/frame.ts` (`panelsFrom`,
  `headerOf`/`miniOf`, `routeOf`) with sample panels in the order of the
  Panels option; Motion on runs the trains, off draws still rules. Open at
  start is described in words only.

## Decided

- If a mod's drawing module imports something that can't run in the renderer
  (the engine, React, node APIs), split only what the preview needs into a
  new pure module in that mod's `hooks/` and re-export it, keeping the mod's
  behaviour and its `claude plugin test <mod>` green. Never copy frames.
- Glyphs from the Nerd Font (sun, moon, Clawd's marks): the preview font stack
  lists the user's Nerd Font first; if missing, they show as the font's
  fallback, which is accepted.
- Preview registry stays keyed by mod name (`src/mods/previews/`); a mod
  without an entry shows no preview, so new mods need no app change.
- No sound, no write, no network from a preview.

## Non-goals

Changing any mod's look; previews for `sounds` (not in the tab).
