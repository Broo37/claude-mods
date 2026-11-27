// The hook moments a sound can play on, by the key /sound and sounds.json
// name them. A busy moment fires on every tool call or file change, so its
// hook line is installed only while it is on.

export type SoundEvent = { key: string; hook: string; matcher?: string; label: string; busy: boolean }

const calm = (key: string, hook: string, label: string, matcher?: string): SoundEvent =>
  matcher === undefined ? { key, hook, label, busy: false } : { key, hook, matcher, label, busy: false }

const busy = (key: string, hook: string, label: string): SoundEvent => ({ key, hook, label, busy: true })

export const EVENTS: readonly SoundEvent[] = [
  calm('question', 'PreToolUse', 'Claude asks you a question', 'AskUserQuestion'),
  calm('finished', 'Stop', 'Turn finished'),
  calm('permission', 'PermissionRequest', 'Permission prompt', '^(?!AskUserQuestion$).*'),
  calm('turn-failed', 'StopFailure', 'Turn failed with an error'),
  calm('command-failed', 'PostToolUseFailure', 'A shell command failed', 'Bash|PowerShell'),
  calm('instructions-loaded', 'InstructionsLoaded', 'Instructions loaded at start', 'session_start'),
  calm('idle', 'Notification', 'Waiting for you, or signed in', 'idle_prompt|auth_success'),
  calm('session-end', 'SessionEnd', 'Session ends', 'logout|prompt_input_exit|resume|clear'),
  calm('subagent-start', 'SubagentStart', 'Subagent starts'),
  calm('subagent-done', 'SubagentStop', 'Subagent finishes', '.+'),
  calm('prompt-sent', 'UserPromptSubmit', 'You send a message'),
  calm('prompt-expanded', 'UserPromptExpansion', 'A prompt shortcut expands'),
  calm('session-start', 'SessionStart', 'Session starts'),
  calm('permission-denied', 'PermissionDenied', 'A tool call is refused'),
  calm('compact-start', 'PreCompact', 'Compacting starts'),
  calm('compact-done', 'PostCompact', 'Compacting done'),
  calm('model-switching', 'PreModelSwitch', 'Model about to change'),
  calm('model-switched', 'PostModelSwitch', 'Model changed'),
  calm('teammate-idle', 'TeammateIdle', 'A teammate is waiting'),
  calm('task-created', 'TaskCreated', 'A task is added'),
  calm('task-done', 'TaskCompleted', 'A task is finished'),
  calm('elicitation', 'Elicitation', 'A tool asks you something'),
  calm('elicitation-answered', 'ElicitationResult', 'You answered a tool'),
  calm('cwd-changed', 'CwdChanged', 'Working folder changed'),
  calm('folder-added', 'DirectoryAdded', 'A folder was added'),
  busy('tool-start', 'PreToolUse', 'Any tool starts'),
  busy('tool-done', 'PostToolUse', 'Any tool finishes'),
  busy('tool-failed', 'PostToolUseFailure', 'Any tool fails'),
  busy('tool-batch-done', 'PostToolBatch', 'A batch of tools finishes'),
  busy('file-changed', 'FileChanged', 'A file changes'),
  busy('message-shown', 'MessageDisplay', 'A message is shown'),
]

// Hooks that take over a step or gate one: a sound line there would break it.
export const NEVER: readonly string[] = ['WorktreeCreate', 'WorktreeRemove', 'ConfigChange', 'Setup', 'PreSkillShellCommand']

export const eventOf = (key: string): SoundEvent | undefined => EVENTS.find(e => e.key === key)
