import type { View } from '../../../../status-band/types'

// Sample data the previews draw from, never the user's: a session status-band
// would read (model, git branch, 42% context, 5H/7D limits, Codex 7D), with
// every time counted from `now` so the resets read sensibly at any hour.

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

export const sampleView = (now: number): View => ({
  now,
  model: 'claude-opus-4-5',
  effort: 'high',
  style: '',
  cwd: 'D:\\work\\shop',
  home: 'D:\\work',
  env: '',
  account: 'Max',
  contextTokens: 84_000,
  contextWindow: 200_000,
  contextPercent: 42,
  limits: [
    { kind: 'five_hour', percentUsed: 23, resetsAt: now + 2 * HOUR + 14 * MINUTE },
    { kind: 'seven_day', percentUsed: 61, resetsAt: now + 3 * DAY + 5 * HOUR },
  ],
  costUsd: 1.84,
  isBoardClosed: false,
  isStatusClosed: false,
  mode: 'default',
  peers: [
    { id: 'a', name: 'api-server', status: 'busy', since: now - 3 * MINUTE, needs: '' },
    { id: 'b', name: 'docs', status: 'idle', since: now - 12 * MINUTE, needs: '' },
  ],
  startedAt: now - 25 * MINUTE,
  git: { branch: 'main', ahead: 1, behind: 0, staged: 0, unstaged: 2, untracked: 1 },
  codex: { percent: 35, resetsAt: now + 4 * DAY, readAt: now - HOUR },
  turn: { seconds: 41, tools: 6 },
})
