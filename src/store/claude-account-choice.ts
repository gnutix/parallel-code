import { IPC } from '../../electron/ipc/channels';
import { isClaudeCommand } from '../lib/claude-cloud';
import { invoke } from '../lib/ipc';
import { isAgentChat } from './agent-chat';
import { restartAgent } from './agents';
import { syncTaskClaudeAccount } from './claude-account-sync';
import { setStore, store } from './core';
import { saveState } from './persistence';

/** Whether any account can be given to single tasks; without one there is nothing to choose. */
export function canChooseClaudeAccount(): boolean {
  const { status, accounts } = store.claudeAccounts;
  return status === 'ok' && accounts.some((account) => account.canPin);
}

/**
 * Moves a task to another Claude account, or with undefined back to the
 * computer's login. An agent takes its account when it starts, so the task's
 * running Claude agents restart and resume their conversations; the others
 * take it on their next start.
 */
export async function moveTaskToClaudeAccount(
  taskId: string,
  name: string | undefined,
): Promise<void> {
  const task = store.tasks[taskId];
  if (!task || task.claudeAccount === name) return;
  const claudeAgents = task.agentIds.filter((id) =>
    isClaudeCommand(store.agents[id]?.def.command ?? ''),
  );
  const chats = claudeAgents.filter((id) => isAgentChat(task, id));
  await syncTaskClaudeAccount({ id: taskId, claudeAccount: name, claudeAccountMoved: true });
  // The open chat view sees the account change and reconnects; one that is not
  // on screen connects when it is next shown.
  for (const agentId of chats) await invoke(IPC.AgentChat, { action: 'stop', agentId });
  if (!store.tasks[taskId]) return;
  setStore('tasks', taskId, { claudeAccount: name, claudeAccountMoved: true });
  for (const agentId of claudeAgents) {
    if (!chats.includes(agentId) && store.agents[agentId]?.status === 'running')
      restartAgent(agentId, true);
  }
  void saveState();
}
