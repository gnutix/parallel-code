import { isClaudeAccountName } from '../shared/claude-account-name.js';

/**
 * Which Claude account the agents of a task run on, when it is not the login
 * the whole computer uses. The renderer owns both choices and pushes them here
 * when state loads and whenever one changes, so a sub-task spawned in the main
 * process gets the same account as a task the renderer starts.
 *
 * The name reaches the CLI as `CLAUDE_ACCOUNT`, which the user's own `claude`
 * wrapper turns into that account's token (docs/claude-accounts.md). The app
 * never sees the token.
 */
interface Choice {
  /** Null is a choice too: the computer's login, whatever the project's default. */
  name: string | null;
  /** The user moved existing conversations to it, so resuming them is agreed. */
  moved: boolean;
}

const taskChoices = new Map<string, Choice>();
const projectDefaults = new Map<string, Choice>();

function toChoice(name: unknown, moved: unknown): Choice {
  if (name !== null && name !== undefined && !isClaudeAccountName(name)) {
    throw new Error('Not an account name');
  }
  return { name: name ?? null, moved: moved === true };
}

export function setTaskClaudeAccount(taskId: string, name: unknown, moved?: unknown): void {
  taskChoices.set(taskId, toChoice(name, moved));
}

export function setProjectClaudeAccount(projectId: string, name: unknown, moved?: unknown): void {
  projectDefaults.set(projectId, toChoice(name, moved));
}

/** Gives a sub-task the account of the task that starts it, before it launches. */
export function inheritClaudeAccount(taskId: string, parentTaskId: string): void {
  const parent = taskChoices.get(parentTaskId);
  if (parent) taskChoices.set(taskId, { name: parent.name, moved: false });
}

/**
 * The variables that put a launch on its account: the task's, or the
 * project's default for one with no choice of its own, such as a project chat.
 * Claude Code asks, or in chat stops, before it continues a conversation under
 * another account. For one the user moved, that is already answered.
 */
export function claudeAccountEnv(
  taskId: string | undefined,
  projectId: string | undefined,
): Record<string, string> {
  const choice =
    (taskId ? taskChoices.get(taskId) : undefined) ??
    (projectId ? projectDefaults.get(projectId) : undefined);
  if (!choice) return {};
  return {
    ...(choice.name ? { CLAUDE_ACCOUNT: choice.name } : {}),
    ...(choice.moved ? { CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG: '1' } : {}),
  };
}

/** Forgets every choice. For tests. */
export function resetClaudeAccountChoices(): void {
  taskChoices.clear();
  projectDefaults.clear();
}
