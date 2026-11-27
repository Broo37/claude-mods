# Mod settings: a live preview for the spinner

## Intent

In the app's Mod settings tab, spinner's "Animation" is a bare choice list
(equalizer, rainbow, comet, pong, smiley) and "Wording" a bare text field. The
user can't tell what "rainbow" looks like, or how the wording reads beside it.
They want to see it.

## Goals

- Under spinner's options, a **preview**: a dark terminal-like line that plays
  the animation exactly as the spinner mod draws it, followed by the wording
  with a sample verb (`Thinking`), e.g. `▂▄▆█▆▄ Thinking...` in Claude orange.
  It shows the value as it would be after Apply: the staged value if one is
  staged, else the current one.
- A small gallery of all five animations, each playing, with its name; clicking
  one stages it (the same as choosing it in the list). The chosen one is
  marked.
- Typing in Wording updates the preview line as you type (staging still
  happens on Enter or leaving the field, as today).

## Decided

- **Same frames as the terminal:** import the spinner's pure modules
  (`spinner/hooks/looks.ts` for `LOOKS`/`lookOf`, `spinner/hooks/strip.ts` for
  `frameNo`, `saidOf`, `CLAUDE_ORANGE`, and the `Look`/`Ink` types). Never copy
  frames. Each cell's color is `ink(color, codePoint, column, frame)` when the
  look has an ink, else the color; draw cells as spans in a monospace font.
  If importing `strip.ts` pulls anything that can't run in the renderer, split
  only what the preview needs into a new pure module in `spinner/hooks/` and
  have `strip.ts` re-export it, keeping the spinner mod's behaviour and its
  tests unchanged.
- **Default wording** `{}...` when the field is empty, as the mod does.
- **Timing:** one `requestAnimationFrame` loop for every preview on screen,
  using each look's `frameMs`; paused while the window is hidden or the tab
  isn't shown.
- **Preview registry:** previews are keyed by mod name (`spinner`) so another
  mod can get one later; only spinner has one now.
- **No sound, no write:** previews never stage or write except a gallery click,
  which goes through the existing stage path.

## Non-goals

Previews for other mods; changing the spinner mod's look.
