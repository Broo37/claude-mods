// What each moment is, in a sentence or two, and a picture of the terminal
// when it fires. Keyed by the moment keys of sounds/hooks/events.ts; a test
// checks every moment has one. The wording follows the hook and the matcher
// the mod uses for that moment.

export type Explanation = { when: string; picture: string[] }

const HERE = '◄ plays here'

export const EXPLAIN: Record<string, Explanation> = {
  question: {
    when: 'Claude stops to ask you a multiple-choice question (the AskUserQuestion tool), just before the choices appear.',
    picture: ['> Set up the database for me', '', '● I need one detail first.', '', '☐ Which database?  ' + HERE, '  1. Postgres  2. SQLite  3. Other'],
  },
  finished: {
    when: 'Claude has finished its reply and the turn is over: it is your turn to type.',
    picture: ['● Done. The tests pass and the fix is committed.', '', '✻ Worked for 2m 14s  ' + HERE, '', '> █'],
  },
  permission: {
    when: 'Claude Code asks your permission to run a tool, such as a command or a file edit. Questions (AskUserQuestion) have their own moment.',
    picture: ['● Bash(npm install)', '', '  Do you want to proceed?  ' + HERE, '  ❯ 1. Yes', '    2. No, and tell Claude what to do differently'],
  },
  'turn-failed': {
    when: 'A turn ends because of an API error, such as a rate limit, an overloaded server or a lost connection.',
    picture: ['> Refactor the parser', '', '● Reading src/parser.ts…', '', '  ⎿ API Error: 529 Overloaded  ' + HERE],
  },
  'command-failed': {
    when: 'A shell command Claude ran (Bash or PowerShell) failed. Failures of other tools do not count here.',
    picture: ['● Bash(bun test)', '  ⎿ Error: Exit code 1  ' + HERE, '     3 pass', '     1 fail'],
  },
  'instructions-loaded': {
    when: 'When a session starts, Claude Code loads your instruction files (CLAUDE.md and rules). Plays once per file loaded then.',
    picture: ['$ claude', '', ' ✻ Welcome to Claude Code', '   Loaded CLAUDE.md  ' + HERE, '', '> █'],
  },
  idle: {
    when: 'Claude has finished and has been waiting for your input for about a minute, or you have just signed in.',
    picture: ['● Done. Anything else?', '', '> █', '', '  (a minute passes with no answer)  ' + HERE],
  },
  'session-end': {
    when: 'The session closes: you exit, log out, run /clear, or switch to another conversation with /resume.',
    picture: ['> /exit', '', '  Goodbye!  ' + HERE, '$ █'],
  },
  'subagent-start': {
    when: 'Claude starts a subagent (the Agent tool) to work on a piece of the task on its own.',
    picture: ['● I will search the code with a helper.', '', '● Agent(Find every caller of parseSounds)  ' + HERE, '  ⎿ Running…'],
  },
  'subagent-done': {
    when: 'A subagent Claude started has finished its work and hands its result back.',
    picture: ['● Agent(Find every caller of parseSounds)', '  ⎿ Done (12 tool uses · 31s)  ' + HERE, '', '● The helper found three callers.'],
  },
  'prompt-sent': {
    when: 'You press Enter to send a message, just before Claude starts working on it.',
    picture: ['● Done. Anything else?', '', '> Now add a test for it⏎  ' + HERE, '', '✻ Thinking…'],
  },
  'prompt-expanded': {
    when: 'A slash command or prompt shortcut you typed expands into its full prompt before it is sent.',
    picture: ['> /review⏎', '', '  /review expands to its full prompt  ' + HERE, '', '✻ Thinking…'],
  },
  'session-start': {
    when: 'A session starts: Claude Code opens, or a session resumes, or starts afresh after /clear or compacting.',
    picture: ['$ claude', '', ' ✻ Welcome to Claude Code  ' + HERE, '   cwd: D:\\Projects\\app', '', '> █'],
  },
  'permission-denied': {
    when: 'A tool call Claude tried is refused by the permission rules (in auto mode, for example) and does not run.',
    picture: ['● Bash(rm -rf build)', '  ⎿ Permission denied by the auto-mode check  ' + HERE, '', '● I will ask you before deleting that.'],
  },
  'compact-start': {
    when: 'The conversation is about to be compacted (summarised to free up context), by /compact or automatically when it is full.',
    picture: ['> /compact', '', '✻ Compacting conversation…  ' + HERE],
  },
  'compact-done': {
    when: 'Compacting has finished: the conversation is now a summary and Claude carries on from it.',
    picture: ['✻ Compacting conversation…', '', '  ⎿ Compacted. ctrl+o to see the summary  ' + HERE, '', '> █'],
  },
  'model-switching': {
    when: 'The model is about to change, for example when you pick another one with /model.',
    picture: ['> /model', '', '  ❯ Opus', '    Sonnet ⏎  ' + HERE],
  },
  'model-switched': {
    when: 'The model has changed and the next reply will come from the new one.',
    picture: ['> /model', '', '  ⎿ Set model to Sonnet  ' + HERE, '', '> █'],
  },
  'teammate-idle': {
    when: 'In an agent team, a teammate has finished its part and is about to sit idle, waiting for more work.',
    picture: ['● Team: 3 teammates working', '', '  ⎿ researcher finished, now idle  ' + HERE, '  ⎿ builder still working…'],
  },
  'task-created': {
    when: 'A task is added to the session task list (the to-do list Claude keeps while it works).',
    picture: ['● Here is the plan.', '', '  ☐ Write the failing test  ' + HERE, '  ☐ Fix the parser', '  ☐ Run the whole suite'],
  },
  'task-done': {
    when: 'A task on the session task list is marked as finished.',
    picture: ['● Tasks', '', '  ☒ Write the failing test  ' + HERE, '  ☐ Fix the parser', '  ☐ Run the whole suite'],
  },
  elicitation: {
    when: 'A tool from an MCP server stops to ask you for something (a value or a choice) before it carries on.',
    picture: ['● github - create_issue (MCP)', '', '  The server asks: Which repository?  ' + HERE, '  > █'],
  },
  'elicitation-answered': {
    when: 'You have answered (or turned down) the question an MCP server tool asked you, and the tool carries on.',
    picture: ['  The server asks: Which repository?', '  > my-app⏎  ' + HERE, '', '  ⎿ Issue #42 created'],
  },
  'cwd-changed': {
    when: "Claude Code's working folder changes, for example after a cd command.",
    picture: ['● Bash(cd ../server)', '  ⎿ Working folder is now D:\\Projects\\server  ' + HERE, '', '> █'],
  },
  'folder-added': {
    when: 'A folder is added to the session as an extra working folder, for example with /add-dir.',
    picture: ['> /add-dir D:\\Projects\\shared', '', '  ⎿ Added D:\\Projects\\shared as a working folder  ' + HERE, '', '> █'],
  },
  'tool-start': {
    when: 'Busy: fires before every tool call Claude makes (every read, edit, search or command), many times a turn.',
    picture: ['● Read(src/app.ts)  ' + HERE, '● Grep("parseSounds")  ◄ and here', '● Edit(src/app.ts)'],
  },
  'tool-done': {
    when: 'Busy: fires after every tool call that worked, many times a turn.',
    picture: ['● Read(src/app.ts)', '  ⎿ Read 120 lines  ' + HERE, '● Edit(src/app.ts)', '  ⎿ Updated with 3 additions'],
  },
  'tool-failed': {
    when: 'Busy: fires after every tool call that failed, of any tool, not only shell commands.',
    picture: ['● Read(src/missing.ts)', '  ⎿ Error: File does not exist  ' + HERE, '', '● Let me look for the right name.'],
  },
  'tool-batch-done': {
    when: 'Busy: fires once a group of tool calls Claude made together have all finished, often several times a turn.',
    picture: ['● Read(src/a.ts)', '● Read(src/b.ts)', '● Read(src/c.ts)', '  ⎿ all three done  ' + HERE],
  },
  'file-changed': {
    when: 'Busy: fires when a file Claude Code watches changes on disk, which can be very often while you or Claude edit.',
    picture: ['● Edit(src/app.ts)', '  ⎿ Updated with 3 additions', '', '  (src/app.ts changed on disk)  ' + HERE],
  },
  'message-shown': {
    when: 'Busy: fires every time a message is shown in the conversation, many times a turn.',
    picture: ['> Fix the bug', '', '● I found it: an off-by-one in the loop.  ' + HERE, '', '● Read(src/loop.ts)'],
  },
}
