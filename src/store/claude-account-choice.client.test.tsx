import { produce } from 'solid-js/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/ipc', () => ({
  invoke: vi.fn(async () => undefined),
  fireAndForget: vi.fn(),
  Channel: vi.fn(),
}));

import { IPC } from '../../electron/ipc/channels';
import { invoke } from '../lib/ipc';
import { canChooseClaudeAccount, moveTaskToClaudeAccount } from './claude-account-choice';
import { setStore, store } from './core';
import type { Agent, Task } from './types';

function addTask(agents: Record<string, Partial<Agent> & { command?: string; defId?: string }>) {
  setStore(
    produce((s) => {
      s.tasks['t1'] = {
        id: 't1',
        name: 'Fix login',
        projectId: 'p1',
        agentIds: Object.keys(agents),
        shellAgentIds: [],
        mainAgentView: 'terminal',
        gitIsolation: 'worktree',
      } as unknown as Task;
      for (const [id, agent] of Object.entries(agents)) {
        s.agents[id] = {
          id,
          taskId: 't1',
          def: { id: agent.defId ?? 'claude-code', command: agent.command ?? 'claude' },
          status: agent.status ?? 'running',
          generation: 1,
        } as unknown as Agent;
      }
    }),
  );
}

beforeEach(() => vi.mocked(invoke).mockClear());

afterEach(() => {
  setStore(
    produce((s) => {
      s.tasks = {};
      s.agents = {};
    }),
  );
  setStore('claudeAccounts', { status: 'idle', accounts: [] });
});

describe('moveTaskToClaudeAccount', () => {
  it('tells the main process first, then resumes the running Claude agents', async () => {
    addTask({
      running: {},
      stopped: { status: 'exited' },
      codex: { command: 'codex', defId: 'codex' },
    });
    vi.mocked(invoke).mockImplementationOnce(async () => {
      expect(store.agents['running'].generation).toBe(1);
    });

    await moveTaskToClaudeAccount('t1', 'home');

    expect(vi.mocked(invoke).mock.calls[0]).toEqual([
      IPC.SetTaskClaudeAccount,
      { taskId: 't1', name: 'home', moved: true },
    ]);
    expect(store.tasks['t1'].claudeAccount).toBe('home');
    expect(store.agents['running']).toMatchObject({ generation: 2, resumed: true });
    expect(store.agents['stopped'].generation).toBe(1);
    expect(store.agents['codex'].generation).toBe(1);
  });

  it('stops a chat, which its view reconnects, instead of restarting a terminal', async () => {
    addTask({ chat: {} });
    setStore('tasks', 't1', 'mainAgentView', 'chat');

    await moveTaskToClaudeAccount('t1', 'home');

    expect(invoke).toHaveBeenCalledWith(IPC.AgentChat, { action: 'stop', agentId: 'chat' });
    expect(store.agents['chat'].generation).toBe(1);
  });

  it("goes back to the computer's login", async () => {
    addTask({ running: {} });
    setStore('tasks', 't1', 'claudeAccount', 'home');

    await moveTaskToClaudeAccount('t1', undefined);

    expect(vi.mocked(invoke).mock.calls[0][1]).toEqual({ taskId: 't1', name: null, moved: true });
    expect(store.tasks['t1'].claudeAccount).toBeUndefined();
  });

  it('does nothing when the task is on that account already', async () => {
    addTask({ running: {} });
    setStore('tasks', 't1', 'claudeAccount', 'home');
    await moveTaskToClaudeAccount('t1', 'home');
    expect(invoke).not.toHaveBeenCalled();
    expect(store.agents['running'].generation).toBe(1);
  });

  it('leaves the task as it was when the main process refuses', async () => {
    addTask({ running: {} });
    vi.mocked(invoke).mockRejectedValueOnce(new Error('Not an account name'));
    await expect(moveTaskToClaudeAccount('t1', 'home')).rejects.toThrow('Not an account name');
    expect(store.tasks['t1'].claudeAccount).toBeUndefined();
    expect(store.agents['running'].generation).toBe(1);
  });
});

describe('canChooseClaudeAccount', () => {
  it('needs an account that has a token', () => {
    const account = {
      name: 'work',
      email: null,
      organization: null,
      plan: null,
      canSwitch: true,
      canPin: false,
      current: true,
    };
    setStore('claudeAccounts', { status: 'ok', accounts: [account] });
    expect(canChooseClaudeAccount()).toBe(false);
    setStore('claudeAccounts', { accounts: [{ ...account, canPin: true }] });
    expect(canChooseClaudeAccount()).toBe(true);
  });
});
