import { IPC } from '../../electron/ipc/channels';
import { invoke } from '../lib/ipc';
import type { Project, Task } from './types';

/** Hands a task's Claude account to the main process, which applies it at spawn. */
export async function syncTaskClaudeAccount(
  task: Pick<Task, 'id' | 'claudeAccount' | 'claudeAccountMoved'>,
): Promise<void> {
  await invoke(IPC.SetTaskClaudeAccount, {
    taskId: task.id,
    name: task.claudeAccount ?? null,
    moved: task.claudeAccountMoved === true,
  });
}

/**
 * Hands over the account a project's new tasks start on. It also applies to
 * what runs outside any task, such as the project chat, whose conversation goes
 * on when the setting changes: `moved` says that is agreed. Never rejects.
 */
export async function syncProjectClaudeAccount(
  projectId: string,
  name: Project['claudeAccount'],
  moved = name !== undefined,
): Promise<void> {
  try {
    await invoke(IPC.SetProjectClaudeAccount, { projectId, name: name ?? null, moved });
  } catch (error) {
    console.warn("Could not apply the project's Claude account:", String(error));
  }
}
