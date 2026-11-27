// Clawd, the crab from the Claude Code welcome screen, drawn on the surface's
// own frame clock. What he looks like and how he moves is clawd-cells.ts (pure,
// re-exported here); this draws its rows and feeds it the clock and the pointer.

import type { ClientSurface, RenderElement } from 'claude-code'

import { type ClawdProps, click, create, FRAME_MS, type Mz, step } from './clawd-cells'

export * from './clawd-cells'

export default function Clawd(props: ClawdProps, surface: ClientSurface<Mz>): RenderElement {
  const { Box, Text } = surface.elements
  const cols = (): number => surface.columns || surface.state?.props.width || props.width
  let m = surface.state
  if (m === undefined) {
    m = create(props)
    surface.every(FRAME_MS, () => {
      const s = surface.state
      if (s && step(s, cols())) surface.setState(s)
    })
    surface.onPointer(event => {
      const s = surface.state
      if (!s) return
      s.hover = event.type === 'leave' ? null : event.x
      if (event.type === 'down') click(s, cols())
    })
    surface.setState(m)
  }
  m.props = props
  return (
    <Box flexDirection="column">
      {m.rows.map(row => (
        <Text wrap="truncate-end">
          {row.map(run =>
            run.fg || run.bg || run.dim ? (
              <Text
                {...(run.fg && { color: run.fg })}
                {...(run.bg && { backgroundColor: run.bg })}
                {...(run.dim && { dimColor: true })}
              >
                {run.text}
              </Text>
            ) : (
              run.text
            ),
          )}
        </Text>
      ))}
    </Box>
  )
}
